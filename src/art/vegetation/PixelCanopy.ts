import * as THREE from 'three';
import { pixelTexture } from '../materials/Assets';
import { SpringBranch } from './SpringBranch';
import type { WindSample } from '../wind/WindDirector';

interface CardDef { x: number; y: number; z: number; rx: number; ry: number; s: number; }

const LAYERS = {
  back: { url: '/art/vegetation/sakura/env_dojo_sakura_canopy_back.png', cards: [
    { x: 0, y: 0.75, z: 0, rx: -Math.PI / 2, ry: 0, s: 4.9 },
    { x: 0, y: 1.45, z: 0, rx: 0, ry: 0, s: 4.3 },
    { x: 0, y: 1.45, z: 0, rx: 0, ry: Math.PI / 2, s: 4.3 },
  ] as CardDef[] },
  mid: { url: '/art/vegetation/sakura/env_dojo_sakura_canopy_mid.png', cards: [
    { x: 0.15, y: 1.35, z: 0.1, rx: -Math.PI / 2 + 0.14, ry: 0.2, s: 3.9 },
    { x: 0, y: 2.0, z: 0, rx: 0, ry: 0.35, s: 3.5 },
    { x: 0, y: 2.0, z: 0, rx: 0, ry: -0.9, s: 3.5 },
  ] as CardDef[] },
  front: { url: '/art/vegetation/sakura/env_dojo_sakura_canopy_front.png', cards: [
    { x: -0.1, y: 2.55, z: 0.15, rx: -Math.PI / 2 + 0.2, ry: 0.6, s: 2.7 },
    { x: 0, y: 2.75, z: 0, rx: 0, ry: 0.95, s: 2.5 },
  ] as CardDef[] },
};

type LayerKey = keyof typeof LAYERS;

const geoCache = new Map<string, THREE.BufferGeometry>();

function clusterGeometry(key: LayerKey | 'side'): THREE.BufferGeometry {
  const ck = String(key);
  const hit = geoCache.get(ck);
  if (hit) return hit;
  let cards: CardDef[];
  if (key === 'side') {
    cards = [
      { x: 0, y: 0.35, z: 0, rx: -Math.PI / 2 + 0.15, ry: 0.4, s: 2.35 },
      { x: 0, y: 0.85, z: 0, rx: 0, ry: 0.2, s: 2.15 },
      { x: 0, y: 0.85, z: 0, rx: 0, ry: Math.PI / 2 + 0.3, s: 2.15 },
    ];
  } else {
    cards = LAYERS[key].cards;
  }
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const n3 = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let base = 0;
  for (const c of cards) {
    const h = c.s / 2;
    const corners: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]];
    const uvs: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    e.set(c.rx, c.ry, 0, 'YXZ');
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(1, 1, 1));
    nm.getNormalMatrix(m);
    for (let i = 0; i < 4; i++) {
      v.set(corners[i][0], corners[i][1], 0).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      uv.push(uvs[i][0], uvs[i][1]);
      n3.set(0, 0, 1).applyMatrix3(nm).normalize();
      nor.push(n3.x, n3.y, n3.z);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  geoCache.set(ck, geo);
  return geo;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function layerMaterial(key: LayerKey | 'side'): THREE.MeshStandardMaterial {
  const hit = matCache.get(key);
  if (hit) return hit;
  const url = key === 'side' ? LAYERS.mid.url : LAYERS[key].url;
  const mat = new THREE.MeshStandardMaterial({
    map: pixelTexture(url),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
    emissive: new THREE.Color(key === 'front' ? 0x4a1c34 : 0x2e1022),
    emissiveIntensity: 0.42,
  });
  matCache.set(key, mat);
  return mat;
}

const barkMatCache: { mat: THREE.MeshStandardMaterial | null } = { mat: null };
function barkMaterial(): THREE.MeshStandardMaterial {
  if (barkMatCache.mat) return barkMatCache.mat;
  const tex = pixelTexture('/art/vegetation/sakura/env_dojo_sakura_bark.png');
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0.02, color: 0xbfa8b0 });
  barkMatCache.mat = mat;
  return mat;
}

