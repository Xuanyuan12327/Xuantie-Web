/**
 * Act1Content：Act 1 垂直切片构筑内容集（S17）。
 * 包含：
 *  - 4 个规则玄核（ACT1_RULE_CORES）
 *  - 25 张核心规则卡（7 赤刃 / 7 雷炮 / 7 铁壁 / 4 通用，全部基于 EffectPrimitives + Mk.I/II/III）
 *  - 6 件遗物（ACT1_RELICS）
 *  - 4 个叙事抉择事件（ACT1_EVENTS）
 */
import type { MechId } from '../config';
import { Rng } from '../sim/Rng';
import type { RuleCardDef } from '../combat/rules/BuildRuleEngine';

export const ACT1_RULE_CORES: RuleCardDef[] = [
  {
    id: 'core_striker',
    name: '破军玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onSkillHit', effects: [{ id: 'damageMultiplier', value: 0.12 }, { id: 'addOverdrive', value: 4 }] },
    ],
  },
  {
    id: 'core_bulwark',
    name: '玄武玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onParry', effects: [{ id: 'restoreHp', value: 10 }, { id: 'grantShield', value: 15, param: 3 }] },
    ],
  },
  {
    id: 'core_zephyr',
    name: '疾风玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onDash', effects: [{ id: 'grantHoverThrust', value: 16 }, { id: 'grantHaste', value: 1.4 }] },
    ],
  },
  {
    id: 'core_conduit',
    name: '天枢玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onSkillCast', effects: [{ id: 'addOverdrive', value: 6 }, { id: 'restoreEnergy', value: 10 }] },
    ],
  },
];

