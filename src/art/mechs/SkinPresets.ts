/**
 * SkinPresets：4 座天枢机库主题 + 7 机商业涂装/武器拖尾预设与材质热应用器（S36）。
 */
import * as THREE from 'three';
import type { MechId } from '../../config';
import type { HangarThemeId } from '../../meta/ArmoryMeta';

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
  { id: 'skin_blade_obsidian', mech: 'blade', name: '赤刃·玄曜漆', primaryHex: 0x1a1524, accentHex: 0xff3b7d, trailHex: 0xff5a9d, metalness: 0.85, roughness: 0.25 },
  { id: 'skin_cannon_cobalt', mech: 'cannon', name: '雷炮·沧澜', primaryHex: 0x19344d, accentHex: 0x4de6ff, trailHex: 0x7df2ff, metalness: 0.8, roughness: 0.3 },
  { id: 'skin_tank_vermilion', mech: 'tank', name: '铁壁·朱雀', primaryHex: 0x4f1816, accentHex: 0xffb347, trailHex: 0xff922b, metalness: 0.78, roughness: 0.35 },
  { id: 'skin_dash_phantom', mech: 'dash', name: '疾影·幻紫', primaryHex: 0x211438, accentHex: 0xb975ff, trailHex: 0xd69eff, metalness: 0.88, roughness: 0.22 },
  { id: 'skin_falcon_arctic', mech: 'falcon', name: '猎隼·霜羽', primaryHex: 0xd6e2f0, accentHex: 0x4cb8ff, trailHex: 0x80d4ff, metalness: 0.72, roughness: 0.28 },
  { id: 'skin_anvil_magma', mech: 'anvil', name: '炽砧·熔核', primaryHex: 0x2b1d1b, accentHex: 0xff5226, trailHex: 0xff7742, metalness: 0.82, roughness: 0.38 },
  { id: 'skin_wolf_bloodmoon', mech: 'wolf', name: '荒狼·血月', primaryHex: 0x2a1016, accentHex: 0xff2e4c, trailHex: 0xff4d6d, metalness: 0.84, roughness: 0.28 },
  { id: 'skin_honor_primordial', mech: 'any', name: '原初玄铁·鎏金', primaryHex: 0x24202b, accentHex: 0xf6cf65, trailHex: 0xffe49e, metalness: 0.92, roughness: 0.2 },
];

export function applyMechSkinPreset(rigGroup: THREE.Object3D, skinId: string): MechSkinPreset | null {
  const preset = MECH_SKIN_PRESETS.find((s) => s.id === skinId);
  if (!preset) return null;
  rigGroup.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const std = mat as THREE.MeshStandardMaterial;
        std.color.setHex(preset.primaryHex);
        std.metalness = preset.metalness;
        std.roughness = preset.roughness;
        if (std.emissive) std.emissive.setHex(preset.accentHex);
      } else if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
        (mat as THREE.MeshBasicMaterial).color.setHex(preset.accentHex);
      }
    }
  });
  return preset;
}
