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

/** Widest comfortable aspect (16:10); below this the camera widens FOV and pulls back. */
const WIDE_ASPECT = 1.6;
const NARROW_SPAN = 0.7;
const BASE_FOV = 46;
const NARROW_FOV_ADD = 10;
const NARROW_DIST_ADD = 0.20;

/**
 * Battle camera rig: oblique top-down follow tuned for the arena scale
 * (lava r≈19–21, rectangular hw≈20–22 / hd≈12–14). It keeps the mechs readable at ~46° FOV,
 * smoothly rises with fighter altitude, pulls back on large height gaps / separations
 * (bigger pull cap for the larger stages), lowers its pitch and pulls in slightly when a
 * platform occludes the fighters, widens FOV + distance on narrow windows (aspect < 1.6),
 * leads fast movement, and adds a restrained trauma-based shake (smooth noise, decaying, plus
 * optional roll) with short punch-in / push-down envelopes for landings, slams, parries and finishers.
 * Purely cosmetic: never feeds back into the authoritative simulation.
 */
export class BattleCameraRig {
  readonly center = new THREE.Vector3();
  dist = 14.5;
  lookY = 0.85;
  /** current window aspect used for FOV / distance compensation */
  aspect = 16 / 9;
  private baseDist = 14.5;
  private distMul = 1;
  private occK = 0;

  /** 0..1 trauma accumulator; actual shake scales with trauma². */
  trauma = 0;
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

  private prevGrounded: [boolean, boolean] = [true, true];
  private airborne: [boolean, boolean] = [false, false];
  private fallSpeed: [number, number] = [0, 0];

  constructor(private camera: THREE.PerspectiveCamera) {
    const a = camera.aspect;
    this.aspect = a > 0.1 && Number.isFinite(a) ? a : 16 / 9;
    this.applyFov();
  }

  /**
   * Configure for a map bound radius. The camera frames the fighters first and only uses
   * map size as a loose upper bound: r≈20 → base ≈ 12.5 (≈31% closer than the old 16.4),
   * so mechs read larger on screen; separation / altitude still pull back when needed.
   */
  setMap(boundsRadius: number): void {
    const r = Number.isFinite(boundsRadius) ? boundsRadius : 20;
    this.baseDist = THREE.MathUtils.clamp(8.2 + (r - 12) * 0.54, 8.8, 17.2);
    this.reset();
  }

  /**
   * Set the viewport aspect (main.ts onResize). Expands FOV from 46° up to 56° and pulls the
   * camera back up to +20% as the window narrows below 1.6:1 (capped, never unbounded). If
   * main.ts never calls this, update() detects `camera.aspect` changes as a fallback.
   */
  setAspect(aspect: number): void {
    if (!(aspect > 0.1) || !Number.isFinite(aspect)) return;
    if (Math.abs(aspect - this.aspect) < 0.0005) return;
    this.aspect = aspect;
    this.applyFov();
  }

