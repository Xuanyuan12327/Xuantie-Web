import * as THREE from 'three';
import { armorMaps, getSharedTrimMaps, metalMaps, energyMaps, stripeTex, mixHex } from './MechTextures';
import { applyFresnel, createRimUniforms, type RimUniforms, type TeamId } from './CharacterRim';

/**
 * MechMaterials — the eight material slots from the concept spec, per mech:
 *   armor_primary / armor_secondary / armor_dark / mechanical_joint /
 *   edge_wear / energy_core (+ energy_core hot) / weapon_metal / thruster_core
 * plus internal helpers (horn paint, hazard stripes, rubber hoses).
 *
 * Textures and geometry are shared globally; material instances are created per rig
 * so hit-flash, energy boost and team rim colours never leak between two rigs of the
 * same mech (three still shares the compiled WebGL program between them).
 *
 * Parameter bands (effective value = material.roughness * ORM.g):
 *   armor primary   metalness 0.45–0.62, roughness 0.34–0.58
 *   armor dark      metalness 0.62–0.82, roughness 0.42–0.68
 *   edge wear       metalness 0.82–0.92, roughness 0.18–0.32
 *   weapon metal    metalness 0.78–0.90, roughness 0.18–0.38
 *   rubber / hoses  roughness 0.72–0.90
 *   energy core     emissiveIntensity idle 1.05 / 1.22, hot 3.10 / 3.55
 */

export type MechKey = 'blade' | 'cannon' | 'tank' | 'dash' | 'falcon' | 'anvil' | 'wolf';

export interface MechPalette {
  primary: number;
  secondary: number;
  dark: number;
  trim: number;
  glow: number;
  glowHot: number;
  horn: number;
  chipPrimary: number;
  chipSecondary: number;
  chipDark: number;
  hazard: [number, number];
  stencil: string;
  seed: number;
}

export const PALETTES: Record<MechKey, MechPalette> = {
  blade: {
    primary: 0xa12229, secondary: 0x59181f, dark: 0x1b2026, trim: 0xb39768,
    glow: 0x4af1fc, glowHot: 0xe1fcff, horn: 0xbe2930,
    chipPrimary: 0xaab1c7, chipSecondary: 0xc4cade, chipDark: 0x6c6f86,
    hazard: [0xbd332e, 0x202227], stencil: 'B-01', seed: 11,
  },
  cannon: {
    primary: 0xdcccc0, secondary: 0xe26319, dark: 0x272b2f, trim: 0x989d9e,
    glow: 0xff951d, glowHot: 0xffe991, horn: 0xe96c1f,
    chipPrimary: 0x7c848e, chipSecondary: 0x8b8f96, chipDark: 0x777d86,
    hazard: [0xffc81e, 0x1c1c20], stencil: 'C-07', seed: 23,
  },
  tank: {
    primary: 0x21416c, secondary: 0x16283f, dark: 0x172233, trim: 0xc59a5c,
    glow: 0x57d7ff, glowHot: 0xdbf6ff, horn: 0xc08b44,
    chipPrimary: 0xc7d2de, chipSecondary: 0x8591a2, chipDark: 0x7f8fa5,
    hazard: [0x2f76c9, 0xe8b83c], stencil: 'T-03', seed: 37,
  },
  dash: {
    primary: 0x99284e, secondary: 0x4b2043, dark: 0x1e1828, trim: 0x91989f,
    glow: 0x2de5df, glowHot: 0xdefff7, horn: 0x80325b,
    chipPrimary: 0xb9c3da, chipSecondary: 0x98a3bd, chipDark: 0x68789a,
    hazard: [0x32145f, 0x7e8aa8], stencil: 'D-09', seed: 53,
  },
  falcon: {
    primary: 0x205958, secondary: 0xc4c8b9, dark: 0x192728, trim: 0xa9b3ad,
    glow: 0xff9a26, glowHot: 0xffe5a8, horn: 0xd0682a,
    chipPrimary: 0x93a29b, chipSecondary: 0xb9c2bb, chipDark: 0x6f7d79,
    hazard: [0xffa630, 0x131e1e], stencil: 'F-05', seed: 71,
  },
  anvil: {
    primary: 0x9e3d1e, secondary: 0x3b3634, dark: 0x231f1c, trim: 0xc0834b,
    glow: 0xff740d, glowHot: 0xffdda3, horn: 0xb88b59,
    chipPrimary: 0xa8a29a, chipSecondary: 0x8e8c90, chipDark: 0x6c6660,
    hazard: [0xffdd3c, 0x131115], stencil: 'A-06', seed: 83,
  },
  wolf: {
    primary: 0x5f6747, secondary: 0x343929, dark: 0x1b201d, trim: 0xb89568,
    glow: 0xff7d0f, glowHot: 0xffe2a3, horn: 0xa9946a,
    chipPrimary: 0xb9a58c, chipSecondary: 0xcbc2ad, chipDark: 0x877a68,
    hazard: [0xef9532, 0x20221d], stencil: 'W-07', seed: 97,
  },
};

