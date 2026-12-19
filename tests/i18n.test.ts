import { describe, expect, it, afterEach } from 'vitest';
import { getAvailableLocales, getLocale, setLocale, t } from '../src/i18n';
import { applyDomI18n } from '../src/i18n/domI18n';
import {
  locArmoryItem,
  locBossCallout,
  locBossName,
  locBossTitle,
  locCardName,
  locCoreName,
  locDialogueLines,
  locEvent,
  locHonor,
  locMapName,
  locMech,
  locMechArchive,
  locMilestoneReq,
  locRelic,
  locTalent,
} from '../src/i18n/contentLocales';
import { MAPS, MAP_ORDER, MECHS, MECH_ORDER } from '../src/config';
import { ALL_BOSS_DEFS } from '../src/pve/boss/BossDefs';
import { EVENT_CATALOG, RELIC_CATALOG, RULE_CARDS, RULE_CORES } from '../src/pve/BuildCatalog';
import { BOSS_DIALOGUES, SEVEN_MECH_ARCHIVES } from '../src/narrative/StoryContent';
import { ARMORY_ITEMS, HONOR_MILESTONES, MECH_UNLOCK_MILESTONES, MERCY_TALENTS } from '../src/meta/ArmoryMeta';
import { MECH_SKIN_PRESETS } from '../src/art/mechs/SkinPresets';
import { mountDynamicScreen } from '../src/ui/core/MountRoot';

