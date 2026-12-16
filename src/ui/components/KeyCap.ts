/**
 * KeyCap：键帽渲染与键位联动水合（操作说明 / 面板提示中的 data-keyact）。
 */
import { $$, esc } from '../core/dom';
import { KEY_ACTION_ORDER, keyLabel, type KeyAction, type KeyMap } from '../../input';

export function keycap(text: string, cls = ''): string {
  return `<kbd class="keycap${cls ? ' ' + cls : ''}">${esc(text)}</kbd>`;
}

export function keycapFor(code: string): string {
  return keycap(keyLabel(code));
}

/** 依据当前键位刷新 root 下所有 `[data-keyact]` 键帽 */
export function hydrateKeyHints(root: ParentNode, keymap: KeyMap): void {
  for (const el of $$<HTMLElement>('[data-keyact]', root)) {
    const act = el.dataset.keyact;
    if (!act || !(KEY_ACTION_ORDER as string[]).includes(act)) continue;
    const label = keyLabel(keymap[act as KeyAction]);
    if (el.textContent !== label) el.textContent = label;
  }
}
