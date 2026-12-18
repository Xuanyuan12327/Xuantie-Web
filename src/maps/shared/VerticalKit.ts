import * as THREE from 'three';
import type { MapId } from '../../config';
import { canvasTexture, noiseDots, disposeArenaGroup } from './ArenaBuilder';
import type { ArenaBase, ArenaRuntime, Collider3D, ColliderMaterial, ColliderType, JumpPadDef, UpdraftDef } from './ArenaTypes';
import { initPlatforms, updateMovingPlatforms, isSolid } from '../../physics/Collider3D';
import { makePlatformEdgeFx, addFloorShadow, type EdgeHandle } from '../../art/vertical/PlatformEdgeFX';

/**
 * World scale applied to each base arena to widen the fight space.
 * Effective bounds = base bounds * ARENA_SCALE:
 *   lava    r 12   -> 20.04
 *   deepsea 13x8   -> 20.8 x 12.8
 *   cyber   13x8   -> 20.8 x 12.8
 *   dojo    12.5x8 -> 20.0 x 12.8
 */
export const ARENA_SCALE: Record<MapId, number> = {
  lava: 1.67,
  deepsea: 1.6,
  cyber: 1.6,
  dojo: 1.6,
};

/**
 * Restrained per-biome palette for the vertical kit. Colors sit at "static energy"
 * brightness (readable but never blooming over mechs) — the brightest things on
 * screen stay the mechs and the hazard warnings.
 */
interface ThemeSpec {
  topCss: string;
  plateCss: string;
  sideColor: number;
  bottomColor: number;
  trimColor: number;
  edge: number;
  pad: number;
  padArrow: number;
  wind: number;
  trimRoughness: number;
  roughness: number;
  metalness: number;
  material: ColliderMaterial;
  underGlow: number;
  underOpacity: number;
}

const THEMES: Record<MapId, ThemeSpec> = {
  lava: {
    topCss: '#3b312b', plateCss: '#463a33', sideColor: 0x201815, bottomColor: 0x120d0b,
    trimColor: 0xae5c2c, edge: 0xd8802f, pad: 0xa85c28, padArrow: 0xf0d090, wind: 0xb8683a,
    trimRoughness: 0.46, roughness: 0.72, metalness: 0.35, material: 'rock',
    underGlow: 0x8a4a24, underOpacity: 0.09,
  },
  deepsea: {
    topCss: '#2f3d47', plateCss: '#374751', sideColor: 0x131d24, bottomColor: 0x0c1418,
    trimColor: 0x4a5c66, edge: 0x3aa6c2, pad: 0x38a0bc, padArrow: 0xcfeef5, wind: 0x4ab0c8,
    trimRoughness: 0.42, roughness: 0.56, metalness: 0.65, material: 'metal',
    underGlow: 0x2a7f96, underOpacity: 0.07,
  },
  cyber: {
    topCss: '#2d2648', plateCss: '#382f56', sideColor: 0x1c1636, bottomColor: 0x0f0b20,
    trimColor: 0x6a4a92, edge: 0xc854b8, pad: 0xa8489c, padArrow: 0xf0e6b0, wind: 0x5aa4c4,
    trimRoughness: 0.4, roughness: 0.46, metalness: 0.7, material: 'energy',
    underGlow: 0x7a3a9a, underOpacity: 0.08,
  },
  dojo: {
    topCss: '#4a3323', plateCss: '#553a28', sideColor: 0x2a1a10, bottomColor: 0x1a1009,
    trimColor: 0x6e5632, edge: 0xc8934e, pad: 0xc07a98, padArrow: 0xf4e2d2, wind: 0xd0a4b4,
    trimRoughness: 0.8, roughness: 0.82, metalness: 0.06, material: 'wood',
    underGlow: 0x7a5a30, underOpacity: 0.06,
  },
};

/** Large low-frequency plate texture: 2x2 big panels, soft seams, few rivets, almost no noise. */
function makeTopTexture(t: ThemeSpec): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = t.topCss;
    ctx.fillRect(0, 0, 256, 256);
    // four big alternating plates
    ctx.fillStyle = t.plateCss;
    ctx.fillRect(8, 8, 116, 116);
    ctx.fillRect(132, 132, 116, 116);
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.fillRect(132, 8, 116, 116);
    ctx.fillRect(8, 132, 116, 116);
    // low-contrast seams
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 252, 252);
    ctx.beginPath();
    ctx.moveTo(128, 0); ctx.lineTo(128, 256);
    ctx.moveTo(0, 128); ctx.lineTo(256, 128);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(128, 4); ctx.lineTo(128, 124);
    ctx.moveTo(4, 128); ctx.lineTo(124, 128);
    ctx.stroke();
    // corner bolts (few, soft)
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (const [rx, ry] of [[20, 20], [236, 20], [20, 236], [236, 236]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 3.2, 0, 7); ctx.fill();
    }
    noiseDots(ctx, 256, 256, 50, 0.045);
  });
}

