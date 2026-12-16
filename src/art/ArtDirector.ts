import type { MapId } from '../config';
import type { Quality } from '../ui';
import { getBiomeArt } from './post/GradePresets';
import { getLightingProfile, type LightingProfile } from './lighting/LightingProfile';
import { windDirector } from './wind/WindDirector';
import { artCueBus } from './ArtCueBus';
import type { ArenaEnvironment, ArtCue, BiomeArtConfig } from './types';

let artQuality: Quality = 'high';

/** Quality used by newly built arenas/vegetation (set from main.ts whenever quality changes). */
export function setArtQuality(q: Quality): void {
  artQuality = q;
}
export function getArtQuality(): Quality {
  return artQuality;
}

interface EnvWithView extends ArenaEnvironment {
  setView?(h: number, fov: number): void;
}

/**
 * Global art director: owns art clock, active biome config, resolved lighting/post profile,
 * wind preset and cue routing. Purely visual — never mutates gameplay state.
 */
class ArtDirector {
  biome: BiomeArtConfig = getBiomeArt('lava');
  /** Resolved lighting / post budget for the active map + quality (single source of truth). */
  profile: LightingProfile = getLightingProfile('lava', 'high');
  quality: Quality = 'high';
  time = 0;
  viewH = 900;
  fov = 44;
  environment: EnvWithView | null = null;
  cueCount = 0;
  private unsub: (() => void) | null = null;

  constructor() {
    this.unsub = artCueBus.on((cue) => this.handleCue(cue));
  }

  /** Resolve biome + lighting profile + wind for a map without an attached environment. */
  applyProfile(mapId: MapId, quality: Quality = artQuality): LightingProfile {
    this.quality = quality;
    this.biome = getBiomeArt(mapId);
    this.profile = getLightingProfile(mapId, quality);
    windDirector.configure(mapId, this.biome.wind);
    return this.profile;
  }

  attachEnvironment(env: ArenaEnvironment | null | undefined, mapId: MapId): void {
    this.environment = (env as EnvWithView | undefined) ?? null;
    this.applyProfile(mapId, artQuality);
    this.time = 0;
    if (this.environment?.setView) this.environment.setView(this.viewH, this.fov);
  }

  detachEnvironment(): void {
    this.environment = null;
    windDirector.reset();
  }

  setView(viewH: number, fovDeg: number): void {
    this.viewH = viewH;
    this.fov = fovDeg;
    if (this.environment?.setView) this.environment.setView(viewH, fovDeg);
  }

  /** Clock + view sync only; arena.update() drives environment.update() so it is never ticked twice. */
  update(dt: number): void {
    this.time += dt;
    const env = this.environment;
    if (env && env.setView) env.setView(this.viewH, this.fov);
  }

  handleCue(cue: ArtCue): void {
    this.cueCount++;
    const env = this.environment;
    if (!env || !env.onCue) return;
    const p = cue.position;
    const d = cue.direction;
    env.onCue(cue.type, p, d, cue.power ?? 1);
  }

  dispose(): void {
    if (this.unsub) { this.unsub(); this.unsub = null; }
    this.environment = null;
  }
}

export const artDirector = new ArtDirector();
