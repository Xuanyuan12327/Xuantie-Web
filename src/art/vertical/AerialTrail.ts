import * as THREE from 'three';

interface Streak {
  life: number; max: number; active: boolean;
  x: number; y: number; z: number;
  w: number; h: number; d: number;
  yaw: number;
}

const MAX = 64;
const dummy = new THREE.Object3D();

/** Pooled aerial streaks / afterimage marks left behind by air dashes, launches and gusts. */
export class AerialTrail {
  group = new THREE.Group();
  density = 1;
  private mesh: THREE.InstancedMesh;
  private data: Streak[] = [];
  private cursor = 0;

  constructor() {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    for (let i = 0; i < MAX; i++) {
      this.data.push({ life: 0, max: 1, active: false, x: 0, y: -100, z: 0, w: 0.1, h: 1, d: 0.1, yaw: 0 });
      dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(this.mesh);
  }

  /** A thin vertical/horizontal light streak that lingers and fades. */
  emit(x: number, y: number, z: number, yaw: number, color: THREE.Color, w: number, h: number, d: number, life: number): void {
    if (Math.random() > this.density) return;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    const s = this.data[i];
    s.active = true; s.life = life; s.max = life;
    s.x = x; s.y = y; s.z = z; s.w = w; s.h = h; s.d = d; s.yaw = yaw;
    const c = this.mesh.instanceColor as THREE.InstancedBufferAttribute;
    c.setXYZ(i, color.r, color.g, color.b);
    c.needsUpdate = true;
  }

  /** Horizontal air-dash afterimage streak. */
  dash(x: number, y: number, z: number, yaw: number, color: number, len = 1.8): void {
    const col = new THREE.Color(color);
    for (let i = 0; i < 3; i++) {
      this.emit(
        x + (Math.random() - 0.5) * 0.25, y + 0.6 + i * 0.45, z + (Math.random() - 0.5) * 0.25,
        yaw, col, 0.07, 0.07, len * (0.7 + Math.random() * 0.5), 0.22 + Math.random() * 0.12,
      );
    }
  }

  /** Upward gust streak inside an updraft column. */
  gust(x: number, y: number, z: number, color: number, h = 1.4): void {
    this.emit(x, y, z, Math.random() * 3, new THREE.Color(color), 0.06, h, 0.06, 0.5);
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      const s = this.data[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
        this.mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const k = s.life / s.max;
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.w * (0.5 + 0.5 * k), s.h * (0.35 + 0.65 * k), s.d * (0.5 + 0.5 * k));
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