/** Soft upward streak texture for updraft columns (muted alpha; reads as air flow, not a white pillar). */
function makeWindTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(64, 256, (ctx) => {
    ctx.clearRect(0, 0, 64, 256);
    for (let i = 0; i < 14; i++) {
      const x = (i / 14) * 64 + Math.random() * 3;
      const w = 1 + Math.random() * 2;
      const h = 36 + Math.random() * 70;
      const y = Math.random() * 256;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.4)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    }
  }, true);
  return tex;
}

interface PlatformSpec {
  type: ColliderType;
  x: number; z: number; y: number;
  hw: number; hd: number; height: number;
  moving?: { ax?: number; ay?: number; az?: number; period: number; offset: number };
}

interface KitCtx {
  root: THREE.Group;
  vg: THREE.Group;
  t: ThemeSpec;
  edgeHandles: EdgeHandle[];
  movers: MoverCue[];
  platforms: Collider3D[];
  pads: JumpPadDef[];
  updrafts: UpdraftDef[];
  windTex: THREE.CanvasTexture;
  topMat: THREE.MeshStandardMaterial;
  oneWayMat: THREE.MeshStandardMaterial;
  sideMat: THREE.MeshStandardMaterial;
  bottomMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  pid: number;
  jid: number;
  uid: number;
}

/** Animated chevron cue on a moving platform top: double-headed for lifts, marching for horizontal movers. */
interface MoverCue {
  a: THREE.Group;
  b: THREE.Group;
  matA: THREE.MeshBasicMaterial;
  matB: THREE.MeshBasicMaterial;
  horizontal: boolean;
  dx: number; dz: number;
  period: number;
  offset: number;
  span: number;
}

function addMoverCue(ctx: KitCtx, g: THREE.Group, spec: PlatformSpec): void {
  const mv = spec.moving;
  if (!mv) return;
  const t = ctx.t;
  const mdx = mv.ax ?? 0, mdz = mv.az ?? 0;
  const horizontal = Math.hypot(mdx, mdz) > 0.001;
  let dx: number, dz: number, span: number;
  if (horizontal) {
    const l = Math.hypot(mdx, mdz);
    dx = mdx / l; dz = mdz / l;
    span = Math.max(0.24, (Math.abs(dx) * spec.hw + Math.abs(dz) * spec.hd) * 0.56);
  } else {
    // vertical lift: double-headed arrow laid along the longer side of the plate
    if (spec.hd >= spec.hw) { dx = 0; dz = 1; span = spec.hd * 0.5; }
    else { dx = 1; dz = 0; span = spec.hw * 0.5; }
    span = Math.min(0.56, Math.max(0.28, span));
  }
  const mk = (sx: number, sz: number): { grp: THREE.Group; mat: THREE.MeshBasicMaterial } => {
    const grp = new THREE.Group();
    grp.rotation.y = Math.atan2(sx, sz);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.padArrow), transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.36, 3), mat);
    cone.rotation.x = Math.PI / 2;
    cone.position.y = 0.07;
    grp.add(cone);
    g.add(grp);
    return { grp, mat };
  };
  const A = mk(dx, dz);
  const B = horizontal ? mk(dx, dz) : mk(-dx, -dz);
  ctx.movers.push({
    a: A.grp, b: B.grp, matA: A.mat, matB: B.mat,
    horizontal, dx, dz, period: mv.period, offset: mv.offset, span,
  });
}

function addPlatform(ctx: KitCtx, spec: PlatformSpec): Collider3D {
  const t = ctx.t;
  const oneWay = spec.type === 'one_way' || spec.type === 'top_surface';
  const w = spec.hw * 2, d = spec.hd * 2, h = spec.height;
  const g = new THREE.Group();
  // slab body (single dark side material -> 1 draw call for the whole body)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ctx.sideMat);
  slab.position.y = -h / 2;
  slab.castShadow = h > 0.3;
  slab.receiveShadow = true;
  g.add(slab);
  // walkable top face with the low-frequency plate texture
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.014, d - 0.014), oneWay ? ctx.oneWayMat : ctx.topMat);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.007;
  top.receiveShadow = true;
  g.add(top);
  // underside face, theme-tinted low emissive so slabs read from below without glowing
  const bottom = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, d - 0.02), ctx.bottomMat);
  bottom.rotation.x = Math.PI / 2;
  bottom.position.y = -h - 0.003;
  g.add(bottom);
  // trim band around the waist (copper / riveted steel / violet alloy / wood beam)
  const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.06, d + 0.05), ctx.trimMat);
  trim.position.y = -0.05;
  g.add(trim);
  if (!oneWay) {
    // faint anti-grav under-glow, kept far below mech/hazard brightness
    const underMat = new THREE.MeshBasicMaterial({ color: t.underGlow, transparent: true, opacity: t.underOpacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const under = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, d * 0.78), underMat);
    under.rotation.x = Math.PI / 2;
    under.position.y = -h - 0.04;
    g.add(under);
  } else {
    // one-way plate: thin translucent body with support rails + drop-through chevrons
    const railMat = ctx.sideMat;
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, d * 0.9), railMat);
      rail.position.set(sx * (spec.hw - 0.06), -h - 0.045, 0);
      g.add(rail);
    }
    const alongX = w >= d;
    const chevMat = new THREE.MeshBasicMaterial({ color: t.edge, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const s of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 3), chevMat);
      cone.rotation.x = Math.PI;
      cone.position.set(alongX ? s * w * 0.26 : 0, -h - 0.2, alongX ? 0 : s * d * 0.26);
      g.add(cone);
    }
  }
  const efx = makePlatformEdgeFx(w, d, t.edge, oneWay ? 0.04 : 0.048);
  g.add(efx.group);
  ctx.edgeHandles.push(efx);
  if (spec.moving) addMoverCue(ctx, g, spec);
  ctx.vg.add(g);
  // floor height hint (soft, low alpha)
  addFloorShadow(ctx.vg, spec.x, spec.z, w, d, 0.045, oneWay ? 0.2 : 0.3);

  const c: Collider3D = {
    id: ctx.pid++,
    type: spec.type,
    material: t.material as ColliderMaterial,
    x: spec.x, y: spec.y, z: spec.z,
    hw: spec.hw, hd: spec.hd, height: spec.height,
    walkableTop: true,
    blocksProjectiles: !oneWay,
    curX: spec.x, curY: spec.y, curZ: spec.z,
    prevX: spec.x, prevY: spec.y, prevZ: spec.z,
    dx: 0, dy: 0, dz: 0,
    moving: spec.moving
      ? { ax: spec.moving.ax ?? 0, ay: spec.moving.ay ?? 0, az: spec.moving.az ?? 0, period: spec.moving.period, offset: spec.moving.offset }
      : undefined,
    mesh: g,
  };
  ctx.platforms.push(c);
  return c;
}

