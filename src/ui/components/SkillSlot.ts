/**
 * SkillSlot：技能栏单个槽位的 DOM 缓存包装（图标 / 键帽 / 冷却遮罩 / 状态类）。
 * 所有写入都先比较再落地，逐帧 updateHud 不会造成无谓的 DOM 写入。
 */
import { setStyle, setText, toggleCls } from '../core/dom';

export class SkillSlot {
  readonly el: HTMLElement;
  private readonly iconEl: HTMLElement;
  private readonly keyEl: HTMLElement;
  private readonly cdEl: HTMLElement;
  private readonly cdTEl: HTMLElement;
  private readonly chargeEl: HTMLElement | null;
  private lastIcon = '';
  private lastKey = '';
  private lastCdLabel = '';
  private lastCharge = -1;

  constructor(el: HTMLElement) {
    this.el = el;
    this.iconEl = el.querySelector<HTMLElement>('.sk-icon') ?? el;
    this.keyEl = el.querySelector<HTMLElement>('.sk-key') ?? el;
    this.cdEl = el.querySelector<HTMLElement>('.sk-cd') ?? el;
    this.cdTEl = el.querySelector<HTMLElement>('.sk-cd-t') ?? el;
    this.chargeEl = el.querySelector<HTMLElement>('.sk-charge');
  }

  setIcon(html: string): void {
    if (this.lastIcon === html) return;
    this.lastIcon = html;
    this.iconEl.innerHTML = html;
  }

  setKey(label: string): void {
    if (this.lastKey === label) return;
    this.lastKey = label;
    setText(this.keyEl, label);
  }

  /** pct: 遮罩高度 0..100；label: 居中冷却文字（空串隐藏） */
  setCooldown(pct: number, label: string): void {
    setStyle(this.cdEl, 'height', `${pct.toFixed(1)}%`);
    if (this.lastCdLabel !== label) {
      this.lastCdLabel = label;
      setText(this.cdTEl, label);
    }
  }

  setCharge(pct: number): void {
    if (!this.chargeEl) return;
    const v = Math.max(0, Math.min(100, pct));
    if (Math.abs(v - this.lastCharge) < 0.05) return;
    this.lastCharge = v;
    setStyle(this.chargeEl, 'height', `${v.toFixed(1)}%`);
  }

  flag(cls: string, on: boolean): void {
    toggleCls(this.el, cls, on);
  }
}
