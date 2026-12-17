/**
 * Data-driven VFX preset table (ART_POLISH 5.1 / master plan §8).
 * Each preset is a list of layers executed through FxSystem's public API, plus
 * gameplay-independent metadata (duration / pool budget / camera trauma / hitstop / sound cue).
 * Light layers are routed through the pooled dynamic lights (PooledLight) — never per-effect PointLights.
 */
import type { FxSystem, DecalKind } from '../fx';

export type VfxColorToken = 'primary' | 'white' | 'warm' | 'smoke' | 'accent' | 'cyan';
export type VfxColor = number | VfxColorToken;

export interface VfxBurstLayer {
  kind: 'burst';
  color: VfxColor;
  /** vertical offset from the effect origin */
  dy: number;
  count: number;
  speed: number;
  life: number;
  size: number;
  gravity: number;
  dirX?: number;
  dirZ?: number;
  spread?: number;
}

export interface VfxBurstDirLayer {
  kind: 'burstDir';
  color: VfxColor;
  dy: number;
  count: number;
  speed: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  cone: number;
  life: number;
  size: number;
  gravity: number;
  /** rotate the horizontal part of (dirX, dirY, dirZ) into the ctx forward frame (dirZ along forward, dirX right) */
  alignCtx?: boolean;
}

export interface VfxRingLayer {
  kind: 'ring';
  color: VfxColor;
  dy: number;
  r0: number;
  /** final radius; relative to ctx.r when r1Rel is set */
  r1: number;
  r1Rel?: boolean;
  life: number;
  /** anchor to the arena floor (y = dy) instead of the effect origin height */
  ground?: boolean;
}

export interface VfxFlashLayer {
  kind: 'flash';
  color: VfxColor;
  dy: number;
  /** size; relative to ctx.r when sizeRel is set */
  size: number;
  sizeRel?: boolean;
  life: number;
  core: number;
}

export interface VfxLightLayer {
  kind: 'lightFlash';
  color: VfxColor;
  dy: number;
  intensity: number;
  /** extra intensity per power unit (ctx.power, 0..1.6) */
  intensityPow?: number;
  range: number;
  /** extra range per ctx.r unit */
  rangeR?: number;
  /** linear fade duration in seconds (default 0.26) */
  duration?: number;
}

export interface VfxSlashLayer {
  kind: 'slash';
  color: VfxColor;
  dy: number;
  yaw: number;
  range: number;
  arc: number;
  life: number;
  pitch: number;
  /** optional explicit bank (radians) around the forward axis; omit for auto diagonal bank */
  roll?: number;
}

export interface VfxDebrisLayer {
  kind: 'debris';
  color: VfxColor;
  dy: number;
  count: number;
  speed: number;
}

export interface VfxSmokeLayer {
  kind: 'smoke';
  color: VfxColor;
  dy: number;
  count: number;
  spread?: number;
  speed: number;
  life: number;
  size: number;
  gravity?: number;
  dirX?: number;
  dirZ?: number;
  alignCtx?: boolean;
}

export interface VfxShardLayer {
  kind: 'shard';
  color: VfxColor;
  dy: number;
  count: number;
  speed: number;
  dirX?: number;
  dirY?: number;
  dirZ?: number;
  alignCtx?: boolean;
  size: number;
  life: number;
  gravity?: number;
}

export interface VfxDecalLayer {
  kind: 'decal';
  decal: DecalKind;
  dy?: number;
  /** radius; relative to ctx.r when sizeRel is set */
  size: number;
  sizeRel?: boolean;
  life: number;
  opacity: number;
}

export interface VfxShellLayer {
  kind: 'shell';
  color: VfxColor;
  dy: number;
}

export type VfxLayer =
  | VfxBurstLayer | VfxBurstDirLayer | VfxRingLayer
  | VfxFlashLayer | VfxLightLayer | VfxSlashLayer | VfxDebrisLayer
  | VfxSmokeLayer | VfxShardLayer | VfxDecalLayer | VfxShellLayer;

