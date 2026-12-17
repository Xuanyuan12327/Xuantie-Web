import * as THREE from 'three';

/**
 * Pooled training debug renderer (§8.1.3): attack / hurt / grab boxes, AOEs, projectile paths,
 * landing point, ground height and ground arenas. All meshes, geometries and materials are built
 * up-front; `update` only reuses pool slots and never allocates scene objects.
 */

export interface DebugBox {
  /** Box center in world space; `radius` is half-width and half-depth. */
  x: number;
  y: number;
  z: number;
  radius: number;
  height?: number;
  color?: number;
  yaw?: number;
}

export interface DebugState {
  attacker?: DebugBox;
  defender?: DebugBox;
  attackBoxes?: DebugBox[];
  grabBox?: DebugBox | null;
  hurtBoxes?: DebugBox[];
  aoes?: Array<{ x: number; z: number; radius: number; y?: number }>;
  projectiles?: Array<{ x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; radius?: number }>;
  landingPoint?: { x: number; y: number; z: number; radius?: number } | null;
  groundY?: number;
  groundArenas?: Array<{ x: number; z: number; halfW: number; halfD: number; y: number }>;
}

export const DEBUG_COLORS = {
  attack: 0xff4d5e,
  hurt: 0x55ff88,
  grab: 0xffd155,
  aoe: 0xff7a1a,
  projectile: 0x55ddff,
  landing: 0xff55dd,
  ground: 0x9aa4b2,
} as const;

export const DEFAULT_DEBUG_POOL = { boxes: 24, aoes: 8, projectiles: 12 } as const;

const AOE_HEIGHT = 0.8;
const PROJECTILE_RADIUS = 0.35;
const PROJECTILE_TRAIL_SEC = 0.3;
const GROUND_ARENA_CAPACITY = 16;
const GROUND_LINE_SEGMENTS = 2;
const GROUND_REACH = 9;

interface BoxSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface AoeSlot {
  mesh: THREE.Mesh;
}

interface ProjectileSlot {
  mesh: THREE.Mesh;
  line: THREE.LineSegments;
  lineAttr: THREE.BufferAttribute;
  linePos: Float32Array;
}

function poolCount(n: number | undefined, fallback: number): number {
  const v = Math.floor(n ?? fallback);
  return Number.isFinite(v) ? Math.max(0, v) : 0;
}

export class TrainingDebugRenderer {
  readonly group: THREE.Group;
  private readonly boxes: BoxSlot[] = [];
  private readonly aoes: AoeSlot[] = [];
  private readonly projectiles: ProjectileSlot[] = [];
  private readonly landing: THREE.Mesh;
  private readonly groundLines: THREE.LineSegments;
  private readonly groundGeo: THREE.BufferGeometry;
  private readonly groundAttr: THREE.BufferAttribute;
  private readonly groundPos: Float32Array;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly counts = { boxes: 0, aoes: 0, projectiles: 0 };
  private disposed = false;