  private applyFov(): void {
    const narrowK = THREE.MathUtils.clamp((WIDE_ASPECT - this.aspect) / NARROW_SPAN, 0, 1);
    this.distMul = 1 + narrowK * NARROW_DIST_ADD;
    const fov = BASE_FOV + narrowK * NARROW_FOV_ADD;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Toggle cinematic camera roll (settings: 镜头旋转). */
  setRoll(on: boolean): void {
    this.rollEnabled = on;
  }

  reset(): void {
    this.center.set(0, 0, 0);
    this.dist = this.baseDist * this.distMul;
    this.lookY = 0.85;
    this.occK = 0;
    this.trauma = 0;
    this.punch = emptyEnv();
    this.slam = emptyEnv();
    this.recoilEnv = emptyEnv();
    this.windupK = 0;
    this.focus = emptyEnv();
    this.fallK = 0;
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
    if (magnitude <= 0.001) return;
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

  update(dt: number, a: CameraFighterView, b: CameraFighterView, platforms: Collider3D[], _legacyShake = 0): void {
    this.time += dt;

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
    this.fallK += ((fallingAtk ? 1 : 0) - this.fallK) * Math.min(1, dt * 5);
    // attack / skill windup: slight push-in so the startup pose and weapon direction read clearly
    let windup = 0;
    for (const f of views) {
      if ((f.state === 'attack' || f.state === 'skill') && (f.stateT ?? 0) >= 0 && (f.stateT ?? 0) < 0.22) {
        windup = Math.max(windup, 1 - (f.stateT ?? 0) / 0.22);
      }
    }
    this.windupK += ((windup > 0 ? windup : 0) - this.windupK) * Math.min(1, dt * 9);
    advanceEnv(this.punch, dt);
    advanceEnv(this.slam, dt);
    advanceEnv(this.recoilEnv, dt);
    advanceEnv(this.focus, dt);
    const punchK = this.punch.amp * envValue(this.punch);
    const slamK = this.slam.amp * envValue(this.slam);
    const recoilK = this.recoilEnv.amp * envValue(this.recoilEnv);
    const focusK = this.focus.amp * envValue(this.focus);

    const cx = (a.x + b.x) * 0.5;
    const cz = (a.z + b.z) * 0.5;
    const sep = Math.hypot(a.x - b.x, a.z - b.z);
    const avgY = (a.y + b.y) * 0.5;
    const maxY = Math.max(a.y, b.y);
    const gap = Math.abs(a.y - b.y);

    // lead: bias the focus toward fast horizontal movement (dashes / knockback arcs)
    const ad = a.state === 'dash' ? 1.55 : 1;
    const bd = b.state === 'dash' ? 1.55 : 1;
    let leadX = (a.vx * ad + b.vx * bd) * 0.075;
    let leadZ = (a.vz * ad + b.vz * bd) * 0.075;
    const leadL = Math.hypot(leadX, leadZ);
    const leadK = leadL > 2.9 ? 2.9 / leadL : 1;
    leadX *= leadK;
    leadZ *= leadK;

    // dynamic pull-back: base (map scale × narrow-window compensation) + separation / altitude / gap
    const base = this.baseDist * this.distMul;
    const maxPull = Math.max(10, this.baseDist * 0.8);
    const rawPull = sep * 0.34 + Math.max(0, maxY - 0.4) * 0.30 + gap * 0.42;
    const targetDist = THREE.MathUtils.clamp(base + rawPull, base, base + maxPull);
    // fast recovery (≈0.5 s) back to the fighter-first framing once the fighters close in again
    this.dist += (targetDist - this.dist) * Math.min(1, dt * 4.2);
    const k = Math.min(1, dt * 5);
    if (this.fallK > 0.01) {
      leadX += (this.fallX - cx) * 0.16 * this.fallK;
      leadZ += (this.fallZ - cz) * 0.16 * this.fallK;
    }
    if (focusK > 0.01) {
      leadX += (this.focusTarget.x - cx) * 0.24 * focusK;
      leadZ += (this.focusTarget.z - cz) * 0.24 * focusK;
    }
    this.center.x += (cx * 0.8 + leadX - this.center.x) * k;
    this.center.z += (cz * 0.8 + leadZ - this.center.z) * k;

    const targetLookY = 0.85 + Math.max(0, avgY) * 0.72 + gap * 0.15;
    this.lookY += (targetLookY - this.lookY) * Math.min(1, dt * 4.2);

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
    this.occK += (occ - this.occK) * Math.min(1, dt * 3.5);

    // bigger height gap → steeper pitch; slam → momentary downward push; occlusion → lower pitch & pull in
    const yF = THREE.MathUtils.lerp(0.68, 0.3, this.occK) + Math.min(0.16, gap * 0.034) - slamK * 0.11;
    const zF = THREE.MathUtils.lerp(0.86, 1.06, this.occK) - Math.min(0.09, gap * 0.018);
    const distEff = this.dist * (1 - punchK - this.fallK * 0.04 - slamK * 0.045 - this.occK * 0.05 - this.windupK * 0.055 + recoilK * 0.05);

    const h = this.lookY + distEff * yF;
    const zOff = distEff * zF;
    this.camera.position.set(this.center.x, h, this.center.z + zOff);
    this.camera.lookAt(this.center.x, this.lookY - slamK * 0.25, this.center.z - 0.35);

    // ---- trauma shake: smooth layered noise, camera offsets only ----
    if (this.trauma > 0.0005) {
      this.trauma = Math.max(0, this.trauma - dt * 1.5);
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