function addJumpPad(ctx: KitCtx, x: number, z: number, dirX: number, dirZ: number, power: number, hspeed: number): JumpPadDef {
  const t = ctx.t;
  const r = 1.05;
  const len = Math.hypot(dirX, dirZ) || 1;
  dirX /= len; dirZ /= len;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  // steel base drum
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.55, metalness: 0.75 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.1, 0.14, 24), baseMat);
  base.position.y = 0.07;
  base.receiveShadow = true;
  g.add(base);
  // spring coils (two dark rings in theme trim metal) + energy nozzle disc + direction chevrons
  const springMat = ctx.trimMat;
  for (let i = 0; i < 2; i++) {
    const spring = new THREE.Mesh(new THREE.TorusGeometry(r * (0.93 - i * 0.07), 0.035, 5, 24), springMat);
    spring.rotation.x = Math.PI / 2;
    spring.position.y = 0.12 + i * 0.045;
    g.add(spring);
  }
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.pad), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.7, 24), glowMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.165;
  g.add(disc);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.padArrow).multiplyScalar(0.85), transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.8, 0.032, 5, 32), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.168;
  g.add(ring);
  const arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.padArrow).multiplyScalar(1.05), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
  const arrows = new THREE.Group();
  arrows.rotation.y = Math.atan2(dirX, dirZ);
  for (let i = 0; i < 2; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 3), arrowMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(0, 0.19, -0.24 + i * 0.4);
    arrows.add(cone);
  }
  g.add(arrows);
  g.userData.arrows = arrows;
  ctx.vg.add(g);
  const pad: JumpPadDef = {
    id: ctx.jid++, x, z, y: 0, r, power, dirX, dirZ, hspeed, cooldown: 0.5,
    mesh: g, glowMat, ring, kick: 0,
  };
  ctx.pads.push(pad);
  return pad;
}

function addUpdraft(ctx: KitCtx, x: number, z: number, r: number, height: number, forceY: number, maxRise: number): UpdraftDef {
  const t = ctx.t;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const mats: THREE.MeshBasicMaterial[] = [];
  // single translucent flow column, theme-tinted, low additive strength (no white pillar)
  const colMat = new THREE.MeshBasicMaterial({ map: ctx.windTex, color: new THREE.Color(t.wind), transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.96, height, 16, 1, true), colMat);
  col.position.y = height / 2;
  col.renderOrder = 2;
  g.add(col);
  mats.push(colMat);
  // ground air-intake: dark grate plate + thin rim ring (reads as machinery intake, not a glowing pool)
  const intakeMat = ctx.sideMat;
  const intake = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.0, 0.05, 24), intakeMat);
  intake.position.y = 0.025;
  intake.receiveShadow = true;
  g.add(intake);
  const rimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.wind).multiplyScalar(0.85), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(r * 0.72, r * 0.86, 28), rimMat);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.056;
  g.add(baseRing);
  mats.push(rimMat);
  // two rising rings (was three bright tori)
  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const rm = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.wind).multiplyScalar(0.95), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * (0.5 + i * 0.12), 0.032, 5, 22), rm);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    rings.push(ring);
    mats.push(rm);
  }
  // ground-flow chevrons converging on the column so the updraft reads as intake from above
  const arrows: THREE.Object3D[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const holder = new THREE.Group();
    holder.userData.a = a;
    holder.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    const am = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.padArrow).multiplyScalar(0.9), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 3), am);
    cone.rotation.x = Math.PI / 2;
    cone.position.y = 0.065;
    holder.add(cone);
    g.add(holder);
    arrows.push(holder);
    mats.push(am);
  }
  ctx.vg.add(g);
  const u: UpdraftDef = { id: ctx.uid++, x, z, r, forceY, maxRise, height, mesh: g, mats, rings, arrows };
  ctx.updrafts.push(u);
  return u;
}

