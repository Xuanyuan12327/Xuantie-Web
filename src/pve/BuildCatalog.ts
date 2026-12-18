/**
 * BuildCatalog：1.0 全量构筑库（S24）。
 * - 8 个规则玄核（RULE_CORES）
 * - 170 张规则卡（RULE_CARDS：7 机 × 18 专属 = 126 张 + 44 张通用卡，每机 ≥ 2 条流派线，100% 基于 RuleHook + EffectPrimitives）
 * - 24 件遗物（RELIC_CATALOG）
 * - 16 个叙事抉择事件（EVENT_CATALOG，含正负博弈与诅咒分支）
 */
import type { MechId } from '../config';
import { getLocale, type Locale } from '../i18n';
import { Rng } from '../sim/Rng';
import type { RuleCardDef } from '../combat/rules/BuildRuleEngine';
import type { RuleHook, RuleTier } from '../combat/rules/RuleEvents';
import { resolveTierValue, type EffectPrimitiveId, type EffectSpec } from '../combat/rules/EffectPrimitives';
import {
  ACT1_EVENTS,
  ACT1_RELICS,
  ACT1_RULE_CARDS,
  ACT1_RULE_CORES,
  type Act1RelicDef,
} from './Act1Content';

export interface CatalogRuleCardDef extends RuleCardDef {
  archetype: string;
  tierNotes: [string, string, string];
}

export interface CatalogRelicDef extends Act1RelicDef {
  rarity: 'common' | 'rare' | 'boss';
}

export interface CatalogEventOption {
  id: string;
  label: string;
  shardsDelta: number;
  hpRatioDelta: number;
  grantRandomCard?: boolean;
  grantRelic?: boolean;
  curseTag?: string;
}

export interface CatalogEventDef {
  id: string;
  title: string;
  desc: string;
  options: [CatalogEventOption, CatalogEventOption];
}

function makeCard(
  id: string,
  name: string,
  mech: string,
  archetype: string,
  hook: RuleHook,
  effects: EffectSpec[],
  tierNotes: [string, string, string] = ['Mk.I 基础触发', 'Mk.II 强化倍率 +35%', 'Mk.III 终极阈值 +75%'],
): CatalogRuleCardDef {
  return {
    id,
    name,
    mech,
    archetype,
    tierNotes,
    triggers: [{ hook, effects }],
  };
}

export const RULE_CORES: RuleCardDef[] = [
  ...ACT1_RULE_CORES,
  {
    id: 'core_overheat',
    name: '熔炉玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onOverheat', effects: [{ id: 'coolHeat', value: 28 }, { id: 'spawnShockwave', value: 22, param: 3.8 }] },
    ],
  },
  {
    id: 'core_reaper',
    name: '噬魂玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onKill', effects: [{ id: 'restoreHp', value: 16 }, { id: 'addOverdrive', value: 10 }] },
    ],
  },
  {
    id: 'core_prism',
    name: '折光玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onProjectileHit', effects: [{ id: 'chainLightning', value: 9, param: 2 }, { id: 'applyVulnerable', value: 0.14, param: 2.5 }] },
    ],
  },
  {
    id: 'core_tempest',
    name: '惊雷玄核·初型',
    mech: 'any',
    triggers: [
      { hook: 'onAirHit', effects: [{ id: 'grantHoverThrust', value: 18 }, { id: 'damageMultiplier', value: 0.16 }] },
    ],
  },
];

type RawCardSpec = [
  id: string,
  name: string,
  archetype: string,
  hook: RuleHook,
  effects: EffectSpec[],
];

function buildCardsForMech(mech: MechId | 'any', specs: RawCardSpec[]): CatalogRuleCardDef[] {
  return specs.map(([id, name, archetype, hook, effects]) => makeCard(id, name, mech, archetype, hook, effects));
}

// Convert Act 1 cards preserving exact IDs/triggers while attaching archetypes
const ACT1_ARCHETYPE_MAP: Record<string, string> = {
  a1_b_crimson_arc: 'blood_tempest',
  a1_b_shadow_step: 'iai_parry',
  a1_b_blood_echo: 'blood_tempest',
  a1_b_air_reap: 'sky_reap',
  a1_b_parry_draw: 'iai_parry',
  a1_b_iai_release: 'iai_parry',
  a1_b_lifesteal: 'blood_tempest',
  a1_c_double_bolt: 'flux_overload',
  a1_c_flux_burst: 'flux_overload',
  a1_c_rail_arc: 'rail_siege',
  a1_c_cool_loop: 'flux_overload',
  a1_c_vortex: 'rail_siege',
  a1_c_slow_shell: 'rail_siege',
  a1_c_charge_kill: 'rail_siege',
  a1_t_parry_quake: 'fortress_counter',
  a1_t_fort_aegis: 'molten_bastion',
  a1_t_slam_burn: 'molten_bastion',
  a1_t_shield_heal: 'molten_bastion',
  a1_t_crush_vuln: 'fortress_counter',
  a1_t_parry_win: 'fortress_counter',
  a1_t_heavy_stack: 'fortress_counter',
  a1_g_dash_reset: 'universal_tempo',
  a1_g_sky_fuel: 'universal_aerial',
  a1_g_vital_surge: 'universal_sustain',
  a1_g_exec_amp: 'universal_status',
};

