import { GpuAmbientField } from './GpuAmbientField';
import type { AmbientParticleConfig } from '../types';

/** Lava embers: glowing rising sparks, additive, wind-gusted. */
export class EmberSystem extends GpuAmbientField {
  constructor(cfg: AmbientParticleConfig, opts?: { color?: number; seed?: number }) {
    super({
      kind: 'ember',
      textureUrl: '/art/particles/fx_ember_01.png',
      count: cfg.count,
      size: cfg.size,
      color: opts?.color ?? 0xffb060,
      area: cfg.area,
      additive: true,
      opacity: cfg.opacity ?? 0.78,
      centerClear: cfg.centerClear,
      seed: opts?.seed ?? 11,
      burstCapacity: 140,
    });
  }

  emberBurst(x: number, y: number, z: number, count: number, impulse = 3): void {
    this.burst(x, y, z, count, impulse, { lifetime: 1.3, up: impulse * 0.9, spread: 0.4, sizeMul: 0.9 });
  }
}
