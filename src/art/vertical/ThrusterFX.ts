import * as THREE from 'three';

interface ThrusterParticle {
  life: number; max: number; active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number;
}

const MAX = 90;
const dummy = new THREE.Object3D();

/** Pooled instanced thruster/plume particles for jumps, hovers, air dashes and landings. */
export class ThrusterFX {
  group = new THREE.Group();
  density = 1; // quality tier scale (low/mid/high)
  private mesh: THREE.InstancedMesh;
  private data: ThrusterParticle[] = [];
  private cursor = 0;
  private baseColor = new THREE.Color(0xffffff);

  constructor() {
    const geo = new THREE.SphereGeometry(0.5, 6, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    for (let i = 0; i < MAX; i++) {
      this.data.push({ life: 0, max: 1, active: false, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, size: 0.2 });
      dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(this.mesh);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, size: number, life: number): void {
    if (Math.random() > this.density) return;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    const d = this.data[i];
    d.active = true; d.life = life; d.max = life;
    d.x = x; d.y = y; d.z = z; d.vx = vx; d.vy = vy; d.vz = vz; d.size = size;
    const c = this.mesh.instanceColor as THREE.InstancedBufferAttribute;
    c.setXYZ(i, color.r, color.g, color.b);
    c.needsUpdate = true;
  }

  /** Radial burst at a point (jump start / landing puff). */
  puff(x: number, y: number, z: number, color: number, count: number, speed: number, up = 0.4): void {
    this.baseColor.setHex(color);
    const n = Math.max(1, Math.round(count * this.density));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.7);
      this.emit(
        x + (Math.random() - 0.5) * 0.3, y + Math.random() * 0.15, z + (Math.random() - 0.5) * 0.3,
        Math.cos(a) * sp, Math.random() * up * sp + 0.4, Math.sin(a) * sp,
        this.baseColor, 0.16 + Math.random() * 0.12, 0.25 + Math.random() * 0.2,
      );
    }
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      const d = this.data[i];
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
        this.mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      const k = d.life / d.max;
      dummy.position.set(d.x, d.y, d.z);
      dummy.scale.setScalar(Math.max(0.001, d.size * (0.35 + 0.65 * k)));
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  reset(): void {
    for (let i = 0; i < MAX; i++) {
      this.data[i].active = false;
      dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
    this.group.removeFromParent();
  }
}
