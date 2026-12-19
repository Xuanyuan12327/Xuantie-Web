/**
 * Frame transport. The offline compiler has already unwrapped, merged and weighted
 * the three skinned partitions. A match creates only the instance's skeleton and
 * material uniforms. LODs use different index buffers on the same vertex streams.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MECH_ORDER, type MechId } from '../../config';
import { publicUrl } from '../../assetUrl';
import * as G from './ArmorGeo';
import type { MechKit } from './MechKit';
import { frameMaterials, type MechMatSet } from './MechMaterials';
import type { TeamId } from './CharacterRim';
import { SENTRY_KINDS, type MinionKind } from './builders/Minions';

export const GUARDIAN_FRAMES = ['zhenyue_remnant','yuantong_deep','lingshu_phantom','taixu_colossus','primordial_xuantie'] as const;
export type GuardianFrame = typeof GUARDIAN_FRAMES[number];
export type VariantFrame = GuardianFrame | MinionKind;
export type FrameId = MechId | VariantFrame;
export function isSentryFrame(key?: string | null): key is MinionKind {
  return !!key && (SENTRY_KINDS as readonly string[]).includes(key);
}
export function isGuardianFrame(key?: string | null): key is GuardianFrame {
  return !!key && (GUARDIAN_FRAMES as readonly string[]).includes(key);
}

export type MatSlot =
  | 'armorPrimary' | 'armorSecondary' | 'armorDark' | 'horn' | 'joint'
  | 'edgeWear' | 'weapon' | 'hazard' | 'energy' | 'energyCore' | 'rubber' | 'silk';

const MATERIAL_SLOT: Record<string, MatSlot> = {
  rubber_hose: 'rubber', silk: 'silk',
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


interface FramePart {
  slot: MatSlot;
  limb: string;
  levels: (THREE.BufferGeometry | null)[];
}
interface FrameTemplate {
  parts: FramePart[];
  skeleton: THREE.Skeleton;
  clips: THREE.AnimationClip[];
  samples: Map<string, THREE.MeshStandardMaterial>;
  markers: THREE.Object3D[];
}
const assets = new Map<FrameId, FrameTemplate>();
const inflightLoads = new Map<FrameId, Promise<boolean>>();
let preloadPromise: Promise<void> | null = null;
let prefetchPromise: Promise<void> | null = null;


function createMechLoader(): GLTFLoader {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // Headless physics and asset tests have no image decoder. Geometry, bones,
  // clips, LODs and material indices still follow the exact browser load path.
  if (typeof Image === 'undefined' && typeof createImageBitmap === 'undefined') {
    loader.register(() => ({
      name: 'XUANTIE_headless_textures',
      loadTexture: async () => new THREE.Texture(),
    }));
  }
  return loader;
}

async function registerAsset(id: FrameId, gltf: GLTF): Promise<void> {
  const { scene, parser, animations } = gltf;
  const samples = new Map<string, THREE.MeshStandardMaterial>();
  const parts: FramePart[] = [];
  const markers: THREE.Object3D[] = [];
  const rigs: THREE.SkinnedMesh[] = [];
  scene.traverse(o => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) rigs.push(o as THREE.SkinnedMesh);
    else if (/^[FM]_/.test(o.name)) markers.push(o);
  });
  const skeleton = rigs[0]?.skeleton;
  if (!skeleton || !animations.length) throw Error('Missing articulated frame in ' + id);
  const bones = new Set(skeleton.bones.map(b => b.name));
  if (!Object.keys(JOINT_KIT).every(key => bones.has(key))) throw Error('Incomplete rig in ' + id);
  const json = parser.json;
  await Promise.all(rigs.map(async mesh => {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const slot = MATERIAL_SLOT[mat.name];
    if (!slot) throw Error('Unmapped frame material ' + mat.name);
    samples.set(mat.name, mat);
    for (const tex of [mat.map, mat.normalMap, mat.roughnessMap]) if (tex) tex.anisotropy = 4;
    const assoc = parser.associations.get(mesh);
    const node = json.nodes.find((n: { mesh?: number }) => n.mesh !== undefined && n.mesh === assoc?.meshes);
    if (!node) throw Error('Missing frame mesh association');
    const matId = parser.associations.get(mat)?.materials ?? json.materials.findIndex((m: { name: string }) => m.name === mat.name);
    const part: FramePart = { slot, limb: node.extras.limb, levels: [mesh.geometry] };
    parts.push(part);
    for (const index of node.extensions.MSFT_lod.ids) {
      const lod = json.meshes[json.nodes[index].mesh];
      const primitive = lod.primitives.find((p: {material: number}) => p.material === matId);
      if (!primitive) {
        part.levels.push(null);
        continue;
      }
      const geo = new THREE.BufferGeometry();
      for (const [attr, buffer] of Object.entries(mesh.geometry.attributes)) geo.setAttribute(attr, buffer);
      geo.setIndex(await parser.getDependency('accessor', primitive.indices));
      geo.boundingBox = mesh.geometry.boundingBox;
      geo.boundingSphere = mesh.geometry.boundingSphere;
      part.levels.push(geo);
    }
  }));
  assets.set(id, { parts, markers, samples, skeleton, clips: animations });
}

export async function parseMechGlb(id: FrameId, data: ArrayBuffer): Promise<boolean> {
  try {
    await registerAsset(id, await createMechLoader().parseAsync(data, ''));
    return true;
  } catch (err) {
    console.warn('[glb-mech] 机体解析失败', id, err);
    return false;
  }
}

export function loadedFrameMaterials(id: MechId, team: TeamId, visual: FrameId = id): MechMatSet | null {
  const frame = assets.get(visual);
  return frame ? frameMaterials(id, team, frame.samples) : null;
}

/** Lazy-load a single mech GLB with in-flight promise deduplication. */
export function loadMechAsset<T extends FrameId>(id: T, onLoaded?: (id: T) => void): Promise<boolean> {
  if (assets.has(id)) return Promise.resolve(true);
  const existing = inflightLoads.get(id);
  if (existing) return existing;
  const loader = createMechLoader();
  const p = loader.loadAsync(publicUrl(isSentryFrame(id) ? `/art/sentries/${id}.glb`
    : isGuardianFrame(id) ? `/art/guardians/${id}.glb` : `/art/mechs/mech_${id}.glb`))
    .then(async (gltf) => {
      await registerAsset(id, gltf);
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

export function hasMechAsset(id: FrameId): boolean {
  return assets.has(id);
}

/** Drop loaded assets + cached templates (tests). */
export function resetMechAssets(): void {
  assets.clear();
  inflightLoads.clear();
  preloadPromise = null;
  prefetchPromise = null;
}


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


function attachDynamics(kit: MechKit, pivots: Map<string, THREE.Object3D>): void {
  const dyn = kit.dyn;
  for (const [name, obj] of pivots) {
    if (name.startsWith('D_swing_')) {
      dyn.swings.push({ obj, bx:0, by:0, bz:0, ...(SWING_PARAMS[name] ?? SWING_PARAMS.D_swing_side_L) });
    }
    if (WING_PARAMS[name]) dyn.wings.push({ obj, bx:0, by:0, bz:0, ...WING_PARAMS[name] });
  }
  const sh = pivots.get('D_shield') as THREE.Group;
  if (sh) {
    const rings = [pivots.get('D_shield_ring1')!, pivots.get('D_shield_ring2')!];
    const core = pivots.get('D_shield_core')!;
    const waveMat = new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    kit.mats.all.push(waveMat);
    const wave = new THREE.Mesh(G.torus(0.5, 0.045, 5, 28), waveMat);
    wave.position.set(0, 0.1, 0.24);
    wave.visible = false;
    wave.name = 'shieldWave';
    sh.add(wave);

    dyn.shield = { group: sh, rings, core, wave, baseX: 0, baseY: 0, guardX: -0.35, guardY: -0.22 };
  }

  const gun = pivots.get('D_gun') as THREE.Group;
  if (gun) {
    dyn.gun = { group: gun, baseZ: gun.position.z };
    dyn.barrel = pivots.get('D_barrel') as THREE.Group;
  }
}

export function assembleGlbMech(kit: MechKit, id: FrameId): boolean {
  const source = assets.get(id);
  if (!source) return false;
  const pivots = new Map<string, THREE.Object3D>();
  for (const bone of source.skeleton.bones) {
    const pivot = JOINT_KIT[bone.name]?.(kit) ?? new THREE.Group();
    pivot.name = bone.name;
    pivot.position.copy(bone.position);
    pivot.quaternion.copy(bone.quaternion);
    pivots.set(bone.name, pivot);
  }
  // Named gameplay pivots may be wrapped by shoulder/hand adapters later. A
  // zero-offset Bone below each one keeps inverse binds and sockets identical.
  const bones = source.skeleton.bones.map(src => {
    const pivot = pivots.get(src.name)!;
    const parent = pivots.get(src.parent?.name ?? '') ?? kit.group;
    if (pivot.parent !== parent) parent.add(pivot);
    const bone = new THREE.Bone();
    bone.name = src.name + '_skin';
    pivot.add(bone);
    return bone;
  });
  const skeleton = new THREE.Skeleton(bones, source.skeleton.boneInverses);
  const surfaces = source.parts.map(part => {
    const mat = part.slot === 'silk' ? source.samples.get('silk')!.clone() : kit.mats[part.slot];
    if (part.slot === 'silk') {
      mat.name = id + ':silk';
      mat.vertexColors = true;
      kit.mats.all.push(mat);
    }
    const geom = part.levels[0]!;
    const mesh = new THREE.SkinnedMesh(geom, mat);
    mesh.name = id + ':' + part.limb + ':' + part.slot;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.castShadow = !part.slot.startsWith('energy');
    mesh.receiveShadow = mesh.castShadow;
    mesh.frustumCulled = false;
    // Attached bind mode cancels the limb's world transform before skinning.
    // The FP controller can reparent an elbow with its geometry still attached.
    (part.limb === 'R' ? kit.elbowR : part.limb === 'L' ? kit.elbowL : kit.group).add(mesh);
    kit.tris += G.triCount(geom); kit.meshes++;
    return {mesh, levels:part.levels};
  });
  kit.frame = { pivots, clips:source.clips, skeleton, surfaces };
  attachDynamics(kit,pivots);
  for (const marker of source.markers) {
    const parent = pivots.get(marker.parent!.name);
    if (!parent) continue;
    const p = marker.position;
    if (marker.name.startsWith('M_')) {
      kit.mount(marker.name.slice(2), parent, p.x,p.y,p.z);
      continue;
    }
    const obj = new THREE.Group();
    obj.position.copy(p); obj.quaternion.copy(marker.quaternion); parent.add(obj);
    const flame = new THREE.Mesh(G.cone(0.085, 0.46, 8), kit.fireMat);
    flame.position.z = 0.23;
    flame.rotation.x = Math.PI / 2;
    obj.add(flame);
    kit.fireMeshes.push(flame);
    kit.dyn.flames.push({ obj, w: Number(marker.userData.flame_w) || 0.7, phase: p.x * 3.1 + p.y * 1.7 });
  }
  return true;
}

export function mechTemplateStats(id: FrameId) {
  const tpl = assets.get(id);
  if (!tpl) return null;
  const mounts = tpl.markers.filter(o => o.name.startsWith('M_')).length;
  const triangles = [0,1,2].map(level => tpl.parts.reduce((n, part) => n + (part.levels[level]?.index?.count ?? 0) / 3, 0));
  return { groups:tpl.skeleton.bones.length, parts:tpl.parts.length, mounts,
    flames:tpl.markers.length - mounts, triangles, actions:tpl.clips.map(c => c.name) };
}

export function mechTemplateHasAoAndUv(id: FrameId) {
  const parts = assets.get(id)?.parts ?? [];
  let minColor = 1, sum = 0, count = 0;
  for (const part of parts) {
    const col = part.levels[0]!.attributes.color;
    if (!col) continue;
    for (let i=0;i<col.count;i++) { const value = col.getX(i); minColor = Math.min(minColor, value); sum+=value; count++; }
  }
  const has = (name: string) => parts.length > 0 && parts.every(part => !!part.levels[0]!.attributes[name]);
  return { hasUv:has('uv'), hasColor:has('color'), hasTangent:has('tangent'), hasWeights:has('skinWeight'), minColor, meanColor:sum / Math.max(1, count) };
}
