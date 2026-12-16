import { GpuAmbientField } from './GpuAmbientField';
import type { AmbientParticleConfig } from '../types';

/** Deep-sea bubbles: slow rising wobble, additive cyan rim. */
export class BubbleSystem extends GpuAmbientField {
  constructor(cfg: AmbientParticleConfig, opts?: { color?: number; seed?: number }) {
    super({
      kind: 'bubble',
      textureUrl: '/art/particles/fx_bubble_01.png',
      count: cfg.count,
      size: cfg.size,
      color: opts?.color ?? 0xaef0ff,
      area: cfg.area,
      additive: true,
      opacity: cfg.opacity ?? 0.72,
      centerClear: cfg.centerClear,
      seed: opts?.seed ?? 23,
      burstCapacity: 120,
    });
  }

  bubbleBurst(x: number, y: number, z: number, count: number, impulse = 1.6): void {
    this.burst(x, y, z, count, impulse, { lifetime: 2.0, up: impulse * 1.2, spread: 0.35, sizeMul: 0.85 });
  }
}