function animateKit(ctx: KitCtx, time: number, dt: number): void {
  ctx.windTex.offset.y = -((time * 0.4) % 1);
  for (const efx of ctx.edgeHandles) efx.update(time);
  for (const p of ctx.pads) {
    if (p.kick > 0) p.kick = Math.max(0, p.kick - dt * 2.8);
    const k = p.kick;
    if (p.glowMat) p.glowMat.opacity = 0.2 + 0.06 * Math.sin(time * 3.2 + p.x * 0.7) + 0.5 * k;
    if (p.ring) {
      const s = 1 + 0.22 * k;
      p.ring.scale.set(s, s, 1);
      (p.ring.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.22 * k;
    }
    const arrows = p.mesh.userData.arrows as THREE.Group | undefined;
    if (arrows) arrows.position.y = k * 0.34 + 0.03 * Math.sin(time * 4.5 + p.z);
  }
  for (const u of ctx.updrafts) {
    const rings = u.rings ?? [];
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const cycle = ((time * 0.34 + i / rings.length) % 1 + 1) % 1;
      ring.position.y = 0.3 + cycle * (u.height - 1.4);
      const s = 0.74 + cycle * 0.36;
      ring.scale.set(s, s, 1);
      const rm = ring.material as THREE.MeshBasicMaterial;
      rm.opacity = 0.24 * Math.sin(cycle * Math.PI);
    }
    const arrows = u.arrows ?? [];
    for (let i = 0; i < arrows.length; i++) {
      const h = arrows[i];
      const a = h.userData.a as number;
      const s = (((time * 1.05 + i * 0.33) % 1) + 1) % 1;
      const rad = u.r * (0.66 - 0.3 * s);
      h.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
      const sc = 0.8 + 0.24 * s;
      h.scale.set(sc, sc, sc);
      const am = (h.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      am.opacity = 0.07 + 0.32 * Math.sin(s * Math.PI);
    }
  }
  for (const m of ctx.movers) {
    if (m.horizontal) {
      for (let i = 0; i < 2; i++) {
        const grp = i === 0 ? m.a : m.b;
        const mat = i === 0 ? m.matA : m.matB;
        const s = (((time / m.period + i * 0.5) % 1) + 1) % 1;
        const off = -m.span + s * m.span * 2;
        grp.position.set(m.dx * off, 0, m.dz * off);
        mat.opacity = 0.05 + 0.4 * Math.sin(s * Math.PI);
      }
    } else {
      // vertical velocity drives the double arrow: rising lights the up chevron, falling the down one
      const v = Math.cos(((time + m.offset) / m.period) * Math.PI * 2);
      const qa = Math.max(0, v), qb = Math.max(0, -v);
      m.matA.opacity = 0.1 + 0.38 * qa;
      m.matB.opacity = 0.1 + 0.38 * qb;
      const offA = m.span + 0.08 * qa, offB = m.span + 0.08 * qb;
      m.a.position.set(m.dx * offA, 0, m.dz * offA);
      m.b.position.set(-m.dx * offB, 0, -m.dz * offB);
    }
  }
}

/** Normalized anchor frame: u in [-1,1] along x, v in [-1,1] along z, relative to the effective bounds. */
interface Frame {
  hw: number;
  hd: number;
  at(u: number, v: number): [number, number];
  polar(rf: number, deg: number): [number, number];
}

function makeFrame(hw: number, hd: number, _circle: boolean): Frame {
  return {
    hw, hd,
    at: (u, v) => [u * hw, v * hd],
    polar: (rf, deg) => {
      const a = (deg * Math.PI) / 180;
      return [Math.cos(a) * rf * hw, Math.sin(a) * rf * hd];
    },
  };
}

/* ------------------------------------------------------------------
 * LAVA: 3-layer circle layout on r = 20.04
 *   center zone  : crown slab (0,0,y7) + two inner low slabs on the x axis
 *   side flanks  : 4 angled mid-ring slabs, 4 vertical lifts, 4 corner pads
 *   edge zone    : 2 diagonal updrafts + 2 wing updrafts (clear of the console at (0,-0.5R))
 * ------------------------------------------------------------------ */
function layoutLava(ctx: KitCtx, R: number): void {
  const f = makeFrame(R, R, true);
  // center contention: floating crown above the empty centre
  addPlatform(ctx, { type: 'box', x: 0, z: 0, y: 7.0, hw: 1.75, hd: 1.75, height: 0.8 });
  // inner low slabs flanking the main x corridor (leave a 4+ wide lane around them)
  for (const [deg, hw, hd] of [[0, 1.35, 1.5], [180, 1.45, 1.42]] as const) {
    const [x, z] = f.polar(0.42, deg);
    addPlatform(ctx, { type: 'box', x, z, y: 2.4, hw, hd, height: 0.72 });
  }
  // mid-ring high slabs, off-axis so the x/z corridors stay open
  const ringDefs: Array<[number, number, number, number]> = [
    [0.66, 38, 1.42, 1.55],
    [0.65, 141, 1.5, 1.46],
    [0.66, 217, 1.44, 1.52],
    [0.655, 322, 1.48, 1.48],
  ];
  for (const [rf, deg, hw, hd] of ringDefs) {
    const [x, z] = f.polar(rf, deg);
    addPlatform(ctx, { type: 'box', x, z, y: 4.6, hw, hd, height: 0.75 });
  }
  // vertical lift plates (180-degree symmetric phases)
  const liftDefs: Array<[number, number, number]> = [
    [0.52, 25, 0], [0.52, 205, 0], [0.57, 170, 2.5], [0.57, 350, 2.5],
  ];
  for (const [rf, deg, off] of liftDefs) {
    const [x, z] = f.polar(rf, deg);
    addPlatform(ctx, { type: 'one_way', x, z, y: 3.5, hw: 0.85, hd: 1.0, height: 0.16, moving: { ay: 0.9, period: 5.0, offset: off } });
  }
  // updrafts: 2 diagonal inner (feeding the crown) + 2 on the z wings (clear of the console)
  for (const deg of [-45, 135]) {
    const [x, z] = f.polar(0.24, deg);
    addUpdraft(ctx, x, z, 1.15, 11, 36, 11.8);
  }
  for (const deg of [90, 270]) {
    const [x, z] = f.polar(0.66, deg);
    addUpdraft(ctx, x, z, 1.2, 11, 36, 11.8);
  }
  // four corner jump pads aimed at the centre
  for (const deg of [45, 135, 225, 315]) {
    const [x, z] = f.polar(0.8, deg);
    addJumpPad(ctx, x, z, -x, -z, 19.0, 9.2);
  }
}

/* ------------------------------------------------------------------
 * RECT layouts on normalized anchors (u = x/hw, v = z/hd).
 * Every anchor keeps clear of: hazards, obstacles, spawn pads and the
 * battle console that battle.ts places at (0, +0.5*hd).
 * ------------------------------------------------------------------ */

function layoutDeepsea(ctx: KitCtx, f: Frame): void {
  // center: crown slab above the open centre
  addPlatform(ctx, { type: 'box', x: 0, z: 0, y: 7.0, hw: 1.8, hd: 1.8, height: 0.8 });
  // side perches (mid height, side flanks; nudged off the leak strip)
  for (const [u, v, hw, hd] of [[0.55, 0.075, 1.45, 1.55], [-0.55, -0.075, 1.4, 1.5]] as const) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'box', x, z, y: 4.6, hw, hd, height: 0.75 });
  }
  // static one-way grates between crown and perches (walk under, drop through)
  for (const [u, v, hw, hd] of [[0.26, 0.045, 1.7, 1.1], [-0.26, 0.05, 1.65, 1.05]] as const) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'one_way', x, z, y: 4.6, hw, hd, height: 0.16 });
  }
  // low solids in the transition ring (non-mirror)
  const lows: Array<[number, number, number, number]> = [
    [0.493, 0.195, 1.4, 1.05],
    [-0.325, 0.43, 1.4, 1.05],
    [0.3, -0.469, 1.4, 1.05],
    [-0.601, -0.117, 1.4, 1.05],
  ];
  for (const [u, v, hw, hd] of lows) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'box', x, z, y: 2.4, hw, hd, height: 0.75 });
  }
  // vertical lifts (180-degree symmetric phases)
  const lifts: Array<[number, number, number]> = [
    [0.409, 0, 0], [-0.409, 0.06, 2.6], [-0.12, -0.332, 2.6], [0.12, 0.215, 0],
  ];
  for (const [u, v, off] of lifts) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'one_way', x, z, y: 3.5, hw: 0.82, hd: 0.85, height: 0.16, moving: { ay: 1.0, period: 5.2, offset: off } });
  }
  // updrafts: 2 diagonal inner + 2 side wings
  for (const [u, v] of [[0.163, -0.266], [-0.163, 0.266], [-0.709, 0.098], [0.709, -0.098]] as const) {
    const [x, z] = f.at(u, v);
    addUpdraft(ctx, x, z, 1.25, 11, 36, 11.8);
  }
  // jump pads on the open flanks, aimed at the centre
  for (const [u, v] of [[0.625, 0.75], [-0.649, -0.742], [0.2115, 0.8125], [-0.2115, -0.8125]] as const) {
    const [x, z] = f.at(u, v);
    addJumpPad(ctx, x, z, -x, -z, 19.5, 9.8);
  }
}

