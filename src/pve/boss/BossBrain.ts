/**
 * BossBrain：确定性 Boss 效用评分状态机与韧性处决驱动器（S14 + M3-04）。
 * 管理距离/玩家状态 Utility Scoring 选招、三段式公平读招（Aim Lock Cutoff 截断追踪）、
 * 攻击生效、收招破绽窗口、韧性清空 3.5s ×1.5 跪地处决及阶段转换。
 */
import { Rng } from '../../sim/Rng';
import type { BossDef, BossMoveDef, BossPhaseDef } from './BossDefs';
import { resolveTelegraphStyle, type ColorblindPreset, type TelegraphStyle } from './BossTelegraph';

export type BossBrainState =
  | 'idle'
  | 'windup'
  | 'active'
  | 'recovery'
  | 'punish'
  | 'staggered'
  | 'phase_transition';

export interface BossBrainContext {
  dist?: number;
  targetAirborne?: boolean;
  targetGuarding?: boolean;
  hasLos?: boolean;
}

export interface BossStepOutput {
  state: BossBrainState;
  activeMove: BossMoveDef | null;
  telegraph: TelegraphStyle | null;
  strikeTriggered: boolean;
  aimLocked: boolean;
  phaseChangedTo: number | null;
  arenaEvent: string | null;
  staggerRemaining: number;
  incomingDamageMul: number;
}

export function aimLockCutoffSec(windupSec: number): number {
  return Math.min(0.18, Math.max(0.08, windupSec * 0.35));
}

export function scoreMoveUtility(
  move: BossMoveDef,
  phase: number,
  lastMoveId: string,
  recentMoves: readonly string[],
  cooldownRem: number,
  ctx?: BossBrainContext,
): number {
  let score = 1.0;

  if (ctx?.dist !== undefined) {
    const effRange = Math.max(2.5, move.range);
    const ratio = ctx.dist / effRange;
    if (ratio <= 1.1) {
      // Moves whose optimal range fits current distance score strongly higher
      score *= Math.max(0.65, 1.85 - 0.55 * Math.abs(ratio - 0.65));
    } else {
      // Heavily penalize short-range melee when player is kiting far away
      score *= Math.max(0.08, 1.0 / (1 + (ratio - 1.1) * 3.2));
    }
  }

  if (ctx?.targetGuarding && move.kind === 'unblockable') {
    score *= 1.7;
  }
  if (ctx?.targetAirborne && (move.kind === 'zone' || move.arcDeg >= 180)) {
    score *= 1.45;
  }
  if (ctx?.hasLos === false && move.kind === 'zone') {
    score *= 1.45;
  }
  if ((move.phaseMin ?? 1) >= 2 && phase >= 2) {
    score *= 1.35;
  }

  if (move.id === lastMoveId) score *= 0.1;
  else if (recentMoves.includes(move.id)) score *= 0.55;
  if (cooldownRem > 0) score *= 0.35;

  return Math.max(0.01, score);
}

export class BossBrain {
  state: BossBrainState = 'idle';
  stateT = 0;
  phase = 1;
  posture: number;
  maxPosture: number;
  currentMove: BossMoveDef | null = null;
  private strikeDone = false;
  private idleDelay = 0.6;
  private lastMoveId = '';
  private recentMoves: string[] = [];
  private moveCooldowns = new Map<string, number>();
  private triggeredEvents = new Set<string>();

  constructor(
    public readonly def: BossDef,
    private readonly rng: Rng,
    private colorblind: ColorblindPreset = 'standard',
    postureMul = 1,
  ) {
    this.maxPosture = Math.round(def.maxPosture * postureMul);
    this.posture = this.maxPosture;
  }

  setColorblindPreset(preset: ColorblindPreset): void {
    this.colorblind = preset;
  }

  incomingDamageMultiplier(): number {
    return this.state === 'staggered' ? this.def.staggerDmgMul : 1.0;
  }

  /** Apply parry posture damage; returns true if posture broke into 3.5s stagger. */
  onParried(move?: BossMoveDef | null): boolean {
    const m = move ?? this.currentMove;
    const dmg = m ? Math.max(15, m.postureOnParry) : 25;
    this.posture = Math.max(0, this.posture - dmg);
    if (this.posture <= 0 && this.state !== 'staggered') {
      this.enterStagger();
      return true;
    }
    return false;
  }

  applyPostureDamage(amount: number): boolean {
    if (this.state === 'staggered') return false;
    this.posture = Math.max(0, this.posture - Math.max(0, amount));
    if (this.posture <= 0) {
      this.enterStagger();
      return true;
    }
    return false;
  }

  private enterStagger(): void {
    this.state = 'staggered';
    this.stateT = 0;
    this.currentMove = null;
    this.strikeDone = false;
  }

