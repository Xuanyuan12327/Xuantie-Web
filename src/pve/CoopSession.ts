/**
 * CoopSession：2 人联机共斗 Act 1 协调模块（S20）。
 * - 双人独立抽卡种子 coopDraftSeed(runSeed, playerIdx, wave)
 * - 战间整备双人就绪屏障 CoopIntermissionBarrier
 * - Boss 血量 ×1.65 / 韧性 ×1.50 缩放常量
 * - Boss 动态仇恨追踪与红色激光指示向量 CoopAggroTracker
 * - 15s 跪地流血倒计时 + 2.6m 内 2.5s 读条救援（恢复 35% 生命）
 * - 客机 +40ms 弹反网络宽容 effectiveParryWindow
 * - 队友紧凑 HUD 数据适配 buildTeammateHudState
 */
import type { Fighter } from '../battle';
import type { TeammateHudBadge } from '../ui/hud/BossHud';

export const COOP_BOSS_HP_MUL = 1.65;
export const COOP_BOSS_POSTURE_MUL = 1.50;
export const GUEST_PARRY_BONUS_SEC = 0.04;
export const DOWNED_BLEEDOUT_SEC = 15;
export const REVIVE_CHANNEL_SEC = 2.5;
export const REVIVE_RANGE_M = 2.6;
export const REVIVE_HP_RESTORE_RATIO = 0.35;

export function coopDraftSeed(runSeed: number, playerIdx: number, wave: number): number {
  return ((runSeed ^ Math.imul(playerIdx + 1, 0x9e3779b1) ^ Math.imul(wave + 1, 0x85ebca6b)) >>> 0) || 1;
}

export function effectiveParryWindow(baseSec: number, isGuest: boolean): number {
  return isGuest ? baseSec + GUEST_PARRY_BONUS_SEC : baseSec;
}

export class CoopIntermissionBarrier {
  private readonly ready: [boolean, boolean] = [false, false];

  setReady(playerIdx: 0 | 1, isReady: boolean): void {
    this.ready[playerIdx] = isReady;
  }

  isReady(playerIdx: 0 | 1): boolean {
    return this.ready[playerIdx];
  }

  bothReady(): boolean {
    return this.ready[0] && this.ready[1];
  }

  reset(): void {
    this.ready[0] = false;
    this.ready[1] = false;
  }
}

export interface AggroLaserVector {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  targetIdx: number;
}

export class CoopAggroTracker {
  private readonly dmg = new Map<number, number>();
  currentTargetIdx = 0;

  recordDamage(actorIdx: number, amount: number): void {
    if (amount <= 0) return;
    this.dmg.set(actorIdx, (this.dmg.get(actorIdx) ?? 0) + amount);
  }

  updateAggro(boss: Pick<Fighter, 'x' | 'z'>, players: readonly Fighter[]): AggroLaserVector | null {
    const alive = players.filter((p) => p.alive && p.hp > 0);
    if (alive.length === 0) return null;

    let best = alive[0];
    let bestScore = -Infinity;
    for (const p of alive) {
      const dist = Math.hypot(p.x - boss.x, p.z - boss.z);
      const dpsWeight = (this.dmg.get(p.idx) ?? 0) * 0.25;
      const proxWeight = Math.max(0, 30 - dist * 2.2);
      const score = dpsWeight + proxWeight;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    this.currentTargetIdx = best.idx;
    return {
      fromX: boss.x,
      fromZ: boss.z,
      toX: best.x,
      toZ: best.z,
      targetIdx: best.idx,
    };
  }
}

export interface DownedEntry {
  actorIdx: number;
  bleedoutRemaining: number;
  reviveProgress: number;
  perished: boolean;
}

export class CoopDownedSystem {
  private readonly entries = new Map<number, DownedEntry>();

  markDowned(actorIdx: number): void {
    if (this.entries.has(actorIdx)) return;
    this.entries.set(actorIdx, {
      actorIdx,
      bleedoutRemaining: DOWNED_BLEEDOUT_SEC,
      reviveProgress: 0,
      perished: false,
    });
  }

  getState(actorIdx: number): DownedEntry | null {
    return this.entries.get(actorIdx) ?? null;
  }

  isDowned(actorIdx: number): boolean {
    const e = this.entries.get(actorIdx);
    return !!e && !e.perished;
  }

  step(dt: number, players: readonly Fighter[]): { revived: number[]; perished: number[] } {
    const revived: number[] = [];
    const perished: number[] = [];

    for (const [actorIdx, entry] of this.entries) {
      if (entry.perished) continue;
      const target = players.find((p) => p.idx === actorIdx);
      if (!target) continue;

      // Check if an undefeated ally is within REVIVE_RANGE_M
      const rescuer = players.find(
        (p) =>
          p.idx !== actorIdx &&
          p.alive &&
          !this.isDowned(p.idx) &&
          Math.hypot(p.x - target.x, p.z - target.z) <= REVIVE_RANGE_M,
      );

      if (rescuer) {
        entry.reviveProgress += dt;
        if (entry.reviveProgress >= REVIVE_CHANNEL_SEC) {
          target.alive = true;
          target.hp = Math.max(1, Math.round(target.maxHp * REVIVE_HP_RESTORE_RATIO));
          this.entries.delete(actorIdx);
          revived.push(actorIdx);
          continue;
        }
      } else {
        entry.reviveProgress = Math.max(0, entry.reviveProgress - dt * 0.5);
        entry.bleedoutRemaining = Math.max(0, entry.bleedoutRemaining - dt);
        if (entry.bleedoutRemaining <= 0) {
          entry.perished = true;
          target.alive = false;
          target.hp = 0;
          perished.push(actorIdx);
        }
      }
    }

    return { revived, perished };
  }
}

export function buildTeammateHudState(
  ally: Pick<Fighter, 'idx' | 'hp' | 'maxHp' | 'energy' | 'alive'> & { shield?: number },
  downedState: DownedEntry | null,
  callsign = 'P2',
): TeammateHudBadge {
  const downed = !!downedState && !downedState.perished;
  return {
    callsign,
    hpRatio: ally.maxHp > 0 ? Math.max(0, Math.min(1, ally.hp / ally.maxHp)) : 0,
    shield: Math.round(ally.shield ?? ally.energy ?? 0),
    downed,
    bleedoutSec: downed ? downedState!.bleedoutRemaining : 0,
  };
}
