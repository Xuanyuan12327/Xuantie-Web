/**
 * Tooltip：纯 CSS data-tip 提示属性生成器（配合 components.css 中 [data-tip] 规则）。
 */
import { esc } from '../core/dom';

export function tipAttr(text: string): string {
  return ` data-tip="${esc(text)}"`;
}

export function attachTip(el: HTMLElement, text: string): void {
  el.dataset.tip = text;
}
