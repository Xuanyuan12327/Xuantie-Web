import { applyMechSkinPreset } from '../art/mechs/SkinPresets';
/**
 * FirstPersonController：第一人称机甲战斗完整控制器（视角 / 锁定追踪 / 输入 / 战术准星 / 离屏雷达 / Viewmodel）。
 * 纯前端与表现层，输入仍通过标准 InputState 进入 Battle 模拟，不影响联机与回放确定性。
 */
import * as THREE from 'three';
import type { MechId } from '../config';
import type { Fighter } from '../battle';
import { MechRig } from '../models';
import { emptyInput, type InputManager, type InputState } from '../input';
import { BODY_CENTER } from '../physics/VerticalMovement';
import type { Quality } from '../ui';

export const FP_FOV = 76;
export const FP_EYE_H = 1.56;
export const FP_SENS_DEFAULT = 0.0022;
export const FP_SENS_MIN = 0.0006;
export const FP_SENS_MAX = 0.006;
export const FP_PITCH_LIMIT = 1.15;
const FP_SENS_STORAGE_KEY = 'vanta_fp_sens_v1';

// ---- Pure math helpers (exported for unit tests) ----

/** Wrap any angle in radians into [-PI, PI]. */
export function wrapAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Clamp mouse sensitivity to a safe playable range. */
export function clampFpSens(s: number): number {
  if (!Number.isFinite(s)) return FP_SENS_DEFAULT;
  return Math.max(FP_SENS_MIN, Math.min(FP_SENS_MAX, s));
}

/**
 * Convert camera-relative WASD move (`mx`: -1 left..+1 right, `mz`: -1 forward..+1 back)
 * into world-space XZ movement given `yaw` (where forward = (sin(yaw), cos(yaw))).
 */
export function fpMoveVector(yaw: number, mx: number, mz: number): { x: number; z: number } {
  const fw = -mz;
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  return {
    x: sy * fw - cy * mx,
    z: cy * fw + sy * mx,
  };
}

/**
 * Horizontal bearing of world vector (vx, vz) relative to camera `yaw`:
 * 0 = straight ahead, +PI/2 = right, -PI/2 = left, ±PI = directly behind.
 */
export function fpRelativeBearing(yaw: number, vx: number, vz: number): number {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const dotFwd = vx * sy + vz * cy;
  const dotRight = vx * (-cy) + vz * sy;
  return Math.atan2(dotRight, dotFwd);
}

/**
 * Convert a world-space direction (from player toward target/attacker) into the screen-edge angle
 * expected by CombatFeed.hitDir (0 = right, +PI/2 = down, -PI/2 = up, ±PI = left).
 */
export function fpScreenEdgeAngle(yaw: number, vx: number, vz: number): number {
  return wrapAngle(fpRelativeBearing(yaw, vx, vz) - Math.PI / 2);
}

/** Compute desired yaw, pitch, and 3D distance from eye to target point. */
export function fpAimTargetAngle(
  fromX: number, fromY: number, fromZ: number,
  toX: number, toY: number, toZ: number,
): { yaw: number; pitch: number; dist: number } {
  const vx = toX - fromX;
  const vy = toY - fromY;
  const vz = toZ - fromZ;
  const horiz = Math.hypot(vx, vz);
  const dist = Math.hypot(horiz, vy);
  const yaw = horiz > 1e-4 ? Math.atan2(vx, vz) : 0;
  const pitch = Math.max(-FP_PITCH_LIMIT, Math.min(FP_PITCH_LIMIT, Math.atan2(vy, Math.max(0.01, horiz))));
  return { yaw, pitch, dist };
}

// ---- Cockpit viewmodel constants ----

interface FpViewmodel {
  mech: MechId;
  rig: MechRig;
  root: THREE.Group;
  pivotR: THREE.Group;
  pivotL: THREE.Group;
  upR: THREE.Object3D; loR: THREE.Object3D;
  upL: THREE.Object3D; loL: THREE.Object3D;
  /** rest pose: [x, y, z, elbowX] */
  bR: [number, number, number, number];
  bL: [number, number, number, number];
  px: number; py: number; pz: number;
  lx: number; ly: number; lz: number;
  tiltR: number; yawR: number; rollR: number;
  tiltL: number; yawL: number; rollL: number;
}

const FP_REST: Record<MechId, { armR: [number, number, number]; elbowR: number; armL: [number, number, number]; elbowL: number }> = {
  blade: { armR: [-0.95, 0.2, -0.12], elbowR: 0.55, armL: [-0.8, -0.18, 0.14], elbowL: 0.55 },
  cannon: { armR: [-0.95, 0.16, -0.05], elbowR: 0.5, armL: [-0.78, -0.14, 0.08], elbowL: 0.5 },
  tank: { armR: [-0.92, 0.16, -0.08], elbowR: 0.6, armL: [-0.95, -0.22, 0.4], elbowL: 0.55 },
  dash: { armR: [-0.9, 0.2, -0.14], elbowR: 0.55, armL: [-0.82, -0.2, 0.14], elbowL: 0.5 },
  falcon: { armR: [-0.95, 0.16, -0.05], elbowR: 0.5, armL: [-0.78, -0.14, 0.08], elbowL: 0.5 },
  anvil: { armR: [-0.92, 0.16, -0.08], elbowR: 0.6, armL: [-0.95, -0.22, 0.4], elbowL: 0.55 },
  wolf: { armR: [-0.9, 0.2, -0.14], elbowR: 0.55, armL: [-0.82, -0.2, 0.14], elbowL: 0.5 },
};