  constructor(poolSize: { boxes?: number; aoes?: number; projectiles?: number } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'TrainingDebug';

    const boxGeo = this.track(new THREE.BoxGeometry(1, 1, 1));
    const nBoxes = poolCount(poolSize.boxes, DEFAULT_DEBUG_POOL.boxes);
    for (let i = 0; i < nBoxes; i++) {
      const mat = this.track(new THREE.MeshBasicMaterial({
        color: DEBUG_COLORS.hurt, wireframe: true, transparent: true, opacity: 0.9, depthWrite: false,
      }));
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.boxes.push({ mesh, mat });
    }

    const aoeGeo = this.track(new THREE.CylinderGeometry(1, 1, 1, 28, 1));
    const aoeMat = this.track(new THREE.MeshBasicMaterial({
      color: DEBUG_COLORS.aoe, wireframe: true, transparent: true, opacity: 0.85, depthWrite: false,
    }));
    const nAoes = poolCount(poolSize.aoes, DEFAULT_DEBUG_POOL.aoes);
    for (let i = 0; i < nAoes; i++) {
      const mesh = new THREE.Mesh(aoeGeo, aoeMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.aoes.push({ mesh });
    }

    const projGeo = this.track(new THREE.SphereGeometry(1, 10, 6));
    const projMat = this.track(new THREE.MeshBasicMaterial({
      color: DEBUG_COLORS.projectile, wireframe: true, transparent: true, opacity: 0.9, depthWrite: false,
    }));
    const projLineMat = this.track(new THREE.LineBasicMaterial({
      color: DEBUG_COLORS.projectile, transparent: true, opacity: 0.6,
    }));
    const nProj = poolCount(poolSize.projectiles, DEFAULT_DEBUG_POOL.projectiles);
    for (let i = 0; i < nProj; i++) {
      const mesh = new THREE.Mesh(projGeo, projMat);
      mesh.visible = false;
      const linePos = new Float32Array(6);
      const lineGeo = this.track(new THREE.BufferGeometry());
      const attr = new THREE.BufferAttribute(linePos, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      lineGeo.setAttribute('position', attr);
      const line = new THREE.LineSegments(lineGeo, projLineMat);
      line.frustumCulled = false;
      line.visible = false;
      this.group.add(mesh);
      this.group.add(line);
      this.projectiles.push({ mesh, line, lineAttr: attr, linePos });
    }

    const ringGeo = this.track(new THREE.RingGeometry(0.78, 1, 32));
    const landingMat = this.track(new THREE.MeshBasicMaterial({
      color: DEBUG_COLORS.landing, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
    }));
    this.landing = new THREE.Mesh(ringGeo, landingMat);
    this.landing.rotation.x = -Math.PI / 2;
    this.landing.visible = false;
    this.group.add(this.landing);

    const groundVerts = (GROUND_LINE_SEGMENTS + GROUND_ARENA_CAPACITY * 4) * 2;
    this.groundPos = new Float32Array(groundVerts * 3);
    this.groundGeo = this.track(new THREE.BufferGeometry());
    this.groundAttr = new THREE.BufferAttribute(this.groundPos, 3);
    this.groundAttr.setUsage(THREE.DynamicDrawUsage);
    this.groundGeo.setAttribute('position', this.groundAttr);
    this.groundGeo.setDrawRange(0, 0);
    const groundMat = this.track(new THREE.LineBasicMaterial({
      color: DEBUG_COLORS.ground, transparent: true, opacity: 0.8,
    }));
    this.groundLines = new THREE.LineSegments(this.groundGeo, groundMat);
    this.groundLines.frustumCulled = false;
    this.groundLines.visible = false;
    this.group.add(this.groundLines);
  }

  private track<T extends THREE.BufferGeometry | THREE.Material>(res: T): T {
    if (res instanceof THREE.BufferGeometry) this.geometries.push(res);
    else this.materials.push(res);
    return res;
  }

  setVisible(v: boolean): void {
    if (this.disposed) return;
    this.group.visible = v;
  }

  get activeCount(): { boxes: number; aoes: number; projectiles: number } {
    return { boxes: this.counts.boxes, aoes: this.counts.aoes, projectiles: this.counts.projectiles };
  }

  update(state: DebugState): void {
    if (this.disposed) return;

    // boxes: attack → grab → hurt → attacker → defender
    const boxes = this.boxes;
    let bi = 0;
    if (state.attackBoxes) {
      for (let i = 0; i < state.attackBoxes.length && bi < boxes.length; i++) {
        this.showBox(boxes[bi++], state.attackBoxes[i], DEBUG_COLORS.attack);
      }
    }
    if (state.grabBox && bi < boxes.length) this.showBox(boxes[bi++], state.grabBox, DEBUG_COLORS.grab);
    if (state.hurtBoxes) {
      for (let i = 0; i < state.hurtBoxes.length && bi < boxes.length; i++) {
        this.showBox(boxes[bi++], state.hurtBoxes[i], DEBUG_COLORS.hurt);
      }
    }
    if (state.attacker && bi < boxes.length) this.showBox(boxes[bi++], state.attacker, DEBUG_COLORS.hurt);
    if (state.defender && bi < boxes.length) this.showBox(boxes[bi++], state.defender, DEBUG_COLORS.hurt);
    for (let i = bi; i < boxes.length; i++) boxes[i].mesh.visible = false;
    this.counts.boxes = bi;

    // aoes
    const aoes = this.aoes;
    const groundBase = state.groundY ?? 0;
    let ai = 0;
    if (state.aoes) {
      for (let i = 0; i < state.aoes.length && ai < aoes.length; i++) {
        const a = state.aoes[i];
        const mesh = aoes[ai++].mesh;
        mesh.visible = true;
        mesh.position.set(a.x, (a.y ?? groundBase) + AOE_HEIGHT * 0.5, a.z);
        const r = Math.max(0.01, a.radius);
        mesh.scale.set(r, AOE_HEIGHT, r);
      }
    }
    for (let i = ai; i < aoes.length; i++) aoes[i].mesh.visible = false;
    this.counts.aoes = ai;

    // projectiles (+ velocity path segment)
    const projectiles = this.projectiles;
    let pi = 0;
    if (state.projectiles) {
      for (let i = 0; i < state.projectiles.length && pi < projectiles.length; i++) {
        const p = state.projectiles[i];
        const slot = projectiles[pi++];
        slot.mesh.visible = true;
        slot.mesh.position.set(p.x, p.y, p.z);
        slot.mesh.scale.setScalar(Math.max(0.05, p.radius ?? PROJECTILE_RADIUS));
        const vx = p.vx ?? 0, vy = p.vy ?? 0, vz = p.vz ?? 0;
        if (vx * vx + vy * vy + vz * vz > 1e-12) {
          const arr = slot.linePos;
          arr[0] = p.x; arr[1] = p.y; arr[2] = p.z;
          arr[3] = p.x + vx * PROJECTILE_TRAIL_SEC;
          arr[4] = p.y + vy * PROJECTILE_TRAIL_SEC;
          arr[5] = p.z + vz * PROJECTILE_TRAIL_SEC;
          slot.lineAttr.needsUpdate = true;
          slot.line.visible = true;
        } else {
          slot.line.visible = false;
        }
      }
    }
    for (let i = pi; i < projectiles.length; i++) {
      projectiles[i].mesh.visible = false;
      projectiles[i].line.visible = false;
    }
    this.counts.projectiles = pi;

    // landing point
    const lp = state.landingPoint;
    if (lp) {
      this.landing.visible = true;
      this.landing.position.set(lp.x, lp.y + 0.04, lp.z);
      const r = Math.max(0.05, lp.radius ?? 1);
      this.landing.scale.set(r, r, 1);
    } else {
      this.landing.visible = false;
    }

    // ground height cross + ground arena outlines in one dynamic LineSegments
    const gp = this.groundPos;
    let o = 0;
    if (state.groundY !== undefined) {
      const y = state.groundY + 0.02;
      gp[o++] = -GROUND_REACH; gp[o++] = y; gp[o++] = 0; gp[o++] = GROUND_REACH; gp[o++] = y; gp[o++] = 0;
      gp[o++] = 0; gp[o++] = y; gp[o++] = -GROUND_REACH; gp[o++] = 0; gp[o++] = y; gp[o++] = GROUND_REACH;
    }
    if (state.groundArenas) {
      for (let i = 0; i < state.groundArenas.length; i++) {
        if (o + 24 > gp.length) break;
        const a = state.groundArenas[i];
        const y = a.y + 0.02;
        const x0 = a.x - a.halfW, x1 = a.x + a.halfW;
        const z0 = a.z - a.halfD, z1 = a.z + a.halfD;
        gp[o++] = x0; gp[o++] = y; gp[o++] = z0; gp[o++] = x1; gp[o++] = y; gp[o++] = z0;
        gp[o++] = x1; gp[o++] = y; gp[o++] = z0; gp[o++] = x1; gp[o++] = y; gp[o++] = z1;
        gp[o++] = x1; gp[o++] = y; gp[o++] = z1; gp[o++] = x0; gp[o++] = y; gp[o++] = z1;
        gp[o++] = x0; gp[o++] = y; gp[o++] = z1; gp[o++] = x0; gp[o++] = y; gp[o++] = z0;
      }
    }
    if (o > 0) {
      this.groundGeo.setDrawRange(0, o / 3);
      this.groundAttr.needsUpdate = true;
    }
    this.groundLines.visible = o > 0;
  }

  private showBox(slot: BoxSlot, b: DebugBox, defaultColor: number): void {
    const w = Math.max(0.01, b.radius) * 2;
    slot.mesh.visible = true;
    slot.mesh.position.set(b.x, b.y, b.z);
    slot.mesh.scale.set(w, Math.max(0.01, b.height ?? w), w);
    slot.mesh.rotation.y = b.yaw ?? 0;
    slot.mat.color.setHex(b.color ?? defaultColor);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.group.clear();
    this.counts.boxes = 0;
    this.counts.aoes = 0;
    this.counts.projectiles = 0;
  }
}