function layoutCyber(ctx: KitCtx, f: Frame): void {
  // NOTE: the data node occupies the centre (r 3.52); no slab above it so the node stays readable.
  // side perches in the far flanks (outside the laser span)
  for (const [u, hw, hd] of [[0.635, 1.35, 1.5], [-0.635, 1.3, 1.45]] as const) {
    const [x, z] = f.at(u, 0);
    addPlatform(ctx, { type: 'box', x, z, y: 4.6, hw, hd, height: 0.75 });
  }
  // low terminal blocks on the flanks and in the strip pockets (non-mirror)
  const lows: Array<[number, number, number, number]> = [
    [0.606, -0.187, 1.35, 0.9],
    [-0.606, 0.203, 1.35, 0.9],
    [0.413, 0.852, 1.35, 1.05],
    [-0.404, -0.578, 1.35, 1.05],
  ];
  for (const [u, v, hw, hd] of lows) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'box', x, z, y: 2.4, hw, hd, height: 0.75 });
  }
  // one-way data grates in the north/south strips (clear of the lasers and the console)
  const grates: Array<[number, number, number, number]> = [
    [0.19, 0.578, 1.55, 0.8],
    [-0.195, 0.586, 1.5, 0.8],
    [0.172, -0.586, 1.55, 0.8],
    [-0.188, -0.578, 1.5, 0.8],
  ];
  for (const [u, v, hw, hd] of grates) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'one_way', x, z, y: 4.6, hw, hd, height: 0.16 });
  }
  // high data bridges on the z axis
  for (const [u, v, hw, hd] of [[0, 0.773, 1.6, 1.6], [0, -0.719, 1.6, 1.56]] as const) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'box', x, z, y: 7.0, hw, hd, height: 0.8 });
  }
  // vertical lifts
  const lifts: Array<[number, number, number]> = [
    [0.56, 0.672, 0], [-0.558, 0.688, 0], [0.563, -0.68, 2.6], [-0.56, -0.664, 2.6],
  ];
  for (const [u, v, off] of lifts) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'one_way', x, z, y: 3.5, hw: 0.82, hd: 0.85, height: 0.16, moving: { ay: 1.0, period: 5.2, offset: off } });
  }
  // updrafts: 2 beside the high bridges + 2 flanking the central node lane
  for (const [u, v] of [[0.173, 0.773], [-0.173, -0.75], [0.365, 0.141], [-0.365, -0.141]] as const) {
    const [x, z] = f.at(u, v);
    addUpdraft(ctx, x, z, 1.2, 11, 36, 11.8);
  }
  // jump pads
  for (const [u, v] of [[0.625, 0.484], [-0.433, 0.75], [0.4615, -0.8125], [-0.625, -0.484]] as const) {
    const [x, z] = f.at(u, v);
    addJumpPad(ctx, x, z, -x, -z, 19.5, 9.8);
  }
}

