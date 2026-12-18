/**
 * RuleEvents：确定性构筑规则引擎的 18 个规范触发钩子与上下文定义（S08）。
 * 所有时间与随机源均由模拟层通过 Rng 与固定步长 dt 注入，严禁访问非确定性 API。
 */

export const RULE_HOOKS = [
  'onBasicHit',
  'onSkillCast',
  'onSkillHit',
  'onProjectileHit',
  'onParry',
  'onGuardBreak',
  'onStatusApply',
  'onHeal',
  'onDash',
  'onAirHit',
  'onHoverTick',
  'onOverheat',
  'onTakeDamage',
  'onEnemyDown',
  'onWaveCleared',
  'onKill',
  'onCooldownQuery',
  'onMoveModifier',
] as const;

export type RuleHook = typeof RULE_HOOKS[number];

export type RuleTier = 1 | 2 | 3;

export interface RuleEventContext {
  hook: RuleHook;
  actorIdx: number;
  targetIdx?: number;
  skillSlot?: number;
  damage?: number;
  healAmount?: number;
  statusId?: string;
  airborne?: boolean;
  x?: number;
  y?: number;
  z?: number;
  dt?: number;
  /** Mutable query modifiers returned by onCooldownQuery / onMoveModifier / onTakeDamage / hit hooks. */
  dmgMul?: number;
  bonusDmg?: number;
  cdMul?: number;
  moveSpeedMul?: number;
  incomingDmgMul?: number;
  parryWindowBonus?: number;
  extraProjectiles?: number;
  /** Internal recursion depth tracked by BuildRuleEngine (clamped at MAX_CHAIN_DEPTH = 3). */
  depth?: number;
}
