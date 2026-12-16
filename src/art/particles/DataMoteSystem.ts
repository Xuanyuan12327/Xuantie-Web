import { GpuAmbientField } from './GpuAmbientField';
import type { AmbientParticleConfig } from '../types';

/** Cyber data motes: falling glitch shards, additive magenta/cyan. */
export class DataMoteSystem extends GpuAmbientField {
  constructor(cfg: AmbientParticleConfig, opts?: { color?: number; seed?: number }) {
    super({
      kind: 'data',
      textureUrl: '/art/particles/fx_data_01.png',
      count: cfg.count,
      size: cfg.size,
      color: opts?.color ?? 0xd08cff,
      area: cfg.area,
      additive: true,
      opacity: cfg.opacity ?? 0.75,
      centerClear: cfg.centerClear,
      seed: opts?.seed ?? 37,
      burstCapacity: 140,
    });
  }

  dataBurst(x: number, y: number, z: number, count: number, impulse = 3): void {
    this.burst(x, y, z, count, impulse, { lifetime: 1.2, up: impulse * 0.5, spread: 0.3, sizeMul: 0.9 });
  }
}
