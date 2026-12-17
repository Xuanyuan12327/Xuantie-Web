/**
 * CombatFeed：战斗瞬时广播层。
 * 统一承载：事件流（pushFeed）、大通报（announcer）、提示条（setHint）、
 * 伤害数字、受击方向、全屏闪光、低血暗角、开场地图名短标签。
 */
import { $, setText, toggleCls } from '../core/dom';
import { clampEventHold, dmgClass, dmgTtl, EVENT_LABELS, eventLabelOf, type EventTone } from './HudViewModel';

export type FeedKind = 'info' | 'amber' | 'danger' | 'ok';
export type HintKind = 'cooldown' | 'resource' | 'guard' | 'info';
export type { EventTone };

interface DmgEntry { el: HTMLElement; x: number; y: number; t: number; val: number; kind: string; timer: number; }

const FEED_MAX = 3;
const FEED_TTL = 3200;
const EVENT_TAG_MAX = 2;

export class CombatFeed {
  private readonly feedEl: HTMLElement;
  private readonly annEl: HTMLElement;
  private readonly layer: HTMLElement;
  private readonly hitLayer: HTMLElement;
  private readonly flashEl: HTMLElement;
  private readonly vignetteEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly hintTextEl: HTMLElement;
  private readonly mapEl: HTMLElement;
  private readonly flagsEl: HTMLElement | null;

  private annTimer = 0;
  private flashTimer = 0;
  private hintTimer = 0;
  private mapTimer = 0;
  private dmgEntries: DmgEntry[] = [];
  private eventTags: HTMLElement[] = [];

  constructor() {
    this.feedEl = $('feed');
    this.annEl = $('announcer');
    this.layer = $('damage-layer');
    this.hitLayer = $('hit-dirs');
    this.flashEl = $('flash');
    this.vignetteEl = $('vignette');
    this.hintEl = $('hint-bar');
    this.hintTextEl = $('hint-text');
    this.mapEl = $('hud-map');
    this.flagsEl = document.querySelector<HTMLElement>('#hud .combat-flags');
  }

  /** 右上角事件流：最多 3 条，自动淡出 */
  pushFeed(text: string, kind: FeedKind = 'info'): void {
    if (!text) return;
    while (this.feedEl.children.length >= FEED_MAX && this.feedEl.firstElementChild) {
      this.feedEl.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = `feed-item${kind && kind !== 'info' ? ' ' + kind : ''}`;
    el.textContent = text;
    this.feedEl.appendChild(el);
    window.setTimeout(() => {
      el.classList.add('out');
      window.setTimeout(() => el.remove(), 300);
    }, FEED_TTL);
  }

  /**
   * 战斗事件标签（PARRY / COUNTER / BREAK / PERFECT DODGE）：展示 500–900ms，
   * 与顿帧 / 音效 / 粒子同帧触发；挂在右侧战斗标记列（.combat-flags），不遮中央视野。
   * 公开入口：main/battle 可显式调用（COUNTER / PERFECT DODGE 目前无事件源，预留）。
   */
  combatEvent(tone: EventTone, override?: { en?: string; cn?: string; holdMs?: number }): void {
    const def = EVENT_LABELS[tone];
    const host = this.flagsEl;
    if (!def || !host) return;
    const hold = clampEventHold(override?.holdMs ?? def.holdMs);
    while (this.eventTags.length >= EVENT_TAG_MAX) {
      const old = this.eventTags.shift();
      old?.remove();
    }
    const el = document.createElement('div');
    el.className = 'event-tag';
    el.dataset.kind = def.tone;
    const en = document.createElement('b');
    en.textContent = override?.en ?? def.en;
    const cn = document.createElement('span');
    cn.textContent = override?.cn ?? def.cn;
    el.append(en, cn);
    el.style.setProperty('--ev-dur', `${hold}ms`);
    host.appendChild(el);
    this.eventTags.push(el);
    window.setTimeout(() => {
      el.remove();
      this.eventTags = this.eventTags.filter((x) => x !== el);
    }, hold + 40);
  }

  announcer(text: string, kind: string, sub?: string, holdMs = 900): void {
    const el = this.annEl;
    el.innerHTML = '';
    const main = document.createElement('span');
    main.className = 'ann-main';
    main.textContent = text;
    el.appendChild(main);
    if (sub) {
      const s = document.createElement('span');
      s.className = 'ann-sub';
      s.textContent = sub;
      el.appendChild(s);
    }
    el.style.setProperty('--ann-dur', `${Math.max(300, holdMs)}ms`);
    el.className = '';
    void el.offsetWidth;
    el.className = `show ${kind}${sub ? ' has-sub' : ''}`;
    window.clearTimeout(this.annTimer);
    this.annTimer = window.setTimeout(() => { el.className = ''; }, holdMs + 60);
  }

  flash(color: string, alpha: number, dur: number): void {
    const el = this.flashEl;
    el.style.transition = 'none';
    el.style.background = color;
    el.style.opacity = String(Math.min(1, alpha));
    void el.offsetWidth;
    el.style.transition = `opacity ${Math.max(0.05, dur)}s ease-out`;
    el.style.opacity = '0';
    window.clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => { el.style.opacity = '0'; }, dur * 1000 + 40);
  }

