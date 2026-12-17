import type { Difficulty, MechId } from '../config';
import { MECH_ORDER } from '../config';
import { Rng } from '../sim/Rng';

export interface RiskDef {
  lv: number;
  name: string;
  en: string;
  desc: string;
  affix: string;
  dmgMul: number;
  hpMul: number;
  speedMul: number;
  hazardMul: number;
  reward: number;
}

export const PVE_RISKS: RiskDef[] = [
  {
    lv: 0, name: '试探', en: 'RISK 0', desc: '标准破阵试炼：熟悉波次节奏与强化选择。',
    affix: '无额外词缀', dmgMul: 1, hpMul: 1, speedMul: 1, hazardMul: 1, reward: 1,
  },
  {
    lv: 1, name: '淬火', en: 'RISK 1', desc: '敌人更具威胁，但局外奖励更好。',
    affix: '狂潮：敌方攻击 +18% · 生命 +10% · 移速 +6%', dmgMul: 1.18, hpMul: 1.1, speedMul: 1.06, hazardMul: 1.25, reward: 1.5,
  },
  {
    lv: 2, name: '炼狱', en: 'RISK 2', desc: '为熟练者准备的极限试炼。',
    affix: '灾变：敌方攻击 +38% · 生命 +22% · 移速 +12% · 机关伤害 +50%',
    dmgMul: 1.38, hpMul: 1.22, speedMul: 1.12, hazardMul: 1.5, reward: 2.2,
  },
];

export interface PveWaveDef {
  wave: number;
  mech: MechId;
  elite: boolean;
  boss: boolean;
  hpMul: number;
  dmgMul: number;
  speedMul: number;
  diff: Difficulty;
  title: string;
  sub: string;
  /** bonus affix shown on elite / boss waves */
  affix: string;
}

const WAVE_MECHS: MechId[] = ['blade', 'dash', 'cannon', 'tank', 'falcon', 'anvil', 'wolf'];

/** Deterministic wave composition from (seed, wave, risk). */
export function pveWaveDef(wave: number, risk: number, seed: number): PveWaveDef {
  const rng = new Rng((seed ^ Math.imul(wave, 0x9e3779b1)) >>> 0);
  const boss = wave % 10 === 0;
  const elite = !boss && wave % 5 === 0;
  let mech: MechId;
  if (boss) mech = rng.pick(['tank', 'blade', 'cannon', 'anvil', 'wolf']);
  else if (wave === 1) mech = 'blade';
  else if (wave === 2) mech = 'dash';
  else mech = WAVE_MECHS[(wave + rng.int(WAVE_MECHS.length)) % WAVE_MECHS.length];
  const r = PVE_RISKS[Math.max(0, Math.min(PVE_RISKS.length - 1, risk))];
  const hpMul = (1 + 0.13 * (wave - 1) + (elite ? 0.4 : 0) + (boss ? 1.05 : 0)) * r.hpMul;
  const dmgMul = (1 + 0.06 * (wave - 1) + (elite ? 0.14 : 0) + (boss ? 0.28 : 0)) * r.dmgMul;
  const speedMul = Math.min(1.3, 1 + 0.012 * (wave - 1) + (elite ? 0.05 : 0) + (boss ? 0.08 : 0)) * r.speedMul;
  const diff: Difficulty = Math.max(0, Math.min(2, Math.floor((wave - 1) / 4) + (risk >= 2 ? 1 : 0))) as Difficulty;
  const affix = boss ? '镇域核心：更强生命与攻击' : elite ? '精英：更强生命与攻击' : '';
  const title = boss ? `Boss · 第 ${wave} 波` : elite ? `精英 · 第 ${wave} 波` : `第 ${wave} 波`;
  const sub = boss ? '击毁镇域核心以继续推进' : elite ? '强化机体来袭' : '守住阵地，击毁来袭机体';
  return { wave, mech, elite, boss, hpMul, dmgMul, speedMul, diff, title, sub, affix };
}

export interface PveUpgradeDef {
  id: string;
  mech: MechId | 'any';
  name: string;
  tag: string;
  desc: string;
}

