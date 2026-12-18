import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../src/i18n';
import { computeHeatRisk, HEAT_PACT_MODIFIERS, isHeatPactUnlocked } from '../src/pve/HeatPact';
import { mountHeatPactModal } from '../src/ui/pve/HeatPactModal';

function makeMiniDoc(): Document {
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
      appendChild(c: Record<string, unknown>) {
        c.parentNode = el;
        (el.children as Record<string, unknown>[]).push(c);
        if (c.id) els.set(String(c.id), c);
        return c;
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
      addEventListener() {},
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

afterEach(() => {
  setLocale('zh');
});

describe('S28 Heat Pact Risk 0-6 Modifiers', () => {
  it('defines 12 unique modifiers, gates unlock on clear >= 1, and unlocks hidden finale at Risk 6', () => {
    expect(HEAT_PACT_MODIFIERS).toHaveLength(12);
    expect(new Set(HEAT_PACT_MODIFIERS.map((m) => m.id)).size).toBe(12);
    expect(isHeatPactUnlocked(0)).toBe(false);
    expect(isHeatPactUnlocked(1)).toBe(true);

    const low = computeHeatRisk(['hp_hazard_accel', 'hp_heal_tax']);
    expect(low.riskLevel).toBe(2);
    expect(low.hiddenFinaleUnlocked).toBe(false);

    const high = computeHeatRisk([
      'hp_twin_elite',
      'hp_tight_parry',
      'hp_boss_vital',
      'hp_hazard_accel',
    ]);
    expect(high.rawHeat).toBe(7);
    expect(high.riskLevel).toBe(6);
    expect(high.hiddenFinaleUnlocked).toBe(true);
    expect(high.hpMul).toBe(1.3);
    expect(high.twinElites).toBe(true);
    expect(high.parryWindowDeltaSec).toBe(-0.03);
  });

  it('mounts HeatPactModal under #ui-root and translates dynamically', () => {
    const doc = makeMiniDoc();
    const h = mountHeatPactModal({
      selectedIds: ['hp_twin_elite', 'hp_tight_parry', 'hp_boss_vital'],
      onToggle: () => {},
      onConfirm: () => {},
      doc,
    });
    const collect = (n: { textContent?: string; children?: unknown[] }): string =>
      [n.textContent ?? '', ...((n.children ?? []) as Array<{ textContent?: string; children?: unknown[] }>).map(collect)].join(' ');

    const root = doc.getElementById('ui-root') as unknown as { textContent?: string; children?: unknown[] };
    expect(collect(root)).toContain('天劫 6 阶');
    setLocale('en');
    expect(collect(root)).toContain('Heat Risk 6');
    setLocale('ja');
    expect(collect(root)).toContain('天劫 Risk 6');
    h.unmount();
  });
});
