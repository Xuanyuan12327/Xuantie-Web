import type { MapId } from '../../config';
import type { Quality } from '../../ui';
import type { BiomeArtConfig, BiomeBloomConfig, GradePreset } from '../types';
import { getLightingProfile, LIGHTING_PROFILES } from '../lighting/LightingProfile';

/**
 * Per-biome art direction: grade targets, bloom, wind, ambient particles and vegetation anchors.
 *
 * Battle post-safe presets (master plan §5.2):
 *  - scanline 0, chromatic aberration 0 at rest (pulse-only via main.ts aberrPulse),
 *    grain 0.008–0.011, vignette 0.14–0.20;
 *  - bloom tuned per map: dojo high threshold + low strength (bright wood must not glow),
 *    lava / cyber limited strength so warm / neon surfaces never wash the frame.
 *  - ambient particles thinned + pushed to the edges (centre combat lane stays readable).
 *
 * Grade is sourced from LightingProfile so lighting, bloom and grade never drift apart.
 * Grade targets: lava black-red/orange; deepsea blue-green/cyan; cyber purple-black/magenta/cyan;
 * dojo warm wood + shoji off-white + sakura pink, lower contrast so mech silhouettes pop.
 */
function bloomOf(id: MapId): BiomeBloomConfig {
  const b = LIGHTING_PROFILES[id].bloom;
  return { threshold: b.threshold, strength: b.strength, radius: b.radius };
}

export const BIOME_ART: Record<MapId, BiomeArtConfig> = {
  lava: {
    id: 'lava',
    grade: { ...LIGHTING_PROFILES.lava.grade },
    bloom: bloomOf('lava'),
    wind: { dirX: 0.86, dirZ: -0.5, baseSpeed: 0.9, gustAmp: 0.9, gustFreq: 0.9, turbulence: 0.42 },
    ambientParticles: {
      type: 'ember', count: 96, size: 0.17,
      area: { hw: 24, hd: 24, height: 11 }, opacity: 0.78, centerClear: 12,
    },
    vegetation: [],
    rimColor: LIGHTING_PROFILES.lava.rimColor, fillBoost: 0.68,
    groundFog: { color: 0xff4a18, opacity: 0.14 },
  },
  deepsea: {
    id: 'deepsea',
    grade: { ...LIGHTING_PROFILES.deepsea.grade },
    bloom: bloomOf('deepsea'),
    wind: { dirX: 0.8, dirZ: 0.6, baseSpeed: 0.32, gustAmp: 0.4, gustFreq: 0.45, turbulence: 0.34 },
    ambientParticles: {
      type: 'bubble', count: 84, size: 0.15,
      area: { hw: 24, hd: 21, height: 9.5 }, opacity: 0.72, centerClear: 11,
    },
    vegetation: [
      { type: 'coral', x: -13.2, z: -5.4, scale: 1.0, phase: 0.4 },
      { type: 'seaweed', x: -13.4, z: 4.8, scale: 1.05, phase: 1.3 },
      { type: 'coral', x: 13.4, z: 5.2, scale: 0.95, phase: 2.1 },
      { type: 'seaweed', x: 13.1, z: -5.6, scale: 1.0, phase: 3.0 },
    ],
    rimColor: LIGHTING_PROFILES.deepsea.rimColor, fillBoost: 0.7,
    groundFog: { color: 0x35b8d8, opacity: 0.11 },
  },
  cyber: {
    id: 'cyber',
    grade: { ...LIGHTING_PROFILES.cyber.grade },
    bloom: bloomOf('cyber'),
    wind: { dirX: 0.76, dirZ: -0.65, baseSpeed: 1.35, gustAmp: 0.85, gustFreq: 1.15, turbulence: 0.55 },
    ambientParticles: {
      type: 'data', count: 80, size: 0.14,
      area: { hw: 24, hd: 21, height: 10 }, opacity: 0.75, centerClear: 12,
    },
    vegetation: [],
    rimColor: LIGHTING_PROFILES.cyber.rimColor, fillBoost: 0.66,
    groundFog: { color: 0xb646ff, opacity: 0.09 },
  },
  dojo: {
    id: 'dojo',
    grade: { ...LIGHTING_PROFILES.dojo.grade },
    bloom: bloomOf('dojo'),
    wind: { dirX: 1, dirZ: 0.18, baseSpeed: 0.72, gustAmp: 0.62, gustFreq: 0.55, turbulence: 0.4 },
    ambientParticles: {
      type: 'petal', count: 110, size: 0.21,
      area: { hw: 26, hd: 19, height: 8.5 }, opacity: 0.86, centerClear: 10.5,
    },
    // Anchors synced to the dojo map layout after the scale pass (see DojoArena / VegetationRegistry).
    vegetation: [
      { type: 'sakura', x: -10.2, z: -11.2, scale: 1.3, phase: 0.08 },
      { type: 'sakura', x: 10.2, z: -11.2, scale: 1.3, phase: 0.9 },
      { type: 'sakura', x: -16.2, z: -6.6, scale: 1.15, phase: 1.7 },
      { type: 'sakura', x: 16.2, z: -6.6, scale: 1.18, phase: 2.5 },
      { type: 'sakura', x: -16.2, z: 8.8, scale: 1.05, phase: 3.2 },
      { type: 'sakura', x: 16.2, z: 8.8, scale: 1.1, phase: 4.0 },
      { type: 'sakura', x: -19.8, z: 0.6, scale: 0.95, phase: 4.8 },
      { type: 'sakura', x: 19.8, z: -0.6, scale: 0.95, phase: 5.5 },
    ],
    rimColor: LIGHTING_PROFILES.dojo.rimColor, fillBoost: 0.74,
  },
};

export function getBiomeArt(mapId: MapId): BiomeArtConfig {
  return BIOME_ART[mapId] ?? BIOME_ART.lava;
}

export interface BiomePostConfig {
  exposure: number;
  bloom: BiomeBloomConfig;
  grade: GradePreset;
}

/**
 * Convenience reader for main.ts post setup: exposure, bloom and grade for a map/quality.
 * Grade/exposure are quality-invariant; only bloom strength scales down for mid (0 on low).
 */
export function getBiomePost(mapId: MapId, quality: Quality = 'high'): BiomePostConfig {
  const p = getLightingProfile(mapId, quality);
  return { exposure: p.exposure, bloom: p.bloom, grade: p.grade };
}

export function getBiomeBloom(mapId: MapId, quality: Quality = 'high'): BiomeBloomConfig {
  return getLightingProfile(mapId, quality).bloom;
}

/** S16 战斗高可读性 Bloom：强制阈值 >= 0.94 并限制强度，防止白金/红危读招光晕糊住视线 */
export function getCombatReadableBloom(mapId: MapId, quality: Quality = 'high'): BiomeBloomConfig {
  const b = getBiomeBloom(mapId, quality);
  return {
    threshold: Math.max(0.94, b.threshold),
    strength: Math.min(0.22, b.strength),
    radius: Math.min(0.38, b.radius),
  };
}
