import { describe, expect, it, afterEach } from 'vitest';
import { getAvailableLocales, getLocale, setLocale, t } from '../src/i18n';
import { mountDynamicScreen } from '../src/ui/core/MountRoot';

function makeMiniDom(): { doc: Document; rootChildren: unknown[] } {
  const elements = new Map<string, unknown>();
  const makeEl = (tag: string) => {
    const el: Record<string, unknown> = {
      tagName: tag.toUpperCase(),
      id: '',
      dataset: {} as Record<string, string>,
      textContent: '',
      innerHTML: '',
      children: [] as unknown[],
      parentNode: null as unknown,
      appendChild(child: Record<string, unknown>) {
        child.parentNode = el;
        (el.children as unknown[]).push(child);
        if (child.id) elements.set(String(child.id), child);
        return child;
      },
      removeChild(child: Record<string, unknown>) {
        const arr = el.children as unknown[];
        const idx = arr.indexOf(child);
        if (idx >= 0) arr.splice(idx, 1);
        child.parentNode = null;
      },
      querySelector(sel: string) {
        const m = /\[data-screen-id="([^"]+)"\]/.exec(sel);
        if (!m) return null;
        return (el.children as Array<{ dataset?: Record<string, string> }>).find(
          (c) => c.dataset?.screenId === m[1],
        ) ?? null;
      },
    };
    return el;
  };

  const body = makeEl('body');
  const doc = {
    body,
    getElementById(id: string) {
      return elements.get(id) ?? null;
    },
    createElement(tag: string) {
      return makeEl(tag);
    },
  } as unknown as Document;

  return { doc, rootChildren: body.children as unknown[] };
}

describe('S12 i18n & dynamic #ui-root mounting', () => {
  afterEach(() => {
    setLocale('zh');
  });

  it('switches locales dynamically across zh, en, and ja with variable interpolation', () => {
    expect(getAvailableLocales()).toEqual(['zh', 'en', 'ja']);
    setLocale('zh');
    expect(getLocale()).toBe('zh');
    expect(t('pve.act', { act: 1 })).toBe('第 1 幕');
    expect(t('shop.repair', { cost: 50 })).toBe('机体维修（50）');

    setLocale('en');
    expect(t('pve.act', { act: 2 })).toBe('Act 2');
    expect(t('shop.repair', { cost: 50 })).toBe('Hull Repair (50)');

    setLocale('ja');
    expect(t('pve.act', { act: 3 })).toBe('第 3 幕');
    expect(t('common.confirm')).toBe('決定');

    expect(t('nonexistent.key')).toBe('nonexistent.key');
  });

  it('mounts dynamic screens into #ui-root and re-renders on locale change', () => {
    const { doc } = makeMiniDom();
    let renders = 0;
    const handle = mountDynamicScreen('test-panel', (el) => {
      renders++;
      el.textContent = t('camera.tps');
    }, doc);

    const root = doc.getElementById('ui-root') as unknown as { children: Array<{ textContent: string }> };
    expect(root).not.toBeNull();
    expect(root.children).toHaveLength(1);
    expect(root.children[0].textContent).toBe('过场演出视角（CG）');
    expect(renders).toBe(1);

    setLocale('en');
    expect(root.children[0].textContent).toBe('Cinematic Cutscene Camera (CG)');
    expect(renders).toBe(2);

    handle.unmount();
    expect(root.children).toHaveLength(0);
  });
});
