/**
 * Lightweight frame-time monitor (rolling window, no allocations per frame).
 * Used by the dev overlay / automated perf budgets; never drives gameplay.
 */

export interface PerfSnapshot {
  frames: number;
  fps: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  longFrames: number;
  longFramePct: number;
  windowSec: number;
}

export interface GpuCounters {
  calls: number;
  triangles: number;
  lines: number;
  points: number;
  geometries: number;
  textures: number;
  programs: number;
}

const DEFAULT_WINDOW = 240;

export class PerfMonitor {
  private readonly interval: Float32Array;
  private readonly buffer: Float32Array;
  private head = 0;
  private size = 0;
  private lastNow = 0;
  private totalFrames = 0;
  private gpuProbe: (() => GpuCounters) | null = null;
  /** Frame interval above which a frame counts as "long" (≈ below 30fps). */
  longFrameMs = 33.4;

  constructor(windowSize = DEFAULT_WINDOW) {
    const n = Math.max(16, windowSize | 0);
    this.interval = new Float32Array(n);
    this.buffer = new Float32Array(n);
  }

  attachGpu(probe: () => GpuCounters): void {
    this.gpuProbe = probe;
  }

  /** Feed the rAF timestamp; call once per rendered frame. Returns frame delta ms. */
  tick(nowMs: number): number {
    if (this.lastNow <= 0) {
      this.lastNow = nowMs;
      return 0;
    }
    const d = nowMs - this.lastNow;
    this.lastNow = nowMs;
    if (d <= 0 || d > 1000) return 0;
    this.interval[this.head] = d;
    this.head = (this.head + 1) % this.interval.length;
    if (this.size < this.interval.length) this.size++;
    this.totalFrames++;
    return d;
  }

  reset(): void {
    this.head = 0;
    this.size = 0;
    this.totalFrames = 0;
    this.lastNow = 0;
  }

  snapshot(): PerfSnapshot {
    const n = this.size;
    if (n === 0) {
      return { frames: 0, fps: 0, avgMs: 0, p95Ms: 0, maxMs: 0, longFrames: 0, longFramePct: 0, windowSec: 0 };
    }
    let sum = 0, max = 0, longFrames = 0;
    for (let i = 0; i < n; i++) {
      const v = this.interval[i];
      this.buffer[i] = v;
      sum += v;
      if (v > max) max = v;
      if (v > this.longFrameMs) longFrames++;
    }
    const sorted = this.buffer.subarray(0, n).sort();
    const p95 = sorted[Math.min(n - 1, Math.floor(n * 0.95))];
    const avg = sum / n;
    return {
      frames: this.totalFrames,
      fps: avg > 0 ? 1000 / avg : 0,
      avgMs: avg,
      p95Ms: p95,
      maxMs: max,
      longFrames,
      longFramePct: (longFrames / n) * 100,
      windowSec: sum / 1000,
    };
  }

  gpu(): GpuCounters | null {
    return this.gpuProbe ? this.gpuProbe() : null;
  }
}
