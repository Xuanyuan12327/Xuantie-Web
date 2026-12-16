import * as THREE from 'three';
import { pixelTexture } from '../materials/Assets';

interface Pile {
  x: number; z: number; rot: number; scale: number;
  born: number; growDur: number;
  alive: boolean;
  order: number;
}

/**
 * Ground petal litter: instanced pixel petals that accumulate near trees / walls (never the clean
 * centre lane). Bounded capacity with recycling + fade/growBack.
 */
export class GroundLitter {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private piles: Pile[] = [];
  private mat: THREE.MeshBasicMaterial;
  private geo: THREE.PlaneGeometry;
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpS = new THREE.Vector3();
  private tmpP = new THREE.Vector3();
  private time = 0;
  private orderCounter = 0;
  private cursor = 0;
  private lod: 'high' | 'mid' | 'low';

  constructor(parent: THREE.Object3D, capacity = 96, lod: 'high' | 'mid' | 'low' = 'high') {
    this.capacity = capacity;
    this.lod = lod;
    this.geo = new THREE.PlaneGeometry(0.34, 0.2);
    const tex = pixelTexture('/art/particles/fx_petal_01.png');
    this.mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, alphaTest: 0.25, depthWrite: false,
      side: THREE.DoubleSide, color: 0xffc4dc, toneMapped: true,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = false;
    for (let i = 0; i < capacity; i++) {
      this.piles.push({ x: 0, z: 0, rot: 0, scale: 0, born: 0, growDur: 1, alive: false, order: 0 });
    }
    this.hideAll();
    parent.add(this.mesh);
  }

  private hideAll(): void {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.capacity; i++) {
      this.mesh.setMatrixAt(i, zero);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Add a litter petal; oldest slot recycled when full. */
  add(x: number, z: number, scale = 1, rot?: number, growDur = 0.9): void {
    let idx = -1;
    for (let n = 0; n < this.capacity; n++) {
      const i = (this.cursor + n) % this.capacity;
      if (!this.piles[i].alive) { idx = i; break; }
    }
    if (idx < 0) {
      // recycle oldest
      let oldest = this.cursor, best = Infinity;
      for (let i = 0; i < this.capacity; i++) {
        if (this.piles[i].born < best) { best = this.piles[i].born; oldest = i; }
      }
      idx = oldest;
    }
    this.cursor = (idx + 1) % this.capacity;
    const p = this.piles[idx];
    p.x = x; p.z = z;
    p.rot = rot ?? Math.random() * Math.PI * 2;
    p.scale = scale * (0.75 + Math.random() * 0.55);
    p.born = this.time;
    p.growDur = growDur;
    p.alive = true;
    p.order = this.orderCounter++;
    if (this.lod === 'low') {
      // low tier: instant, flat & cheap
      p.growDur = 0.01;
    }
    this.writeMatrix(idx, 0.01);
  }

  clear(): void {
    for (const p of this.piles) p.alive = false;
    this.hideAll();
  }

  /** Remove litter with a quick shrink-out (used by growBack). */
  clearAnimated(seconds = 0.7): void {
    for (const p of this.piles) {
      if (p.alive) { p.born = this.time - p.growDur * 0.55; p.growDur = Math.max(0.2, seconds); }
    }
  }

  private writeMatrix(i: number, k: number): void {
    const p = this.piles[i];
    const s = p.scale * k;
    this.tmpP.set(p.x, 0.035 + (i % 7) * 0.002, p.z);
    this.tmpQ.setFromEuler(new THREE.Euler(-Math.PI / 2 + (p.rot % 0.5) * 0.12, 0, p.rot));
    this.tmpS.set(s, s, s);
    this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
    this.mesh.setMatrixAt(i, this.tmpM);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get activeCount(): number {
    let n = 0;
    for (const p of this.piles) if (p.alive) n++;
    return n;
  }

  update(dt: number): void {
    this.time += dt;
    let dirty = false;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.piles[i];
      if (!p.alive) continue;
      const k = (this.time - p.born) / p.growDur;
      if (k >= 1) {
        if (p.scale > 0.001) {
          // finished growing; write full size once
          this.writeMatrix(i, 1);
        }
        continue;
      }
      // grow (-0.15..1) -> shrink out after 1.0..1.15
      const e = k < 0.85 ? Math.min(1, Math.max(0, k / 0.85)) : Math.max(0, 1 - (k - 0.85) / 0.15);
      const ease = e * e * (3 - 2 * e);
      this.writeMatrix(i, Math.max(0.001, ease));
      if (k >= 0.999) p.alive = false;
      dirty = true;
    }
    void dirty;
  }

  /** Deterministic scatter helper around a point. */
  scatter(x: number, z: number, radius: number, count: number, scale = 1): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      this.add(x + Math.cos(a) * r, z + Math.sin(a) * r, scale, undefined, 0.5 + Math.random() * 0.9);
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
