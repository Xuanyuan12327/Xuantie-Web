import type { MapId } from '../../config';
import type { Quality } from '../../ui';
import type { GradePreset } from '../types';

/**
 * Global lighting / post budget spec (master plan §5.1 + §3.1 brightness budget).
 *
 * Intensities are calibrated for three.js physically-correct lighting (r155+): the
 * diffuse contribution of a directional light is intensity / π, so the plan's
 * "key 1.7–2.2 / hemi 0.34–0.52" targets (authored against the legacy π-multiplied
 * pipeline) map to key 5–7 / hemi 1.1–1.5 here. Dark-albedo arenas (lava basalt,
 * cyber metal) need the upper end to hit the groundValueRange targets; bright maps
 * (dojo wood / deepsea caustics) stay near 2 / 0.55 and never over-expose.
 *   exposure 1.00–1.05 · bloom threshold 0.78–0.92 · strength 0.30–0.60 · radius 0.40–0.75
 *   grade: uScan ≤ 0.015 (here 0) · uGrain ≤ 0.02 · uVig 0.10–0.22 · uAberr 0 (pulse-only)
 */
export interface BloomConfig {
  threshold: number;
  strength: number;
  radius: number;
}

/** A static accent point light anchored to a real emissive fixture (magma rim, neon strip, lantern, tower). */
export interface AmbientPointSpec {
  /** normalised X offset (-1..1) relative to arena half width (re-fitted by fitShadowToBounds) */
  nx: number;
  /** normalised Z offset (-1..1) relative to arena half depth */
  nz: number;
  y: number;
  color: number;
  intensity: number;
  range: number;
  decay?: number;
}

export interface ShadowProfile {
  bias: number;
  normalBias: number;
  /** default top height of the shadow frustum (m) */
  topY: number;
  /** default pad around the bounds (m) */
  pad: number;
}

export interface LightingProfile {
  id: MapId;
  exposure: number;
  hemiIntensity: number;
  keyIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  /** high-tier cap for static fixture point lights (plan: high ≤ 6 / mid ≤ 3 / low ≤ 1) */
  ambientPointBudget: number;
  /** high-tier cap for hazard point lights owned by the maps (plan: high ≤ 4 / mid ≤ 2 / low ≤ 1) */
  hazardPointBudget: number;
  /** high-tier cap for the dynamic flash pool (high 6 / mid 4 / low 2) */
  pooledLightBudget: number;
  fogDensity: number;
  /** target base-shading value of the fight floor (0.12–0.24) */
  groundValueRange: [number, number];
  /** target value of distant backdrop / skyline (kept dark so HUD + VFX pop) */
  backgroundValueRange: [number, number];
  hemiSky: number;
  hemiGround: number;
  keyColor: number;
  fillColor: number;
  rimColor: number;
  /** direction vectors (light position relative to arena centre) */
  keyDir: [number, number, number];
  fillDir: [number, number, number];
  rimDir: [number, number, number];
  envIntensity: number;
  shadow: ShadowProfile;
  bloom: BloomConfig;
  grade: GradePreset;
  /** fixture-backed point lights; active count is capped by getPointBudget(profile, quality) */
  ambientPoints: AmbientPointSpec[];
  /** default half extents used before fitShadowToBounds knows the real arena bounds */
  defaultExtent: [number, number];
  /** team rim/outline colours: P1 cool white-cyan, P2 red/magenta */
  teamRim: { p1: number; p2: number };
}

/** Hard ceilings from the plan, indexed by render quality. */
export const LIGHTING_QUALITY_CAPS: Record<Quality, { ambient: number; hazard: number; pooled: number }> = {
  high: { ambient: 6, hazard: 4, pooled: 6 },
  mid: { ambient: 3, hazard: 2, pooled: 4 },
  low: { ambient: 1, hazard: 1, pooled: 2 },
};

/** Team silhouette / Fresnel rim palette (P1 cool white-cyan, enemy red/magenta). */
export const TEAM_RIM = { p1: 0xa8ecff, p2: 0xff466e } as const;

export interface ResolvedPointBudget {
  ambient: number;
  hazard: number;
  pooled: number;
}

/** Resolve the active point-light counts for a profile + quality tier (never exceeds plan caps). */
export function getPointBudget(profile: LightingProfile, quality: Quality = 'high'): ResolvedPointBudget {
  const cap = LIGHTING_QUALITY_CAPS[quality] ?? LIGHTING_QUALITY_CAPS.high;
  return {
    ambient: Math.max(0, Math.min(profile.ambientPointBudget, cap.ambient)),
    hazard: Math.max(0, Math.min(profile.hazardPointBudget, cap.hazard)),
    pooled: Math.max(0, Math.min(profile.pooledLightBudget, cap.pooled)),
  };
}

