import * as THREE from 'three';
import type { Quality } from '../../ui';
import { LIGHTING_QUALITY_CAPS } from './LightingProfile';

/**
 * Fixed-size pooled dynamic point lights.
 *
 * Replaces ad-hoc `new PointLight()` per explosion / muzzle flash: every effect flashes a slot
 * from this pool, which fades linearly to zero and is recycled by the strongest-or-nearest
 * policy. Capacity follows the plan's point-light budget (high 6 / mid 4 / low 2).
 *
 * Usage:
 *   const lights = createLightPool(parentGroup);      // e.g. FxSystem owns one
 *   lights.flash(x, y, z, color, intensity, 0.22, 14);
 *   lights.update(dt);                                // every frame
 *   lights.setQuality('mid');                         // on quality switch
 *   lights.dispose();
 *
 * For callers outside FxSystem (main / environments / hazards) a shared singleton is exposed via
 * getLightPool(scene) — it attaches itself to the given scene and is safe to reuse across maps.
 */
export interface PooledLightOptions {
  /** high-tier capacity; clamped to the plan cap (6) */
  size?: number;
  /** default decay (2 = physically-correct inverse-square) */
  decay?: number;
}

interface PoolSlot {
  light: THREE.PointLight;
  peak: number;
  cur: number;
  t: number;
  dur: number;
  active: boolean;
}

const DEFAULT_DECAY = 2;
const MAX_POOL = LIGHTING_QUALITY_CAPS.high.pooled; // 6

export class PooledLight {
  readonly group = new THREE.Group();
  readonly capacity: number;
  private slots: PoolSlot[] = [];
  private activeCap: number;
  private defaultDecay: number;

  constructor(parent: THREE.Object3D | null = null, opts: PooledLightOptions = {}) {
    this.capacity = Math.max(1, Math.min(MAX_POOL, Math.floor(opts.size ?? MAX_POOL)));
    this.defaultDecay = opts.decay ?? DEFAULT_DECAY;
    this.group.name = 'pooled-lights';
    for (let i = 0; i < this.capacity; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 18, this.defaultDecay);
      // Lights stay visible with zero intensity: hiding them would change the scene's
      // visible-light count and force three.js to relink every lit material's program.
      light.visible = true;
      light.castShadow = false;
      this.group.add(light);
      this.slots.push({ light, peak: 0, cur: 0, t: 0, dur: 1, active: false });
    }
    this.activeCap = Math.min(this.capacity, LIGHTING_QUALITY_CAPS.high.pooled);
    if (parent) parent.add(this.group);
  }

  /** (Re)attach the pool root to a parent (scene / fx group) without recreating lights. */
  attachTo(parent: THREE.Object3D): void {
    if (this.group.parent !== parent) parent.add(this.group);
  }

  /** Set the active capacity from the quality tier (high 6 / mid 4 / low 2, never above capacity). */
  setQuality(q: Quality): void {
    const cap = LIGHTING_QUALITY_CAPS[q]?.pooled ?? this.capacity;
    const next = Math.min(this.capacity, cap);
    if (next === this.activeCap) return;
    this.activeCap = next;
    for (let i = 0; i < this.capacity; i++) {
      this.slots[i].light.visible = i < next;
      if (i >= next) this.kill(this.slots[i]);
    }
  }

  get activeCount(): number {
    let n = 0;
    for (let i = 0; i < this.activeCap; i++) if (this.slots[i].active) n++;
    return n;
  }

  /**
   * Flash a light. `intensity` uses three r170 candela units (see existing map fixtures: 10–40);
   * `duration` is the linear fade time in seconds; `range` maps to PointLight.distance.
   * Returns true when a slot was assigned.
   */
  flash(x: number, y: number, z: number, color: number, intensity: number, duration: number, range = 18, decay?: number): boolean {
    if (!(intensity > 0.01) || !(duration > 0)) return false;
    const slot = this.pickSlot(x, y, z);
    const keep = slot.active ? slot.cur : 0;
    slot.peak = Math.max(intensity, keep);
    slot.cur = slot.peak;
    slot.dur = Math.max(0.02, duration);
    slot.t = slot.dur;
    slot.active = true;
    const l = slot.light;
    l.color.setHex(color);
    l.position.set(x, y, z);
    l.distance = Math.max(0.5, range);
    l.decay = decay ?? this.defaultDecay;
    l.intensity = slot.cur;
    return true;
  }

  /** Linear fade-out; call once per frame. */
  update(dt: number): void {
    for (let i = 0; i < this.activeCap; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.t -= dt;
      if (s.t <= 0) { this.kill(s); continue; }
      s.cur = s.peak * (s.t / s.dur);
      s.light.intensity = s.cur;
    }
  }

  reset(): void {
    for (const s of this.slots) this.kill(s);
  }

  dispose(): void {
    this.reset();
    for (const s of this.slots) {
      s.light.removeFromParent();
      s.light.dispose?.();
    }
    this.slots.length = 0;
    this.group.removeFromParent();
  }

  /** Reuse an idle slot; otherwise the weakest active light (ties broken by nearest to the new flash). */
  private pickSlot(x: number, y: number, z: number): PoolSlot {
    let weakest: PoolSlot | null = null;
    let weakestScore = Infinity;
    let weakestDist = Infinity;
    for (let i = 0; i < this.activeCap; i++) {
      const s = this.slots[i];
      if (!s.active) return s;
      const d = s.light.position.distanceToSquared(_tmp.set(x, y, z));
      // within 8% of the weakest output → treat as tie and prefer the closer light (local reuse)
      if (s.cur < weakestScore * 0.92) {
        weakest = s; weakestScore = s.cur; weakestDist = d;
      } else if (s.cur <= weakestScore * 1.08 && d < weakestDist) {
        weakest = s; weakestScore = Math.min(weakestScore, s.cur); weakestDist = d;
      }
    }
    return weakest ?? this.slots[0];
  }

  private kill(s: PoolSlot): void {
    if (!s.active) return;
    s.active = false;
    s.peak = 0;
    s.cur = 0;
    s.t = 0;
    s.light.intensity = 0;
  }
}

const _tmp = new THREE.Vector3();

/** Create a dedicated pool attached to `parent` (fx group, battle root, scene …). */
export function createLightPool(parent: THREE.Object3D | null = null, opts?: PooledLightOptions): PooledLight {
  return new PooledLight(parent, opts);
}

let sharedPool: PooledLight | null = null;

/**
 * Shared singleton pool for systems outside FxSystem (main render loop, environments, hazards).
 * Pass the active scene/parent to create or re-attach it. Remember to call update(dt) every frame.
 */
export function getLightPool(scene?: THREE.Object3D | null): PooledLight {
  if (!sharedPool) sharedPool = new PooledLight(scene ?? null);
  else if (scene) sharedPool.attachTo(scene);
  return sharedPool;
}

export function disposeLightPool(): void {
  if (!sharedPool) return;
  sharedPool.dispose();
  sharedPool = null;
}
