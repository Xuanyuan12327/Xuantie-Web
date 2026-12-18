import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../src/i18n';
import { formatShareableRunSummary, mountEndingScreen } from '../src/ui/pve/EndingScreen';
import { ScreenRouter } from '../src/ui/core/ScreenRouter';

function makeDoc(): Document {
  const els = new Map<string, Record<string, unknown>>();
  const docObj: Record<string, unknown> = {};
  const doc = docObj as unknown as Document;
  const makeEl = (tag: string): Record<string, unknown> => {
    const el: Record<string, unknown> = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      dataset: {},
      textContent: '',
      children: [] as Record<string, unknown>[],
      parentNode: null,
      ownerDocument: doc,
      listeners: {} as Record<string, Array<() => void>>,
      appendChild(c: Record<string, unknown>) {
        c.parentNode = el;
        (el.children as Record<string, unknown>[]).push(c);
        if (c.id) els.set(String(c.id), c);
        return c;
      },
      append(...nodes: Record<string, unknown>[]) {
        for (const n of nodes) (el.appendChild as (c: unknown) => void)(n);
      },
      replaceChildren(...nodes: Record<string, unknown>[]) {
        el.children = [];
        for (const n of nodes) (el.appendChild as (c: unknown) => void)(n);
      },
      removeChild(c: Record<string, unknown>) {
        const arr = el.children as Record<string, unknown>[];
        const i = arr.indexOf(c);
        if (i >= 0) arr.splice(i, 1);
      },
      addEventListener(ev: string, fn: () => void) {
        const l = (el.listeners as Record<string, Array<() => void>>);
        (l[ev] ??= []).push(fn);
      },
      click() {
        const l = (el.listeners as Record<string, Array<() => void>>);
        for (const fn of l.click ?? []) fn();
      },
      querySelector(sel: string) {
        const m = /\[data-screen-id="([^"]+)"\]/.exec(sel);
        if (!m) return null;
        return (el.children as Array<{ dataset?: Record<string, string> }>).find((c) => c.dataset?.screenId === m[1]) ?? null;
      },
    };
    return el;
  };
  Object.assign(docObj, {
    body: makeEl('body'),
    getElementById: (id: string) => els.get(id) ?? null,
    createElement: (tag: string) => makeEl(tag),
  });
  return doc;
}

afterEach(() => setLocale('zh'));

describe('S32 EndingScreen & ScreenRouter ending route', () => {
  it('supports Normal and True Risk 6 endings with share payload export and localization', () => {
    // ScreenRouter accepts 'ending' in ScreenName type cleanly
    const targetScreen: Parameters<ScreenRouter['showScreen']>[0] = 'ending';
    expect(targetScreen).toBe('ending');

    const doc = makeDoc();
    let exported = '';
    let returned = false;
    const h = mountEndingScreen({
      summary: {
        endingType: 'true',
        mech: 'blade',
        coreId: 'core_striker',
        risk: 6,
        clearSec: 412,
        parries: 14,
        cardIds: ['a1_b_crimson_arc', 'b_iai_flash'],
        relicIds: ['relic_iron_talisman'],
      },
      onExportShare: (s) => { exported = s; },
      onReturnHome: () => { returned = true; },
      doc,
    });

    const collect = (n: { textContent?: string; children?: unknown[] }): string =>
      [n.textContent ?? '', ...((n.children ?? []) as Array<{ textContent?: string; children?: unknown[] }>).map(collect)].join(' ');

    const root = doc.getElementById('ui-root') as unknown as { textContent?: string; children?: unknown[] };
    expect(collect(root)).toContain('星穹破晓');

    setLocale('en');
    expect(collect(root)).toContain('Astral Dawn');

    setLocale('ja');
    expect(collect(root)).toContain('星穹黎明');

    const findBtn = (n: { dataset?: Record<string, string>; children?: unknown[] }, action: string): { click?: () => void } | null => {
      if (n.dataset?.action === action) return n as { click?: () => void };
      for (const c of (n.children ?? []) as Array<{ dataset?: Record<string, string>; children?: unknown[] }>) {
        const hit = findBtn(c, action);
        if (hit) return hit;
      }
      return null;
    };
    findBtn(root as { dataset?: Record<string, string>; children?: unknown[] }, 'export-share')!.click!();
    expect(JSON.parse(exported).ending).toBe('true');
    findBtn(root as { dataset?: Record<string, string>; children?: unknown[] }, 'return-home')!.click!();
    expect(returned).toBe(true);
    h.unmount();

    const normalPayload = JSON.parse(formatShareableRunSummary({
      endingType: 'normal', mech: 'cannon', coreId: 'core_conduit', risk: 0, clearSec: 520, parries: 5, cardIds: [], relicIds: [],
    }));
    expect(normalPayload.ending).toBe('normal');
  });
});
