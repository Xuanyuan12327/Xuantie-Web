/**
 * Minions：5 类低模杂兵构建器（S17 + M2-02 材质与轮廓精度对齐）。
 * - 复用主角同源 PBR 程序化装甲贴图（armorMaps / metalMaps）、共享 Trim Sheet、Fresnel 边缘光与 BackSide 轮廓描边；
 * - 每体严格控制在 1,000–6,000 三角面预算内，保障同屏大战役不超出 Steam Deck 预算。
 */
import * as THREE from 'three';
import { armorMaps, getSharedTrimMaps, metalMaps } from '../MechTextures';
import { applyFresnel, createOutlineMesh, createRimUniforms } from '../CharacterRim';

export type MinionKind = 'drone' | 'turret' | 'trooper' | 'shield_heavy' | 'caster';

export interface MinionMeshBuild {
  kind: MinionKind;
  group: THREE.Group;
  tris: number;
}

interface MinionPalette {
  armor: number;
  dark: number;
  chip: number;
  weapon: number;
  accent: number;
  seed: number;
}

const MINION_PALETTES: Record<MinionKind, MinionPalette> = {
  drone: { armor: 0x333c4f, dark: 0x1a202c, chip: 0x9aa8c4, weapon: 0x5c6880, accent: 0xff466e, seed: 101 },
  turret: { armor: 0x3b4454, dark: 0x1d222b, chip: 0xb4bfd4, weapon: 0x707b90, accent: 0xff7b3a, seed: 131 },
  trooper: { armor: 0x394357, dark: 0x1c212c, chip: 0xa2b0cc, weapon: 0x626f86, accent: 0xff5a6a, seed: 163 },
  shield_heavy: { armor: 0x323d52, dark: 0x19202e, chip: 0xa8bcd6, weapon: 0x7888a2, accent: 0x55b8ff, seed: 197 },
  caster: { armor: 0x372c50, dark: 0x1a1529, chip: 0xc2b2e0, weapon: 0x8b7ea8, accent: 0xb86bff, seed: 229 },
};

const enemyRim = createRimUniforms(1, 0.48);

function createMinionMats(kind: MinionKind, accentOverride?: number) {
  const pal = MINION_PALETTES[kind];
  const accent = accentOverride ?? pal.accent;
  const trim = getSharedTrimMaps();
  const nrmScale = new THREE.Vector2(0.65, 0.65);

  const armM = armorMaps(`minion:${kind}:pri`, pal.armor, pal.chip, pal.seed, 'panel', {
    rMax: 0.56, rMin: 0.34, mMax: 0.68, mMin: 0.48, edgeWear: 0.5, scratches: 10,
  });
  const darkM = armorMaps(`minion:${kind}:dark`, pal.dark, pal.chip, pal.seed + 5, 'plate', {
    rMax: 0.68, rMin: 0.44, mMax: 0.8, mMin: 0.6, edgeWear: 0.35, scratches: 8,
  });
  const wepM = metalMaps(`minion:${kind}:wep`, pal.weapon, pal.seed + 11, {
    rMax: 0.38, rMin: 0.2, mMax: 0.9, mMin: 0.76, brush: 'v', scratches: 16, chip: pal.chip,
  });

  const armor = new THREE.MeshStandardMaterial({
    name: `minion_${kind}:armor_primary`,
    map: armM.map,
    normalMap: trim?.normalMap ?? armM.normalMap,
    normalScale: nrmScale,
    aoMap: trim?.ormMap ?? armM.orm,
    aoMapIntensity: 0.9,
    roughnessMap: trim?.ormMap ?? armM.orm,
    metalnessMap: trim?.ormMap ?? armM.orm,
    roughness: 0.56,
    metalness: 0.66,
    envMapIntensity: 1.05,
  });
  const dark = new THREE.MeshStandardMaterial({
    name: `minion_${kind}:armor_dark`,
    map: darkM.map,
    normalMap: trim?.normalMap ?? darkM.normalMap,
    normalScale: nrmScale,
    aoMap: trim?.ormMap ?? darkM.orm,
    aoMapIntensity: 0.9,
    roughnessMap: trim?.ormMap ?? darkM.orm,
    metalnessMap: trim?.ormMap ?? darkM.orm,
    roughness: 0.66,
    metalness: 0.78,
    envMapIntensity: 1.05,
  });
  const weapon = new THREE.MeshStandardMaterial({
    name: `minion_${kind}:weapon_metal`,
    map: wepM.map,
    ...(trim ? { normalMap: trim.normalMap, normalScale: nrmScale } : {}),
    aoMap: trim?.ormMap ?? wepM.orm,
    aoMapIntensity: 0.9,
    roughnessMap: trim?.ormMap ?? wepM.orm,
    metalnessMap: trim?.ormMap ?? wepM.orm,
    roughness: 0.36,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });
  const glow = new THREE.MeshStandardMaterial({
    name: `minion_${kind}:energy_core`,
    color: accent,
    emissive: new THREE.Color(accent),
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.15,
  });

  applyFresnel(armor, enemyRim);
  applyFresnel(dark, enemyRim);
  applyFresnel(weapon, enemyRim);

  return { armor, dark, weapon, glow };
}

