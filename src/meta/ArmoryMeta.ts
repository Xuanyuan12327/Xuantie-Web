/**
 * ArmoryMeta：1.0 买断制局外系统（S31）。
 * - 7 机里程碑解锁（3 台初始免费 + 4 台经通关/弹反/天劫解锁）
 * - 3 项封顶容错天赋（Lv.0..3）
 * - 合金币军械库（涂装/武器特效/铭牌/4 座机库主题）
 * - 荣誉里程碑非卖品涂装 + 「七机档案」100% 毕业进度
 */
import type { MechId } from '../config';

export const PREMIUM_PASS_ENABLED = false;

export interface MechMilestoneDef {
  mech: MechId;
  unlockedByDefault: boolean;
  requirementLabel: string;
  checkUnlocked: (stats: { normalClears: number; parries: number; maxRisk: number; bossesDefeated: number }) => boolean;
}

export const MECH_UNLOCK_MILESTONES: readonly MechMilestoneDef[] = [
  { mech: 'blade', unlockedByDefault: true, requirementLabel: '初始机甲', checkUnlocked: () => true },
  { mech: 'cannon', unlockedByDefault: true, requirementLabel: '初始机甲', checkUnlocked: () => true },
  { mech: 'tank', unlockedByDefault: true, requirementLabel: '初始机甲', checkUnlocked: () => true },
  { mech: 'dash', unlockedByDefault: false, requirementLabel: '通关 Act 1 任意难度', checkUnlocked: (s) => s.bossesDefeated >= 1 || s.normalClears >= 1 },
  { mech: 'falcon', unlockedByDefault: false, requirementLabel: '累计精准弹反 ≥ 12 次', checkUnlocked: (s) => s.parries >= 12 || s.normalClears >= 1 },
  { mech: 'anvil', unlockedByDefault: false, requirementLabel: '通关完整主线（Act 4）', checkUnlocked: (s) => s.normalClears >= 1 },
  { mech: 'wolf', unlockedByDefault: false, requirementLabel: '达成天劫 Risk 3 胜利', checkUnlocked: (s) => s.maxRisk >= 3 },
];

export type MercyTalentId = 'emergency_armor' | 'intermission_discount' | 'posture_focus';

export interface MercyTalentDef {
  id: MercyTalentId;
  name: string;
  desc: string;
  maxLevel: 3;
  costs: [number, number, number];
}

export const MERCY_TALENTS: readonly MercyTalentDef[] = [
  {
    id: 'emergency_armor',
    name: '应急玄铁甲',
    desc: '开局附带一次性急救护盾（+15 / +30 / +45）。',
    maxLevel: 3,
    costs: [80, 160, 260],
  },
  {
    id: 'intermission_discount',
    name: '整备站折让',
    desc: '战间整备站商品价格降低 5% / 10% / 15%。',
    maxLevel: 3,
    costs: [90, 180, 280],
  },
  {
    id: 'posture_focus',
    name: '破韧聚能',
    desc: '精准弹反或击破敌人架势时回复护盾与能量（+12 / +24 / +36）。',
    maxLevel: 3,
    costs: [75, 150, 240],
  },
];

export type ArmoryItemKind = 'skin' | 'trail' | 'plate' | 'hangar';

export interface ArmoryItemDef {
  id: string;
  kind: ArmoryItemKind;
  name: string;
  cost: number;
  mech?: MechId;
}

export const HANGAR_THEMES = ['dojo_forge', 'deepsea_dock', 'cyber_spire', 'armillary_citadel'] as const;
export type HangarThemeId = typeof HANGAR_THEMES[number];

export const ARMORY_ITEMS: readonly ArmoryItemDef[] = [
  { id: 'hangar_dojo_forge', kind: 'hangar', name: '山门锻造库', cost: 0 },
  { id: 'hangar_deepsea_dock', kind: 'hangar', name: '深渊潜坞库', cost: 180 },
  { id: 'hangar_cyber_spire', kind: 'hangar', name: '灵枢霓虹台', cost: 220 },
  { id: 'hangar_armillary_citadel', kind: 'hangar', name: '天枢浑仪殿', cost: 320 },
  { id: 'skin_blade_obsidian', kind: 'skin', name: '赤刃·玄曜漆', cost: 120, mech: 'blade' },
  { id: 'skin_cannon_cobalt', kind: 'skin', name: '雷炮·沧澜', cost: 120, mech: 'cannon' },
  { id: 'skin_tank_vermilion', kind: 'skin', name: '铁壁·朱雀', cost: 140, mech: 'tank' },
  { id: 'skin_dash_phantom', kind: 'skin', name: '疾影·幻紫', cost: 150, mech: 'dash' },
  { id: 'skin_falcon_arctic', kind: 'skin', name: '猎隼·霜羽', cost: 150, mech: 'falcon' },
  { id: 'skin_anvil_magma', kind: 'skin', name: '炽砧·熔核', cost: 160, mech: 'anvil' },
  { id: 'skin_wolf_bloodmoon', kind: 'skin', name: '荒狼·血月', cost: 160, mech: 'wolf' },
  { id: 'trail_gold_spark', kind: 'trail', name: '白金剑气拖尾', cost: 150 },
  { id: 'trail_violet_arc', kind: 'trail', name: '紫电残影拖尾', cost: 150 },
  { id: 'plate_vanguard_amber', kind: 'plate', name: '先驱金珀铭牌', cost: 100 },
];

