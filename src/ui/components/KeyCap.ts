/**
 * KeyCap：键帽渲染与键位联动水合（支持键鼠 / Xbox / PlayStation 图标自动切换）。
 */
import { $$, esc } from '../core/dom';
import { KEY_ACTION_ORDER, keyLabel, type InputDeviceMode, type KeyAction, type KeyMap } from '../../input';

const XBOX_GLYPHS: Record<KeyAction, string> = {
  jump: 'A',
  dash: 'B',
  fastFall: 'L3/↓',
  skillQ: 'LB',
  skillE: 'RB',
  skillR: 'Y',
  interact: 'X',
  overdrive: 'View',
  lock: 'R3',
};

const PS_GLYPHS: Record<KeyAction, string> = {
  jump: '✕',
  dash: '◯',
  fastFall: 'L3/↓',
  skillQ: 'L1',
  skillE: 'R1',
  skillR: '△',
  interact: '□',
  overdrive: 'Touch',
  lock: 'R3',
};

const DECK_GLYPHS: Record<KeyAction, string> = {
  jump: 'A',
  dash: 'B',
  fastFall: 'L3/↓',
  skillQ: 'L1',
  skillE: 'R1',
  skillR: 'Y',
  interact: 'X',
  overdrive: 'View',
  lock: 'R3',
};

export function glyphForAction(act: KeyAction, keymap: KeyMap, device: InputDeviceMode = 'kbm'): string {
  if (device === 'deck') return DECK_GLYPHS[act];
  if (device === 'xbox') return XBOX_GLYPHS[act];
  if (device === 'ps') return PS_GLYPHS[act];
  return keyLabel(keymap[act]);
}

export function keycap(text: string, cls = ''): string {
  return `<kbd class="keycap${cls ? ' ' + cls : ''}">${esc(text)}</kbd>`;
}

export function keycapFor(code: string): string {
  return keycap(keyLabel(code));
}

/** 依据当前键位与设备类型刷新 root 下所有 `[data-keyact]` 键帽 */
export function hydrateKeyHints(root: ParentNode, keymap: KeyMap, device: InputDeviceMode = 'kbm'): void {
  for (const el of $$<HTMLElement>('[data-keyact]', root)) {
    const act = el.dataset.keyact;
    if (!act || !(KEY_ACTION_ORDER as string[]).includes(act)) continue;
    const label = glyphForAction(act as KeyAction, keymap, device);
    if (el.textContent !== label) el.textContent = label;
  }
}