const EXTRA_MECH_CARDS: CatalogRuleCardDef[] = [
  // ---- BLADE (+11 = 18 total) ----
  ...buildCardsForMech('blade', [
    ['b_iai_flash', '刹那居合', 'iai_parry', 'onParry', [{ id: 'grantParryWindow', value: 0.06 }, { id: 'applyStack', value: 2, param: 6, tag: 'iai' }]],
    ['b_iai_execute', '断岳斩钢', 'iai_parry', 'onSkillHit', [{ id: 'detonateStacks', value: 12, param: 3.6, tag: 'iai' }]],
    ['b_iai_counter_rush', '反击步法', 'iai_parry', 'onParry', [{ id: 'resetDashCd', value: 1 }, { id: 'restoreEnergy', value: 14 }]],
    ['b_blood_rend', '裂血斩痕', 'blood_tempest', 'onBasicHit', [{ id: 'applyBurn', value: 6, param: 2.5 }, { id: 'addOverdrive', value: 3 }]],
    ['b_blood_harvest', '红莲收割', 'blood_tempest', 'onEnemyDown', [{ id: 'restoreHp', value: 16 }, { id: 'grantHaste', value: 1.8 }]],
    ['b_blood_berserk', '赤潮沸腾', 'blood_tempest', 'onTakeDamage', [{ id: 'addOverdrive', value: 12 }, { id: 'damageMultiplier', value: 0.14 }]],
    ['b_sky_dive_wave', '燕返震空', 'sky_reap', 'onAirHit', [{ id: 'spawnShockwave', value: 14, param: 3.2 }, { id: 'applyVulnerable', value: 0.16, param: 2.5 }]],
    ['b_sky_hang', '踏空借力', 'sky_reap', 'onAirHit', [{ id: 'refundSkillCd', value: 1.1, param: 0 }, { id: 'grantHoverThrust', value: 16 }]],
    ['b_dash_draw', '瞬步拔刀', 'iai_parry', 'onDash', [{ id: 'bonusDamage', value: 8 }, { id: 'grantHaste', value: 1.2 }]],
    ['b_guard_cleave', '破防劈砍', 'blood_tempest', 'onGuardBreak', [{ id: 'spawnDelayedSlash', value: 20, param: 0.35 }]],
    ['b_tempo_blade', '疾刀连律', 'iai_parry', 'onCooldownQuery', [{ id: 'refundSkillCd', value: 0.8, param: 0 }, { id: 'addOverdrive', value: 4 }]],
  ]),

  // ---- CANNON (+11 = 18 total) ----
  ...buildCardsForMech('cannon', [
    ['c_flux_overload', '高能超载', 'flux_overload', 'onSkillCast', [{ id: 'damageMultiplier', value: 0.18 }, { id: 'addOverdrive', value: 8 }]],
    ['c_flux_discharge', '弧光泄压', 'flux_overload', 'onOverheat', [{ id: 'spawnShockwave', value: 18, param: 4.0 }, { id: 'coolHeat', value: 30 }]],
    ['c_flux_capacitor', '储能弹仓', 'flux_overload', 'onBasicHit', [{ id: 'reloadAmmo', value: 1 }, { id: 'applyStack', value: 1, param: 6, tag: 'flux' }]],
    ['c_rail_pierce', '磁轨贯通', 'rail_siege', 'onProjectileHit', [{ id: 'bonusDamage', value: 7 }, { id: 'applyVulnerable', value: 0.15, param: 2.5 }]],
    ['c_rail_snipe', '长距蓄能炮', 'rail_siege', 'onHoverTick', [{ id: 'grantHoverThrust', value: 8 }, { id: 'addOverdrive', value: 3 }]],
    ['c_rail_cluster', '分束脉冲', 'rail_siege', 'onSkillHit', [{ id: 'extraProjectile', value: 1 }, { id: 'chainLightning', value: 8, param: 2 }]],
    ['c_rail_recoil', '后坐力位移', 'rail_siege', 'onDash', [{ id: 'reloadAmmo', value: 2 }, { id: 'grantShield', value: 12, param: 2.5 }]],
    ['c_vortex_crush', '引力坍缩', 'flux_overload', 'onStatusApply', [{ id: 'pullEnemies', value: 4.5, param: 4.2 }]],
    ['c_siege_bastion', '炮台护盾', 'rail_siege', 'onParry', [{ id: 'grantShield', value: 20, param: 3.5 }, { id: 'reloadAmmo', value: 4 }]],
    ['c_volt_leech', '电弧虹吸', 'flux_overload', 'onKill', [{ id: 'restoreEnergy', value: 20 }, { id: 'coolHeat', value: 22 }]],
    ['c_barrage_cd', '连射热循环', 'flux_overload', 'onWaveCleared', [{ id: 'reloadAmmo', value: 6 }, { id: 'refundSkillCd', value: 4, param: -1 }]],
  ]),

  // ---- TANK (+11 = 18 total) ----
  ...buildCardsForMech('tank', [
    ['t_counter_anvil', '铁砧弹返', 'fortress_counter', 'onParry', [{ id: 'applyVulnerable', value: 0.25, param: 3.5 }, { id: 'addOverdrive', value: 12 }]],
    ['t_counter_bastion', '绝对壁垒', 'fortress_counter', 'onTakeDamage', [{ id: 'grantShield', value: 12, param: 2.5 }, { id: 'restoreEnergy', value: 5 }]],
    ['t_counter_retaliate', '震荡反伤', 'fortress_counter', 'onTakeDamage', [{ id: 'spawnShockwave', value: 14, param: 3.2, icd: 1.5 }]],
    ['t_molten_core', '熔铁心室', 'molten_bastion', 'onSkillCast', [{ id: 'grantShield', value: 18, param: 3.5 }, { id: 'coolHeat', value: 15 }]],
    ['t_molten_eruption', '重锤余震', 'molten_bastion', 'onSkillHit', [{ id: 'knockbackPulse', value: 6.5, param: 3.6 }, { id: 'applyBurn', value: 8, param: 3.0 }]],
    ['t_molten_vital', '玄钢自愈', 'molten_bastion', 'onWaveCleared', [{ id: 'restoreHp', value: 28 }, { id: 'restoreEnergy', value: 30 }]],
    ['t_crush_armor', '碎盾重压', 'fortress_counter', 'onGuardBreak', [{ id: 'bonusDamage', value: 16 }, { id: 'applySlow', value: 0.35, param: 2.2 }]],
    ['t_charge_slam', '推进重压', 'molten_bastion', 'onDash', [{ id: 'grantHoverThrust', value: 14 }, { id: 'applyStack', value: 1, param: 5, tag: 'armor_charge' }]],
    ['t_armor_detonate', '重甲爆破', 'fortress_counter', 'onSkillHit', [{ id: 'detonateStacks', value: 11, param: 3.8, tag: 'armor_charge' }]],
    ['t_iron_airdrop', '天降铁幕', 'molten_bastion', 'onAirHit', [{ id: 'spawnShockwave', value: 22, param: 3.6 }, { id: 'grantShield', value: 16, param: 3.0 }]],
    ['t_unbreakable', '不动明王', 'fortress_counter', 'onHeal', [{ id: 'extendBuff', value: 1.2, tag: 'guard_boost' }]],
  ]),

  // ---- DASH (18 total) ----
  ...buildCardsForMech('dash', [
    ['d_phantom_cut', '残影双斩', 'afterimage_blitz', 'onDash', [{ id: 'spawnDelayedSlash', value: 14, param: 0.3 }, { id: 'addOverdrive', value: 5 }]],
    ['d_phantom_reset', '瞬影归位', 'afterimage_blitz', 'onKill', [{ id: 'resetDashCd', value: 1 }, { id: 'grantHaste', value: 1.8 }]],
    ['d_phantom_flurry', '高速连刺', 'afterimage_blitz', 'onBasicHit', [{ id: 'applyStack', value: 1, param: 6, tag: 'afterimage' }, { id: 'bonusDamage', value: 3 }]],
    ['d_phantom_detonate', '影刃引爆', 'afterimage_blitz', 'onSkillCast', [{ id: 'detonateStacks', value: 9, param: 3.2, tag: 'afterimage' }]],
    ['d_backstab_amp', '背刺弱点', 'blink_backstab', 'onSkillHit', [{ id: 'damageMultiplier', value: 0.16 }, { id: 'applyVulnerable', value: 0.18, param: 2.8 }]],
    ['d_blink_parry', '幻影弹反', 'blink_backstab', 'onParry', [{ id: 'resetDashCd', value: 1 }, { id: 'spawnDelayedSlash', value: 20, param: 0.2 }]],
    ['d_tempo_speed', '音速机动', 'afterimage_blitz', 'onMoveModifier', [{ id: 'grantHaste', value: 1.5 }, { id: 'restoreEnergy', value: 6 }]],
    ['d_air_blink', '空闪斩击', 'blink_backstab', 'onAirHit', [{ id: 'grantHoverThrust', value: 18 }, { id: 'bonusDamage', value: 7 }]],
    ['d_shock_dash', '音爆冲刺', 'afterimage_blitz', 'onDash', [{ id: 'spawnShockwave', value: 11, param: 2.8 }]],
    ['d_shadow_leech', '影汲生机', 'blink_backstab', 'onBasicHit', [{ id: 'lifesteal', value: 0.06 }]],
    ['d_blink_cd', '冷光回路', 'blink_backstab', 'onCooldownQuery', [{ id: 'refundSkillCd', value: 0.9, param: 0 }]],
    ['d_status_edge', '淬影毒锋', 'blink_backstab', 'onStatusApply', [{ id: 'applySlow', value: 0.25, param: 1.8 }]],
    ['d_break_flash', '闪击破防', 'afterimage_blitz', 'onGuardBreak', [{ id: 'refundSkillCd', value: 3, param: -1 }]],
    ['d_phase_shield', '相移护盾', 'blink_backstab', 'onDash', [{ id: 'grantShield', value: 12, param: 2.2 }]],
    ['d_down_chain', '追魂连杀', 'afterimage_blitz', 'onEnemyDown', [{ id: 'addOverdrive', value: 14 }, { id: 'resetDashCd', value: 1 }]],
    ['d_parry_haste', '截击加速', 'blink_backstab', 'onParry', [{ id: 'grantHaste', value: 2.5 }, { id: 'grantParryWindow', value: 0.06 }]],
    ['d_dodge_heal', '疾风调息', 'afterimage_blitz', 'onWaveCleared', [{ id: 'restoreHp', value: 18 }, { id: 'resetDashCd', value: 1 }]],
    ['d_evade_guard', '幻身规避', 'blink_backstab', 'onTakeDamage', [{ id: 'reduceIncomingDmg', value: 0.12 }, { id: 'grantHaste', value: 1.0 }]],
  ]),

  // ---- FALCON (18 total) ----
  ...buildCardsForMech('falcon', [
    ['f_hawk_mark', '隼眼锁定', 'rail_mark', 'onBasicHit', [{ id: 'applyStack', value: 1, param: 5, tag: 'hawk_mark' }, { id: 'applyVulnerable', value: 0.12, param: 2.5 }]],
    ['f_hawk_burst', '天穹穿甲', 'rail_mark', 'onSkillHit', [{ id: 'detonateStacks', value: 12, param: 3.4, tag: 'hawk_mark' }]],
    ['f_hover_fuel', '永动羽翼', 'aerial_hawk', 'onHoverTick', [{ id: 'grantHoverThrust', value: 10 }]],
    ['f_air_snipe', '高空狙杀', 'aerial_hawk', 'onAirHit', [{ id: 'damageMultiplier', value: 0.2 }, { id: 'restoreEnergy', value: 10 }]],
    ['f_rail_chain', '电离长轨', 'rail_mark', 'onProjectileHit', [{ id: 'chainLightning', value: 11, param: 2 }, { id: 'bonusDamage', value: 5 }]],
    ['f_feather_blink', '羽披折跃', 'aerial_hawk', 'onDash', [{ id: 'reloadAmmo', value: 2 }, { id: 'grantHoverThrust', value: 16 }]],
    ['f_sky_volley', '天翼齐射', 'aerial_hawk', 'onSkillCast', [{ id: 'extraProjectile', value: 1 }, { id: 'addOverdrive', value: 6 }]],
    ['f_air_heal', '高空回收', 'aerial_hawk', 'onKill', [{ id: 'restoreHp', value: 12 }, { id: 'grantHoverThrust', value: 20 }]],
    ['f_slow_bolt', '鹰爪迟滞弹', 'rail_mark', 'onProjectileHit', [{ id: 'applySlow', value: 0.3, param: 2.0 }]],
    ['f_wing_shield', '风障偏转', 'aerial_hawk', 'onParry', [{ id: 'grantShield', value: 18, param: 3.0 }, { id: 'grantHoverThrust', value: 22 }]],
    ['f_overheat_vent', '羽翼散热', 'rail_mark', 'onOverheat', [{ id: 'coolHeat', value: 32 }, { id: 'reloadAmmo', value: 4 }]],
    ['f_air_execute', '猎隼俯冲斩', 'aerial_hawk', 'onAirHit', [{ id: 'spawnShockwave', value: 14, param: 3.0 }]],
    ['f_mark_sustain', '锁定汲能', 'rail_mark', 'onStatusApply', [{ id: 'addOverdrive', value: 5 }, { id: 'restoreEnergy', value: 6 }]],
    ['f_vortex_shot', '气旋聚敌弹', 'aerial_hawk', 'onSkillHit', [{ id: 'pullEnemies', value: 4.0, param: 4.0 }]],
    ['f_rapid_bolt', '轻轨连装', 'rail_mark', 'onCooldownQuery', [{ id: 'refundSkillCd', value: 0.85, param: 1 }]],
    ['f_down_surge', '制空处决', 'aerial_hawk', 'onEnemyDown', [{ id: 'reloadAmmo', value: 3 }, { id: 'refundSkillCd', value: 2.0, param: 0 }]],
    ['f_parry_snipe', '弹反瞬狙', 'rail_mark', 'onParry', [{ id: 'bonusDamage', value: 15 }, { id: 'grantParryWindow', value: 0.05 }]],
    ['f_sky_clear', '巡航整备', 'aerial_hawk', 'onWaveCleared', [{ id: 'grantHoverThrust', value: 40 }, { id: 'restoreHp', value: 15 }]],
  ]),

  // ---- ANVIL (18 total) ----
  ...buildCardsForMech('anvil', [
    ['n_furnace_heat', '熔炉增压', 'furnace_overheat', 'onBasicHit', [{ id: 'applyStack', value: 1, param: 6, tag: 'furnace_heat' }, { id: 'applyBurn', value: 6, param: 2.4 }]],
    ['n_furnace_nova', '爆炉震爆', 'furnace_overheat', 'onOverheat', [{ id: 'spawnShockwave', value: 26, param: 4.2 }, { id: 'coolHeat', value: 35 }]],
    ['n_furnace_burn', '焦土余烬', 'furnace_overheat', 'onSkillHit', [{ id: 'detonateStacks', value: 13, param: 3.8, tag: 'furnace_heat' }]],
    ['n_hammer_crush', '八边重碾', 'forge_slam', 'onSkillHit', [{ id: 'knockbackPulse', value: 7, param: 3.8 }, { id: 'applyVulnerable', value: 0.22, param: 3.2 }]],
    ['n_hammer_guard', '锻铁震击', 'forge_slam', 'onGuardBreak', [{ id: 'spawnShockwave', value: 24, param: 3.6 }, { id: 'addOverdrive', value: 12 }]],
    ['n_hydro_dash', '液压冲撞', 'forge_slam', 'onDash', [{ id: 'knockbackPulse', value: 5.5, param: 3.0 }, { id: 'grantShield', value: 15, param: 2.5 }]],
    ['n_sludge_shield', '熔渣镀层', 'furnace_overheat', 'onTakeDamage', [{ id: 'reduceIncomingDmg', value: 0.15 }, { id: 'applyBurn', value: 5, param: 2.0 }]],
    ['n_parry_forge', '打铁火花', 'forge_slam', 'onParry', [{ id: 'spawnShockwave', value: 18, param: 3.4 }, { id: 'coolHeat', value: 25 }]],
    ['n_slag_heal', '余热修复', 'furnace_overheat', 'onKill', [{ id: 'restoreHp', value: 15 }, { id: 'coolHeat', value: 18 }]],
    ['n_slag_overdrive', '火炉觉醒', 'furnace_overheat', 'onStatusApply', [{ id: 'addOverdrive', value: 6 }]],
    ['n_heavy_slam_air', '震天落锤', 'forge_slam', 'onAirHit', [{ id: 'spawnShockwave', value: 24, param: 4.0 }, { id: 'applySlow', value: 0.35, param: 2.2 }]],
    ['n_thermal_shield', '淬火护盾', 'furnace_overheat', 'onHeal', [{ id: 'convertOverflowHealToShield', value: 0.55, param: 4 }]],
    ['n_forge_pull', '热浪吸聚', 'forge_slam', 'onSkillCast', [{ id: 'pullEnemies', value: 5, param: 4.2 }]],
    ['n_molten_lifesteal', '燃钢吸血', 'furnace_overheat', 'onSkillHit', [{ id: 'lifesteal', value: 0.09 }]],
    ['n_vent_haste', '泄压加速', 'furnace_overheat', 'onOverheat', [{ id: 'grantHaste', value: 2.2 }, { id: 'resetDashCd', value: 1 }]],
    ['n_anvil_cd', '重锤回转', 'forge_slam', 'onCooldownQuery', [{ id: 'refundSkillCd', value: 1.0, param: 0 }]],
    ['n_iron_execute', '锻魂收割', 'forge_slam', 'onEnemyDown', [{ id: 'grantShield', value: 22, param: 3.5 }, { id: 'restoreEnergy', value: 15 }]],
    ['n_boiler_clear', '炉膛降温', 'furnace_overheat', 'onWaveCleared', [{ id: 'coolHeat', value: 50 }, { id: 'restoreHp', value: 20 }]],
  ]),

  // ---- WOLF (18 total) ----
  ...buildCardsForMech('wolf', [
    ['w_claw_bleed', '撕裂狼爪', 'bleed_hunt', 'onBasicHit', [{ id: 'applyStack', value: 1, param: 7, tag: 'wolf_bleed' }, { id: 'applyBurn', value: 5, param: 2.5 }]],
    ['w_claw_rip', '嗜血撕扯', 'bleed_hunt', 'onSkillHit', [{ id: 'detonateStacks', value: 10, param: 3.2, tag: 'wolf_bleed' }, { id: 'lifesteal', value: 0.1 }]],
    ['w_pack_pounce', '饿狼扑杀', 'pack_pounce', 'onDash', [{ id: 'bonusDamage', value: 9 }, { id: 'grantHaste', value: 1.6 }]],
    ['w_pack_howl', '狂狼战吼', 'pack_pounce', 'onSkillCast', [{ id: 'addOverdrive', value: 9 }, { id: 'grantHaste', value: 2.0 }]],
    ['w_feral_kill', '狩猎本能', 'bleed_hunt', 'onKill', [{ id: 'restoreHp', value: 18 }, { id: 'resetDashCd', value: 1 }]],
    ['w_feral_down', '群狼追猎', 'pack_pounce', 'onEnemyDown', [{ id: 'refundSkillCd', value: 2.5, param: -1 }, { id: 'addOverdrive', value: 12 }]],
    ['w_parry_bite', '反咬一口', 'bleed_hunt', 'onParry', [{ id: 'spawnDelayedSlash', value: 20, param: 0.2 }, { id: 'lifesteal', value: 0.12 }]],
    ['w_air_pounce', '空袭飞扑', 'pack_pounce', 'onAirHit', [{ id: 'bonusDamage', value: 8 }, { id: 'grantHoverThrust', value: 15 }]],
    ['w_frenzy_hurt', '受创狂化', 'bleed_hunt', 'onTakeDamage', [{ id: 'addOverdrive', value: 14 }, { id: 'grantHaste', value: 1.5 }]],
    ['w_prey_mark', '猎物标记', 'bleed_hunt', 'onStatusApply', [{ id: 'applyVulnerable', value: 0.16, param: 2.6 }]],
    ['w_guard_shred', '碎爪破防', 'pack_pounce', 'onGuardBreak', [{ id: 'bonusDamage', value: 15 }, { id: 'applyBurn', value: 8, param: 3 }]],
    ['w_predator_heal', '血肉回响', 'bleed_hunt', 'onHeal', [{ id: 'addOverdrive', value: 6 }, { id: 'extendBuff', value: 1.0, tag: 'frenzy' }]],
    ['w_sprint_tempo', '疾奔追击', 'pack_pounce', 'onMoveModifier', [{ id: 'grantHaste', value: 1.3 }, { id: 'restoreEnergy', value: 5 }]],
    ['w_claw_shock', '震地扑击', 'pack_pounce', 'onSkillHit', [{ id: 'spawnShockwave', value: 13, param: 3.0 }]],
    ['w_blood_surge', '狂潮涌动', 'bleed_hunt', 'onBasicHit', [{ id: 'lifesteal', value: 0.07 }, { id: 'addOverdrive', value: 3 }]],
    ['w_cd_howl', '野性冷却', 'pack_pounce', 'onCooldownQuery', [{ id: 'refundSkillCd', value: 0.8, param: 0 }]],
    ['w_parry_win', '野兽直觉', 'bleed_hunt', 'onParry', [{ id: 'grantParryWindow', value: 0.07 }, { id: 'restoreEnergy', value: 14 }]],
    ['w_hunt_rest', '战后舐伤', 'bleed_hunt', 'onWaveCleared', [{ id: 'restoreHp', value: 22 }, { id: 'addOverdrive', value: 15 }]],
  ]),

  // ---- UNIVERSAL ('any': +40 = 44 total) ----
  ...buildCardsForMech('any', [
    ['u_parry_heal', '金钟回春', 'universal_sustain', 'onParry', [{ id: 'restoreHp', value: 10 }, { id: 'restoreEnergy', value: 12 }]],
    ['u_parry_burst', '弹反震波', 'universal_parry', 'onParry', [{ id: 'spawnShockwave', value: 16, param: 3.2 }]],
    ['u_parry_vuln', '看破弱点', 'universal_parry', 'onParry', [{ id: 'applyVulnerable', value: 0.2, param: 3.0 }]],
    ['u_parry_od', '剑意共鸣', 'universal_parry', 'onParry', [{ id: 'addOverdrive', value: 15 }]],
    ['u_parry_shield', '玄铁格挡盾', 'universal_parry', 'onParry', [{ id: 'grantShield', value: 18, param: 3.0 }]],
    ['u_dash_shield', '闪避护盾', 'universal_tempo', 'onDash', [{ id: 'grantShield', value: 10, param: 2.0 }]],
    ['u_dash_energy', '冲刺充能', 'universal_tempo', 'onDash', [{ id: 'restoreEnergy', value: 9 }]],
    ['u_dash_thrust', '喷射推进', 'universal_aerial', 'onDash', [{ id: 'grantHoverThrust', value: 16 }]],
    ['u_dash_haste', '风行步', 'universal_tempo', 'onDash', [{ id: 'grantHaste', value: 1.4 }]],
    ['u_air_dmg', '凌空压制', 'universal_aerial', 'onAirHit', [{ id: 'damageMultiplier', value: 0.14 }]],
    ['u_air_shield', '空战护幕', 'universal_aerial', 'onAirHit', [{ id: 'grantShield', value: 10, param: 2.5 }]],
    ['u_air_slam', '高空陨击', 'universal_aerial', 'onAirHit', [{ id: 'spawnShockwave', value: 15, param: 3.0 }]],
    ['u_hover_regen', '悬浮调息', 'universal_aerial', 'onHoverTick', [{ id: 'restoreEnergy', value: 3 }]],
    ['u_skill_burn', '焦热指令', 'universal_status', 'onSkillHit', [{ id: 'applyBurn', value: 6, param: 2.5 }]],
    ['u_skill_slow', '磁力缓速', 'universal_status', 'onSkillHit', [{ id: 'applySlow', value: 0.28, param: 2.0 }]],
    ['u_skill_vuln', '弱点剖析', 'universal_status', 'onSkillHit', [{ id: 'applyVulnerable', value: 0.14, param: 2.6 }]],
    ['u_skill_od', '战术超频', 'universal_burst', 'onSkillCast', [{ id: 'addOverdrive', value: 6 }]],
    ['u_skill_cd', '冷却矩阵', 'universal_tempo', 'onSkillCast', [{ id: 'refundSkillCd', value: 0.7, param: -1, icd: 2.0 }]],
    ['u_basic_spark', '高频弧光', 'universal_burst', 'onBasicHit', [{ id: 'chainLightning', value: 7, param: 1, icd: 0.8 }]],
    ['u_basic_od', '蓄能连击', 'universal_burst', 'onBasicHit', [{ id: 'addOverdrive', value: 3 }]],
    ['u_basic_leech', '微流汲取', 'universal_sustain', 'onBasicHit', [{ id: 'lifesteal', value: 0.05 }]],
    ['u_proj_chain', '导引跳电', 'universal_burst', 'onProjectileHit', [{ id: 'chainLightning', value: 9, param: 2 }]],
    ['u_proj_push', '冲击弹头', 'universal_tempo', 'onProjectileHit', [{ id: 'knockbackPulse', value: 4, param: 2.4 }]],
    ['u_hurt_armor', '应急减伤', 'universal_sustain', 'onTakeDamage', [{ id: 'reduceIncomingDmg', value: 0.1 }]],
    ['u_hurt_shield', '受击反制盾', 'universal_sustain', 'onTakeDamage', [{ id: 'grantShield', value: 14, param: 2.5, icd: 3.0 }]],
    ['u_hurt_od', '苦肉聚能', 'universal_burst', 'onTakeDamage', [{ id: 'addOverdrive', value: 10 }]],
    ['u_kill_heal', '战利修补', 'universal_sustain', 'onKill', [{ id: 'restoreHp', value: 12 }]],
    ['u_kill_cd', '斩杀刷新', 'universal_tempo', 'onKill', [{ id: 'refundSkillCd', value: 1.8, param: -1 }]],
    ['u_kill_shield', '嗜战护层', 'universal_sustain', 'onKill', [{ id: 'grantShield', value: 14, param: 3.0 }]],
    ['u_down_od', '收尾爆发', 'universal_burst', 'onEnemyDown', [{ id: 'addOverdrive', value: 14 }]],
    ['u_wave_heal', '战间整备微修', 'universal_sustain', 'onWaveCleared', [{ id: 'restoreHp', value: 22 }]],
    ['u_wave_energy', '全系统充能', 'universal_sustain', 'onWaveCleared', [{ id: 'restoreEnergy', value: 35 }, { id: 'reloadAmmo', value: 6 }]],
    ['u_heal_shield', '过量转化护罩', 'universal_sustain', 'onHeal', [{ id: 'convertOverflowHealToShield', value: 0.45, param: 4 }]],
    ['u_heal_buff', '延续增益', 'universal_sustain', 'onHeal', [{ id: 'extendBuff', value: 1.0, tag: 'regen' }]],
    ['u_status_burn', '催化燃烧', 'universal_status', 'onStatusApply', [{ id: 'applyBurn', value: 5, param: 2.0, icd: 0.5 }]],
    ['u_status_amp', '异常增伤', 'universal_status', 'onStatusApply', [{ id: 'damageMultiplier', value: 0.1 }]],
    ['u_guard_break_od', '崩防回馈', 'universal_parry', 'onGuardBreak', [{ id: 'addOverdrive', value: 16 }, { id: 'applyVulnerable', value: 0.2, param: 3.0 }]],
    ['u_cd_query_flow', '流畅周期', 'universal_tempo', 'onCooldownQuery', [{ id: 'refundSkillCd', value: 0.5, param: -1, icd: 2.0 }]],
    ['u_move_thrust', '机动滑翔', 'universal_aerial', 'onMoveModifier', [{ id: 'grantHoverThrust', value: 6 }]],
    ['u_overheat_safe', '过热紧急冷却', 'universal_tempo', 'onOverheat', [{ id: 'coolHeat', value: 24 }, { id: 'grantShield', value: 14, param: 2.5 }]],
  ]),
];