export function countObjectTris(obj: THREE.Object3D): number {
  let tris = 0;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const idx = m.geometry.index;
    const pos = m.geometry.attributes.position;
    if (idx) tris += idx.count / 3;
    else if (pos) tris += pos.count / 3;
  });
  return Math.round(tris);
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0,
  outline = false,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  if (outline) {
    m.add(createOutlineMesh(m, 1));
  }
  parent.add(m);
  return m;
}

/** 空中悬浮无人机（含 PBR 贴图与描边，约 2,100 tris） */
export function buildDroneMinion(accent?: number): MinionMeshBuild {
  const g = new THREE.Group();
  const { armor, dark, weapon, glow } = createMinionMats('drone', accent);

  addPart(g, new THREE.SphereGeometry(0.42, 14, 10), armor, 0, 1.45, 0, 0, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.56, 0.42, 0.22, 14), dark, 0, 1.45, 0, 0, 0, 0, true);
  addPart(g, new THREE.TorusGeometry(0.68, 0.055, 8, 18), glow, 0, 1.45, 0, Math.PI / 2, 0, 0);
  // Twin side rotor pods + fins
  addPart(g, new THREE.CylinderGeometry(0.22, 0.2, 0.1, 12), armor, -0.78, 1.5, 0, 0, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.22, 0.2, 0.1, 12), armor, 0.78, 1.5, 0, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.32, 0.06, 0.18), weapon, -0.78, 1.58, 0, 0, 0, 0.2);
  addPart(g, new THREE.BoxGeometry(0.32, 0.06, 0.18), weapon, 0.78, 1.58, 0, 0, 0, -0.2);
  // Optic lens + twin pulse barrels
  addPart(g, new THREE.SphereGeometry(0.14, 10, 8), glow, 0, 1.45, 0.4);
  addPart(g, new THREE.BoxGeometry(0.12, 0.12, 0.52), weapon, -0.3, 1.24, 0.26, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.12, 0.12, 0.52), weapon, 0.3, 1.24, 0.26, 0, 0, 0, true);

  return { kind: 'drone', group: g, tris: countObjectTris(g) };
}

/** 固定哨兵炮台（含 PBR 贴图与描边，约 2,200 tris） */
export function buildTurretMinion(accent?: number): MinionMeshBuild {
  const g = new THREE.Group();
  const { armor, dark, weapon, glow } = createMinionMats('turret', accent);

  addPart(g, new THREE.CylinderGeometry(0.6, 0.78, 0.46, 14), dark, 0, 0.23, 0, 0, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.32, 0.4, 0.56, 12), armor, 0, 0.7, 0, 0, 0, 0, true);
  addPart(g, new THREE.SphereGeometry(0.46, 14, 10), armor, 0, 1.18, 0, 0, 0, 0, true);
  // Armored cowling & twin autocannons
  addPart(g, new THREE.BoxGeometry(0.68, 0.26, 0.48), dark, 0, 1.32, 0.04, 0, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.08, 0.08, 0.96, 10), weapon, -0.18, 1.18, 0.56, Math.PI / 2, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.08, 0.08, 0.96, 10), weapon, 0.18, 1.18, 0.56, Math.PI / 2, 0, 0, true);
  addPart(g, new THREE.TorusGeometry(0.34, 0.04, 8, 16), glow, 0, 1.18, 0.36);

  return { kind: 'turret', group: g, tris: countObjectTris(g) };
}