const FP_PIVOT: Record<MechId, { tR: number; yR: number; rR: number; tL: number; yL: number; rL: number }> = {
  blade: { tR: 0.58, yR: 0.92, rR: -0.24, tL: 0.45, yL: -0.35, rL: 0.2 },
  cannon: { tR: 0.32, yR: 0.42, rR: -0.05, tL: 0.45, yL: -0.35, rL: 0.2 },
  tank: { tR: 0.5, yR: 0.66, rR: -0.12, tL: 0.42, yL: -0.18, rL: 0.12 },
  dash: { tR: 0.55, yR: 0.78, rR: -0.15, tL: 0.45, yL: -0.38, rL: 0.15 },
  falcon: { tR: 0.32, yR: 0.42, rR: -0.05, tL: 0.45, yL: -0.35, rL: 0.2 },
  anvil: { tR: 0.5, yR: 0.66, rR: -0.12, tL: 0.42, yL: -0.18, rL: 0.12 },
  wolf: { tR: 0.55, yR: 0.78, rR: -0.15, tL: 0.45, yL: -0.38, rL: 0.15 },
};

const FP_VM_LAYOUT = { scale: 0.5, px: 0.5, py: -0.42, pz: -0.5, gap: 0.95 };

const FP_LEFT: Partial<Record<MechId, { x: number; y: number; z: number }>> = {
  tank: { x: -1.15, y: -0.8, z: -1.1 },
};

export interface FirstPersonDeps {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: InputManager;
  getQuality: () => Quality;
  isActive: () => boolean;
  isBattleState: () => boolean;
  onPointerUnlockInBattle?: () => void;
  onToast?: (msg: string) => void;
}

export class FirstPersonController {
  enabled = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('fp') === '1';
  yaw = 0;
  pitch = 0;
  sens = FP_SENS_DEFAULT;
  private sensScale = 1.0;
  private baseFov = FP_FOV;
  private invertY = false;

  private readonly deps: FirstPersonDeps;
  private vm: FpViewmodel | null = null;
  private wasActive = false;

  // Dynamics & feedback
  private vmPhase = 0;
  private vmRecoil = 0;
  private vmSwayYaw = 0;
  private vmSwayPitch = 0;
  private hitT = 0;
  private hitKind: 'hit' | 'crit' | 'block' | 'parry' = 'hit';
  private slashT = 0;
  private slashSide = 1;
  private kickFwd = 0;
  private kickRoll = 0;
  private kickPitch = 0;
  private kickFov = 0;
  private swingSide = 1;
  private strafeRoll = 0;
  private dashFov = 0;
  private landDip = 0;
  private spread = 0;
  private prevGrounded = true;
  private prevVy = 0;
  private manualLookT = 0;
  private targetInSight = false;
  private targetInMeleeRange = false;
  private targetDist = 0;
  private prevCombat = '';
  private prevCombo = -1;
  private prevMove = -1;
  private prevCast = -1;
  private prevStage = -1;

  // DOM layers
  private readonly gateEl: HTMLDivElement;
  private readonly sensValEl: HTMLElement;
  private readonly crossEl: HTMLDivElement;
  private readonly crossDistEl: HTMLElement;
  private readonly guardArcEl: HTMLElement;
  private readonly ammoPipsEl: HTMLElement;
  private readonly ammoTxtEl: HTMLElement;
  private ammoCap = -1;
  private readonly hitEl: HTMLDivElement;
  private readonly slashEl: HTMLDivElement;
  private readonly radarEl: HTMLDivElement;
  private readonly radarDistEl: HTMLElement;
  private readonly statusEl: HTMLDivElement;