function layoutDojo(ctx: KitCtx, f: Frame): void {
  // NOTE: the taiko drum node occupies the centre (r 3.52); no slab above it.
  // side veranda perches
  for (const [u, hw, hd] of [[0.56, 1.45, 1.55], [-0.56, 1.4, 1.5]] as const) {
    const [x, z] = f.at(u, 0);
    addPlatform(ctx, { type: 'box', x, z, y: 4.6, hw, hd, height: 0.75 });
  }
  // low plank stages on the flanks (non-mirror)
  const lows: Array<[number, number, number, number]> = [
    [0.515, 0.352, 1.45, 1.1],
    [-0.525, 0.32, 1.4, 1.15],
    [-0.51, -0.352, 1.5, 1.05],
    [0.525, -0.313, 1.4, 1.1],
  ];
  for (const [u, v, hw, hd] of lows) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'box', x, z, y: 2.4, hw, hd, height: 0.72 });
  }
  // one-way planks: weapon-rack boards on the x axis + north/south boards
  const grates: Array<[number, number, number, number]> = [
    [0.34, 0, 1.7, 1.05],
    [-0.34, 0, 1.7, 1.0],
    [0, 0.766, 1.7, 0.85],
    [0, -0.766, 1.7, 0.85],
  ];
  for (const [u, v, hw, hd] of grates) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'one_way', x, z, y: 4.6, hw, hd, height: 0.16 });
  }
  // high eave platforms (roof corners)
  const eaves: Array<[number, number, number, number]> = [
    [0.6, 0.617, 1.7, 1.45],
    [-0.605, 0.594, 1.65, 1.5],
    [0.6, -0.617, 1.65, 1.45],
  ];
  for (const [u, v, hw, hd] of eaves) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'box', x, z, y: 7.0, hw, hd, height: 0.8 });
  }
  // vertical lifts
  const lifts: Array<[number, number, number]> = [
    [0.44, 0.62, 0], [-0.44, -0.62, 0], [-0.44, 0.62, 2.6], [0.5, -0.68, 2.6],
  ];
  for (const [u, v, off] of lifts) {
    const [x, z] = f.at(u, v);
    addPlatform(ctx, { type: 'one_way', x, z, y: 3.5, hw: 0.82, hd: 0.85, height: 0.16, moving: { ay: 1.0, period: 5.2, offset: off } });
  }
  // updrafts: 2 inner diagonals (Q2/Q4) + 2 outer corners beside the eaves
  for (const [u, v] of [[0.18, -0.281], [-0.18, 0.281], [-0.77, 0.625], [0.77, -0.625]] as const) {
    const [x, z] = f.at(u, v);
    addUpdraft(ctx, x, z, 1.2, 11, 36, 11.8);
  }
  // jump pads
  for (const [u, v] of [[0.68, 0.352], [-0.32, 0.75], [0.32, -0.75], [-0.68, -0.352]] as const) {
    const [x, z] = f.at(u, v);
    addJumpPad(ctx, x, z, -x, -z, 19.5, 9.8);
  }
}

