/**
 * titleContent — 标题页（M1 首页）展示内容数据。
 *  - 七台机甲的首页文案 / 姿态 / 氛围主题预设（颜色直接复用 config.ts 的 MECHS，避免重复维护色表）；
 *  - 赛季信息（与 meta/Store 的 SEASON_NAME 保持一致）；
 *  - 机甲 / 赛季 → 环境粒子主题映射：熔岩余烬、深海气泡、赛博数据流、武道场樱花、高空猎风、熔铸锻炉、荒月磷火。
 * 纯数据模块，不依赖 Three.js / DOM，便于舞台、环境粒子与名册控制器共享。
 */
import { MECHS, MECH_ORDER, type MechId } from '../../config';
import { SEASON_NAME } from '../../meta/Store';

export type AmbientTheme = 'lava' | 'deepsea' | 'cyber' | 'dojo' | 'gale' | 'forge' | 'moor';

export interface TitleMechPose {
  /** 展示偏转角（度，8–18）：朝画面左侧（文案侧）微转，突出轮廓与武器线 */
  yawDeg: number;
  /** 待机能量辉光基线 0..1（只驱动发光槽位，不整体提亮） */
  energy: number;
}

export interface TitleMechContent {
  id: MechId;
  index: number;
  name: string;
  en: string;
  role: string;
  desc: string;
  quote: string;
  /** UI 语义色（与选机 / HUD 同一套机甲色） */
  color: string;
  accent: string;
  /** Three.js 数值色（轮廓光 / 地面能量缝 / 氛围点光） */
  colorHex: number;
  accentHex: number;
  /** 该机甲展示时启用的环境粒子主题 */
  ambiance: AmbientTheme;
  pose: TitleMechPose;
}

interface MechTitlePreset {
  ambiance: AmbientTheme;
  pose: TitleMechPose;
}

/**
 * 机甲展示预设（每台机甲一套专属环境，新三台不再复用旧主题）：
 *  - blade（默认）→ lava：熔火赛季默认余烬 + 尘埃；
 *  - cannon → cyber：数据流微粒；
 *  - tank → deepsea：气泡；
 *  - dash → dojo：低饱和粉白樱花（仅此预设启用，满足「樱花只在匹配主题时出现」）；
 *  - falcon → gale：高空猎风——旋转瞄准环 + 测距标塔 + 横向风痕；
 *  - anvil → forge：熔铸锻炉——铁砧金锭 + 集中火花喷泉 + 锻打冲击环；
 *  - wolf → moor：荒月磷火——裂石磷火 + 冷月弧光 + 低伏地面雾。
 */
const PRESETS: Record<MechId, MechTitlePreset> = {
  blade: { ambiance: 'lava', pose: { yawDeg: 21, energy: 0.32 } },
  cannon: { ambiance: 'cyber', pose: { yawDeg: 10, energy: 0.26 } },
  tank: { ambiance: 'deepsea', pose: { yawDeg: -19, energy: 0.24 } },
  dash: { ambiance: 'dojo', pose: { yawDeg: 22, energy: 0.2 } },
  falcon: { ambiance: 'gale', pose: { yawDeg: -16, energy: 0.28 } },
  anvil: { ambiance: 'forge', pose: { yawDeg: 10, energy: 0.36 } },
  wolf: { ambiance: 'moor', pose: { yawDeg: 21, energy: 0.22 } },
};

export const TITLE_MECHS: TitleMechContent[] = MECH_ORDER.map((id, index) => {
  const def = MECHS[id];
  const preset = PRESETS[id];
  return {
    id,
    index,
    name: def.name,
    en: def.en,
    role: def.role,
    desc: def.desc,
    quote: def.quote,
    color: def.ui,
    accent: def.ui2,
    colorHex: def.color,
    accentHex: def.accent,
    ambiance: preset.ambiance,
    pose: preset.pose,
  };
});

export const TITLE_MECH_BY_ID: Record<MechId, TitleMechContent> = TITLE_MECHS.reduce((acc, m) => {
  acc[m.id] = m;
  return acc;
}, {} as Record<MechId, TitleMechContent>);

export function titleMechIndex(id: MechId): number {
  return MECH_ORDER.indexOf(id);
}

export function titleMechAt(index: number): TitleMechContent {
  const n = TITLE_MECHS.length;
  const i = ((index % n) + n) % n;
  return TITLE_MECHS[i];
}

export interface TitleSeasonInfo {
  /** 英文短码（像素字体展示） */
  code: string;
  /** 中文赛季名（与 SEASON_NAME 同步） */
  name: string;
  /** 完整赛季标签 */
  label: string;
  /** 赛季主题 → 默认环境粒子预设 */
  ambiance: AmbientTheme;
}

const seasonParts = SEASON_NAME.split('·').map((s) => s.trim());

export const TITLE_SEASON: TitleSeasonInfo = {
  code: '第一赛季',
  name: seasonParts[1] ?? '熔火觉醒',
  label: SEASON_NAME,
  ambiance: 'lava',
};

/**
 * 解析展示机甲对应的环境粒子主题：
 * 机甲预设优先；未匹配时退回赛季主题（默认熔岩赛季 → 余烬 + 尘埃）。
 */
export function resolveAmbientTheme(id: MechId, seasonAmbiance: AmbientTheme = TITLE_SEASON.ambiance): AmbientTheme {
  const preset = PRESETS[id];
  return preset ? preset.ambiance : seasonAmbiance;
}

/** 环境粒子主题的可读名（调试 / 无障碍说明用） */
export const AMBIENT_THEME_LABEL: Record<AmbientTheme, string> = {
  lava: '熔火余烬',
  deepsea: '深海气泡',
  cyber: '赛博数据流',
  dojo: '武道场樱花',
  gale: '高空猎风',
  forge: '熔铸锻炉',
  moor: '荒月磷火',
};

/**
 * 樱花粒子只允许低饱和粉白；禁止 0xffbe8a（暖橙）花瓣。
 * 数值供 TitleAmbientDirector 使用（正常混合贴图色的轻微灰度）。
 */
export const SAKURA_PETAL_COLORS = [0xe6b6ca, 0xdba3bc, 0xcc8fab] as const;