const sharedGeos = {
  trunk: new THREE.CylinderGeometry(0.2, 0.4, 2.7, 6, 1),
  branch: new THREE.CylinderGeometry(0.09, 0.17, 1.9, 5, 1),
};

export function clearCanopyCaches(): void {
  for (const g of geoCache.values()) g.dispose();
  geoCache.clear();
  for (const m of matCache.values()) { m.map?.dispose(); m.dispose(); }
  matCache.clear();
  if (barkMatCache.mat) { barkMatCache.mat.map?.dispose(); barkMatCache.mat.dispose(); }
  barkMatCache.mat = null;
}

export type CanopyDetail = 'high' | 'mid' | 'low';

/**
 * Hand-drawn layered sakura: trunk + branches (spring nodes) + alpha-tested pixel canopy cards
 * (dark base / mid pink / bright top) that sway in wind and spring back from impulses.
 */
export class PixelCanopy {
  readonly group = new THREE.Group();
  readonly branches: SpringBranch[] = [];
  readonly anchors: THREE.Vector3[] = [];
  private layers: { node: THREE.Object3D; baseScale: number; delay: number; restY: number }[] = [];
  private grow = 1;
  private growAnim = 0;
  private growFrom = 1;
  private growTo = 1;
  private growDur = 1.1;
  private baseX: number;
  private baseZ: number;
  private detail: CanopyDetail;
  private phase: number;
  private tmp = new THREE.Vector3();

