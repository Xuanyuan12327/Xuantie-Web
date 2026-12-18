import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../src/i18n';
import { Act1SliceRunner } from '../src/pve/Act1SliceRunner';
import { ACT1_EVENTS } from '../src/pve/Act1Content';
import { mountRunMapScreen } from '../src/ui/pve/RunMapScreen';
import { mountIntermissionScreen } from '../src/ui/pve/IntermissionScreen';
import { mountEventChoiceScreen } from '../src/ui/pve/EventChoiceScreen';
import { mountBossHud, type BossHudState } from '../src/ui/hud/BossHud';

interface MiniEl {
  tagName: string;
  id: string;
  className: string;
  type: string;
  disabled: boolean;
  dataset: Record<string, string>;
  textContent: string;
  children: MiniEl[];
  parentNode: MiniEl | null;
  ownerDocument: Document;
  listeners: Record<string, Array<() => void>>;
  appendChild(c: MiniEl): MiniEl;
  append(...nodes: MiniEl[]): void;
  replaceChildren(...nodes: MiniEl[]): void;
  removeChild(c: MiniEl): void;
  addEventListener(ev: string, fn: () => void): void;
  click(): void;
  querySelector(sel: string): MiniEl | null;
}

function makeMiniDom(): { doc: Document; collectText: (el: MiniEl) => string; findSelectable: (el: MiniEl) => MiniEl | null } {
  const elements = new Map<string, MiniEl>();
  const docObj: Record<string, unknown> = {};
  const doc = docObj as unknown as Document;

  const makeEl = (tag: string): MiniEl => {
    const el: MiniEl = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      type: '',
      disabled: false,
      dataset: {},
      textContent: '',
      children: [],
      parentNode: null,
      get ownerDocument() {
        return doc;
      },
      listeners: {},
      appendChild(c: MiniEl) {
        c.parentNode = el;
        el.children.push(c);
        if (c.id) elements.set(c.id, c);
        return c;
      },
      append(...nodes: MiniEl[]) {
        for (const n of nodes) el.appendChild(n);
      },
      replaceChildren(...nodes: MiniEl[]) {
        for (const c of el.children) c.parentNode = null;
        el.children = [];
        for (const n of nodes) el.appendChild(n);
      },
      removeChild(c: MiniEl) {
        const idx = el.children.indexOf(c);
        if (idx >= 0) el.children.splice(idx, 1);
        c.parentNode = null;
      },
      addEventListener(ev: string, fn: () => void) {
        (el.listeners[ev] ??= []).push(fn);
      },
      click() {
        for (const fn of el.listeners.click ?? []) fn();
      },
      querySelector(sel: string) {
        const m = /\[data-screen-id="([^"]+)"\]/.exec(sel);
        if (m) return el.children.find((c) => c.dataset.screenId === m[1]) ?? null;
        return null;
      },
    };
    return el;
  };

  const body = makeEl('body');
  Object.assign(docObj, {
    body,
    getElementById(id: string) {
      return elements.get(id) ?? null;
    },
    createElement(tag: string) {
      return makeEl(tag);
    },
  });

  const collectText = (node: MiniEl): string =>
    [node.textContent, ...node.children.map(collectText)].filter(Boolean).join(' ');

  const findSelectable = (node: MiniEl): MiniEl | null => {
    if (node.dataset.selectable === 'true') return node;
    for (const c of node.children) {
      const hit = findSelectable(c);
      if (hit) return hit;
    }
    return null;
  };

  return { doc, collectText, findSelectable };
}

afterEach(() => {
  setLocale('zh');
});

describe('S19 Act 1 Dynamic UI Screens & Slice Loop', () => {
  it('mounts RunMap/Intermission/Event/BossHud under #ui-root and dynamically rerenders on locale change', () => {
    const { doc, collectText, findSelectable } = makeMiniDom();
    const runner = new Act1SliceRunner({ mech: 'blade', seed: 12345 });
    let pickedNode = '';

    const mapHandle = mountRunMapScreen({
      graph: runner.graph,
      shards: runner.player0.shards,
      hpRatio: runner.hpRatio,
      onSelectNode: (id) => {
        pickedNode = id;
      },
      doc,
    });

    const hudState: BossHudState = {
      name: '镇岳·残剑',
      hp: 820,
      maxHp: 1450,
      posture: 0,
      maxPosture: 180,
      phase: 2,
      staggered: true,
      telegraphKind: 'parryable',
      teammate: { callsign: 'P2', hpRatio: 0.75, shield: 20, downed: false, bleedoutSec: 0 },
    };
    const bossHud = mountBossHud(() => hudState, doc);
    const eventScreen = mountEventChoiceScreen({
      event: ACT1_EVENTS[0],
      onChoose: () => {},
      doc,
    });
    const shopScreen = mountIntermissionScreen({
      act: 1,
      player: runner.player0,
      shopCards: runner.shopCards,
      shopRelic: runner.shopRelic,
      onRepair: () => {},
      onReroll: () => {},
      onBuyCard: () => {},
      onUpgradeCard: () => {},
      onPurgeCard: () => {},
      onBuyRelic: () => {},
      onBuyConsumable: () => {},
      onReady: () => {},
      doc,
    });

    const root = doc.getElementById('ui-root') as unknown as MiniEl;
    expect(root).toBeTruthy();
    expect(collectText(root)).toContain('第 1 幕');
    expect(collectText(root)).toContain('破韧处决!');

    setLocale('en');
    expect(collectText(root)).toContain('Act 1');
    expect(collectText(root)).toContain('STAGGERED!');
    expect(collectText(root)).toContain('Intermission Bay');

    setLocale('ja');
    expect(collectText(root)).toContain('体勢崩し!');
    expect(collectText(root)).toContain('戦間整備ドック');

    const selectable = findSelectable(root);
    expect(selectable).toBeTruthy();
    selectable!.click();
    expect(pickedNode).not.toBe('');

    mapHandle.unmount();
    bossHud.unmount();
    eventScreen.unmount();
    shopScreen.unmount();
  });

  it('completes a full Act 1 slice progression from layer 0 through Zhenyue Boss and Intermission', () => {
    const runner = new Act1SliceRunner({ mech: 'blade', seed: 9001, risk: 0 });

    for (let step = 0; step < 4; step++) {
      const choices = runner.availableNodes();
      expect(choices.length).toBeGreaterThan(0);
      const node = choices[0];
      runner.selectNode(node.id);

      if (runner.stage === 'event') {
        expect(runner.chooseEvent(0)).toBe(true);
      } else if (runner.stage === 'combat') {
        const res = runner.resolveActiveCombat();
        expect(res.won).toBe(true);
        if (runner.stage === 'reward') {
          expect(runner.rewardChoices.length).toBeGreaterThan(0);
          expect(runner.pickRewardCard(runner.rewardChoices[0].id)).toBe(true);
        }
      } else if (runner.stage === 'reward') {
        expect(runner.pickRewardCard(runner.rewardChoices[0].id)).toBe(true);
      }
    }

    expect(runner.bossCleared).toBe(true);
    expect(runner.stage).toBe('intermission');
    expect(runner.lastBossHud).toBeTruthy();
    expect(runner.player0.shards).toBeGreaterThan(140);

    const buyRes = runner.performShopAction({ type: 'buyCard', cardId: runner.shopCards[0].id });
    expect(buyRes.ok).toBe(true);
    const upgRes = runner.performShopAction({ type: 'upgradeCard', cardId: runner.shopCards[0].id });
    expect(upgRes.ok).toBe(true);

    runner.finishIntermission();
    expect(runner.stage).toBe('victory');
  });
});