export const LIGHTING_PROFILES: Record<MapId, LightingProfile> = {
  // ---------------------------------------------------------------- lava: black-red / orange, cool fill, cyan-white rim
  lava: {
    id: 'lava',
    exposure: 1.05,
    hemiIntensity: 1.85,
    keyIntensity: 7.4,
    fillIntensity: 1.65,
    rimIntensity: 2.8,
    ambientPointBudget: 3,
    hazardPointBudget: 4,
    pooledLightBudget: 6,
    fogDensity: 0.0115,
    groundValueRange: [0.12, 0.20],
    backgroundValueRange: [0.035, 0.07],
    hemiSky: 0x724234,
    hemiGround: 0x361c18,
    keyColor: 0xffb884,
    fillColor: 0x6b84b8,
    rimColor: 0xd8eeff,
    keyDir: [10, 21, 12],
    fillDir: [-11, 9, -9],
    rimDir: [-7, 9, -16],
    envIntensity: 0.85,
    shadow: { bias: -0.00035, normalBias: 0.035, topY: 10.5, pad: 3.0 },
    bloom: { threshold: 0.84, strength: 0.40, radius: 0.55 },
    grade: {
      saturation: 1.08, contrast: 1.06,
      shadowTint: [0.66, 0.36, 0.36], highlightTint: [1.06, 0.96, 0.84],
      vignette: 0.16, grain: 0.010, scanline: 0, aberration: 0,
      bloomStrength: 0.40, bloomRadius: 0.55, bloomThreshold: 0.84, exposure: 1.03,
    },
    ambientPoints: [
      { nx: -0.86, nz: -0.42, y: 2.6, color: 0xff6a26, intensity: 40, range: 30, decay: 2 },
      { nx: 0.84, nz: 0.46, y: 2.8, color: 0xff8a3a, intensity: 34, range: 28, decay: 2 },
      { nx: -0.2, nz: 0.9, y: 3.2, color: 0xffb050, intensity: 28, range: 26, decay: 2 },
    ],
    defaultExtent: [19.5, 19.5],
    teamRim: { ...TEAM_RIM },
  },

  // ---------------------------------------------------------------- deepsea: blue-green / cyan caustics, crisp cool key
  deepsea: {
    id: 'deepsea',
    exposure: 1.05,
    hemiIntensity: 0.86,
    keyIntensity: 3.2,
    fillIntensity: 0.85,
    rimIntensity: 1.55,
    ambientPointBudget: 4,
    hazardPointBudget: 4,
    pooledLightBudget: 6,
    fogDensity: 0.0125,
    groundValueRange: [0.13, 0.21],
    backgroundValueRange: [0.03, 0.06],
    hemiSky: 0x4aa0b8,
    hemiGround: 0x102838,
    keyColor: 0xc4ecff,
    fillColor: 0x4c88bc,
    rimColor: 0xc4f4ff,
    keyDir: [9, 20, 10],
    fillDir: [-11, 10, -9],
    rimDir: [-6, 9, -16],
    envIntensity: 0.82,
    shadow: { bias: -0.00035, normalBias: 0.035, topY: 10.5, pad: 3.0 },
    bloom: { threshold: 0.86, strength: 0.36, radius: 0.52 },
    grade: {
      saturation: 1.05, contrast: 1.04,
      shadowTint: [0.52, 0.70, 0.82], highlightTint: [0.90, 1.03, 1.05],
      vignette: 0.17, grain: 0.009, scanline: 0, aberration: 0,
      bloomStrength: 0.36, bloomRadius: 0.52, bloomThreshold: 0.86, exposure: 1.04,
    },
    ambientPoints: [
      { nx: -0.82, nz: -0.84, y: 4.8, color: 0x58d0ff, intensity: 26, range: 28, decay: 2 },
      { nx: 0.82, nz: 0.84, y: 4.8, color: 0x58d0ff, intensity: 26, range: 28, decay: 2 },
      { nx: 0.0, nz: -0.92, y: 3.4, color: 0x35b8d8, intensity: 20, range: 24, decay: 2 },
      { nx: 0.0, nz: 0.92, y: 3.4, color: 0x35b8d8, intensity: 20, range: 24, decay: 2 },
    ],
    defaultExtent: [20, 13],
    teamRim: { ...TEAM_RIM },
  },

  // ---------------------------------------------------------------- cyber: purple-black / magenta + cyan neon (controlled bloom)
  cyber: {
    id: 'cyber',
    exposure: 1.04,
    hemiIntensity: 1.55,
    keyIntensity: 5.8,
    fillIntensity: 1.35,
    rimIntensity: 2.3,
    ambientPointBudget: 3,
    hazardPointBudget: 4,
    pooledLightBudget: 6,
    fogDensity: 0.0115,
    groundValueRange: [0.12, 0.22],
    backgroundValueRange: [0.025, 0.055],
    hemiSky: 0x5c4eb0,
    hemiGround: 0x1a1230,
    keyColor: 0xe0d4ff,
    fillColor: 0x4a82b8,
    rimColor: 0xd4ecff,
    keyDir: [7, 21, 11],
    fillDir: [-11, 9, -8],
    rimDir: [-6, 9, -16],
    envIntensity: 0.85,
    shadow: { bias: -0.00035, normalBias: 0.035, topY: 10.5, pad: 3.0 },
    bloom: { threshold: 0.86, strength: 0.42, radius: 0.58 },
    grade: {
      saturation: 1.08, contrast: 1.05,
      shadowTint: [0.58, 0.46, 0.80], highlightTint: [1.05, 0.92, 1.07],
      vignette: 0.19, grain: 0.011, scanline: 0, aberration: 0,
      bloomStrength: 0.42, bloomRadius: 0.58, bloomThreshold: 0.86, exposure: 1.02,
    },
    ambientPoints: [
      { nx: -0.88, nz: 0.42, y: 3.6, color: 0xff3fd0, intensity: 34, range: 28, decay: 2 },
      { nx: 0.88, nz: -0.42, y: 3.6, color: 0x3fe6ff, intensity: 34, range: 28, decay: 2 },
      { nx: 0.0, nz: -0.95, y: 4.2, color: 0x9a52f0, intensity: 22, range: 24, decay: 2 },
    ],
    defaultExtent: [20.5, 13],
    teamRim: { ...TEAM_RIM },
  },

  // ---------------------------------------------------------------- dojo: warm wood + shoji off-white + sakura, soft key, high bloom threshold
  dojo: {
    id: 'dojo',
    exposure: 1.05,
    hemiIntensity: 0.68,
    keyIntensity: 2.25,
    fillIntensity: 0.65,
    rimIntensity: 1.0,
    ambientPointBudget: 3,
    hazardPointBudget: 3,
    pooledLightBudget: 6,
    fogDensity: 0.0105,
    groundValueRange: [0.14, 0.24],
    backgroundValueRange: [0.05, 0.10],
    hemiSky: 0x987e94,
    hemiGround: 0x382026,
    keyColor: 0xffe4c6,
    fillColor: 0x7698c0,
    rimColor: 0xdeeeff,
    keyDir: [9, 21, 11],
    fillDir: [-10, 10, -8],
    rimDir: [-5, 9, -16],
    envIntensity: 0.66,
    shadow: { bias: -0.00035, normalBias: 0.035, topY: 10.5, pad: 3.0 },
    bloom: { threshold: 0.90, strength: 0.30, radius: 0.45 },
    grade: {
      saturation: 1.04, contrast: 0.98,
      shadowTint: [0.54, 0.44, 0.50], highlightTint: [1.06, 1.00, 0.92],
      vignette: 0.14, grain: 0.008, scanline: 0, aberration: 0,
      bloomStrength: 0.30, bloomRadius: 0.45, bloomThreshold: 0.90, exposure: 1.05,
    },
    ambientPoints: [
      { nx: -0.82, nz: -0.9, y: 2.4, color: 0xffb35c, intensity: 14, range: 20, decay: 2 },
      { nx: 0.82, nz: -0.9, y: 2.4, color: 0xffb35c, intensity: 14, range: 20, decay: 2 },
      { nx: 0.0, nz: 0.92, y: 2.4, color: 0xffa8c8, intensity: 11, range: 18, decay: 2 },
    ],
    defaultExtent: [20, 12.5],
    teamRim: { ...TEAM_RIM },
  },
};

const resolvedCache = new Map<string, LightingProfile>();

/**
 * Read the lighting / post profile for a map. `quality` only changes post-processing
 * intensity (bloom strength) and never changes exposure, tone mapping or grade semantics,
 * so low/mid/high keep identical colour language as required by §5.2.
 */
export function getLightingProfile(mapId: MapId, quality: Quality = 'high'): LightingProfile {
  const base = LIGHTING_PROFILES[mapId] ?? LIGHTING_PROFILES.lava;
  if (quality === 'high') return base;
  const key = `${base.id}:${quality}`;
  let p = resolvedCache.get(key);
  if (!p) {
    const strength = quality === 'mid' ? Math.round(base.bloom.strength * 0.8 * 1000) / 1000 : 0;
    const bloom: BloomConfig = { ...base.bloom, strength };
    p = {
      ...base,
      bloom,
      grade: { ...base.grade, bloomStrength: strength },
    };
    resolvedCache.set(key, p);
  }
  return p;
}
