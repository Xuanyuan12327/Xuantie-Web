/**
 * HudViewModel：HUD 纯视图函数（无 DOM 依赖、可单测）。
 * 把 HudData 归一化为各子模块需要的展示描述，写入 DOM 的职责在 PlayerHud / SkillDeck 等控制器。
 */
import { clamp } from '../core/dom';

export interface PanelView {
  hpText: string;
  hpPct: number;
  enPct: number;
  propPct: number;
  low: boolean;
  /** 防御（EN）能量接近破防阈值：亮起警示条纹，不再只靠颜色区分 */
  enLow: boolean;
  guard: boolean;
  parry: boolean;
  broken: boolean;
}

/** 防御能量 ≤ 该值进入「濒临破防」警示（0..100） */
export const EN_LOW_THRESHOLD = 28;

export function panelView(
  hp: number, maxHp: number, en: number, prop: number, maxProp: number,
  guard: boolean, parry: boolean, broken: boolean,
): PanelView {
  const mh = Math.max(1, maxHp);
  const h = Math.max(0, hp);
  const ratio = h / mh;
  const enPct = clamp(en, 0, 100);
  return {
    hpText: `${Math.ceil(h)} / ${maxHp}`,
    hpPct: clamp(ratio, 0, 1) * 100,
    enPct,
    propPct: clamp(prop / Math.max(1, maxProp), 0, 1) * 100,
    low: ratio < 0.28 && h > 0,
    enLow: enPct <= EN_LOW_THRESHOLD,
    guard, parry, broken,
  };
}

export interface TimerView { text: string; low: boolean; label: string; }

export function timerView(timeLeft: number, round: number, bestOf: number): TimerView {
  const t = Math.max(0, Math.ceil(timeLeft));
  return {
    text: String(t),
    low: t <= 10,
    label: bestOf > 1 ? `ROUND ${round}/${bestOf}` : 'TIME',
  };
}

export interface PipsView {
  key: string;
  need: number;
  p1: number;
  p2: number;
  p1Mp: boolean;
  p2Mp: boolean;
}

/** 回合点视图；bestOf<=1 时返回 null（隐藏） */
export function pipsView(round: number, bestOf: number, wins: [number, number]): PipsView | null {
  if (bestOf <= 1) return null;
  const need = (bestOf + 1) >> 1;
  return {
    key: `${round}|${bestOf}|${wins[0]}|${wins[1]}`,
    need,
    p1: wins[0],
    p2: wins[1],
    p1Mp: wins[0] === need - 1,
    p2Mp: wins[1] === need - 1,
  };
}

export type PipState = 'won' | 'cur' | 'todo';

/**
 * 回合点形状编码（不依赖颜色）：
 * won = 实心菱形（已胜）；cur = 圆环带内点（当前/下一分，脉冲）；todo = 空心圆（未得）。
 */
export function pipStates(need: number, won: number): PipState[] {
  const n = Math.max(0, Math.floor(need));
  const w = clamp(Math.floor(won), 0, n);
  const out: PipState[] = [];
  for (let i = 0; i < n; i++) out.push(i < w ? 'won' : i === w ? 'cur' : 'todo');
  return out;
}

export interface ComboView { show: boolean; hot: boolean; }

/** 连击显示阈值：≥2 显示，≥5 进入「高连段」放大强调 */
export const COMBO_MIN = 2;
export const COMBO_HOT = 5;

export function comboView(hits: number): ComboView {
  const n = Math.max(0, Math.floor(hits));
  return { show: n >= COMBO_MIN, hot: n >= COMBO_HOT };
}

/** 伤害数字分档（与 hud.css 的 --dmg-num-size 和各档动画时长对齐，TTL 留 20ms 余量） */
export type DmgKind = 'normal' | 'crit' | 'block' | 'heal' | 'dot' | 'info';

export const DMG_TTL: Record<DmgKind, number> = {
  normal: 640,
  crit: 900,
  block: 700,
  heal: 740,
  dot: 540,
  info: 840,
};

export function dmgClass(kind: string): string {
  switch (kind) {
    case 'crit': case 'block': case 'heal': case 'dot': case 'info': return kind;
    default: return '';
  }
}

export function dmgTtl(kind: string): number {
  return DMG_TTL[(kind || 'normal') as DmgKind] ?? DMG_TTL.normal;
}

/** 战斗事件标签（PARRY / COUNTER / BREAK / PERFECT DODGE）：英文大字 + 中文小标 */
export type EventTone = 'parry' | 'counter' | 'break' | 'dodge';

