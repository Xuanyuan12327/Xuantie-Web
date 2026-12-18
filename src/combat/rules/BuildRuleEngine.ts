/**
 * BuildRuleEngine：确定性构筑规则引擎（S08）。
 * 约束：
 *  1) 强制注入 Rng，禁止使用 Math.random / Date.now / performance.now（ESLint 静态阻断）；
 *  2) 触发链最大深度 MAX_CHAIN_DEPTH = 3；
 *  3) 每 Tick 单角色最大触发预算 MAX_EVENTS_PER_TICK = 16；
 *  4) RuleRuntimeState 完整纳入 StateHasher 确定性哈希。
 */
import { Rng } from '../../sim/Rng';
import { StateHasher } from '../../sim/Version';
import {
  executeEffectPrimitive,
  type EffectSpec,
  type RuleActionSink,
  type RuntimeStackAccessor,
} from './EffectPrimitives';
import type { RuleEventContext, RuleHook, RuleTier } from './RuleEvents';

export const MAX_CHAIN_DEPTH = 3;
export const MAX_EVENTS_PER_TICK = 16;

export interface RuleTriggerEntry {
  hook: RuleHook;
  effects: EffectSpec[];
  custom?: (ctx: RuleEventContext, tier: RuleTier, sink: RuleActionSink, rt: RuntimeStackAccessor, rng: Rng) => void;
}

export interface RuleCardDef {
  id: string;
  name: string;
  mech: string; // MechId | 'any'
  triggers: RuleTriggerEntry[];
}

export interface EquippedRule {
  card: RuleCardDef;
  tier: RuleTier;
}

export interface RuleRuntimeState {
  /** Per-actor stack counters: key = `${actorIdx}:${stackId}` */
  stacks: Record<string, number>;
  /** Per-actor internal cooldowns: key = `${actorIdx}:${cardId}:${effectIdx}` */
  cooldowns: Record<string, number>;
  /** Per-actor event count in current tick */
  tickEvents: Record<number, number>;
  truncatedByDepth: number;
  truncatedByBudget: number;
}

export const NOOP_RULE_SINK: RuleActionSink = {
  spawnShockwave() {},
  refundSkillCd() {},
  grantHoverThrust() {},
  restoreHp() {},
  grantShield() {},
  addOverdrive() {},
  restoreEnergy() {},
  applySlow() {},
  applyBurn() {},
  applyVulnerable() {},
  resetDashCd() {},
  extendBuff() {},
  spawnDelayedSlash() {},
  chainLightning() {},
  pullEnemies() {},
  knockbackPulse() {},
  grantHaste() {},
  coolHeat() {},
  reloadAmmo() {},
  grantParryWindow() {},
};

export class BuildRuleEngine {
  private equipped = new Map<number, EquippedRule[]>();
  readonly state: RuleRuntimeState = {
    stacks: {},
    cooldowns: {},
    tickEvents: {},
    truncatedByDepth: 0,
    truncatedByBudget: 0,
  };

  constructor(
    private readonly rng: Rng,
    private sink: RuleActionSink = NOOP_RULE_SINK,
  ) {}

  setSink(sink: RuleActionSink): void {
    this.sink = sink;
  }

  equip(actorIdx: number, card: RuleCardDef, tier: RuleTier = 1): void {
    const list = this.equipped.get(actorIdx) ?? [];
    const existing = list.find((e) => e.card.id === card.id);
    if (existing) {
      existing.tier = tier;
      existing.card = card;
    } else {
      list.push({ card, tier });
      this.equipped.set(actorIdx, list);
    }
  }

