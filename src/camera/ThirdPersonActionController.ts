/**
 * ThirdPersonActionController：过场 CG / Boss 登场 / 破韧处决 / 结局运镜控制器（右后上方越肩弹簧臂）。
 * 按 STEAM_GAP_AUDIT.md §8.8 / §9 口径：对战视角仅保留「第三人称（BattleCameraRig）」与「第一人称（FirstPersonController）」两种，
 * 本控制器默认禁用，仅限过场演出或开发预览 (?cg_tps=1) 显式触发，不参与战斗视角切换循环。
 */
import * as THREE from 'three';
import type { Fighter } from '../battle';
import { emptyInput, type InputManager, type InputState } from '../input';
import type { Collider3D } from '../maps/shared/ArenaTypes';
import { BODY_CENTER } from '../physics/VerticalMovement';
import {
  FP_SENS_DEFAULT,
  clampFpSens,
  fpAimTargetAngle,
  fpMoveVector,
  fpRelativeBearing,
  fpScreenEdgeAngle,
  wrapAngle,
} from './FirstPersonController';

export const TPS_FOV = 64;
export const TPS_PIVOT_HEIGHT = 1.65;
export const TPS_RIGHT_OFFSET = 0.95;
export const TPS_ARM_LENGTH = 4.8;
export const TPS_MIN_ARM = 1.2;
export const TPS_PITCH_MIN = -0.85;
export const TPS_PITCH_MAX = 0.95;

export interface ShoulderPose {
  pivot: { x: number; y: number; z: number };
  eye: { x: number; y: number; z: number };
  lookAt: { x: number; y: number; z: number };
  armLength: number;
}

/** Clamp TPS pitch to avoid gimbal flip or extreme floor clipping. */
export function clampTpsPitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return 0;
  return Math.max(TPS_PITCH_MIN, Math.min(TPS_PITCH_MAX, pitch));
}

/** Camera-relative WASD move vector (shared convention with FirstPersonController). */
export function computeTpsMoveVector(yaw: number, mx: number, mz: number): { x: number; z: number } {
  return fpMoveVector(yaw, mx, mz);
}

/** Ray-vs-AABB slab intersection distance in [0, 1] along segment A -> B. */
function segmentAabbHitFraction(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  minX: number, maxX: number,
  minY: number, maxY: number,
  minZ: number, maxZ: number,
): number | null {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  const axes: [number, number, number, number][] = [
    [ax, dx, minX, maxX],
    [ay, dy, minY, maxY],
    [az, dz, minZ, maxZ],
  ];
  for (const [o, d, bMin, bMax] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < bMin || o > bMax) return null;
    } else {
      let t1 = (bMin - o) / d;
      let t2 = (bMax - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }
  return tMin >= 0 && tMin <= 1 ? tMin : null;
}

/**
 * Spring-arm collision check against solid/walkable colliders so the camera
 * pulls inward smoothly instead of clipping inside walls or platforms.
 */
export function resolveSpringArmDistance(
  pivot: { x: number; y: number; z: number },
  desiredEye: { x: number; y: number; z: number },
  colliders: readonly Collider3D[],
  minDist = TPS_MIN_ARM,
  maxArm = TPS_ARM_LENGTH,
): number {
  const vx = desiredEye.x - pivot.x;
  const vy = desiredEye.y - pivot.y;
  const vz = desiredEye.z - pivot.z;
  const fullDist = Math.hypot(vx, vy, vz);
  if (fullDist < 1e-4) return minDist;

  let bestFrac = 1;
  const pad = 0.22;
  for (const c of colliders) {
    if (c.type === 'one_way' || c.type === 'top_surface') continue;
    const minX = c.curX - c.hw - pad;
    const maxX = c.curX + c.hw + pad;
    const maxY = c.curY + pad;
    const minY = c.curY - Math.max(0.4, c.height) - pad;
    const minZ = c.curZ - c.hd - pad;
    const maxZ = c.curZ + c.hd + pad;
    const frac = segmentAabbHitFraction(
      pivot.x, pivot.y, pivot.z,
      desiredEye.x, desiredEye.y, desiredEye.z,
      minX, maxX, minY, maxY, minZ, maxZ,
    );
    if (frac !== null && frac < bestFrac) {
      bestFrac = Math.max(0, frac - 0.06);
    }
  }

  const clamped = Math.max(minDist, Math.min(maxArm, fullDist * bestFrac));
  return clamped;
}