export interface EnergySlot {
  mat: THREE.MeshStandardMaterial;
  idle: number;
  hot: number;
}

export interface MechMatSet {
  armorPrimary: THREE.MeshStandardMaterial;
  armorSecondary: THREE.MeshStandardMaterial;
  armorDark: THREE.MeshStandardMaterial;
  horn: THREE.MeshStandardMaterial;
  joint: THREE.MeshStandardMaterial;
  edgeWear: THREE.MeshStandardMaterial;
  weapon: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  energy: THREE.MeshStandardMaterial;
  energyCore: THREE.MeshStandardMaterial;
  rim: RimUniforms;
  /** painted armor slots that receive the white-hot hit flash */
  flash: THREE.MeshStandardMaterial[];
  /** emissive slots driven by idle / attack / overdrive energy boost */
  energies: EnergySlot[];
  all: THREE.Material[];
}

/**
 * Mesh and texture storage is shared, shader uniforms and hit flashes belong to
 * one fighter. Keep the loader's UV orientation, ORM channels and tangent sign.
 */
export function frameMaterials(id: MechKey, team: TeamId, samples: Map<string, THREE.MeshStandardMaterial>): MechMatSet {
  const rim = createRimUniforms(team, 0.19);
  const P = PALETTES[id];
  const all: THREE.Material[] = [];
  function take(key: string, fallback: string, reflection: number, fresnel = false) {
    const source = samples.get(key) ?? samples.get(fallback);
    const mat = source?.clone() ?? new THREE.MeshStandardMaterial();
    mat.name = id + ':' + key;
    mat.userData.bakedFrame = true;
    mat.envMapIntensity = reflection;
    mat.vertexColors = true;
    if (fresnel) applyFresnel(mat, rim);
    all.push(mat);
    return mat;
  }
  const armorPrimary = take('armor_primary', 'armor_primary', 1.08, true);
  const armorSecondary = take('armor_secondary', 'armor_primary', 1.1, true);
  const armorDark = take('armor_dark', 'armor_primary', 1.2, true);
  const horn = take('horn_paint', 'armor_secondary', 1.08, true);
  const joint = take('mechanical_joint', 'armor_dark', 1.14);
  const weapon = take('weapon_metal', 'armor_dark', 1.32, true);
  const edgeWear = take('edge_wear', 'weapon_metal', 1.24);
  const hazard = take('hazard_stripe', 'edge_wear', 1);
  const rubber = take('rubber_hose', 'armor_dark', 0.62);
  const energy = take('energy_core', 'energy_core_hot', 0.57);
  const energyCore = take('energy_core_hot', 'energy_core', 0.58);
  if (!samples.has('energy_core')) energy.emissive.setHex(P.glow);
  if (!samples.has('energy_core_hot')) energyCore.emissive.setHex(P.glowHot);
  return {
    armorPrimary, armorSecondary, armorDark, horn, joint, weapon, edgeWear, hazard, rubber, energy, energyCore,
    all, rim, flash: [armorPrimary, armorSecondary, armorDark, horn],
    energies: [{ mat: energy, idle: 1.48, hot: 3.85 }, { mat: energyCore, idle: 1.92, hot: 4.5 }],
  };
}