export interface VfxPreset {
  id: string;
  layers: VfxLayer[];
  /** longest particle lifetime in seconds */
  duration: number;
  /** suggested simultaneous particle budget */
  poolSize: number;
  /** when true layer counts/sizes scale with ctx.power */
  scaleByPower: boolean;
  lightFlash?: { color: VfxColor; intensity: number; range: number };
  /** camera shake trauma contribution (0..1) */
  cameraTrauma?: number;
  /** hitstop seconds suggested for gameplay hooks */
  hitstop?: number;
  soundCue?: string;
}

const P = (l: VfxLayer[]): VfxLayer[] => l;

export const VFX_PRESETS: VfxPreset[] = [
  {
    id: 'hit_cannon_explosion_large',
    layers: P([
      // fireball core
      { kind: 'burst', color: 'primary', dy: 0.9, count: 30, speed: 8.5, life: 0.6, size: 0.21, gravity: 8 },
      { kind: 'burst', color: 'white', dy: 0.6, count: 7, speed: 5.5, life: 0.34, size: 0.13, gravity: 6 },
      { kind: 'burst', color: 'warm', dy: 0.7, count: 8, speed: 4.0, life: 0.3, size: 0.12, gravity: 5, spread: 1.3 },
      { kind: 'burstDir', color: 'warm', dy: 0.5, count: 16, speed: 9.5, dirX: 0, dirY: 1, dirZ: 0, cone: 1.15, life: 0.42, size: 0.12, gravity: 10 },
      // hot fragments + layered smoke
      { kind: 'shard', color: 'warm', dy: 0.5, count: 8, speed: 7.5, dirX: 0, dirY: 1, dirZ: 0, size: 0.15, life: 0.95, gravity: 16 },
      { kind: 'smoke', color: 'smoke', dy: 1.1, count: 10, spread: 0.5, speed: 1.6, life: 0.95, size: 0.75, gravity: -0.9 },
      { kind: 'smoke', color: 'smoke', dy: 0.3, count: 6, spread: 0.75, speed: 2.4, life: 0.8, size: 0.6, gravity: -0.4 },
      // ground shock + flash + scorch + short light
      { kind: 'ring', color: 'primary', dy: 0.06, r0: 0.4, r1: 1.15, r1Rel: true, life: 0.48, ground: true },
      { kind: 'ring', color: 'warm', dy: 0.08, r0: 0.2, r1: 0.6, r1Rel: true, life: 0.3, ground: true },
      { kind: 'flash', color: 'primary', dy: 0.9, size: 0.95, sizeRel: true, life: 0.17, core: 0.55 },
      { kind: 'decal', decal: 'scorch', dy: 0.025, size: 1.35, sizeRel: true, life: 6, opacity: 0.6 },
      { kind: 'lightFlash', color: 'primary', dy: 1.0, intensity: 26, intensityPow: 14, range: 18, rangeR: 2, duration: 0.28 },
    ]),
    duration: 0.95, poolSize: 180, scaleByPower: false,
    lightFlash: { color: 'primary', intensity: 26, range: 18 },
    cameraTrauma: 0.26, hitstop: 0.04, soundCue: 'explosion',
  },
  {
    id: 'hit_cannon_explosion_small',
    layers: P([
      { kind: 'burst', color: 'primary', dy: 0.8, count: 16, speed: 6.4, life: 0.45, size: 0.16, gravity: 8 },
      { kind: 'burst', color: 'white', dy: 0.5, count: 4, speed: 4.2, life: 0.28, size: 0.11, gravity: 6 },
      { kind: 'burstDir', color: 'warm', dy: 0.4, count: 8, speed: 6.8, dirX: 0, dirY: 1, dirZ: 0, cone: 1.0, life: 0.34, size: 0.1, gravity: 9 },
      { kind: 'shard', color: 'warm', dy: 0.4, count: 4, speed: 6, dirX: 0, dirY: 1, dirZ: 0, size: 0.11, life: 0.8, gravity: 16 },
      { kind: 'smoke', color: 'smoke', dy: 0.9, count: 5, spread: 0.45, speed: 1.3, life: 0.7, size: 0.5, gravity: -0.7 },
      { kind: 'ring', color: 'primary', dy: 0.05, r0: 0.25, r1: 0.75, r1Rel: true, life: 0.38, ground: true },
      { kind: 'flash', color: 'primary', dy: 0.8, size: 0.65, sizeRel: true, life: 0.13, core: 0.45 },
      { kind: 'decal', decal: 'scorch', dy: 0.025, size: 0.7, sizeRel: true, life: 4.5, opacity: 0.5 },
      { kind: 'lightFlash', color: 'primary', dy: 0.9, intensity: 14, intensityPow: 8, range: 12, rangeR: 1.4, duration: 0.24 },
    ]),
    duration: 0.7, poolSize: 90, scaleByPower: false,
    lightFlash: { color: 'primary', intensity: 14, range: 12 },
    cameraTrauma: 0.12, hitstop: 0.02, soundCue: 'explosion',
  },
  {
    id: 'hit_blade_light',
    layers: P([
      { kind: 'burstDir', color: 'primary', dy: 1.0, count: 9, speed: 7, dirX: 0, dirY: 0.3, dirZ: 1, cone: 0.7, life: 0.2, size: 0.09, gravity: 4, alignCtx: true },
      { kind: 'burst', color: 'white', dy: 1.0, count: 2, speed: 3.5, life: 0.14, size: 0.08, gravity: 3 },
      { kind: 'flash', color: 'primary', dy: 1.0, size: 0.28, life: 0.08, core: 0.3 },
      { kind: 'lightFlash', color: 'primary', dy: 1.0, intensity: 5, intensityPow: 2, range: 8, rangeR: 0.6, duration: 0.16 },
    ]),
    duration: 0.2, poolSize: 34, scaleByPower: true,
    cameraTrauma: 0.05, hitstop: 0.015, soundCue: 'hit_light',
  },
  {
    id: 'hit_blade_heavy',
    layers: P([
      { kind: 'burstDir', color: 'primary', dy: 1.0, count: 18, speed: 10.5, dirX: 0, dirY: 0.4, dirZ: 1, cone: 0.55, life: 0.32, size: 0.13, gravity: 6, alignCtx: true },
      { kind: 'burst', color: 'white', dy: 1.0, count: 4, speed: 6, life: 0.2, size: 0.1, gravity: 4 },
      { kind: 'burst', color: 'primary', dy: 1.0, count: 6, speed: 3.5, life: 0.3, size: 0.11, gravity: 5, spread: 1.2 },
      { kind: 'shard', color: 'primary', dy: 1.0, count: 5, speed: 6.5, dirX: 0, dirY: 0.4, dirZ: 1, alignCtx: true, size: 0.1, life: 0.75, gravity: 15 },
      { kind: 'ring', color: 'accent', dy: 0.1, r0: 0.3, r1: 1.2, life: 0.26 },
      { kind: 'flash', color: 'primary', dy: 1.0, size: 0.52, life: 0.1, core: 0.5 },
      { kind: 'lightFlash', color: 'primary', dy: 1.0, intensity: 12, range: 12, duration: 0.22 },
    ]),
    duration: 0.32, poolSize: 76, scaleByPower: true,
    lightFlash: { color: 'primary', intensity: 12, range: 12 },
    cameraTrauma: 0.22, hitstop: 0.06, soundCue: 'hit_heavy',
  },
  {
    id: 'block_spark',
    layers: P([
      { kind: 'burstDir', color: 'accent', dy: 1.0, count: 14, speed: 8.5, dirX: 0, dirY: 0.25, dirZ: -1, cone: 0.8, life: 0.24, size: 0.1, gravity: 8, alignCtx: true },
      { kind: 'burstDir', color: 'white', dy: 1.0, count: 3, speed: 6.5, dirX: 0, dirY: 0.2, dirZ: -1, cone: 0.55, life: 0.16, size: 0.08, gravity: 6, alignCtx: true },
      { kind: 'flash', color: 'accent', dy: 1.0, size: 0.32, life: 0.08, core: 0.3 },
      { kind: 'lightFlash', color: 'accent', dy: 1.0, intensity: 6, range: 8, duration: 0.16 },
    ]),
    duration: 0.24, poolSize: 36, scaleByPower: true,
    cameraTrauma: 0.06, hitstop: 0.02, soundCue: 'block',
  },
  {
    id: 'parry_burst',
    layers: P([
      { kind: 'ring', color: 'cyan', dy: 0.08, r0: 0.2, r1: 2.4, life: 0.32 },
      { kind: 'ring', color: 'cyan', dy: 0.1, r0: 0.1, r1: 1.35, life: 0.22 },
      { kind: 'burstDir', color: 'cyan', dy: 1.0, count: 22, speed: 9.5, dirX: 0, dirY: 0.5, dirZ: 1, cone: 0.9, life: 0.32, size: 0.12, gravity: 3, alignCtx: true },
      { kind: 'burstDir', color: 'white', dy: 1.0, count: 5, speed: 12, dirX: 0, dirY: 0.35, dirZ: 1, cone: 0.45, life: 0.2, size: 0.09, gravity: 1, alignCtx: true },
      { kind: 'burst', color: 'cyan', dy: 1.0, count: 10, speed: 4.5, life: 0.3, size: 0.11, gravity: 1, spread: 1.5 },
      { kind: 'shard', color: 'cyan', dy: 1.0, count: 5, speed: 7, dirX: 0, dirY: 0.55, dirZ: 1, alignCtx: true, size: 0.09, life: 0.7, gravity: 10 },
      { kind: 'flash', color: 'cyan', dy: 1.0, size: 0.72, life: 0.12, core: 0.55 },
      { kind: 'lightFlash', color: 'cyan', dy: 1.0, intensity: 22, intensityPow: 4, range: 16, duration: 0.24 },
    ]),
    duration: 0.32, poolSize: 90, scaleByPower: true,
    lightFlash: { color: 'cyan', intensity: 22, range: 16 },
    cameraTrauma: 0.3, hitstop: 0.09, soundCue: 'parry',
  },
  {
    id: 'dash_whoosh',
    layers: P([
      { kind: 'smoke', color: 'smoke', dy: 0.25, count: 8, spread: 0.5, speed: 1.8, life: 0.42, size: 0.48, gravity: -0.3 },
      { kind: 'burst', color: 'primary', dy: 0.35, count: 5, speed: 2.6, life: 0.28, size: 0.1, gravity: 1.5, spread: 1.4 },
      { kind: 'ring', color: 'primary', dy: 0.05, r0: 0.2, r1: 1.25, life: 0.22, ground: true },
    ]),
    duration: 0.42, poolSize: 30, scaleByPower: true,
    cameraTrauma: 0, hitstop: 0, soundCue: 'dash',
  },
  {
    id: 'air_dash_afterimage',
    layers: P([
      { kind: 'burst', color: 'primary', dy: 1.0, count: 12, speed: 3.2, life: 0.36, size: 0.12, gravity: 1, spread: 0.8 },
      { kind: 'burst', color: 'white', dy: 1.0, count: 2, speed: 4.5, life: 0.2, size: 0.09, gravity: 0.5, spread: 0.8 },
      { kind: 'flash', color: 'primary', dy: 1.0, size: 0.5, life: 0.1, core: 0.4 },
      { kind: 'ring', color: 'primary', dy: 0.02, r0: 0.2, r1: 1.0, life: 0.24 },
      { kind: 'smoke', color: 'smoke', dy: 0.9, count: 4, spread: 0.4, speed: 1.2, life: 0.5, size: 0.5, gravity: -0.6 },
    ]),
    duration: 0.5, poolSize: 26, scaleByPower: true,
    cameraTrauma: 0, hitstop: 0, soundCue: 'dash',
  },
  {
    id: 'landing_dust',
    layers: P([
      { kind: 'ring', color: 'smoke', dy: 0.04, r0: 0.15, r1: 1.05, life: 0.24, ground: true },
      { kind: 'ring', color: 'smoke', dy: 0.05, r0: 0.3, r1: 1.65, life: 0.32, ground: true },
      { kind: 'smoke', color: 'smoke', dy: 0.15, count: 9, spread: 0.85, speed: 1.6, life: 0.62, size: 0.55, gravity: -0.35 },
      { kind: 'burst', color: 'smoke', dy: 0.1, count: 8, speed: 2.4, life: 0.46, size: 0.18, gravity: -0.4, spread: 1.3 },
    ]),
    duration: 0.62, poolSize: 32, scaleByPower: true,
    cameraTrauma: 0.04, hitstop: 0, soundCue: 'land',
  },
  {
    id: 'slam_shockwave',
    layers: P([
      { kind: 'ring', color: 'accent', dy: 0.06, r0: 0.4, r1: 3.3, life: 0.4, ground: true },
      { kind: 'ring', color: 'warm', dy: 0.07, r0: 0.2, r1: 1.9, life: 0.28, ground: true },
      { kind: 'ring', color: 'accent', dy: 0.05, r0: 0.6, r1: 2.4, life: 0.52, ground: true },
      { kind: 'burst', color: 'warm', dy: 0.2, count: 20, speed: 6.2, life: 0.42, size: 0.14, gravity: 6, spread: 1.2 },
      { kind: 'shard', color: 'warm', dy: 0.15, count: 9, speed: 6, dirX: 0, dirY: 1, dirZ: 0, size: 0.13, life: 0.85, gravity: 17 },
      { kind: 'smoke', color: 'smoke', dy: 0.2, count: 7, spread: 0.9, speed: 1.8, life: 0.7, size: 0.6, gravity: -0.35 },
      { kind: 'decal', decal: 'crack', dy: 0.022, size: 2.1, life: 6.5, opacity: 0.62 },
      { kind: 'decal', decal: 'scorch', dy: 0.02, size: 1.5, life: 6, opacity: 0.42 },
      { kind: 'flash', color: 'accent', dy: 0.5, size: 0.9, life: 0.12, core: 0.35 },
      { kind: 'lightFlash', color: 'accent', dy: 0.6, intensity: 16, intensityPow: 4, range: 14, rangeR: 1.5, duration: 0.26 },
    ]),
    duration: 0.72, poolSize: 80, scaleByPower: true,
    lightFlash: { color: 'accent', intensity: 16, range: 14 },
    cameraTrauma: 0.35, hitstop: 0.05, soundCue: 'slam',
  },
  {
    id: 'guard_break',
    layers: P([
      { kind: 'ring', color: 'primary', dy: 0.1, r0: 0.2, r1: 1.6, life: 0.3 },
      { kind: 'ring', color: 'warm', dy: 0.14, r0: 0.15, r1: 2.1, life: 0.4 },
      { kind: 'ring', color: 'warm', dy: 0.18, r0: 0.1, r1: 1.0, life: 0.2 },
      { kind: 'burstDir', color: 'warm', dy: 1.0, count: 22, speed: 8.5, dirX: 0, dirY: 0.6, dirZ: 0, cone: 1.6, life: 0.42, size: 0.12, gravity: 9 },
      { kind: 'burst', color: 'primary', dy: 1.0, count: 10, speed: 4.5, life: 0.35, size: 0.12, gravity: 4, spread: 1.5 },
      { kind: 'shard', color: 'warm', dy: 1.0, count: 8, speed: 7.5, dirX: 0, dirY: 0.65, dirZ: 0, size: 0.12, life: 0.8, gravity: 15 },
      { kind: 'flash', color: 'warm', dy: 1.0, size: 0.62, life: 0.12, core: 0.5 },
      { kind: 'lightFlash', color: 'warm', dy: 1.0, intensity: 16, range: 12, duration: 0.22 },
    ]),
    duration: 0.42, poolSize: 75, scaleByPower: true,
    lightFlash: { color: 'warm', intensity: 16, range: 12 },
    cameraTrauma: 0.28, hitstop: 0.07, soundCue: 'guard_break',
  },
  {
    id: 'death_core_burst',
    layers: P([
      // radial fills + wide (non pile-up) spark distribution
      { kind: 'burst', color: 'primary', dy: 1.0, count: 48, speed: 10.5, life: 0.75, size: 0.22, gravity: 7 },
      { kind: 'burst', color: 'white', dy: 0.8, count: 10, speed: 6, life: 0.42, size: 0.13, gravity: 5 },
      { kind: 'burst', color: 'warm', dy: 1.0, count: 14, speed: 7.5, life: 0.55, size: 0.15, gravity: 6, spread: 1.6 },
      { kind: 'burstDir', color: 'warm', dy: 0.6, count: 24, speed: 10.5, dirX: 0, dirY: 0.65, dirZ: 0, cone: 1.5, life: 0.52, size: 0.14, gravity: 10 },
      // fragments + smoke columns
      { kind: 'shard', color: 'warm', dy: 0.9, count: 14, speed: 9, dirX: 0, dirY: 0.8, dirZ: 0, size: 0.16, life: 1.05, gravity: 16 },
      { kind: 'shard', color: 'primary', dy: 0.9, count: 8, speed: 6, dirX: 0, dirY: 0.6, dirZ: 0, size: 0.14, life: 1.15, gravity: 12 },
      { kind: 'smoke', color: 'smoke', dy: 1.3, count: 14, spread: 0.7, speed: 1.7, life: 1.15, size: 0.85, gravity: -1.0 },
      { kind: 'smoke', color: 'smoke', dy: 0.4, count: 8, spread: 1.0, speed: 2.2, life: 0.95, size: 0.7, gravity: -0.6 },
      // floor shock rings (3 layers) + core flash + permanent-looking crack/scorch
      { kind: 'ring', color: 'primary', dy: 0.06, r0: 0.5, r1: 4.8, life: 0.58, ground: true },
      { kind: 'ring', color: 'warm', dy: 0.08, r0: 0.25, r1: 2.7, life: 0.34, ground: true },
      { kind: 'ring', color: 'primary', dy: 0.07, r0: 0.8, r1: 6.2, life: 0.78, ground: true },
      { kind: 'flash', color: 'primary', dy: 1.0, size: 2.9, life: 0.2, core: 0.62 },
      { kind: 'decal', decal: 'crack', dy: 0.024, size: 2.6, life: 7, opacity: 0.6 },
      { kind: 'decal', decal: 'scorch', dy: 0.02, size: 2.4, life: 6.5, opacity: 0.5 },
      { kind: 'lightFlash', color: 'primary', dy: 1.0, intensity: 42, range: 26, duration: 0.34 },
    ]),
    duration: 1.25, poolSize: 240, scaleByPower: false,
    lightFlash: { color: 'primary', intensity: 42, range: 26 },
    cameraTrauma: 0.5, hitstop: 0.1, soundCue: 'explosion',
  },
  {
    id: 'cannon_muzzle',
    layers: P([
      // muzzle flash (hot core), forward spark cone aligned to ctx.dir, smoke wisp, ejected shell, short light
      { kind: 'flash', color: 'warm', dy: 0, size: 0.55, life: 0.07, core: 0.45 },
      { kind: 'burstDir', color: 'warm', dy: 0, count: 12, speed: 11, dirX: 0, dirY: 0.12, dirZ: 1, cone: 0.34, life: 0.2, size: 0.11, gravity: 3, alignCtx: true },
      { kind: 'burstDir', color: 'primary', dy: 0, count: 6, speed: 8, dirX: 0, dirY: 0.1, dirZ: 1, cone: 0.5, life: 0.16, size: 0.09, gravity: 2, alignCtx: true },
      { kind: 'burst', color: 'white', dy: 0, count: 2, speed: 2.5, life: 0.14, size: 0.1, gravity: 1, spread: 0.6 },
      { kind: 'smoke', color: 'smoke', dy: 0.05, count: 5, spread: 0.25, speed: 1.4, life: 0.62, size: 0.42, gravity: -0.7, dirZ: 0.9, alignCtx: true },
      { kind: 'shell', color: 'warm', dy: 0.02 },
      { kind: 'lightFlash', color: 'warm', dy: 0.05, intensity: 13, intensityPow: 5, range: 12, rangeR: 0.8, duration: 0.12 },
    ]),
    duration: 0.62, poolSize: 42, scaleByPower: true,
    lightFlash: { color: 'warm', intensity: 13, range: 12 },
    cameraTrauma: 0.05, hitstop: 0, soundCue: 'cannon',
  },
];

