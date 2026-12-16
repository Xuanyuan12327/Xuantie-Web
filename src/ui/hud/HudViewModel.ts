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
  guard: boolean;
  parry: boolean;
  broken: boolean;
}

export function panelView(
  hp: number, maxHp: number, en: number, prop: number, maxProp: number,
  guard: boolean, parry: boolean, broken: boolean,
): PanelView {
  const mh = Math.max(1, maxHp);
  const h = Math.max(0, hp);
  const ratio = h / mh;
  return {
    hpText: `${Math.ceil(h)} / ${maxHp}`,
    hpPct: clamp(ratio, 0, 1) * 100,
    enPct: clamp(en, 0, 100),
    propPct: clamp(prop / Math.max(1, maxProp), 0, 1) * 100,
    low: ratio < 0.28 && h > 0,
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
