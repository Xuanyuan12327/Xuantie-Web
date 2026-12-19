/**
 * TitleRosterController — 首页机甲紧凑切换器与机甲信息面板。
 *
 *  - 按 TITLE_MECHS 动态生成 #title-roster 内的 `.roster-item`（当前 7 台，data-mech 对应机甲 id）；
 *  - 维护首页预选机甲（默认 blade，index 0），切换时同步：
 *      左侧机甲信息面板（#title-mech 名称 / 英文名 / 定位 / 描述 / 序号与总数 + 语义色 CSS 变量）
 *      3D 舞台（TitleStageDirector.setRosterSelection：展示机甲、轮廓光、氛围粒子、地面能量色）；
 *  - 预选结果通过 `selectedId` 暴露给 main.ts 的 `startSelect()` 作为默认出战机甲；
 *  - prefers-reduced-motion 下跳过文字切换动效（仅做淡入/明暗变化由 CSS 全局降级处理）。
 * 注意：动态按钮使用 `data-mech` 而非 `data-action`，避免与 UI 门面静态绑定的 `[data-action]` 冲突。
 */
import { MECH_ORDER, type MechId } from '../../config';
import { onLocaleChange, t } from '../../i18n';
import { publicUrl } from '../../assetUrl';
import { locMech } from '../../i18n/contentLocales';
import { TITLE_MECHS, titleMechAt } from './titleContent';

export interface TitleRosterStage {
  setRosterSelection(index: number): void;
}

export type RosterSelectSource = 'click' | 'keyboard' | 'init';

export interface TitleRosterOptions {
  stage: TitleRosterStage;
  /** 切换机甲后的回调（音效等） */
  onSelect?: (index: number, id: MechId, source: RosterSelectSource) => void;
}

