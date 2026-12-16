import * as THREE from 'three';

export interface SpringOpts {
  stiffness?: number;
  damping?: number;
  mass?: number;
  restX?: number;
  restZ?: number;
  phase?: number;
  windAmp?: number;
}

/**
 * Stylised spring-damper attached to a branch/canopy node.
 * Node rotation = rest + spring offset; wind + local impulses drive it.
 */
export class SpringBranch {
  readonly node: THREE.Object3D;
  readonly restX: number;
  readonly restZ: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly phase: number;
  readonly windAmp: number;
  ax = 0; az = 0;
  vx = 0; vz = 0;
  private tmp = new THREE.Vector3();
  private lastImpulse = 0;

  constructor(node: THREE.Object3D, opts?: SpringOpts) {
    this.node = node;
    this.restX = opts?.restX ?? node.rotation.x;
    this.restZ = opts?.restZ ?? node.rotation.z;
    this.stiffness = opts?.stiffness ?? 26;
    this.damping = opts?.damping ?? 2.6;
    this.mass = opts?.mass ?? 1;
    this.phase = opts?.phase ?? 0;
    this.windAmp = opts?.windAmp ?? 0.055;
  }

  /** Apply a local push; returns true when the point is inside the influence radius. */
  impulse(point: THREE.Vector3, radius: number, force: number, dirX = 0, dirZ = 0): boolean {
    this.node.getWorldPosition(this.tmp);
    const dx = point.x - this.tmp.x;
    const dz = point.z - this.tmp.z;
    const dy = Math.max(0, point.y - this.tmp.y);
    const d = Math.hypot(dx, dz, dy * 0.4);
    if (d > radius) return false;
    const fall = (1 - d / radius) * (1 - d / radius) * force;
    const s = 0.16 * fall / this.mass;
    // torque from offset + directional push (push along +x tilts top toward +x => negative rotZ)
    this.vz += (-(dirX + dx * 0.42) - dz * 0.0) * s;
    this.vx += (dirZ + dz * 0.42) * s;
    this.lastImpulse = 0.001;
    return true;
  }

  update(dt: number, time: number, windX: number, windZ: number, gust = 0.5, localX = 0, localZ = 0): void {
    const wx = windX + localX;
    const wz = windZ + localZ;
    const t = time * 0.85 + this.phase * 6.2831;
    const flutter = Math.sin(t * 2.3) * 0.25 + Math.sin(t * 4.1 + 1.7) * 0.14;
    const targetZ = -(wx * 1.0 + wx * gust * 0.8) * this.windAmp + flutter * this.windAmp * (0.4 + gust);
    const targetX = (wz * 1.0 + wz * gust * 0.8) * this.windAmp + Math.cos(t * 1.9) * this.windAmp * 0.3;
    const k = this.stiffness / this.mass;
    const c = this.damping / this.mass;
    this.vz += ((targetZ - this.az) * k - this.vz * c) * dt;
    this.vx += ((targetX - this.ax) * k - this.vx * c) * dt;
    this.az += this.vz * dt;
    this.ax += this.vx * dt;
    const lim = 0.55;
    this.az = Math.max(-lim, Math.min(lim, this.az));
    this.ax = Math.max(-lim, Math.min(lim, this.ax));
    this.node.rotation.x = this.restX + this.ax;
    this.node.rotation.z = this.restZ + this.az;
  }

  reset(): void {
    this.ax = 0; this.az = 0; this.vx = 0; this.vz = 0;
    this.node.rotation.x = this.restX;
    this.node.rotation.z = this.restZ;
  }

  energy(): number {
    return Math.abs(this.vx) + Math.abs(this.vz) + Math.abs(this.ax) + Math.abs(this.az);
  }
}
