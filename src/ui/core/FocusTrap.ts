/**
 * FocusTrap：为任意 `.modal` / 引导 / 信号轮盘等弹层提供统一的焦点圈定与焦点归还。
 * 由主循环每帧调用 sync()（弹层显隐通过 class 切换，无需各处手动登记）。
 */

const DIALOG_SELECTOR = '.modal:not(.hidden), #title-onboard:not(.hidden), #signal-wheel:not(.hidden)';
const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export class FocusTrap {
  private active: HTMLElement | null = null;
  private lastFocus: HTMLElement | null = null;
  private installed = false;

  install(): void {
    if (this.installed || typeof document === 'undefined') return;
    this.installed = true;
    document.addEventListener('keydown', this.onKeyDown, true);
  }

  /** Current trapped dialog element (for tests / debugging). */
  get current(): HTMLElement | null {
    return this.active;
  }

  private isVisible(el: HTMLElement): boolean {
    if (el.classList.contains('hidden')) return false;
    if (el.getClientRects().length === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  focusables(root: HTMLElement): HTMLElement[] {
    const list = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    return list.filter((el) => this.isVisible(el) && !el.hasAttribute('inert'));
  }

  /** Detect the topmost visible dialog, focus into it, and restore focus when it closes. */
  sync(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    let top: HTMLElement | null = null;
    for (const d of Array.from(document.querySelectorAll<HTMLElement>(DIALOG_SELECTOR))) {
      if (this.isVisible(d)) top = d;
    }
    if (top === this.active) return top;
    const prev = this.active;
    if (!prev) {
      const ae = document.activeElement;
      this.lastFocus = ae instanceof HTMLElement && ae !== document.body ? ae : null;
    }
    this.active = top;
    if (top) {
      if (!top.contains(document.activeElement)) {
        const first = this.focusables(top)[0];
        if (first) first.focus({ preventScroll: true });
        else {
          if (!top.hasAttribute('tabindex')) top.setAttribute('tabindex', '-1');
          top.focus({ preventScroll: true });
        }
      }
    } else {
      const lf = this.lastFocus;
      this.lastFocus = null;
      if (lf && lf.isConnected && this.isVisible(lf)) lf.focus({ preventScroll: true });
    }
    return top;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const active = this.active;
    if (!active || e.key !== 'Tab') return;
    const items = this.focusables(active);
    if (!items.length) {
      if (!active.hasAttribute('tabindex')) active.setAttribute('tabindex', '-1');
      active.focus({ preventScroll: true });
      e.preventDefault();
      return;
    }
    const idx = items.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement;
    if (e.shiftKey) next = idx <= 0 ? items[items.length - 1] : items[idx - 1];
    else next = idx < 0 || idx === items.length - 1 ? items[0] : items[idx + 1];
    e.preventDefault();
    next.focus({ preventScroll: true });
  };
}

export const focusTrap = new FocusTrap();
