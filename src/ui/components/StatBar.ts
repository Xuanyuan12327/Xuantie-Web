/**
 * StatBar / 评级点：选机检视面板与数据面板共用的只读数值可视化（返回 HTML 字符串）。
 */
import { clamp, esc } from '../core/dom';

/** 五级评级点：n 个点亮 */
export function pips(n: number, max = 5): string {
  let s = '';
  for (let i = 0; i < max; i++) s += `<i class="${i < n ? 'on' : ''}"></i>`;
  return `<span class="pips">${s}</span>`;
}

/** 0..1 比例条 */
export function statBar(ratio: number, label?: string): string {
  const p = clamp(ratio, 0, 1) * 100;
  const aria = label ? ` role="img" aria-label="${esc(label)} ${Math.round(p)}%"` : '';
  return `<div class="stat-bar"${aria}><i style="width:${p.toFixed(0)}%"></i></div>`;
}

/** 检视面板里的一行：标签 + 比例条 + 数值 */
export function statRow(label: string, ratio: number, value: string): string {
  return `<div class="md-stat"><span class="md-stat-k">${esc(label)}</span>${statBar(ratio, label)}<span class="md-stat-v">${esc(value)}</span></div>`;
}