export const RULE_CARDS: CatalogRuleCardDef[] = [
  ...ACT1_RULE_CARDS.map((c) => ({
    ...c,
    archetype: ACT1_ARCHETYPE_MAP[c.id] ?? 'core_archetype',
    tierNotes: ['Mk.I 基础触发', 'Mk.II 强化倍率 +35%', 'Mk.III 终极阈值 +75%'] as [string, string, string],
  })),
  ...EXTRA_MECH_CARDS,
];

function makeRelic(
  id: string,
  name: string,
  desc: string,
  rarity: CatalogRelicDef['rarity'],
  hook: RuleHook,
  effects: EffectSpec[],
): CatalogRelicDef {
  return {
    id,
    name,
    desc,
    rarity,
    card: { id, name, mech: 'any', triggers: [{ hook, effects }] },
  };
}

export const RELIC_CATALOG: CatalogRelicDef[] = [
  ...ACT1_RELICS.map((r) => ({ ...r, rarity: 'common' as const })),
  makeRelic('relic_abyssal_compass', '深渊罗盘', '空中命中回复 12 护盾并延长浮空。', 'common', 'onAirHit', [{ id: 'grantShield', value: 12, param: 2.5 }, { id: 'grantHoverThrust', value: 12 }]),
  makeRelic('relic_neon_prism', '灵枢棱镜', '投射物命中跳电 1 次并附加脆弱。', 'rare', 'onProjectileHit', [{ id: 'chainLightning', value: 10, param: 1 }, { id: 'applyVulnerable', value: 0.12, param: 2.0 }]),
  makeRelic('relic_slag_crucible', '太虚坩埚', '过热时释放 20 伤害冲击波并降温。', 'rare', 'onOverheat', [{ id: 'spawnShockwave', value: 20, param: 3.5 }, { id: 'coolHeat', value: 30 }]),
  makeRelic('relic_parry_monocle', '观星单镜', '弹反成功扩大下次弹反判定 +0.05s。', 'rare', 'onParry', [{ id: 'grantParryWindow', value: 0.05 }, { id: 'addOverdrive', value: 10 }]),
  makeRelic('relic_vampire_coil', '血源线圈', '击杀敌人回复 14 生命与 10 能量。', 'common', 'onKill', [{ id: 'restoreHp', value: 14 }, { id: 'restoreEnergy', value: 10 }]),
  makeRelic('relic_dojo_lantern', '山门提灯', '每场战斗清波后回复 25 生命。', 'common', 'onWaveCleared', [{ id: 'restoreHp', value: 25 }]),
  makeRelic('relic_thunder_bell', '惊蛰雷铃', '技能命中触发链式闪电。', 'rare', 'onSkillHit', [{ id: 'chainLightning', value: 12, param: 2 }]),
  makeRelic('relic_jade_seal', '玄玉印', '受击时减少 12% 伤害并获得短暂加速。', 'rare', 'onTakeDamage', [{ id: 'reduceIncomingDmg', value: 0.12 }, { id: 'grantHaste', value: 1.2 }]),
  makeRelic('relic_wind_pinion', '扶摇风翎', '冲刺后立即获得 18 推进值。', 'common', 'onDash', [{ id: 'grantHoverThrust', value: 18 }]),
  makeRelic('relic_star_core', '天枢星核', '施放技能额外获得 +8 超频值。', 'boss', 'onSkillCast', [{ id: 'addOverdrive', value: 8 }]),
  makeRelic('relic_break_chisel', '破甲玄凿', '破防触发 18 伤害延迟斩与 25% 脆弱。', 'rare', 'onGuardBreak', [{ id: 'spawnDelayedSlash', value: 18, param: 0.3 }, { id: 'applyVulnerable', value: 0.25, param: 3.0 }]),
  makeRelic('relic_mirror_shard', '幻影残片', '受击闪避或冲刺留下 12 伤害残影斩。', 'boss', 'onDash', [{ id: 'spawnDelayedSlash', value: 12, param: 0.4, icd: 1.5 }]),
  makeRelic('relic_overflow_chalice', '盈满圣杯', '过量治疗 60% 转化为护盾。', 'rare', 'onHeal', [{ id: 'convertOverflowHealToShield', value: 0.6, param: 4 }]),
  makeRelic('relic_magnetic_ring', '磁暴环戒', '异常状态触发将敌人轻微聚拢。', 'common', 'onStatusApply', [{ id: 'pullEnemies', value: 3.5, param: 3.6, icd: 2.0 }]),
  makeRelic('relic_magma_boot', '熔岩战靴', '空中打击命中引发小型震荡波。', 'common', 'onAirHit', [{ id: 'spawnShockwave', value: 12, param: 2.8 }]),
  makeRelic('relic_kinetic_drum', '动能战鼓', '击败敌方单位立即刷新冲刺冷却。', 'rare', 'onEnemyDown', [{ id: 'resetDashCd', value: 1 }]),
  makeRelic('relic_primordial_crown', '原初星冕', '全技能命中伤害提升 15% 并附带灼烧。', 'boss', 'onSkillHit', [{ id: 'damageMultiplier', value: 0.15 }, { id: 'applyBurn', value: 7, param: 2.5 }]),
  makeRelic('relic_chronometer', '时计发条', '施放技能返还全技能 0.8s 冷却。', 'boss', 'onSkillCast', [{ id: 'refundSkillCd', value: 0.8, param: -1, icd: 2.5 }]),
];

