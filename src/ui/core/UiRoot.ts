/**
 * UiRoot：应用外壳与静态图标 / 键帽水合。
 * 负责把 HTML 中 `data-ico="name"` 的占位节点替换为内联 SVG 图标，
 * 并把 `data-keyact="action"` 的键帽按当前键位刷新。
 */
import { $, $$ } from './dom';
import { hasIcon, icon } from '../icons';
import { hydrateKeyHints } from '../components/KeyCap';
import type { InputDeviceMode, KeyMap } from '../../input';

export class UiRoot {
  readonly app: HTMLElement;
  readonly canvas: HTMLCanvasElement;

  constructor() {
    this.app = $('app');
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.hydrateIcons();
  }

  /** 静态图标水合（幂等） */
  hydrateIcons(root: ParentNode = document): void {
    for (const el of $$<HTMLElement>('[data-ico]', root)) {
      const name = el.dataset.ico ?? '';
      if (!name || !hasIcon(name)) continue;
      el.innerHTML = icon(name);
    }
  }

  /** 按当前键位与输入设备刷新 HTML 中所有 data-keyact 键帽（操作说明等） */
  hydrateKeyHints(keymap: KeyMap, device: InputDeviceMode = 'kbm'): void {
    hydrateKeyHints(document, keymap, device);
  }
}
