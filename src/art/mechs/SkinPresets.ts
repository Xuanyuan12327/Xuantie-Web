/**
 * SkinPresets：4 座天枢机库主题 + 7 机商业涂装/武器拖尾预设与材质热应用器（S36）。
 */
import * as THREE from 'three';
import type { MechId } from '../../config';
import type { HangarThemeId } from '../../meta/ArmoryMeta';
import { finishPlate, mountRegalia } from './FrameSkin';
import { armorMaps, mixHex } from './MechTextures';

export interface HangarThemeConfig {
  id: HangarThemeId;
  name: string;
  bgHex: number;
  floorHex: number;
  keyLightHex: number;
  rimLightHex: number;
}

export const HANGAR_THEME_DEFS: Record<HangarThemeId, HangarThemeConfig> = {
  dojo_forge: { id: 'dojo_forge', name: '山门锻造库', bgHex: 0x161922, floorHex: 0x20242f, keyLightHex: 0xffe4c4, rimLightHex: 0xf4a261 },
  deepsea_dock: { id: 'deepsea_dock', name: '深渊潜坞库', bgHex: 0x091626, floorHex: 0x102236, keyLightHex: 0xc2ecff, rimLightHex: 0x24d8ff },
  cyber_spire: { id: 'cyber_spire', name: '灵枢霓虹台', bgHex: 0x140c24, floorHex: 0x1d1333, keyLightHex: 0xe6d6ff, rimLightHex: 0xd64dff },
  armillary_citadel: { id: 'armillary_citadel', name: '天枢浑仪殿', bgHex: 0x161420, floorHex: 0x221f2e, keyLightHex: 0xfff0c2, rimLightHex: 0xf6cf65 },
};

export interface MechSkinPreset {
  id: string;
  mech: MechId | 'any';
  name: string;
  primaryHex: number;
  accentHex: number;
  trailHex: number;
  metalness: number;
  roughness: number;
}

export const MECH_SKIN_PRESETS: readonly MechSkinPreset[] = [
  { id: 'skin_blade_obsidian', mech: 'blade', name: '赤刃·玄曜漆', primaryHex: 0x382a4e, accentHex: 0xff4b8b, trailHex: 0xff5a9d, metalness: 0.72, roughness: 0.34 },
  { id: 'skin_cannon_cobalt', mech: 'cannon', name: '雷炮·沧澜', primaryHex: 0x264b6e, accentHex: 0x4de6ff, trailHex: 0x7df2ff, metalness: 0.72, roughness: 0.34 },
  { id: 'skin_tank_vermilion', mech: 'tank', name: '铁壁·朱雀', primaryHex: 0x742520, accentHex: 0xffb347, trailHex: 0xff922b, metalness: 0.7, roughness: 0.38 },
  { id: 'skin_dash_phantom', mech: 'dash', name: '疾影·幻紫', primaryHex: 0x3e2564, accentHex: 0xb975ff, trailHex: 0xd69eff, metalness: 0.76, roughness: 0.3 },
  { id: 'skin_falcon_arctic', mech: 'falcon', name: '猎隼·霜羽', primaryHex: 0xd6e2f0, accentHex: 0x4cb8ff, trailHex: 0x80d4ff, metalness: 0.68, roughness: 0.32 },
  { id: 'skin_anvil_magma', mech: 'anvil', name: '炽砧·熔核', primaryHex: 0x52312a, accentHex: 0xff5226, trailHex: 0xff7742, metalness: 0.74, roughness: 0.4 },
  { id: 'skin_wolf_bloodmoon', mech: 'wolf', name: '荒狼·血月', primaryHex: 0x541f2a, accentHex: 0xff2e4c, trailHex: 0xff4d6d, metalness: 0.75, roughness: 0.34 },
  { id: 'skin_honor_primordial', mech: 'any', name: '原初玄铁·鎏金', primaryHex: 0x423850, accentHex: 0xf6cf65, trailHex: 0xffe49e, metalness: 0.82, roughness: 0.28 },
];