export const EVENT_CATALOG: CatalogEventDef[] = [
  ...(ACT1_EVENTS as CatalogEventDef[]),
  {
    id: 'ev_abyssal_altar',
    title: '深海祭坛',
    desc: '沉没于海沟底部的古代反应堆仍在鸣响。',
    options: [
      { id: 'offer_blood', label: '献出 20% 装甲换取强力遗物', shardsDelta: 0, hpRatioDelta: -0.2, grantRelic: true, curseTag: 'abyssal_pressure' },
      { id: 'drain_shards', label: '抽取残余能量获得 85 碎片', shardsDelta: 85, hpRatioDelta: 0 },
    ],
  },
  {
    id: 'ev_cyber_black_box',
    title: '灵枢黑匣',
    desc: '截获一段加密战术数据，但防火墙带有反噬风险。',
    options: [
      { id: 'decrypt', label: '强行破解：获得 1 张规则卡（损失 10% 生命）', shardsDelta: 0, hpRatioDelta: -0.1, grantRandomCard: true },
      { id: 'sell_data', label: '匿名倒卖情报换取 70 碎片', shardsDelta: 70, hpRatioDelta: 0 },
    ],
  },
  {
    id: 'ev_lava_crucible',
    title: '太虚熔池',
    desc: '沸腾的玄铁岩浆中漂浮着稀有核心材料。',
    options: [
      { id: 'quench', label: '淬火重铸：支付 60 碎片获取随机规则卡', shardsDelta: -60, hpRatioDelta: 0, grantRandomCard: true },
      { id: 'warm_hull', label: '借助余温休整恢复 28% 生命', shardsDelta: 0, hpRatioDelta: 0.28 },
    ],
  },
  {
    id: 'ev_cursed_scroll',
    title: '残影契约',
    desc: '腐化机甲留下的铭刻契约散发诡异紫芒。',
    options: [
      { id: 'sign_pact', label: '签下诅咒契约：立即获得 120 碎片与 1 张卡', shardsDelta: 120, hpRatioDelta: -0.15, grantRandomCard: true, curseTag: 'fragile_hull' },
      { id: 'burn_scroll', label: '焚毁契约稳妥恢复 18% 生命', shardsDelta: 0, hpRatioDelta: 0.18 },
    ],
  },
  {
    id: 'ev_rogue_quartermaster',
    title: '叛逃军需官',
    desc: '一名卸甲的技术官低价甩卖储备物资。',
    options: [
      { id: 'buy_box', label: '支付 95 碎片买断稀有遗物箱', shardsDelta: -95, hpRatioDelta: 0, grantRelic: true },
      { id: 'scavenge', label: '回收报废弹药获得 55 碎片', shardsDelta: 55, hpRatioDelta: 0 },
    ],
  },
  {
    id: 'ev_sonar_beacon',
    title: '脉冲信标',
    desc: '深海声呐塔正周期性扫描附近机体。',
    options: [
      { id: 'sync_wave', label: '同步频段获取随机规则卡', shardsDelta: -35, hpRatioDelta: 0, grantRandomCard: true },
      { id: 'dismantle', label: '拆解核心电池获取 65 碎片', shardsDelta: 65, hpRatioDelta: 0 },
    ],
  },
  {
    id: 'ev_neon_dojo',
    title: '全息武馆',
    desc: '赛博天台上的全息靶场仍运行着旧日测试程序。',
    options: [
      { id: 'spar', label: '完成特训：损失 14% 生命换取随机卡', shardsDelta: 0, hpRatioDelta: -0.14, grantRandomCard: true },
      { id: 'rest', label: '借用休眠舱恢复 32% 生命', shardsDelta: 0, hpRatioDelta: 0.32 },
    ],
  },
  {
    id: 'ev_armillary_fragment',
    title: '天枢浑仪碎片',
    desc: '星穹浑仪遗落的黄铜齿轮悬浮在半空。',
    options: [
      { id: 'attune', label: '耗费 110 碎片共鸣铸造遗物', shardsDelta: -110, hpRatioDelta: 0, grantRelic: true },
      { id: 'observe', label: '记录轨迹恢复 20% 生命并得 35 碎片', shardsDelta: 35, hpRatioDelta: 0.2 },
    ],
  },
  {
    id: 'ev_coolant_pipe',
    title: '高压冷媒管网',
    desc: '破裂的管道正喷涌超低温冷媒雾气。',
    options: [
      { id: 'purge_heat', label: '冷媒急救：恢复 40% 生命（扣 30 碎片加固）', shardsDelta: -30, hpRatioDelta: 0.4 },
      { id: 'bottle_gas', label: '灌装冷媒出售得 60 碎片', shardsDelta: 60, hpRatioDelta: 0 },
    ],
  },
  {
    id: 'ev_fallen_pilot',
    title: '阵亡先驱机甲',
    desc: '一具早已冷却的重装残骸仍紧握着武器。',
    options: [
      { id: 'salute_take', label: '取走战术芯片：获得随机规则卡', shardsDelta: 0, hpRatioDelta: -0.05, grantRandomCard: true },
      { id: 'salvage_alloy', label: '回收玄铁碎片获得 80 碎片', shardsDelta: 80, hpRatioDelta: 0 },
    ],
  },
  {
    id: 'ev_abyss_whisper',
    title: '深渊低语',
    desc: '虚空信号试图覆写机甲战斗协议。',
    options: [
      { id: 'embrace', label: '接纳低语：得 135 碎片与诅咒印记', shardsDelta: 135, hpRatioDelta: -0.18, curseTag: 'abyss_echo' },
      { id: 'resist', label: '拒绝覆写：微幅修复 22% 生命', shardsDelta: 0, hpRatioDelta: 0.22 },
    ],
  },
  {
    id: 'ev_grand_anvil',
    title: '千锤锻台',
    desc: '第四幕边缘的自动神匠锻炉仍在自行运作。',
    options: [
      { id: 'reforge', label: '支付 80 碎片重锻遗物', shardsDelta: -80, hpRatioDelta: 0, grantRelic: true },
      { id: 'collect_slag', label: '收集星骸矿渣获得 75 碎片', shardsDelta: 75, hpRatioDelta: 0 },
    ],
  },
];

