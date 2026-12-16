/**
 * Tabs：页签组组件（事件委托 + .active 状态），用于设置弹窗等带头部的页签。
 */
export class Tabs<T extends string = string> {
  private _value: T;
  readonly root: HTMLElement;
  private readonly attr: string;
  private readonly onChange?: (v: T) => void;

  constructor(root: HTMLElement, attr: string, initial: T, onChange?: (v: T) => void) {
    this.root = root;
    this.attr = attr;
    this._value = initial;
    this.onChange = onChange;
    root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>(`[${attr}]`);
      if (!btn) return;
      const v = btn.getAttribute(attr);
      if (v) this.select(v as T, true);
    });
    this.setActive(initial);
  }

  get value(): T { return this._value; }

  select(v: T, fire = false): void {
    if (this._value === v) return;
    this._value = v;
    this.setActive(v);
    if (fire) this.onChange?.(v);
  }

  private setActive(v: T): void {
    for (const b of Array.from(this.root.querySelectorAll<HTMLElement>(`[${this.attr}]`))) {
      const on = b.getAttribute(this.attr) === v;
      if (b.classList.contains('active') !== on) b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }
}