export interface EventLabel { en: string; cn: string; tone: EventTone; holdMs: number; }

export const EVENT_HOLD_MIN = 500;
export const EVENT_HOLD_MAX = 900;

export const EVENT_LABELS: Record<EventTone, EventLabel> = {
  parry: { en: 'PARRY', cn: '弹反', tone: 'parry', holdMs: 720 },
  counter: { en: 'COUNTER', cn: '反击', tone: 'counter', holdMs: 760 },
  break: { en: 'BREAK', cn: '破防', tone: 'break', holdMs: 820 },
  dodge: { en: 'PERFECT DODGE', cn: '完美闪避', tone: 'dodge', holdMs: 800 },
};

/** 事件标签展示时长夹在 500–900ms：与顿帧 / 音效 / 粒子同步，且不长时间遮挡视野 */
export function clampEventHold(ms: number): number {
  if (!Number.isFinite(ms)) return EVENT_LABELS.parry.holdMs;
  return Math.min(EVENT_HOLD_MAX, Math.max(EVENT_HOLD_MIN, Math.round(ms)));
}

/**
 * 从伤害数字事件流推断事件标签：
 * 当前战斗只发出「弹反」(block) 与「破防」(info)；COUNTER / PERFECT DODGE 预留文本匹配。
 */
export function eventLabelOf(text: string, kind: string): EventLabel | null {
  if (!text) return null;
  if (text.includes('完美闪避')) return EVENT_LABELS.dodge;
  if (text.includes('反击') || /counter/i.test(text)) return EVENT_LABELS.counter;
  if (text.includes('破防')) return EVENT_LABELS.break;
  if (text.includes('弹反') && kind === 'block') return EVENT_LABELS.parry;
  return null;
}

export interface OdView { pct: number; active: boolean; ready: boolean; spent: boolean; tag: string; }

export function odView(od: number, odT: number, odUsed: boolean, odKeyLabel: string): OdView {
  const pct = clamp(od, 0, 100);
  const active = odT > 0;
  const ready = !active && !odUsed && pct >= 100;
  const spent = odUsed && !active;
  const tag = active ? `超载中 ${odT.toFixed(1)}s` : ready ? `超载就绪 · 按 ${odKeyLabel}` : '';
  return { pct, active, ready, spent, tag };
}

export interface SlotView { cdPct: number; cdLabel: string; ready: boolean; busy: boolean; locked: boolean; }

function cdLabelOf(cd: number): string {
  return cd > 0 ? (cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1)) : '';
}

export function skillSlotView(cd: number, total: number, locked: boolean): SlotView {
  const c = Math.max(0, cd);
  const cdPct = clamp((c / Math.max(0.001, total)) * 100, 0, 100);
  const ready = c <= 0 && !locked;
  return { cdPct, cdLabel: cdLabelOf(c), ready, busy: !ready, locked };
}

export const DASH_CD_TOTAL = 1.7;

export function dashSlotView(cd: number, locked: boolean): SlotView {
  const c = Math.max(0, cd);
  const cdPct = clamp((c / DASH_CD_TOTAL) * 100, 0, 100);
  const ready = c <= 0 && !locked;
  return { cdPct, cdLabel: cdLabelOf(c), ready, busy: !ready, locked };
}

export interface OdSlotView {
  active: boolean;
  usedUp: boolean;
  ready: boolean;
  busy: boolean;
  cdPct: number;
  cdLabel: string;
  chargePct: number;
}

export function odSlotView(od: number, odT: number, odUsed: boolean): OdSlotView {
  const active = odT > 0;
  const usedUp = odUsed && !active;
  const ready = !active && !usedUp && od >= 100;
  let cdPct = 0;
  let cdLabel = '';
  if (active) {
    cdPct = clamp((odT / 6) * 100, 0, 100);
    cdLabel = odT.toFixed(1);
  } else if (usedUp) {
    cdPct = 100;
    cdLabel = '—';
  }
  return { active, usedUp, ready, busy: !ready && !active && !usedUp, cdPct, cdLabel, chargePct: clamp(od, 0, 100) };
}

/** 空中冲刺点：返回每个点是否点亮（剩余可用） */
export function adPipsView(max: number, used: number): boolean[] {
  const m = Math.max(0, Math.floor(max));
  const left = m - clamp(Math.floor(used), 0, m);
  const out: boolean[] = [];
  for (let i = 0; i < m; i++) out.push(i < left);
  return out;
}