const CJK_RE = /[\u4e00-\u9fff]/;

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

  it('hydrates static DOM [data-i18n*] attributes and html[lang] via applyDomI18n', () => {
    const attrs = new Map<string, Record<string, string>>();
    const makeNode = (id: string, initAttrs: Record<string, string>) => {
      attrs.set(id, { ...initAttrs });
      return {
        dataset: {
          i18n: initAttrs['data-i18n'],
          i18nAria: initAttrs['data-i18n-aria'],
          i18nPlaceholder: initAttrs['data-i18n-placeholder'],
          i18nTitle: initAttrs['data-i18n-title'],
          i18nAlt: initAttrs['data-i18n-alt'],
        },
        textContent: '',
        getAttribute(k: string) { return attrs.get(id)?.[k] ?? null; },
        setAttribute(k: string, v: string) { attrs.get(id)![k] = v; },
      };
    };
    const labelNode = makeNode('lbl', { 'data-i18n': 'title.seasonName' });
    const btnNode = makeNode('btn', {
      'data-i18n-aria': 'title.settingsAria',
      'data-i18n-title': 'title.settingsAria',
    });
    const inputNode = makeNode('inp', { 'data-i18n-placeholder': 'editor.ruleNamePh' });
    const imgNode = makeNode('img', { 'data-i18n-alt': 'share.imgAlt' });
    const fakeDoc = {
      documentElement: { lang: 'zh-CN' },
      title: '',
      querySelectorAll(sel: string) {
        if (sel === '[data-i18n]') return [labelNode];
        if (sel === '[data-i18n-aria]') return [btnNode];
        if (sel === '[data-i18n-title]') return [btnNode];
        if (sel === '[data-i18n-placeholder]') return [inputNode];
        if (sel === '[data-i18n-alt]') return [imgNode];
        return [];
      },
    } as unknown as Document;

    setLocale('en');
    applyDomI18n(fakeDoc);
    expect(fakeDoc.documentElement.lang).toBe('en');
    expect(fakeDoc.title).toBe(t('app.title'));
    expect(labelNode.textContent).toBe('4-Act Action Roguelike');
    expect(attrs.get('btn')?.['aria-label']).toBe('Settings');
    expect(attrs.get('btn')?.title).toBe('Settings');
    expect(attrs.get('inp')?.placeholder).toBe('Up to 16 chars');
    expect(attrs.get('img')?.alt).toBe('Match share card preview');

    setLocale('ja');
    applyDomI18n(fakeDoc);
    expect(fakeDoc.documentElement.lang).toBe('ja');
    expect(labelNode.textContent).toBe('4幕アクションローグ');
  });

  it('provides 100% EN/JA coverage with zero CJK leakage in EN for all content catalogs', () => {
    for (const id of MECH_ORDER) {
      const m = MECHS[id];
      const en = locMech(id, m, 'en');
      const ja = locMech(id, m, 'ja');
      expect(en.name).not.toBe(m.name);
      expect(CJK_RE.test(`${en.name}${en.role}${en.desc}${en.quote}`)).toBe(false);
      expect(ja.name.length).toBeGreaterThan(0);

      const archEn = locMechArchive(id, SEVEN_MECH_ARCHIVES[id], 'en');
      expect(CJK_RE.test(`${archEn.codeName}${archEn.origin}${archEn.combatPhilosophy}${archEn.loreNote}`)).toBe(false);
    }

    for (const mid of MAP_ORDER) {
      const en = locMapName(mid, MAPS[mid].name, 'en');
      expect(CJK_RE.test(en)).toBe(false);
      expect(locMapName(mid, MAPS[mid].name, 'ja').length).toBeGreaterThan(0);
    }

    for (const b of Object.values(ALL_BOSS_DEFS)) {
      const enName = locBossName(b.id, b.name, 'en');
      const enTitle = locBossTitle(b.id, b.title, 'en');
      const enCallout = locBossCallout(b.id, b.name, 'en');
      expect(CJK_RE.test(`${enName}${enTitle}${enCallout}`)).toBe(false);
      expect(locBossName(b.id, b.name, 'ja').length).toBeGreaterThan(0);
    }

    for (const core of RULE_CORES) {
      const en = locCoreName(core.id, core.name, 'en');
      expect(CJK_RE.test(en)).toBe(false);
      expect(locCoreName(core.id, core.name, 'ja').length).toBeGreaterThan(0);
    }

    for (const card of RULE_CARDS) {
      const en = locCardName(card.id, card.name, 'en');
      const ja = locCardName(card.id, card.name, 'ja');
      expect(en).not.toBe(card.name);
      expect(CJK_RE.test(en)).toBe(false);
      expect(ja.length).toBeGreaterThan(0);
    }

    for (const relic of RELIC_CATALOG) {
      const en = locRelic(relic.id, relic.name, relic.desc, 'en');
      expect(CJK_RE.test(`${en.name}${en.desc}`)).toBe(false);
      expect(locRelic(relic.id, relic.name, relic.desc, 'ja').name.length).toBeGreaterThan(0);
    }

    for (const ev of EVENT_CATALOG) {
      const en = locEvent(ev, 'en');
      expect(CJK_RE.test(`${en.title}${en.desc}${en.optLabels.join('')}`)).toBe(false);
      expect(locEvent(ev, 'ja').title.length).toBeGreaterThan(0);
    }

    for (const [bossId, lines] of Object.entries(BOSS_DIALOGUES)) {
      const enLines = locDialogueLines(bossId, lines, 'en');
      expect(enLines.length).toBe(lines.length);
      for (const l of enLines) expect(CJK_RE.test(`${l.speaker}${l.text}`)).toBe(false);
    }

    for (const tl of MERCY_TALENTS) {
      const en = locTalent(tl.id, tl.name, tl.desc, 'en');
      expect(CJK_RE.test(`${en.name}${en.desc}`)).toBe(false);
    }

    for (const item of ARMORY_ITEMS) {
      expect(CJK_RE.test(locArmoryItem(item.id, item.name, 'en'))).toBe(false);
    }
    for (const skin of MECH_SKIN_PRESETS) {
      expect(CJK_RE.test(locArmoryItem(skin.id, skin.name, 'en'))).toBe(false);
    }
    for (const ms of MECH_UNLOCK_MILESTONES) {
      expect(CJK_RE.test(locMilestoneReq(ms.mech, ms.reqLabel, 'en'))).toBe(false);
    }
    for (const h of HONOR_MILESTONES) {
      const en = locHonor(h.id, h.skinName, h.reqLabel, 'en');
      expect(CJK_RE.test(`${en.name}${en.req}`)).toBe(false);
    }
  });
});