/** Lightweight procedural fallback for missing or rejected frame assets. */
export function createMechMatSet(id: MechKey, team: TeamId): MechMatSet {
  const P = PALETTES[id];
  const rim = createRimUniforms(team);
  const jointColor = mixHex(P.dark, P.trim, 0.3);
  const weaponColor = mixHex(P.dark, P.trim, 0.52);

  const am1 = armorMaps(`${id}:primary`, P.primary, P.chipPrimary, P.seed, 'panel', {
    rMax: 0.58, rMin: 0.34, mMax: 0.62, mMin: 0.45, stencil: P.stencil,
  });
  const am2 = armorMaps(`${id}:secondary`, P.secondary, P.chipSecondary, P.seed + 1, 'panel', {
    rMax: 0.56, rMin: 0.35, mMax: 0.6, mMin: 0.46,
  });
  const am3 = armorMaps(`${id}:dark`, P.dark, P.chipDark, P.seed + 2, 'plate', {
    rMax: 0.68, rMin: 0.42, mMax: 0.82, mMin: 0.62, edgeWear: 0.4, scratches: 10,
  });
  const amH = armorMaps(`${id}:horn`, P.horn, P.trim, P.seed + 3, 'plate', {
    rMax: 0.52, rMin: 0.32, mMax: 0.6, mMin: 0.42, edgeWear: 0.62, scratches: 9,
  });
  const jointM = metalMaps(`joint:${id}`, jointColor, P.seed + 4, {
    rMax: 0.66, rMin: 0.42, mMax: 0.8, mMin: 0.62, brush: 'v', scratches: 15, chip: P.trim,
  });
  const edgeM = metalMaps(`edge:${id}`, mixHex(P.trim, 0xffffff, 0.14), P.seed + 5, {
    rMax: 0.32, rMin: 0.18, mMax: 0.92, mMin: 0.82, brush: 'none', scratches: 28, chip: 0xffffff,
  });
  const weaponM = metalMaps(`weapon:${id}`, weaponColor, P.seed + 6, {
    rMax: 0.38, rMin: 0.18, mMax: 0.9, mMin: 0.78, brush: 'v', scratches: 26, chip: P.trim,
  });
  const en = energyMaps(id, P.glow, P.glowHot);
  const nrm = new THREE.Vector2(0.62, 0.62);

  const armorPrimary = new THREE.MeshStandardMaterial({
    name: `${id}:armor_primary`, map: am1.map, normalMap: am1.normalMap, normalScale: nrm,
    aoMap: am1.orm, aoMapIntensity: 0.9, roughnessMap: am1.orm, metalnessMap: am1.orm,
    roughness: 1, metalness: 0.78, envMapIntensity: 0.88,
  });
  const armorSecondary = new THREE.MeshStandardMaterial({
    name: `${id}:armor_secondary`, map: am2.map, normalMap: am2.normalMap, normalScale: nrm,
    aoMap: am2.orm, aoMapIntensity: 0.9, roughnessMap: am2.orm, metalnessMap: am2.orm,
    roughness: 1, metalness: 0.83, envMapIntensity: 0.89,
  });
  const armorDark = new THREE.MeshStandardMaterial({
    name: `${id}:armor_dark`, map: am3.map, normalMap: am3.normalMap, normalScale: nrm,
    aoMap: am3.orm, aoMapIntensity: 0.9, roughnessMap: am3.orm, metalnessMap: am3.orm,
    roughness: 0.94, metalness: 0.9, envMapIntensity: 0.87,
  });
  const horn = new THREE.MeshStandardMaterial({
    name: `${id}:horn_paint`, map: amH.map, normalMap: amH.normalMap, normalScale: nrm,
    aoMap: amH.orm, aoMapIntensity: 0.85, roughnessMap: amH.orm, metalnessMap: amH.orm,
    roughness: 1, metalness: 0.92, envMapIntensity: 0.91,
  });
  const joint = new THREE.MeshStandardMaterial({
    name: `${id}:mechanical_joint`, map: jointM.map, aoMap: jointM.orm, aoMapIntensity: 0.85,
    roughnessMap: jointM.orm, metalnessMap: jointM.orm, roughness: 0.95, metalness: 0.9, envMapIntensity: 0.96,
  });
  const edgeWear = new THREE.MeshStandardMaterial({
    name: `${id}:edge_wear`, map: edgeM.map, aoMap: edgeM.orm, aoMapIntensity: 0.85,
    roughnessMap: edgeM.orm, metalnessMap: edgeM.orm, roughness: 1, metalness: 1, envMapIntensity: 1.1,
  });
  const weapon = new THREE.MeshStandardMaterial({
    name: `${id}:weapon_metal`, map: weaponM.map, aoMap: weaponM.orm, aoMapIntensity: 0.9,
    roughnessMap: weaponM.orm, metalnessMap: weaponM.orm, roughness: 0.84, metalness: 0.98, envMapIntensity: 1.08,
  });
  const rubber = new THREE.MeshStandardMaterial({
    name: `${id}:rubber_hose`, color: 0x17171c, roughness: 0.86, metalness: 0.08, envMapIntensity: 0.6,
  });
  const hazard = new THREE.MeshStandardMaterial({
    name: `${id}:hazard_stripe`, map: stripeTex(P.hazard[0], P.hazard[1]), roughness: 0.5, metalness: 0.46, envMapIntensity: 1.0,
  });
  const energy = new THREE.MeshStandardMaterial({
    name: `${id}:energy_core`, map: en.map, emissiveMap: en.emissiveMap, emissive: new THREE.Color(P.glow),
    emissiveIntensity: 1.05, roughness: 0.28, metalness: 0.15, envMapIntensity: 0.7,
  });
  const energyCore = new THREE.MeshStandardMaterial({
    name: `${id}:energy_core_hot`, map: en.map, emissiveMap: en.emissiveMap, emissive: new THREE.Color(P.glowHot),
    emissiveIntensity: 1.22, roughness: 0.22, metalness: 0.12, envMapIntensity: 0.7,
  });

  const trim = getSharedTrimMaps();
  if (trim) {
    // Keep paint's baked seams aligned with its colour map. The shared machined
    // metal trim belongs on the unpainted mechanisms only.
    const trimScale = new THREE.Vector2(0.48, 0.48);
    for (const m of [joint, weapon]) {
      m.normalMap = trim.normalMap;
      m.normalScale = trimScale;
      m.aoMap = trim.ormMap;
      m.aoMapIntensity = 0.95;
      m.roughnessMap = trim.ormMap;
      m.metalnessMap = trim.ormMap;
      m.needsUpdate = true;
    }
  }

  for (const m of [armorPrimary, armorSecondary, armorDark, horn, joint, weapon]) applyFresnel(m, rim);

  const all: THREE.Material[] = [
    armorPrimary, armorSecondary, armorDark, horn, joint, edgeWear, weapon, rubber, hazard, energy, energyCore,
  ];
  return {
    armorPrimary, armorSecondary, armorDark, horn, joint, edgeWear, weapon, rubber, hazard, energy, energyCore,
    rim,
    flash: [armorPrimary, armorSecondary, armorDark, horn],
    energies: [
      { mat: energy, idle: 1.05, hot: 3.1 },
      { mat: energyCore, idle: 1.22, hot: 3.55 },
    ],
    all,
  };
}