const PRESET_MAP: Record<string, VfxPreset> = {};
for (const p of VFX_PRESETS) PRESET_MAP[p.id] = p;

export function getVfxPreset(id: string): VfxPreset | null {
  return PRESET_MAP[id] ?? null;
}

export function vfxPresetIds(): string[] {
  return VFX_PRESETS.map(p => p.id);
}

export interface VfxApplyCtx {
  x: number;
  y: number;
  z: number;
  /** effect radius (explosion size); default 1 */
  r?: number;
  /** normalized power 0..1.6; default 1 */
  power?: number;
  /** primary tint colour (number) used for 'primary' / default 'accent' */
  color?: number;
  /** secondary tint override */
  color2?: number;
  yaw?: number;
  /** aim / hit direction (used by alignCtx layers + shell ejection + default slash yaw) */
  dirX?: number;
  dirZ?: number;
  /** optional vertical component for aim (reserved) */
  dirY?: number;
  /** optional explicit slash bank override (radians) */
  roll?: number;
}

const DEFAULT_PALETTE: Record<VfxColorToken, number> = {
  // 偏暖的柔白而非纯白：加色混合下仍保留颜色层次，不会烧成一块死白
  primary: 0xfff0dc, white: 0xffe8cc, warm: 0xffc47a, smoke: 0x3c3836, accent: 0xffc845, cyan: 0x7fe4f2,
};

