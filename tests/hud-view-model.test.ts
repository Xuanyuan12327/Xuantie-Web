import { describe, it, expect } from 'vitest';
import {
  EN_LOW_THRESHOLD, panelView, timerView, pipsView, pipStates, comboView, COMBO_MIN, COMBO_HOT,
  dmgClass, dmgTtl, DMG_TTL, EVENT_LABELS, EVENT_HOLD_MIN, EVENT_HOLD_MAX, clampEventHold, eventLabelOf,
} from '../src/ui/hud/HudViewModel';

describe('HUD view model', () => {
  it('panelView flags near-break guard energy and low hp', () => {
    const safe = panelView(100, 120, 60, 50, 100, false, false, false);
    expect(safe.enLow).toBe(false);
    expect(safe.low).toBe(false);
    expect(safe.hpText).toBe('100 / 120');
    expect(safe.hpPct).toBeCloseTo((100 / 120) * 100);

    const edge = panelView(100, 120, EN_LOW_THRESHOLD, 50, 100, true, false, false);
    expect(edge.enLow).toBe(true);
    expect(edge.guard).toBe(true);

    const lowHp = panelView(20, 120, 80, 0, 100, false, false, false);
    expect(lowHp.low).toBe(true);
    expect(lowHp.enLow).toBe(false);
    expect(lowHp.propPct).toBe(0);
  });

  it('pipStates encodes won / current / pending without colour', () => {
    expect(pipStates(2, 0)).toEqual(['cur', 'todo']);
    expect(pipStates(2, 1)).toEqual(['won', 'cur']);
    expect(pipStates(2, 2)).toEqual(['won', 'won']);
    expect(pipStates(3, 1)).toEqual(['won', 'cur', 'todo']);
    expect(pipStates(0, 1)).toEqual([]);
    // 越界输入钳制
    expect(pipStates(2, 5)).toEqual(['won', 'won']);
    expect(pipStates(2, -3)).toEqual(['cur', 'todo']);
  });

  it('comboView only shows from 2 hits and turns hot at 5+', () => {
    expect(comboView(0).show).toBe(false);
    expect(comboView(1).show).toBe(false);
    expect(comboView(COMBO_MIN)).toEqual({ show: true, hot: false });
    expect(comboView(4)).toEqual({ show: true, hot: false });
    expect(comboView(COMBO_HOT)).toEqual({ show: true, hot: true });
    expect(comboView(12).hot).toBe(true);
    expect(COMBO_MIN).toBe(2);
    expect(COMBO_HOT).toBe(5);
  });

  it('timerView warns in the last 10 seconds', () => {
    expect(timerView(10.2, 1, 1)).toMatchObject({ text: '11', low: false });
    expect(timerView(9.5, 1, 1)).toMatchObject({ text: '10', low: true });
    expect(timerView(10, 2, 3)).toMatchObject({ text: '10', low: true, label: 'ROUND 2/3' });
    expect(timerView(30, 1, 1)).toMatchObject({ text: '30', low: false, label: 'TIME' });
    expect(timerView(-1, 1, 1)).toMatchObject({ text: '0', low: true });
  });

  it('pipsView hides outside best-of series', () => {
    expect(pipsView(1, 1, [0, 0])).toBeNull();
    const pv = pipsView(2, 3, [1, 0]);
    expect(pv).toMatchObject({ need: 2, p1: 1, p2: 0, p1Mp: true, p2Mp: false });
  });

  it('damage tiers map to classes and keep TTLs above their CSS animation duration', () => {
    expect(dmgClass('crit')).toBe('crit');
    expect(dmgClass('block')).toBe('block');
    expect(dmgClass('info')).toBe('info');
    expect(dmgClass('normal')).toBe('');
    expect(dmgClass('unknown')).toBe('');
    // CSS 动画时长：normal 620 / block 680 / heal 720 / dot 520 / crit 880 / info 820
    expect(dmgTtl('')).toBeGreaterThanOrEqual(620);
    expect(dmgTtl('block')).toBeGreaterThanOrEqual(680);
    expect(dmgTtl('heal')).toBeGreaterThanOrEqual(720);
    expect(dmgTtl('dot')).toBeGreaterThanOrEqual(520);
    expect(dmgTtl('crit')).toBeGreaterThanOrEqual(880);
    expect(dmgTtl('info')).toBeGreaterThanOrEqual(820);
    expect(dmgTtl('weird')).toBe(DMG_TTL.normal);
    // 普通伤害小而快，暴击/破防更久
    expect(DMG_TTL.normal).toBeLessThan(DMG_TTL.crit);
    expect(DMG_TTL.normal).toBeLessThan(DMG_TTL.info);
  });

  it('combat event labels cover the four callouts within 500–900ms', () => {
    for (const tone of ['parry', 'counter', 'break', 'dodge'] as const) {
      const def = EVENT_LABELS[tone];
      expect(def.tone).toBe(tone);
      expect(def.en.length).toBeGreaterThan(0);
      expect(def.cn.length).toBeGreaterThan(0);
      expect(def.holdMs).toBeGreaterThanOrEqual(EVENT_HOLD_MIN);
      expect(def.holdMs).toBeLessThanOrEqual(EVENT_HOLD_MAX);
    }
    expect(EVENT_LABELS.parry.en).toBe('PARRY');
    expect(EVENT_LABELS.counter.en).toBe('COUNTER');
    expect(EVENT_LABELS.break.en).toBe('BREAK');
    expect(EVENT_LABELS.dodge.en).toBe('PERFECT DODGE');
    expect(EVENT_HOLD_MIN).toBe(500);
    expect(EVENT_HOLD_MAX).toBe(900);
    expect(clampEventHold(100)).toBe(500);
    expect(clampEventHold(5000)).toBe(900);
    expect(clampEventHold(720)).toBe(720);
    expect(clampEventHold(Number.NaN)).toBe(EVENT_LABELS.parry.holdMs);
  });

  it('eventLabelOf derives labels from the combat damage-number stream only', () => {
    expect(eventLabelOf('弹反', 'block')?.tone).toBe('parry');
    expect(eventLabelOf('破防', 'info')?.tone).toBe('break');
    // 数值伤害 / 超载文字不会误触发事件标签
    expect(eventLabelOf('123', 'crit')).toBeNull();
    expect(eventLabelOf('超载!', 'crit')).toBeNull();
    expect(eventLabelOf('超载就绪', 'crit')).toBeNull();
    expect(eventLabelOf('爆发!', 'crit')).toBeNull();
    expect(eventLabelOf('', 'block')).toBeNull();
    // '弹反' 只认 block 事件流（避免提示/事件流文字误报）
    expect(eventLabelOf('弹反', 'info')).toBeNull();
    // COUNTER / PERFECT DODGE 预留文本匹配（当前战斗尚未发出）
    expect(eventLabelOf('反击', 'crit')?.tone).toBe('counter');
    expect(eventLabelOf('完美闪避', 'info')?.tone).toBe('dodge');
  });
});
