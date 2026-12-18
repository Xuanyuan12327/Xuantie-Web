/**
 * PvERunner：从 battle.ts 剥离的旧波次 PvE 模式状态机（S05 拆分），
 * 后续将与 S09 RunMapGraph 分支模式并行演进。
 */
import * as THREE from 'three';
import { BATTLE_TIME, DIFFS, MECHS, type DiffDef } from '../config';
import { MechRig } from '../models';
import { pveWaveDef, rollPveUpgrades, type PveWaveDef } from '../pve/Pve';
import { createAI, type AIController } from '../ai';
import { Rng } from '../sim/Rng';
import type { DetailQuality } from '../models';
import type { BattleHooks, Fighter, GameEvent, PveWaveStartInfo } from '../battle';

export interface PveState {
  risk: number;
  seed: number;
  wave: number;
  upgrades: string[];
  clearing: boolean;
  clearT: number;
  notified: boolean;
  kills: number;
  waveDef: PveWaveDef | null;
}

export interface PveHostContext {
  root: THREE.Group;
  rng: Rng;
  fxQuality: DetailQuality;
  hooks: BattleHooks;
  getPlayer(): Fighter;
  getFoe(): Fighter;
  resetFighter(f: Fighter): void;
  setDiff(d: DiffDef): void;
  setAi(ai: AIController): void;
  resetRoundState(wave: number): void;
  clearProjectiles(): void;
  clearAoes(): void;
  resetStepTimers(): void;
  setFrozen(frozen: boolean): void;
  emit(ev: GameEvent): void;
}

export class PvERunner {
  constructor(public state: PveState | null = null) {}

  getInfo(): { wave: number; risk: number; kills: number; upgrades: string[]; clearing: boolean; ready: boolean; waveDef: PveWaveDef | null } | null {
    const pve = this.state;
    if (!pve) return null;
    return {
      wave: pve.wave,
      risk: pve.risk,
      kills: pve.kills,
      upgrades: pve.upgrades.slice(),
      clearing: pve.clearing,
      ready: pve.clearing && pve.notified,
      waveDef: pve.waveDef,
    };
  }

  has(f: Fighter, id: string): boolean {
    return !!this.state && f.idx === 0 && this.state.upgrades.includes(id);
  }

  setupWave(ctx: PveHostContext, wave: number): void {
    const pve = this.state;
    if (!pve) return;
    const wd = pveWaveDef(wave, pve.risk, pve.seed);
    pve.wave = wave;
    pve.waveDef = wd;
    pve.clearing = false;
    pve.clearT = 0;
    pve.notified = false;
    const foe = ctx.getFoe();
    const def = MECHS[wd.mech];
    foe.rig.dispose();
    foe.rig.group.removeFromParent();
    foe.rig = new MechRig(def, false);
    foe.rig.setTeam(1);
    foe.rig.setOutlineVisible(false);
    foe.rig.setHotGlowBlend(0.55);
    foe.rig.setEnergyGlowScale(0.72);
    foe.rig.setDetail(ctx.fxQuality);
    ctx.root.add(foe.rig.group);
    foe.mech = wd.mech;
    foe.def = def;
    const big = wd.boss ? 1.36 : wd.elite ? 1.14 : 1;
    foe.rig.group.scale.setScalar(big);
    ctx.resetFighter(foe);
    foe.radius = def.radius * (wd.boss ? 1.25 : wd.elite ? 1.08 : 1);
    foe.maxHp = Math.max(20, Math.round(def.hp * wd.hpMul));
    foe.hp = foe.maxHp;
    foe.dmgMul = wd.dmgMul;
    foe.speedMul = Math.min(1.5, wd.speedMul);
    foe.elite = wd.elite;
    foe.boss = wd.boss;
    foe.energy = 60;
    ctx.setDiff(DIFFS[wd.diff] ?? DIFFS[1]);
    ctx.setAi(createAI(ctx.rng));
    ctx.resetRoundState(wave);
    ctx.emit({ k: 'ring', x: foe.x, z: foe.z, y: 0.08, c: def.color, r0: 0.5, r1: wd.boss ? 4.0 : 2.6, life: 0.45 });
    ctx.emit({ k: 'flashfx', x: foe.x, y: 1.2, z: foe.z, c: 0xffe6c4, size: wd.boss ? 2.8 : 1.8, life: 0.16, core: 0.5 });
  }

  applyUpgrade(player: Fighter, id: string): void {
    const pve = this.state;
    if (!pve || pve.upgrades.includes(id)) return;
    pve.upgrades.push(id);
    if (id === 'g_vitality') {
      player.maxHp += 35;
      player.hp = Math.min(player.maxHp, player.hp + 35);
    } else if (id === 'g_mobility') {
      player.speedMul *= 1.08;
    }
  }

  nextWave(ctx: PveHostContext): PveWaveStartInfo | null {
    const pve = this.state;
    if (!pve) return null;
    ctx.clearProjectiles();
    ctx.clearAoes();
    ctx.resetStepTimers();
    this.setupWave(ctx, pve.wave + 1);
    const wd = pve.waveDef!;
    const info: PveWaveStartInfo = {
      wave: pve.wave,
      risk: pve.risk,
      title: wd.title,
      sub: wd.sub,
      affix: wd.affix,
      elite: wd.elite,
      boss: wd.boss,
      mech: wd.mech,
    };
    ctx.setFrozen(false);
    ctx.hooks.onPveWaveStart?.(info);
    return info;
  }

  getChoices(player: Fighter): string[] {
    const pve = this.state;
    if (!pve) return [];
    return rollPveUpgrades(player.mech, pve.upgrades, pve.seed, pve.wave).map((u) => u.id);
  }

  onEnemyDown(ctx: PveHostContext): void {
    const pve = this.state;
    if (!pve || pve.clearing) return;
    pve.clearing = true;
    pve.clearT = 0;
    pve.notified = false;
    pve.kills++;
    ctx.clearProjectiles();
    ctx.clearAoes();
    const p = ctx.getPlayer();
    if (pve.upgrades.includes('b_kill_haste')) { p.skills[0] = 0; p.dashCd = 0; p.energy = Math.min(p.maxEnergy, p.energy + 20); }
    if (pve.upgrades.includes('c_blast_haste')) { p.skills[1] = Math.max(0, p.skills[1] - 3); p.energy = Math.min(p.maxEnergy, p.energy + 25); }
    if (pve.upgrades.includes('d_kill_haste')) { p.skills[0] = 0; p.skills[1] = 0; p.energy = Math.min(p.maxEnergy, p.energy + 20); }
    if (pve.upgrades.includes('w_kill_dash')) { p.skills[0] = Math.max(0, p.skills[0] - 1.5); p.skills[1] = Math.max(0, p.skills[1] - 1.5); p.skills[2] = Math.max(0, p.skills[2] - 1.5); p.energy = Math.min(p.maxEnergy, p.energy + 15); }
    ctx.hooks.onAnalytic?.('pve_kill', { wave: pve.wave });
  }

  update(ctx: PveHostContext, dt: number): void {
    const pve = this.state;
    if (!pve || !pve.clearing || pve.notified) return;
    pve.clearT += dt;
    if (pve.clearT >= 1.0) {
      pve.notified = true;
      const p = ctx.getPlayer();
      ctx.hooks.onPveWave?.({
        wave: pve.wave,
        risk: pve.risk,
        hp: Math.max(0, Math.round(p.hp)),
        maxHp: p.maxHp,
        pool: this.getChoices(p),
      });
    }
  }
}

export { BATTLE_TIME };
