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
  doc: Document = document,
): MountedScreenHandle {
  const root = ensureUiRoot(doc);
  let container = root.querySelector<HTMLElement>(`[data-screen-id="${id}"]`);
  if (!container) {
    container = doc.createElement('div');
    container.dataset.screenId = id;
    root.appendChild(container);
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
      if (container && container.parentNode) container.parentNode.removeChild(container);
      container = null;
    },
  };
}
