import * as THREE from 'three';
import type { ArenaEnvironment, AmbientKind, BurstOptions } from '../types';
import { GpuAmbientField } from '../particles/GpuAmbientField';
import { PetalSystem } from '../particles/PetalSystem';
import { EmberSystem } from '../particles/EmberSystem';
import { BubbleSystem } from '../particles/BubbleSystem';
import { DataMoteSystem } from '../particles/DataMoteSystem';
import { PixelCanopy, type CanopyDetail } from './PixelCanopy';
import { GroundLitter } from './GroundLitter';
import { windDirector } from '../wind/WindDirector';
import type { DecalLibrary } from '../materials/DecalLibrary';
import { getBiomeArt } from '../post/GradePresets';
import type { MapId } from '../../config';

export interface SwayOpts {
  axis: 'x' | 'y' | 'z';
  amp: number;
  freq: number;
  phase?: number;
  gust?: number;
}

interface Swayable {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  base: number;
  amp: number;
  freq: number;
  phase: number;
  gust: number;
}

interface GrowState {
  running: boolean;
  t: number;
  what: string;
  petalsBurst: boolean;
  petalsRestore: boolean;
  litterCleared: boolean;
}

/**
 * Per-map ambient environment (vegetation, GPU particles, litter, swayables, decals) exposed via
 * ArenaRuntime.environment. All operations are visual-only.
 */
export class ArenaEnvironmentImpl implements ArenaEnvironment {
  readonly id: string;
  readonly root = new THREE.Group();
  readonly ambient: GpuAmbientField | null = null;
  readonly petals: PetalSystem | null = null;
  readonly embers: EmberSystem | null = null;
  readonly bubbles: BubbleSystem | null = null;
  readonly dataMotes: DataMoteSystem | null = null;
  readonly trees: PixelCanopy[] = [];
  readonly litter: GroundLitter | null = null;
  readonly decals: DecalLibrary | null = null;
  readonly swayables: Swayable[] = [];
  private viewH = 900;
  private fov = 44;
  private tmp = new THREE.Vector3();
  private tmpLocal = { x: 0, z: 0 };
  private grow: GrowState = { running: false, t: 0, what: '', petalsBurst: false, petalsRestore: false, litterCleared: false };
  private ambientKind: AmbientKind | null = null;
  private burstCount = 0;
  /** local (base-group) half extents used to derive litter margins instead of hard-coded numbers */
  private litterBounds = { hw: 12.5, hd: 8 };

  constructor(mapId: MapId, parent: THREE.Object3D, opts?: {
    ambient?: boolean;
    trees?: boolean;
    detail?: CanopyDetail;
    litterCap?: number;
    decals?: DecalLibrary | null;
    bounds?: { hw: number; hd: number };
  }) {
    this.id = mapId;
    this.ambientKind = getBiomeArt(mapId).ambientParticles.type;
    parent.add(this.root);
    const detail = opts?.detail ?? 'high';
    if (opts?.bounds) this.litterBounds = { hw: opts.bounds.hw, hd: opts.bounds.hd };

    if (opts?.ambient !== false) {
      const cfg = getBiomeArt(mapId).ambientParticles;
      if (cfg.type === 'petal') { this.petals = new PetalSystem(cfg); this.ambient = this.petals; }
      else if (cfg.type === 'ember') { this.embers = new EmberSystem(cfg); this.ambient = this.embers; }
      else if (cfg.type === 'bubble') { this.bubbles = new BubbleSystem(cfg); this.ambient = this.bubbles; }
      else { this.dataMotes = new DataMoteSystem(cfg); this.ambient = this.dataMotes; }
      if (this.ambient) this.root.add(this.ambient.group);
    }

    if (opts?.trees !== false && mapId === 'dojo') {
      const veg = getBiomeArt('dojo').vegetation;
      for (const v of veg) {
        if (v.type !== 'sakura') continue;
        const tree = new PixelCanopy(v.x, v.z, v.scale, v.phase, detail);
        this.root.add(tree.group);
        this.trees.push(tree);
      }
      if (detail !== 'low') {
        const cap = opts?.litterCap ?? (detail === 'high' ? 96 : 56);
        this.litter = new GroundLitter(this.root, cap, detail);
        this.seedDojoLitter();
      }
    }
    this.decals = opts?.decals ?? null;
  }