/** Compute over-the-shoulder camera pose with spring-arm pullback and floor guard. */
export function computeShoulderPose(
  owner: { x: number; y: number; z: number },
  yaw: number,
  pitch: number,
  colliders: readonly Collider3D[] = [],
  opts: {
    rightOffset?: number;
    armLength?: number;
    pivotHeight?: number;
    minArm?: number;
    lookAhead?: number;
  } = {},
): ShoulderPose {
  const rightOffset = opts.rightOffset ?? TPS_RIGHT_OFFSET;
  const armLength = opts.armLength ?? TPS_ARM_LENGTH;
  const pivotHeight = opts.pivotHeight ?? TPS_PIVOT_HEIGHT;
  const minArm = opts.minArm ?? TPS_MIN_ARM;
  const lookAhead = opts.lookAhead ?? 10;

  const p = clampTpsPitch(pitch);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const fwdX = Math.sin(yaw) * cp;
  const fwdY = sp;
  const fwdZ = Math.cos(yaw) * cp;

  // Right vector in XZ plane (matches fpMoveVector convention: right = (-cos(yaw), sin(yaw)))
  const rightX = -Math.cos(yaw);
  const rightZ = Math.sin(yaw);

  const pivot = {
    x: owner.x + rightX * rightOffset * 0.45,
    y: owner.y + pivotHeight,
    z: owner.z + rightZ * rightOffset * 0.45,
  };

  const desiredEye = {
    x: pivot.x - fwdX * armLength + rightX * (rightOffset * 0.55),
    y: Math.max(0.45, pivot.y - fwdY * armLength + 0.32),
    z: pivot.z - fwdZ * armLength + rightZ * (rightOffset * 0.55),
  };

  const actualArm = resolveSpringArmDistance(pivot, desiredEye, colliders, minArm, armLength);
  const scale = actualArm / Math.max(1e-4, Math.hypot(
    desiredEye.x - pivot.x,
    desiredEye.y - pivot.y,
    desiredEye.z - pivot.z,
  ));

  const eye = {
    x: pivot.x + (desiredEye.x - pivot.x) * scale,
    y: Math.max(0.45, pivot.y + (desiredEye.y - pivot.y) * scale),
    z: pivot.z + (desiredEye.z - pivot.z) * scale,
  };

  const lookAt = {
    x: pivot.x + fwdX * lookAhead,
    y: pivot.y + fwdY * lookAhead,
    z: pivot.z + fwdZ * lookAhead,
  };

  return { pivot, eye, lookAt, armLength: actualArm };
}

export interface ThirdPersonControllerDeps {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  input: InputManager;
  isActive: () => boolean;
  isBattleState: () => boolean;
  onPointerUnlockInBattle?: () => void;
  onToast?: (msg: string) => void;
}

export class ThirdPersonActionController {
  // M1-05: Combat uses ONLY BattleCameraRig (3rd-person) and FirstPersonController (1st-person).
  // Over-the-shoulder remains disabled in combat and reserved for CG/cutscene choreography.
  enabled = (() => {
    const qs = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    return qs?.get('cg_tps') === '1';
  })();
  yaw = 0;
  pitch = -0.14;
  sens = FP_SENS_DEFAULT;
  lockedTargetId = -1;

  private currentArm = TPS_ARM_LENGTH;
  private manualLookT = 0;
  private wasActive = false;