  damageNumber(px: number, py: number, text: string, kind: string, dirX = 0, dirY = -12): void {
    const layer = this.layer;
    const now = performance.now();
    const cls = dmgClass(kind);
    // 事件标签与伤害数字同源触发（弹反 / 破防…）
    const ev = eventLabelOf(text, kind);
    if (ev) this.combatEvent(ev.tone);
    const num = /^\d+$/.test(text) ? Number(text) : NaN;
    this.dmgEntries = this.dmgEntries.filter(e => e.el.isConnected);
    // 合并短时间内的连续伤害数字
    if (!Number.isNaN(num) && cls !== 'heal' && cls !== 'info') {
      for (let i = this.dmgEntries.length - 1; i >= 0; i--) {
        const e = this.dmgEntries[i];
        if (e.kind !== cls || now - e.t > 420 || Math.hypot(px - e.x, py - e.y) > 150) continue;
        e.val += num;
        e.x = px; e.y = py; e.t = now;
        e.el.textContent = String(e.val);
        e.el.style.left = `${px}px`;
        e.el.style.top = `${py}px`;
        e.el.style.setProperty('--dx', `${dirX.toFixed(1)}px`);
        e.el.style.setProperty('--dy', `${dirY.toFixed(1)}px`);
        e.el.style.fontSize = '';
        e.el.classList.remove('go');
        void e.el.offsetWidth;
        e.el.classList.add('go');
        window.clearTimeout(e.timer);
        e.timer = window.setTimeout(() => this.removeDmg(e), dmgTtl(cls || 'normal'));
        return;
      }
    }
    if (this.dmgEntries.length >= 30) return;
    const el = document.createElement('div');
    el.className = `dmg-num ${cls} go`;
    el.textContent = text;
    const jx = kind === 'dot' ? (Math.random() - 0.5) * 30 : (Math.random() - 0.5) * 12;
    el.style.left = `${px + jx}px`;
    el.style.top = `${py}px`;
    el.style.setProperty('--dx', `${dirX.toFixed(1)}px`);
    el.style.setProperty('--dy', `${dirY.toFixed(1)}px`);
    layer.appendChild(el);
    const entry: DmgEntry = { el, x: px, y: py, t: now, val: Number.isNaN(num) ? 0 : num, kind: cls, timer: 0 };
    entry.timer = window.setTimeout(() => this.removeDmg(entry), dmgTtl(cls || 'normal'));
    this.dmgEntries.push(entry);
  }

  private removeDmg(e: DmgEntry): void {
    window.clearTimeout(e.timer);
    e.el.remove();
    this.dmgEntries = this.dmgEntries.filter(x => x !== e);
  }

  /** 屏幕边缘受击弧：angle 为屏幕中心指向攻击者的弧度 */
  hitDir(angle: number, blocked: boolean, heavy: boolean): void {
    const layer = this.hitLayer;
    if (layer.childElementCount > 7 && layer.firstElementChild) layer.firstElementChild.remove();
    const vw = window.innerWidth, vh = window.innerHeight;
    const rx = Math.max(80, vw / 2 - 165), ry = Math.max(70, vh / 2 - 130);
    const el = document.createElement('div');
    el.className = `hit-dir${blocked ? ' blocked' : ''}${heavy ? ' heavy' : ''}`;
    el.style.left = `${(vw / 2 + Math.cos(angle) * rx).toFixed(1)}px`;
    el.style.top = `${(vh / 2 + Math.sin(angle) * ry).toFixed(1)}px`;
    el.style.transform = `rotate(${angle.toFixed(4)}rad)`;
    layer.appendChild(el);
    window.setTimeout(() => el.remove(), 720);
  }

  setVignetteLow(on: boolean): void {
    toggleCls(this.vignetteEl, 'on', on);
  }

  /** 底部提示条（自动 1.5s 隐藏） */
  setHint(text: string | null, kind: HintKind = 'info'): void {
    if (!text) {
      toggleCls(this.hintEl, 'hidden', true);
      return;
    }
    setText(this.hintTextEl, text);
    for (const k of ['cooldown', 'resource', 'guard', 'info'] as const) {
      toggleCls(this.hintEl, k, k === kind);
    }
    toggleCls(this.hintEl, 'hidden', false);
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => toggleCls(this.hintEl, 'hidden', true), 1500);
  }

  /** 开场地图名短标签：显示数秒后淡出，固定占位不参与布局跳动 */
  setMapName(name: string, en?: string): void {
    const el = this.mapEl;
    el.textContent = '';
    window.clearTimeout(this.mapTimer);
    if (!name) {
      toggleCls(el, 'show', false);
      return;
    }
    let cn = name;
    let enText = en ?? '';
    if (!enText && name.includes(' · ')) {
      const i = name.indexOf(' · ');
      cn = name.slice(0, i);
      enText = name.slice(i + 3);
    }
    const cnEl = document.createElement('span');
    cnEl.className = 'map-cn';
    cnEl.textContent = cn;
    el.appendChild(cnEl);
    if (enText) {
      const sep = document.createElement('span');
      sep.className = 'map-sep';
      sep.textContent = '·';
      el.appendChild(sep);
      const enEl = document.createElement('span');
      enEl.className = 'map-en';
      enEl.textContent = enText;
      el.appendChild(enEl);
    }
    el.title = enText ? `${cn} · ${enText}` : cn;
    toggleCls(el, 'show', true);
    this.mapTimer = window.setTimeout(() => toggleCls(el, 'show', false), 4200);
  }
}