export const PVE_UPGRADES: PveUpgradeDef[] = [
  // 赤刃
  { id: 'b_q_wide', mech: 'blade', name: '赤月·广域', tag: '技能', desc: '斩月(Q) 伤害 +30%，突进距离与挥砍角度提升。' },
  { id: 'b_finisher_blast', mech: 'blade', name: '终结爆破', tag: '普攻', desc: '第三段连斩命中时附加一次小范围爆炸。' },
  { id: 'b_dash_slash', mech: 'blade', name: '影步留痕', tag: '机动', desc: '冲刺的起点留下延时绽放的斩击波。' },
  { id: 'b_kill_haste', mech: 'blade', name: '嗜血回响', tag: '循环', desc: '击毁敌人重置斩月(Q) 冷却与冲刺，并回复 20 能量。' },
  // 雷炮
  { id: 'c_rail_core', mech: 'cannon', name: '临界炮芯', tag: '技能', desc: '电磁炮(Q) 伤害 +40%，击退与弹体判定更强。' },
  { id: 'c_bomb_rain', mech: 'cannon', name: '散射过载', tag: '技能', desc: '散射爆弹(E) 额外抛射 2 枚爆弹。' },
  { id: 'c_double_bolt', mech: 'cannon', name: '双重连射', tag: '普攻', desc: '普攻一次射出两发小角度散射能量弹。' },
  { id: 'c_blast_haste', mech: 'cannon', name: '冷却回路', tag: '循环', desc: '击毁敌人减少散射爆弹(E) 3 秒冷却并回复 25 能量。' },
  // 铁壁
  { id: 't_quake_big', mech: 'tank', name: '巨震', tag: '技能', desc: '震地冲撞(Q) 范围 +30%，伤害 +25%。' },
  { id: 't_parry_wave', mech: 'tank', name: '弹反冲击', tag: '防御', desc: '精准弹反时释放一圈震荡波造成伤害。' },
  { id: 't_block_armor', mech: 'tank', name: '稳固护甲', tag: '防御', desc: '格挡成功时获得 0.8 秒 35% 减伤。' },
  { id: 't_pulse_heal', mech: 'tank', name: '堡垒修复', tag: '生存', desc: '铁壁堡垒(R) 每次震荡波脉冲回复 5 点生命。' },
  // 疾影
  { id: 'd_q_edge', mech: 'dash', name: '影刃淬毒', tag: '技能', desc: '影袭(Q) 伤害 +35%。' },
  { id: 'd_e_big', mech: 'dash', name: '残像扩容', tag: '技能', desc: '残像(E) 爆炸范围 +50%，伤害 +50%。' },
  { id: 'd_dash_cd', mech: 'dash', name: '轻量推进', tag: '机动', desc: '冲刺冷却缩短 35%。' },
  { id: 'd_kill_haste', mech: 'dash', name: '连环收割', tag: '循环', desc: '击毁敌人重置影袭(Q) 与残像(E) 冷却，并回复 20 能量。' },
  // 猎隼
  { id: 'f_scope', mech: 'falcon', name: '隼眼·精准', tag: '被动', desc: '隼眼标记上限 +1 层，每层增伤额外 +2%。' },
  { id: 'f_rail_pierce', mech: 'falcon', name: '破甲钉芯', tag: '技能', desc: '长轨钉射(Q) 伤害 +35%，贯穿轻型单位后伤害不衰减。' },
  { id: 'f_feather_cd', mech: 'falcon', name: '轻羽循环', tag: '机动', desc: '羽披折跃(E) 的射速加成延长 1 秒，冷却缩短 20%。' },
  { id: 'f_sky_beam', mech: 'falcon', name: '天穹扩散', tag: '技能', desc: '天穹贯穿(R) 射线判定更宽，伤害 +25%。' },
  // 炽砧
  { id: 'a_octagon', mech: 'anvil', name: '八边震击', tag: '技能', desc: '八边崩击(Q) 范围 +25%，伤害 +20%。' },
  { id: 'a_ram_wall', mech: 'anvil', name: '液压撞锤', tag: '技能', desc: '液压突进(E) 撞墙额外伤害 +50%，冷却缩短 15%。' },
  { id: 'a_heat_cap', mech: 'anvil', name: '熔炉扩容', tag: '被动', desc: '热量上限提升至 140，过热时的防御惩罚降低。' },
  { id: 'a_hammer_zone', mech: 'anvil', name: '余烬熔池', tag: '大招', desc: '定音落锤(R) 留下的灼烧区持续更久，伤害 +30%。' },
  // 荒狼
  { id: 'w_claw_edge', mech: 'wolf', name: '裂爪淬锋', tag: '技能', desc: '狼爪裂袭(Q) 第三段伤害 +40%，突进距离提升。' },
  { id: 'w_tail_slow', mech: 'wolf', name: '尾脊寒霜', tag: '技能', desc: '尾脊横扫(E) 减速延长至 2 秒，范围 +20%。' },
  { id: 'w_hunt_time', mech: 'wolf', name: '月下延长', tag: '大招', desc: '月下围猎(R) 持续时间 +3 秒，移速加成提升。' },
  { id: 'w_kill_dash', mech: 'wolf', name: '猎杀本能', tag: '循环', desc: '击毁敌人缩短全部技能 1.5 秒冷却并回复 15 能量。' },
  // 通用
  { id: 'g_vitality', mech: 'any', name: '强化骨架', tag: '生存', desc: '最大生命 +35，并立即回复 35 点生命。' },
  { id: 'g_overclock', mech: 'any', name: '超载循环', tag: '循环', desc: '超载值每秒自动回复 5 点，防御能量回复 +40%。' },
  { id: 'g_mobility', mech: 'any', name: '轻量骨架', tag: '机动', desc: '移动速度 +8%。' },
];

/** Draw 3 distinct upgrade choices for a mech given the owned list. */
export function rollPveUpgrades(mech: MechId, owned: string[], seed: number, wave: number): PveUpgradeDef[] {
  const pool = PVE_UPGRADES.filter(u => (u.mech === mech || u.mech === 'any') && !owned.includes(u.id));
  const rng = new Rng((seed ^ Math.imul(wave, 0x85ebca6b) ^ 0x5bd1e995) >>> 0);
  if (pool.length <= 3) return pool;
  const spec = pool.filter(u => u.mech === mech);
  const any = pool.filter(u => u.mech === 'any');
  const out: PveUpgradeDef[] = [];
  // at least one mech-specific card when available for flavour
  if (spec.length) out.push(rng.pick(spec));
  const rest = rng.shuffle(pool.filter(u => !out.includes(u)));
  while (out.length < 3 && rest.length) out.push(rest.pop()!);
  void any;
  return out;
}

export function pveRewardSummary(wave: number, risk: number): { xp: number; coins: number; season: number } {
  const r = PVE_RISKS[Math.max(0, Math.min(PVE_RISKS.length - 1, risk))];
  const w = Math.max(1, wave);
  return {
    xp: Math.round((30 + w * 12) * r.reward),
    coins: Math.round((15 + w * 6) * r.reward),
    season: Math.round((18 + w * 8) * r.reward),
  };
}

export const PVE_MECH_POOL: readonly MechId[] = MECH_ORDER;
