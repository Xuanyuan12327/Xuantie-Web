/**
 * GamepadNav：Steam Deck / 全手柄 UI 空间焦点导航器（M4-03）。
 * - 仅在菜单、选卡、路线图、军械库、设置弹窗打开或非实战画面时接管方向键 / 左摇杆 / A / B / LB / RB / View；
 * - D-Pad / 左摇杆按几何中心半平面评分移动 `.sa-gp-focus` 金色焦点框，完全脱离鼠标通关；
 * - A/B 触发确认/返回后自动设置 160ms 战斗动作防抖窗口，防止进入战斗第一帧误触跳跃或冲刺。
 */
import type { GamepadLike } from '../../input/GamepadAdapter';

export type NavDirection = 'up' | 'down' | 'left' | 'right';

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface RectCandidate<T = unknown> {
  item: T;
  rect: RectLike;
}

export interface GamepadNavContext {
  /** True whenever an overlay, modal, or menu screen owns input instead of real-time combat. */
  uiActive: boolean;
  onBack: () => void;
  onToggleBuildInspect?: () => void;
  doc?: Document;
}

export function pickSpatialCandidate<T>(
  cur: RectLike,
  candidates: readonly RectCandidate<T>[],
  dir: NavDirection,
): RectCandidate<T> | null {
  const cx = cur.left + cur.width * 0.5;
  const cy = cur.top + cur.height * 0.5;
  let best: RectCandidate<T> | null = null;
  let bestScore = Infinity;

  for (const cand of candidates) {
    const r = cand.rect;
    if (r.width <= 0 && r.height <= 0) continue;
    const tx = r.left + r.width * 0.5;
    const ty = r.top + r.height * 0.5;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let perp = 0;
    if (dir === 'up') {
      if (dy >= -2) continue;
      primary = -dy;
      perp = Math.abs(dx);
    } else if (dir === 'down') {
      if (dy <= 2) continue;
      primary = dy;
      perp = Math.abs(dx);
    } else if (dir === 'left') {
      if (dx >= -2) continue;
      primary = -dx;
      perp = Math.abs(dy);
    } else {
      if (dx <= 2) continue;
      primary = dx;
      perp = Math.abs(dy);
    }

    const score = primary + perp * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

function btnPressed(pad: GamepadLike, idx: number): boolean {
  const b = pad.buttons[idx];
  return Boolean(b && (b.pressed || (b.value ?? 0) > 0.45));
}

function isVisibleControl(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  if (el.closest('.hidden')) return false;
  const st = el.ownerDocument.defaultView?.getComputedStyle?.(el);
  if (st && (st.display === 'none' || st.visibility === 'hidden')) return false;
  if (typeof el.getBoundingClientRect === 'function') {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  return true;
}

export function findNavContainer(doc: Document): ParentNode | null {
  const modals = Array.from(doc.querySelectorAll<HTMLElement>('.modal:not(.hidden)'));
  if (modals.length > 0) return modals[modals.length - 1];
  const uiRoot = doc.getElementById('ui-root');
  if (uiRoot) {
    const screens = Array.from(uiRoot.querySelectorAll<HTMLElement>('[data-screen-id]')).filter(
      (s) => s.dataset.screenId !== 'boss-hud' && s.dataset.screenId !== 'title-bar',
    );
    if (screens.length > 0) return screens[screens.length - 1];
  }
  const activeScreen = doc.querySelector<HTMLElement>('.screen.active');
  return activeScreen ?? uiRoot ?? doc.body;
}

export class GamepadNav {
  private prevBtns: boolean[] = [];
  private focusedEl: HTMLElement | null = null;
  private heldDir: NavDirection | null = null;
  private nextRepeatMs = 0;
  combatActionSuppressUntilMs = 0;

  shouldSuppressCombatAction(nowMs: number): boolean {
    return nowMs < this.combatActionSuppressUntilMs;
  }

  clearFocus(doc: Document = typeof document !== 'undefined' ? document : (null as unknown as Document)): void {
    if (this.focusedEl) {
      this.focusedEl.classList?.remove('sa-gp-focus');
      this.focusedEl = null;
    }
    if (doc) {
      for (const el of Array.from(doc.querySelectorAll('.sa-gp-focus'))) {
        el.classList.remove('sa-gp-focus');
      }
    }
  }

  private setFocus(el: HTMLElement | null): void {
    if (this.focusedEl && this.focusedEl !== el) {
      this.focusedEl.classList?.remove('sa-gp-focus');
    }
    this.focusedEl = el;
    if (el) {
      el.classList?.add('sa-gp-focus');
      el.focus?.({ preventScroll: false });
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  private listControls(doc: Document): HTMLElement[] {
    const root = findNavContainer(doc);
    if (!root) return [];
    const items = Array.from(
      root.querySelectorAll<HTMLElement>('button:not(:disabled), [role="tab"], input:not(:disabled), select:not(:disabled)'),
    ).filter(isVisibleControl);
    // The hangar is one spatial menu even though the campaign buttons are mounted separately.
    if (items.length > 0 && root !== doc.getElementById('screen-title')) return items;
    const tb = doc.querySelector<HTMLElement>('[data-screen-id="title-bar"]');
    if (tb && isVisibleControl(tb)) {
      return [...Array.from(tb.querySelectorAll<HTMLElement>('button:not(:disabled)')).filter(isVisibleControl), ...items];
    }
    return items;
  }

  private moveFocus(doc: Document, dir: NavDirection): void {
    const controls = this.listControls(doc);
    if (controls.length === 0) {
      this.setFocus(null);
      return;
    }
    if (!this.focusedEl || !controls.includes(this.focusedEl)) {
      this.setFocus(controls[0]);
      return;
    }
    const curIdx = controls.indexOf(this.focusedEl);
    if (typeof this.focusedEl.getBoundingClientRect === 'function') {
      const curRect = this.focusedEl.getBoundingClientRect();
      const candidates = controls
        .filter((el) => el !== this.focusedEl && typeof el.getBoundingClientRect === 'function')
        .map((el) => ({ item: el, rect: el.getBoundingClientRect() }));
      const picked = pickSpatialCandidate(curRect, candidates, dir);
      if (picked) {
        this.setFocus(picked.item);
        return;
      }
    }
    const step = dir === 'down' || dir === 'right' ? 1 : -1;
    this.setFocus(controls[(curIdx + step + controls.length) % controls.length]);
  }

  private cycleTab(doc: Document, delta: 1 | -1): void {
    const root = findNavContainer(doc);
    if (!root) return;
    const tabs = Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]')).filter(isVisibleControl);
    if (tabs.length < 2) return;
    const cur = tabs.findIndex((t) => t.classList.contains('active') || t.getAttribute('aria-selected') === 'true');
    const next = tabs[((cur >= 0 ? cur : 0) + delta + tabs.length) % tabs.length];
    next.click();
    this.setFocus(next);
  }

  poll(pad: GamepadLike | null | undefined, nowMs: number, ctx: GamepadNavContext): boolean {
    const doc = ctx.doc ?? (typeof document !== 'undefined' ? document : undefined);
    if (!pad || pad.connected === false || !ctx.uiActive || !doc) {
      this.prevBtns = pad ? pad.buttons.map((_, i) => btnPressed(pad, i)) : [];
      this.heldDir = null;
      if (!ctx.uiActive && doc) this.clearFocus(doc);
      return false;
    }

    const just = (idx: number): boolean => btnPressed(pad, idx) && !(this.prevBtns[idx] ?? false);

    // Directional input (D-Pad 12..15 + Left stick axes 0/1)
    let dir: NavDirection | null = null;
    if (btnPressed(pad, 12) || (pad.axes[1] ?? 0) < -0.55) dir = 'up';
    else if (btnPressed(pad, 13) || (pad.axes[1] ?? 0) > 0.55) dir = 'down';
    else if (btnPressed(pad, 14) || (pad.axes[0] ?? 0) < -0.55) dir = 'left';
    else if (btnPressed(pad, 15) || (pad.axes[0] ?? 0) > 0.55) dir = 'right';

    if (dir) {
      if (dir !== this.heldDir) {
        this.heldDir = dir;
        this.nextRepeatMs = nowMs + 320;
        this.moveFocus(doc, dir);
      } else if (nowMs >= this.nextRepeatMs) {
        this.nextRepeatMs = nowMs + 140;
        this.moveFocus(doc, dir);
      }
    } else {
      this.heldDir = null;
    }

    if (just(0)) {
      const controls = this.listControls(doc);
      const target = this.focusedEl && controls.includes(this.focusedEl) ? this.focusedEl : controls[0] ?? null;
      if (target) {
        this.setFocus(target);
        target.click();
        this.combatActionSuppressUntilMs = nowMs + 160;
      }
    } else if (just(1)) {
      ctx.onBack();
      this.combatActionSuppressUntilMs = nowMs + 160;
    } else if (just(4)) {
      this.cycleTab(doc, -1);
    } else if (just(5)) {
      this.cycleTab(doc, 1);
    } else if (just(8)) {
      ctx.onToggleBuildInspect?.();
    }

    this.prevBtns = pad.buttons.map((_, i) => btnPressed(pad, i));
    return true;
  }
}