export interface HonorMilestoneDef {
  id: string;
  skinId: string;
  name: string;
  requirement: string;
}

export const HONOR_MILESTONES: readonly HonorMilestoneDef[] = [
  { id: 'honor_normal_clear', skinId: 'skin_honor_vanguard', name: '山门传火纪念涂装', requirement: '通关主线第 4 幕' },
  { id: 'honor_risk6_true', skinId: 'skin_honor_primordial', name: '原初玄铁辉光涂装', requirement: 'Risk 6 击败天枢·原初玄铁' },
  { id: 'honor_rush_splus', skinId: 'skin_honor_grandmaster', name: '宗师 S+ 鎏金涂装', requirement: 'Boss Rush 获得 S+ 评价' },
];

export interface ArmoryProfileState {
  talents: Record<MercyTalentId, number>;
  ownedArmoryIds: string[];
  equippedHangar: HangarThemeId;
  unlockedHonors: string[];
  codexBosses: string[];
  codexCards: string[];
  codexRelics: string[];
  codexEndings: ('normal' | 'true')[];
}

export function isSkinUnlocked(armory: ArmoryProfileState, skinId: string): boolean {
  if (!skinId || skinId === 'default') return true;
  if (armory.ownedArmoryIds.includes(skinId)) return true;
  return HONOR_MILESTONES.some((h) => h.skinId === skinId && armory.unlockedHonors.includes(h.id));
}

export function createDefaultArmoryProfile(): ArmoryProfileState {
  return {
    talents: {
      emergency_armor: 0,
      intermission_discount: 0,
      posture_focus: 0,
    },
    ownedArmoryIds: ['hangar_dojo_forge'],
    equippedHangar: 'dojo_forge',
    unlockedHonors: [],
    codexBosses: [],
    codexCards: [],
    codexRelics: [],
    codexEndings: [],
  };
}

export function upgradeMercyTalent(
  armory: ArmoryProfileState,
  coins: number,
  talentId: MercyTalentId,
): { ok: true; newLevel: number; newCoins: number } | { ok: false; reason: 'maxed' | 'insufficient_coins' | 'not_found' } {
  const def = MERCY_TALENTS.find((t) => t.id === talentId);
  if (!def) return { ok: false, reason: 'not_found' };
  const cur = armory.talents[talentId] ?? 0;
  if (cur >= def.maxLevel) return { ok: false, reason: 'maxed' };
  const cost = def.costs[cur];
  if (coins < cost) return { ok: false, reason: 'insufficient_coins' };
  armory.talents[talentId] = cur + 1;
  return { ok: true, newLevel: cur + 1, newCoins: coins - cost };
}

export function buyArmoryItem(
  armory: ArmoryProfileState,
  coins: number,
  itemId: string,
): { ok: true; newCoins: number } | { ok: false; reason: 'not_found' | 'owned' | 'insufficient_coins' } {
  const item = ARMORY_ITEMS.find((x) => x.id === itemId);
  if (!item) return { ok: false, reason: 'not_found' };
  if (armory.ownedArmoryIds.includes(itemId)) return { ok: false, reason: 'owned' };
  if (coins < item.cost) return { ok: false, reason: 'insufficient_coins' };
  armory.ownedArmoryIds.push(itemId);
  if (item.kind === 'hangar') {
    armory.equippedHangar = item.id.replace('hangar_', '') as HangarThemeId;
  }
  return { ok: true, newCoins: coins - item.cost };
}

export function unlockHonorMilestone(armory: ArmoryProfileState, honorId: string): boolean {
  const exists = HONOR_MILESTONES.some((h) => h.id === honorId);
  if (!exists || armory.unlockedHonors.includes(honorId)) return false;
  armory.unlockedHonors.push(honorId);
  return true;
}

export interface CodexProgressSummary {
  pct: number;
  bosses: number;
  bossesTotal: number;
  cards: number;
  cardsTotal: number;
  relics: number;
  relicsTotal: number;
  endings: number;
  endingsTotal: number;
  honors: number;
  honorsTotal: number;
}

export function computeCodexCompletion(armory: ArmoryProfileState): CodexProgressSummary {
  const bossesTotal = 9;
  const cardsTotal = 170;
  const relicsTotal = 24;
  const endingsTotal = 2;
  const honorsTotal = HONOR_MILESTONES.length;

  const done =
    Math.min(bossesTotal, armory.codexBosses.length) +
    Math.min(cardsTotal, armory.codexCards.length) +
    Math.min(relicsTotal, armory.codexRelics.length) +
    Math.min(endingsTotal, armory.codexEndings.length) +
    Math.min(honorsTotal, armory.unlockedHonors.length);
  const total = bossesTotal + cardsTotal + relicsTotal + endingsTotal + honorsTotal;

  return {
    pct: Math.min(100, Math.round((done / total) * 1000) / 10),
    bosses: armory.codexBosses.length,
    bossesTotal,
    cards: armory.codexCards.length,
    cardsTotal,
    relics: armory.codexRelics.length,
    relicsTotal,
    endings: armory.codexEndings.length,
    endingsTotal,
    honors: armory.unlockedHonors.length,
    honorsTotal,
  };
}
