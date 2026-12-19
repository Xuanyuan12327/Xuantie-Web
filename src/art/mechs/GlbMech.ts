/**
 * GlbMech — loads the redesigned Blender mechs (public/art/mechs/mech_<id>.glb,
 * exported by scripts/blender-mech-export.py) and assembles them into a MechKit.
 *
 * The GLB is a flat set of group nodes at their pivots:
 *   J_Hip / J_Torso / J_Head / J_ArmL / J_ArmR / J_ElbowL / J_ElbowR /
 *   J_LegL / J_LegR / J_ShinL / J_ShinR   — rigid joints matching MechKit groups
 *   D_swing_* / D_wing_* / D_shield* / D_gun / D_barrel — animated sub-assemblies
 *   M_<mount> / F_<n>                     — attachment markers & thruster flame anchors
 *
 * Every group's children carry group-local coordinates in the Y-up game frame and
 * material names map 1:1 onto MechMatSet slots (armor_primary → armorPrimary, ...).
 * Parts are merged per (group, slot, tier) once per mech and shared by every rig;
 * each rig still gets its own MechMatSet (team rim / hit flash / energy boost) and
 * its own inverted-hull outlines, exactly like the procedural builders.
 *
 * When the GLB is missing (tests, load failure) MechRig falls back to the
 * procedural builders in ./builders.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { refineJoint } from './RigRefinement';
import { MECH_ORDER, type MechId } from '../../config';
import { publicUrl } from '../../assetUrl';
import * as G from './ArmorGeo';
import type { MechKit, MechDyn } from './MechKit';

export type MatSlot =
  | 'armorPrimary' | 'armorSecondary' | 'armorDark' | 'horn' | 'joint'
  | 'edgeWear' | 'weapon' | 'hazard' | 'energy' | 'energyCore';

const MATERIAL_SLOT: Record<string, MatSlot> = {
  armor_primary: 'armorPrimary',
  armor_secondary: 'armorSecondary',
  armor_dark: 'armorDark',
  horn_paint: 'horn',
  fin_cyan: 'horn',
  feather_red: 'horn',
  belt_cream: 'horn',
  claw_gold: 'horn',
  mechanical_joint: 'joint',
  edge_wear: 'edgeWear',
  weapon_metal: 'weapon',
  hazard_stripe: 'hazard',
  energy_core: 'energy',
  energy_core_hot: 'energyCore',
};

/** Slots that receive the team-coloured inverted-hull silhouette outline. */
const OUTLINE_SLOTS: ReadonlySet<MatSlot> = new Set(['armorPrimary', 'armorSecondary', 'armorDark', 'horn', 'weapon']);
const ENERGY_SLOTS: ReadonlySet<MatSlot> = new Set(['energy', 'energyCore']);

/** Tier cuts on the largest part dimension (game units): below → hidden on lower quality presets. */
const TIER1_MAX = 0.14;
const TIER2_MAX = 0.07;

/** UV density for the box-projected UVs (tiles per game unit). */
const UV_SCALE = 0.7;

export interface PartGeo {
  geo: THREE.BufferGeometry;
  slot: MatSlot;
  tier: 0 | 1 | 2;
  hasUv: boolean;
  hasColor: boolean;
}

interface GroupTemplate {
  name: string;
  /** Pivot position: root-relative, or relative to the parent group when `parent` is set. */
  pos: THREE.Vector3;
  quat: THREE.Quaternion | null;
  /** Name of the enclosing group node (D_barrel inside D_gun), or null for root groups. */
  parent: string | null;
  parts: PartGeo[];
}

interface MountTemplate {
  name: string;
  joint: string;
  pos: THREE.Vector3;
}

interface FlameTemplate {
  joint: string;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  w: number;
}

interface MechTemplate {
  groups: Map<string, GroupTemplate>;
  mounts: MountTemplate[];
  flames: FlameTemplate[];
}

