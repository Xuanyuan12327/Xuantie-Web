import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MECH_ORDER } from '../src/config';
import { HANGAR_THEMES } from '../src/meta/ArmoryMeta';
import { createBiomeSkyDome, type SkyDomeBiome } from '../src/art/env/SkyDome';
import { applyMechSkinPreset, HANGAR_THEME_DEFS, MECH_SKIN_PRESETS } from '../src/art/mechs/SkinPresets';
import { createMechMatSet } from '../src/art/mechs/MechMaterials';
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
    expect(applied!.accentHex).toBe(0xff4b8b);
  });

  it('preserves joint/weapon/edgeWear/outline slots when skinning a 10-slot MechMatSet rig', () => {
    const mats = createMechMatSet('blade', 0);
    const root = new THREE.Group();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const jointHexBefore = mats.joint.color.getHex();
    const weaponHexBefore = mats.weapon.color.getHex();
    const edgeHexBefore = mats.edgeWear.color.getHex();
    root.add(
      new THREE.Mesh(box, mats.armorPrimary),
      new THREE.Mesh(box, mats.armorSecondary),
      new THREE.Mesh(box, mats.joint),
      new THREE.Mesh(box, mats.weapon),
      new THREE.Mesh(box, mats.edgeWear),
      new THREE.Mesh(box, mats.energy),
    );
    const outlineMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, side: THREE.BackSide });
    root.add(new THREE.Mesh(box, outlineMat));

    applyMechSkinPreset(root, 'skin_blade_obsidian');
    expect(mats.armorPrimary.color.getHex()).toBe(0xffffff);
    expect(mats.armorPrimary.map?.name).toContain('skin:skin_blade_obsidian');
    expect(mats.energy.emissive.getHex()).toBe(0xff4b8b);
    expect(mats.joint.color.getHex()).toBe(jointHexBefore);
    expect(mats.weapon.color.getHex()).toBe(weaponHexBefore);
    expect(mats.edgeWear.color.getHex()).toBe(edgeHexBefore);
    expect(outlineMat.color.getHex()).toBe(0x00ffff);
  });
});
