/**
 * CameraModeManager：两档对战视角（第三人称默认 <-> 第一人称）与非交互 Boss 转阶段运镜管理（M1-05 + M3-04 + M4-04）。
 * 从 main.ts 拆分出来，同时汇总视野外攻击威胁弧线数据。
 */
import * as THREE from 'three';
import type { Battle, Fighter } from '../battle';
import { BattleCameraRig } from '../camera/BattleCameraRig';
import { FirstPersonController } from '../camera/FirstPersonController';
import { ThirdPersonActionController } from '../camera/ThirdPersonActionController';
import type { InputManager } from '../input';
import type { Quality } from '../ui';
import type { ThreatArcSpec } from '../ui/hud/ImpactHud';

export interface CameraModeDeps {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: InputManager;
  getQuality: () => Quality;
  isBattleState: () => boolean;
  isPausedOrBattleState: () => boolean;
  canUseFirstPerson: () => boolean;
  onPointerUnlockInBattle: () => void;
  onToast: (msg: string) => void;
}

export class CameraModeManager {
  readonly camRig: BattleCameraRig;
  readonly tpsCtrl: ThirdPersonActionController;
  readonly fpCtrl: FirstPersonController;

  private cutsceneT = 0;
  private cutsceneDur = 1.05;
  private cutsceneTarget: Fighter | null = null;
  private readonly threatCamFwd = new THREE.Vector3();
  private readonly threatArcBuf: ThreatArcSpec[] = [];

  constructor(private readonly deps: CameraModeDeps) {
    this.camRig = new BattleCameraRig(deps.camera);
    this.tpsCtrl = new ThirdPersonActionController({
      canvas: deps.canvas,
      camera: deps.camera,
      input: deps.input,
      isActive: () => this.tpsActive(),
      isBattleState: deps.isBattleState,
      onPointerUnlockInBattle: deps.onPointerUnlockInBattle,
      onToast: deps.onToast,
    });
    this.fpCtrl = new FirstPersonController({
      canvas: deps.canvas,
      scene: deps.scene,
      camera: deps.camera,
      input: deps.input,
      getQuality: deps.getQuality,
      isActive: () => this.fpActive(),
      isBattleState: deps.isBattleState,
      onPointerUnlockInBattle: deps.onPointerUnlockInBattle,
      onToast: deps.onToast,
    });
  }

  tpsEligible(): boolean {
    return this.tpsCtrl.enabled && this.deps.canUseFirstPerson();
  }

  tpsActive(): boolean {
    return this.deps.isPausedOrBattleState() && this.tpsEligible();
  }

  fpEligible(): boolean {
    return this.fpCtrl.enabled && this.deps.canUseFirstPerson();
  }

  fpActive(): boolean {
    return this.deps.isPausedOrBattleState() && this.fpEligible();
  }

  startBossCutscene(boss: Fighter, durationSec = 1.05): void {
    this.cutsceneTarget = boss;
    this.cutsceneDur = Math.max(0.2, durationSec);
    this.cutsceneT = this.cutsceneDur;
  }

  clearCutscene(): void {
    this.cutsceneT = 0;
    this.cutsceneTarget = null;
  }

  isCutsceneActive(): boolean {
    return this.cutsceneT > 0 && !!this.cutsceneTarget && this.cutsceneTarget.alive;
  }

  cycleBattleCameraMode(battle: Battle | null, labelTp: string, labelFp: string): void {
    if (!battle || !this.deps.canUseFirstPerson()) return;
    const own = battle.fighters[0];
    const foe = battle.primaryTargetOf(own) ?? battle.fighters[1];
    // Strict 2-mode combat rule: ThirdPersonActionController stays off during combat.
    this.tpsCtrl.enabled = false;
    this.tpsCtrl.exitLock();
    if (this.fpCtrl.enabled) {
      this.fpCtrl.enabled = false;
      this.fpCtrl.exitLock();
      this.deps.onToast(labelTp);
    } else {
      this.fpCtrl.enabled = true;
      this.fpCtrl.faceTarget(own, foe);
      this.fpCtrl.resetKicks();
      this.fpCtrl.requestLock();
      this.deps.onToast(labelFp);
    }
  }

  updateBattleCamera(dt: number, clockTime: number, battle: Battle | null): void {
    if (!battle) return;
    if (this.cutsceneT > 0 && this.cutsceneTarget && this.cutsceneTarget.alive) {
      this.cutsceneT = Math.max(0, this.cutsceneT - dt);
      const p = 1 - this.cutsceneT / this.cutsceneDur;
      const ang = this.cutsceneTarget.yaw + (p - 0.5) * 0.72;
      const dist = 6.2 - p * 1.35;
      this.deps.camera.position.set(
        this.cutsceneTarget.x + Math.sin(ang) * dist,
        this.cutsceneTarget.y + 2.3 + Math.sin(p * Math.PI) * 0.4,
        this.cutsceneTarget.z + Math.cos(ang) * dist,
      );
      this.deps.camera.lookAt(this.cutsceneTarget.x, this.cutsceneTarget.y + 1.65, this.cutsceneTarget.z);
      return;
    }
    const own = battle.fighters[0];
    const target = battle.primaryTargetOf(own) ?? battle.fighters[1];
    if (this.fpActive()) {
      this.camRig.trauma = this.fpCtrl.updateCamera(dt, clockTime, own, target, this.camRig.trauma);
      return;
    }
    if (this.tpsActive()) {
      this.camRig.trauma = this.tpsCtrl.updateCamera(
        dt,
        clockTime,
        own,
        target,
        battle.arena.platforms,
        this.camRig.trauma,
      );
      return;
    }
    this.camRig.update(dt, own, target, battle.arena.platforms);
  }

  syncFpView(battle: Battle | null): void {
    const own = battle?.fighters[0];
    const target = own && battle ? (battle.primaryTargetOf(own) ?? battle.fighters[1]) : battle?.fighters[1];
    this.fpCtrl.syncView(own, target);
    if (battle) battle.fx.setFpCull(this.fpActive() ? this.deps.camera.position : null);
  }

  collectThreatArcs(
    battle: Battle,
    bossActor: Fighter | undefined,
    bossTele: string | null,
  ): readonly ThreatArcSpec[] {
    this.threatArcBuf.length = 0;
    const own = battle.actors[0];
    this.deps.camera.getWorldDirection(this.threatCamFwd);
    const fl = Math.hypot(this.threatCamFwd.x, this.threatCamFwd.z) || 1;
    const fx = this.threatCamFwd.x / fl;
    const fz = this.threatCamFwd.z / fl;
    const rx = -fz;
    const rz = fx;
    for (const foe of battle.enemiesOf(own)) {
      const isBossTele = bossActor === foe && bossTele !== null;
      const hasToken = battle.attackTokens.hasToken(foe.id, battle.time);
      if (!isBossTele && !hasToken) continue;
      const dx = foe.x - own.x;
      const dz = foe.z - own.z;
      const fwdProj = dx * fx + dz * fz;
      const rightProj = dx * rx + dz * rz;
      const angleRad = Math.atan2(rightProj, fwdProj);
      if (Math.abs(angleRad) <= Math.PI * 0.25) continue;
      const dist = Math.hypot(dx, dz);
      this.threatArcBuf.push({
        angleRad,
        urgent: isBossTele ? bossTele !== 'parryable' : (foe.elite || foe.state === 'skill'),
        intensity: Math.max(0.38, 1 - dist / 28),
      });
    }
    if (this.threatArcBuf.length > 1) {
      this.threatArcBuf.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.intensity - a.intensity);
    }
    return this.threatArcBuf;
  }
}