const GROUP_RE = /^(J_|D_)/;
const assets = new Map<MechId, THREE.Object3D>();
const templates = new Map<MechId, MechTemplate | null>();
const inflightLoads = new Map<MechId, Promise<boolean>>();
let preloadPromise: Promise<void> | null = null;
let prefetchPromise: Promise<void> | null = null;

function createMechLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  try {
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch { /* ignore in constrained environments */ }
  return loader;
}

// ----------------------------------------------------------------------------
// loading
// ----------------------------------------------------------------------------

function registerAsset(id: MechId, scene: THREE.Object3D): void {
  assets.set(id, scene);
  templates.delete(id);
}

/** Parse a GLB ArrayBuffer for one mech (used by preload and by node-side tests). */
export function parseMechGlb(id: MechId, data: ArrayBuffer): Promise<boolean> {
  return new Promise((resolve) => {
    createMechLoader().parse(
      data,
      '',
      (gltf) => {
        registerAsset(id, gltf.scene);
        resolve(true);
      },
      (err) => {
        console.warn(`[glb-mech] 解析 mech_${id}.glb 失败`, err);
        resolve(false);
      },
    );
  });
}

/** Lazy-load a single mech GLB with in-flight promise deduplication. */
export function loadMechAsset(id: MechId, onLoaded?: (id: MechId) => void): Promise<boolean> {
  if (assets.has(id)) return Promise.resolve(true);
  const existing = inflightLoads.get(id);
  if (existing) return existing;
  const loader = createMechLoader();
  const p = loader.loadAsync(publicUrl(`/art/mechs/mech_${id}.glb`))
    .then((gltf) => {
      registerAsset(id, gltf.scene);
      onLoaded?.(id);
      return true;
    })
    .catch((err) => {
      console.warn(`[glb-mech] 无法加载 mech_${id}.glb，回退程序化模型`, err);
      return false;
    })
    .finally(() => {
      inflightLoads.delete(id);
    });
  inflightLoads.set(id, p);
  return p;
}

/**
 * Preload the priority GLB only. The interactive hangar streams the rest in the background.
 */
export function preloadMechAssets(priorityId: MechId = 'blade'): Promise<void> {
  if (assets.has(priorityId)) return Promise.resolve();
  if (preloadPromise) return preloadPromise;
  preloadPromise = loadMechAsset(priorityId).then(() => {});
  return preloadPromise;
}

/** Asynchronously prefetch the remaining mechs in the background without blocking boot. */
export function prefetchRemainingMechs(excludeId?: MechId, onEachLoaded?: (id: MechId) => void): Promise<void> {
  if (prefetchPromise) return prefetchPromise;
  const rest = MECH_ORDER.filter((id) => id !== excludeId && !assets.has(id));
  if (rest.length === 0) return Promise.resolve();
  prefetchPromise = Promise.all(rest.map((id) => loadMechAsset(id, onEachLoaded))).then(() => {});
  return prefetchPromise;
}

/** Legacy eager preload of all mechs (for diagnostics or pre-warm tests). */
export function preloadAllMechAssets(): Promise<void> {
  return Promise.all(MECH_ORDER.map((id) => loadMechAsset(id))).then(() => {});
}

export function hasMechAsset(id: MechId): boolean {
  return assets.has(id);
}

/** Drop loaded assets + cached templates (tests). */
export function resetMechAssets(): void {
  assets.clear();
  templates.clear();
  inflightLoads.clear();
  preloadPromise = null;
  prefetchPromise = null;
}

// ----------------------------------------------------------------------------
// geometry preparation
// ----------------------------------------------------------------------------