function hexToRgba(hex: number, alpha: number): string {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export class TitleRosterController {
  private index = 0;
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly rosterEl: HTMLElement | null;
  private readonly mechEl: HTMLElement | null;
  private readonly stage: TitleRosterStage;
  private readonly onSelect: TitleRosterOptions['onSelect'];
  private readonly reducedMq: MediaQueryList | null;
  private swapTimer: number | null = null;
  private readonly screen = typeof document === 'undefined' ? null : document.getElementById('screen-title');
  private readonly inspectBtn = this.screen?.querySelector<HTMLButtonElement>('#title-inspect');
  private art = this.screen?.querySelector<HTMLImageElement>('#title-art');
  private artRequest = 0;
  private _inspecting = false;

  get inspecting(): boolean { return this._inspecting; }

  setInspect(on: boolean): void {
    this._inspecting = on;
    this.screen?.classList.toggle('is-inspecting', on);
    this.inspectBtn?.setAttribute('aria-pressed', String(on));
    const label = this.inspectBtn?.querySelector('[data-i18n]');
    if (label) label.textContent = t(on ? 'title.art' : 'title.inspect');
  }

  /** Swap only after decoding. Late network completions must never replace a newer choice. */
  private async showArt(id: MechId): Promise<void> {
    if (!this.art) return;
    const request = ++this.artRequest;
    const next = new Image();
    next.decoding = 'async';
    next.draggable = false;
    next.alt = '';
    next.className = 'hangar-art';
    next.src = publicUrl(`/art/keyart/mech_hangar_${id}.webp`);
    if (next.src === this.art.src && this.art.naturalWidth) return;
    try {
      await next.decode();
    } catch {
      if (request === this.artRequest) this.setInspect(true);
      return;
    }
    if (request !== this.artRequest) return;
    const previous = this.art;
    previous.removeAttribute('id');
    next.id = 'title-art';
    previous.after(next);
    this.art = next;
    requestAnimationFrame(() => {
      next.classList.add('is-current');
      window.setTimeout(() => previous.remove(), this.reducedMq?.matches ? 0 : 440);
    });
  }

  constructor(opts: TitleRosterOptions) {
    this.stage = opts.stage;
    this.onSelect = opts.onSelect;
    const hasDom = typeof document !== 'undefined';
    this.rosterEl = hasDom ? document.getElementById('title-roster') : null;
    this.mechEl = hasDom ? document.getElementById('title-mech') : null;
    this.reducedMq = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    this.buildRoster();
    this.inspectBtn?.addEventListener('click', () => this.setInspect(!this.inspecting));
    const embers = this.screen?.querySelector('#title-embers');
    if (embers && !this.reducedMq?.matches) {
      // Stagger motion on the compositor, no per-frame JavaScript for the menu.
      for (let i = 0; i < 26; i++) {
        const spark = document.createElement('i');
        spark.style.cssText = `left:${(i * 37) % 101}%;bottom:${i * 29 % 48}%;animation-delay:-${i * 1.23}s;animation-duration:${4 + i % 6}s`;
        embers.append(spark);
      }
    }
    if (this.art) {
      this.art.addEventListener('error', () => this.setInspect(true), { once: true });
      if (this.art.complete && !this.art.naturalWidth) this.setInspect(true);
    }
    this.apply(false);
    onLocaleChange(() => {
      this.refreshLabels();
      this.setInspect(this.inspecting);
      this.apply(false);
    });
  }

  /** 当前预选机甲下标（默认 0 = blade） */
  get selectedIndex(): number {
    return this.index;
  }

  /** 当前预选机甲 id（供 startSelect 作为默认出战机体） */
  get selectedId(): MechId {
    return MECH_ORDER[this.index] ?? 'blade';
  }

  /** 切换预选机甲：更新面板 + 3D 舞台 + 广播回调 */
  select(index: number, opts?: { silent?: boolean; source?: RosterSelectSource }): void {
    const n = TITLE_MECHS.length;
    if (!n) return;
    const next = ((index % n) + n) % n;
    if (next === this.index) return;
    this.index = next;
    const source = opts?.source ?? 'click';
    this.apply(true);
    void this.showArt(this.selectedId);
    this.stage.setRosterSelection(this.index);
    if (!opts?.silent) this.onSelect?.(this.index, this.selectedId, source);
  }

  /** 回到首页时重新同步（不触发切换动效与 onSelect） */
  refresh(): void {
    this.apply(false);
    this.stage.setRosterSelection(this.index);
  }

  private buildRoster(): void {
    if (!this.rosterEl) return;
    this.rosterEl.textContent = '';
    for (const m of TITLE_MECHS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'roster-item';
      btn.dataset.mech = m.id;
      const lm = locMech(m.id, m);
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', `${lm.name} ${m.en}，${lm.role}`);
      btn.style.setProperty('--mc', m.color);
      btn.style.setProperty('--mc-2', m.accent);
      btn.style.setProperty('--mc-soft', hexToRgba(m.colorHex, 0.16));
      btn.style.setProperty('--mc-glow', hexToRgba(m.accentHex, 0.5));

      const swatch = document.createElement('img');
      swatch.alt = '';
      swatch.draggable = false;
      swatch.src = publicUrl(`/art/ui/mechs/ui_helm_${m.id}.webp`);
      btn.title = lm.name;

      btn.append(swatch);
      btn.addEventListener('click', () => this.select(m.index, { source: 'click' }));
      btn.addEventListener('keydown', (ev) => this.onKey(ev, m.index));
      this.rosterEl.append(btn);
      this.buttons.push(btn);
    }
  }

  private onKey(ev: KeyboardEvent, i: number): void {
    const n = this.buttons.length;
    if (n < 2) return;
    let target = -1;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') target = (i + 1) % n;
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') target = (i - 1 + n) % n;
    else if (ev.key === 'Home') target = 0;
    else if (ev.key === 'End') target = n - 1;
    if (target < 0) return;
    ev.preventDefault();
    this.buttons[target]?.focus();
    this.select(target, { source: 'keyboard' });
  }

  private refreshLabels(): void {
    for (let i = 0; i < this.buttons.length; i++) {
      const m = TITLE_MECHS[i];
      const b = this.buttons[i];
      if (!m || !b) continue;
      const lm = locMech(m.id, m);
      b.setAttribute('aria-label', `${lm.name} ${m.en} · ${lm.role}`);
      b.title = lm.name;
    }
  }

  private apply(animate: boolean): void {
    const m = titleMechAt(this.index);
    const lm = locMech(m.id, m);
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i];
      const on = i === this.index;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const el = this.mechEl;
    if (!el) return;
    el.dataset.mech = m.id;
    el.style.setProperty('--mc', m.color);
    el.style.setProperty('--mc-2', m.accent);
    el.style.setProperty('--mc-soft', hexToRgba(m.colorHex, 0.14));
    el.style.setProperty('--mc-glow', hexToRgba(m.accentHex, 0.42));
    this.setText('title-mech-role', lm.role);
    this.setText('title-mech-idx', pad2(m.index + 1));
    this.setText('title-mech-total', pad2(TITLE_MECHS.length));
    this.setText('title-mech-name', lm.name);
    this.setText('title-mech-en', m.en);
    el.setAttribute('title', lm.desc);
    const reduced = !!this.reducedMq?.matches;
    if (animate && !reduced) {
      el.classList.remove('is-swap');
      void el.offsetWidth; // 重启文字切换动效
      el.classList.add('is-swap');
      if (this.swapTimer != null) window.clearTimeout(this.swapTimer);
      this.swapTimer = window.setTimeout(() => {
        el.classList.remove('is-swap');
        this.swapTimer = null;
      }, 420);
    }
  }

  private setText(id: string, text: string): void {
    const node = document.getElementById(id);
    if (node && node.textContent !== text) node.textContent = text;
  }
}
