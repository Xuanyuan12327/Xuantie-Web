/**
 * TrainingHud：训练调试层（高度 / 推进 / 空冲次数）。
 * 仅在 body.training-mode 下写入 DOM；普通对局完全静默，避免常驻高度数字干扰。
 */
import { $, clamp, setText } from '../core/dom';
import type { HudData } from '../../ui';

export class TrainingHud {
  private readonly altEl: HTMLElement;
  private readonly propEl: HTMLElement;
  private readonly adnEl: HTMLElement;

  constructor() {
    this.altEl = $('p1-alt');
    this.propEl = $('p1-prop-v');
    this.adnEl = $('p1-adn');
  }

  update(h: HudData): void {
    if (!document.body.classList.contains('training-mode')) return;
    setText(this.altEl, `${Math.max(0, h.p1Alt).toFixed(1)}m`);
    const propPct = clamp(h.p1Prop / Math.max(1, h.p1MaxProp), 0, 1) * 100;
    setText(this.propEl, `${Math.round(propPct)}%`);
    const max = Math.max(0, Math.floor(h.p1AirDashMax));
    const remain = Math.max(0, max - clamp(Math.floor(h.p1AirDash), 0, max));
    setText(this.adnEl, `${remain} / ${max}`);
  }
}