  constructor(deps: FirstPersonDeps) {
    this.deps = deps;
    this.sens = this.loadSens();

    // Pointer-lock gate overlay
    this.gateEl = document.createElement('div');
    this.gateEl.id = 'fp-gate';
    this.gateEl.innerHTML = `
      <div class="fp-gate-box">
        <b>第一人称战斗模式</b>
        <span class="fp-gate-cta">点击画面锁定鼠标继续战斗</span>
        <div class="fp-gate-keys">
          <span><kbd>V</kbd> 切换俯视</span>
          <span><kbd>T</kbd> / 中键 锁定追踪</span>
          <span><kbd>Ctrl</kbd> 快落/下砸</span>
          <span><kbd>Esc</kbd> 解锁鼠标</span>
        </div>
        <div class="fp-gate-sens">
          <span>鼠标灵敏度</span>
          <button type="button" data-act="dec" title="降低灵敏度 ([)">−</button>
          <em class="fp-sens-val"></em>
          <button type="button" data-act="inc" title="提高灵敏度 (])">+</button>
          <span class="fp-gate-hint">战斗中可用 <kbd>[</kbd> <kbd>]</kbd> 微调</span>
        </div>
      </div>`;
    document.body.appendChild(this.gateEl);
    this.sensValEl = this.gateEl.querySelector('.fp-sens-val')!;
    this.refreshSensLabel();

    this.gateEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-act]');
      if (btn) {
        e.stopPropagation();
        this.adjustSens(btn.dataset.act === 'inc' ? 1 : -1);
        return;
      }
      if (!this.deps.isActive()) return;
      this.requestLock();
    });

    // Dynamic tactical crosshair
    this.crossEl = document.createElement('div');
    this.crossEl.id = 'fp-crosshair';
    this.crossEl.innerHTML = `
      <i class="fp-t"></i><i class="fp-b"></i><i class="fp-l"></i><i class="fp-r"></i>
      <span class="fp-dot"></span>
      <span class="fp-melee-arc"></span>
      <span class="fp-lock-box"><i></i><i></i><i></i><i></i></span>
      <span class="fp-guard-arc"></span>
      <span class="fp-cross-dist"></span>
      <div class="fp-ammo-bar"><span class="fp-ammo-pips"></span><span class="fp-ammo-txt"></span></div>`;
    document.body.appendChild(this.crossEl);
    this.crossDistEl = this.crossEl.querySelector('.fp-cross-dist')!;
    this.guardArcEl = this.crossEl.querySelector('.fp-guard-arc')!;
    this.ammoPipsEl = this.crossEl.querySelector('.fp-ammo-pips')!;
    this.ammoTxtEl = this.crossEl.querySelector('.fp-ammo-txt')!;

    // Hit confirm X-marker
    this.hitEl = document.createElement('div');
    this.hitEl.id = 'fp-hitmark';
    this.hitEl.innerHTML = '<i></i><i></i><i></i><i></i>';
    document.body.appendChild(this.hitEl);

    // Melee slash arc flash
    this.slashEl = document.createElement('div');
    this.slashEl.id = 'fp-slash';
    document.body.appendChild(this.slashEl);

    // Off-screen enemy directional radar chevron
    this.radarEl = document.createElement('div');
    this.radarEl.id = 'fp-offscreen';
    this.radarEl.innerHTML = '<div class="fp-radar-arrow"></div><span class="fp-radar-dist"></span>';
    document.body.appendChild(this.radarEl);
    this.radarDistEl = this.radarEl.querySelector('.fp-radar-dist')!;

    // Subtle status pill (lock-on / melee range)
    this.statusEl = document.createElement('div');
    this.statusEl.id = 'fp-status';
    document.body.appendChild(this.statusEl);

    // Pointer-lock mouse look
    window.addEventListener('mousemove', (e) => {
      if (!this.deps.isActive() || document.pointerLockElement !== this.deps.canvas) return;
      const dx = e.movementX * this.sens * this.sensScale;
      const dy = e.movementY * this.sens * this.sensScale * (this.invertY ? -1 : 1);
      this.yaw = wrapAngle(this.yaw - dx);
      this.pitch = Math.max(-FP_PITCH_LIMIT, Math.min(FP_PITCH_LIMIT, this.pitch - dy));
      // Weapon inertia sway follows mouse velocity
      this.vmSwayYaw = THREE.MathUtils.clamp(this.vmSwayYaw + dx * 0.55, -0.14, 0.14);
      this.vmSwayPitch = THREE.MathUtils.clamp(this.vmSwayPitch + dy * 0.45, -0.1, 0.1);
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) {
        this.manualLookT = 0.28;
      }
    });

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.deps.canvas) {
        this.deps.input.clearTransient();
        if (this.deps.isActive() && this.deps.isBattleState()) {
          this.deps.onPointerUnlockInBattle?.();
        }
      }
    });
  }

  private loadSens(): number {
    try {
      const raw = window.localStorage.getItem(FP_SENS_STORAGE_KEY);
      if (raw) return clampFpSens(Number(raw));
    } catch { /* ignore */ }
    return FP_SENS_DEFAULT;
  }

  setFov(fovDeg: number): void {
    this.baseFov = THREE.MathUtils.clamp(Number.isFinite(fovDeg) ? fovDeg : FP_FOV, 60, 95);
  }

  setSensScale(scale: number): void {
    this.sensScale = THREE.MathUtils.clamp(Number.isFinite(scale) ? scale : 1, 0.4, 2.5);
  }

  setInvertY(on: boolean): void {
    this.invertY = Boolean(on);
  }

  private saveSens(): void {
    try { window.localStorage.setItem(FP_SENS_STORAGE_KEY, String(this.sens)); } catch { /* ignore */ }
  }

  private refreshSensLabel(): void {
    const pct = Math.round((this.sens / FP_SENS_DEFAULT) * 100);
    this.sensValEl.textContent = `${pct}%`;
  }

  /** Step sensitivity up (+1) or down (-1) by 15%. */
  adjustSens(dir: 1 | -1): void {
    const step = FP_SENS_DEFAULT * 0.15;
    this.sens = clampFpSens(this.sens + dir * step);
    this.saveSens();
    this.refreshSensLabel();
    const pct = Math.round((this.sens / FP_SENS_DEFAULT) * 100);
    this.deps.onToast?.(`第一人称鼠标灵敏度：${pct}%`);
  }

  requestLock(): void {
    const fail = (err?: unknown): void => { if (import.meta.env.DEV) console.warn('[fp] pointer lock failed', err); };
    try {
      const p = this.deps.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(fail);
    } catch (e) { fail(e); }
  }

  exitLock(): void {
    if (document.pointerLockElement === this.deps.canvas) document.exitPointerLock();
  }

  /** Toggle first-person mode; aligns yaw to fighter or foe when entering. */
  toggle(own?: Fighter, foe?: Fighter): void {
    this.enabled = !this.enabled;
    if (this.enabled && own) {
      this.faceTarget(own, foe);
      this.resetKicks();
      this.deps.onToast?.('第一人称模式：点击锁定鼠标 · T/中键锁定追踪 · V 切回俯视');
    } else {
      this.exitLock();
    }
  }

  /** Align camera toward enemy (or fighter facing if enemy unavailable). */
  faceTarget(own: Fighter, foe?: Fighter): void {
    if (foe && foe.alive) {
      const a = fpAimTargetAngle(own.x, own.y + FP_EYE_H, own.z, foe.x, foe.y + BODY_CENTER, foe.z);
      this.yaw = a.yaw;
      this.pitch = a.pitch * 0.6;
    } else {
      this.yaw = own.yaw;
      this.pitch = 0;
    }
  }

  resetKicks(): void {
    this.vmRecoil = 0;
    this.vmSwayYaw = 0;
    this.vmSwayPitch = 0;
    this.hitT = 0;
    this.slashT = 0;
    this.kickFwd = 0;
    this.kickRoll = 0;
    this.kickPitch = 0;
    this.kickFov = 0;
    this.strafeRoll = 0;
    this.dashFov = 0;
    this.landDip = 0;
    this.spread = 0;
    this.manualLookT = 0;
    this.prevCombat = '';
    this.prevCombo = -1;
    this.prevMove = -1;
    this.prevCast = -1;
    this.prevStage = -1;
  }

  getDebugState() {
    return {
      on: this.enabled,
      active: this.deps.isActive(),
      yaw: this.yaw,
      pitch: this.pitch,
      sens: this.sens,
      locked: document.pointerLockElement === this.deps.canvas,
      vm: this.vm ? this.vm.mech : null,
      vmVisible: this.vm?.root.visible ?? false,
      vmChildren: this.vm ? this.vm.root.children.length : 0,
      hitT: this.hitT,
      hitKind: this.hitKind,
      slashT: this.slashT,
      kickFov: this.kickFov,
      targetInSight: this.targetInSight,
      targetInMeleeRange: this.targetInMeleeRange,
      targetDist: this.targetDist,
    };
  }

  disposeViewmodel(): void {
    if (!this.vm) return;
    this.deps.camera.remove(this.vm.root);
    this.vm.rig.dispose();
    this.vm = null;
  }

  private ensureViewmodel(f: Fighter): void {
    const paint = f.rig.group.userData.equippedSkin;
    if (this.vm && this.vm.mech === f.mech && this.vm.rig.group.userData.equippedSkin === paint) return;
    this.disposeViewmodel();
    const rig = new MechRig(f.def, true);
    if (paint) applyMechSkinPreset(rig.group,paint);
    rig.setTeam(0);
    rig.setOutlineVisible(false);
    rig.setRimScale(0.7);
    rig.setHotGlowBlend(0.55);
    rig.setEnergyGlowScale(0.72);
    rig.setDetail(this.deps.getQuality());
    const loR = rig.getNode('LowerArm.R');
    const loL = rig.getNode('LowerArm.L');
    if (!loR || !loL) { rig.dispose(); return; }
    // 只取前臂→手→武器链（肩甲+上臂在第一人称下会挡住大半屏幕）
    loR.removeFromParent(); loL.removeFromParent();
    loR.position.set(0, 0, 0); loL.position.set(0, 0, 0);
    const upR = new THREE.Group(); upR.add(loR);
    const upL = new THREE.Group(); upL.add(loL);
    const rest = FP_REST[f.mech];
    const pv = FP_PIVOT[f.mech];
    upR.rotation.set(rest.armR[0], rest.armR[1], rest.armR[2]);
    loR.rotation.x = rest.elbowR;
    upL.rotation.set(rest.armL[0], rest.armL[1], rest.armL[2]);
    loL.rotation.x = rest.elbowL;
    const root = new THREE.Group();
    root.name = 'fp-viewmodel';
    root.scale.setScalar(FP_VM_LAYOUT.scale);
    const px = FP_VM_LAYOUT.px, py = FP_VM_LAYOUT.py, pz = FP_VM_LAYOUT.pz;
    const lft = FP_LEFT[f.mech] ?? { x: -px * FP_VM_LAYOUT.gap, y: py, z: pz };
    const pivotR = new THREE.Group(); pivotR.position.set(px, py, pz); pivotR.rotation.y = Math.PI;
    const pivotL = new THREE.Group(); pivotL.position.set(lft.x, lft.y, lft.z); pivotL.rotation.y = Math.PI;
    pivotR.add(upR); pivotL.add(upL);
    root.add(pivotR, pivotL);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; }
    });
    if (!this.deps.camera.parent) this.deps.scene.add(this.deps.camera);
    this.deps.camera.add(root);
    this.vm = {
      mech: f.mech, rig, root, pivotR, pivotL, upR, loR, upL, loL,
      bR: [upR.rotation.x, upR.rotation.y, upR.rotation.z, loR.rotation.x],
      bL: [upL.rotation.x, upL.rotation.y, upL.rotation.z, loL.rotation.x],
      px, py, pz,
      lx: lft.x, ly: lft.y, lz: lft.z,
      tiltR: pv.tR, yawR: pv.yR, rollR: pv.rR,
      tiltL: pv.tL, yawL: pv.yL, rollL: pv.rL,
    };
    this.vmPhase = 0;
    this.prevCombat = ''; this.prevCombo = -1; this.prevMove = -1; this.prevCast = -1; this.prevStage = -1;
  }

  /** Build camera-relative InputState for player 0 in first-person mode. */
  buildInput(own: Fighter, foe?: Fighter): InputState {
    const inp = emptyInput();
    const mv = this.deps.input.p1Move();
    const worldMv = fpMoveVector(this.yaw, mv.x, mv.z);
    inp.mx = worldMv.x;
    inp.mz = worldMv.z;

    const b = this.deps.input.p1Buttons();
    inp.basic = b.basic; inp.basicPress = b.basicPress; inp.guard = b.guard;
    inp.dash = b.dash; inp.q = b.q; inp.e = b.e; inp.r = b.r;
    inp.jump = b.jump; inp.jumpHeld = b.jumpHeld;
    // S 后退不兼任快落，第一人称仅由专用快落键（默认 Ctrl）触发
    inp.down = this.deps.input.held(this.deps.input.keymap.fastFall);
    inp.quickFall = this.deps.input.just(this.deps.input.keymap.fastFall);
    inp.interact = b.interact; inp.overdrive = b.overdrive; inp.lockTarget = b.lockTarget;

    const eyeY = own.y + FP_EYE_H;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dy = sp, dz = Math.cos(this.yaw) * cp;

    let got = false;
    this.targetInSight = false;
    this.targetInMeleeRange = false;
    this.targetDist = 0;

    if (foe && foe.alive) {
      const chestY = foe.y + BODY_CENTER;
      const vx = foe.x - own.x, vy = chestY - eyeY, vz = foe.z - own.z;
      const L = Math.max(0.01, Math.hypot(vx, vy, vz));
      this.targetDist = L;
      const dot = (vx * dx + vy * dy + vz * dz) / L;
      const cosCone = Math.cos(Math.min(0.42, Math.atan(1.45 / Math.max(1, L)) + 0.065));
      const inCone = L < 32 && dot > cosCone;
      this.targetInSight = inCone;
      this.targetInMeleeRange = own.def.basic.type === 'melee' && L <= own.def.basic.range + foe.radius + 0.35 && dot > 0.45;
      if (b.lockTarget || inCone) {
        const lead = (own.mech === 'cannon' || own.mech === 'falcon') ? 0.16 : 0.06;
        inp.aimX = foe.x + foe.vx * lead;
        inp.aimZ = foe.z + foe.vz * lead;
        inp.aimY = chestY;
        got = true;
      }
    }
    if (!got) {
      let reach = 8;
      if (dy < -0.08) {
        const t = (own.y - eyeY) / dy;
        if (t > 1 && t < 16) reach = t;
      }
      inp.aimX = own.x + dx * reach;
      inp.aimY = eyeY + dy * reach;
      inp.aimZ = own.z + dz * reach;
    }
    return inp;
  }

  /** Trigger swing feedback on melee / skill start. */
  triggerSwing(heavy: boolean, side: number, isRanged: boolean): void {
    this.swingSide = side >= 0 ? 1 : -1;
    this.slashSide = this.swingSide;
    if (!isRanged) this.slashT = heavy ? 0.2 : 0.15;
    this.spread = Math.min(1, this.spread + (heavy ? 0.55 : isRanged ? 0.36 : 0.25));
    this.kickFov -= heavy ? 5.2 : isRanged ? 1.8 : 2.6;
    this.kickRoll += this.swingSide * (heavy ? 0.022 : 0.011);
    this.kickPitch += isRanged ? 0.014 : 0.006;
    this.kickFwd += heavy ? 0.1 : isRanged ? -0.04 : 0.05;
    this.vmRecoil = Math.max(this.vmRecoil, heavy ? 0.72 : 0.38);
  }

  /** Trigger hit-confirm feedback when own attack lands / blocks / parries. */
  triggerHit(kind: 'hit' | 'crit' | 'block' | 'parry', dmg: number): void {
    const crit = kind === 'crit' || (kind === 'hit' && dmg >= 26);
    const k: 'hit' | 'crit' | 'block' | 'parry' = kind === 'block' ? 'block' : kind === 'parry' ? 'parry' : crit ? 'crit' : 'hit';
    this.hitKind = k;
    this.hitT = k === 'parry' ? 0.34 : k === 'crit' ? 0.24 : 0.17;
    this.hitEl.style.color = k === 'crit' ? '#ffd257' : k === 'block' ? '#8fd3ff' : k === 'parry' ? '#7df9ff' : '#ffffff';
    this.kickFwd += k === 'crit' ? 0.22 : k === 'block' ? 0.05 : 0.13;
    this.kickPitch += k === 'crit' ? -0.02 : -0.011;
    this.kickRoll += (this.swingSide > 0 ? 1 : -1) * (k === 'crit' ? 0.02 : 0.012);
    this.kickFov += k === 'crit' ? 5 : k === 'block' ? 1.2 : 2.6;
    this.vmRecoil = Math.max(this.vmRecoil, k === 'crit' ? 1.1 : k === 'block' ? 0.3 : 0.7);
  }

  /** Trigger directional camera flinch when the FP player takes a hit. */
  triggerHurt(dirX: number, dirZ: number, blocked: boolean, heavy: boolean): void {
    // dirX/dirZ is attacker → target; attacker sits at (-dirX, -dirZ)
    const bearing = fpRelativeBearing(this.yaw, -dirX, -dirZ);
    const mag = blocked ? 0.35 : heavy ? 1.0 : 0.6;
    this.kickRoll += Math.sin(bearing) * 0.048 * mag;
    this.kickPitch -= Math.cos(bearing) * 0.028 * mag;
    this.kickFwd -= 0.12 * mag;
    this.vmRecoil = Math.max(this.vmRecoil, 0.45 * mag);
  }

  /** Screen-edge angle for CombatFeed.hitDir in first-person mode (no behind-camera flip). */
  hitEdgeAngle(dirX: number, dirZ: number): number {
    return fpScreenEdgeAngle(this.yaw, -dirX, -dirZ);
  }

  private updateViewmodel(dt: number, clockTime: number, f: Fighter): void {
    const vm = this.vm;
    if (!vm) return;
    let uRx = vm.bR[0], uRy = vm.bR[1], uRz = vm.bR[2], lRx = vm.bR[3];
    let uLx = vm.bL[0], uLz = vm.bL[2], lLx = vm.bL[3];
    const uLy = vm.bL[1];
    let bob = 0, sway = 0, back = 0, roll = 0, pitch = 0, vib = 0;

    const move = f.grounded ? f.moveAmt : 0;
    if (move > 0.03) {
      this.vmPhase += dt * (5 + f.speed * 1.05) * Math.min(1, move);
      const sw = Math.sin(this.vmPhase);
      bob += Math.abs(sw) * 0.028 * move;
      sway += sw * 0.018 * move;
      uRx += sw * 0.1 * move; uLx -= sw * 0.1 * move;
    }
    // Idle breathing + airborne float
    bob += Math.sin(clockTime * 2.1) * 0.006;
    uRx += Math.sin(clockTime * 2.1) * 0.02; uLx += Math.sin(clockTime * 2.1 + 0.5) * 0.02;
    if (!f.grounded) {
      const airPitch = THREE.MathUtils.clamp(f.vy * 0.018, -0.18, 0.16);
      bob -= airPitch * 0.18;
      uRx -= airPitch * 0.5;
      uLx -= airPitch * 0.45;
    }

    const charging = (f.mech === 'cannon' && f.state === 'skill' && f.castSkill === 0 && f.castT < 0.36)
      || (f.mech === 'falcon' && f.state === 'skill' && (f.castSkill === 0 ? f.castT < 0.3 : f.castSkill === 2 && f.castT < 0.42));

    if (f.state === 'attack') {
      const st = f.attackT;
      if (f.attackMove === 1) {
        const k = Math.min(1, st / 0.12);
        uRx -= 0.3 * k; lRx += 0.35 * k; uLx -= 0.3 * k; lLx += 0.35 * k; back -= 0.04 * k;
      } else if (f.attackMove === 2) {
        const raise = Math.min(1, st / 0.14);
        uRx -= 1.1 * raise; lRx -= 0.5 * raise; uLx -= 1.0 * raise; lLx -= 0.5 * raise;
      } else if (f.def.basic.type === 'melee') {
        const k = Math.min(1, st / 0.16);
        const side = f.comboStep % 2 === 0 ? 1 : -1;
        const fin = f.comboStep >= 2 ? 1.2 : 1;
        uRx += (-1.05 + 2.35 * k) * fin;
        lRx += (0.75 - 1.45 * k) * fin;
        uRz += side * (-0.32 + 0.64 * k);
        uRy += side * (0.28 - 0.56 * k);
        lRx -= 0.25 * k * (1 - k) * 4;
        roll += side * 0.24 * Math.sin(k * Math.PI);
        pitch += side * 0.03 * Math.sin(k * Math.PI);
        back -= 0.055 * Math.sin(k * Math.PI);
      } else {
        const rec = Math.max(0, 1 - st / 0.18);
        back += 0.1 * rec;
        uRx -= 0.14 * rec; lRx -= 0.22 * rec;
        pitch += -0.014 * rec;
      }
    } else if (f.state === 'skill') {
      const k = Math.min(1, f.castT / 0.2);
      if (f.mech === 'tank' && f.castSkill === 1) {
        uLx -= 0.35 * k; lLx -= 0.3 * k; uLz += 0.25 * k; uRx -= 0.25 * k;
      } else if (f.mech === 'dash') {
        uRx -= 0.55 * k; uLx -= 0.55 * k; lRx -= 0.4 * k; lLx -= 0.4 * k; back -= 0.04 * k;
      } else {
        uRx -= 0.55 * k; lRx -= 0.45 * k; uLx -= 0.35 * k; lLx -= 0.3 * k;
        back -= 0.03 * k;
      }
      vib += Math.sin(clockTime * (charging ? 64 : 46)) * (charging ? 0.015 : 0.008) * k;
    } else if (f.state === 'dash') {
      uRx += 0.38; lRx += 0.22; uLx += 0.38; lLx += 0.22; bob -= 0.045; back += 0.04;
    } else if (f.state === 'hurt') {
      // f.stateT counts DOWN during hurt
      const k = Math.min(1, Math.max(0, f.stateT / 0.26));
      back += 0.1 * k; uRx += 0.32 * k; uLx += 0.32 * k; lRx += 0.15 * k; roll += 0.05 * k; pitch -= 0.035 * k;
    }

    if (f.guard) {
      if (f.mech === 'tank') { uLx -= 0.28; lLx -= 0.38; uLz += 0.32; }
      else {
        uRx -= 0.18; uRy += 0.72; uRz += 0.55; lRx -= 0.45;
        uLx -= 0.25; lLx -= 0.55; uLz -= 0.25;
        roll += 0.25; bob += 0.05; back -= 0.03;
      }
      bob += 0.03;
    }
    if (!f.alive) {
      const d = Math.min(1, f.deadT / 0.45);
      bob -= 0.5 * d; roll += 0.5 * d; back += 0.1 * d;
    }

    // Apply recoil + landing dip + mouse sway inertia
    if (this.vmRecoil > 0.0005) this.vmRecoil = Math.max(0, this.vmRecoil - dt * 7);
    back += this.vmRecoil * 0.08;
    uRx -= this.vmRecoil * 0.12;
    bob -= this.landDip * 0.22;

    // Sync glow & hit flash onto the cockpit arms
    if (f.hitFlash > 0.02) vm.rig.setFlash(f.hitFlash * 0.85);
    else if (f.parryT > 0) vm.rig.setFlash(0.45);
    else if (f.odT > 0) vm.rig.setFlash(0.18 + 0.12 * Math.sin(clockTime * 16));
    else vm.rig.setFlash(0);
    vm.rig.setOverdrive(f.odT > 0);
    vm.rig.setEnergyBoost(f.odT > 0 ? 1 : charging ? 0.85 : 0.25);

    vm.upR.rotation.set(uRx, uRy + vib, uRz);
    vm.loR.rotation.x = lRx;
    vm.upL.rotation.set(uLx, uLy, uLz);
    vm.loL.rotation.x = lLx;
    vm.pivotR.position.set(vm.px + sway - this.vmSwayYaw * 0.28, vm.py + bob - this.vmSwayPitch * 0.22, vm.pz + back);
    vm.pivotL.position.set(vm.lx - sway * 0.6 - this.vmSwayYaw * 0.2, vm.ly + bob * 0.9 - this.vmSwayPitch * 0.18, vm.lz + back * 0.8);
    vm.pivotR.rotation.set(pitch + vm.tiltR + this.vmSwayPitch * 0.35, Math.PI + vm.yawR + this.vmSwayYaw * 0.45, roll + vm.rollR);
    vm.pivotL.rotation.set(pitch * 0.6 + vm.tiltL + this.vmSwayPitch * 0.25, Math.PI + vm.yawL + this.vmSwayYaw * 0.35, -roll * 0.5 + vm.rollL);
  }

  /** Update first-person camera, lock-on tracking, viewmodel and kicks. */
  updateCamera(dt: number, clockTime: number, own: Fighter, foe: Fighter | undefined, trauma: number): number {
    // Detect own accepted swings / skill casts
    const isRanged = own.def.basic.type === 'ranged';
    if (own.state === 'attack') {
      if (this.prevCombat !== 'a' || this.prevMove !== own.attackMove || this.prevCombo !== own.comboStep) {
        this.triggerSwing(own.attackMove !== 0 || own.comboStep >= 2, own.comboStep % 2 === 0 ? 1 : -1, isRanged && own.attackMove === 0);
      }
    } else if (own.state === 'skill') {
      if (this.prevCombat !== 's' || this.prevCast !== own.castSkill || this.prevStage !== own.castStage) {
        this.triggerSwing(true, own.castStage % 2 === 0 ? 1 : -1, isRanged);
      }
      this.prevCast = own.castSkill;
      this.prevStage = own.castStage;
    }
    this.prevCombat = own.state === 'attack' ? 'a' : own.state === 'skill' ? 's' : '';
    this.prevMove = own.attackMove;
    this.prevCombo = own.comboStep;

    // Landing dip detection
    if (!this.prevGrounded && own.grounded && this.prevVy < -2.5) {
      this.landDip = Math.min(0.28, Math.abs(this.prevVy) * 0.022);
    }
    this.prevGrounded = own.grounded;
    this.prevVy = own.vy;

    // Elastic lock-on tracking (when T / middle-click lock is ON)
    if (this.manualLookT > 0) this.manualLookT = Math.max(0, this.manualLookT - dt);
    if (this.deps.input.lockOn && foe && foe.alive && own.alive) {
      const aim = fpAimTargetAngle(own.x, own.y + FP_EYE_H, own.z, foe.x, foe.y + BODY_CENTER, foe.z);
      const trackRate = this.manualLookT > 0 ? 3.5 : 11.5;
      const k = 1 - Math.exp(-dt * trackRate);
      this.yaw = wrapAngle(this.yaw + wrapAngle(aim.yaw - this.yaw) * k);
      this.pitch = THREE.MathUtils.clamp(this.pitch + (aim.pitch - this.pitch) * k, -FP_PITCH_LIMIT, FP_PITCH_LIMIT);
    }

    // Decay impulses & sway
    if (this.hitT > 0) this.hitT = Math.max(0, this.hitT - dt);
    if (this.slashT > 0) this.slashT = Math.max(0, this.slashT - dt);
    this.kickFwd *= Math.exp(-dt * 16);
    this.kickRoll *= Math.exp(-dt * 13);
    this.kickPitch *= Math.exp(-dt * 13);
    this.kickFov *= Math.exp(-dt * 13);
    this.vmSwayYaw *= Math.exp(-dt * 11);
    this.vmSwayPitch *= Math.exp(-dt * 11);
    this.landDip *= Math.exp(-dt * 14);
    this.spread *= Math.exp(-dt * 9);

    // Strafe roll + dash / overdrive dynamic FOV
    const mv = this.deps.input.p1Move();
    const targetRoll = -mv.x * 0.036;
    this.strafeRoll += (targetRoll - this.strafeRoll) * (1 - Math.exp(-dt * 12));
    const targetDashFov = own.state === 'dash' ? 9.5 : (own.odT > 0 || own.huntT > 0) ? 4.0 : own.guard ? -4.5 : 0;
    this.dashFov += (targetDashFov - this.dashFov) * (1 - Math.exp(-dt * 10));

    this.updateViewmodel(dt, clockTime, own);

    const cam = this.deps.camera;
    const eyeH = (own.alive ? FP_EYE_H : 0.5) - this.landDip - (own.state === 'dash' ? 0.12 : 0);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dy = sp, dz = Math.cos(this.yaw) * cp;
    const eyeX = own.x + dx * this.kickFwd;
    const eyeY = own.y + eyeH + dy * this.kickFwd;
    const eyeZ = own.z + dz * this.kickFwd;
    cam.position.set(eyeX, eyeY, eyeZ);
    cam.lookAt(eyeX + dx, eyeY + dy, eyeZ + dz);
    cam.rotateZ(this.kickRoll + this.strafeRoll);
    cam.rotateX(this.kickPitch);
    if (!own.alive) cam.rotateZ(0.42);

    const nextTrauma = trauma > 0.0005 ? Math.max(0, trauma - dt * 1.5) : 0;
    const tr = nextTrauma * nextTrauma;
    if (tr > 0.00002) {
      cam.position.y += Math.sin(clockTime * 31.7 + 1.3) * tr * 0.22;
      cam.rotateZ(Math.sin(clockTime * 19.7 + 0.9) * tr * 0.03);
      cam.rotateX(Math.sin(clockTime * 27.1 + 4.2) * tr * 0.03);
    }

    const fov = THREE.MathUtils.clamp(this.baseFov + this.kickFov + this.dashFov, 58, 102);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    return nextTrauma;
  }

  /** Sync viewmodel visibility, tactical crosshair, off-screen radar, and pointer-lock gate. */
  syncView(own?: Fighter, foe?: Fighter): void {
    const active = this.deps.isActive();
    if (active && !this.wasActive && own) {
      this.faceTarget(own, foe);
      this.resetKicks();
    }
    this.wasActive = active;
    if (active && own) this.ensureViewmodel(own);
    if (this.vm) this.vm.root.visible = active;
    if (own?.rig?.group) own.rig.group.visible = !active;
    document.body.classList.toggle('fp-mode', active);

    // Hitmarker
    const hk = active ? Math.max(0, Math.min(1, this.hitT / 0.14)) : 0;
    this.hitEl.style.opacity = hk > 0 ? String(hk) : '0';
    if (hk > 0) this.hitEl.style.transform = `scale(${(1.4 - 0.4 * hk) * (this.hitKind === 'crit' ? 1.32 : 1)})`;

    // Melee slash flash
    const sk = active ? Math.max(0, Math.min(1, this.slashT / 0.15)) : 0;
    if (sk > 0) {
      this.slashEl.style.opacity = String(sk);
      const rot = (this.slashSide > 0 ? -26 : 26) + (1 - sk) * this.slashSide * 44;
      this.slashEl.style.transform = `translate(-50%, -50%) rotate(${rot}deg) scale(${0.72 + (1 - sk) * 0.5})`;
    } else {
      this.slashEl.style.opacity = '0';
    }

    // Tactical crosshair + off-screen enemy radar
    if (active && own) {
      const isMelee = own.def.basic.type === 'melee';
      const locked = this.deps.input.lockOn && !!foe && foe.alive;
      const inRange = isMelee ? this.targetInMeleeRange : this.targetInSight;
      const charging = (own.mech === 'cannon' && own.state === 'skill' && own.castSkill === 0 && own.castT < 0.36)
        || (own.mech === 'falcon' && own.state === 'skill' && (own.castSkill === 0 ? own.castT < 0.3 : own.castSkill === 2 && own.castT < 0.42));

      this.crossEl.classList.toggle('mode-melee', isMelee);
      this.crossEl.classList.toggle('mode-ranged', !isMelee);
      this.crossEl.classList.toggle('in-range', inRange);
      this.crossEl.classList.toggle('locked', locked);
      this.crossEl.classList.toggle('guarding', own.guard);
      this.crossEl.classList.toggle('parry-win', own.parryT > 0);
      this.crossEl.classList.toggle('charging', charging);
      const hasAmmo = own.maxAmmo > 0;
      const overheat = hasAmmo && own.overheatT > 0;
      this.crossEl.classList.toggle('has-ammo', hasAmmo);
      this.crossEl.classList.toggle('overheat', overheat);
      if (hasAmmo) {
        if (this.ammoCap !== own.maxAmmo) {
          this.ammoCap = own.maxAmmo;
          this.ammoPipsEl.innerHTML = '<i></i>'.repeat(own.maxAmmo);
        }
        const cur = Math.max(0, Math.floor(own.ammo));
        const pips = this.ammoPipsEl.children;
        for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < cur && !overheat);
        this.ammoTxtEl.textContent = overheat ? `${own.overheatT.toFixed(1)}s` : `${cur}/${own.maxAmmo}`;
      }
      this.crossEl.style.setProperty('--fp-spread', `${(this.spread * 14).toFixed(1)}px`);
      const engRatio = Math.max(0, Math.min(1, own.energy / Math.max(1, own.maxEnergy)));
      this.guardArcEl.style.setProperty('--fp-guard-pct', `${Math.round(engRatio * 100)}%`);
      this.crossDistEl.textContent = (locked || inRange) && this.targetDist > 0 ? `${Math.round(this.targetDist)}m` : '';

      // Off-screen directional radar when enemy is outside ~52° half-FOV
      if (foe && foe.alive && own.alive) {
        const bearing = fpRelativeBearing(this.yaw, foe.x - own.x, foe.z - own.z);
        const off = Math.abs(bearing) > 0.58;
        this.radarEl.classList.toggle('show', off);
        if (off) {
          const ang = fpScreenEdgeAngle(this.yaw, foe.x - own.x, foe.z - own.z);
          const vw = window.innerWidth, vh = window.innerHeight;
          const rx = Math.min(vw * 0.36, 360);
          const ry = Math.min(vh * 0.34, 240);
          this.radarEl.style.left = `${(vw / 2 + Math.cos(ang) * rx).toFixed(1)}px`;
          this.radarEl.style.top = `${(vh / 2 + Math.sin(ang) * ry).toFixed(1)}px`;
          this.radarEl.style.setProperty('--radar-ang', `${ang.toFixed(4)}rad`);
          this.radarDistEl.textContent = `${Math.round(Math.hypot(foe.x - own.x, foe.z - own.z))}m`;
        }
      } else {
        this.radarEl.classList.remove('show');
      }

      // Status pill
      if (own.maxAmmo > 0 && own.overheatT > 0) {
        this.statusEl.textContent = `散热冷却 · ${own.overheatT.toFixed(1)}s`;
        this.statusEl.className = 'show overheat';
      } else if (locked) {
        this.statusEl.textContent = `锁定追踪 · ${Math.round(this.targetDist)}m`;
        this.statusEl.className = 'show locked';
      } else if (own.parryT > 0) {
        this.statusEl.textContent = '弹反窗口';
        this.statusEl.className = 'show parry';
      } else if (own.furyT > 0) {
        this.statusEl.textContent = `炽炎超频 · ${own.furyT.toFixed(1)}s`;
        this.statusEl.className = 'show fury';
      } else if (isMelee && this.targetInMeleeRange) {
        this.statusEl.textContent = '斩击射程内';
        this.statusEl.className = 'show range';
      } else {
        this.statusEl.className = '';
      }
    } else {
      this.radarEl.classList.remove('show');
      this.statusEl.className = '';
    }

    if (!active) {
      this.exitLock();
      const cam = this.deps.camera;
      const k = Math.max(0, Math.min(1, (1.6 - cam.aspect) / 0.7));
      const want = 46 + k * 10;
      if (Math.abs(cam.fov - want) > 0.01) {
        cam.fov = want;
        cam.updateProjectionMatrix();
      }
    }
    const showGate = active && this.deps.isBattleState() && document.pointerLockElement !== this.deps.canvas;
    this.gateEl.classList.toggle('show', showGate);
  }
}
