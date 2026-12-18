import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MECH_ORDER } from '../src/config';
import { HANGAR_THEMES } from '../src/meta/ArmoryMeta';
import { createBiomeSkyDome, type SkyDomeBiome } from '../src/art/env/SkyDome';
import { applyMechSkinPreset, HANGAR_THEME_DEFS, MECH_SKIN_PRESETS } from '../src/art/mechs/SkinPresets';
import { buildMinionMesh } from '../src/art/mechs/builders/Minions';

describe('S36 Biome SkyDomes, Hangar Themes & 7-Mech Skin Presets', () => {
  it('builds and disposes SkyDomes for all 4 biomes + armillary finale within <= 4k tris', () => {
    const biomes: SkyDomeBiome[] = ['dojo', 'deepsea', 'cyber', 'lava', 'armillary_finale'];
    for (const b of biomes) {
      const dome = createBiomeSkyDome(b);
      expect(dome.tris).toBeGreaterThan(200);
      expect(dome.tris).toBeLessThanOrEqual(4000);
      dome.dispose();
      expect(dome.group.children).toHaveLength(0);
    }
  });

  it('provides all 4 hangar themes and skins for every mech frame', () => {
    for (const h of HANGAR_THEMES) {
      expect(HANGAR_THEME_DEFS[h]).toBeDefined();
    }
    for (const mech of MECH_ORDER) {
      expect(MECH_SKIN_PRESETS.some((s) => s.mech === mech)).toBe(true);
    }
    const sample = buildMinionMesh('trooper');
    const applied = applyMechSkinPreset(sample.group as unknown as THREE.Object3D, 'skin_blade_obsidian');
    expect(applied).not.toBeNull();
    expect(applied!.accentHex).toBe(0xff3b7d);
  });
});
