import type { MechId } from '../config';

export type CoreId = 'none' | 'striker' | 'bulwark' | 'zephyr' | 'conduit';

export interface TacticalCoreDef {
  id: Exclude<CoreId, 'none'>;
  name: string;
  tag: string;
  color: string;
  desc: string;
  shortDesc: string;
}

export const CORE_ORDER: Exclude<CoreId, 'none'>[] = ['striker', 'bulwark', 'zephyr', 'conduit'];

export const TACTICAL_CORES: Record<Exclude<CoreId, 'none'>, TacticalCoreDef> = {
  striker: {
    id: 'striker',
    name: '破军玄核',
    tag: '强攻',
    color: '#ff8a4c',
    desc: '技能与终结技伤害 +12%，连续命中 3 段额外回复 8 点超载值。',
    shortDesc: '技伤 +12% · 三连蓄能',
  },
  bulwark: {
    id: 'bulwark',
    name: '玄武玄核',
    tag: '磐石',
    color: '#49a0ff',
    desc: '最大生命 +12%，弹反窗口 +35%，成功弹反回复 10 点生命。',
    shortDesc: '生命 +12% · 弹反回血',
  },
  zephyr: {
    id: 'zephyr',
    name: '疾风玄核',
    tag: '推进',
    color: '#55f0ff',
    desc: '移动速度 +7%，冲刺冷却 -18%，推进槽恢复 +30%。',
    shortDesc: '移速 +7% · 闪避回推',
  },
  conduit: {
    id: 'conduit',
    name: '天枢玄核',
    tag: '聚能',
    color: '#eab554',
    desc: '技能冷却 -12%，超载获取 +25%，远程装填与散热速度 +20%。',
    shortDesc: '冷却 -12% · 装填提速',
  },
};

export function normalizeCoreId(v: unknown): CoreId {
  if (v === 'striker' || v === 'bulwark' || v === 'zephyr' || v === 'conduit') return v;
  return 'none';
}

export function pickAiCore(mech: MechId): Exclude<CoreId, 'none'> {
  if (mech === 'tank' || mech === 'anvil') return 'bulwark';
  if (mech === 'dash' || mech === 'wolf') return 'zephyr';
  if (mech === 'cannon' || mech === 'falcon') return 'conduit';
  return 'striker';
}