/** Box-projected UVs so the shared MechMatSet panel/ORM textures tile sensibly on merged parts. */
function addBoxUV(geo: THREE.BufferGeometry, scale: number): void {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    const nz = Math.abs(nrm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) { u = x; v = z; }
    else if (nx >= nz) { u = z; v = y; }
    else { u = x; v = y; }
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Normalize a BufferAttribute (`color`) into 3-component linear Float32 RGB (`[0..1]`) for safe merging. */
function normalizeColorAttribute(geo: THREE.BufferGeometry): boolean {
  const srcCol = geo.attributes.color;
  const count = geo.attributes.position.count;
  const out = new Float32Array(count * 3);
  if (!srcCol) {
    out.fill(1);
    geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
    return false;
  }
  const itemSize = srcCol.itemSize;
  const arr = srcCol.array as ArrayLike<number>;
  // BufferAttribute.getX/Y/Z already denormalizes when `normalized === true`;
  // only scale if an integer buffer accidentally left `normalized === false`.
  const scale = !srcCol.normalized
    ? arr instanceof Uint16Array ? 1 / 65535 : arr instanceof Uint8Array ? 1 / 255 : 1
    : 1;
  const clampAo = (v: number): number => (!Number.isFinite(v) ? 1 : Math.max(0.45, Math.min(1, v)));
  for (let i = 0; i < count; i++) {
    const r = clampAo(srcCol.getX(i) * scale);
    const g = itemSize >= 2 ? clampAo(srcCol.getY(i) * scale) : r;
    const b = itemSize >= 3 ? clampAo(srcCol.getZ(i) * scale) : r;
    out[i * 3] = r;
    out[i * 3 + 1] = g;
    out[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return true;
}

/** Clone + bake a mesh's transform into group-local space, normalising attributes for merging. */
function normalizeGeo(src: THREE.BufferGeometry, matrix: THREE.Matrix4): { geo: THREE.BufferGeometry; hadUv: boolean; hadColor: boolean } {
  const geo = src.clone();
  geo.applyMatrix4(matrix);
  const hadUv = Boolean(geo.attributes.uv);
  const hadColor = normalizeColorAttribute(geo);
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
      geo.deleteAttribute(name);
    }
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.index) {
    const n = geo.attributes.position.count;
    const arr = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) arr[i] = i;
    geo.setIndex(new THREE.BufferAttribute(arr, 1));
  }
  geo.morphAttributes = {};
  geo.clearGroups();
  if (!hadUv) addBoxUV(geo, UV_SCALE);
  geo.computeBoundingBox();
  return { geo, hadUv, hadColor };
}

function slotOf(material: THREE.Material | THREE.Material[]): MatSlot {
  const mat = Array.isArray(material) ? material[0] : material;
  const name = (mat?.name ?? '').trim().toLowerCase();
  return MATERIAL_SLOT[name] ?? 'armorPrimary';
}

function tierOf(geo: THREE.BufferGeometry, slot: MatSlot): 0 | 1 | 2 {
  const box = geo.boundingBox;
  let m = 0;
  if (box) {
    const size = box.getSize(new THREE.Vector3());
    m = Math.max(size.x, size.y, size.z);
  }
  let tier: 0 | 1 | 2 = m < TIER2_MAX ? 2 : m < TIER1_MAX ? 1 : 0;
  if (ENERGY_SLOTS.has(slot) && tier === 2) tier = 1;
  return tier;
}

// ----------------------------------------------------------------------------
// template extraction
// ----------------------------------------------------------------------------