export type ArenaLayoutVariant = 'atrium' | 'highways' | 'pillars';

export interface ArenaExpandOptions {
  variant?: ArenaLayoutVariant;
  bossArena?: boolean;
  /** Horizontal X/Z multiplier layered on top of ARENA_SCALE while preserving Y platform heights. */
  horizontalMul?: number;
}

function addModularPillar(
  ctx: KitCtx,
  base: ArenaBase,
  x: number,
  z: number,
  hw: number,
  hd: number,
  height: number,
): void {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.15, 0.34, hd * 2.15), ctx.trimMat);
  plinth.position.y = 0.17;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  const body = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, height, hd * 2), ctx.sideMat);
  body.position.y = height * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.12, 0.24, hd * 2.12), ctx.trimMat);
  cap.position.y = height + 0.12;
  cap.castShadow = true;
  cap.receiveShadow = true;
  const glow = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 2.04, 0.08, hd * 2.04),
    new THREE.MeshBasicMaterial({ color: ctx.t.edge, transparent: true, opacity: 0.45 }),
  );
  glow.position.y = height * 0.72;
  grp.add(plinth, body, cap, glow);
  ctx.vg.add(grp);

  base.obstacles.push({
    id: 200 + base.obstacles.length,
    x,
    z,
    hw,
    hd,
    hp: 9999,
    maxHp: 9999,
    breakable: false,
    alive: true,
    mesh: grp,
    baseY: 0,
    height: height + 0.24,
  });
}

function applyModularLayout(
  ctx: KitCtx,
  base: ArenaBase,
  hw: number,
  hd: number,
  variant: ArenaLayoutVariant,
): void {
  if (variant === 'atrium') {
    for (const [sx, sz] of [[0.78, 0.52], [-0.78, 0.52], [0.78, -0.52], [-0.78, -0.52]] as const) {
      addPlatform(ctx, { type: 'one_way', x: sx * hw, z: sz * hd, y: 3.1, hw: 1.5, hd: 1.4, height: 0.16 });
    }
    addJumpPad(ctx, -hw * 0.72, 0, 1, 0, 18.5, 11.5);
    addJumpPad(ctx, hw * 0.72, 0, -1, 0, 18.5, 11.5);
    return;
  }
  if (variant === 'highways') {
    for (const sz of [-0.58, 0.58] as const) {
      addPlatform(ctx, { type: 'one_way', x: 0, z: sz * hd, y: 4.1, hw: Math.max(4.5, hw * 0.34), hd: 1.45, height: 0.18 });
    }
    addUpdraft(ctx, 0, hd * 0.36, 1.3, 10.5, 34, 11.2);
    addUpdraft(ctx, 0, -hd * 0.36, 1.3, 10.5, 34, 11.2);
    return;
  }
  // 'pillars': 4 cover columns breaking long ranged sightlines without clipping central duel spawn
  for (const [sx, sz] of [[0.42, 0.38], [-0.42, 0.38], [0.42, -0.38], [-0.42, -0.38]] as const) {
    addModularPillar(ctx, base, sx * hw, sz * hd, 0.95, 0.95, 3.6);
  }
}

function applyBossArenaVariant(ctx: KitCtx, mapId: MapId, hw: number, hd: number): void {
  const accentMat = new THREE.MeshBasicMaterial({ color: ctx.t.edge });
  for (const [sx, sz] of [[0.76, 0.7], [-0.76, 0.7], [0.76, -0.7], [-0.76, -0.7]] as const) {
    const px = sx * hw;
    const pz = sz * hd;
    const grp = new THREE.Group();
    grp.position.set(px, 0, pz);
    if (mapId === 'dojo') {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.65, 1.3, 8), ctx.trimMat);
      basin.position.y = 0.65;
      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), accentMat);
      flame.position.y = 1.55;
      grp.add(basin, flame);
    } else if (mapId === 'deepsea') {
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 3.8, 10), ctx.sideMat);
      pylon.position.y = 1.9;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 6, 16), accentMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 3.1;
      grp.add(pylon, ring);
    } else if (mapId === 'cyber') {
      const gate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.4, 0.75), ctx.sideMat);
      gate.position.y = 2.2;
      const neon = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.25, 0.84), accentMat);
      neon.position.y = 3.9;
      grp.add(gate, neon);
    } else {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 2.8, 6), ctx.sideMat);
      pier.position.y = 1.4;
      const crucible = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.09, 6, 12), accentMat);
      crucible.rotation.x = Math.PI / 2;
      crucible.position.y = 2.85;
      grp.add(pier, crucible);
    }
    ctx.vg.add(grp);
  }
}

