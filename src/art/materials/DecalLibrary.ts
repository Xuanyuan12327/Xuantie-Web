import * as THREE from 'three';
import { pixelTexture } from './Assets';

export type DecalKind = 'scorch' | 'crack' | 'petals';

const DECAL_URL: Record<DecalKind, string> = {
  scorch: '/art/decals/decal_scorch_01.png',
  crack: '/art/decals/decal_crack_01.png',
  petals: '/art/decals/decal_petal_pile_01.png',
};

const DECAL_TINT: Record<DecalKind, number> = {
  scorch: 0xffffff,
  crack: 0xd8d0cc,
  petals: 0xffd0e2,
};

interface DecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  kind: DecalKind;
  age: number;
  life: number;
  baseOpacity: number;
  visibleUntil: number;
}

/** Pooled ground decals (scorch, cracks, petal piles). Alpha-fades on expiry, never allocates at runtime. */
export class DecalLibrary {
  readonly group = new THREE.Group();
  private slots: DecalSlot[] = [];
  private cursor: Record<DecalKind, number> = { scorch: 0, crack: 0, petals: 0 };
  private poolSize: number;
  private geo: THREE.PlaneGeometry;
  private mats: Record<DecalKind, THREE.MeshBasicMaterial[]> = { scorch: [], crack: [], petals: [] };
  private texs: THREE.Texture[] = [];
  private count = 0;

  constructor(parent: THREE.Object3D, poolPerKind = 6) {
    this.poolSize = poolPerKind;
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.group.renderOrder = 1;
    parent.add(this.group);
    const kinds: DecalKind[] = ['scorch', 'crack', 'petals'];
    for (const kind of kinds) {
      const tex = pixelTexture(DECAL_URL[kind]);
      this.texs.push(tex);
      for (let i = 0; i < poolPerKind; i++) {
        const mat = new THREE.MeshBasicMaterial({
          map: tex, transparent: true, opacity: 0, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -2 - i * 0.1, polygonOffsetUnits: -2,
          color: DECAL_TINT[kind], toneMapped: true,
        });
        const mesh = new THREE.Mesh(this.geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.visible = false;
        mesh.renderOrder = 1;
        this.group.add(mesh);
        this.mats[kind].push(mat);
        this.slots.push({ mesh, mat, kind, age: 0, life: 0, baseOpacity: 1, visibleUntil: 0 });
      }
    }
  }

  spawn(kind: DecalKind, x: number, z: number, opts?: { scale?: number; rot?: number; life?: number; opacity?: number; aspect?: number }): void {
    const idx = this.cursor[kind] % this.poolSize;
    this.cursor[kind]++;
    const slot = this.slots.find((s) => s.kind === kind && s.mesh === this.group.children[this.kindOffset(kind) + idx]);
    if (!slot) return;
    const scale = opts?.scale ?? 1;
    const aspect = opts?.aspect ?? (kind === 'petals' ? 2 : 1);
    slot.mesh.position.set(x, 0.028 + this.count * 0.0004, z);
    slot.mesh.rotation.set(-Math.PI / 2, 0, opts?.rot ?? Math.random() * Math.PI * 2);
    slot.mesh.scale.set(scale, scale / aspect, 1);
    slot.mesh.visible = true;
    slot.age = 0;
    slot.life = opts?.life ?? (kind === 'scorch' ? 9 : kind === 'crack' ? 12 : 7);
    slot.baseOpacity = opts?.opacity ?? (kind === 'scorch' ? 0.85 : kind === 'crack' ? 0.7 : 0.9);
    slot.visibleUntil = slot.life;
    slot.mat.opacity = 0.001;
    this.count++;
  }

  private kindOffset(kind: DecalKind): number {
    return kind === 'scorch' ? 0 : kind === 'crack' ? this.poolSize : this.poolSize * 2;
  }

  get activeCount(): number {
    let n = 0;
    for (const s of this.slots) if (s.mesh.visible) n++;
    return n;
  }

  update(dt: number): void {
    for (const s of this.slots) {
      if (!s.mesh.visible) continue;
      s.age += dt;
      const fadeIn = Math.min(1, s.age / 0.08);
      const left = s.life - s.age;
      const fadeOut = Math.min(1, Math.max(0, left / Math.min(2.2, s.life * 0.4)));
      const op = s.baseOpacity * fadeIn * fadeOut;
      s.mat.opacity = op;
      if (left <= 0) {
        s.mesh.visible = false;
        s.mat.opacity = 0;
      }
    }
  }

  clear(): void {
    for (const s of this.slots) {
      s.mesh.visible = false;
      s.mat.opacity = 0;
    }
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
    this.geo.dispose();
    for (const k of Object.keys(this.mats) as DecalKind[]) {
      for (const m of this.mats[k]) m.dispose();
    }
    for (const t of this.texs) t.dispose();
    this.texs.length = 0;
    this.slots.length = 0;
  }
}
