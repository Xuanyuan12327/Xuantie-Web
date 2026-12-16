import type { MapId } from '../../config';
import type { WindPreset } from '../types';

export interface WindSample {
  x: number;
  z: number;
  speed: number;
  gust: number;
  turbulence: number;
}

export const WIND_PRESETS: Record<MapId, WindPreset> = {
  lava: { dirX: 0.86, dirZ: -0.5, baseSpeed: 0.9, gustAmp: 0.9, gustFreq: 0.9, turbulence: 0.42 },
  deepsea: { dirX: 0.8, dirZ: 0.6, baseSpeed: 0.32, gustAmp: 0.4, gustFreq: 0.45, turbulence: 0.34 },
  cyber: { dirX: 0.76, dirZ: -0.65, baseSpeed: 1.35, gustAmp: 0.85, gustFreq: 1.15, turbulence: 0.55 },
  dojo: { dirX: 1, dirZ: 0.18, baseSpeed: 0.72, gustAmp: 0.62, gustFreq: 0.55, turbulence: 0.4 },
};

interface Impulse {
  x: number;
  z: number;
  radius: number;
  force: number;
  age: number;
  life: number;
}

/** Visual-only wind field: base direction + low-frequency gust envelope + high-frequency turbulence + local impulses. */
export class WindDirector {
  preset: WindPreset = WIND_PRESETS.dojo;
  mapId: MapId = 'dojo';
  time = 0;
  strength = 1;
  private impulses: Impulse[] = [];

  configure(mapId: MapId, preset?: WindPreset): void {
    this.mapId = mapId;
    this.preset = preset ?? WIND_PRESETS[mapId] ?? WIND_PRESETS.dojo;
    this.impulses.length = 0;
    this.time = 0;
  }

  reset(): void {
    this.impulses.length = 0;
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = this.impulses.length - 1; i >= 0; i--) {
      this.impulses[i].age += dt;
      if (this.impulses[i].age > this.impulses[i].life) this.impulses.splice(i, 1);
    }
  }

  /** Sample global wind vector at a height (used by shaders / canopy sway). */
  sample(height = 1): WindSample {
    const p = this.preset;
    const t = this.time;
    const gust = 0.5 + 0.5 * Math.sin(t * p.gustFreq + Math.sin(t * 0.37) * 1.4);
    const turb = p.turbulence * (Math.sin(t * 3.7 + height * 1.3) * 0.6 + Math.sin(t * 8.9 + height * 2.7) * 0.4);
    const speed = (p.baseSpeed + gust * p.gustAmp * this.strength) * (0.72 + 0.28 * Math.sin(t * 1.9 + height * 0.6));
    const len = Math.hypot(p.dirX, p.dirZ) || 1;
    return {
      x: (p.dirX / len) * speed + turb * -(p.dirZ / len),
      z: (p.dirZ / len) * speed + turb * (p.dirX / len),
      speed,
      gust,
      turbulence: turb,
    };
  }

  /** Register a local impulse (hammer slam, explosion, dash, footsteps) that bends nearby vegetation. */
  impulse(x: number, z: number, radius = 3.2, force = 1): void {
    this.impulses.push({ x, z, radius, force, age: 0, life: 0.55 });
    if (this.impulses.length > 16) this.impulses.shift();
  }

  /** Sum of active local impulses at a world position. */
  localImpulse(px: number, pz: number, out: { x: number; z: number }): void {
    let fx = 0, fz = 0;
    for (const im of this.impulses) {
      const dx = px - im.x, dz = pz - im.z;
      const d = Math.hypot(dx, dz);
      if (d > im.radius) continue;
      const k = (1 - im.age / im.life);
      const fall = (1 - d / im.radius) * k * k * im.force * 2.2;
      fz += (d > 0.001 ? dz / d : 0) * fall;
      fx += (d > 0.001 ? dx / d : 0) * fall;
    }
    out.x = fx;
    out.z = fz;
  }
}

export const windDirector = new WindDirector();
