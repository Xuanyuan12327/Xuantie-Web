/**
 * BossTelegraph：三通道无障碍读招规范（S14）。
 *  - parryable: 白金光效 + 四角星芒图形 + 脆响提示音
 *  - unblockable: 警示红 + 三角危字/锯齿环 + 低沉危音
 *  - zone: 紫黄高对比地面投影区
 * 内置 4 套色弱高对比色板预设（standard / deuteranopia / protanopia / tritanopia）。
 */
import type { BossMoveKind } from './BossDefs';

export type ColorblindPreset = 'standard' | 'deuteranopia' | 'protanopia' | 'tritanopia';

export type TelegraphShape = 'four_star' | 'danger_triangle' | 'zone_ring';

export interface TelegraphStyle {
  kind: BossMoveKind;
  colorHex: number;
  cssColor: string;
  shape: TelegraphShape;
  glyph: string;
  audioCue: 'parryCue' | 'hazardCue' | 'cast';
}

const PRESET_COLORS: Record<ColorblindPreset, Record<BossMoveKind, { hex: number; css: string }>> = {
  standard: {
    parryable: { hex: 0xf4f8ff, css: '#f4f8ff' },
    unblockable: { hex: 0xff3b4e, css: '#ff3b4e' },
    zone: { hex: 0xd9a83e, css: '#d9a83e' },
  },
  deuteranopia: {
    parryable: { hex: 0xffffff, css: '#ffffff' },
    unblockable: { hex: 0xff7b00, css: '#ff7b00' },
    zone: { hex: 0x62b6ff, css: '#62b6ff' },
  },
  protanopia: {
    parryable: { hex: 0xeaf6ff, css: '#eaf6ff' },
    unblockable: { hex: 0xffb000, css: '#ffb000' },
    zone: { hex: 0x785ef0, css: '#785ef0' },
  },
  tritanopia: {
    parryable: { hex: 0xffffff, css: '#ffffff' },
    unblockable: { hex: 0xff2a6d, css: '#ff2a6d' },
    zone: { hex: 0x05d9e8, css: '#05d9e8' },
  },
};

export function resolveTelegraphStyle(kind: BossMoveKind, preset: ColorblindPreset = 'standard'): TelegraphStyle {
  const pal = PRESET_COLORS[preset] ?? PRESET_COLORS.standard;
  const col = pal[kind];
  if (kind === 'parryable') {
    return { kind, colorHex: col.hex, cssColor: col.css, shape: 'four_star', glyph: '✦', audioCue: 'parryCue' };
  }
  if (kind === 'unblockable') {
    return { kind, colorHex: col.hex, cssColor: col.css, shape: 'danger_triangle', glyph: '危', audioCue: 'hazardCue' };
  }
  return { kind, colorHex: col.hex, cssColor: col.css, shape: 'zone_ring', glyph: '◎', audioCue: 'cast' };
}
