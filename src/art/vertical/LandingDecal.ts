import * as THREE from 'three';

interface RingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  max: number;
  r0: number;
  r1: number;
}

function ringTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 30, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.82, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.9, 'rgba(255,255,255,1)');
  g.addColorStop(0.97, 'rgba(255,255,255,0.2)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  // cross ticks so the ring reads as a landing marker, not a soft shockwave
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40);
    ctx.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Ground landing decals: two reserved warning rings shown under airborne fighters
 * (shrinking toward the landing radius as they fall) plus a small pool of expanding
 * impact rings. All additive, depth-write off.
 */
export class LandingDecal {
  group = new THREE.Group();
  private warn: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private pool: RingSlot[] = [];
  private tex: THREE.CanvasTexture;
  private geo: THREE.PlaneGeometry;

  constructor(poolSize = 8) {
    this.tex = ringTex();
    this.geo = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: this.tex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.warn.push({ mesh, mat });
    }
    for (let i = 0; i < poolSize; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: this.tex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.pool.push({ mesh, mat, active: false, life: 0, max: 1, r0: 0.3, r1: 1 });
    }
  }

  /** Per-frame marker on the surface a falling fighter will hit. */
  setWarning(slot: number, x: number, groundY: number, z: number, r: number, color: number, alpha: number, time: number): void {
    const w = this.warn[slot];
    if (!w) return;
    if (alpha <= 0.01) { w.mesh.visible = false; return; }
    w.mesh.visible = true;
    w.mesh.position.set(x, groundY + 0.055, z);
    const pulse = 0.94 + 0.06 * Math.sin(time * 12);
    w.mesh.scale.setScalar(r * pulse);
    w.mat.color.setHex(color);
    w.mat.opacity = alpha * 0.72;
  }

  impact(x: number, y: number, z: number, r: number, color: number): void {
    let slot: RingSlot | null = null;
    for (const s of this.pool) if (!s.active) { slot = s; break; }
    if (!slot) slot = this.pool[0];
    slot.active = true;
    slot.life = 0.34; slot.max = 0.34;
    slot.r0 = Math.max(0.5, r * 0.35); slot.r1 = r;
    slot.mesh.position.set(x, y + 0.06, z);
    slot.mesh.visible = true;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.55;
  }

  update(dt: number): void {
    for (const s of this.pool) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) { s.active = false; s.mesh.visible = false; continue; }
      const k = 1 - s.life / s.max;
      const e = 1 - (1 - k) * (1 - k);
      s.mesh.scale.setScalar(s.r0 + (s.r1 - s.r0) * e);
      s.mat.opacity = (1 - k) * (1 - k) * 0.52;
    }
  }

  reset(): void {
    for (const w of this.warn) { w.mesh.visible = false; w.mat.opacity = 0; }
    for (const s of this.pool) { s.active = false; s.mesh.visible = false; }
  }

  dispose(): void {
    this.geo.dispose();
    this.tex.dispose();
    for (const w of this.warn) w.mat.dispose();
    for (const s of this.pool) s.mat.dispose();
    this.group.removeFromParent();
  }
}
