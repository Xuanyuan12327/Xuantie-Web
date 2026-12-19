/**
 * PlayerHud：左右机体面板、计时器、回合点、战斗状态旗标、超载槽。
 * 所有节点在构造时缓存；逐帧更新只写变化项（dom.ts 的 setText/setStyle/toggleCls）。
 */
import { MECHS, type MechDef, type MechId } from '../../config';
import { publicUrl } from '../../assetUrl';
import { t } from '../../i18n';
import { locMechName } from '../../i18n/contentLocales';
import { keyLabel, type KeyMap } from '../../input';
import { $, setStyle, setText, toggleCls } from '../core/dom';
import { adPipsView, comboView, odView, panelView, pipStates, pipsView, timerView } from './HudViewModel';
import type { HudData } from '../../ui';

/** 统一 UI 调色：赤刃紫粉 / 雷炮橙白 / 铁壁蓝黄 / 疾影品红青 / 猎隼军绿琥珀 / 炽砧朱红电黄 / 荒狼沙金酸绿 */
export const MECH_COLORS: Record<MechId, [string, string]> = {
  blade: ['#a46bff', '#ff9ade'],
  cannon: ['#ff9a3d', '#fff1d6'],
  tank: ['#49a0ff', '#ffd84d'],
  dash: ['#e055c0', '#7df3ff'],
  falcon: ['#6fbfa6', '#ffc46b'],
  anvil: ['#f2633a', '#ffe066'],
  wolf: ['#d98a4a', '#c8ff5a'],
};

interface SideEls {
  root: HTMLElement;
  name: HTMLElement;
  tag: HTMLElement | null;
  hpText: HTMLElement;
  hp: HTMLElement;
  ghost: HTMLElement;
  en: HTMLElement;
  prop: HTMLElement;
  odFill: HTMLElement;
  odWrap: HTMLElement;
  odTag: HTMLElement;
}

export class PlayerHud {
  private readonly hud: HTMLElement;
  private readonly p1: SideEls;
  private readonly p2: SideEls;
  private readonly adBox: HTMLElement;
  private adPips: HTMLElement[] = [];
  private adMax = -1;
  private readonly timer: HTMLElement;
  private readonly timerLabel: HTMLElement;
  private readonly timerCol: HTMLElement | null;
  private readonly rpP1: HTMLElement;
  private readonly rpP2: HTMLElement;
  private readonly airCombo: HTMLElement;
  private readonly airComboN: HTMLElement;
  private readonly lockTag: HTMLElement;
  private roundKey = '';
  /** Last rendered HP percentage per side; used to snap the ghost bar on heals instead of trailing it. */
  private lastHpPct: [number, number] = [-1, -1];
  private hitShakeTimers: [number | null, number | null] = [null, null];

  constructor() {
    this.hud = $('hud');
    this.p1 = {
      root: $('hud-p1'),
      name: $('p1-name'),
      tag: null,
      hpText: $('p1-hp-text'),
      hp: $('p1-hp'),
      ghost: $('p1-ghost'),
      en: $('p1-en'),
      prop: $('p1-prop'),
      odFill: $('p1-od'),
      odWrap: $('p1-od-wrap'),
      odTag: $('p1-od-tag'),
    };
    this.p2 = {
      root: $('hud-p2'),
      name: $('p2-name'),
      tag: $('p2-tag'),
      hpText: $('p2-hp-text'),
      hp: $('p2-hp'),
      ghost: $('p2-ghost'),
      en: $('p2-en'),
      prop: $('p2-prop'),
      odFill: $('p2-od'),
      odWrap: $('p2-od-wrap'),
      odTag: $('p2-od-tag'),
    };
    this.adBox = $('p1-ad');
    this.timer = $('hud-timer');
    this.timerLabel = $('hud-timer-label');
    this.timerCol = this.timer.closest('.timer-col');
    this.rpP1 = $('rp-p1');
    this.rpP2 = $('rp-p2');
    this.airCombo = $('air-combo');
    this.airComboN = $('air-combo-n');
    this.lockTag = $('lock-tag');
  }

  /** 对局切换时刷新双方配色、名称、标签与缓存 */
  setMechs(p1: MechId, p2: MechId, p2Tag: string): void {
    const a: MechDef = MECHS[p1];
    const b: MechDef = MECHS[p2];
    const [c1, c1b] = MECH_COLORS[p1];
    const [c2, c2b] = MECH_COLORS[p2];
    setStyle(this.hud, '--p1c', c1);
    setStyle(this.hud, '--p1c-2', c1b);
    setStyle(this.hud, '--p2c', c2);
    setStyle(this.hud, '--p2c-2', c2b);
    this.applyPanel(this.p1, a, 'P1', c1, c1b);
    this.applyPanel(this.p2, b, p2Tag, c2, c2b);
    setText(this.p1.name, locMechName(p1, a.name));
    setText(this.p2.name, locMechName(p2, b.name));
    if (this.p2.tag) setText(this.p2.tag, p2Tag);
    this.roundKey = '';
    this.adMax = -1;
    this.lastHpPct = [-1, -1];
  }

  private applyPanel(side: SideEls, m: MechDef, tag: string, c1: string, c2: string): void {
    setStyle(side.root, '--mc', c1);
    setStyle(side.root, '--mc-2', c2);
    setStyle(side.root, '--portrait', `url('${publicUrl(`/art/ui/mechs/ui_portrait_${m.id}.png`)}')`);
    if (side.tag) setText(side.tag, tag);
  }

