import * as THREE from 'three';

/**
 * CombatTrails — pooled weapon-swing arcs, dash afterimage silhouettes and speed-line streaks.
 *
 * This is the art-layer companion to `FxSystem` (which owns impacts, explosions, presets).
 * It is intentionally standalone (no gameplay imports) so battle.ts / main.ts can opt in:
 *
 *   const trails = new CombatTrails();          // or getCombatTrails(root)
 *   root.add(trails.group);
 *   trails.weaponSwing(f.x, f.y + 1.0, f.z, f.yaw, color, range, arcDeg, pitch, undefined, 0.2, power);
 *   trails.afterimage(f.x, f.y, f.z, f.yaw, color, 0.26, 1);
 *   trails.dashBurst(f.x, f.y + 0.9, f.z, dx, dz, color, power, 5);
 *   // every frame:  trails.update(dt);
 *   // quality:      trails.setQuality(q);
 *   // round reset:  trails.reset();
 *   // teardown:     trails.dispose();
 *
 * Note: `src/art/vertical/AerialTrail.ts` stays owned by battle.ts (air-dash ribbon trail); do not
 * duplicate it here — CombatTrails only covers melee swing slices, afterimages and dash speed lines.
 */

interface ArcItem {
  holder: THREE.Group;
  tilt: THREE.Group;
  bank: THREE.Group;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  range: number;
  life: number; max: number;
  delay: number;
  yaw: number;
  yawOffset: number;
  alpha: number;
  active: boolean;
}

interface GhostItem {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  life: number; max: number;
  alpha: number;
  w: number; h: number;
  active: boolean;
}

interface StreakItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  dx: number; dz: number;
  speed: number;
  length: number;
  width: number;
  life: number; max: number;
  alpha: number;
  active: boolean;
}

const MAX_ARCS = 18;
const MAX_GHOSTS = 10;
const MAX_STREAKS = 14;

const ARC_BUCKET = 24;
const INNER_BUCKET = 20;
const arcGeoCache = new Map<string, THREE.BufferGeometry>();

