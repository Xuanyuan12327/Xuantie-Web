import { describe, expect, it } from 'vitest';
import { MECH_ORDER } from '../src/config';
import {
  BOSS_DIALOGUES,
  NORMAL_ENDING_CG_FRAMES,
  OPENING_CG_FRAMES,
  SEVEN_MECH_ARCHIVES,
  TRUE_ENDING_CG_FRAMES,
} from '../src/narrative/StoryContent';
import { mountBossDialogueOverlay } from '../src/ui/narrative/BossDialogueOverlay';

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
        const l = el.listeners as Record<string, Array<() => void>>;
        (l[ev] ??= []).push(fn);
      },
      click() {
        const l = el.listeners as Record<string, Array<() => void>>;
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

describe('S37 Narrative CG Storyboards, Boss Dialogues & 7-Mech Codex Lore', () => {
  it('provides opening/normal/true CG frames, 5-boss dialogues, and all 7 mech archives', () => {
    expect(OPENING_CG_FRAMES.length).toBeGreaterThanOrEqual(3);
    expect(NORMAL_ENDING_CG_FRAMES.length).toBeGreaterThanOrEqual(2);
    expect(TRUE_ENDING_CG_FRAMES.length).toBeGreaterThanOrEqual(2);

    for (const boss of ['zhenyue_remnant', 'yuantong_deep', 'lingshu_phantom', 'taixu_colossus', 'primordial_xuantie'] as const) {
      expect(BOSS_DIALOGUES[boss]?.length).toBeGreaterThanOrEqual(4);
    }

    for (const m of MECH_ORDER) {
      expect(SEVEN_MECH_ARCHIVES[m].codeName).toBeTruthy();
      expect(SEVEN_MECH_ARCHIVES[m].loreNote.length).toBeGreaterThan(5);
    }
  });

  it('supports one-click skip and auto-skipping seen boss dialogues on NG+', () => {
    const doc = makeMiniDoc();
    const seen = new Set<string>();
    let completed = false;
    let wasSkipped = false;

    const h = mountBossDialogueOverlay({
      bossId: 'zhenyue_remnant',
      lines: BOSS_DIALOGUES.zhenyue_remnant!,
      seenBosses: seen,
      autoSkipSeen: true,
      onComplete: (skipped) => {
        completed = true;
        wasSkipped = skipped;
      },
      doc,
    });
    expect(completed).toBe(false);

    const root = doc.getElementById('ui-root') as unknown as { children: Array<{ children: Array<{ dataset?: Record<string, string>; click?: () => void }> }> };
    const skipBtn = root.children[0].children.find((c) => c.dataset?.action === 'dialogue-skip')!;
    skipBtn.click!();
    expect(completed).toBe(true);
    expect(wasSkipped).toBe(true);
    expect(seen.has('zhenyue_remnant')).toBe(true);
    h.unmount();

    // Second encounter with autoSkipSeen=true completes immediately without blocking combat
    let secondAutoSkipped = false;
    mountBossDialogueOverlay({
      bossId: 'zhenyue_remnant',
      lines: BOSS_DIALOGUES.zhenyue_remnant!,
      seenBosses: seen,
      autoSkipSeen: true,
      onComplete: (skipped) => { secondAutoSkipped = skipped; },
      doc,
    });
    expect(secondAutoSkipped).toBe(true);
  });
});