function resolveColor(c: VfxColor, ctx: VfxApplyCtx): number {
  if (typeof c === 'number') return c;
  switch (c) {
    case 'primary': return ctx.color ?? DEFAULT_PALETTE.primary;
    case 'accent': return ctx.color2 ?? ctx.color ?? DEFAULT_PALETTE.accent;
    case 'white': return DEFAULT_PALETTE.white;
    case 'warm': return DEFAULT_PALETTE.warm;
    case 'smoke': return DEFAULT_PALETTE.smoke;
    case 'cyan': return DEFAULT_PALETTE.cyan;
    default: return DEFAULT_PALETTE.primary;
  }
}

/** Forward (fx, fz) from ctx.dirX/dirZ when given, else from ctx.yaw (default +Z). */
function forwardOf(ctx: VfxApplyCtx): [number, number] {
  if (ctx.dirX !== undefined || ctx.dirZ !== undefined) {
    const dx = ctx.dirX ?? 0, dz = ctx.dirZ ?? 0;
    const l = Math.hypot(dx, dz);
    if (l > 0.001) return [dx / l, dz / l];
  }
  const yaw = ctx.yaw ?? 0;
  return [Math.sin(yaw), Math.cos(yaw)];
}

/** Rotate a layer-local horizontal vector (dirX = right, dirZ = forward) into world space. */
function alignDir(dirX: number, dirZ: number, fwd: [number, number]): [number, number] {
  const [fx, fz] = fwd;
  // right = (fz, -fx)
  return [fx * dirZ + fz * dirX, fz * dirZ - fx * dirX];
}

