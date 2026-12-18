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
    primary: 0x4b1f78, secondary: 0xb52b78, dark: 0x1b1028, trim: 0x9aa2bd,
    glow: 0xff9ade, glowHot: 0xffe6f8, horn: 0xff3d4d,
    chipPrimary: 0xaab1c7, chipSecondary: 0xc4cade, chipDark: 0x6c6f86,
    hazard: [0xff3d4d, 0x1b1028], stencil: 'B-01', seed: 11,
  },
  cannon: {
    primary: 0xd8dde4, secondary: 0xf27622, dark: 0x30343b, trim: 0xb9c2cc,
    glow: 0xff9a22, glowHot: 0xffc81e, horn: 0xf27622,
    chipPrimary: 0x7c848e, chipSecondary: 0x8b8f96, chipDark: 0x777d86,
    hazard: [0xffc81e, 0x1c1c20], stencil: 'C-07', seed: 23,
  },
  tank: {
    primary: 0x2f76c9, secondary: 0xdce8f2, dark: 0x172a44, trim: 0xb9c8d8,
    glow: 0x55e6ff, glowHot: 0xd8fbff, horn: 0xe8b83c,
    chipPrimary: 0xc7d2de, chipSecondary: 0x8591a2, chipDark: 0x7f8fa5,
    hazard: [0x2f76c9, 0xe8b83c], stencil: 'T-03', seed: 37,
  },
  dash: {
    primary: 0xd72b9b, secondary: 0x32145f, dark: 0x180d2b, trim: 0x7e8aa8,
    glow: 0x55f0ff, glowHot: 0xdfffff, horn: 0x4fd8ee,
    chipPrimary: 0xb9c3da, chipSecondary: 0x98a3bd, chipDark: 0x68789a,
    hazard: [0x32145f, 0x7e8aa8], stencil: 'D-09', seed: 53,
  },
  falcon: {
    primary: 0x355e57, secondary: 0xd7ded2, dark: 0x131e1e, trim: 0x9daea6,
    glow: 0xffa630, glowHot: 0xffe3a8, horn: 0xc8402f,
    chipPrimary: 0x93a29b, chipSecondary: 0xb9c2bb, chipDark: 0x6f7d79,
    hazard: [0xffa630, 0x131e1e], stencil: 'F-05', seed: 71,
  },
  anvil: {
    primary: 0xd9451f, secondary: 0x232026, dark: 0x131115, trim: 0xb8a88e,
    glow: 0xffdd3c, glowHot: 0xfff7c4, horn: 0xf4ead2,
    chipPrimary: 0xa8a29a, chipSecondary: 0x8e8c90, chipDark: 0x6c6660,
    hazard: [0xffdd3c, 0x131115], stencil: 'A-06', seed: 83,
  },
  wolf: {
    primary: 0x8c3f24, secondary: 0xddd3bf, dark: 0x191310, trim: 0xa89a82,
    glow: 0xb8ff3a, glowHot: 0xf0ffc2, horn: 0xf0c24b,
    chipPrimary: 0xb9a58c, chipSecondary: 0xcbc2ad, chipDark: 0x877a68,
    hazard: [0xb8ff3a, 0x191310], stencil: 'W-07', seed: 97,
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
  const nrm = new THREE.Vector2(0.55, 0.55);

  const armorPrimary = new THREE.MeshStandardMaterial({
    name: `${id}:armor_primary`, map: am1.map, normalMap: am1.normalMap, normalScale: nrm,
    aoMap: am1.orm, aoMapIntensity: 0.9, roughnessMap: am1.orm, metalnessMap: am1.orm,
    roughness: 0.58, metalness: 0.62, envMapIntensity: 1.0,
  });
  const armorSecondary = new THREE.MeshStandardMaterial({
    name: `${id}:armor_secondary`, map: am2.map, normalMap: am2.normalMap, normalScale: nrm,
    aoMap: am2.orm, aoMapIntensity: 0.9, roughnessMap: am2.orm, metalnessMap: am2.orm,
    roughness: 0.56, metalness: 0.6, envMapIntensity: 1.0,
  });
  const armorDark = new THREE.MeshStandardMaterial({
    name: `${id}:armor_dark`, map: am3.map, normalMap: am3.normalMap, normalScale: nrm,
    aoMap: am3.orm, aoMapIntensity: 0.9, roughnessMap: am3.orm, metalnessMap: am3.orm,
    roughness: 0.68, metalness: 0.82, envMapIntensity: 1.05,
  });
  const horn = new THREE.MeshStandardMaterial({
    name: `${id}:horn_paint`, map: amH.map, normalMap: amH.normalMap, normalScale: nrm,
    aoMap: amH.orm, aoMapIntensity: 0.85, roughnessMap: amH.orm, metalnessMap: amH.orm,
    roughness: 0.52, metalness: 0.6, envMapIntensity: 1.0,
  });
  const joint = new THREE.MeshStandardMaterial({
    name: `${id}:mechanical_joint`, map: jointM.map, aoMap: jointM.orm, aoMapIntensity: 0.85,
    roughnessMap: jointM.orm, metalnessMap: jointM.orm, roughness: 0.66, metalness: 0.8, envMapIntensity: 1.15,
  });
  const edgeWear = new THREE.MeshStandardMaterial({
    name: `${id}:edge_wear`, map: edgeM.map, aoMap: edgeM.orm, aoMapIntensity: 0.85,
    roughnessMap: edgeM.orm, metalnessMap: edgeM.orm, roughness: 0.32, metalness: 0.92, envMapIntensity: 1.35,
  });
  const weapon = new THREE.MeshStandardMaterial({
    name: `${id}:weapon_metal`, map: weaponM.map, aoMap: weaponM.orm, aoMapIntensity: 0.9,
    roughnessMap: weaponM.orm, metalnessMap: weaponM.orm, roughness: 0.38, metalness: 0.9, envMapIntensity: 1.3,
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
    const trimScale = new THREE.Vector2(0.72, 0.72);
    for (const m of [armorPrimary, armorSecondary, armorDark, horn, joint, weapon]) {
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