  private currentPhaseDef(): BossPhaseDef {
    return this.def.phases.find((p) => p.phase === this.phase) ?? this.def.phases[0];
  }

  pickNextMove(ctx?: BossBrainContext): BossMoveDef | null {
    const pDef = this.currentPhaseDef();
    const candidates = pDef.moveIds
      .map((id) => this.def.moves[id])
      .filter((m): m is BossMoveDef => !!m && (!m.phaseMin || m.phaseMin <= this.phase));
    if (candidates.length === 0) return null;

    const pool = candidates.length > 1 && !ctx
      ? candidates.filter((m) => m.id !== this.lastMoveId)
      : candidates;

    const weights = pool.map((m) =>
      scoreMoveUtility(m, this.phase, this.lastMoveId, this.recentMoves, this.moveCooldowns.get(m.id) ?? 0, ctx),
    );
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rng.next() * total;
    let chosen = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        chosen = pool[i];
        break;
      }
    }
    this.lastMoveId = chosen.id;
    this.recentMoves.push(chosen.id);
    if (this.recentMoves.length > 2) this.recentMoves.shift();
    this.moveCooldowns.set(chosen.id, 2.2);
    return chosen;
  }

  step(dt: number, hpRatio: number, ctx?: BossBrainContext): BossStepOutput {
    this.stateT += dt;
    for (const [k, rem] of this.moveCooldowns) {
      const next = rem - dt;
      if (next <= 0) this.moveCooldowns.delete(k);
      else this.moveCooldowns.set(k, next);
    }

    let strikeTriggered = false;
    let phaseChangedTo: number | null = null;
    let arenaEvent: string | null = null;

    // Check phase transitions (ordered by lowest threshold matching current hpRatio)
    for (const ph of this.def.phases) {
      if (ph.phase > this.phase && hpRatio <= ph.hpThreshold) {
        this.phase = ph.phase;
        phaseChangedTo = ph.phase;
        if (ph.arenaEvent && !this.triggeredEvents.has(ph.arenaEvent)) {
          this.triggeredEvents.add(ph.arenaEvent);
          arenaEvent = ph.arenaEvent;
        }
        if (this.state !== 'staggered') {
          this.state = 'phase_transition';
          this.stateT = 0;
          this.currentMove = null;
        }
      }
    }

    if (this.state === 'staggered') {
      if (this.stateT >= this.def.staggerDur) {
        this.posture = this.maxPosture;
        this.state = 'idle';
        this.stateT = 0;
        this.idleDelay = 0.45;
      }
    } else if (this.state === 'phase_transition') {
      if (this.stateT >= 0.9) {
        this.state = 'idle';
        this.stateT = 0;
        this.idleDelay = 0.25;
      }
    } else if (this.state === 'idle') {
      if (this.stateT >= this.idleDelay) {
        this.currentMove = this.pickNextMove(ctx);
        if (this.currentMove) {
          this.state = 'windup';
          this.stateT = 0;
          this.strikeDone = false;
        }
      }
    } else if (this.state === 'windup') {
      const m = this.currentMove;
      if (!m) {
        this.state = 'idle';
        this.stateT = 0;
      } else if (this.stateT >= m.windup) {
        this.state = 'active';
        this.stateT = 0;
      }
    } else if (this.state === 'active') {
      const m = this.currentMove;
      if (!m) {
        this.state = 'idle';
        this.stateT = 0;
      } else {
        if (!this.strikeDone) {
          this.strikeDone = true;
          strikeTriggered = true;
        }
        if (this.stateT >= m.active) {
          this.state = 'recovery';
          this.stateT = 0;
        }
      }
    } else if (this.state === 'recovery') {
      const m = this.currentMove;
      if (!m || this.stateT >= m.recovery) {
        this.state = 'punish';
        this.stateT = 0;
      }
    } else if (this.state === 'punish') {
      const win = this.currentMove?.punishWindow ?? 0.9;
      if (this.stateT >= win) {
        this.currentMove = null;
        this.state = 'idle';
        this.stateT = 0;
        this.idleDelay = 0.35;
      }
    }

    const cutoff = this.currentMove ? aimLockCutoffSec(this.currentMove.windup) : 0;
    const aimLocked =
      this.state === 'active' ||
      (this.state === 'windup' && this.currentMove !== null && this.stateT >= Math.max(0, this.currentMove.windup - cutoff));

    const telegraph = this.state === 'windup' && this.currentMove
      ? resolveTelegraphStyle(this.currentMove.kind, this.colorblind)
      : null;

    return {
      state: this.state,
      activeMove: this.currentMove,
      telegraph,
      strikeTriggered,
      aimLocked,
      phaseChangedTo,
      arenaEvent,
      staggerRemaining: this.state === 'staggered' ? Math.max(0, this.def.staggerDur - this.stateT) : 0,
      incomingDamageMul: this.incomingDamageMultiplier(),
    };
  }
}
