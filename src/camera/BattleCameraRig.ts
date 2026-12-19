import * as THREE from 'three';
import type { Collider3D } from '../maps/shared/ArenaTypes';

export interface CameraFighterView {
  x: number; z: number; y: number;
  vx: number; vz: number;
  vy?: number;
  grounded?: boolean;
  state?: string;
  /** seconds spent in the current attack / skill state (drives windup push-in) */
  stateT?: number;
  /** visual body height override for framing (world units) */
  height?: number;
  /** mech id used to resolve visual height when `height` is absent */
  mech?: string;
}

export interface BattleCameraRigOptions {
  /** fixed fighter height for framing; omit to resolve per-fighter height/mech each frame */
  mechHeight?: number;
  /** target on-screen fighter height ratio at neutral separation (default 0.25) */
  framingRatio?: number;
  minDistance?: number;
  maxDistance?: number;
}

export type CameraCueKind = 'parry' | 'slam' | 'finisher' | 'ko' | 'explode';

export interface CameraDebugState {
  distance: number;
  targetDistance: number;
  heightRatio: number;
  fov: number;
  biasX: number;
  biasZ: number;
  targetY: number;
  aspect: number;
}

/** Visual body heights (crest included) tuned for on-screen framing. */
export const MECH_CAMERA_HEIGHTS: Record<string, number> = {
  tank: 2.15,
  blade: 2.3,
  cannon: 2.35,
  dash: 2.4,
};
export const DEFAULT_MECH_HEIGHT = 2.1;

const DEG = Math.PI / 180;

/** Widest comfortable aspect (16:10); below this the camera widens FOV and adapts framing. */
const WIDE_ASPECT = 1.6;
const NARROW_SPAN = 0.7;
const BASE_FOV = 46;
const NARROW_FOV_ADD = 10;
const NARROW_DIST_ADD = 0.18;
const NEUTRAL_RATIO = 0.30;
const NARROW_MIN_RATIO = 0.205;

const NEUTRAL_LOOK_Y = 1.38;
const LOOK_TARGET_RATE = 4.2;
const CENTER_RATE = 5;
const RECENTER_RATE = 12;
const RECENTER_DUR = 0.3;
const DIST_RATE = Math.log(10) / 0.45;
const BIAS_RATE = 6;
const LOCK_BIAS_SHIFT = 1.6;

const LANDING_GRAVITY = 25;
const LANDING_LOOKAHEAD = 1.5;
const LANDING_DRIFT_MAX = 5;
const LANDING_MIN_Y = 0.5;
const FRAME_MARGIN = 0.9;
const FIT_SPAN = 1.25;
const FIT_PAD = 1;
const FIT_DEPTH_K = 1.03;

const CLOSE_SEP = 4.5;
const CLOSE_PUSH_DEPTH = 0.88;
const CLOSE_PUSH_SPAN = 3.5;
const SEP_PULL_RATE = 0.035;
const SEP_PULL_MAX = 1.6;
const AIR_FRAME_START = 1.6;
const AIR_FRAME_FULL = 6.5;
const AIR_PULL = 0.5;
const GAP_PULL_RATE = 0.04;
const GAP_PULL_MAX = 0.18;

/** Neutral rig geometry (camera at `(center.x, lookY + d*yF, center.z + d*zF)` looking at `center.z - lookBack`). */
const NEUTRAL_YF = 0.24;
const NEUTRAL_ZF = 1.015;
const LOOK_BACK = 0.35;