  constructor(private deps: ThirdPersonControllerDeps) {
    this.sens = this.loadSens();

    window.addEventListener('mousemove', (e) => {
      if (!this.deps.isActive() || document.pointerLockElement !== this.deps.canvas) return;
      const dx = e.movementX * this.sens;
      const dy = e.movementY * this.sens;
      this.yaw = wrapAngle(this.yaw - dx);
      this.pitch = clampTpsPitch(this.pitch - dy);
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) {
        this.manualLookT = 0.28;
      }
    });
  }

  private loadSens(): number {
    try {
      const raw = window.localStorage.getItem('vanta_fp_sens_v1');
      if (raw) return clampFpSens(Number(raw));
    } catch { /* ignore */ }
    return FP_SENS_DEFAULT;
  }

  /** Apply right-stick or synthetic angular delta (used by GamepadAdapter). */
  applyLookDelta(dYaw: number, dPitch: number): void {
    this.yaw = wrapAngle(this.yaw - dYaw);
    this.pitch = clampTpsPitch(this.pitch - dPitch);
    if (Math.abs(dYaw) + Math.abs(dPitch) > 1e-4) this.manualLookT = 0.24;
  }

  faceTarget(own: Fighter, foe?: Fighter): void {
    if (foe && foe.alive) {
      const a = fpAimTargetAngle(own.x, own.y + TPS_PIVOT_HEIGHT, own.z, foe.x, foe.y + BODY_CENTER, foe.z);
      this.yaw = a.yaw;
      this.pitch = clampTpsPitch(a.pitch * 0.5 - 0.12);
    } else {
      this.yaw = own.yaw;
      this.pitch = -0.14;
    }
    this.currentArm = TPS_ARM_LENGTH;
  }

  requestLock(): void {
    try {
      const p = this.deps.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => { /* ignore */ });
    } catch { /* ignore */ }
  }

  exitLock(): void {
    if (document.pointerLockElement === this.deps.canvas) document.exitPointerLock();
  }

  /** Build camera-relative InputState for the player in TPS over-the-shoulder mode. */
  buildInput(own: Fighter, foes: readonly Fighter[] | Fighter | undefined): InputState {
    const inp = emptyInput();
    const mv = this.deps.input.p1Move();
    const worldMv = computeTpsMoveVector(this.yaw, mv.x, mv.z);
    inp.mx = worldMv.x;
    inp.mz = worldMv.z;

    const b = this.deps.input.p1Buttons();
    inp.basic = b.basic; inp.basicPress = b.basicPress; inp.guard = b.guard;
    inp.dash = b.dash; inp.q = b.q; inp.e = b.e; inp.r = b.r;
    inp.jump = b.jump; inp.jumpHeld = b.jumpHeld;
    inp.down = b.down;
    inp.quickFall = b.quickFall;
    inp.interact = b.interact; inp.overdrive = b.overdrive; inp.lockTarget = b.lockTarget;

    const list: readonly Fighter[] = Array.isArray(foes) ? foes : foes ? [foes] : [];
    const target = this.pickTarget(own, list);
    const eyeY = own.y + TPS_PIVOT_HEIGHT;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dy = sp, dz = Math.cos(this.yaw) * cp;

    let got = false;
    if (target && target.alive) {
      const chestY = target.y + BODY_CENTER;
      const vx = target.x - own.x, vy = chestY - eyeY, vz = target.z - own.z;
      const L = Math.max(0.01, Math.hypot(vx, vy, vz));
      const dot = (vx * dx + vy * dy + vz * dz) / L;
      const cosCone = Math.cos(Math.min(0.5, Math.atan(1.65 / Math.max(1, L)) + 0.08));
      const inCone = L < 36 && dot > cosCone;
      if (b.lockTarget || inCone) {
        const lead = (own.mech === 'cannon' || own.mech === 'falcon') ? 0.16 : 0.06;
        inp.aimX = target.x + target.vx * lead;
        inp.aimZ = target.z + target.vz * lead;
        inp.aimY = chestY;
        got = true;
      }
    }
    if (!got) {
      const reach = 10;
      inp.aimX = own.x + dx * reach;
      inp.aimY = eyeY + dy * reach;
      inp.aimZ = own.z + dz * reach;
    }
    return inp;
  }

  private pickTarget(own: Fighter, foes: readonly Fighter[]): Fighter | undefined {
    const ownTeam = (own as { team?: number }).team ?? (own.idx === 0 ? 0 : 1);
    const living = foes.filter((f) => {
      const fTeam = (f as { team?: number }).team ?? (f.idx === 0 ? 0 : 1);
      return f.alive && fTeam !== ownTeam;
    });
    if (!living.length) return undefined;
    if (this.lockedTargetId >= 0) {
      const found = living.find((f) => ((f as { id?: number }).id ?? f.idx) === this.lockedTargetId);
      if (found) return found;
    }
    let best = living[0];
    let bestD = Infinity;
    for (const f of living) {
      const d = Math.hypot(f.x - own.x, f.z - own.z);
      if (d < bestD) { bestD = d; best = f; }
    }
    return best;
  }

  updateCamera(
    dt: number,
    clockTime: number,
    own: Fighter,
    foes: readonly Fighter[] | Fighter | undefined,
    colliders: readonly Collider3D[],
    trauma: number,
  ): number {
    const active = this.deps.isActive();
    const list: readonly Fighter[] = Array.isArray(foes) ? foes : foes ? [foes] : [];
    const target = this.pickTarget(own, list);

    if (active && !this.wasActive) {
      this.faceTarget(own, target);
    }
    this.wasActive = active;
    if (!active) return trauma;

    if (this.manualLookT > 0) this.manualLookT = Math.max(0, this.manualLookT - dt);
    if (this.deps.input.lockOn && target && target.alive && own.alive) {
      const aim = fpAimTargetAngle(own.x, own.y + TPS_PIVOT_HEIGHT, own.z, target.x, target.y + BODY_CENTER, target.z);
      const trackRate = this.manualLookT > 0 ? 3.2 : 9.5;
      const k = 1 - Math.exp(-dt * trackRate);
      this.yaw = wrapAngle(this.yaw + wrapAngle(aim.yaw - this.yaw) * k);
      this.pitch = clampTpsPitch(this.pitch + (aim.pitch * 0.75 - 0.1 - this.pitch) * k);
    }

    const pose = computeShoulderPose(own, this.yaw, this.pitch, colliders);
    const armRate = pose.armLength < this.currentArm ? 18 : 7;
    this.currentArm += (pose.armLength - this.currentArm) * (1 - Math.exp(-dt * armRate));

    const cam = this.deps.camera;
    const ratio = this.currentArm / Math.max(0.01, pose.armLength);
    const eyeX = pose.pivot.x + (pose.eye.x - pose.pivot.x) * ratio;
    const eyeY = Math.max(0.45, pose.pivot.y + (pose.eye.y - pose.pivot.y) * ratio);
    const eyeZ = pose.pivot.z + (pose.eye.z - pose.pivot.z) * ratio;

    cam.position.set(eyeX, eyeY, eyeZ);
    cam.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);

    const nextTrauma = trauma > 0.0005 ? Math.max(0, trauma - dt * 1.5) : 0;
    const tr = nextTrauma * nextTrauma;
    if (tr > 0.00002) {
      cam.position.y += Math.sin(clockTime * 31.7 + 1.3) * tr * 0.24;
      cam.rotateZ(Math.sin(clockTime * 19.7 + 0.9) * tr * 0.025);
    }

    const wantFov = own.state === 'dash' ? TPS_FOV + 6 : TPS_FOV;
    if (Math.abs(cam.fov - wantFov) > 0.05) {
      cam.fov += (wantFov - cam.fov) * (1 - Math.exp(-dt * 10));
      cam.updateProjectionMatrix();
    }
    return nextTrauma;
  }

  hitEdgeAngle(dirX: number, dirZ: number): number {
    return fpScreenEdgeAngle(this.yaw, -dirX, -dirZ);
  }

  relativeBearing(dx: number, dz: number): number {
    return fpRelativeBearing(this.yaw, dx, dz);
  }
}
