/**
 * HeatPact：「天劫仪」Risk 0–6 自定义机制修饰器系统（S28）。
 * 含 12 条独立机制修饰器、天劫值（0–6）计算、首通解锁判定及 Risk 6 隐藏终幕开启。
 */
export interface HeatPactModifierDef {
  id: string;
  titleKey: string;
  name: string;
  heatValue: 1 | 2;
  category: 'arena' | 'boss' | 'economy' | 'player';
}

export const HEAT_PACT_MODIFIERS: readonly HeatPactModifierDef[] = [
  { id: 'hp_hazard_accel', titleKey: 'heat.hazardAccel', name: '地脉暴走（机关周期 -30%）', heatValue: 1, category: 'arena' },
  { id: 'hp_boss_feint', titleKey: 'heat.bossFeint', name: '慢刀变招（Boss 二次派生加速）', heatValue: 1, category: 'boss' },
  { id: 'hp_twin_elite', titleKey: 'heat.twinElite', name: '双生残影（精英战追加一名残影）', heatValue: 2, category: 'boss' },
  { id: 'hp_heal_tax', titleKey: 'heat.healTax', name: '战间限疗（整备站维修仅恢复 18%）', heatValue: 1, category: 'economy' },
  { id: 'hp_start_curse', titleKey: 'heat.startCurse', name: '玄铁宿咒（开局附带 -10% 护盾减伤）', heatValue: 1, category: 'player' },
  { id: 'hp_time_limit', titleKey: 'heat.timeLimit', name: '燃刻限时（单场超过 180s 开始灼烧）', heatValue: 1, category: 'arena' },
  { id: 'hp_posture_hard', titleKey: 'heat.postureHard', name: '铁骨镇岳（Boss 韧性 +25%）', heatValue: 1, category: 'boss' },
  { id: 'hp_minion_armor', titleKey: 'heat.minionArmor', name: '重装量产（杂兵默认带护盾链接）', heatValue: 1, category: 'boss' },
  { id: 'hp_shop_markup', titleKey: 'heat.shopMarkup', name: '黑市涨价（商店物价 +25%）', heatValue: 1, category: 'economy' },
  { id: 'hp_tight_parry', titleKey: 'heat.tightParry', name: '严苛弹反（弹反窗口 -30ms）', heatValue: 2, category: 'player' },
  { id: 'hp_boss_vital', titleKey: 'heat.bossVital', name: '太虚狂化（Boss 生命 +30%）', heatValue: 2, category: 'boss' },
  { id: 'hp_no_supply', titleKey: 'heat.noSupply', name: '断绝补给（补给节点不再回血）', heatValue: 1, category: 'economy' },
];

export interface HeatPactSummary {
  selectedIds: string[];
  rawHeat: number;
  riskLevel: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  hiddenFinaleUnlocked: boolean;
  hpMul: number;
  postureMul: number;
  hazardRateMul: number;
  shopPriceMul: number;
  intermissionHealRatio: number;
  parryWindowDeltaSec: number;
  twinElites: boolean;
  timeLimitSec: number | null;
}

export function isHeatPactUnlocked(normalCampaignClears: number): boolean {
  return normalCampaignClears >= 1;
}

export function computeHeatRisk(selectedIds: readonly string[]): HeatPactSummary {
  const valid = new Set<string>();
  let rawHeat = 0;
  for (const id of selectedIds) {
    const def = HEAT_PACT_MODIFIERS.find((m) => m.id === id);
    if (def && !valid.has(id)) {
      valid.add(id);
      rawHeat += def.heatValue;
    }
  }
  const riskLevel = Math.max(0, Math.min(6, rawHeat)) as HeatPactSummary['riskLevel'];
  const hiddenFinaleUnlocked = riskLevel >= 6;

  return {
    selectedIds: Array.from(valid),
    rawHeat,
    riskLevel,
    hiddenFinaleUnlocked,
    hpMul: valid.has('hp_boss_vital') ? 1.3 : 1.0,
    postureMul: valid.has('hp_posture_hard') ? 1.25 : 1.0,
    hazardRateMul: valid.has('hp_hazard_accel') ? 1.35 : 1.0,
    shopPriceMul: valid.has('hp_shop_markup') ? 1.25 : 1.0,
    intermissionHealRatio: valid.has('hp_heal_tax') ? 0.18 : 0.35,
    parryWindowDeltaSec: valid.has('hp_tight_parry') ? -0.03 : 0,
    twinElites: valid.has('hp_twin_elite'),
    timeLimitSec: valid.has('hp_time_limit') ? 180 : null,
  };
}
