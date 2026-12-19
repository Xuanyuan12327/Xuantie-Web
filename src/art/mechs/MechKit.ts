import * as THREE from 'three';
import * as G from './ArmorGeo';
import type { V3 } from './ArmorGeo';
import type { MechMatSet } from './MechMaterials';
import { createOutlineMesh, type TeamId } from './CharacterRim';

/**
 * MechKit — construction helper shared by the four mech builders.
 * Owns the rigid hierarchy (body / torso / head / arms / elbows / legs / shins),
 * accumulates detail tiers (low hides tier 1+2, mid hides tier 2, high shows all),
 * creates named mounts, silhouette outlines and thruster nozzle assemblies.
 */

export type Tier = 0 | 1 | 2;

export interface MeshOpts {
  outline?: boolean;
  tier?: Tier;
  shadow?: boolean;
  receive?: boolean;
}

/** Secondary-motion handle for skirt plates / tassels (swings with stride, flares on dash). */
export interface SwingPart {
  obj: THREE.Object3D;
  bx: number;
  by: number;
  bz: number;
  ax: number;
  az: number;
  amp: number;
  phase: number;
  flare: number;
}

/** Folding wing plate handle (blade/dash): fold = tucked (dash), negative = flared (attack/air). */
export interface WingPlate {
  obj: THREE.Object3D;
  bx: number;
  by: number;
  bz: number;
  fx: number;
  fy: number;
  fz: number;
  side: number;
  phase: number;
}

export interface FlameUnit {
  obj: THREE.Object3D;
  w: number;
  phase: number;
}

export interface ShieldRig {
  group: THREE.Group;
  rings: THREE.Object3D[];
  core: THREE.Object3D;
  wave: THREE.Mesh;
  baseX: number;
  baseY: number;
  guardX: number;
  guardY: number;
}

export interface BeltRig {
  mesh: THREE.InstancedMesh;
  base: Float32Array; // [x,y,z,qx,qy,qz] per link (3 pos + 3 euler)
  n: number;
}

export interface GunRig {
  group: THREE.Group;
  baseZ: number;
}

export interface MechDyn {
  swings: SwingPart[];
  wings: WingPlate[];
  flames: FlameUnit[];
  barrel?: THREE.Group;
  gun?: GunRig;
  belt?: BeltRig;
  shield?: ShieldRig;
  hammer?: THREE.Group;
}

export function emptyDyn(): MechDyn {
  return { swings: [], wings: [], flames: [] };
}

export interface NozzleOpts {
  tier?: Tier;
  core?: boolean;
  len?: number;
  shadow?: boolean;
}

export interface FrameInstance {
  pivots: Map<string, THREE.Object3D>;
  clips: THREE.AnimationClip[];
  skeleton: THREE.Skeleton;
  surfaces: { mesh: THREE.SkinnedMesh; levels: (THREE.BufferGeometry | null)[] }[];
}

export class MechKit {
  frame?: FrameInstance;
  readonly group = new THREE.Group();
  readonly body = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  readonly armL = new THREE.Group();
  readonly armR = new THREE.Group();
  readonly elbowL = new THREE.Group();
  readonly elbowR = new THREE.Group();
  readonly legL = new THREE.Group();
  readonly legR = new THREE.Group();
  readonly shinL = new THREE.Group();
  readonly shinR = new THREE.Group();
  readonly tier1: THREE.Object3D[] = [];
  readonly tier2: THREE.Object3D[] = [];
  readonly outlines: THREE.Mesh[] = [];
  readonly fireMeshes: THREE.Mesh[] = [];
  tris = 0;
  hullTris = 0;
  meshes = 0;

  constructor(
    public mats: MechMatSet,
    public mounts: Record<string, THREE.Object3D>,
    public dyn: MechDyn,
    public fireMat: THREE.Material,
  ) {
    this.group.name = 'mech';
    this.group.add(this.body);
    this.body.add(this.torso, this.legL, this.legR, this.armL, this.armR);
    this.torso.add(this.head);
    this.armL.add(this.elbowL);
    this.armR.add(this.elbowR);
    this.legL.add(this.shinL);
    this.legR.add(this.shinR);
  }

  mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], o: MeshOpts = {}): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = o.shadow !== false;
    m.receiveShadow = !!o.receive;
    parent.add(m);
    const tier = o.tier ?? 0;
    if (tier === 1) this.tier1.push(m);
    else if (tier === 2) this.tier2.push(m);
    if (o.outline) this.hull(m);
    this.tris += G.triCount(geo);
    this.meshes++;
    return m;
  }

  /** Extruded armor plate shorthand. */
  plate(parent: THREE.Object3D, pts: G.Pt[], depth: number, mat: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], o: MeshOpts & { bevel?: number; seg?: 1 | 2 } = {}): THREE.Mesh {
    return this.mesh(parent, G.extrude(pts, depth, o.bevel ?? 0.02, o.seg ?? 1), mat, pos, rot, o);
  }

  groupOf(parent: THREE.Object3D, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): THREE.Group {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(g);
    return g;
  }

  hull(m: THREE.Mesh): void {
    const o = createOutlineMesh(m, 0);
    m.add(o);
    this.outlines.push(o);
    this.hullTris += G.triCount(o.geometry);
  }

  tier(obj: THREE.Object3D, t: Tier): void {
    if (t === 1) this.tier1.push(obj);
    else if (t === 2) this.tier2.push(obj);
  }

  mount(name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Object3D {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent.add(o);
    this.mounts[name] = o;
    return o;
  }

  /** Cone spike with an armored collar so it never reads as a bare cone. */
  spike(parent: THREE.Object3D, mat: THREE.Material, pos: V3, rot: V3, len: number, r: number, o: { collar?: THREE.Material; seg?: number; tier?: Tier; outline?: boolean } = {}): THREE.Group {
    const g = this.groupOf(parent, pos, rot);
    this.mesh(g, G.cone(r, len, o.seg ?? 6), mat, [0, len * 0.5 + len * 0.12, 0], [0, 0, 0], { tier: o.tier ?? 0, outline: o.outline });
    this.mesh(g, G.cyl(r * 1.02, r * 1.5, len * 0.26, 8), o.collar ?? this.mats.joint, [0, len * 0.1, 0], [0, 0, 0], { tier: 1 });
    return g;
  }

  /** Hydraulic piston / strut between two points in the parent's space. */
  strut(parent: THREE.Object3D, a: V3, b: V3, r: number, mat: THREE.Material, rodMat?: THREE.Material, tier: Tier = 1): void {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 1e-4) return;
    dir.multiplyScalar(1 / len);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const sleeve = this.mesh(parent, G.cyl(r * 1.3, r * 1.3, len * 0.56, 8), mat, [0, 0, 0], [0, 0, 0], { tier, shadow: false });
    sleeve.position.copy(va).addScaledVector(dir, len * 0.3);
    sleeve.quaternion.copy(q);
    const rod = this.mesh(parent, G.cyl(r * 0.62, r * 0.62, len * 0.86, 8), rodMat ?? this.mats.edgeWear, [0, 0, 0], [0, 0, 0], { tier, shadow: false });
    rod.position.copy(va).addScaledVector(dir, len * 0.57);
    rod.quaternion.copy(q);
  }

  /**
   * Thruster nozzle assembly. Local +Z is the exhaust direction. Adds the bell,
   * rim ring, inner energy throat and an additive exhaust flame (registered as a
   * FlameUnit so MechRig can scale it with dash / hover / jump state).
   */
  nozzle(parent: THREE.Object3D, pos: V3, rot: V3, r: number, flameLen: number, o: NozzleOpts = {}): THREE.Group {
    const g = this.groupOf(parent, pos, rot);
    const len = o.len ?? r * 1.5;
    const tier = o.tier ?? 1;
    this.mesh(g, G.cyl(r, r * 0.62, len, 10, true), this.mats.weapon, [0, 0, 0], [Math.PI / 2, 0, 0], { tier, shadow: false });
    this.mesh(g, G.torus(r * 0.98, r * 0.11, 5, 12), this.mats.joint, [0, 0, len * 0.48], [0, 0, 0], { tier, shadow: false });
    if (o.core !== false) {
      this.mesh(g, G.cyl(r * 0.74, r * 0.74, 0.02, 10), this.mats.energy, [0, 0, -len * 0.16], [Math.PI / 2, 0, 0], { shadow: false });
    }
    const fg = new THREE.Group();
    fg.position.set(0, 0, len * 0.5 - 0.012);
    g.add(fg);
    const flame = new THREE.Mesh(G.cone(r * 0.82, flameLen, 8), this.fireMat);
    flame.position.set(0, 0, flameLen * 0.5);
    flame.rotation.x = Math.PI / 2;
    flame.castShadow = false;
    flame.receiveShadow = false;
    fg.add(flame);
    this.fireMeshes.push(flame);
    this.dyn.flames.push({ obj: fg, w: 1, phase: pos[0] * 3.1 + pos[1] * 1.7 });
    return g;
  }

  /** Small slatted vent (heat sink) — tier 2 by default. */
  vent(parent: THREE.Object3D, pos: V3, rot: V3, w: number, h: number, n = 3, tier: Tier = 2): THREE.Group {
    const g = this.groupOf(parent, pos, rot);
    this.mesh(g, G.rbox(w, h, 0.04, 0.012, 1), this.mats.rubber, [0, 0, 0], [0, 0, 0], { tier });
    const step = (h * 0.74) / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const y = -h * 0.37 + i * step;
      this.mesh(g, G.rbox(w * 0.82, h * 0.07, 0.03, 0.008, 1), this.mats.edgeWear, [0, y, 0.028], [0, 0, 0], { tier, shadow: false });
    }
    return g;
  }
}

export { G as geo };
export type { TeamId };