function buildTemplate(root: THREE.Object3D, id: MechId): MechTemplate {
  root.updateMatrixWorld(true);
  const groups = new Map<string, GroupTemplate>();
  const mounts: MountTemplate[] = [];
  const flames: FlameTemplate[] = [];

  const groupNodes: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (GROUP_RE.test(o.name)) groupNodes.push(o);
    else if (o.name.startsWith('M_')) {
      const parentName = o.parent && GROUP_RE.test(o.parent.name) ? o.parent.name : 'J_Torso';
      mounts.push({ name: o.name.slice(2), joint: parentName, pos: o.position.clone() });
    } else if (o.name.startsWith('F_')) {
      const parentName = o.parent && GROUP_RE.test(o.parent.name) ? o.parent.name : 'J_Torso';
      const w = Number(o.userData?.flame_w);
      flames.push({
        joint: parentName,
        pos: o.position.clone(),
        quat: o.quaternion.clone(),
        w: Number.isFinite(w) && w > 0 ? w : 0.7,
      });
    }
  });

  for (const gn of groupNodes) {
    const inv = new THREE.Matrix4().copy(gn.matrixWorld).invert();
    const buckets = new Map<string, { geos: THREE.BufferGeometry[]; hadUv: boolean; hadColor: boolean }>();
    const batch = (slot: MatSlot, tier: number, norm: ReturnType<typeof normalizeGeo>): void => {
      const key = `${slot}:${tier}`;
      let entry = buckets.get(key);
      if (!entry) {
        entry = { geos: [], hadUv: true, hadColor: true };
        buckets.set(key, entry);
      }
      entry.geos.push(norm.geo);
      entry.hadUv &&= norm.hadUv;
      entry.hadColor &&= norm.hadColor;
    };
    gn.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      // The curved kabuto crest replaces the old head and shoulder spikes.
      if (id === 'blade' && /crescent_horn|shoulder_horn/.test(o.name)) return;
      // skip meshes owned by a nested group node (D_barrel inside D_gun)
      let p = o.parent;
      while (p && p !== gn) {
        if (GROUP_RE.test(p.name)) return;
        p = p.parent;
      }
      const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
      const norm = normalizeGeo(mesh.geometry as THREE.BufferGeometry, m);
      const slot = slotOf(mesh.material as THREE.Material | THREE.Material[]);
      const structural = /hand|finger|wrist|grip|pommel|palm|knuckle|neck|visor|eye|joint|elbow|hilt|ankle|blade|handle/.test(o.name);
      batch(slot, structural || ENERGY_SLOTS.has(slot) ? 0 : tierOf(norm.geo, slot), norm);
    });
    refineJoint(id, gn.name, (geo, slot, tier) => {
      batch(slot, tier, normalizeGeo(geo, new THREE.Matrix4()));
      geo.dispose();
    });

    const parts: PartGeo[] = [];
    for (const [key, entry] of buckets) {
      const [slot, tierStr] = key.split(':');
      const tier = Number(tierStr) as 0 | 1 | 2;
      const merged = entry.geos.length > 1 ? mergeGeometries(entry.geos, false) : entry.geos[0];
      if (merged) {
        if (entry.geos.length > 1) merged.computeBoundingSphere();
        parts.push({ geo: merged, slot: slot as MatSlot, tier, hasUv: entry.hadUv, hasColor: entry.hadColor });
      } else {
        for (const g of entry.geos) parts.push({ geo: g, slot: slot as MatSlot, tier, hasUv: entry.hadUv, hasColor: entry.hadColor });
      }
    }

    const parent = gn.parent && GROUP_RE.test(gn.parent.name) ? gn.parent.name : null;
    const identity = Math.abs(gn.quaternion.w) > 0.999999;
    groups.set(gn.name, {
      name: gn.name,
      pos: gn.position.clone(),
      quat: identity ? null : gn.quaternion.clone(),
      parent,
      parts,
    });
  }

  return { groups, mounts, flames };
}

function getTemplate(id: MechId): MechTemplate | null {
  if (templates.has(id)) return templates.get(id) ?? null;
  const asset = assets.get(id);
  let tpl: MechTemplate | null = null;
  if (asset) {
    try {
      tpl = buildTemplate(asset, id);
    } catch (err) {
      console.warn(`[glb-mech] 模板构建失败 mech_${id}`, err);
      tpl = null;
    }
  }
  templates.set(id, tpl);
  return tpl;
}

// ----------------------------------------------------------------------------
// assembly
// ----------------------------------------------------------------------------

const JOINT_KIT: Record<string, (k: MechKit) => THREE.Object3D> = {
  J_Hip: (k) => k.body,
  J_Torso: (k) => k.torso,
  J_Head: (k) => k.head,
  J_ArmL: (k) => k.armL,
  J_ElbowL: (k) => k.elbowL,
  J_ArmR: (k) => k.armR,
  J_ElbowR: (k) => k.elbowR,
  J_LegL: (k) => k.legL,
  J_ShinL: (k) => k.shinL,
  J_LegR: (k) => k.legR,
  J_ShinR: (k) => k.shinR,
};