export function applyMechSkinPreset(rigGroup: THREE.Object3D, skinId: string): MechSkinPreset | null {
  if (!skinId || skinId === 'default') return null;
  const preset = MECH_SKIN_PRESETS.find((s) => s.id === skinId);
  if (!preset) return null;
  const mech = rigGroup.userData.mech;
  if (mech && preset.mech !== 'any' && mech !== preset.mech) return null;
  if (rigGroup.userData.equippedSkin === preset.id) return preset;
  rigGroup.userData.equippedSkin = preset.id;
  const index = MECH_SKIN_PRESETS.indexOf(preset);
  const primary = () => armorMaps(
    `skin:${preset.id}:pri`,
    preset.primaryHex,
    mixHex(preset.primaryHex, 0xffffff, 0.3),
    41,
    'panel',
    { rMax: Math.min(0.75, preset.roughness + 0.16), rMin: Math.max(0.22, preset.roughness - 0.1), mMax: preset.metalness, mMin: Math.max(0.38, preset.metalness - 0.2) },
  );
  const secondaryHex = mixHex(preset.primaryHex, preset.accentHex, 0.55);
  const secondary = () => armorMaps(
    `skin:${preset.id}:sec`,
    secondaryHex,
    preset.accentHex,
    57,
    'plate',
    { rMax: Math.min(0.72, preset.roughness + 0.14), rMin: Math.max(0.22, preset.roughness - 0.1), mMax: preset.metalness, mMin: Math.max(0.38, preset.metalness - 0.2) },
  );

  const visited = new Set<THREE.Material>();
  rigGroup.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (visited.has(mat) || mat.side === THREE.BackSide) continue;
      visited.add(mat);

      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const std = mat as THREE.MeshStandardMaterial;
        const slot = std.name || '';
        if (std.userData.bakedFrame && /:(armor_primary|armor_secondary|horn_paint)$/.test(slot)) {
          finishPlate(std, preset, index);
        } else if (slot.endsWith(':armor_primary')) {
          const primaryMaps = primary();
          std.color.setHex(0xffffff);
          std.map = primaryMaps.map;
          std.normalMap = primaryMaps.normalMap;
          std.aoMap = primaryMaps.orm;
          std.roughnessMap = primaryMaps.orm;
          std.metalnessMap = primaryMaps.orm;
          std.metalness = preset.metalness;
          std.roughness = preset.roughness;
          std.needsUpdate = true;
        } else if (slot.endsWith(':armor_secondary') || slot.endsWith(':horn_paint')) {
          const secondaryMaps = secondary();
          std.color.setHex(0xffffff);
          std.map = secondaryMaps.map;
          std.normalMap = secondaryMaps.normalMap;
          std.aoMap = secondaryMaps.orm;
          std.roughnessMap = secondaryMaps.orm;
          std.metalnessMap = secondaryMaps.orm;
          std.metalness = preset.metalness;
          std.roughness = preset.roughness;
          std.needsUpdate = true;
        } else if (slot.endsWith(':energy_core') || slot.endsWith(':energy_core_hot')) {
          if (std.emissive) std.emissive.setHex(preset.accentHex);
          std.needsUpdate = true;
        } else if (!slot && !std.map) {
          // Minimal fallback for untextured simple geometry (e.g. unit-test minion meshes)
          std.color.setHex(preset.primaryHex);
          std.metalness = preset.metalness;
          std.roughness = preset.roughness;
        }
        // Preserve armor_dark, mechanical_joint, edge_wear, weapon_metal, rubber_hose, hazard_stripe!
      } else if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
        if (mat.name.endsWith(':energy_core')) {
          (mat as THREE.MeshBasicMaterial).color.setHex(preset.accentHex);
        }
      }
    }
  });
  mountRegalia(rigGroup, preset, index);
  return preset;
}