export const ACT1_RULE_CARDS: RuleCardDef[] = [
  // ---- 赤刃 Blade (7) ----
  { id: 'a1_b_crimson_arc', name: '赤月余波', mech: 'blade', triggers: [{ hook: 'onSkillHit', effects: [{ id: 'spawnShockwave', value: 12, param: 3.0 }] }] },
  { id: 'a1_b_shadow_step', name: '影步留痕', mech: 'blade', triggers: [{ hook: 'onDash', effects: [{ id: 'spawnDelayedSlash', value: 14, param: 0.45 }] }] },
  { id: 'a1_b_blood_echo', name: '嗜血回响', mech: 'blade', triggers: [{ hook: 'onKill', effects: [{ id: 'refundSkillCd', value: 6, param: 0 }, { id: 'restoreEnergy', value: 20 }] }] },
  { id: 'a1_b_air_reap', name: '飞燕断空', mech: 'blade', triggers: [{ hook: 'onAirHit', effects: [{ id: 'bonusDamage', value: 6 }, { id: 'grantHoverThrust', value: 12 }] }] },
  { id: 'a1_b_parry_draw', name: '居合反斩', mech: 'blade', triggers: [{ hook: 'onParry', effects: [{ id: 'applyStack', value: 1, param: 3, tag: 'iai' }, { id: 'grantHaste', value: 2.0 }] }] },
  { id: 'a1_b_iai_release', name: '拔刀爆发', mech: 'blade', triggers: [{ hook: 'onSkillCast', effects: [{ id: 'detonateStacks', value: 10, param: 3.2, tag: 'iai' }] }] },
  { id: 'a1_b_lifesteal', name: '赤刃汲血', mech: 'blade', triggers: [{ hook: 'onBasicHit', effects: [{ id: 'lifesteal', value: 0.08 }] }] },

  // ---- 雷炮 Cannon (7) ----
  { id: 'a1_c_double_bolt', name: '双联脉冲', mech: 'cannon', triggers: [{ hook: 'onBasicHit', effects: [{ id: 'applyStack', value: 1, param: 4, tag: 'flux' }] }] },
  { id: 'a1_c_flux_burst', name: '过载电磁震', mech: 'cannon', triggers: [{ hook: 'onSkillCast', effects: [{ id: 'detonateStacks', value: 9, param: 3.5, tag: 'flux' }] }] },
  { id: 'a1_c_rail_arc', name: '链式电弧', mech: 'cannon', triggers: [{ hook: 'onProjectileHit', effects: [{ id: 'chainLightning', value: 10, param: 2 }] }] },
  { id: 'a1_c_cool_loop', name: '超导散热', mech: 'cannon', triggers: [{ hook: 'onOverheat', effects: [{ id: 'reloadAmmo', value: 4 }, { id: 'refundSkillCd', value: 2.5, param: 1 }] }] },
  { id: 'a1_c_vortex', name: '磁暴聚拢', mech: 'cannon', triggers: [{ hook: 'onSkillHit', effects: [{ id: 'pullEnemies', value: 5, param: 4.5 }] }] },
  { id: 'a1_c_slow_shell', name: '静滞弹芯', mech: 'cannon', triggers: [{ hook: 'onProjectileHit', effects: [{ id: 'applySlow', value: 0.3, param: 1.6 }] }] },
  { id: 'a1_c_charge_kill', name: '回收电容', mech: 'cannon', triggers: [{ hook: 'onKill', effects: [{ id: 'refundSkillCd', value: 3, param: 1 }, { id: 'addOverdrive', value: 14 }] }] },

  // ---- 铁壁 Tank (7) ----
  { id: 'a1_t_parry_quake', name: '震山反冲', mech: 'tank', triggers: [{ hook: 'onParry', effects: [{ id: 'spawnShockwave', value: 20, param: 3.4 }, { id: 'knockbackPulse', value: 6, param: 3.4 }] }] },
  { id: 'a1_t_fort_aegis', name: '磐石减伤', mech: 'tank', triggers: [{ hook: 'onTakeDamage', effects: [{ id: 'reduceIncomingDmg', value: 0.14 }] }] },
  { id: 'a1_t_slam_burn', name: '熔震余烬', mech: 'tank', triggers: [{ hook: 'onSkillHit', effects: [{ id: 'applyBurn', value: 7, param: 3.0 }] }] },
  { id: 'a1_t_shield_heal', name: '堡垒修复', mech: 'tank', triggers: [{ hook: 'onHeal', effects: [{ id: 'convertOverflowHealToShield', value: 0.5, param: 4 }] }] },
  { id: 'a1_t_crush_vuln', name: '碎甲震慑', mech: 'tank', triggers: [{ hook: 'onGuardBreak', effects: [{ id: 'applyVulnerable', value: 0.25, param: 3.5 }] }] },
  { id: 'a1_t_parry_win', name: '广域格挡', mech: 'tank', triggers: [{ hook: 'onSkillCast', effects: [{ id: 'grantParryWindow', value: 0.08 }] }] },
  { id: 'a1_t_heavy_stack', name: '重装蓄压', mech: 'tank', triggers: [{ hook: 'onBasicHit', effects: [{ id: 'applyStack', value: 1, param: 5, tag: 'armor_charge' }, { id: 'restoreEnergy', value: 4 }] }] },

  // ---- 通用 Any (4) ----
  { id: 'a1_g_dash_reset', name: '灵动回路', mech: 'any', triggers: [{ hook: 'onParry', effects: [{ id: 'resetDashCd', value: 1 }] }] },
  { id: 'a1_g_sky_fuel', name: '空战推进芯', mech: 'any', triggers: [{ hook: 'onAirHit', effects: [{ id: 'grantHoverThrust', value: 18 }, { id: 'addOverdrive', value: 5 }] }] },
  { id: 'a1_g_vital_surge', name: '战场汲能', mech: 'any', triggers: [{ hook: 'onEnemyDown', effects: [{ id: 'restoreHp', value: 14 }, { id: 'restoreEnergy', value: 15 }] }] },
  { id: 'a1_g_exec_amp', name: '趁虚而入', mech: 'any', triggers: [{ hook: 'onStatusApply', effects: [{ id: 'bonusDamage', value: 5 }] }] },
];

export interface Act1RelicDef {
  id: string;
  name: string;
  desc: string;
  card: RuleCardDef;
}

