import * as THREE from 'three';
import { PooledLight } from './art/lighting/PooledLight';

interface ParticleData {
  life: number; max: number;
  vx: number; vy: number; vz: number;
  gravity: number;
  size: number;
  active: boolean;
}

interface RingItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number; max: number;
  r0: number; r1: number;
  y: number;
  active: boolean;
}

interface SlashItem {
  holder: THREE.Group;
  tilt: THREE.Group;
  bank: THREE.Group;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  range: number;
  life: number; max: number;
  active: boolean;
}

interface FlashItem {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  life: number; max: number;
  size: number;
  active: boolean;
}

interface SmokeItem {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vx: number; vy: number; vz: number;
  gravity: number;
  drag: number;
  size: number;
  grow: number;
  alpha: number;
  life: number; max: number;
  active: boolean;
}

interface ShardData {
  px: number; py: number; pz: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  vrx: number; vry: number; vrz: number;
  sx: number; sy: number; sz: number;
  gravity: number;
  life: number; max: number;
  bounces: number;
  rest: boolean;
  active: boolean;
}

interface DecalItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number; max: number;
  size: number;
  alpha: number;
  active: boolean;
}

export type DecalKind = 'scorch' | 'crack';

const MAX_PARTICLES = 720;
const MAX_RINGS = 24;
const MAX_SLASHES = 20;
const MAX_FLASHES = 24;
const MAX_SMOKES = 24;
const MAX_SHARDS = 96;
const MAX_SCORCH = 8;
const MAX_CRACK = 6;
const SHARD_FLOOR = 0.045;

const dummy = new THREE.Object3D();