  update(h: HudData, km: KeyMap): void {
    // ---- Campaign / Boss mode: hide 1v1 opponent placeholder & frozen round timer ----
    const hideP2 = Boolean(h.campaignMode);
    toggleCls(this.p2.root, 'hidden', hideP2);
    if (this.timerCol) toggleCls(this.timerCol, 'hidden', Boolean(h.hideTimer));

    // ---- 双方血条 / 能量 / 推进 ----
    const v1 = panelView(h.p1Hp, h.p1MaxHp, h.p1En, h.p1Prop, h.p1MaxProp, h.p1Guard, h.p1Parry, h.p1Broken);
    const v2 = panelView(h.p2Hp, h.p2MaxHp, h.p2En, h.p2Prop, h.p2MaxProp, h.p2Guard, h.p2Parry, h.p2Broken);
    this.applyPanelStats(this.p1, v1, 0);
    this.applyPanelStats(this.p2, v2, 1);

    // ---- 空中冲刺点（我方） ----
    const max = Math.max(0, Math.floor(h.p1AirDashMax));
    if (max !== this.adMax) {
      this.adMax = max;
      this.adBox.innerHTML = '<i></i>'.repeat(max);
      this.adPips = Array.from(this.adBox.querySelectorAll<HTMLElement>('i'));
    }
    const states = adPipsView(max, h.p1AirDash);
    for (let i = 0; i < this.adPips.length; i++) {
      toggleCls(this.adPips[i], 'off', !(states[i] ?? false));
    }

    // ---- 战斗上下文：空中连击 / 锁定 ----
    const combo = comboView(h.airCombo);
    toggleCls(this.airCombo, 'hidden', !combo.show);
    toggleCls(this.airCombo, 'hot', combo.show && combo.hot);
    if (combo.show) setText(this.airComboN, String(h.airCombo));
    toggleCls(this.lockTag, 'hidden', !h.lockOn);

    // ---- 计时器 ----
    const tv = timerView(h.timeLeft, h.round, h.bestOf);
    setText(this.timer, tv.text);
    toggleCls(this.timer, 'low', tv.low);
    setText(this.timerLabel, tv.label);

    // ---- 回合点 ----
    this.updateRoundPips(h.round, h.bestOf, h.wins);

    // ---- 超载槽 ----
    const odKey = keyLabel(km.overdrive);
    const o1 = odView(h.p1Od, h.p1OdT, h.p1OdUsed, odKey);
    const o2 = odView(h.p2Od, h.p2OdT, h.p2OdUsed, odKey);
    this.applyOd(this.p1, o1);
    this.applyOd(this.p2, o2);
  }

  private applyPanelStats(side: SideEls, v: ReturnType<typeof panelView>, idx: 0 | 1): void {
    setText(side.hpText, v.hpText);
    const hpW = `${v.hpPct.toFixed(1)}%`;
    setStyle(side.hp, 'width', hpW);
    setStyle(side.ghost, 'width', hpW);
    // Heals / round resets must not drag the damage trail behind them: snap the ghost bar instantly.
    const prev = this.lastHpPct[idx];
    const healed = prev >= 0 && v.hpPct > prev + 0.05;
    const damaged = prev >= 0 && v.hpPct < prev - 0.5;
    toggleCls(side.root, 'hp-up', healed);
    if (damaged) {
      side.root.classList.remove('hit-shake');
      if (this.hitShakeTimers[idx] !== null) {
        window.clearTimeout(this.hitShakeTimers[idx]!);
      }
      void side.root.offsetWidth;
      side.root.classList.add('hit-shake');
      this.hitShakeTimers[idx] = window.setTimeout(() => {
        side.root.classList.remove('hit-shake');
        this.hitShakeTimers[idx] = null;
      }, 240);
    }
    this.lastHpPct[idx] = v.hpPct;
    setStyle(side.en, 'width', `${v.enPct.toFixed(1)}%`);
    setStyle(side.prop, 'width', `${v.propPct.toFixed(1)}%`);
    toggleCls(side.root, 'low', v.low);
    toggleCls(side.root, 'en-low', v.enLow);
    toggleCls(side.root, 'guard', v.guard);
    toggleCls(side.root, 'parry', v.parry);
    toggleCls(side.root, 'broken', v.broken);
  }

  private applyOd(side: SideEls, v: ReturnType<typeof odView>): void {
    setStyle(side.odFill, 'width', `${v.pct.toFixed(1)}%`);
    toggleCls(side.odWrap, 'active', v.active);
    toggleCls(side.odWrap, 'ready', v.ready);
    toggleCls(side.odWrap, 'spent', v.spent);
    setText(side.odTag, v.tag);
  }

  private updateRoundPips(round: number, bestOf: number, wins: [number, number]): void {
    const pv = pipsView(round, bestOf, wins);
    const show = pv !== null;
    toggleCls(this.rpP1, 'hidden', !show);
    toggleCls(this.rpP2, 'hidden', !show);
    if (!pv) { this.roundKey = ''; return; }
    if (this.roundKey === pv.key) return;
    this.roundKey = pv.key;
    this.renderPips(this.rpP1, pv.need, pv.p1, pv.p1Mp);
    this.renderPips(this.rpP2, pv.need, pv.p2, pv.p2Mp);
  }

  private renderPips(el: HTMLElement, need: number, won: number, mp: boolean): void {
    let html = '';
    for (const st of pipStates(need, won)) html += `<i class="rp-pip ${st}"></i>`;
    if (mp) html += `<span class="rp-tag">${t('hud.matchPoint')}</span>`;
    el.innerHTML = html;
    toggleCls(el, 'mp', mp);
  }
}