const ARC_VERT = /* glsl */`
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uInner;
  uniform float uArc;
  varying vec2 vP;
  void main() {
    float r = length(vP);
    float rr = clamp((r - uInner) / max(0.001, 1.0 - uInner), 0.0, 1.0);
    float edge = smoothstep(0.74, 0.9, rr) * (1.0 - smoothstep(0.95, 1.0, rr));
    float trail = smoothstep(0.04, 0.5, rr) * (1.0 - smoothstep(0.45, 0.9, rr));
    float core = smoothstep(0.84, 0.915, rr) * (1.0 - smoothstep(0.95, 0.99, rr));
    float ang = 1.0;
    float head = 0.0;
    float fibre = 0.0;
    float a = atan(vP.y, vP.x);
    if (a < 0.0) a += 6.28318530718;
    if (uArc > 0.0) {
      float t = clamp(a / uArc, 0.0, 1.0);
      ang = smoothstep(0.0, 0.5, t) * (1.0 - smoothstep(0.975, 1.0, t));
      head = smoothstep(0.7, 0.86, t) * (1.0 - smoothstep(0.92, 1.0, t));
      fibre = (sin(rr * 26.0 - t * 14.0) * 0.5 + 0.5) * smoothstep(0.3, 0.8, t) * trail;
    } else {
      ang = 0.86 + 0.14 * sin(atan(vP.y, vP.x) * 3.0);
      head = 0.28 * smoothstep(0.75, 0.95, rr);
    }
    float alpha = (trail * ang * 0.26 + edge * ang * 0.48 + core * ang * 0.34 + head * 0.52 + core * head * 0.3 + fibre * 0.22) * uOpacity;
    alpha = min(alpha, 0.78);
    if (alpha < 0.004) discard;
    vec3 col = mix(uColor, vec3(1.0, 0.94, 0.86), clamp(core * (0.16 + head * 0.4) + head * 0.28, 0.0, 0.52));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function arcGeometry(inner: number, arc: number): { geo: THREE.BufferGeometry; inner: number; arc: number; full: boolean } {
  const full = arc >= 6.1;
  const ib = Math.round(inner * INNER_BUCKET) / INNER_BUCKET;
  const ab = full ? 0 : Math.round(arc * ARC_BUCKET) / ARC_BUCKET;
  const key = full ? `f_${ib}` : `${ib}_${ab}`;
  let geo = arcGeoCache.get(key);
  if (!geo) {
    const a = full ? Math.PI * 2 : ab;
    const segs = full ? 36 : Math.max(10, Math.ceil((a * 180) / Math.PI / 9));
    geo = new THREE.RingGeometry(ib, 1.0, segs, 1, 0, a);
    arcGeoCache.set(key, geo);
  }
  return { geo, inner: ib, arc: ab, full };
}

function autoBank(pitch: number, arcDeg: number): number {
  if (arcDeg >= 300) return 0;
  const mag = Math.min(1.25, 0.42 + Math.abs(pitch) * 1.15);
  return pitch < -0.05 ? -mag : mag;
}

function softBlobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.2)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Mech-like glowing silhouette ghost for afterimages. */
function silhouetteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d')!;
  const blob = (x: number, y: number, rx: number, ry: number, a: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.62, `rgba(255,255,255,${a * 0.62})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  };
  // legs
  blob(25, 104, 7, 20, 0.5);
  blob(39, 104, 7, 20, 0.5);
  // torso
  blob(32, 68, 17, 26, 0.72);
  // shoulders
  blob(14, 46, 10, 12, 0.6);
  blob(50, 46, 10, 12, 0.6);
  // arms
  blob(9, 66, 6, 18, 0.45);
  blob(55, 66, 6, 18, 0.45);
  // head
  blob(32, 28, 8, 9, 0.68);
  // chest core hot spot
  blob(32, 60, 6, 6, 0.5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Pooled melee / dash trails. All buffers are fixed-size; no per-frame allocations.
 */
export class CombatTrails {
  readonly group = new THREE.Group();

  private arcs: ArcItem[] = [];
  private arcCursor = 0;
  private ghosts: GhostItem[] = [];
  private ghostCursor = 0;
  private streaks: StreakItem[] = [];
  private streakCursor = 0;
  private density = 1;
  private quadGeo: THREE.PlaneGeometry;
  private blobTex: THREE.CanvasTexture;
  private ghostTex: THREE.CanvasTexture;
  private ghostMatBase: THREE.SpriteMaterial;
  private streakMatBase: THREE.MeshBasicMaterial;

  constructor() {
    this.group.name = 'combat-trails';
    this.quadGeo = new THREE.PlaneGeometry(1, 1);
    this.blobTex = softBlobTexture();
    this.ghostTex = silhouetteTexture();

    // ---- swing arcs (holder → tilt(pitch) → bank(roll) → mesh) ----
    for (let i = 0; i < MAX_ARCS; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(0xffffff) },
          uOpacity: { value: 0 },
          uInner: { value: 0.3 },
          uArc: { value: 1.6 },
        },
        vertexShader: ARC_VERT,
        fragmentShader: ARC_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const holder = new THREE.Group();
      const tilt = new THREE.Group();
      const bank = new THREE.Group();
      // A valid default arc keeps the pool drawable during the warm-up pass; spawnArc swaps in the real one.
      const mesh = new THREE.Mesh(arcGeometry(0.3, Math.PI * 0.6).geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;
      bank.add(mesh);
      tilt.add(bank);
      holder.add(tilt);
      holder.visible = false;
      this.group.add(holder);
      this.arcs.push({ holder, tilt, bank, mesh, mat, range: 1, life: 0, max: 1, delay: 0, yaw: 0, yawOffset: 0, alpha: 1, active: false });
    }

    // ---- afterimage ghosts (sprites) ----
    this.ghostMatBase = new THREE.SpriteMaterial({ map: this.ghostTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true });
    for (let i = 0; i < MAX_GHOSTS; i++) {
      const mat = this.ghostMatBase.clone();
      mat.map = this.ghostTex;
      const sp = new THREE.Sprite(mat);
      sp.center.set(0.5, 0);
      sp.visible = false;
      sp.renderOrder = 5;
      this.group.add(sp);
      this.ghosts.push({ sprite: sp, mat, life: 0, max: 1, alpha: 0.5, w: 1, h: 2, active: false });
    }

    // ---- dash speed lines (ground-plane-ish additive quads) ----
    this.streakMatBase = new THREE.MeshBasicMaterial({ map: this.blobTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < MAX_STREAKS; i++) {
      const mat = this.streakMatBase.clone();
      mat.map = this.blobTex;
      const mesh = new THREE.Mesh(this.quadGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.streaks.push({ mesh, mat, dx: 0, dz: 1, speed: 0, length: 1, width: 0.12, life: 0, max: 1, alpha: 1, active: false });
    }
  }

  /** Particle density: low 0.5 / mid 0.8 / high 1. Core swing arc always spawns. */
  setQuality(q: 'low' | 'mid' | 'high'): void {
    this.density = q === 'low' ? 0.5 : q === 'mid' ? 0.8 : 1;
  }

  /**
   * Weapon swing slice along the attack plane (auto-banked diagonal / vertical crescent).
   * Spawns a main arc plus trailing echo arcs when quality allows.
   */
  weaponSwing(x: number, y: number, z: number, yaw: number, color: number, range: number, arcDeg: number, pitch = 0, roll?: number, life = 0.2, power = 1): void {
    const arc = (arcDeg * Math.PI) / 180;
    const inner = Math.max(0.1, Math.min(0.9, 1 - 0.75 / Math.max(range, 0.6)));
    const sg = arcGeometry(inner, arc);
    const bank = sg.full ? 0 : (roll !== undefined ? THREE.MathUtils.clamp(roll, -Math.PI / 2, Math.PI / 2) : autoBank(pitch, arcDeg));
    const pw = Math.max(0.6, Math.min(1.5, 0.8 + 0.2 * power));

    // main arc
    this.spawnArc(x, y, z, yaw, color, range * (0.96 + 0.06 * power), sg, pitch, bank, life, 0, 0, 0.86, true);

    // echo arcs: slightly delayed, wider, rotated behind the cut
    const echoes = this.density >= 0.8 ? 2 : 1;
    for (let e = 0; e < echoes; e++) {
      const k = e + 1;
      this.spawnArc(
        x, y + 0.02 * k, z,
        yaw, color,
        range * (1 + 0.08 * k) * pw,
        sg, pitch, bank + (bank >= 0 ? 0.06 : -0.06) * k,
        life * (1 + 0.12 * k), 0.035 * k, -0.22 * k, 0.4 - 0.1 * k, false,
      );
    }
  }

  private spawnArc(
    x: number, y: number, z: number, yaw: number, color: number, range: number,
    sg: { geo: THREE.BufferGeometry; inner: number; arc: number; full: boolean },
    pitch: number, bank: number, life: number, delay: number, yawOffset: number, alpha: number, main: boolean,
  ): void {
    let slot: ArcItem | null = null;
    for (let k = 0; k < MAX_ARCS; k++) {
      const i = (this.arcCursor + k) % MAX_ARCS;
      if (!this.arcs[i].active) { slot = this.arcs[i]; this.arcCursor = (i + 1) % MAX_ARCS; break; }
    }
    if (!slot) { slot = this.arcs[this.arcCursor]; this.arcCursor = (this.arcCursor + 1) % MAX_ARCS; }
    slot.active = true;
    slot.mesh.geometry = sg.geo;
    slot.mesh.rotation.set(-Math.PI / 2, 0, sg.full ? 0 : -Math.PI / 2 - sg.arc / 2);
    slot.bank.rotation.z = sg.full ? 0 : bank;
    slot.tilt.rotation.x = sg.full ? -pitch : -pitch * 0.55;
    slot.holder.position.set(x, y, z);
    slot.yaw = yaw;
    slot.yawOffset = yawOffset;
    slot.holder.rotation.y = yaw + yawOffset;
    slot.holder.scale.setScalar(range);
    slot.holder.visible = delay <= 0;
    slot.range = range;
    slot.life = life; slot.max = life;
    slot.delay = delay;
    slot.alpha = alpha;
    slot.mat.uniforms.uColor.value.setHex(color);
    slot.mat.uniforms.uOpacity.value = delay <= 0 ? alpha : 0;
    slot.mat.uniforms.uInner.value = sg.inner;
    slot.mat.uniforms.uArc.value = sg.full ? 0 : sg.arc;
    if (main) slot.mesh.renderOrder = 7;
  }

  /** Dash afterimage silhouette (camera-facing additive sprite that lingers and fades). */
  afterimage(x: number, y: number, z: number, _yaw: number, color: number, life = 0.26, scale = 1, power = 1): void {
    if (this.density < 0.8 && Math.random() < 0.5) return;
    let slot: GhostItem | null = null;
    for (let k = 0; k < MAX_GHOSTS; k++) {
      const i = (this.ghostCursor + k) % MAX_GHOSTS;
      if (!this.ghosts[i].active) { slot = this.ghosts[i]; this.ghostCursor = (i + 1) % MAX_GHOSTS; break; }
    }
    if (!slot) { slot = this.ghosts[this.ghostCursor]; this.ghostCursor = (this.ghostCursor + 1) % MAX_GHOSTS; }
    const w = 1.25 * scale;
    const h = 2.3 * scale;
    slot.active = true;
    slot.life = life; slot.max = life;
    slot.alpha = Math.min(0.45, 0.26 + 0.12 * power) * (0.75 + 0.25 * this.density);
    slot.w = w; slot.h = h;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.set(w, h, 1);
    slot.sprite.visible = true;
  }

  /** Dash speed-line burst along (dirX, dirZ). */
  dashBurst(x: number, y: number, z: number, dirX: number, dirZ: number, color: number, power = 1, count = 5): void {
    const l = Math.hypot(dirX, dirZ) || 1;
    const dx = dirX / l, dz = dirZ / l;
    const px = -dz, pz = dx; // lateral
    const n = Math.max(1, Math.round(count * Math.max(0.5, this.density)));
    for (let i = 0; i < n; i++) {
      let slot: StreakItem | null = null;
      for (let k = 0; k < MAX_STREAKS; k++) {
        const idx = (this.streakCursor + k) % MAX_STREAKS;
        if (!this.streaks[idx].active) { slot = this.streaks[idx]; this.streakCursor = (idx + 1) % MAX_STREAKS; break; }
      }
      if (!slot) { slot = this.streaks[this.streakCursor]; this.streakCursor = (this.streakCursor + 1) % MAX_STREAKS; }
      const lat = (Math.random() - 0.5) * 1.3;
      const back = 0.6 + Math.random() * 1.8;
      const up = (Math.random() - 0.35) * 1.3;
      const len = (2.2 + Math.random() * 2.4) * (0.75 + power * 0.35);
      const wid = 0.08 + Math.random() * 0.1;
      slot.active = true;
      slot.dx = dx; slot.dz = dz;
      slot.speed = (9 + Math.random() * 7) * (0.7 + power * 0.4);
      slot.length = len; slot.width = wid;
      slot.life = 0.16 + Math.random() * 0.1; slot.max = slot.life;
      slot.alpha = 0.4 + Math.random() * 0.2;
      slot.mat.color.setHex(color);
      slot.mat.opacity = slot.alpha;
      slot.mesh.position.set(x + px * lat - dx * back, y + up, z + pz * lat - dz * back);
      slot.mesh.rotation.set((Math.random() - 0.5) * 0.35, Math.atan2(-dz, dx), (Math.random() - 0.5) * 0.3);
      slot.mesh.scale.set(len, wid, 1);
      slot.mesh.visible = true;
    }
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);

    // ---- arcs ----
    for (const a of this.arcs) {
      if (!a.active) continue;
      if (a.delay > 0) {
        a.delay -= step;
        if (a.delay > 0) continue;
        a.holder.visible = true;
      }
      a.life -= step;
      if (a.life <= 0) { a.active = false; a.holder.visible = false; continue; }
      const k = 1 - Math.max(0, a.life) / a.max;
      a.mat.uniforms.uOpacity.value = Math.pow(1 - k, 1.25) * a.alpha;
      a.holder.scale.setScalar(a.range * (1 + k * 0.1));
    }

    // ---- ghosts ----
    for (const g of this.ghosts) {
      if (!g.active) continue;
      g.life -= step;
      if (g.life <= 0) { g.active = false; g.sprite.visible = false; continue; }
      const k = 1 - g.life / g.max;
      const pop = 0.9 + 0.18 * (1 - Math.pow(1 - Math.min(1, k / 0.35), 2));
      g.sprite.scale.set(g.w * pop, g.h * pop, 1);
      g.mat.opacity = g.alpha * Math.min(1, k / 0.08) * Math.pow(1 - k, 1.5);
    }

    // ---- streaks ----
    for (const s of this.streaks) {
      if (!s.active) continue;
      s.life -= step;
      if (s.life <= 0) { s.active = false; s.mesh.visible = false; continue; }
      const k = 1 - s.life / s.max;
      s.mesh.position.x += s.dx * s.speed * step;
      s.mesh.position.z += s.dz * s.speed * step;
      s.mesh.scale.set(s.length * (1 + k * 0.5), s.width * (1 - k * 0.6), 1);
      s.mat.opacity = s.alpha * Math.pow(1 - k, 1.4);
    }
  }

  reset(): void {
    for (const a of this.arcs) { a.active = false; a.holder.visible = false; }
    for (const g of this.ghosts) { g.active = false; g.sprite.visible = false; }
    for (const s of this.streaks) { s.active = false; s.mesh.visible = false; }
  }

  dispose(): void {
    for (const a of this.arcs) a.mat.dispose();
    for (const g of this.ghosts) g.mat.dispose();
    for (const s of this.streaks) s.mat.dispose();
    this.ghostMatBase.dispose();
    this.streakMatBase.dispose();
    for (const geo of arcGeoCache.values()) geo.dispose();
    arcGeoCache.clear();
    this.quadGeo.dispose();
    this.blobTex.dispose();
    this.ghostTex.dispose();
    this.group.removeFromParent();
  }
}

let sharedTrails: CombatTrails | null = null;

/** Shared singleton for callers outside battle (re-attaches to `parent` when given). */
export function getCombatTrails(parent?: THREE.Object3D | null): CombatTrails {
  if (!sharedTrails) sharedTrails = new CombatTrails();
  if (parent && sharedTrails.group.parent !== parent) parent.add(sharedTrails.group);
  return sharedTrails;
}

export function disposeCombatTrails(): void {
  if (!sharedTrails) return;
  sharedTrails.dispose();
  sharedTrails = null;
}
