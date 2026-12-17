/**
 * SkillSlot：技能栏单个槽位的 DOM 缓存包装（图标 / 键帽 / 冷却遮罩 / 状态类 / 技能名）。
 * 所有写入都先比较再落地，逐帧 updateHud 不会造成无谓的 DOM 写入。
 * 技能名默认只在训练模式（或 body.hud-show-names / hover）下由 CSS 显示，不常驻占位。
 */
import { setStyle, setText, toggleCls } from '../core/dom';

export class SkillSlot {
  readonly el: HTMLElement;
  private readonly iconEl: HTMLElement;
  private readonly keyEl: HTMLElement;
  private readonly cdEl: HTMLElement;
  private readonly cdTEl: HTMLElement;
  private readonly chargeEl: HTMLElement | null;
  private readonly nameEl: HTMLElement;
  private lastIcon = '';
  private lastKey = '';
  private lastCdLabel = '';
  private lastCharge = -1;
  private lastName = '';
  private readyTimer: number | null = null;

  constructor(el: HTMLElement) {
    this.el = el;
    this.iconEl = el.querySelector<HTMLElement>('.sk-icon') ?? el;
    this.keyEl = el.querySelector<HTMLElement>('.sk-key') ?? el;
    this.cdEl = el.querySelector<HTMLElement>('.sk-cd') ?? el;
    this.cdTEl = el.querySelector<HTMLElement>('.sk-cd-t') ?? el;
    this.chargeEl = el.querySelector<HTMLElement>('.sk-charge');
    let nameEl = el.querySelector<HTMLElement>('.sk-name');
    if (!nameEl) {
      nameEl = document.createElement('span');
      nameEl.className = 'sk-name';
      nameEl.setAttribute('aria-hidden', 'true');
      el.appendChild(nameEl);
    }
    this.nameEl = nameEl;
  }

  /** 技能名（hover / 训练模式显示；由 SkillDeck 按机甲与槽位写入） */
  setName(name: string): void {
    if (this.lastName === name) return;
    this.lastName = name;
    setText(this.nameEl, name);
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

  /** pct: 冷却比例 0..100（scaleY 走合成层，不触发布局/重绘）；label: 居中冷却文字（空串隐藏） */
  setCooldown(pct: number, label: string): void {
    const v = Math.max(0, Math.min(100, pct));
    setStyle(this.cdEl, 'transform', `scaleY(${(v / 100).toFixed(3)})`);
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
    setStyle(this.chargeEl, 'transform', `scaleY(${(v / 100).toFixed(3)})`);
  }

  flag(cls: string, on: boolean): void {
    toggleCls(this.el, cls, on);
  }

  /** Trigger a brief glow-pop animation when a skill comes off cooldown or finishes charging. */
  pulseReady(): void {
    this.el.classList.remove('just-ready');
    if (this.readyTimer !== null) {
      window.clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
    void this.el.offsetWidth;
    this.el.classList.add('just-ready');
    this.readyTimer = window.setTimeout(() => {
      this.el.classList.remove('just-ready');
      this.readyTimer = null;
    }, 420);
  }
}
