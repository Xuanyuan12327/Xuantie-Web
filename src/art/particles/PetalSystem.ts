import { GpuAmbientField } from './GpuAmbientField';
import type { AmbientParticleConfig } from '../types';

/** Sakura petals: textured teardrop sprites, tumbling/swaying down with wind; supports burst + animated growBack. */
export class PetalSystem extends GpuAmbientField {
  constructor(cfg: AmbientParticleConfig, opts?: { color?: number; seed?: number }) {
    super({
      kind: 'petal',
      textureUrl: '/art/particles/fx_petal_01.png',
      count: cfg.count,
      size: cfg.size,
      color: opts?.color ?? 0xffd6e8,
      area: cfg.area,
      opacity: cfg.opacity ?? 0.86,
      centerClear: cfg.centerClear,
      seed: opts?.seed ?? 3,
      burstCapacity: 180,
    });
  }

  burstPetals(x: number, y: number, z: number, count: number, impulse = 2.2): void {
    this.burst(x, y, z, count, impulse, { lifetime: 3.4, up: impulse * 0.55, spread: 0.6 });
  }

  growBackAnimated(seconds = 2.6): void {
    this.density = Math.min(this.density, 0.08);
    this.setDensity(1, seconds);
  }

  clearNow(): void {
    this.setDensity(0.02, 0.2);
  }
}