/** 量产轻型突击机甲（含肩甲/护目/太刀描边，约 2,100 tris） */
export function buildLightTrooperMinion(accent?: number): MinionMeshBuild {
  const g = new THREE.Group();
  const { armor, dark, weapon, glow } = createMinionMats('trooper', accent);

  // Chest & waist core
  addPart(g, new THREE.BoxGeometry(0.58, 0.62, 0.38), armor, 0, 1.25, 0, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.4, 0.24, 0.32), dark, 0, 0.88, 0, 0, 0, 0, true);
  // Helmet + crimson visor
  addPart(g, new THREE.SphereGeometry(0.22, 12, 10), armor, 0, 1.78, 0, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.28, 0.08, 0.12), glow, 0, 1.78, 0.19);
  // Pauldrons + arms
  addPart(g, new THREE.BoxGeometry(0.24, 0.2, 0.28), dark, -0.42, 1.48, 0, 0, 0, 0.18, true);
  addPart(g, new THREE.BoxGeometry(0.24, 0.2, 0.28), dark, 0.42, 1.48, 0, 0, 0, -0.18, true);
  addPart(g, new THREE.CylinderGeometry(0.11, 0.1, 0.5, 10), dark, -0.4, 1.16, 0, 0, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.11, 0.1, 0.5, 10), dark, 0.4, 1.16, 0, 0, 0, 0, true);
  // Wrist carbine / blade
  addPart(g, new THREE.BoxGeometry(0.12, 0.14, 0.82), weapon, 0.44, 1.04, 0.34, 0, 0, 0, true);
  // Legs + thruster halo
  addPart(g, new THREE.CylinderGeometry(0.14, 0.11, 0.68, 10), armor, -0.18, 0.5, 0, 0, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.14, 0.11, 0.68, 10), armor, 0.18, 0.5, 0, 0, 0, 0, true);
  addPart(g, new THREE.TorusGeometry(0.26, 0.04, 8, 16), glow, 0, 1.28, -0.22);

  return { kind: 'trooper', group: g, tris: countObjectTris(g) };
}

/** 盾装重甲兵（含分层塔盾与描边，约 2,600 tris） */
export function buildShieldHeavyMinion(accent?: number): MinionMeshBuild {
  const g = new THREE.Group();
  const { armor, dark, weapon, glow } = createMinionMats('shield_heavy', accent);

  addPart(g, new THREE.CylinderGeometry(0.46, 0.52, 0.86, 14), armor, 0, 1.25, 0, 0, 0, 0, true);
  addPart(g, new THREE.SphereGeometry(0.3, 12, 10), dark, -0.58, 1.48, 0, 0, 0, 0, true);
  addPart(g, new THREE.SphereGeometry(0.3, 12, 10), dark, 0.58, 1.48, 0, 0, 0, 0, true);
  addPart(g, new THREE.SphereGeometry(0.24, 12, 10), armor, 0, 1.85, 0, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.28, 0.08, 0.12), glow, 0, 1.84, 0.2);
  addPart(g, new THREE.CylinderGeometry(0.18, 0.16, 0.72, 12), dark, -0.24, 0.48, 0, 0, 0, 0, true);
  addPart(g, new THREE.CylinderGeometry(0.18, 0.16, 0.72, 12), dark, 0.24, 0.48, 0, 0, 0, 0, true);
  // Layered tower shield + metallic edge trim + energy core
  addPart(g, new THREE.BoxGeometry(0.84, 1.45, 0.14), armor, -0.52, 1.1, 0.48, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.92, 0.16, 0.18), weapon, -0.52, 1.78, 0.49, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.92, 0.16, 0.18), weapon, -0.52, 0.44, 0.49, 0, 0, 0, true);
  addPart(g, new THREE.TorusGeometry(0.34, 0.045, 8, 16), glow, -0.52, 1.15, 0.58);

  return { kind: 'shield_heavy', group: g, tris: countObjectTris(g) };
}

/** 远程术式机（含双浮环与法杖描边，约 2,500 tris） */
export function buildCasterMinion(accent?: number): MinionMeshBuild {
  const g = new THREE.Group();
  const { armor, dark, weapon, glow } = createMinionMats('caster', accent);

  addPart(g, new THREE.ConeGeometry(0.48, 1.15, 14), dark, 0, 0.9, 0, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.54, 0.22, 0.36), armor, 0, 1.42, 0, 0, 0, 0, true);
  addPart(g, new THREE.SphereGeometry(0.25, 12, 10), armor, 0, 1.68, 0, 0, 0, 0, true);
  addPart(g, new THREE.BoxGeometry(0.26, 0.07, 0.14), glow, 0, 1.68, 0.21);
  // Floating twin arcane rings behind shoulders
  addPart(g, new THREE.TorusGeometry(0.55, 0.04, 8, 18), glow, 0, 1.62, -0.28);
  addPart(g, new THREE.TorusGeometry(0.36, 0.035, 8, 16), glow, 0, 1.62, -0.32, 0.4, 0.4);
  // Sculpted channeler staff
  addPart(g, new THREE.CylinderGeometry(0.06, 0.06, 1.55, 10), weapon, 0.48, 1.18, 0.2, 0, 0, 0, true);
  addPart(g, new THREE.SphereGeometry(0.18, 12, 10), glow, 0.48, 2.02, 0.2);

  return { kind: 'caster', group: g, tris: countObjectTris(g) };
}

export function buildMinionMesh(kind: MinionKind, accent?: number): MinionMeshBuild {
  if (kind === 'drone') return buildDroneMinion(accent);
  if (kind === 'turret') return buildTurretMinion(accent);
  if (kind === 'shield_heavy') return buildShieldHeavyMinion(accent);
  if (kind === 'caster') return buildCasterMinion(accent);
  return buildLightTrooperMinion(accent);
}