export function rollCatalogRewards(
  mech: MechId,
  ownedIds: readonly string[],
  seed: number,
  step: number,
  count = 3,
): CatalogRuleCardDef[] {
  const rng = new Rng(((seed ^ Math.imul(step + 1, 0x85ebca6b)) >>> 0) || 1);
  const owned = new Set(ownedIds);
  const pool = RULE_CARDS.filter((c) => (c.mech === mech || c.mech === 'any') && !owned.has(c.id));
  const fallback = pool.length >= count ? pool : RULE_CARDS.filter((c) => c.mech === mech || c.mech === 'any');
  const shuffled = fallback.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  return shuffled.slice(0, count);
}

export const ARCHETYPE_LABELS: Record<string, Record<Locale, string>> = {
  blood_tempest: { zh: '血岚斩击', en: 'Blood Tempest', ja: '血嵐連撃' },
  iai_parry: { zh: '居合弹反', en: 'Iai Parry', ja: '居合弾き' },
  sky_reap: { zh: '凌空收割', en: 'Sky Reap', ja: '滞空斬撃' },
  flux_overload: { zh: '高能过载', en: 'Flux Overload', ja: '高出力過負荷' },
  rail_siege: { zh: '磁轨重炮', en: 'Rail Siege', ja: '磁軌砲撃' },
  fortress_counter: { zh: '铁壁反制', en: 'Fortress Counter', ja: '鉄壁反撃' },
  molten_bastion: { zh: '熔钢壁垒', en: 'Molten Bastion', ja: '熔鋼堡塁' },
  afterimage_blitz: { zh: '残影闪击', en: 'Afterimage Blitz', ja: '残影強襲' },
  blink_backstab: { zh: '瞬步背刺', en: 'Blink Backstab', ja: '瞬歩背撃' },
  rail_mark: { zh: '猎隼印记', en: 'Hawk Mark', ja: '隼眼刻印' },
  aerial_hawk: { zh: '制空鹰击', en: 'Aerial Hawk', ja: '制空鷹撃' },
  furnace_overheat: { zh: '熔炉热循', en: 'Furnace Cycle', ja: '炉心熱循環' },
  forge_slam: { zh: '千锤震击', en: 'Forge Slam', ja: '鍛鉄重撃' },
  bleed_hunt: { zh: '嗜血狩猎', en: 'Bleed Hunt', ja: '出血狩猟' },
  pack_pounce: { zh: '群狼突袭', en: 'Pack Pounce', ja: '群狼強襲' },
  universal_sustain: { zh: '通用续航', en: 'Sustain', ja: '汎用継戦' },
  universal_parry: { zh: '通用弹反', en: 'Parry', ja: '汎用弾き' },
  universal_tempo: { zh: '通用机动', en: 'Tempo', ja: '汎用機動' },
  universal_aerial: { zh: '通用空战', en: 'Aerial', ja: '汎用空戦' },
  universal_status: { zh: '通用异常', en: 'Status', ja: '汎用状態' },
  universal_burst: { zh: '通用爆发', en: 'Burst', ja: '汎用爆発' },
  core_archetype: { zh: '核心战术', en: 'Core', ja: 'コア戦術' },
};

