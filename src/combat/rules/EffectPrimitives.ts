/**
 * EffectPrimitives：28 个原子确定性动作原语（S08）。
 * 覆盖 75% 以上规则卡与 Mk.I/II/III 阶位升级的声明式组合，不直接硬编码在 Battle 循环中。
 */
import type { RuleEventContext, RuleTier } from './RuleEvents';
import type { Rng } from '../../sim/Rng';

export const EFFECT_PRIMITIVES = [
  'spawnShockwave',
  'refundSkillCd',
  'applyStack',
  'detonateStacks',
  'grantHoverThrust',
  'restoreHp',
  'grantShield',
  'addOverdrive',
  'restoreEnergy',
  'bonusDamage',
  'damageMultiplier',
  'lifesteal',
  'applySlow',
  'applyBurn',
  'applyVulnerable',
  'resetDashCd',
  'extendBuff',
  'spawnDelayedSlash',
  'extraProjectile',
  'chainLightning',
  'pullEnemies',
  'knockbackPulse',
  'reduceIncomingDmg',
  'grantHaste',
  'coolHeat',
  'reloadAmmo',
  'grantParryWindow',
  'convertOverflowHealToShield',
] as const;

export type EffectPrimitiveId = typeof EFFECT_PRIMITIVES[number];

export interface EffectSpec {
  id: EffectPrimitiveId;
  /** Base numeric value at Mk.I; scaled automatically by tierScale(tier) unless tierValues provided. */
  value: number;
  /** Optional per-tier exact overrides [Mk.I, Mk.II, Mk.III]. */
  tierValues?: [number, number, number];
  /** Secondary numeric parameter (radius, duration, slot, maxStacks, etc.). */
  param?: number;
  /** Optional string tag (stack id, status id, buff id). */
  tag?: string;
  /** Optional deterministic trigger chance in (0, 1] evaluated via Rng. */
  chance?: number;
  /** Optional internal cooldown in seconds per actor. */
  icd?: number;
}

export interface RuleActionSink {
  spawnShockwave(actorIdx: number, x: number, z: number, radius: number, damage: number): void;
  refundSkillCd(actorIdx: number, slot: number | -1, seconds: number): void;
  grantHoverThrust(actorIdx: number, amount: number): void;
  restoreHp(actorIdx: number, amount: number, overflowShieldRatio?: number): void;
  grantShield(actorIdx: number, amount: number, duration: number): void;
  addOverdrive(actorIdx: number, amount: number): void;
  restoreEnergy(actorIdx: number, amount: number): void;
  applySlow(targetIdx: number, slow: number, duration: number): void;
  applyBurn(actorIdx: number, targetIdx: number, dps: number, duration: number): void;
  applyVulnerable(targetIdx: number, amp: number, duration: number): void;
  resetDashCd(actorIdx: number): void;
  extendBuff(actorIdx: number, buffTag: string, seconds: number): void;
  spawnDelayedSlash(actorIdx: number, x: number, z: number, damage: number, delay: number): void;
  chainLightning(actorIdx: number, targetIdx: number, damage: number, bounces: number): void;
  pullEnemies(actorIdx: number, x: number, z: number, radius: number, force: number): void;
  knockbackPulse(actorIdx: number, x: number, z: number, radius: number, force: number): void;
  grantHaste(actorIdx: number, duration: number): void;
  coolHeat(actorIdx: number, amount: number): void;
  reloadAmmo(actorIdx: number, amount: number): void;
  grantParryWindow(actorIdx: number, bonusSec: number): void;
}

export interface RuntimeStackAccessor {
  addStack(actorIdx: number, stackId: string, delta: number, maxStacks: number): number;
  consumeStacks(actorIdx: number, stackId: string): number;
  getStacks(actorIdx: number, stackId: string): number;
  emitSecondaryHook(hook: 'onStatusApply' | 'onHeal', ctx: RuleEventContext): void;
}

export function resolveTierValue(spec: EffectSpec, tier: RuleTier): number {
  if (spec.tierValues) return spec.tierValues[tier - 1] ?? spec.value;
  const mul = tier === 1 ? 1 : tier === 2 ? 1.35 : 1.75;
  return +(spec.value * mul).toFixed(3);
}