  constructor(x: number, z: number, scale = 1, phase = 0, detail: CanopyDetail = 'high') {
    this.baseX = x; this.baseZ = z;
    this.detail = detail;
    this.phase = phase;
    this.group.position.set(x, 0, z);
    this.group.scale.setScalar(scale);

    const trunk = new THREE.Mesh(sharedGeos.trunk, barkMaterial());
    trunk.position.y = 1.35;
    trunk.castShadow = detail !== 'low';
    trunk.receiveShadow = true;
    this.group.add(trunk);

    // root flare blocks
    const flare = new THREE.Mesh(sharedGeos.branch, barkMaterial());
    flare.scale.set(0.9, 0.42, 0.9);
    flare.position.set(0.18, 0.22, 0.1);
    flare.rotation.z = -0.5;
    this.group.add(flare);

    // crown spring node
    const crown = new THREE.Group();
    crown.position.set(0, 2.45, 0);
    crown.rotation.z = (x > 0 ? -1 : 1) * 0.035;
    this.group.add(crown);
    this.branches.push(new SpringBranch(crown, { stiffness: 22, damping: 2.3, mass: 1.15, phase, windAmp: 0.06 }));

    const addLayer = (parent: THREE.Object3D, key: LayerKey | 'side', yOff = 0, delay = 0) => {
      const mesh = new THREE.Mesh(clusterGeometry(key), layerMaterial(key));
      mesh.position.y = yOff;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 1;
      parent.add(mesh);
      this.layers.push({ node: mesh, baseScale: 1, delay, restY: yOff });
    };

    addLayer(crown, 'back', 0, 0);
    if (detail !== 'low') {
      addLayer(crown, 'mid', 0, 0.12);
    }
    if (detail === 'high') {
      addLayer(crown, 'front', 0, 0.24);
    }

    // side branch clusters (spring nodes)
    if (detail !== 'low') {
      const sides: [number, number, number][] = detail === 'high'
        ? [[-1, 0.18, 0.12], [1, -0.14, -0.1]]
        : [[1, 0.1, -0.05]];
      for (let i = 0; i < sides.length; i++) {
        const [sgn, by, bz] = sides[i];
        const bnode = new THREE.Group();
        bnode.position.set(sgn * 0.55, 2.0, bz);
        bnode.rotation.z = sgn * 0.62;
        bnode.rotation.y = sgn * 0.3;
        this.group.add(bnode);
        const br = new THREE.Mesh(sharedGeos.branch, barkMaterial());
        br.position.y = 0.95;
        br.castShadow = false;
        bnode.add(br);
        const tip = new THREE.Group();
        tip.position.set(0, 1.85, 0);
        tip.rotation.z = -sgn * 0.5; // counter-rotate so cluster sits upright-ish
        bnode.add(tip);
        this.branches.push(new SpringBranch(tip, {
          stiffness: 30 + i * 6, damping: 2.0, mass: 0.75, restX: by, restZ: 0, phase: phase + 0.37 + i * 0.41, windAmp: 0.095,
        }));
        addLayer(tip, 'side', 0, 0.18 + i * 0.12);
      }
    }

    // petal anchors around the canopy (local space, transformed by group)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + phase * 3.1;
      const r = 1.2 + ((i * 37) % 10) / 10 * 1.5;
      this.anchors.push(new THREE.Vector3(Math.cos(a) * r, 3.6 + ((i * 53) % 10) / 10 * 2.2, Math.sin(a) * r * 0.8));
    }
  }

  /** World position of a canopy anchor (for petal bursts / growBack). */
  anchorWorld(i: number, out: THREE.Vector3): THREE.Vector3 {
    const a = this.anchors[i % this.anchors.length];
    out.copy(a).multiplyScalar(this.group.scale.x);
    out.x += this.group.position.x;
    out.z += this.group.position.z;
    return out;
  }

  anchorCount(): number {
    return this.anchors.length;
  }

  /** Animated canopy expand/growBack (never instant). `stagger` delays per layer. */
  playGrowBack(seconds = 1.4, stagger = 0.14): void {
    this.growFrom = this.grow;
    this.growTo = 1;
    this.growDur = Math.max(0.2, seconds);
    this.growAnim = 0.0001;
    this.grow = this.growFrom;
    for (let i = 0; i < this.layers.length; i++) this.layers[i].delay = i * stagger;
  }

  setGrowInstant(k: number): void {
    this.grow = k;
    this.growAnim = 0;
    this.applyGrow();
  }

  private applyGrow(): void {
    for (const l of this.layers) {
      const local = Math.max(0, Math.min(1, (this.grow - l.delay * 0.45) / Math.max(0.2, 1 - l.delay * 0.45)));
      const e = 1 - (1 - local) * (1 - local);
      const s = 0.42 + 0.58 * e;
      l.node.scale.setScalar(s);
      l.node.position.y = l.restY - (1 - e) * 0.35;
    }
  }

  impulse(point: THREE.Vector3, radius: number, force: number, dirX = 0, dirZ = 0): boolean {
    let hit = false;
    for (const b of this.branches) {
      if (b.impulse(point, radius, force, dirX, dirZ)) hit = true;
    }
    if (hit) {
      // small stochastic kick for leafy shimmer
      const b0 = this.branches[0];
      b0.vx += ((this.phase * 7.13) % 1 - 0.5) * force * 0.12;
      b0.vz += ((this.phase * 3.71) % 1 - 0.5) * force * 0.12;
    }
    return hit;
  }

  resetSprings(): void {
    for (const b of this.branches) b.reset();
  }

  branchEnergy(): number {
    let e = 0;
    for (const b of this.branches) e += b.energy();
    return e;
  }

  update(dt: number, time: number, wind: WindSample, localX = 0, localZ = 0): void {
    if (this.growAnim > 0) {
      this.growAnim += dt;
      const k = Math.min(1, this.growAnim / this.growDur);
      this.grow = this.growFrom + (this.growTo - this.growFrom) * k;
      this.applyGrow();
      if (k >= 1) { this.growAnim = 0; this.grow = this.growTo; }
    }
    const wx = wind.x + localX;
    const wz = wind.z + localZ;
    for (const b of this.branches) {
      b.update(dt, time, wx, wz, wind.gust, localX * 0.6, localZ * 0.6);
    }
  }

  worldBase(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.baseX, 0, this.baseZ);
  }

  get position(): { x: number; z: number } {
    return { x: this.baseX, z: this.baseZ };
  }

  get detailLevel(): CanopyDetail {
    return this.detail;
  }

  dispose(): void {
    this.group.removeFromParent();
  }
}