const HOOK_LABELS: Record<RuleHook, Record<Locale, string>> = {
  onBasicHit: { zh: '普攻命中时', en: 'On Basic Hit', ja: '通常攻撃命中時' },
  onSkillCast: { zh: '施放技能时', en: 'On Skill Cast', ja: 'スキル発動時' },
  onSkillHit: { zh: '技能命中时', en: 'On Skill Hit', ja: 'スキル命中時' },
  onProjectileHit: { zh: '弹道命中时', en: 'On Projectile Hit', ja: '弾丸命中時' },
  onParry: { zh: '精准弹反时', en: 'On Perfect Parry', ja: 'ジャスト弾き時' },
  onGuardBreak: { zh: '击破防御时', en: 'On Guard Break', ja: 'ガード破壊時' },
  onStatusApply: { zh: '施加异常时', en: 'On Status Applied', ja: '状態異常付与時' },
  onHeal: { zh: '受到治疗时', en: 'On Heal', ja: '回復時' },
  onDash: { zh: '冲刺闪避时', en: 'On Dash', ja: 'ダッシュ時' },
  onAirHit: { zh: '空中命中时', en: 'On Aerial Hit', ja: '空中命中時' },
  onHoverTick: { zh: '悬浮巡航时', en: 'While Hovering', ja: 'ホバー中' },
  onOverheat: { zh: '触发过热时', en: 'On Overheat', ja: 'オーバーヒート時' },
  onTakeDamage: { zh: '受到伤害时', en: 'On Taking Damage', ja: '被弾時' },
  onEnemyDown: { zh: '击倒敌人时', en: 'On Enemy Down', ja: '敵ダウン時' },
  onWaveCleared: { zh: '清场胜利时', en: 'On Wave Cleared', ja: 'ウェーブ突破時' },
  onKill: { zh: '击杀敌人时', en: 'On Kill', ja: '敵撃破時' },
  onCooldownQuery: { zh: '技能冷却结算', en: 'Cooldown Cycle', ja: 'クールタイム短縮' },
  onMoveModifier: { zh: '高速移动时', en: 'While Moving', ja: '移動強化中' },
};

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

