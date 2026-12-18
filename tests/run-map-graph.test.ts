import { describe, expect, it } from 'vitest';
import {
  SHOP_COSTS,
  advanceMapNode,
  availableNextNodes,
  awardShards,
  createRunEconomy,
  generateRunMap,
  rerollCost,
  shopBuyCard,
  shopBuyConsumable,
  shopBuyRelic,
  shopPurgeCard,
  shopRepair,
  shopReroll,
  shopUpgradeCard,
} from '../src/pve/RunMapGraph';

describe('S09 RunMapGraph & Intermission Economy', () => {
  it('generates identical 4-act branching trees for identical seeds', () => {
    const a = generateRunMap(123456, 3);
    const b = generateRunMap(123456, 3);
    expect(a).toEqual(b);
    expect(a.acts).toHaveLength(4);
    expect(a.hiddenFinaleUnlocked).toBe(false);
    expect(generateRunMap(123456, 6).hiddenFinaleUnlocked).toBe(true);
  });

  it('traverses Act 1 layers -> Boss -> Intermission -> Act 2 deterministically', () => {
    const g = generateRunMap(777, 0);
    const layer0 = availableNextNodes(g);
    expect(layer0.length).toBeGreaterThanOrEqual(2);
    const n0 = advanceMapNode(g, layer0[0].id)!;
    expect(n0.layer).toBe(0);

    const layer1 = availableNextNodes(g);
    const n1 = advanceMapNode(g, layer1[0].id)!;
    expect(n1.layer).toBe(1);

    const layer2 = availableNextNodes(g);
    const n2 = advanceMapNode(g, layer2[0].id)!;
    expect(n2.layer).toBe(2);

    const bossChoices = availableNextNodes(g);
    expect(bossChoices).toHaveLength(1);
    expect(bossChoices[0].kind).toBe('boss');
    advanceMapNode(g, bossChoices[0].id);

    const shopChoices = availableNextNodes(g);
    expect(shopChoices[0].kind).toBe('intermission');
    advanceMapNode(g, shopChoices[0].id);

    const act2Start = availableNextNodes(g);
    expect(act2Start[0].act).toBe(2);
    expect(act2Start[0].layer).toBe(0);
  });

  it('hands off to the next Act from a clean layer-0 entry after the intermission (no softlock)', () => {
    const g = generateRunMap(20260401, 0);
    for (let layer = 0; layer < 3; layer++) {
      const n = availableNextNodes(g).find((x) => x.layer === layer)!;
      expect(n).toBeTruthy();
      expect(advanceMapNode(g, n.id)).not.toBeNull();
    }
    expect(advanceMapNode(g, availableNextNodes(g)[0].id)!.kind).toBe('boss');
    const shop = availableNextNodes(g)[0];
    expect(shop.kind).toBe('intermission');
    // CampaignController.onReady(): mark the Act-1 shop cleared, then enter Act 2 from a clean entry pointer.
    expect(advanceMapNode(g, shop.id)).not.toBeNull();
    expect(shop.cleared).toBe(true);
    g.currentAct = 2;
    g.currentNodeId = null;
    const act2Layer0 = availableNextNodes(g);
    expect(act2Layer0.length).toBeGreaterThanOrEqual(2);
    expect(act2Layer0.every((n) => n.act === 2 && n.layer === 0)).toBe(true);
    const picked = advanceMapNode(g, act2Layer0[0].id)!;
    expect(picked.act).toBe(2);
    expect(g.currentAct).toBe(2);
    expect(g.currentNodeId).toBe(act2Layer0[0].id);
  });

  it('handles independent 2-player shards and all intermission shop costs accurately', () => {
    const eco = createRunEconomy(2, 500);
    awardShards(eco, 0, 200, 2);
    expect(eco.players[0].shards).toBe(700);
    expect(eco.players[0].overclockCores).toBe(2);
    expect(eco.players[1].shards).toBe(500); // player 2 untouched

    expect(shopRepair(eco, 0)).toEqual({ ok: true, cost: SHOP_COSTS.repair }); // 650
    expect(rerollCost(eco.players[0])).toBe(25);
    expect(shopReroll(eco, 0)).toEqual({ ok: true, cost: 25 }); // 625
    expect(rerollCost(eco.players[0])).toBe(40);
    expect(shopReroll(eco, 0)).toEqual({ ok: true, cost: 40 }); // 585

    expect(shopBuyCard(eco, 0, 'card_a')).toEqual({ ok: true, cost: 80 }); // 505
    expect(shopUpgradeCard(eco, 0, 'card_a')).toEqual({ ok: true, cost: 85 }); // 420 -> Mk.II
    expect(shopUpgradeCard(eco, 0, 'card_a')).toEqual({ ok: true, cost: 130 }); // 290 -> Mk.III
    expect(shopUpgradeCard(eco, 0, 'card_a')).toEqual({ ok: false, reason: 'max_tier' });

    expect(shopBuyRelic(eco, 0, 'relic_1')).toEqual({ ok: true, cost: 140 }); // 150
    expect(shopBuyConsumable(eco, 0, 'stim_1')).toEqual({ ok: true, cost: 70 }); // 80
    expect(shopPurgeCard(eco, 0, 'card_a')).toEqual({ ok: true, cost: 75 }); // 5
    expect(eco.players[0].shards).toBe(5);
    expect(eco.players[1].shards).toBe(500);
  });
});