const SLASH_VERT = /* glsl */`
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SLASH_FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uInner;
  uniform float uArc;
  varying vec2 vP;
  void main() {
    float r = length(vP);
    float rr = clamp((r - uInner) / max(0.001, 1.0 - uInner), 0.0, 1.0);
    // outer blade band + soft inner trail + razor-thin hot core line
    float outer = smoothstep(0.68, 0.88, rr) * (1.0 - smoothstep(0.94, 1.0, rr));
    float trail = smoothstep(0.02, 0.55, rr) * (1.0 - smoothstep(0.5, 0.92, rr));
    float core = smoothstep(0.78, 0.89, rr) * (1.0 - smoothstep(0.945, 0.99, rr));
    float ang = 1.0;
    float head = 0.0;
    float streak = 0.0;
    float a = atan(vP.y, vP.x);
    if (a < 0.0) a += 6.28318530718;
    if (uArc > 0.0) {
      float t = clamp(a / uArc, 0.0, 1.0);
      // tail fades in, leading edge is crisp and bright
      ang = smoothstep(0.0, 0.55, t) * (1.0 - smoothstep(0.965, 1.0, t));
      head = smoothstep(0.64, 0.83, t) * (1.0 - smoothstep(0.9, 1.0, t));
      // angular fibres: reads as motion streaks trailing the edge
      streak = (sin(rr * 23.0 + t * 11.0) * 0.5 + 0.5) * smoothstep(0.35, 0.85, t) * trail;
    } else {
      float t = a / 6.28318530718;
      ang = 0.84 + 0.16 * sin(t * 18.85 + rr * 6.0);
      head = 0.32 * smoothstep(0.72, 0.95, rr);
      streak = (sin(rr * 21.0 + a * 5.0) * 0.5 + 0.5) * trail * 0.55;
    }
    float alpha = (trail * ang * 0.28 + outer * ang * 0.46 + core * ang * 0.34
      + head * 0.55 + core * head * 0.35 + streak * 0.22) * uOpacity;
    alpha = min(alpha, 0.78);
    if (alpha < 0.004) discard;
    vec3 col = mix(uColor, vec3(1.0, 0.94, 0.86), clamp(core * (0.16 + head * 0.4) + head * 0.3, 0.0, 0.55));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const texCache: {
  ring?: THREE.CanvasTexture;
  spark?: THREE.CanvasTexture;
  flash?: THREE.CanvasTexture;
  smoke?: THREE.CanvasTexture;
  scorch?: THREE.CanvasTexture;
  crack?: THREE.CanvasTexture;
} = {};

function ringTexture(): THREE.CanvasTexture {
  if (texCache.ring) return texCache.ring;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 16, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.82, 'rgba(255,255,255,1)');
  g.addColorStop(0.9, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.ring = t;
  return t;
}

function sparkTexture(): THREE.CanvasTexture {
  if (texCache.spark) return texCache.spark;
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 16);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.spark = t;
  return t;
}

/** Hot core + four-point star flare used for muzzle flashes, crits and parries. */
function flashTexture(): THREE.CanvasTexture {
  if (texCache.flash) return texCache.flash;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.globalCompositeOperation = 'lighter';
  const ray = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    const lg = ctx.createLinearGradient(x0, y0, x1, y1);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = lg;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  ray(2, 32, 62, 32, 3);
  ray(32, 2, 32, 62, 3);
  ray(10, 10, 54, 54, 1.6);
  ray(54, 10, 10, 54, 1.6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.flash = t;
  return t;
}

/** Soft multi-lobe puff for smoke sprites (tinted by material colour). */
function smokeTexture(): THREE.CanvasTexture {
  if (texCache.smoke) return texCache.smoke;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const blob = (x: number, y: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  blob(32, 32, 28, 0.5);
  blob(22, 26, 19, 0.42);
  blob(42, 24, 18, 0.4);
  blob(27, 42, 18, 0.38);
  blob(43, 41, 17, 0.36);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.smoke = t;
  return t;
}

/** Ground scorch mark: dark soot radial with irregular flecks (alpha-blended). */
function scorchTexture(): THREE.CanvasTexture {
  if (texCache.scorch) return texCache.scorch;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(12,8,6,0.92)');
  g.addColorStop(0.38, 'rgba(18,12,8,0.78)');
  g.addColorStop(0.72, 'rgba(26,17,11,0.4)');
  g.addColorStop(1, 'rgba(30,20,12,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  // deterministic-ish soot flecks & streaks
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + i * 0.37;
    const d = 16 + ((i * 53) % 30);
    const r = 4 + ((i * 7) % 9);
    const x = 64 + Math.cos(a) * d;
    const y = 64 + Math.sin(a) * d;
    const fg = ctx.createRadialGradient(x, y, 0, x, y, r);
    fg.addColorStop(0, 'rgba(8,5,4,0.34)');
    fg.addColorStop(1, 'rgba(8,5,4,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.scorch = t;
  return t;
}

/** Ground crack mark: jagged radial fracture lines. */
function crackTexture(): THREE.CanvasTexture {
  if (texCache.crack) return texCache.crack;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  const spokes = 11;
  for (let s = 0; s < spokes; s++) {
    const base = (s / spokes) * Math.PI * 2 + (s % 2 ? 0.17 : -0.11);
    const len = 34 + ((s * 29) % 26);
    let x = 64 + Math.cos(base) * 5;
    let y = 64 + Math.sin(base) * 5;
    let ang = base;
    for (let k = 0; k < 4; k++) {
      const seg = len / 4;
      const nx = x + Math.cos(ang) * seg;
      const ny = y + Math.sin(ang) * seg;
      ctx.strokeStyle = `rgba(7,5,4,${0.82 - k * 0.17})`;
      ctx.lineWidth = Math.max(0.8, 2.6 - k * 0.55);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      x = nx; y = ny;
      ang = base + (k % 2 ? 0.42 : -0.36) + ((s * 13 + k * 7) % 5 - 2) * 0.06;
      if (k === 1 && s % 3 === 0) {
        // short side branch
        const ba = ang + 0.9;
        ctx.strokeStyle = 'rgba(7,5,4,0.45)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ba) * seg * 0.7, y + Math.sin(ba) * seg * 0.7);
        ctx.stroke();
      }
    }
  }
  const cg = ctx.createRadialGradient(64, 64, 0, 64, 64, 13);
  cg.addColorStop(0, 'rgba(5,4,3,0.75)');
  cg.addColorStop(1, 'rgba(5,4,3,0)');
  ctx.fillStyle = cg;
  ctx.fillRect(40, 40, 48, 48);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.crack = t;
  return t;
}

function releaseTextures(): void {
  for (const k of ['ring', 'spark', 'flash', 'smoke', 'scorch', 'crack'] as const) {
    const t = texCache[k];
    if (t) { t.dispose(); delete texCache[k]; }
  }
}

const slashGeoCache = new Map<string, THREE.BufferGeometry>();
const ARC_BUCKET = 24; // radians → 7.5° buckets (2π/24 = 0.2618)
const INNER_BUCKET = 20;

/** Cached quantised slash ring geometry: arc buckets of 7.5°, inner radius buckets of 0.05. */
function slashGeometry(inner: number, arc: number): { geo: THREE.BufferGeometry; inner: number; arc: number; full: boolean } {
  const full = arc >= 6.1;
  const ib = Math.round(inner * INNER_BUCKET) / INNER_BUCKET;
  const ab = full ? 0 : Math.round(arc * ARC_BUCKET) / ARC_BUCKET;
  const key = full ? `f_${ib}` : `${ib}_${ab}`;
  let geo = slashGeoCache.get(key);
  if (!geo) {
    const a = full ? Math.PI * 2 : ab;
    const segs = full ? 36 : Math.max(10, Math.ceil((a * 180) / Math.PI / 9));
    geo = new THREE.RingGeometry(ib, 1.0, segs, 1, 0, a);
    slashGeoCache.set(key, geo);
  }
  return { geo, inner: ib, arc: ab, full };
}

/**
 * Bank angle that turns a near-flat swing into a diagonal / near-vertical crescent along the
 * attack plane. Full rings (>= 300°) stay horizontal (spin / slam shockwaves).
 */
function autoBank(pitch: number, arcDeg: number): number {
  if (arcDeg >= 300) return 0;
  const mag = Math.min(1.25, 0.42 + Math.abs(pitch) * 1.15);
  return pitch < -0.05 ? -mag : mag;
}

const _col = new THREE.Color();
const _col2 = new THREE.Color();

/** Pooled combat FX: instanced sparks, shards, shockwave rings, oriented slash arcs, flashes, smoke, decals and pooled lights. */
export class FxSystem {
  group = new THREE.Group();
  /** Pooled dynamic point lights (high 6 / mid 4 / low 2); every flash routes through here. */
  readonly lights: PooledLight;

  private pMesh: THREE.InstancedMesh;
  private pData: ParticleData[] = [];
  private pPos: THREE.Vector3[] = [];
  private pCursor = 0;
  private rings: RingItem[] = [];
  private slashes: SlashItem[] = [];
  private flashes: FlashItem[] = [];
  private fCursor = 0;
  private smokes: SmokeItem[] = [];
  private sCursor = 0;
  private shardMesh: THREE.InstancedMesh;
  private shards: ShardData[] = [];
  private shCursor = 0;
  private scorchPool: DecalItem[] = [];
  private crackPool: DecalItem[] = [];
  private dCursor = 0;
  private quadGeo: THREE.PlaneGeometry;
  private qFactor = 1;
  private fpCamPos: THREE.Vector3 | null = null;

  /** Enable near-camera flash culling in first-person mode so point-blank bursts never white out the lens. */
  setFpCull(camPos: THREE.Vector3 | null): void {
    if (!camPos) { this.fpCamPos = null; return; }
    if (!this.fpCamPos) this.fpCamPos = new THREE.Vector3();
    this.fpCamPos.copy(camPos);
  }

  constructor() {
    // ---- sparks (additive instanced billboards) ----
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ map: sparkTexture(), color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    this.pMesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pMesh.frustumCulled = false;
    this.pMesh.renderOrder = 6;
    this.pMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3);
    dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pData.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, gravity: 0, size: 0.1, active: false });
      this.pPos.push(new THREE.Vector3());
      this.pMesh.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(this.pMesh);

    // ---- shared unit quad for rings & decals ----
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    // ---- shockwave rings ----
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat2 = new THREE.MeshBasicMaterial({ map: ringTexture(), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(this.quadGeo, mat2);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.rings.push({ mesh, mat: mat2, life: 0, max: 1, r0: 1, r1: 2, y: 0.06, active: false });
    }

    // ---- slash arcs (holder → tilt(pitch) → bank(roll around forward) → mesh) ----
    for (let i = 0; i < MAX_SLASHES; i++) {
      const mat3 = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(0xffffff) },
          uOpacity: { value: 0 },
          uInner: { value: 0.3 },
          uArc: { value: 1.6 },
        },
        vertexShader: SLASH_VERT,
        fragmentShader: SLASH_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const holder = new THREE.Group();
      const tilt = new THREE.Group();
      const bank = new THREE.Group();
      // A valid default arc keeps the pool drawable during the warm-up pass; slash() swaps in the real one.
      const mesh3 = new THREE.Mesh(slashGeometry(0.3, Math.PI * 0.6).geo, mat3);
      mesh3.visible = false;
      mesh3.frustumCulled = false;
      mesh3.renderOrder = 7;
      bank.add(mesh3);
      tilt.add(bank);
      holder.add(tilt);
      holder.visible = false;
      this.group.add(holder);
      this.slashes.push({ holder, tilt, bank, mesh: mesh3, mat: mat3, range: 1, life: 0, max: 1, active: false });
    }

    // ---- flash sprites ----
    for (let i = 0; i < MAX_FLASHES; i++) {
      const fm = new THREE.SpriteMaterial({ map: flashTexture(), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
      const sp = new THREE.Sprite(fm);
      sp.visible = false;
      sp.renderOrder = 8;
      this.group.add(sp);
      this.flashes.push({ sprite: sp, mat: fm, life: 0, max: 1, size: 1, active: false });
    }

    // ---- smoke puffs (normal-blended sprites) ----
    for (let i = 0; i < MAX_SMOKES; i++) {
      const sm = new THREE.SpriteMaterial({ map: smokeTexture(), color: 0x4a4642, transparent: true, opacity: 0, depthWrite: false, depthTest: true });
      const sp = new THREE.Sprite(sm);
      sp.visible = false;
      sp.renderOrder = 4;
      this.group.add(sp);
      this.smokes.push({ sprite: sp, mat: sm, vx: 0, vy: 0, vz: 0, gravity: -0.8, drag: 1.1, size: 0.4, grow: 1.4, alpha: 0.36, life: 0, max: 1, active: false });
    }

    // ---- solid shards / shells (lit instanced chunks) ----
    const shardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.5 });
    this.shardMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), shardMat, MAX_SHARDS);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.renderOrder = 1;
    this.shardMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHARDS * 3), 3);
    dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shards.push({
        px: 0, py: -100, pz: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0,
        sx: 0.1, sy: 0.1, sz: 0.1, gravity: 15, life: 0, max: 1, bounces: 0, rest: false, active: false,
      });
      this.shardMesh.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(this.shardMesh);

    // ---- ground decals (scorch + crack) ----
    this.scorchPool = this.makeDecalPool(MAX_SCORCH, scorchTexture());
    this.crackPool = this.makeDecalPool(MAX_CRACK, crackTexture());

    // ---- pooled dynamic lights ----
    this.lights = new PooledLight(this.group);
  }

  private makeDecalPool(count: number, tex: THREE.CanvasTexture): DecalItem[] {
    const out: DecalItem[] = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.quadGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      out.push({ mesh, mat, life: 0, max: 1, size: 1, alpha: 0, active: false });
    }
    return out;
  }

  /** Scale particle counts (low 0.55 / mid 0.82 / high 1) and forward the pooled light budget. */
  setQuality(q: 'low' | 'mid' | 'high'): void {
    this.qFactor = q === 'low' ? 0.55 : q === 'mid' ? 0.82 : 1;
    this.lights.setQuality(q);
  }

  spawnParticle(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, size: number, life: number, gravity: number): void {
    let idx = -1;
    for (let k = 0; k < MAX_PARTICLES; k++) {
      const i = (this.pCursor + k) % MAX_PARTICLES;
      if (!this.pData[i].active) { idx = i; break; }
    }
    if (idx < 0) idx = this.pCursor;
    this.pCursor = (idx + 1) % MAX_PARTICLES;
    const d = this.pData[idx];
    d.active = true; d.life = life; d.max = life; d.vx = vx; d.vy = vy; d.vz = vz; d.size = size; d.gravity = gravity;
    this.pPos[idx].set(x, y, z);
    const c = this.pMesh.instanceColor as THREE.InstancedBufferAttribute;
    c.setXYZ(idx, color.r, color.g, color.b);
    c.needsUpdate = true;
  }

  /** Spherical-ish burst (up-biased) around a point; optional horizontal push (dirX, dirZ). */
  burst(x: number, y: number, z: number, color: number, count: number, speed: number, life = 0.5, size = 0.16, gravity = 9, dirX = 0, dirZ = 0, spread = 1): void {
    _col.setHex(color);
    const n = Math.max(1, Math.round(count * this.qFactor));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 0.9 + 0.15;
      const sp = speed * (0.35 + Math.random() * 0.75);
      const vx = Math.cos(a) * sp + dirX * speed * 0.55;
      const vz = Math.sin(a) * sp + dirZ * speed * 0.55;
      const vy = up * sp * (0.6 + spread * 0.4);
      this.spawnParticle(x + (Math.random() - 0.5) * 0.4, y + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.4, vx, vy, vz, _col, size * (0.6 + Math.random() * 0.9), life * (0.6 + Math.random() * 0.7), gravity);
    }
  }

  /** Directional cone of sparks along (dx, dy, dz): weapon-normal / knockback-direction hit sparks. */
  burstDir(x: number, y: number, z: number, color: number, count: number, speed: number, dx: number, dy: number, dz: number, cone = 0.55, life = 0.32, size = 0.14, gravity = 7): void {
    _col.setHex(color);
    const n = Math.max(1, Math.round(count * this.qFactor));
    const l = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / l, uy = dy / l, uz = dz / l;
    for (let i = 0; i < n; i++) {
      let rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      const rd = rx * ux + ry * uy + rz * uz;
      let px = rx - ux * rd, py = ry - uy * rd, pz = rz - uz * rd;
      const pl = Math.hypot(px, py, pz) || 1;
      px /= pl; py /= pl; pz /= pl;
      const spread = cone * Math.sqrt(Math.random());
      const cs = Math.cos(spread), sn = Math.sin(spread);
      const sp = speed * (0.4 + Math.random() * 0.8);
      const vx = (ux * cs + px * sn) * sp;
      const vy = (uy * cs + py * sn) * sp;
      const vz = (uz * cs + pz * sn) * sp;
      this.spawnParticle(x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.3, z + (Math.random() - 0.5) * 0.3, vx, vy, vz, _col, size * (0.6 + Math.random() * 0.9), life * (0.55 + Math.random() * 0.7), gravity);
    }
  }

  /** Expanding shockwave ring (soft textured band). */
  ring(x: number, z: number, color: number, r0: number, r1: number, life: number, y = 0.06): void {
    let slot: RingItem | null = null;
    for (const r of this.rings) if (!r.active) { slot = r; break; }
    if (!slot) slot = this.rings[0];
    slot.active = true; slot.life = life; slot.max = life; slot.r0 = r0; slot.r1 = r1; slot.y = y;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.5;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(Math.max(0.01, r0));
    slot.mesh.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI);
    slot.mesh.visible = true;
  }

  /**
   * Shader slash arc: bright leading edge, trailing fade. arcDeg >= 350 is a full ring.
   * The arc is centred on the holder's forward (+Z, i.e. `yaw`) and lies in the attack plane:
   * non-full arcs are auto-banked into a diagonal / near-vertical crescent (bank from `pitch`
   * sign & magnitude), `roll` overrides that bank in radians (0 = flat, ±≈1.2 = near vertical),
   * and `pitch` tilts / raises the plane. Full rings stay horizontal.
   */
  slash(x: number, z: number, yaw: number, color: number, range: number, arcDeg: number, life = 0.22, y = 1.0, pitch = 0, roll?: number): void {
    let slot: SlashItem | null = null;
    for (const s of this.slashes) if (!s.active) { slot = s; break; }
    if (!slot) slot = this.slashes[0];
    const arc = (arcDeg * Math.PI) / 180;
    const inner = Math.max(0.1, Math.min(0.9, 1 - 0.75 / Math.max(range, 0.6)));
    const sg = slashGeometry(inner, arc);
    slot.mesh.geometry = sg.geo;
    slot.mesh.rotation.set(-Math.PI / 2, 0, sg.full ? 0 : -Math.PI / 2 - sg.arc / 2);
    const bank = sg.full ? 0 : (roll !== undefined ? THREE.MathUtils.clamp(roll, -Math.PI / 2, Math.PI / 2) : autoBank(pitch, arcDeg));
    slot.bank.rotation.z = bank;
    slot.tilt.rotation.x = sg.full ? -pitch : -pitch * 0.55;
    slot.holder.position.set(x, y, z);
    slot.holder.rotation.y = yaw;
    slot.holder.scale.setScalar(range);
    slot.holder.visible = true;
    slot.active = true;
    slot.range = range;
    slot.life = life; slot.max = life;
    slot.mat.uniforms.uColor.value.setHex(color);
    slot.mat.uniforms.uOpacity.value = 1;
    slot.mat.uniforms.uInner.value = sg.inner;
    slot.mat.uniforms.uArc.value = sg.full ? 0 : sg.arc;
  }

  /** Camera-facing flash sprite (hot core + star flare). Extra core is tinted toward the flash colour and kept small. */
  flash(x: number, y: number, z: number, color: number, size: number, life = 0.13, core = 0): void {
    this.spawnFlash(x, y, z, color, size, life);
    if (core > 0) {
      // 不再叠加纯白色大光斑：核心向原色偏移并缩小，避免加色混合 + Bloom 烧成白块
      _col2.setHex(color).lerp(_col.setHex(0xfff1dc), 0.35);
      this.spawnFlash(x, y, z, _col2.getHex(), size * core * 0.62, life * 0.65);
    }
  }

  private spawnFlash(x: number, y: number, z: number, color: number, size: number, life: number): void {
    if (this.fpCamPos && this.fpCamPos.distanceToSquared(_col.set(x, y, z) as unknown as THREE.Vector3) < 4.4) return;
    let slot: FlashItem | null = null;
    for (let k = 0; k < MAX_FLASHES; k++) {
      const i = (this.fCursor + k) % MAX_FLASHES;
      if (!this.flashes[i].active) { slot = this.flashes[i]; break; }
    }
    if (!slot) slot = this.flashes[0];
    this.fCursor = (this.fCursor + 1) % MAX_FLASHES;
    slot.active = true; slot.life = life; slot.max = life; slot.size = size;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.34;
    slot.mat.rotation = Math.random() * Math.PI;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.setScalar(size * 0.42);
    slot.sprite.visible = true;
  }

  /** Short local point-light pulse routed through the pooled light system (2 slots on low, 4 mid, 6 high). */
  lightFlash(x: number, y: number, z: number, color: number, intensity: number, yRange = 20, duration = 0.26): void {
    this.lights.flash(x, y, z, color, intensity, duration, yRange);
  }

  /** Soft smoke puffs (billboard sprites) drifting up / along the optional dir. */
  smoke(x: number, y: number, z: number, color: number, count: number, spread = 0.4, speed = 1.4, life = 0.7, size = 0.45, gravity = -0.8, dirX = 0, dirZ = 0): void {
    const n = Math.max(1, Math.round(count * this.qFactor));
    for (let i = 0; i < n; i++) {
      let slot: SmokeItem | null = null;
      for (let k = 0; k < MAX_SMOKES; k++) {
        const idx = (this.sCursor + k) % MAX_SMOKES;
        if (!this.smokes[idx].active) { slot = this.smokes[idx]; this.sCursor = (idx + 1) % MAX_SMOKES; break; }
      }
      if (!slot) { slot = this.smokes[this.sCursor]; this.sCursor = (this.sCursor + 1) % MAX_SMOKES; }
      const a = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * spread;
      const sp = speed * (0.45 + Math.random() * 0.7);
      slot.active = true;
      slot.life = life * (0.75 + Math.random() * 0.5);
      slot.max = slot.life;
      slot.vx = Math.cos(a) * rad * 1.6 + dirX * sp * 0.85;
      slot.vz = Math.sin(a) * rad * 1.6 + dirZ * sp * 0.85;
      slot.vy = sp * (0.45 + Math.random() * 0.45);
      slot.gravity = gravity;
      slot.drag = 1.25;
      slot.size = size * (0.7 + Math.random() * 0.6);
      slot.grow = 1.5 + Math.random() * 0.7;
      slot.alpha = 0.30 + Math.random() * 0.14;
      slot.mat.color.setHex(color);
      slot.mat.opacity = 0;
      slot.mat.rotation = Math.random() * Math.PI * 2;
      slot.sprite.position.set(x + Math.cos(a) * rad * 0.5 + dirX * 0.25, y + Math.random() * 0.25, z + Math.sin(a) * rad * 0.5 + dirZ * 0.25);
      slot.sprite.scale.setScalar(slot.size * 0.55);
      slot.sprite.visible = true;
    }
  }

  /** Solid lit debris shards flying in a cone (dx, dy, dz) with floor bounce. */
  shard(x: number, y: number, z: number, color: number, count: number, speed: number, dx = 0, dy = 1, dz = 0, size = 0.13, life = 0.9, gravity = 16): void {
    const n = Math.max(1, Math.round(count * this.qFactor));
    const l = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / l, uy = dy / l, uz = dz / l;
    _col.setHex(color);
    for (let i = 0; i < n; i++) {
      // random cone around (ux, uy, uz)
      let rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      if (rx * ux + ry * uy + rz * uz < 0) { rx = -rx; ry = -ry; rz = -rz; }
      const sp = speed * (0.45 + Math.random() * 0.8);
      const s = size * (0.55 + Math.random() * 0.85);
      const aspect = 0.65 + Math.random() * 0.75;
      this.spawnShard(
        x + (Math.random() - 0.5) * 0.35, y + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.35,
        (ux * 0.6 + rx * 0.75) * sp, (uy * 0.55 + Math.abs(ry) * 0.65 + 0.25) * sp, (uz * 0.6 + rz * 0.75) * sp,
        _col, s * aspect, s * (0.6 + Math.random() * 0.5), s * (0.8 + Math.random() * 0.6),
        life * (0.7 + Math.random() * 0.5), gravity,
      );
    }
  }

  /** Ejected glowing shell casing (brass tinted with the weapon accent colour). */
  shell(x: number, y: number, z: number, color: number, dirX = 0, dirZ = 0): void {
    const l = Math.hypot(dirX, dirZ);
    const fx = l > 0.01 ? dirX / l : 0;
    const fz = l > 0.01 ? dirZ / l : 1;
    // right of facing dir
    const rx = fz, rz = -fx;
    _col.setHex(0xd8a84a).lerp(_col2.setHex(color), 0.32);
    const jx = (Math.random() - 0.5) * 0.4;
    const jz = (Math.random() - 0.5) * 0.4;
    this.spawnShard(
      x + rx * 0.16, y, z + rz * 0.16,
      rx * (2.3 + Math.random() * 0.5) - fx * 0.9 + jx,
      2.5 + Math.random() * 0.7,
      rz * (2.3 + Math.random() * 0.5) - fz * 0.9 + jz,
      _col, 0.055, 0.055, 0.16, 1.05, 20,
    );
  }

  /** Ground scorch / crack decal that fades in quickly and lingers for `life` seconds. */
  decal(kind: DecalKind, x: number, z: number, y = 0.02, size = 1.4, life = 5.5, opacity = 0.62): void {
    const pool = kind === 'crack' ? this.crackPool : this.scorchPool;
    let slot: DecalItem | null = null;
    for (const d of pool) if (!d.active) { slot = d; break; }
    if (!slot) slot = pool[this.dCursor % pool.length];
    this.dCursor = (this.dCursor + 1) % 997;
    slot.active = true;
    slot.life = Math.max(0.1, life);
    slot.max = slot.life;
    slot.size = size;
    slot.alpha = opacity;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    slot.mesh.scale.setScalar(size * 0.8);
    slot.mat.opacity = 0;
    slot.mesh.visible = true;
  }

  /** Legacy helper for debris sparks (kept for compatibility). */
  debris(x: number, y: number, z: number, color: number, count: number, speed: number): void {
    this.burst(x, y, z, color, count, speed, 0.55, 0.2, 12);
  }

  private spawnShard(px: number, py: number, pz: number, vx: number, vy: number, vz: number, color: THREE.Color, sx: number, sy: number, sz: number, life: number, gravity: number): void {
    let idx = -1;
    for (let k = 0; k < MAX_SHARDS; k++) {
      const i = (this.shCursor + k) % MAX_SHARDS;
      if (!this.shards[i].active) { idx = i; break; }
    }
    if (idx < 0) idx = this.shCursor;
    this.shCursor = (idx + 1) % MAX_SHARDS;
    const d = this.shards[idx];
    d.active = true; d.rest = false; d.bounces = 0;
    d.px = px; d.py = py; d.pz = pz;
    d.vx = vx; d.vy = vy; d.vz = vz;
    d.rx = Math.random() * 6.28; d.ry = Math.random() * 6.28; d.rz = Math.random() * 6.28;
    d.vrx = (Math.random() - 0.5) * 16; d.vry = (Math.random() - 0.5) * 16; d.vrz = (Math.random() - 0.5) * 16;
    d.sx = sx; d.sy = sy; d.sz = sz;
    d.gravity = gravity;
    d.life = life; d.max = life;
    const c = this.shardMesh.instanceColor as THREE.InstancedBufferAttribute;
    c.setXYZ(idx, color.r, color.g, color.b);
    c.needsUpdate = true;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);

    // ---- sparks ----
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const d = this.pData[i];
      if (!d.active) continue;
      d.life -= step;
      if (d.life <= 0) {
        d.active = false;
        dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
        this.pMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      d.vy -= d.gravity * step;
      this.pPos[i].x += d.vx * step;
      this.pPos[i].y += d.vy * step;
      this.pPos[i].z += d.vz * step;
      if (this.pPos[i].y < 0.04) { this.pPos[i].y = 0.04; d.vy = Math.abs(d.vy) * 0.35; d.vx *= 0.6; d.vz *= 0.6; }
      const k = d.life / d.max;
      dummy.position.copy(this.pPos[i]);
      dummy.rotation.set(d.life * 5, d.life * 7, 0);
      dummy.scale.setScalar(Math.max(0.001, d.size * (0.4 + 0.6 * k) * 1.8));
      dummy.updateMatrix();
      this.pMesh.setMatrixAt(i, dummy.matrix);
    }
    this.pMesh.instanceMatrix.needsUpdate = true;

    // ---- rings ----
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= step;
      if (r.life <= 0) { r.active = false; r.mesh.visible = false; continue; }
      const k = 1 - r.life / r.max;
      const ease = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar(Math.max(0.01, r.r0 + (r.r1 - r.r0) * ease));
      r.mat.opacity = (1 - k) * (1 - k) * 0.62 + (1 - k) * 0.1;
    }

    // ---- slash arcs ----
    for (const s of this.slashes) {
      if (!s.active) continue;
      s.life -= step;
      if (s.life <= 0) { s.active = false; s.holder.visible = false; continue; }
      const k = 1 - s.life / s.max;
      s.mat.uniforms.uOpacity.value = Math.pow(1 - k, 1.3) * 0.88;
      s.holder.scale.setScalar(s.range * (1 + k * 0.09));
    }

    // ---- flashes ----
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.life -= step;
      if (f.life <= 0) { f.active = false; f.sprite.visible = false; continue; }
      const k = 1 - f.life / f.max;
      f.sprite.scale.setScalar(f.size * (0.55 + 0.8 * k));
      f.mat.opacity = Math.pow(1 - k, 1.6) * 0.55;
    }

    // ---- smoke ----
    for (const s of this.smokes) {
      if (!s.active) continue;
      s.life -= step;
      if (s.life <= 0) { s.active = false; s.sprite.visible = false; continue; }
      const decay = Math.max(0, 1 - s.drag * step);
      s.vx *= decay; s.vz *= decay;
      s.vy -= s.gravity * step;
      s.vy *= Math.max(0, 1 - s.drag * 0.35 * step);
      const p = s.sprite.position;
      p.x += s.vx * step; p.y += s.vy * step; p.z += s.vz * step;
      const k = 1 - s.life / s.max;
      const ease = 1 - (1 - k) * (1 - k);
      s.sprite.scale.setScalar(s.size * (0.55 + s.grow * ease));
      const fadeIn = Math.min(1, k / 0.12);
      s.mat.opacity = s.alpha * fadeIn * Math.pow(1 - k, 0.85) * 0.94;
    }

    // ---- shards / shells ----
    let shardDirty = false;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const d = this.shards[i];
      if (!d.active) continue;
      shardDirty = true;
      d.life -= step;
      if (d.life <= 0) {
        d.active = false;
        dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
        this.shardMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      if (!d.rest) {
        d.vy -= d.gravity * step;
        d.px += d.vx * step; d.py += d.vy * step; d.pz += d.vz * step;
        d.rx += d.vrx * step; d.ry += d.vry * step; d.rz += d.vrz * step;
        if (d.py < SHARD_FLOOR) {
          d.py = SHARD_FLOOR;
          if (d.vy < 0) d.vy = -d.vy * 0.34;
          d.vx *= 0.62; d.vz *= 0.62;
          d.vrx *= 0.45; d.vry *= 0.45; d.vrz *= 0.45;
          d.bounces++;
          if (d.bounces >= 2 || Math.abs(d.vy) < 1.1) {
            d.rest = true; d.vx = 0; d.vy = 0; d.vz = 0; d.vrx = 0; d.vry = 0; d.vrz = 0;
          }
        }
      }
      const k = 1 - d.life / d.max;
      const scaleK = k > 0.86 ? Math.max(0, 1 - (k - 0.86) / 0.14) : 1;
      dummy.position.set(d.px, d.py, d.pz);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.set(d.sx * scaleK, d.sy * scaleK, d.sz * scaleK);
      dummy.updateMatrix();
      this.shardMesh.setMatrixAt(i, dummy.matrix);
    }
    if (shardDirty) this.shardMesh.instanceMatrix.needsUpdate = true;

    // ---- decals ----
    for (const pool of [this.scorchPool, this.crackPool]) {
      for (const d of pool) {
        if (!d.active) continue;
        d.life -= step;
        if (d.life <= 0) { d.active = false; d.mesh.visible = false; continue; }
        const elapsed = d.max - d.life;
        const fadeIn = Math.min(1, elapsed / 0.08);
        const fadeOut = Math.min(1, d.life / (d.max * 0.32));
        const grow = 0.82 + 0.18 * (1 - Math.pow(1 - Math.min(1, elapsed / 0.2), 2));
        d.mat.opacity = d.alpha * fadeIn * fadeOut;
        d.mesh.scale.setScalar(d.size * grow);
      }
    }

    // ---- pooled lights ----
    this.lights.update(step);
  }

  reset(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pData[i].active = false;
      dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
      this.pMesh.setMatrixAt(i, dummy.matrix);
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) { r.active = false; r.mesh.visible = false; }
    for (const s of this.slashes) { s.active = false; s.holder.visible = false; }
    for (const f of this.flashes) { f.active = false; f.sprite.visible = false; }
    for (const s of this.smokes) { s.active = false; s.sprite.visible = false; }
    for (let i = 0; i < MAX_SHARDS; i++) {
      const d = this.shards[i];
      d.active = false;
      dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
      this.shardMesh.setMatrixAt(i, dummy.matrix);
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
    for (const d of this.scorchPool) { d.active = false; d.mesh.visible = false; }
    for (const d of this.crackPool) { d.active = false; d.mesh.visible = false; }
    this.lights.reset();
  }

  dispose(): void {
    this.pMesh.geometry.dispose();
    (this.pMesh.material as THREE.Material).dispose();
    this.pMesh.dispose();
    for (const r of this.rings) r.mat.dispose();
    for (const s of this.slashes) s.mat.dispose();
    for (const f of this.flashes) f.mat.dispose();
    for (const s of this.smokes) s.mat.dispose();
    this.shardMesh.geometry.dispose();
    (this.shardMesh.material as THREE.Material).dispose();
    this.shardMesh.dispose();
    for (const d of this.scorchPool) d.mat.dispose();
    for (const d of this.crackPool) d.mat.dispose();
    this.quadGeo.dispose();
    for (const g of slashGeoCache.values()) g.dispose();
    slashGeoCache.clear();
    releaseTextures();
    this.lights.dispose();
    this.group.removeFromParent();
  }
}
