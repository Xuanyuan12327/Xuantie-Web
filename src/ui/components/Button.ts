/**
 * Button 组件辅助：统一绑定、加载态、禁用态与“二次确认”武装按钮。
 */
import { maybe } from '../core/dom';

export type BtnTarget = HTMLButtonElement | string;

export function resolveBtn(target: BtnTarget): HTMLButtonElement | null {
  return typeof target === 'string' ? maybe<HTMLButtonElement>(target) : target;
}

export function bindClick(target: BtnTarget, fn: (e: MouseEvent) => void): void {
  resolveBtn(target)?.addEventListener('click', fn);
}

/** 统一 loading 状态：禁用交互并显示旋转指示 */
export function setLoading(target: BtnTarget, on: boolean): void {
  const btn = resolveBtn(target);
  if (!btn) return;
  btn.classList.toggle('loading', on);
  btn.disabled = on;
  btn.setAttribute('aria-busy', on ? 'true' : 'false');
}

export function setDisabled(target: BtnTarget, on: boolean): void {
  const btn = resolveBtn(target);
  if (btn) btn.disabled = on;
}

/**
 * 二次确认：第一次点击把按钮文字改为 `label` 并进入 armed 状态，`ms` 毫秒内再次点击才执行 `fn`。
 * 用于清空历史、重置档案、删除回放等不可撤销操作。
 */
export function armConfirm(btn: HTMLButtonElement, label: string, fn: () => void, ms = 3200): void {
  if (btn.dataset.armed === '1') {
    btn.dataset.armed = '';
    window.clearTimeout(Number(btn.dataset.timer ?? '0'));
    btn.classList.remove('armed');
    btn.textContent = btn.dataset.orig ?? label;
    fn();
    return;
  }
  btn.dataset.orig = btn.textContent ?? '';
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  btn.textContent = label;
  const t = window.setTimeout(() => {
    btn.dataset.armed = '';
    btn.classList.remove('armed');
    btn.textContent = btn.dataset.orig ?? '';
  }, ms);
  btn.dataset.timer = String(t);
}