/**
 * Widen a base arena and layer the shared vertical kit (platforms, moving lifts,
 * jump pads, updrafts) on top. Gameplay coordinates (bounds, obstacles, hazards,
 * spawns) are scaled to match the enlarged geometry; vertical height stays anchored
 * to `k` even when horizontalMul > 1.0 so jump/updraft mechanics remain intact.
 */
export function expandArena(base: ArenaBase, k: number, opts: ArenaExpandOptions = {}): ArenaRuntime {
  const mapId = base.mapId;
  const t = THEMES[mapId];
  const hMul = Math.max(1, opts.horizontalMul ?? 1);
  const kx = k * hMul;
  const root = new THREE.Group();
  root.name = `arena-${mapId}`;
  base.group.scale.set(kx, k, kx);
  root.add(base.group);
  const vg = new THREE.Group();
  vg.name = 'vertical-kit';
  root.add(vg);

  // ---- gameplay data scaled to the enlarged floor ----
  const b = base.bounds;
  if (b.type === 'circle') b.r *= kx;
  else { b.hw *= kx; b.hd *= kx; }
  const baseObsH = mapId === 'lava' ? 2.3 : 2.2;
  for (const o of base.obstacles) {
    o.x *= kx; o.z *= kx; o.hw *= kx; o.hd *= kx;
    o.height = baseObsH * k;
  }
  for (const h of base.hazards) {
    h.x *= kx; h.z *= kx; h.r *= kx; h.hw *= kx; h.hd *= kx;
  }
  for (const s of base.spawns) { s.x *= kx; s.z *= kx; }

  // ---- shared kit materials ----
  const topTex = makeTopTexture(t);
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: t.roughness, metalness: t.metalness });
  const oneWayMat = new THREE.MeshStandardMaterial({
    map: topTex, color: 0xb0bcc6, roughness: Math.min(1, t.roughness + 0.12), metalness: Math.max(t.metalness, 0.45),
    emissive: new THREE.Color(t.edge), emissiveIntensity: 0.06,
    transparent: true, opacity: 0.84, depthWrite: false,
  });
  const sideMat = new THREE.MeshStandardMaterial({ color: t.sideColor, roughness: Math.max(0.35, t.roughness - 0.1), metalness: t.metalness });
  const bottomMat = new THREE.MeshStandardMaterial({ color: t.bottomColor, roughness: 0.85, metalness: 0.3, emissive: new THREE.Color(t.underGlow), emissiveIntensity: 0.1 });
  const trimMat = new THREE.MeshStandardMaterial({ color: t.trimColor, roughness: t.trimRoughness, metalness: mapId === 'dojo' ? 0.08 : 0.62 });

  const ctx: KitCtx = {
    root, vg, t,
    edgeHandles: [], movers: [], platforms: [], pads: [], updrafts: [],
    windTex: makeWindTexture(),
    topMat, oneWayMat, sideMat, bottomMat, trimMat,
    pid: 1, jid: 1, uid: 1,
  };

  const isCircle = b.type === 'circle';
  const hw = isCircle ? b.r : b.hw;
  const hd = isCircle ? b.r : b.hd;
  if (isCircle) {
    layoutLava(ctx, b.r);
  } else {
    const f = makeFrame(hw, hd, false);
    if (mapId === 'deepsea') layoutDeepsea(ctx, f);
    else if (mapId === 'cyber') layoutCyber(ctx, f);
    else layoutDojo(ctx, f);
  }

  if (opts.variant) applyModularLayout(ctx, base, hw, hd, opts.variant);
  if (opts.bossArena) applyBossArenaVariant(ctx, mapId, hw, hd);

  // keep spawn points out from under solid overhead slabs so a standing jump is never head-blocked
  for (const sp of base.spawns) {
    for (let iter = 0; iter < 24; iter++) {
      const blocked = ctx.platforms.some(p =>
        isSolid(p) && p.y - p.height > 2.3 &&
        Math.abs(sp.x - p.x) < p.hw + 0.8 && Math.abs(sp.z - p.z) < p.hd + 0.8);
      if (!blocked) break;
      const l = Math.hypot(sp.x, sp.z) || 1;
      sp.x -= (sp.x / l) * 0.3;
      sp.z -= (sp.z / l) * 0.3;
    }
  }

  initPlatforms(ctx.platforms, 0);

  const result: ArenaRuntime = {
    mapId,
    def: base.def,
    group: root,
    bounds: base.bounds,
    obstacles: base.obstacles,
    hazards: base.hazards,
    spawns: base.spawns,
    platforms: ctx.platforms,
    jumpPads: ctx.pads,
    updrafts: ctx.updrafts,
    environment: base.environment,
    update(time, dt) {
      base.update(time, dt);
      updateMovingPlatforms(ctx.platforms, time);
      animateKit(ctx, time, dt);
    },
    dispose() {
      disposeArenaGroup(vg);
      base.dispose();
      root.removeFromParent();
    },
  };
  return result;
}
