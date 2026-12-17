/**
 * HitSparkFx：动画风命中火花（屏幕朝向 Sprite，纯表现层）。
 *  - star   尖刺星芒：8 道锐利放射刺 + 白热核心，命中瞬间炸开再收缩
 *  - cut    斩痕：贯穿命中点的细长刀光（沿攻击方向，暴击为 X 字交叉）
 *  - shock  冲击环：极薄高亮圆环快速扩散
 *  - chip   破片碎光：细长三角碎片放射
 * 全部来自对象池，无每帧分配；depthTest 关闭以保证打击点永远可读。
 */
import * as THREE from 'three';

type Kind = 'star' | 'cut' | 'shock' | 'chip';

interface Item {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  kind: Kind;
  life: number;
  max: number;
  size: number;
  thick: number;
  rot: number;
  spin: number;
  delay: number;
  vx: number; vy: number; vz: number;
  alpha: number;
}

const POOL = 72;

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function starTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const cx = 128, cy = 128;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 120);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.12, 'rgba(255,255,255,0.9)');
    glow.addColorStop(0.3, 'rgba(255,255,255,0.25)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);
    // sharp spikes: long cardinal + shorter diagonal + thin random needles
    const spike = (ang: number, len: number, w: number, a: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      const g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.6, `rgba(255,255,255,${a * 0.55})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -w);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, w);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    for (let i = 0; i < 4; i++) spike((i * Math.PI) / 2, 124, 9, 1);
    for (let i = 0; i < 4; i++) spike(Math.PI / 4 + (i * Math.PI) / 2, 78, 6, 0.9);
    for (let i = 0; i < 10; i++) spike(i * 0.628 + 0.17, 54 + ((i * 37) % 40), 2.5, 0.75);
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 22);
    core.addColorStop(0, 'rgba(255,255,255,1)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.fill();
  });
}

function cutTexture(): THREE.CanvasTexture {
  // long lens-shaped blade streak, hot white center line, soft colored falloff
  return canvasTex(512, 64, (ctx) => {
    const h = 64, w = 512, cy = h / 2;
    const lens = (half: number, a: number) => {
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.quadraticCurveTo(w * 0.62, cy - half, w, cy);
      ctx.quadraticCurveTo(w * 0.62, cy + half, 0, cy);
      ctx.closePath();
      ctx.fill();
    };
    ctx.filter = 'blur(6px)';
    lens(30, 0.35);
    ctx.filter = 'blur(2px)';
    lens(14, 0.75);
    ctx.filter = 'none';
    lens(5, 1);
    // fade the tail so the streak reads as a fast cut moving to the right
    ctx.globalCompositeOperation = 'destination-in';
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.25, 'rgba(0,0,0,0.8)');
    g.addColorStop(0.85, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function shockTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 96, 128, 128, 126);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.82, 'rgba(255,255,255,1)');
    g.addColorStop(0.9, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
}

function chipTexture(): THREE.CanvasTexture {
  return canvasTex(64, 16, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, 8); ctx.lineTo(64, 6); ctx.lineTo(64, 10); ctx.closePath();
    ctx.fill();
  });
}

export interface SparkOpts {
  color: number;
  /** 0..2 */
  power: number;
  heavy?: boolean;
  crit?: boolean;
  blocked?: boolean;
  /** screen-space angle (radians) of the attack direction */
  screenAngle: number;
  /** blade-type attacker → adds cut streaks */
  edged?: boolean;
  /** world-space attack direction (XZ) for the debris chips */
  dirX?: number;
  dirZ?: number;
}

const _pa = new THREE.Vector3();
const _pb = new THREE.Vector3();

export class HitSparkFx {
  readonly group = new THREE.Group();
  private readonly items: Item[] = [];
  private cursor = 0;
  private readonly tex: Record<Kind, THREE.CanvasTexture>;
  private qFactor = 1;
  private camera: THREE.Camera | null = null;

  setCamera(cam: THREE.Camera): void { this.camera = cam; }

  constructor() {
    this.group.name = 'HitSparkFx';
    this.group.renderOrder = 20;
    this.tex = { star: starTexture(), cut: cutTexture(), shock: shockTexture(), chip: chipTexture() };
    for (let i = 0; i < POOL; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex.star, color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 20;
      sprite.frustumCulled = false;
      this.group.add(sprite);
      this.items.push({ sprite, mat, kind: 'star', life: 0, max: 1, size: 1, thick: 1, rot: 0, spin: 0, delay: 0, vx: 0, vy: 0, vz: 0, alpha: 1 });
    }
  }

  setQuality(q: 'low' | 'mid' | 'high'): void {
    this.qFactor = q === 'low' ? 0.5 : q === 'mid' ? 0.8 : 1;
  }

  private take(): Item {
    // prefer a free slot; otherwise recycle the oldest
    for (let k = 0; k < POOL; k++) {
      const i = (this.cursor + k) % POOL;
      if (this.items[i].life <= 0) { this.cursor = (i + 1) % POOL; return this.items[i]; }
    }
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % POOL;
    return it;
  }

  private spawn(kind: Kind, x: number, y: number, z: number, color: THREE.ColorRepresentation, size: number, life: number, o: Partial<Pick<Item, 'thick' | 'rot' | 'spin' | 'delay' | 'vx' | 'vy' | 'vz' | 'alpha'>> = {}): void {
    const it = this.take();
    it.kind = kind;
    it.life = life + (o.delay ?? 0);
    it.max = life;
    it.size = size;
    it.thick = o.thick ?? 1;
    it.rot = o.rot ?? 0;
    it.spin = o.spin ?? 0;
    it.delay = o.delay ?? 0;
    it.vx = o.vx ?? 0; it.vy = o.vy ?? 0; it.vz = o.vz ?? 0;
    it.alpha = o.alpha ?? 1;
    if (it.mat.map !== this.tex[kind]) { it.mat.map = this.tex[kind]; it.mat.needsUpdate = true; }
    it.mat.color.set(color);
    it.mat.rotation = it.rot;
    it.mat.opacity = 0;
    it.sprite.position.set(x, y, z);
    it.sprite.scale.set(0.001, 0.001, 1);
    it.sprite.visible = true;
  }

  /** Full hit spark set at world position. */
  hit(x: number, y: number, z: number, o: SparkOpts): void {
    const p = Math.max(0.3, Math.min(2, o.power));
    const big = !!(o.heavy || o.crit);
    const col = new THREE.Color(o.color);
    const hot = col.clone().lerp(new THREE.Color(0xffffff), 0.65);
    if (o.blocked) {
      this.spawn('shock', x, y, z, 0x9fe6ff, 1.15 + p * 0.35, 0.14, { alpha: 0.52 });
      this.spawn('star', x, y, z, 0xd8f6ff, 0.78 + p * 0.2, 0.08, { rot: o.screenAngle, spin: 2, alpha: 0.62 });
      return;
    }
    // core star (white) + colored halo star — kept crisp so target silhouette & crosshair stay readable
    this.spawn('star', x, y, z, 0xffffff, (big ? 1.35 : 0.85) * (0.8 + p * 0.2), big ? 0.11 : 0.08, { rot: o.screenAngle + 0.2, spin: 3, alpha: 0.78 });
    this.spawn('star', x, y, z, col, (big ? 1.9 : 1.15) * (0.8 + p * 0.2), big ? 0.14 : 0.1, { rot: o.screenAngle + Math.PI / 4, spin: -2, alpha: 0.62 });
    this.spawn('shock', x, y, z, hot, (big ? 2.1 : 1.3) * (0.8 + p * 0.18), big ? 0.18 : 0.13, { alpha: big ? 0.48 : 0.36 });
    if (big) this.spawn('shock', x, y, z, col, 3.0 * (0.8 + p * 0.18), 0.24, { delay: 0.025, alpha: 0.3 });
    // cut streaks across the target
    if (o.edged || big) {
      const a = o.screenAngle + (Math.random() - 0.5) * 0.5;
      const len = (big ? 3.2 : 2.1) * (0.85 + p * 0.18);
      this.spawn('cut', x, y, z, hot, len, big ? 0.15 : 0.11, { rot: a, thick: big ? 0.13 : 0.09, alpha: 0.72 });
      if (o.crit) this.spawn('cut', x, y, z, col, len * 0.88, 0.16, { rot: a + 1.35 + (Math.random() - 0.5) * 0.3, thick: 0.11, delay: 0.03, alpha: 0.64 });
    }
    // chips flying along the attack direction
    const n = Math.round((big ? 6 : 3) * this.qFactor);
    const dl = Math.hypot(o.dirX ?? 0, o.dirZ ?? 0);
    const bx = dl > 0.01 ? (o.dirX ?? 0) / dl : 0, bz = dl > 0.01 ? (o.dirZ ?? 0) / dl : 0;
    for (let i = 0; i < n; i++) {
      const sp = 7 + Math.random() * 7 * p;
      // chips spray forward along the attack direction (cone), biased upward
      const yaw = Math.atan2(bz, bx) + (Math.random() - 0.5) * (dl > 0.01 ? 1.8 : Math.PI * 2);
      this.spawn('chip', x, y, z, i % 2 ? hot : col, 0.55 + Math.random() * 0.4, 0.16 + Math.random() * 0.08, {
        rot: o.screenAngle, thick: 0.22,
        vx: Math.cos(yaw) * sp * 0.7, vy: (Math.random() * 0.9 + 0.15) * sp * 0.5, vz: Math.sin(yaw) * sp * 0.7,
      });
    }
  }

  /** Big radial burst (KO / ultimate land). */
  burst(x: number, y: number, z: number, color: number, scale = 1): void {
    const col = new THREE.Color(color);
    this.spawn('star', x, y, z, 0xffffff, 2.6 * scale, 0.18, { spin: 1.5, alpha: 0.75 });
    this.spawn('star', x, y, z, col, 3.8 * scale, 0.22, { rot: 0.4, spin: -1, alpha: 0.65 });
    this.spawn('shock', x, y, z, 0xffffff, 3.4 * scale, 0.22, { alpha: 0.52 });
    this.spawn('shock', x, y, z, col, 5.0 * scale, 0.32, { delay: 0.04, alpha: 0.4 });
    for (let i = 0; i < 3; i++) this.spawn('cut', x, y, z, i ? col : 0xffffff, 4.4 * scale, 0.18, { rot: i * 1.05 + Math.random() * 0.4, thick: 0.1, delay: i * 0.025, alpha: 0.68 });
  }

  update(dt: number): void {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.sprite.visible = false; it.mat.opacity = 0; continue; }
      if (it.life > it.max) { it.mat.opacity = 0; continue; } // still in delay
      const k = 1 - it.life / it.max; // 0 → 1
      it.rot += it.spin * dt;
      it.mat.rotation = it.rot;
      const s = it.sprite.scale;
      switch (it.kind) {
        case 'star': {
          // pop: overshoot fast, then collapse to a point
          const grow = k < 0.25 ? 0.35 + (k / 0.25) * 0.85 : 1.2 * (1 - (k - 0.25) / 0.75 * 0.9);
          const sz = it.size * Math.max(0.02, grow);
          s.set(sz, sz, 1);
          it.mat.opacity = it.alpha * (k < 0.15 ? 1 : Math.pow(1 - (k - 0.15) / 0.85, 1.3));
          break;
        }
        case 'cut': {
          // streak shoots out to full length in ~30% of life, then thins to nothing
          const len = it.size * Math.min(1, 0.25 + k / 0.3 * 0.75);
          const th = it.size * it.thick * Math.max(0.05, 1 - k * 1.05);
          s.set(len, th, 1);
          it.mat.opacity = it.alpha * (k < 0.5 ? 1 : (1 - k) / 0.5);
          break;
        }
        case 'shock': {
          const e = 1 - Math.pow(1 - k, 3);
          const sz = it.size * (0.2 + e * 0.8);
          s.set(sz, sz, 1);
          it.mat.opacity = it.alpha * Math.pow(1 - k, 1.6);
          break;
        }
        case 'chip': {
          const p = it.sprite.position;
          p.x += it.vx * dt; p.y += it.vy * dt; p.z += it.vz * dt;
          it.vy -= 22 * dt;
          it.vx *= 1 - dt * 3; it.vz *= 1 - dt * 3;
          if (this.camera) {
            // orient the chip along its projected velocity
            _pa.copy(p).project(this.camera);
            _pb.set(p.x + it.vx * 0.05, p.y + it.vy * 0.05, p.z + it.vz * 0.05).project(this.camera);
            const ar = (this.camera as THREE.PerspectiveCamera).aspect ?? 1;
            it.mat.rotation = Math.atan2(_pb.y - _pa.y, (_pb.x - _pa.x) * ar);
          }
          s.set(it.size * (1 - k * 0.6), it.size * it.thick * (1 - k * 0.6), 1);
          it.mat.opacity = it.alpha * (1 - k);
          break;
        }
      }
    }
  }

  reset(): void {
    for (const it of this.items) { it.life = 0; it.sprite.visible = false; it.mat.opacity = 0; }
  }

  dispose(): void {
    for (const it of this.items) it.mat.dispose();
    for (const t of Object.values(this.tex)) t.dispose();
    this.group.removeFromParent();
  }
}