interface SwingParams { ax: number; az: number; amp: number; phase: number; flare: number }
const SWING_PARAMS: Record<string, SwingParams> = {
  D_swing_front: { ax: 0.30, az: 0.0, amp: 0.9, phase: 0.1, flare: 0.30 },
  D_swing_side_L: { ax: 0.45, az: 0.45, amp: 0.8, phase: 1.7, flare: 0.28 },
  D_swing_side_R: { ax: 0.45, az: -0.45, amp: 0.8, phase: -1.7, flare: 0.28 },
  D_swing_back: { ax: 0.60, az: 0.12, amp: 1.0, phase: 0.3, flare: 0.32 },
  D_swing_tail: { ax: 0.22, az: 0.5, amp: 0.8, phase: 0.7, flare: 0.3 },
};

interface WingParams { fx: number; fy: number; fz: number; phase: number; side: number }
const WING_PARAMS: Record<string, WingParams> = {
  D_wing_up_L: { fx: 0.0, fy: 0.95, fz: -0.30, phase: 0.2, side: 1 },
  D_wing_up_R: { fx: 0.0, fy: -0.95, fz: 0.30, phase: 0.2, side: -1 },
  D_wing_mid_L: { fx: 0.05, fy: 0.80, fz: -0.22, phase: 1.1, side: 1 },
  D_wing_mid_R: { fx: 0.05, fy: -0.80, fz: 0.22, phase: 1.1, side: -1 },
  D_wing_low_L: { fx: 0.0, fy: 0.65, fz: -0.14, phase: 2.0, side: 1 },
  D_wing_low_R: { fx: 0.0, fy: -0.65, fz: 0.14, phase: 2.0, side: -1 },
};

const FLAME_LEN = 0.46;
const FLAME_RADIUS = 0.085;