  unequip(actorIdx: number, cardId: string): boolean {
    const list = this.equipped.get(actorIdx);
    if (!list) return false;
    const idx = list.findIndex((e) => e.card.id === cardId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    return true;
  }

  getEquipped(actorIdx: number): readonly EquippedRule[] {
    return this.equipped.get(actorIdx) ?? [];
  }

  clearActor(actorIdx: number): void {
    this.equipped.delete(actorIdx);
    const prefix = `${actorIdx}:`;
    for (const k of Object.keys(this.state.stacks)) {
      if (k.startsWith(prefix)) delete this.state.stacks[k];
    }
    for (const k of Object.keys(this.state.cooldowns)) {
      if (k.startsWith(prefix)) delete this.state.cooldowns[k];
    }
    delete this.state.tickEvents[actorIdx];
  }

  beginTick(dt: number): void {
    this.state.tickEvents = {};
    for (const k of Object.keys(this.state.cooldowns)) {
      const next = this.state.cooldowns[k] - dt;
      if (next <= 0) delete this.state.cooldowns[k];
      else this.state.cooldowns[k] = next;
    }
  }

  getStacks(actorIdx: number, stackId: string): number {
    return this.state.stacks[`${actorIdx}:${stackId}`] ?? 0;
  }

  addStack(actorIdx: number, stackId: string, delta: number, maxStacks: number): number {
    const k = `${actorIdx}:${stackId}`;
    const next = Math.max(0, Math.min(maxStacks, (this.state.stacks[k] ?? 0) + delta));
    if (next === 0) delete this.state.stacks[k];
    else this.state.stacks[k] = next;
    return next;
  }

  consumeStacks(actorIdx: number, stackId: string): number {
    const k = `${actorIdx}:${stackId}`;
    const cur = this.state.stacks[k] ?? 0;
    delete this.state.stacks[k];
    return cur;
  }

  emit(ctx: RuleEventContext): RuleEventContext {
    const depth = ctx.depth ?? 0;
    if (depth >= MAX_CHAIN_DEPTH) {
      this.state.truncatedByDepth++;
      return ctx;
    }
    const used = this.state.tickEvents[ctx.actorIdx] ?? 0;
    if (used >= MAX_EVENTS_PER_TICK) {
      this.state.truncatedByBudget++;
      return ctx;
    }
    this.state.tickEvents[ctx.actorIdx] = used + 1;

    const rules = this.equipped.get(ctx.actorIdx);
    if (!rules || rules.length === 0) return ctx;

    const rt: RuntimeStackAccessor = {
      addStack: (a, s, d, m) => this.addStack(a, s, d, m),
      consumeStacks: (a, s) => this.consumeStacks(a, s),
      getStacks: (a, s) => this.getStacks(a, s),
      emitSecondaryHook: (hook, nextCtx) => {
        this.emit({ ...nextCtx, hook, depth: depth + 1 });
      },
    };

    for (const eq of rules) {
      for (const trig of eq.card.triggers) {
        if (trig.hook !== ctx.hook) continue;
        for (let ei = 0; ei < trig.effects.length; ei++) {
          const eff = trig.effects[ei];
          if (eff.icd && eff.icd > 0) {
            const cdKey = `${ctx.actorIdx}:${eq.card.id}:${ei}`;
            if ((this.state.cooldowns[cdKey] ?? 0) > 0) continue;
            this.state.cooldowns[cdKey] = eff.icd;
          }
          executeEffectPrimitive(eff, eq.tier, { ...ctx, depth }, this.sink, rt, this.rng);
        }
        if (trig.custom) {
          trig.custom({ ...ctx, depth }, eq.tier, this.sink, rt, this.rng);
        }
      }
    }
    return ctx;
  }

  hashState(h: StateHasher): void {
    h.int(this.state.truncatedByDepth).int(this.state.truncatedByBudget);
    const actorIds = Array.from(this.equipped.keys()).sort((a, b) => a - b);
    h.int(actorIds.length);
    for (const aid of actorIds) {
      h.int(aid);
      const list = this.equipped.get(aid) ?? [];
      h.int(list.length);
      for (const eq of list) {
        h.str(eq.card.id).int(eq.tier);
      }
    }
    h.fields(this.state.stacks);
    const cdKeys = Object.keys(this.state.cooldowns).sort();
    h.int(cdKeys.length);
    for (const k of cdKeys) {
      h.str(k).num(this.state.cooldowns[k], 1000);
    }
  }
}