/** Execute one deterministic effect primitive against context, sink, and stack state. */
export function executeEffectPrimitive(
  spec: EffectSpec,
  tier: RuleTier,
  ctx: RuleEventContext,
  sink: RuleActionSink,
  rt: RuntimeStackAccessor,
  rng: Rng,
): void {
  if (spec.chance !== undefined && spec.chance < 1) {
    if (rng.next() > spec.chance) return;
  }
  const v = resolveTierValue(spec, tier);
  const p = spec.param ?? 0;
  const tag = spec.tag ?? 'default';
  const ax = ctx.x ?? 0;
  const az = ctx.z ?? 0;
  const target = ctx.targetIdx ?? -1;

  switch (spec.id) {
    case 'spawnShockwave':
      sink.spawnShockwave(ctx.actorIdx, ax, az, p > 0 ? p : 3.0, v);
      break;
    case 'refundSkillCd':
      sink.refundSkillCd(ctx.actorIdx, p >= 0 ? Math.floor(p) : -1, v);
      break;
    case 'applyStack': {
      const maxS = p > 0 ? Math.floor(p) : 5;
      rt.addStack(ctx.actorIdx, tag, Math.max(1, Math.round(v)), maxS);
      rt.emitSecondaryHook('onStatusApply', {
        ...ctx,
        hook: 'onStatusApply',
        statusId: tag,
        depth: (ctx.depth ?? 0) + 1,
      });
      break;
    }
    case 'detonateStacks': {
      const stacks = rt.consumeStacks(ctx.actorIdx, tag);
      if (stacks > 0) {
        const total = v * stacks;
        ctx.bonusDmg = (ctx.bonusDmg ?? 0) + total;
        if (p > 0) sink.spawnShockwave(ctx.actorIdx, ax, az, p, total);
      }
      break;
    }
    case 'grantHoverThrust':
      sink.grantHoverThrust(ctx.actorIdx, v);
      break;
    case 'restoreHp':
      sink.restoreHp(ctx.actorIdx, v, p > 0 ? p : 0);
      rt.emitSecondaryHook('onHeal', {
        ...ctx,
        hook: 'onHeal',
        healAmount: v,
        depth: (ctx.depth ?? 0) + 1,
      });
      break;
    case 'grantShield':
      sink.grantShield(ctx.actorIdx, v, p > 0 ? p : 4);
      break;
    case 'addOverdrive':
      sink.addOverdrive(ctx.actorIdx, v);
      break;
    case 'restoreEnergy':
      sink.restoreEnergy(ctx.actorIdx, v);
      break;
    case 'bonusDamage':
      ctx.bonusDmg = (ctx.bonusDmg ?? 0) + v;
      break;
    case 'damageMultiplier':
      ctx.dmgMul = (ctx.dmgMul ?? 1) * (1 + v);
      break;
    case 'lifesteal': {
      const base = Math.max(0, ctx.damage ?? 0);
      const heal = Math.round(base * v);
      if (heal > 0) {
        sink.restoreHp(ctx.actorIdx, heal, p > 0 ? p : 0);
        rt.emitSecondaryHook('onHeal', {
          ...ctx,
          hook: 'onHeal',
          healAmount: heal,
          depth: (ctx.depth ?? 0) + 1,
        });
      }
      break;
    }
    case 'applySlow':
      if (target >= 0) {
        sink.applySlow(target, Math.max(0.1, Math.min(0.95, 1 - v)), p > 0 ? p : 1.5);
        rt.emitSecondaryHook('onStatusApply', { ...ctx, hook: 'onStatusApply', statusId: 'slow', depth: (ctx.depth ?? 0) + 1 });
      }
      break;
    case 'applyBurn':
      if (target >= 0) {
        sink.applyBurn(ctx.actorIdx, target, v, p > 0 ? p : 3.0);
        rt.emitSecondaryHook('onStatusApply', { ...ctx, hook: 'onStatusApply', statusId: 'burn', depth: (ctx.depth ?? 0) + 1 });
      }
      break;
    case 'applyVulnerable':
      if (target >= 0) {
        sink.applyVulnerable(target, v, p > 0 ? p : 3.0);
        rt.emitSecondaryHook('onStatusApply', { ...ctx, hook: 'onStatusApply', statusId: 'vulnerable', depth: (ctx.depth ?? 0) + 1 });
      }
      break;
    case 'resetDashCd':
      sink.resetDashCd(ctx.actorIdx);
      break;
    case 'extendBuff':
      sink.extendBuff(ctx.actorIdx, tag, v);
      break;
    case 'spawnDelayedSlash':
      sink.spawnDelayedSlash(ctx.actorIdx, ax, az, v, p > 0 ? p : 0.45);
      break;
    case 'extraProjectile':
      ctx.extraProjectiles = (ctx.extraProjectiles ?? 0) + Math.max(1, Math.round(v));
      break;
    case 'chainLightning':
      if (target >= 0) sink.chainLightning(ctx.actorIdx, target, v, p > 0 ? Math.floor(p) : 2);
      break;
    case 'pullEnemies':
      sink.pullEnemies(ctx.actorIdx, ax, az, p > 0 ? p : 4.5, v);
      break;
    case 'knockbackPulse':
      sink.knockbackPulse(ctx.actorIdx, ax, az, p > 0 ? p : 3.5, v);
      break;
    case 'reduceIncomingDmg':
      ctx.incomingDmgMul = (ctx.incomingDmgMul ?? 1) * Math.max(0.1, 1 - v);
      break;
    case 'grantHaste':
      sink.grantHaste(ctx.actorIdx, v);
      break;
    case 'coolHeat':
      sink.coolHeat(ctx.actorIdx, v);
      break;
    case 'reloadAmmo':
      sink.reloadAmmo(ctx.actorIdx, v);
      break;
    case 'grantParryWindow':
      ctx.parryWindowBonus = (ctx.parryWindowBonus ?? 0) + v;
      sink.grantParryWindow(ctx.actorIdx, v);
      break;
    case 'convertOverflowHealToShield': {
      const amt = Math.max(0, ctx.healAmount ?? 0) * v;
      if (amt > 0) sink.grantShield(ctx.actorIdx, amt, p > 0 ? p : 5);
      break;
    }
  }
}
