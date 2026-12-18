/**
 * MountRoot：动态 UI 挂载容器（#ui-root）管理底座（S12）。
 * 新增界面（分支图 / 整备站 / 天劫仪 / Boss HUD / 结局页等）统一通过 TS 模块挂载至此，
 * 并自动响应语言切换重绘，禁止继续向 index.html 堆砌硬编码 DOM。
 */
import { onLocaleChange } from '../../i18n';

export interface MountedScreenHandle {
  rerender(): void;
  unmount(): void;
}

export interface MountScreenOptions {
  doc?: Document;
  /** Whether this overlay blocks background title chrome & gameplay FX (default: true except hud/title-bar). */
  blocking?: boolean;
}

const blockingScreens = new WeakMap<Document, Set<string>>();
const blockingListeners = new Set<(active: boolean) => void>();

function syncBlockingState(doc: Document): void {
  const active = (blockingScreens.get(doc)?.size ?? 0) > 0;
  doc.body?.classList?.toggle('sa-modal-open', active);
  for (const cb of blockingListeners) {
    try { cb(active); } catch { /* listener errors must not break UI mount */ }
  }
}

export function hasBlockingDynamicModal(doc: Document = document): boolean {
  return (blockingScreens.get(doc)?.size ?? 0) > 0;
}

export function onBlockingModalChange(cb: (active: boolean) => void): () => void {
  blockingListeners.add(cb);
  return () => blockingListeners.delete(cb);
}

export function ensureUiRoot(doc: Document = document): HTMLElement {
  let root = doc.getElementById('ui-root');
  if (!root) {
    root = doc.createElement('div');
    root.id = 'ui-root';
    doc.body.appendChild(root);
  }
  return root;
}

export function mountDynamicScreen(
  id: string,
  render: (container: HTMLElement) => void,
  docOrOpts: Document | MountScreenOptions = document,
): MountedScreenHandle {
  const isOpts = !(docOrOpts && 'createElement' in docOrOpts);
  const doc = isOpts ? ((docOrOpts as MountScreenOptions).doc ?? document) : (docOrOpts as Document);
  const blocking = isOpts && (docOrOpts as MountScreenOptions).blocking !== undefined
    ? Boolean((docOrOpts as MountScreenOptions).blocking)
    : id !== 'boss-hud' && id !== 'title-bar';

  const root = ensureUiRoot(doc);
  let container = root.querySelector<HTMLElement>(`[data-screen-id="${id}"]`);
  if (!container) {
    container = doc.createElement('div');
    container.dataset.screenId = id;
    root.appendChild(container);
  }
  if (blocking) {
    let set = blockingScreens.get(doc);
    if (!set) {
      set = new Set<string>();
      blockingScreens.set(doc, set);
    }
    set.add(id);
    syncBlockingState(doc);
  }
  const rerender = (): void => {
    if (container) render(container);
  };
  rerender();
  const unsub = onLocaleChange(() => rerender());
  return {
    rerender,
    unmount(): void {
      unsub();
      if (blocking) {
        const set = blockingScreens.get(doc);
        if (set) {
          set.delete(id);
          syncBlockingState(doc);
        }
      }
      if (container && container.parentNode) container.parentNode.removeChild(container);
      container = null;
    },
  };
}