function addParts(kit: MechKit, parent: THREE.Object3D, parts: PartGeo[], outline = true): void {
  for (const p of parts) {
    const mat = kit.mats[p.slot] as THREE.Material;
    const mesh = new THREE.Mesh(p.geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = !ENERGY_SLOTS.has(p.slot);
    parent.add(mesh);
    if (p.tier === 1) kit.tier1.push(mesh);
    else if (p.tier === 2) kit.tier2.push(mesh);
    kit.tris += G.triCount(p.geo);
    kit.meshes++;
    if (outline && OUTLINE_SLOTS.has(p.slot) && p.tier < 2) kit.hull(mesh);
  }
}

/**
 * Populate `kit` with the GLB mech for `id`. Returns false when the asset (or a
 * required joint) is unavailable so MechRig can fall back to the procedural builder.
 */
export function assembleGlbMech(kit: MechKit, id: MechId): boolean {
  const tpl = getTemplate(id);
  if (!tpl) return false;
  const g = (name: string): GroupTemplate | undefined => tpl.groups.get(name);

  const hip = g('J_Hip');
  const torso = g('J_Torso');
  const head = g('J_Head');
  const armL = g('J_ArmL');
  const armR = g('J_ArmR');
  const elbowL = g('J_ElbowL');
  const elbowR = g('J_ElbowR');
  const legL = g('J_LegL');
  const legR = g('J_LegR');
  const shinL = g('J_ShinL');
  const shinR = g('J_ShinR');
  if (!hip || !torso || !head || !armL || !armR || !elbowL || !elbowR || !legL || !legR || !shinL || !shinR) {
    console.warn(`[glb-mech] mech_${id}.glb 缺少关节节点`);
    return false;
  }

  // Enable baked GLB vertex-color AO on solid armor/joint/weapon slots when present
  let anyAo = false;
  for (const gt of tpl.groups.values()) {
    if (gt.parts.some((p) => p.hasColor)) { anyAo = true; break; }
  }
  if (anyAo) {
    for (const m of [
      kit.mats.armorPrimary, kit.mats.armorSecondary, kit.mats.armorDark,
      kit.mats.horn, kit.mats.joint, kit.mats.edgeWear, kit.mats.weapon, kit.mats.hazard,
    ]) {
      m.vertexColors = true;
      m.needsUpdate = true;
    }
  }

  // ---- joint pivots (MechKit convention: arm/leg roots in root space, elbows/shins/head relative) ----
  kit.torso.position.copy(torso.pos);
  kit.head.position.copy(head.pos).sub(torso.pos);
  kit.armL.position.copy(armL.pos);
  kit.armR.position.copy(armR.pos);
  kit.elbowL.position.copy(elbowL.pos).sub(armL.pos);
  kit.elbowR.position.copy(elbowR.pos).sub(armR.pos);
  kit.legL.position.copy(legL.pos);
  kit.legR.position.copy(legR.pos);
  kit.shinL.position.copy(shinL.pos).sub(legL.pos);
  kit.shinR.position.copy(shinR.pos).sub(legR.pos);

  // ---- joint meshes ----
  addParts(kit, kit.body, hip.parts);
  addParts(kit, kit.torso, torso.parts);
  addParts(kit, kit.head, head.parts);
  addParts(kit, kit.armL, armL.parts);
  addParts(kit, kit.armR, armR.parts);
  addParts(kit, kit.elbowL, elbowL.parts);
  addParts(kit, kit.elbowR, elbowR.parts);
  addParts(kit, kit.legL, legL.parts);
  addParts(kit, kit.legR, legR.parts);
  addParts(kit, kit.shinL, shinL.parts);
  addParts(kit, kit.shinR, shinR.parts);

  const dyn: MechDyn = kit.dyn;

  // ---- skirt / tasset swings (children of the hip) ----
  for (const [name, gt] of tpl.groups) {
    if (!name.startsWith('D_swing_')) continue;
    const params = SWING_PARAMS[name] ?? SWING_PARAMS.D_swing_side_L;
    const obj = new THREE.Group();
    obj.name = name;
    obj.position.copy(gt.pos);
    kit.body.add(obj);
    addParts(kit, obj, gt.parts);
    dyn.swings.push({ obj, bx: 0, by: 0, bz: 0, ...params });
  }

  // ---- folding wings (dash) ----
  for (const [name, gt] of tpl.groups) {
    if (!name.startsWith('D_wing_')) continue;
    const params = WING_PARAMS[name];
    if (!params) continue;
    const obj = new THREE.Group();
    obj.name = name;
    obj.position.copy(gt.pos).sub(torso.pos);
    kit.torso.add(obj);
    addParts(kit, obj, gt.parts);
    dyn.wings.push({ obj, bx: 0, by: 0, bz: 0, ...params });
  }

  // ---- tower shield rig (tank) ----
  const shieldTpl = g('D_shield');
  let shieldGroup: THREE.Group | null = null;
  if (shieldTpl) {
    const sh = new THREE.Group();
    sh.name = 'D_shield';
    sh.position.copy(shieldTpl.pos).sub(elbowL.pos);
    kit.elbowL.add(sh);
    addParts(kit, sh, shieldTpl.parts);
    shieldGroup = sh;

    const rings: THREE.Object3D[] = [];
    for (const rk of ['D_shield_ring1', 'D_shield_ring2']) {
      const rt = g(rk);
      const rg = new THREE.Group();
      rg.name = rk;
      if (rt) {
        rg.position.copy(rt.pos).sub(shieldTpl.pos);
        addParts(kit, rg, rt.parts);
      }
      sh.add(rg);
      rings.push(rg);
    }

    const coreTpl = g('D_shield_core');
    const core = new THREE.Group();
    core.name = 'D_shield_core';
    if (coreTpl) {
      core.position.copy(coreTpl.pos).sub(shieldTpl.pos);
      addParts(kit, core, coreTpl.parts);
    }
    sh.add(core);

    // additive parry-ripple ring (hidden until flash surges) — same contract as the procedural Tank
    const waveMat = new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    kit.mats.all.push(waveMat);
    const wave = new THREE.Mesh(G.torus(0.5, 0.045, 5, 28), waveMat);
    wave.position.set(0, 0.1, 0.24);
    wave.visible = false;
    wave.name = 'shieldWave';
    sh.add(wave);

    dyn.shield = { group: sh, rings, core, wave, baseX: 0, baseY: 0, guardX: -0.35, guardY: -0.22 };
  }

  // ---- rotary cannon (cannon): recoil group + spinning barrel cluster ----
  const gunTpl = g('D_gun');
  if (gunTpl) {
    const gun = new THREE.Group();
    gun.name = 'D_gun';
    gun.position.copy(gunTpl.pos).sub(elbowR.pos);
    if (gunTpl.quat) gun.quaternion.copy(gunTpl.quat);
    kit.elbowR.add(gun);
    addParts(kit, gun, gunTpl.parts);
    dyn.gun = { group: gun, baseZ: gun.position.z };

    const barrelTpl = g('D_barrel');
    if (barrelTpl) {
      const barrel = new THREE.Group();
      barrel.name = 'D_barrel';
      barrel.position.copy(barrelTpl.pos);
      gun.add(barrel);
      addParts(kit, barrel, barrelTpl.parts);
      dyn.barrel = barrel;
    }
  }

  // ---- thruster flames ----
  for (const f of tpl.flames) {
    const parent = JOINT_KIT[f.joint]?.(kit);
    if (!parent) continue;
    const obj = new THREE.Group();
    obj.position.copy(f.pos);
    obj.quaternion.copy(f.quat);
    parent.add(obj);
    const flame = new THREE.Mesh(G.cone(FLAME_RADIUS, FLAME_LEN, 8), kit.fireMat);
    flame.position.set(0, 0, FLAME_LEN * 0.5);
    flame.rotation.x = Math.PI / 2;
    flame.castShadow = false;
    flame.receiveShadow = false;
    obj.add(flame);
    kit.fireMeshes.push(flame);
    dyn.flames.push({ obj, w: f.w, phase: f.pos.x * 3.1 + f.pos.y * 1.7 });
  }

  // ---- mounts ----
  for (const m of tpl.mounts) {
    const parent = m.joint === 'D_shield' && shieldGroup ? shieldGroup : JOINT_KIT[m.joint]?.(kit);
    if (!parent) continue;
    kit.mount(m.name, parent, m.pos.x, m.pos.y, m.pos.z);
  }

  return true;
}

/** Exposed for diagnostics/tests: template stats for a loaded mech. */
export function mechTemplateStats(id: MechId): { groups: number; parts: number; mounts: number; flames: number } | null {
  const tpl = getTemplate(id);
  if (!tpl) return null;
  let parts = 0;
  for (const gt of tpl.groups.values()) parts += gt.parts.length;
  return { groups: tpl.groups.size, parts, mounts: tpl.mounts.length, flames: tpl.flames.length };
}

/** Verify whether the parsed GLB template supplies baked TEXCOORD_0 and COLOR_0 AO data. */
export function mechTemplateHasAoAndUv(id: MechId): { hasUv: boolean; hasColor: boolean; minColor: number; meanColor: number } {
  const tpl = getTemplate(id);
  if (!tpl) return { hasUv: false, hasColor: false, minColor: 0, meanColor: 0 };
  let total = 0;
  let uvCount = 0;
  let colCount = 0;
  let minColor = 1;
  let sumColor = 0;
  let sumVerts = 0;
  for (const gt of tpl.groups.values()) {
    for (const p of gt.parts) {
      total++;
      if (p.hasUv) uvCount++;
      if (p.hasColor) colCount++;
      const col = p.geo.attributes.color;
      if (col) {
        for (let i = 0; i < col.count; i++) {
          const r = col.getX(i);
          if (r < minColor) minColor = r;
          sumColor += r;
          sumVerts++;
        }
      }
    }
  }
  return {
    hasUv: total > 0 && uvCount === total,
    hasColor: total > 0 && colCount === total,
    minColor: sumVerts > 0 ? minColor : 0,
    meanColor: sumVerts > 0 ? sumColor / sumVerts : 0,
  };
}
