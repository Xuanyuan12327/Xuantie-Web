import type * as THREE from 'three';
import type { MapId } from '../config';

export type AmbientKind = 'petal' | 'ember' | 'bubble' | 'data';

export interface BurstOptions {
  position: { x: number; y: number; z: number };
  count?: number;
  impulse?: number;
  radius?: number;
  color?: number;
  lifetime?: number;
}

export type ArtCueType =
  | 'dash' | 'land' | 'melee_swing' | 'melee_hit' | 'projectile_fire' | 'projectile_hit'
  | 'block' | 'guard' | 'parry' | 'hammer_slam' | 'explosion' | 'skill_cast' | 'death' | 'heal';

export interface ArtCue {
  type: ArtCueType;
  position: THREE.Vector3;
  direction?: THREE.Vector3;
  color?: number;
  scale?: number;
  power?: number;
  mechId?: string;
}

/** Per-biome visual grade config consumed by post shader, bloom, lighting and environment. */
export interface GradePreset {
  saturation: number;
  contrast: number;
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  vignette: number;
  grain: number;
  scanline: number;
  aberration: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  exposure: number;
}

export interface WindPreset {
  dirX: number;
  dirZ: number;
  baseSpeed: number;
  gustAmp: number;
  gustFreq: number;
  turbulence: number;
}

export interface AmbientParticleConfig {
  type: AmbientKind;
  count: number;
  size: number;
  area: { hw: number; hd: number; height: number };
  /** overall particle opacity (default 1); lowered per biome so ambience never competes with combat reads */
  opacity?: number;
  /** world-space radius of the thinned-out centre combat lane (defaults to 0.72 × min(hw, hd)) */
  centerClear?: number;
}

export interface BiomeBloomConfig {
  threshold: number;
  strength: number;
  radius: number;
}

export interface VegetationConfig {
  type: 'sakura' | 'bamboo' | 'coral' | 'seaweed' | 'none';
  x: number;
  z: number;
  scale: number;
  phase: number;
}

export interface BiomeArtConfig {
  id: MapId;
  grade: GradePreset;
  /** bloom pass parameters (threshold 0.78–0.92, strength 0.30–0.60, radius 0.40–0.75) */
  bloom: BiomeBloomConfig;
  wind: WindPreset;
  ambientParticles: AmbientParticleConfig;
  vegetation: VegetationConfig[];
  rimColor: number;
  fillBoost: number;
  groundFog?: { color: number; opacity: number };
}

/** Unified environment API exposed on ArenaRuntime.environment (all calls are visual-only). */
export interface ArenaEnvironment {
  readonly id: string;
  update(time: number, dt: number): void;
  burst(kind: AmbientKind | 'leaf' | 'dust' | 'spark', opts: BurstOptions): void;
  growBack(what?: string): void;
  impulse(position: THREE.Vector3, radius: number, force: number): void;
  onCue?(type: string, position: THREE.Vector3, direction?: THREE.Vector3, power?: number): void;
  stats?(): Record<string, number>;
  dispose(): void;
}