  private seedDojoLitter(): void {
    if (!this.litter) return;
    const b = this.litterBounds;
    const rnd = (() => { let s = 1337; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    // around tree bases & along the outer edges only (keep the centre lane readable)
    for (const t of this.trees) {
      const p = t.position;
      const n = this.litter.capacity > 70 ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const r = 0.9 + rnd() * 1.6;
        const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r * 0.8;
        if (Math.abs(x) < b.hw * 0.928 && Math.abs(z) < b.hd * 0.9) continue;
        this.litter.add(x, z, 0.9 + rnd() * 0.4, rnd() * 6.28, 0.01);
      }
    }
    for (let i = 0; i < 22; i++) {
      const edge = rnd() < 0.5;
      const x = edge ? (rnd() < 0.5 ? -1 : 1) * b.hw * (0.88 + rnd() * 0.096) : (rnd() * 2 - 1) * b.hw * 0.944;
      const z = edge ? (rnd() * 2 - 1) * b.hd * 0.925 : (rnd() < 0.5 ? -1 : 1) * b.hd * (0.8625 + rnd() * 0.075);
      this.litter.add(x, z, 0.8 + rnd() * 0.45, rnd() * 6.28, 0.01);
    }
  }

  setView(viewH: number, fovDeg: number): void {
    this.viewH = viewH;
    this.fov = fovDeg;
  }

  /** Register a non-vegetation swayable (lanterns, tassels, paper shide, holo panels...). */
  addSwayable(obj: THREE.Object3D, opts: SwayOpts): void {
    this.swayables.push({
      obj, axis: opts.axis, base: obj.rotation[opts.axis],
      amp: opts.amp, freq: opts.freq, phase: opts.phase ?? Math.random() * 6.28, gust: opts.gust ?? 0.5,
    });
  }

  /** World positions that ambient petals emit from (canopy anchors / vents / lights). */
  private treeBurst(count: number, impulse: number, anchorsToUse = -1): void {
    if (this.trees.length === 0) return;
    for (let ti = 0; ti < this.trees.length; ti++) {
      const tree = this.trees[ti];
      const picks = anchorsToUse > 0 ? Math.min(anchorsToUse, tree.anchorCount()) : Math.min(4, tree.anchorCount());
      for (let i = 0; i < picks; i++) {
        tree.anchorWorld(ti * 3 + i * 2, this.tmp);
        const n = Math.max(1, Math.round(count / picks));
        if (this.petals) this.petals.burstPetals(this.tmp.x, this.tmp.y, this.tmp.z, n, impulse);
        else if (this.ambient) this.ambient.burst(this.tmp.x, this.tmp.y, this.tmp.z, n, impulse, { lifetime: 3 });
      }
    }
  }

  burst(kind: AmbientKind | 'leaf' | 'dust' | 'spark', opts: BurstOptions): void {
    const p = opts.position;
    const count = opts.count ?? 8;
    const impulse = opts.impulse ?? 2.2;
    this.burstCount += count;
    if (this.trees.length > 0 && (kind === 'petal' || kind === 'leaf') && (opts.radius === undefined || opts.radius > 3)) {
      this.treeBurst(count, impulse);
      return;
    }
    const field = this.ambient;
    if (!field) return;
    const life = opts.lifetime ?? (kind === 'spark' ? 0.8 : kind === 'petal' || kind === 'leaf' ? 3.2 : 2.0);
    const up = kind === 'ember' ? 1.4 : kind === 'bubble' ? 1.2 : 0.8;
    field.burst(p.x, p.y, p.z, count, impulse, { lifetime: life, up: impulse * up, spread: opts.radius ?? 0.45 });
  }

  impulse(position: THREE.Vector3, radius: number, force: number): void {
    windDirector.impulse(position.x, position.z, radius, force);
    let hit = false;
    for (const t of this.trees) {
      if (t.impulse(position, radius, force)) hit = true;
    }
    if (hit && this.petals && force > 0.6) {
      // ambient petal burst from nearby canopy anchors
      for (const t of this.trees) {
        const dx = position.x - t.position.x, dz = position.z - t.position.z;
        if (Math.hypot(dx, dz) > radius + 3) continue;
        for (let i = 0; i < 2; i++) {
          t.anchorWorld(i * 3 + 1, this.tmp);
          this.petals.burstPetals(this.tmp.x, this.tmp.y, this.tmp.z, Math.max(2, Math.round(force * 4)), force * 0.9);
        }
      }
    }
  }

  /** Environment hooks for art cues (shockwaves, slams, explosions). */
  onCue(type: string, position: THREE.Vector3, direction?: THREE.Vector3, power = 1): void {
    const p = position;
    switch (type) {
      case 'hammer_slam':
      case 'explosion':
        this.impulse(p, 5.2 * power, 1.6 * power);
        if (this.decals) {
          this.decals.spawn('crack', p.x, p.z, { scale: (type === 'hammer_slam' ? 4.4 : 3.2) * power, life: 14, opacity: 0.7 });
          this.decals.spawn('scorch', p.x, p.z, { scale: 2.6 * power, life: 11, opacity: 0.55 });
        }
        if (this.petals) this.treeBurst(Math.round(18 * power), 3.2 * power, 3);
        else if (this.embers) this.embers.emberBurst(p.x, 0.3, p.z, 14, 3.4 * power);
        else if (this.bubbles) this.bubbles.bubbleBurst(p.x, 0.3, p.z, 12, 1.8 * power);
        else if (this.dataMotes) this.dataMotes.dataBurst(p.x, 0.4, p.z, 12, 3.2 * power);
        break;
      case 'dash':
        this.impulse(p, 3.0, 0.9 * power);
        if (this.litter && this.petals) this.litter.add(p.x + (Math.random() - 0.5) * 0.8, p.z + (Math.random() - 0.5) * 0.8, 0.9, undefined, 0.6);
        break;
      case 'land':
        this.impulse(p, 2.4, 0.5 * power);
        break;
      case 'melee_hit':
      case 'melee_swing':
      case 'projectile_hit':
        this.impulse(p, 2.6, 0.8 * power);
        if (this.petals && type !== 'melee_swing') this.treeBurst(6, 1.6, 2);
        if (this.decals && (type === 'projectile_hit' || type === 'melee_hit')) {
          this.decals.spawn('scorch', p.x, p.z, { scale: type === 'projectile_hit' ? 1.1 : 0.8, life: 6, opacity: 0.5 });
        }
        break;
      case 'death':
        this.impulse(p, 4.6, 1.5 * power);
        if (this.decals) {
          this.decals.spawn('scorch', p.x, p.z, { scale: 3.4, life: 12, opacity: 0.7 });
          this.decals.spawn('crack', p.x, p.z, { scale: 2.4, life: 12, opacity: 0.5 });
        }
        if (this.petals) this.treeBurst(14, 2.8, 2);
        else if (this.embers) this.embers.emberBurst(p.x, 0.4, p.z, 12, 3);
        break;
      default:
        break;
    }
  }

  /** During a fight petals drift to the ground and accumulate near canopy trees / edges. */
  private tickPetalLitter(dt: number): void {
    if (!this.litter || !this.petals) return;
    const dens = this.petals.densityNow;
    if (dens < 0.3 || this.grow.running) return;
    this._litterAcc = (this._litterAcc ?? 0) + dt;
    if (this._litterAcc > 0.55) {
      this._litterAcc = 0;
      const rnd = Math.random;
      const b = this.litterBounds;
      if (this.trees.length && rnd() < 0.72) {
        const t = this.trees[Math.floor(rnd() * this.trees.length)];
        const pp = t.position;
        const a = rnd() * Math.PI * 2, r = 1.0 + rnd() * 1.8;
        const x = pp.x + Math.cos(a) * r, z = pp.z + Math.sin(a) * r * 0.8;
        // only accumulate outside the play lane
        if (Math.abs(x) > b.hw * 0.912 || Math.abs(z) > b.hd * 0.85) this.litter.add(x, z, 0.8 + rnd() * 0.4, rnd() * 6.28, 1.1);
      } else {
        const side = rnd() < 0.5 ? -1 : 1;
        const x = side * b.hw * (0.896 + rnd() * 0.096), z = (rnd() * 2 - 1) * b.hd * 0.9125;
        this.litter.add(x, z, 0.8 + rnd() * 0.4, rnd() * 6.28, 1.1);
      }
    }
  }
  private _litterAcc = 0;

  /**
   * Animated recovery (dojo): stop extra petal fall, recycle air petals, clear litter, staggered
   * canopy expand, branches spring back, then petal fall resumes.
   */
  growBack(what = 'sakura'): void {
    if (this.grow.running) return;
    this.grow = { running: true, t: 0, what, petalsBurst: false, petalsRestore: false, litterCleared: false };
    if (this.petals) {
      this.petals.clearNow();
    }
    for (const t of this.trees) t.resetSprings();
    windDirector.reset();
  }

  update(time: number, dt: number): void {
    windDirector.update(dt);
    const wind = windDirector.sample(2.2);

    // growBack timeline
    if (this.grow.running) {
      this.grow.t += dt;
      const g = this.grow;
      if (g.t > 0.45 && !g.litterCleared) {
        g.litterCleared = true;
        this.litter?.clearAnimated(0.6);
      }
      if (g.t > 0.55 && !g.petalsBurst) {
        g.petalsBurst = true;
        for (const t of this.trees) {
          t.playGrowBack(1.35, 0.16);
          if (this.petals) {
            let k = 0;
            for (let i = 0; i < 4; i++) {
              t.anchorWorld((i * 2 + k++) % t.anchorCount(), this.tmp);
              this.petals.burstPetals(this.tmp.x, this.tmp.y, this.tmp.z, 4, 1.9 + i * 0.25);
            }
          }
        }
      }
      if (g.t > 0.95 && !g.petalsRestore) {
        g.petalsRestore = true;
        this.petals?.growBackAnimated(2.6);
      }
      if (g.t > 3.8) {
        g.running = false;
        if (this.litter) this.seedDojoLitter();
      }
    }

    // vegetation
    for (const t of this.trees) {
      const pos = t.position;
      windDirector.localImpulse(pos.x, pos.z, this.tmpLocal);
      t.update(dt, time, wind, this.tmpLocal.x, this.tmpLocal.z);
    }
    // swayables (lanterns / tassels / paper)
    for (const s of this.swayables) {
      const wob = Math.sin(time * s.freq + s.phase) * s.amp + Math.sin(time * s.freq * 2.3 + s.phase * 1.7) * s.amp * 0.35 * (0.4 + wind.gust);
      const lean = (s.axis === 'z' ? -wind.x : wind.x) * s.amp * 0.8 * s.gust;
      s.obj.rotation[s.axis] = s.base + wob + lean;
    }
    // litter + petal accumulation
    this.tickPetalLitter(dt);
    this.litter?.update(dt);
    this.decals?.update(dt);
    // GPU ambient field (uniform-only update)
    if (this.ambient) {
      windDirector.localImpulse(0, 0, this.tmpLocal);
      this.ambient.tick(time, dt, this.viewH, this.fov, wind.x, wind.z, this.tmpLocal.x * 0.4, this.tmpLocal.z * 0.4);
    }
  }

  stats(): Record<string, number> {
    const out: Record<string, number> = {
      trees: this.trees.length,
      litterActive: this.litter?.activeCount ?? 0,
      swayables: this.swayables.length,
      bursts: this.burstCount,
      growing: this.grow.running ? 1 : 0,
    };
    if (this.ambient) {
      const st = this.ambient.stats();
      out.ambientCount = st.count;
      out.ambientDensity = st.density;
      out.ambientDensityTarget = st.densityTarget;
    }
    if (this.trees.length) {
      let e = 0;
      for (const t of this.trees) e += t.branchEnergy();
      out.branchEnergy = +e.toFixed(3);
    }
    return out;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.ambient?.dispose();
    for (const t of this.trees) t.dispose();
    this.trees.length = 0;
    this.litter?.dispose();
    this.swayables.length = 0;
  }
}