function smooth01(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

function finiteOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * Distance at which a `mechHeight`-tall fighter covers `targetRatio` of the viewport height
 * under a straight-on pinhole camera: `ratio = h / (2 * d * tan(fov / 2))`.
 */
export function framingDistanceForRatio(fovDeg: number, mechHeight: number, targetRatio: number): number {
  const h = Math.max(0.1, finiteOr(mechHeight, DEFAULT_MECH_HEIGHT));
  const r = THREE.MathUtils.clamp(finiteOr(targetRatio, NEUTRAL_RATIO), 0.01, 1);
  const fov = THREE.MathUtils.clamp(finiteOr(fovDeg, BASE_FOV), 10, 150);
  return h / (2 * r * Math.tan(fov * DEG * 0.5));
}

const _projFeet = new THREE.Vector3();
const _projHead = new THREE.Vector3();

/** Fraction of the viewport height (0..1) covered by a mech standing at `fighter` (feet → head). */
export function projectedFighterHeightRatio(
  camera: THREE.PerspectiveCamera,
  fighter: { x: number; y: number; z: number },
  mechHeight: number,
): number {
  camera.updateMatrixWorld();
  const h = Math.max(0.1, finiteOr(mechHeight, DEFAULT_MECH_HEIGHT));
  _projFeet.set(fighter.x, fighter.y, fighter.z).project(camera);
  _projHead.set(fighter.x, fighter.y + h, fighter.z).project(camera);
  const ratio = Math.abs(_projHead.y - _projFeet.y) * 0.5;
  return Number.isFinite(ratio) ? ratio : 0;
}

/** NDC y of a point at neutral rig geometry (no yaw/roll, so x is irrelevant). */
function neutralNdcY(d: number, lookY: number, fovDeg: number, relZ: number, pointY: number): number {
  const camY = lookY + d * NEUTRAL_YF;
  const camZ = d * NEUTRAL_ZF;
  const dy = d * NEUTRAL_YF;
  const dz = d * NEUTRAL_ZF + LOOK_BACK;
  const len = Math.hypot(dy, dz);
  const sin = dy / len;
  const cos = dz / len;
  const vup = cos * (pointY - camY) - sin * (relZ - camZ);
  const depth = sin * (camY - pointY) + cos * (camZ - relZ);
  if (!(depth > 0.1)) return 99;
  return vup / depth / Math.tan(fovDeg * DEG * 0.5);
}

function centerHeightRatioAt(d: number, fovDeg: number, mechHeight: number): number {
  const feet = neutralNdcY(d, NEUTRAL_LOOK_Y, fovDeg, 0, 0);
  const head = neutralNdcY(d, NEUTRAL_LOOK_Y, fovDeg, 0, mechHeight);
  return Math.abs(head - feet) * 0.5;
}

/** Solve the rig distance whose actual projected height ratio at screen center equals `ratio`. */
function solveNeutralDistance(fovDeg: number, mechHeight: number, ratio: number): number {
  let lo = 0.5;
  let hi = 160;
  for (let i = 0; i < 28; i++) {
    const m = (lo + hi) * 0.5;
    if (centerHeightRatioAt(m, fovDeg, mechHeight) > ratio) lo = m;
    else hi = m;
  }
  return (lo + hi) * 0.5;
}

function resolveFighterHeight(f: CameraFighterView, fixedHeight: number): number {
  if (fixedHeight > 0) return fixedHeight;
  let h = typeof f.height === 'number' && Number.isFinite(f.height) ? f.height : undefined;
  if (h === undefined && typeof f.mech === 'string' && f.mech in MECH_CAMERA_HEIGHTS) h = MECH_CAMERA_HEIGHTS[f.mech];
  if (h === undefined) h = DEFAULT_MECH_HEIGHT;
  return THREE.MathUtils.clamp(h, 1, 3.5);
}

interface Envelope {
  amp: number;
  t: number;
  dur: number;
}

function emptyEnv(): Envelope {
  return { amp: 0, t: 0, dur: 1 };
}

/** 0 → peak over the first 16% of the envelope, smooth fall-off afterwards. */
function envValue(e: Envelope): number {
  if (e.t >= e.dur || e.amp <= 0) return 0;
  const x = e.t / e.dur;
  if (x < 0.16) return Math.sin((x / 0.16) * Math.PI * 0.5);
  const y = (x - 0.16) / 0.84;
  const s = 1 - y * y * (3 - 2 * y);
  return s;
}

function advanceEnv(e: Envelope, dt: number): void {
  if (e.amp <= 0) return;
  e.t += dt;
  if (e.t >= e.dur) { e.amp = 0; e.t = 0; }
}

/**
 * Battle camera rig: oblique top-down follow tuned for fighter readability.
 * Frames a neutral 16:9 exchange at ~25% fighter height (calibrated per mech height), pushes in on
 * close combat, pulls back smoothly when separated, widens the vertical frame for aerial combos
 * (including the projected landing point), widens FOV and adapts distance on narrow windows,
 * lowers pitch when a platform occludes the fighters, leads fast horizontal movement, low-pass
 * filters an optional lock-on bias, adds a restrained trauma-based shake with short punch-in /
 * push-down / recoil envelopes, and exposes `snap(kind)` for a quick re-center after cues.
 * Purely cosmetic: never feeds back into the authoritative simulation.
 */
export class BattleCameraRig {
  readonly center = new THREE.Vector3();
  dist = 7.35;
  lookY = NEUTRAL_LOOK_Y;
  /** current window aspect used for FOV / distance compensation */
  aspect = 16 / 9;
  /** 0..1 trauma accumulator; actual shake scales with trauma². */
  trauma = 0;
  minDistance: number;
  maxDistance: number;

  private readonly framingRatio: number;
  private readonly fixedHeight: number;
  private baseDist = 14.5;
  private mechHeight = DEFAULT_MECH_HEIGHT;
  private frameHeight = -1;
  private frameFov = -1;
  private frameDist = 7.35;
  private floorDist = 8.9;
  private narrowK = 0;
  private targetDistance = 7.35;
  private occK = 0;
  private depthK = 0;

  private time = 0;
  private rollEnabled = true;

  private punch: Envelope = emptyEnv();
  private slam: Envelope = emptyEnv();
  private recoilEnv: Envelope = emptyEnv();
  private windupK = 0;
  private focus: Envelope = emptyEnv();
  private focusTarget = new THREE.Vector3();
  private fallK = 0;
  private fallX = 0;
  private fallZ = 0;

  private biasInputX = 0;
  private biasInputZ = 0;
  private biasX = 0;
  private biasZ = 0;
  private recenterT = 0;
  private recenterDur = 0;

  private prevGrounded: [boolean, boolean] = [true, true];
  private airborne: [boolean, boolean] = [false, false];
  private fallSpeed: [number, number] = [0, 0];

  private readonly fitZ = new Float64Array(8);
  private readonly fitY = new Float64Array(8);

  constructor(private camera: THREE.PerspectiveCamera, options: BattleCameraRigOptions = {}) {
    const a = camera.aspect;
    this.aspect = a > 0.1 && Number.isFinite(a) ? a : 16 / 9;
    this.fixedHeight = typeof options.mechHeight === 'number' && Number.isFinite(options.mechHeight) && options.mechHeight > 0
      ? THREE.MathUtils.clamp(options.mechHeight, 1, 3.5) : 0;
    this.framingRatio = THREE.MathUtils.clamp(finiteOr(options.framingRatio, NEUTRAL_RATIO), 0.08, 0.6);
    this.minDistance = Math.max(1, finiteOr(options.minDistance, 4));
    this.maxDistance = Math.max(this.minDistance + 1, finiteOr(options.maxDistance, 26));
    this.mechHeight = this.fixedHeight > 0 ? this.fixedHeight : DEFAULT_MECH_HEIGHT;
    this.applyFov();
    this.reset();
  }

  /**
   * Configure for a map bound radius. Framing is fighter-first; map size only bounds how far the
   * camera may pull back for large stages (capped at the constructor max distance, ~26).
   */
  setMap(boundsRadius: number): void {
    const r = finiteOr(boundsRadius, 20);
    this.baseDist = THREE.MathUtils.clamp(8.2 + (r - 12) * 0.54, 8.8, 17.2);
    this.reset();
  }

  /**
   * Set the viewport aspect (main.ts onResize). Expands FOV from 46° up to 56° and adapts the
   * framing distance as the window narrows below 1.6:1 (capped, never unbounded). If main.ts
   * never calls this, update() detects `camera.aspect` changes as a fallback.
   */
  setAspect(aspect: number): void {
    if (!(aspect > 0.1) || !Number.isFinite(aspect)) return;
    if (Math.abs(aspect - this.aspect) < 0.0005) return;
    this.aspect = aspect;
    this.applyFov();
  }

  private applyFov(): void {
    this.narrowK = THREE.MathUtils.clamp((WIDE_ASPECT - this.aspect) / NARROW_SPAN, 0, 1);
    const fov = BASE_FOV + this.narrowK * NARROW_FOV_ADD;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private ensureFraming(height: number, fov: number): void {
    if (Math.abs(height - this.frameHeight) < 0.002 && Math.abs(fov - this.frameFov) < 0.01) return;
    this.frameHeight = height;
    this.frameFov = fov;
    this.frameDist = solveNeutralDistance(fov, height, this.framingRatio);
    this.floorDist = solveNeutralDistance(fov, height, NARROW_MIN_RATIO);
  }

  /** Toggle cinematic camera roll (settings: 镜头旋转). */
  setRoll(on: boolean): void {
    this.rollEnabled = on;
  }

  reset(): void {
    this.ensureFraming(this.mechHeight, this.camera.fov);
    this.center.set(0, 0, 0);
    const d0 = THREE.MathUtils.clamp(this.frameDist * (1 + this.narrowK * NARROW_DIST_ADD), this.minDistance, this.maxDistance);
    this.dist = d0;
    this.targetDistance = d0;
    this.lookY = NEUTRAL_LOOK_Y;
    this.occK = 0;
    this.depthK = 0;
    this.trauma = 0;
    this.punch = emptyEnv();
    this.slam = emptyEnv();
    this.recoilEnv = emptyEnv();
    this.windupK = 0;
    this.focus = emptyEnv();
    this.fallK = 0;
    this.biasInputX = 0;
    this.biasInputZ = 0;
    this.biasX = 0;
    this.biasZ = 0;
    this.recenterT = 0;
    this.recenterDur = 0;
    this.prevGrounded[0] = this.prevGrounded[1] = true;
    this.airborne[0] = this.airborne[1] = false;
    this.fallSpeed[0] = this.fallSpeed[1] = 0;
  }

  /**
   * Feed a legacy shake magnitude (hit ≈ 0.14–0.5, explosion ≈ 0.55, KO ≈ 1.4).
   * Mapped onto the plan's trauma tiers: light 0.05–0.10, heavy 0.12–0.22,
   * explosion/landing 0.22–0.38, finisher/KO 0.35–0.55.
   */
  addShake(magnitude: number): void {
    if (!(magnitude > 0.001)) return;
    const gain = THREE.MathUtils.clamp(magnitude * 0.42, 0.04, 0.55);
    this.trauma = Math.min(1, this.trauma + gain);
  }

  /** Short dolly-in toward the subject (parry, finisher, landing shock). */
  punchIn(amount = 0.1, dur = 0.4): void {
    const cur = this.punch.amp * envValue(this.punch);
    if (amount >= cur * 0.9) {
      this.punch.amp = amount;
      this.punch.t = 0;
      this.punch.dur = Math.max(0.1, dur);
    }
  }

  /** Short backward kick on hit impact (camera recoil). */
  recoil(amount = 0.5, dur = 0.16): void {
    const cur = this.recoilEnv.amp * envValue(this.recoilEnv);
    if (amount >= cur * 0.9) {
      this.recoilEnv.amp = amount;
      this.recoilEnv.t = 0;
      this.recoilEnv.dur = Math.max(0.08, dur);
    }
  }

  /** Temporary downward pitch push (hammer slam, heavy landing). */
  pushDown(amount = 1, dur = 0.4): void {
    const cur = this.slam.amp * envValue(this.slam);
    if (amount >= cur * 0.9) {
      this.slam.amp = amount;
      this.slam.t = 0;
      this.slam.dur = Math.max(0.12, dur);
    }
  }

  /** Bias the camera focus slightly toward a point for a short beat (finisher / KO pan). */
  biasFocus(x: number, z: number, amount = 1, dur = 0.8): void {
    this.focusTarget.set(x, 0, z);
    this.focus.amp = amount;
    this.focus.t = 0;
    this.focus.dur = Math.max(0.15, dur);
  }

  /** Low-pass target for the lock-on bias (unit-disc clamped; smoothed inside update). */
  setLockBias(x: number, z: number): void {
    let bx = finiteOr(x, 0);
    let bz = finiteOr(z, 0);
    const m = Math.hypot(bx, bz);
    if (m > 1) { bx /= m; bz /= m; }
    this.biasInputX = bx;
    this.biasInputZ = bz;
  }

  private beginRecenter(dur: number): void {
    this.recenterT = 0;
    this.recenterDur = THREE.MathUtils.clamp(finiteOr(dur, RECENTER_DUR), 0.2, 0.35);
    this.focus.amp = 0;
  }

  /**
   * Re-center quickly (~0.25–0.35 s) after a cue, cancelling pan bias and adding a light
   * kind-specific accent while keeping the existing punch/push envelopes untouched.
   */
  snap(kind: CameraCueKind = 'ko', power = 1, dur = RECENTER_DUR): void {
    this.beginRecenter(dur);
    const p = Math.max(0, finiteOr(power, 1));
    if (p <= 0) return;
    switch (kind) {
      case 'parry':
        this.punchIn(Math.min(0.1, 0.08 * p), 0.28);
        break;
      case 'slam':
        this.pushDown(Math.min(1, 0.55 * p), 0.32);
        this.punchIn(Math.min(0.08, 0.05 * p), 0.28);
        break;
      case 'finisher':
        this.punchIn(Math.min(0.12, 0.065 * p), 0.3);
        break;
      case 'ko':
        this.punchIn(Math.min(0.12, 0.11 * p), 0.3);
        break;
      case 'explode':
        this.punchIn(Math.min(0.09, 0.045 * p), 0.28);
        break;
    }
  }

  /** Re-center without any extra kick (clears pan bias). */
  snapBack(dur = RECENTER_DUR): void {
    this.beginRecenter(dur);
  }

  getDebugState(): CameraDebugState {
    this.ensureFraming(this.mechHeight, this.camera.fov);
    return {
      distance: this.dist,
      targetDistance: this.targetDistance,
      heightRatio: projectedFighterHeightRatio(this.camera, { x: this.center.x, y: 0, z: this.center.z }, this.mechHeight),
      fov: this.camera.fov,
      biasX: this.biasX,
      biasZ: this.biasZ,
      targetY: this.lookY,
      aspect: this.aspect,
    };
  }

  /** Project a fighter's predicted landing point into the frame scratch buffers; returns landing x or NaN. */
  private pushLanding(f: CameraFighterView, cz: number, idx: number): number {
    if (!(f.y > LANDING_MIN_Y)) return NaN;
    const vy = finiteOr(f.vy, 0);
    const t = Math.min(
      LANDING_LOOKAHEAD,
      (Math.max(0, vy) + Math.sqrt(Math.max(0, vy * vy + 2 * LANDING_GRAVITY * f.y))) / LANDING_GRAVITY,
    );
    let dx = finiteOr(f.vx, 0) * t;
    let dz = finiteOr(f.vz, 0) * t;
    const dl = Math.hypot(dx, dz);
    if (dl > LANDING_DRIFT_MAX) {
      const k = LANDING_DRIFT_MAX / dl;
      dx *= k;
      dz *= k;
    }
    this.fitZ[idx] = f.z + dz - cz;
    this.fitY[idx] = 0;
    return f.x + dx;
  }

  private fitsInFrame(d: number, lookY: number, fov: number, count: number): boolean {
    for (let i = 0; i < count; i++) {
      const n = neutralNdcY(d, lookY, fov, this.fitZ[i], this.fitY[i]);
      if (!(n >= -FRAME_MARGIN && n <= FRAME_MARGIN)) return false;
    }
    return true;
  }

  private fitVertical(base: number, lookY: number, fov: number, count: number): number {
    if (this.fitsInFrame(base, lookY, fov, count)) return base;
    if (!this.fitsInFrame(this.maxDistance, lookY, fov, count)) return this.maxDistance;
    let lo = base;
    let hi = this.maxDistance;
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) * 0.5;
      if (this.fitsInFrame(m, lookY, fov, count)) hi = m;
      else lo = m;
    }
    return hi;
  }

  update(dt: number, a: CameraFighterView, b: CameraFighterView, platforms: Collider3D[], _legacyShake = 0): void {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.time += step;

    // fallback aspect sync: if the host only mutates camera.aspect on resize, adopt it here
    const camAspect = this.camera.aspect;
    if (camAspect > 0.1 && Math.abs(camAspect - this.aspect) > 0.002) {
      this.aspect = camAspect;
      this.applyFov();
    }

    // ---- landing shock detection (cosmetic only) ----
    const views: CameraFighterView[] = [a, b];
    for (let i = 0; i < 2; i++) {
      const f = views[i];
      if (f.grounded === undefined) continue;
      if (!f.grounded) {
        this.airborne[i] = true;
        if (f.vy !== undefined && -f.vy > this.fallSpeed[i]) this.fallSpeed[i] = -f.vy;
      } else if (this.prevGrounded[i] === false) {
        const impact = this.fallSpeed[i];
        if (this.airborne[i] && impact >= 7.5 && f.state !== 'hurt') {
          this.addShake(THREE.MathUtils.clamp(0.16 + (impact - 7.5) * 0.022, 0.16, 0.42));
          this.punchIn(THREE.MathUtils.clamp(0.028 + (impact - 7.5) * 0.004, 0.028, 0.075), 0.3);
          if (impact >= 14) this.pushDown(THREE.MathUtils.clamp((impact - 12) * 0.06, 0.2, 1), 0.36);
        }
        this.airborne[i] = false;
        this.fallSpeed[i] = 0;
      }
      this.prevGrounded[i] = f.grounded;
    }

    // ---- falling attack: slight push-in toward the landing point ----
    let fallingAtk = false;
    for (const f of views) {
      if (f.grounded === false && f.state === 'attack' && (f.vy ?? 0) < -4.5) {
        fallingAtk = true;
        this.fallX = f.x;
        this.fallZ = f.z;
        break;
      }
    }
    this.fallK += ((fallingAtk ? 1 : 0) - this.fallK) * Math.min(1, step * 5);
    // attack / skill windup: slight push-in so the startup pose and weapon direction read clearly
    let windup = 0;
    for (const f of views) {
      if ((f.state === 'attack' || f.state === 'skill') && (f.stateT ?? 0) >= 0 && (f.stateT ?? 0) < 0.22) {
        windup = Math.max(windup, 1 - (f.stateT ?? 0) / 0.22);
      }
    }
    this.windupK += ((windup > 0 ? windup : 0) - this.windupK) * Math.min(1, step * 9);
    advanceEnv(this.punch, step);
    advanceEnv(this.slam, step);
    advanceEnv(this.recoilEnv, step);
    advanceEnv(this.focus, step);
    const punchK = this.punch.amp * envValue(this.punch);
    const slamK = this.slam.amp * envValue(this.slam);
    const recoilK = this.recoilEnv.amp * envValue(this.recoilEnv);
    const focusK = this.focus.amp * envValue(this.focus);

    // ---- framing calibration for the current mech height / FOV ----
    const rawSep = Math.hypot(a.x - b.x, a.z - b.z);
    // In 1vN campaign encounters, if the fallback target is far away or momentarily replaced,
    // clamp virtual framing target within 22m of the player so the camera stays tightly around P1.
    const focusB: CameraFighterView = rawSep > 22
      ? {
          ...b,
          x: a.x + ((b.x - a.x) / Math.max(0.001, rawSep)) * 22,
          z: a.z + ((b.z - a.z) / Math.max(0.001, rawSep)) * 22,
        }
      : b;
    const ha = resolveFighterHeight(a, this.fixedHeight);
    const hb = resolveFighterHeight(focusB, this.fixedHeight);
    this.mechHeight = THREE.MathUtils.clamp((ha + hb) * 0.5, 1, 3.5);
    const fov = this.camera.fov;
    this.ensureFraming(this.mechHeight, fov);
    const frameDist = this.frameDist;
    const floorDist = this.floorDist;
    const narrowK = this.narrowK;

    const cx = (a.x + focusB.x) * 0.5;
    const cz = (a.z + focusB.z) * 0.5;
    const sep = Math.hypot(a.x - focusB.x, a.z - focusB.z);
    const avgY = (a.y + focusB.y) * 0.5;
    const maxY = Math.max(a.y, focusB.y);
    const gap = Math.abs(a.y - focusB.y);

    // lead: bias the focus toward fast horizontal movement (dashes / knockback arcs)
    const ad = a.state === 'dash' ? 1.55 : 1;
    const bd = focusB.state === 'dash' ? 1.55 : 1;
    let leadX = (a.vx * ad + focusB.vx * bd) * 0.075;
    let leadZ = (a.vz * ad + focusB.vz * bd) * 0.075;
    const leadL = Math.hypot(leadX, leadZ);
    const leadK = leadL > 2.9 ? 2.9 / leadL : 1;
    leadX *= leadK;
    leadZ *= leadK;

    // ---- target distance: neutral framing scaled by separation / close push / altitude ----
    let sepF: number;
    if (sep < CLOSE_SEP) {
      const t = THREE.MathUtils.clamp((CLOSE_SEP - sep) / CLOSE_PUSH_SPAN, 0, 1);
      sepF = 1 - (1 - CLOSE_PUSH_DEPTH) * smooth01(t);
    } else {
      sepF = Math.min(SEP_PULL_MAX, 1 + (sep - CLOSE_SEP) * SEP_PULL_RATE);
    }
    const airK = smooth01((maxY - AIR_FRAME_START) / (AIR_FRAME_FULL - AIR_FRAME_START));
    const gapF = 1 + Math.min(GAP_PULL_MAX, gap * GAP_PULL_RATE);
    let targetDist = frameDist * sepF * gapF * (1 + airK * AIR_PULL) * (1 + narrowK * NARROW_DIST_ADD);

    // vertical frame points: both fighters (feet + head) plus projected landing points
    let fitN = 0;
    this.fitZ[fitN] = a.z - cz; this.fitY[fitN] = a.y; fitN++;
    this.fitZ[fitN] = a.z - cz; this.fitY[fitN] = a.y + ha; fitN++;
    this.fitZ[fitN] = focusB.z - cz; this.fitY[fitN] = focusB.y; fitN++;
    this.fitZ[fitN] = focusB.z - cz; this.fitY[fitN] = focusB.y + hb; fitN++;
    let minX = Math.min(a.x, focusB.x);
    let maxX = Math.max(a.x, focusB.x);
    const landAx = this.pushLanding(a, cz, fitN);
    if (Number.isFinite(landAx)) { fitN++; if (landAx < minX) minX = landAx; if (landAx > maxX) maxX = landAx; }
    const landBx = this.pushLanding(focusB, cz, fitN);
    if (Number.isFinite(landBx)) { fitN++; if (landBx < minX) minX = landBx; if (landBx > maxX) maxX = landBx; }

    // horizontal safe framing (lets narrow windows pull back, clamped to the narrow floor framing)
    const halfTanH = Math.tan(fov * DEG * 0.5) * this.aspect;
    const needHalfW = (maxX - minX) * 0.5 * FIT_SPAN + FIT_PAD;
    const fitX = needHalfW / Math.max(0.05, halfTanH * FIT_DEPTH_K);
    targetDist = Math.max(targetDist, Math.min(fitX, narrowK > 0 ? floorDist : this.maxDistance));
    targetDist = THREE.MathUtils.clamp(targetDist, this.minDistance, this.maxDistance);

    const targetLookY = NEUTRAL_LOOK_Y + Math.max(0, avgY) * 0.72 + gap * 0.15;
    targetDist = THREE.MathUtils.clamp(this.fitVertical(targetDist, targetLookY, fov, fitN), this.minDistance, this.maxDistance);
    this.targetDistance = targetDist;

    // ---- smoothing (faster while a cue snap is recentering) ----
    const recentering = this.recenterT < this.recenterDur;
    if (recentering) this.recenterT += step;
    const recenterK = recentering ? Math.max(0, 1 - this.recenterT / this.recenterDur) : 1;
    const centerRate = recentering ? RECENTER_RATE : CENTER_RATE;
    const distRate = recentering ? RECENTER_RATE : DIST_RATE;
    const lookRate = recentering ? RECENTER_RATE : LOOK_TARGET_RATE;

    this.dist = THREE.MathUtils.clamp(
      damp(this.dist, targetDist, distRate, step),
      this.minDistance,
      this.maxDistance,
    );

    // lock-on bias low-pass: convex combination of unit-disc inputs stays within magnitude 1
    const biasK = 1 - Math.exp(-BIAS_RATE * step);
    this.biasX += (this.biasInputX - this.biasX) * biasK;
    this.biasZ += (this.biasInputZ - this.biasZ) * biasK;

    if (this.fallK > 0.01) {
      leadX += (this.fallX - cx) * 0.16 * this.fallK;
      leadZ += (this.fallZ - cz) * 0.16 * this.fallK;
    }
    const focusFade = focusK > 0.01 ? focusK * recenterK : 0;
    if (focusFade > 0.01) {
      leadX += (this.focusTarget.x - cx) * 0.24 * focusFade;
      leadZ += (this.focusTarget.z - cz) * 0.24 * focusFade;
    }
    const targetCx = cx + leadX + this.biasX * LOCK_BIAS_SHIFT;
    const targetCz = cz + leadZ + this.biasZ * LOCK_BIAS_SHIFT;
    this.center.x = damp(this.center.x, targetCx, centerRate, step);
    this.center.z = damp(this.center.z, targetCz, centerRate, step);

    this.lookY = damp(this.lookY, targetLookY, lookRate, step);

    // occlusion: a low/mid solid platform hangs between the raised camera and the fighters → lower pitch.
    // High perches (crown ~7u) are still visible from the raised camera, so they must not sink it
    // behind the southern platform corridor.
    let occ = 0;
    for (const c of platforms) {
      if (c.type !== 'box' && c.type !== 'cylinder') continue;
      const dh = c.curY - this.lookY;
      if (dh < 1.1 || dh > 5.2) continue;
      if (Math.abs(this.center.x - c.curX) < c.hw + 1.35 && Math.abs(this.center.z - c.curZ) < c.hd + 1.35) { occ = 1; break; }
    }
    this.occK += (occ - this.occK) * Math.min(1, step * 3.5);

    // A low horizon gives side-on duels scale. Smoothly crane up when the fighters
    // overlap along the viewing axis, or when a jump needs room for its landing.
    const depth = Math.abs(a.z - focusB.z);
    const stacked = smooth01((depth - 0.6) / 4) * (1 - smooth01((Math.abs(a.x - focusB.x) - 1.3) / 5));
    const lift = Math.max(stacked, 0.7 * smooth01((depth - 2) / 8), airK * 0.65);
    this.depthK = damp(this.depthK, lift, 4.7, step);
    const pitchK = this.depthK * (1 - 0.75 * this.occK);
    const yF = NEUTRAL_YF + 0.48 * pitchK + Math.min(0.13, gap * 0.029) - slamK * 0.08;
    const zF = NEUTRAL_ZF - 0.18 * pitchK - Math.min(0.06, gap * 0.012);
    const distEff = this.dist * (1 - punchK - this.fallK * 0.04 - slamK * 0.045 - this.occK * 0.05 - this.windupK * 0.055 + recoilK * 0.05);

    const h = this.lookY + distEff * yF;
    const zOff = distEff * zF;
    this.camera.position.set(this.center.x, h, this.center.z + zOff);
    this.camera.lookAt(this.center.x, this.lookY - slamK * 0.25, this.center.z - 0.35);

    // ---- trauma shake: smooth layered noise, camera offsets only ----
    if (this.trauma > 0.0005) {
      this.trauma = Math.max(0, this.trauma - step * 1.5);
    }
    const tr = this.trauma * this.trauma;
    if (tr > 0.00002) {
      const t = this.time;
      const ampK = THREE.MathUtils.clamp(this.baseDist / 14, 0.85, 1.2);
      const nx = Math.sin(t * 31.7 + 1.3) * 0.55 + Math.sin(t * 47.3 + 0.7) * 0.3 + Math.sin(t * 17.9 + 2.1) * 0.25;
      const ny = Math.sin(t * 27.1 + 4.2) * 0.55 + Math.sin(t * 53.7 + 1.9) * 0.3 + Math.sin(t * 14.3 + 0.4) * 0.25;
      const nz = Math.sin(t * 23.3 + 2.8) * 0.5 + Math.sin(t * 41.9 + 5.1) * 0.3;
      const nr = Math.sin(t * 19.7 + 0.9) * 0.6 + Math.sin(t * 37.1 + 3.3) * 0.4;
      this.camera.position.x += nx * tr * 0.55 * ampK;
      this.camera.position.y += ny * tr * 0.36 * ampK;
      this.camera.position.z += nz * tr * 0.2 * ampK;
      if (this.rollEnabled) this.camera.rotateZ(nr * tr * 0.04);
    }
  }
}
