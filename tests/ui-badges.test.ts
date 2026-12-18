import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RELIC_CATALOG, RULE_CARDS, RULE_CORES } from '../src/pve/BuildCatalog';
import type { BossId } from '../src/pve/boss/BossDefs';
import { mountBuildInspectModal } from '../src/ui/pve/BuildInspectModal';
import {
  bossPortraitUrl,
  createArchetypeBadge,
  createHeatBadge,
  createRelicBadge,
  endingVisualUrl,
} from '../src/ui/pve/UiBadges';

const MAIN_BOSS_IDS: readonly BossId[] = [
  'zhenyue_remnant',
  'yuantong_deep',
  'lingshu_phantom',
  'taixu_colossus',
  'primordial_xuantie',
];

function createMiniDom() {
  const childrenMap = new WeakMap<object, Record<string, unknown>[]>();
  const docObj: Record<string, unknown> = {};
  const doc = docObj as unknown as Document;
  const mk = (tag: string, ns?: string): Record<string, unknown> => {
    const children: Record<string, unknown>[] = [];
    const attrs: Record<string, string> = {};
    const styleProps: Record<string, string> = {};
    const el: Record<string, unknown> = {
      id: '',
      tagName: tag.toUpperCase(),
      namespaceURI: ns,
      className: '',
      textContent: '',
      dataset: {} as Record<string, string>,
      children,
      childNodes: children,
      ownerDocument: doc,
      style: {
        setProperty: (k: string, v: string) => { styleProps[k] = v; },
        getPropertyValue: (k: string) => styleProps[k] ?? '',
      },
      classList: {
        add: () => {},
        remove: () => {},
        toggle: () => {},
      },
      setAttribute: (k: string, v: string) => { attrs[k] = String(v); },
      getAttribute: (k: string) => attrs[k] ?? null,
      addEventListener: () => {},
      parentNode: null as unknown,
      appendChild: (c: Record<string, unknown>) => {
        c.parentNode = el;
        children.push(c);
        return c;
      },
      removeChild: (c: Record<string, unknown>) => {
        const i = children.indexOf(c);
        if (i >= 0) children.splice(i, 1);
        c.parentNode = null;
        return c;
      },
      append: (...args: Record<string, unknown>[]) => {
        for (const c of args) {
          if (c && typeof c === 'object') c.parentNode = el;
          children.push(c);
        }
      },
      replaceChildren: (...args: Record<string, unknown>[]) => {
        children.length = 0;
        for (const c of args) {
          if (c && typeof c === 'object') c.parentNode = el;
          children.push(c);
        }
      },
      querySelectorAll: () => [],
      querySelector: (sel: string) => {
        const m = /data-screen-id="([^"]+)"/.exec(sel);
        if (m) return children.find((c) => (c.dataset as Record<string, string>)?.screenId === m[1]) ?? null;
        return null;
      },
      remove: () => {
        const parentKids = childrenMap.get(el);
        if (parentKids) {
          const i = parentKids.indexOf(el);
          if (i >= 0) parentKids.splice(i, 1);
        }
      },
      removeAttribute: (k: string) => { delete attrs[k]; },
    };
    return el;
  };

  const root = mk('div');
  root.id = 'ui-root';
  const origAppend = root.appendChild as (c: Record<string, unknown>) => Record<string, unknown>;
  root.appendChild = (c: Record<string, unknown>) => {
    childrenMap.set(c, root.children as Record<string, unknown>[]);
    return origAppend(c);
  };

  Object.assign(docObj, {
    body: {
      classList: { toggle: () => {} },
      appendChild: () => {},
    },
    getElementById: (id: string) => (id === 'ui-root' ? root : null),
    createElement: (tag: string) => mk(tag),
    createElementNS: (ns: string, tag: string) => mk(tag, ns),
    createTextNode: (t: string) => ({ nodeType: 3, textContent: t }),
  });
  return { doc, root };
}

describe('M2-03 UI Badges, 2D Artwork & BuildInspectModal', () => {
  it('ships compressed WebP Boss portraits and Ending key visuals under public/art/ui/', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const id of MAIN_BOSS_IDS) {
      const url = bossPortraitUrl(id);
      const rel = url.replace(/^\.?\//, '');
      const abs = path.join(publicDir, rel);
      expect(fs.existsSync(abs), `Missing Boss portrait: ${rel}`).toBe(true);
      expect(fs.statSync(abs).size).toBeLessThanOrEqual(256 * 1024);
    }
    for (const e of ['normal', 'true'] as const) {
      const rel = endingVisualUrl(e).replace(/^\.?\//, '');
      const abs = path.join(publicDir, rel);
      expect(fs.existsSync(abs), `Missing Ending art: ${rel}`).toBe(true);
      expect(fs.statSync(abs).size).toBeLessThanOrEqual(256 * 1024);
    }
  });

  it('generates SVG badges for all archetypes, relics, heat mods & mounts BuildInspectModal cleanly', () => {
    const { doc, root } = createMiniDom();
    const archs = new Set(RULE_CARDS.map((c) => c.archetype));
    for (const a of archs) {
      const b = createArchetypeBadge(doc, a);
      expect(b.className).toContain('sa-badge');
      expect((b.children as unknown[]).length).toBeGreaterThanOrEqual(1);
    }
    for (const r of RELIC_CATALOG) {
      const b = createRelicBadge(doc, r.id, r.rarity);
      expect(b.className).toContain(`is-${r.rarity}`);
    }
    expect(createHeatBadge(doc, 'boss', 2).className).toContain('sa-badge-heat');

    const handle = mountBuildInspectModal({
      core: RULE_CORES[0],
      player: {
        playerIdx: 0,
        shards: 100,
        overclockCores: 1,
        rerollCount: 0,
        cards: [{ id: RULE_CARDS[0].id, tier: 2 }],
        relics: [RELIC_CATALOG[0].id],
        consumables: ['repair_kit'],
      },
      selectedHeatIds: ['hp_boss_vital'],
      riskLevel: 2,
      onClose: () => {},
      doc,
    });
    expect((root.children as unknown[]).length).toBe(1);
    handle.unmount();
    expect((root.children as unknown[]).length).toBe(0);
  });
});