export const ACT1_RELICS: Act1RelicDef[] = [
  {
    id: 'relic_iron_talisman',
    name: '山门铁符',
    desc: '精准弹反时回复 12 点生命并触发小型震荡。',
    card: { id: 'relic_iron_talisman', name: '山门铁符', mech: 'any', triggers: [{ hook: 'onParry', effects: [{ id: 'restoreHp', value: 12 }, { id: 'spawnShockwave', value: 10, param: 2.5 }] }] },
  },
  {
    id: 'relic_sky_feather',
    name: '玄羽推进器',
    desc: '空中命中额外回复 20 推进值。',
    card: { id: 'relic_sky_feather', name: '玄羽推进器', mech: 'any', triggers: [{ hook: 'onAirHit', effects: [{ id: 'grantHoverThrust', value: 20 }] }] },
  },
  {
    id: 'relic_ember_core',
    name: '余烬火种',
    desc: '技能命中附加灼烧伤害。',
    card: { id: 'relic_ember_core', name: '余烬火种', mech: 'any', triggers: [{ hook: 'onSkillHit', effects: [{ id: 'applyBurn', value: 6, param: 2.5 }] }] },
  },
  {
    id: 'relic_clockwork',
    name: '机械怀表',
    desc: '击杀敌人返还全技能 1.5 秒冷却。',
    card: { id: 'relic_clockwork', name: '机械怀表', mech: 'any', triggers: [{ hook: 'onKill', effects: [{ id: 'refundSkillCd', value: 1.5, param: -1 }] }] },
  },
  {
    id: 'relic_capacitor',
    name: '蓄能电容',
    desc: '冲刺后立即回复 8 点防御能量。',
    card: { id: 'relic_capacitor', name: '蓄能电容', mech: 'any', triggers: [{ hook: 'onDash', effects: [{ id: 'restoreEnergy', value: 8 }] }] },
  },
  {
    id: 'relic_blood_oath',
    name: '战意铭牌',
    desc: '普攻命中附加 +4 点固定伤害。',
    card: { id: 'relic_blood_oath', name: '战意铭牌', mech: 'any', triggers: [{ hook: 'onBasicHit', effects: [{ id: 'bonusDamage', value: 4 }] }] },
  },
];

export interface Act1EventOption {
  id: string;
  label: string;
  shardsDelta: number;
  hpRatioDelta: number;
  grantRandomCard?: boolean;
  grantRelic?: boolean;
}

export interface Act1EventDef {
  id: string;
  title: string;
  desc: string;
  options: [Act1EventOption, Act1EventOption];
}

export const ACT1_EVENTS: Act1EventDef[] = [
  {
    id: 'ev_broken_shrine',
    title: '残破剑冢',
    desc: '断剑之间仍流淌微弱玄铁脉动，你选择献出碎片祈求共鸣，还是拆解残骸？',
    options: [
      { id: 'pray', label: '献祭 45 碎片换取随机规则卡', shardsDelta: -45, hpRatioDelta: 0, grantRandomCard: true },
      { id: 'salvage', label: '拆解残剑获取 75 星骸碎片', shardsDelta: 75, hpRatioDelta: -0.08 },
    ],
  },
  {
    id: 'ev_forge_well',
    title: '山门灵泉',
    desc: '冷却液与灵脉泉水交汇，可修复装甲或淬炼核心。',
    options: [
      { id: 'repair', label: '浸泡装甲恢复 35% 生命', shardsDelta: 0, hpRatioDelta: 0.35 },
      { id: 'temper', label: '消耗 15% 生命获取 90 碎片', shardsDelta: 90, hpRatioDelta: -0.15 },
    ],
  },
  {
    id: 'ev_wandering_smith',
    title: '行商机匠',
    desc: '戴着铜面具的机匠正清点遗落遗物。',
    options: [
      { id: 'buy_relic', label: '支付 100 碎片购入遗物', shardsDelta: -100, hpRatioDelta: 0, grantRelic: true },
      { id: 'trade', label: '交换备用零件获得 50 碎片', shardsDelta: 50, hpRatioDelta: 0 },
    ],
  },
  {
    id: 'ev_echo_mirror',
    title: '镇岳试炼碑',
    desc: '石碑映出镇岳宗师的往昔剑意。',
    options: [
      { id: 'accept', label: '直面剑意：损失 12% 生命换取随机卡', shardsDelta: 0, hpRatioDelta: -0.12, grantRandomCard: true },
      { id: 'bypass', label: '铭记路线：稳妥恢复 15% 生命', shardsDelta: 0, hpRatioDelta: 0.15 },
    ],
  },
];

export function rollAct1RewardCards(
  mech: MechId,
  ownedIds: readonly string[],
  seed: number,
  step: number,
): RuleCardDef[] {
  const rng = new Rng(((seed ^ Math.imul(step + 1, 0x85ebca6b)) >>> 0) || 1);
  const owned = new Set(ownedIds);
  const pool = ACT1_RULE_CARDS.filter((c) => (c.mech === mech || c.mech === 'any') && !owned.has(c.id));
  const fallback = pool.length >= 3 ? pool : ACT1_RULE_CARDS.filter((c) => c.mech === mech || c.mech === 'any');
  const shuffled = fallback.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  return shuffled.slice(0, 3);
}