function fmtPct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function describeEffect(spec: EffectSpec, tier: RuleTier, loc: Locale): string {
  const v = resolveTierValue(spec, tier);
  const p = spec.param ?? 0;
  const slotLabel = (s: number) => (s < 0 ? (loc === 'zh' ? '全技能' : loc === 'en' ? 'All Skills' : '全スキル') : `Q/E/R[${s + 1}]`);
  const map: Record<EffectPrimitiveId, () => string> = {
    spawnShockwave: () => loc === 'zh' ? `释放半径 ${fmtNum(p || 3)}m、${fmtNum(v)} 伤害震荡波` : loc === 'en' ? `Unleash ${fmtNum(v)} DMG shockwave (${fmtNum(p || 3)}m)` : `半径${fmtNum(p || 3)}mに${fmtNum(v)}ダメージ衝撃波`,
    refundSkillCd: () => loc === 'zh' ? `返还${slotLabel(p)}冷却 ${fmtNum(v)}s` : loc === 'en' ? `Refund ${slotLabel(p)} CD by ${fmtNum(v)}s` : `${slotLabel(p)}のCTを${fmtNum(v)}秒短縮`,
    applyStack: () => loc === 'zh' ? `叠加 ${fmtNum(v)} 层印记（上限 ${p || 5}）` : loc === 'en' ? `Gain ${fmtNum(v)} stacks (max ${p || 5})` : `印記+${fmtNum(v)}（最大${p || 5}）`,
    detonateStacks: () => loc === 'zh' ? `引爆全部印记，每层造成 ${fmtNum(v)} 范围伤害` : loc === 'en' ? `Detonate stacks for ${fmtNum(v)} AoE DMG each` : `印記を起爆し1層につき${fmtNum(v)}範囲ダメージ`,
    grantHoverThrust: () => loc === 'zh' ? `回复 ${fmtNum(v)} 点推进能量` : loc === 'en' ? `Restore ${fmtNum(v)} thruster fuel` : `推進エネルギー+${fmtNum(v)}`,
    restoreHp: () => loc === 'zh' ? `回复 ${fmtNum(v)} 点生命` : loc === 'en' ? `Restore ${fmtNum(v)} HP` : `HPを${fmtNum(v)}回復`,
    grantShield: () => loc === 'zh' ? `获得 ${fmtNum(v)} 点护盾（持续 ${fmtNum(p || 3)}s）` : loc === 'en' ? `Gain ${fmtNum(v)} shield (${fmtNum(p || 3)}s)` : `シールド+${fmtNum(v)}（${fmtNum(p || 3)}秒）`,
    addOverdrive: () => loc === 'zh' ? `超频槽 +${fmtNum(v)}` : loc === 'en' ? `Overdrive +${fmtNum(v)}` : `オーバードライブ+${fmtNum(v)}`,
    restoreEnergy: () => loc === 'zh' ? `回复 ${fmtNum(v)} 点能量` : loc === 'en' ? `Restore ${fmtNum(v)} energy` : `ENを${fmtNum(v)}回復`,
    bonusDamage: () => loc === 'zh' ? `附加 ${fmtNum(v)} 点额外伤害` : loc === 'en' ? `Deal +${fmtNum(v)} bonus DMG` : `追加ダメージ+${fmtNum(v)}`,
    damageMultiplier: () => loc === 'zh' ? `伤害提升 +${fmtPct(v)}` : loc === 'en' ? `+${fmtPct(v)} damage` : `ダメージ+${fmtPct(v)}`,
    lifesteal: () => loc === 'zh' ? `附带 ${fmtPct(v)} 伤害吸血` : loc === 'en' ? `${fmtPct(v)} lifesteal` : `与ダメージの${fmtPct(v)}吸収`,
    applySlow: () => loc === 'zh' ? `使目标减速 ${fmtPct(v)}（${fmtNum(p || 2)}s）` : loc === 'en' ? `Slow target by ${fmtPct(v)} (${fmtNum(p || 2)}s)` : `${fmtNum(p || 2)}秒間スロー${fmtPct(v)}`,
    applyBurn: () => loc === 'zh' ? `施加灼烧 ${fmtNum(v)}/s（${fmtNum(p || 2.5)}s）` : loc === 'en' ? `Burn for ${fmtNum(v)}/s (${fmtNum(p || 2.5)}s)` : `燃焼付与 ${fmtNum(v)}/秒（${fmtNum(p || 2.5)}秒）`,
    applyVulnerable: () => loc === 'zh' ? `施加易伤 +${fmtPct(v)}（${fmtNum(p || 2.5)}s）` : loc === 'en' ? `Apply +${fmtPct(v)} Vulnerable (${fmtNum(p || 2.5)}s)` : `脆弱+${fmtPct(v)}（${fmtNum(p || 2.5)}秒）`,
    resetDashCd: () => loc === 'zh' ? `立即刷新冲刺冷却` : loc === 'en' ? `Reset dash cooldown` : `ダッシュCT即時解消`,
    extendBuff: () => loc === 'zh' ? `延长增益状态 ${fmtNum(v)}s` : loc === 'en' ? `Extend active buff by ${fmtNum(v)}s` : `強化効果時間+${fmtNum(v)}秒`,
    spawnDelayedSlash: () => loc === 'zh' ? `留下 ${fmtNum(v)} 伤害残影延迟斩` : loc === 'en' ? `Trigger ${fmtNum(v)} DMG delayed slash` : `${fmtNum(v)}ダメージの遅延残影斬`,
    extraProjectile: () => loc === 'zh' ? `额外发射 ${fmtNum(Math.round(v))} 枚弹药` : loc === 'en' ? `+${fmtNum(Math.round(v))} extra projectile` : `弾数+${fmtNum(Math.round(v))}`,
    chainLightning: () => loc === 'zh' ? `触发 ${fmtNum(v)} 伤害链式跳电（${p || 2} 次）` : loc === 'en' ? `Chain lightning ${fmtNum(v)} DMG (${p || 2}x)` : `${fmtNum(v)}ダメージ連鎖電撃（${p || 2}回）`,
    pullEnemies: () => loc === 'zh' ? `向落点牵引半径 ${fmtNum(p || 3.5)}m 内敌人` : loc === 'en' ? `Pull enemies within ${fmtNum(p || 3.5)}m` : `半径${fmtNum(p || 3.5)}mの敵を引き寄せ`,
    knockbackPulse: () => loc === 'zh' ? `冲击击退范围敌人（强度 ${fmtNum(v)}）` : loc === 'en' ? `Knock back enemies (force ${fmtNum(v)})` : `範囲ノックバック（威力${fmtNum(v)}）`,
    reduceIncomingDmg: () => loc === 'zh' ? `所受伤害降低 ${fmtPct(v)}` : loc === 'en' ? `Reduce incoming DMG by ${fmtPct(v)}` : `被ダメージ-${fmtPct(v)}`,
    grantHaste: () => loc === 'zh' ? `获得高速机动（${fmtNum(v)}s）` : loc === 'en' ? `Gain Haste (${fmtNum(v)}s)` : `加速付与（${fmtNum(v)}秒）`,
    coolHeat: () => loc === 'zh' ? `散热降温 ${fmtNum(v)} 点` : loc === 'en' ? `Dissipate ${fmtNum(v)} heat` : `熱量冷却-${fmtNum(v)}`,
    reloadAmmo: () => loc === 'zh' ? `立即装填 ${fmtNum(Math.round(v))} 发弹药` : loc === 'en' ? `Reload ${fmtNum(Math.round(v))} ammo` : `弾薬+${fmtNum(Math.round(v))}`,
    grantParryWindow: () => loc === 'zh' ? `弹反判定窗口 +${Math.round(v * 1000)}ms` : loc === 'en' ? `Parry window +${Math.round(v * 1000)}ms` : `弾き受付+${Math.round(v * 1000)}ms`,
    convertOverflowHealToShield: () => loc === 'zh' ? `溢出治疗 ${fmtPct(v)} 转为护盾` : loc === 'en' ? `Convert ${fmtPct(v)} overheal to shield` : `過剰回復の${fmtPct(v)}をシールド化`,
  };
  return map[spec.id]();
}

export function getArchetypeLabel(archetype: string, loc: Locale = getLocale()): string {
  return ARCHETYPE_LABELS[archetype]?.[loc] ?? archetype;
}

export function describeRuleCard(card: RuleCardDef, tier: RuleTier = 1, loc: Locale = getLocale()): string {
  if (!card.triggers.length) return '';
  const sep = loc === 'zh' ? '；' : loc === 'en' ? '; ' : '・';
  return card.triggers
    .map((tr) => {
      const hookTxt = HOOK_LABELS[tr.hook]?.[loc] ?? tr.hook;
      const fxTxt = tr.effects.map((e) => describeEffect(e, tier, loc)).join(loc === 'en' ? ' + ' : '，');
      return `【${hookTxt}】${fxTxt}`;
    })
    .join(sep);
}

export function findCatalogCard(id: string): CatalogRuleCardDef | RuleCardDef | undefined {
  return RULE_CARDS.find((c) => c.id === id) ?? RULE_CORES.find((c) => c.id === id);
}