/** Execute a preset's layers against an FxSystem instance. Returns the preset (or null when unknown). */
export function applyVfxPreset(fx: FxSystem, id: string, ctx: VfxApplyCtx): VfxPreset | null {
  const preset = PRESET_MAP[id];
  if (!preset) return null;
  const r = ctx.r ?? 1;
  const power = ctx.power ?? 1;
  const pwScale = preset.scaleByPower ? Math.max(0.4, Math.min(1.6, 0.75 + 0.25 * power)) : 1;
  const { x, y, z } = ctx;
  const fwd = forwardOf(ctx);
  for (const layer of preset.layers) {
    const col = 'color' in layer ? resolveColor(layer.color, ctx) : 0;
    switch (layer.kind) {
      case 'burst':
        fx.burst(x, y + layer.dy, z, col, Math.max(1, Math.round(layer.count * pwScale)), layer.speed,
          layer.life, layer.size * pwScale, layer.gravity, layer.dirX ?? 0, layer.dirZ ?? 0, layer.spread ?? 1);
        break;
      case 'burstDir': {
        let dx = layer.dirX, dz = layer.dirZ;
        const dy = layer.dirY;
        if (layer.alignCtx) {
          const [ax, az] = alignDir(layer.dirX, layer.dirZ, fwd);
          dx = ax; dz = az;
        }
        fx.burstDir(x, y + layer.dy, z, col, Math.max(1, Math.round(layer.count * pwScale)), layer.speed,
          dx, dy, dz, layer.cone, layer.life, layer.size * pwScale, layer.gravity);
        break;
      }
      case 'ring':
        fx.ring(x, z, col, layer.r0 * pwScale, (layer.r1Rel ? r * layer.r1 : layer.r1) * pwScale, layer.life,
          layer.ground ? layer.dy : y + layer.dy);
        break;
      case 'flash':
        fx.flash(x, y + layer.dy, z, col, (layer.sizeRel ? r * layer.size : layer.size) * pwScale, layer.life, layer.core);
        break;
      case 'lightFlash':
        fx.lightFlash(x, y + layer.dy, z, col,
          layer.intensity + (layer.intensityPow ?? 0) * power,
          layer.range + (layer.rangeR ?? 0) * r,
          layer.duration ?? 0.26);
        break;
      case 'slash': {
        const yaw = ctx.yaw ?? (ctx.dirX !== undefined || ctx.dirZ !== undefined ? Math.atan2(fwd[0], fwd[1]) : layer.yaw);
        const roll = ctx.roll ?? layer.roll;
        fx.slash(x, z, yaw, col, layer.range, layer.arc, layer.life, y + layer.dy, layer.pitch, roll);
        break;
      }
      case 'debris':
        fx.debris(x, y + layer.dy, z, col, layer.count, layer.speed);
        break;
      case 'smoke': {
        let dx = layer.dirX ?? 0, dz = layer.dirZ ?? 0;
        if (layer.alignCtx) { const [ax, az] = alignDir(dx, dz, fwd); dx = ax; dz = az; }
        fx.smoke(x, y + layer.dy, z, col, Math.max(1, Math.round(layer.count * pwScale)), layer.spread ?? 0.4,
          layer.speed, layer.life, layer.size * pwScale, layer.gravity ?? -0.8, dx, dz);
        break;
      }
      case 'shard': {
        let dx = layer.dirX ?? 0, dz = layer.dirZ ?? 0;
        const dy = layer.dirY ?? 1;
        if (layer.alignCtx) { const [ax, az] = alignDir(dx, dz, fwd); dx = ax; dz = az; }
        fx.shard(x, y + layer.dy, z, col, Math.max(1, Math.round(layer.count * pwScale)), layer.speed,
          dx, dy, dz, layer.size * pwScale, layer.life, layer.gravity ?? 16);
        break;
      }
      case 'decal':
        fx.decal(layer.decal, x, z, y + (layer.dy ?? 0.02), layer.sizeRel ? r * layer.size : layer.size, layer.life, layer.opacity);
        break;
      case 'shell':
        fx.shell(x, y + layer.dy, z, col, fwd[0], fwd[1]);
        break;
    }
  }
  return preset;
}
