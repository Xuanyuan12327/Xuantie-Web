/**
 * RunMapGraph：4 幕 × 3 层自选分支地图生成器 & 双人独立整备经济状态机（S09）。
 * 同种子 + 同天劫等级生成完全一致的 4 幕分支 DAG，并支持双人各自独立的星骸碎片与超频核心账本。
 */
import { Rng } from '../sim/Rng';
import type { RuleTier } from '../combat/rules/RuleEvents';

export type MapNodeKind =
  | 'combat'
  | 'elite'
  | 'event'
  | 'supply'
  | 'black_market'
  | 'treasure'
  | 'challenge'
  | 'forge'
  | 'hidden_elite'
  | 'boss'
  | 'intermission';

export interface RunMapNode {
  id: string;
  act: 1 | 2 | 3 | 4;
  layer: 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0..4 branching layers, 5 = boss, 6 = intermission
  lane: number;
  kind: MapNodeKind;
  nextIds: string[];
  cleared: boolean;
}

export interface RunActGraph {
  act: 1 | 2 | 3 | 4;
  nodes: RunMapNode[];
  bossNodeId: string;
  intermissionNodeId: string;
}

export interface RunMapGraph {
  seed: number;
  risk: number;
  hiddenFinaleUnlocked: boolean;
  acts: RunActGraph[];
  currentAct: 1 | 2 | 3 | 4;
  currentNodeId: string | null;
}

export const SHOP_COSTS = {
  repair: 50,
  rerollBase: 25,
  rerollStep: 15,
  upgradeMk2: 85,
  upgradeMk3: 130,
  buyCard: 80,
  buyRelic: 140,
  purgeCard: 75,
  buyConsumable: 70,
} as const;

export interface OwnedRuleCard {
  id: string;
  tier: RuleTier;
}

export interface PlayerEconomy {
  playerIdx: number;
  shards: number;
  overclockCores: number;
  rerollCount: number;
  cards: OwnedRuleCard[];
  relics: string[];
  consumables: string[];
}

export interface RunEconomyState {
  players: PlayerEconomy[];
}

const LAYER_POOLS: Record<0 | 1 | 2 | 3 | 4, MapNodeKind[]> = {
  0: ['combat', 'combat', 'event', 'supply'],
  1: ['combat', 'event', 'treasure', 'supply', 'elite'],
  2: ['elite', 'challenge', 'forge', 'event', 'black_market'],
  3: ['combat', 'treasure', 'forge', 'hidden_elite', 'event'],
  4: ['elite', 'forge', 'supply', 'black_market', 'challenge'],
};

const BRANCH_LAYERS = [0, 1, 2, 3, 4] as const;

export function generateRunMap(seed: number, risk = 0): RunMapGraph {
  const s = (seed >>> 0) || 1;
  const rng = new Rng(s);
  const acts: RunActGraph[] = [];

  for (const act of [1, 2, 3, 4] as const) {
    const nodes: RunMapNode[] = [];
    const layerNodes: RunMapNode[][] = [[], [], [], [], []];

    for (const layer of BRANCH_LAYERS) {
      const count = layer % 2 === 1 ? 3 : 2 + rng.int(2); // 2 or 3 nodes per layer
      const pool = LAYER_POOLS[layer];
      const anchorLane = rng.int(count);
      for (let lane = 0; lane < count; lane++) {
        let kind = pool[rng.int(pool.length)];
        // Seed-randomized anchor guarantee: avoids rigid lane-0 lockstep while keeping combat/elite pace crisp
        if (layer === 0 && lane === anchorLane) kind = 'combat';
        else if (layer === 2 && lane === anchorLane) kind = rng.next() < 0.5 ? 'elite' : 'challenge';
        const node: RunMapNode = {
          id: `a${act}_l${layer}_${lane}`,
          act,
          layer,
          lane,
          kind,
          nextIds: [],
          cleared: false,
        };
        layerNodes[layer].push(node);
        nodes.push(node);
      }
    }

    const bossNode: RunMapNode = {
      id: `a${act}_boss`,
      act,
      layer: 5,
      lane: 0,
      kind: 'boss',
      nextIds: [`a${act}_shop`],
      cleared: false,
    };
    const shopNode: RunMapNode = {
      id: `a${act}_shop`,
      act,
      layer: 6,
      lane: 0,
      kind: 'intermission',
      nextIds: act < 4 ? [`a${act + 1}_l0_0`] : [],
      cleared: false,
    };

    // Connect layer 0 -> 1 -> 2 -> 3 -> 4 -> boss deterministically without orphan nodes
    for (const l of [0, 1, 2, 3] as const) {
      const cur = layerNodes[l];
      const nxt = layerNodes[l + 1];
      for (let i = 0; i < cur.length; i++) {
        const primary = nxt[Math.min(nxt.length - 1, Math.floor((i * nxt.length) / cur.length))];
        cur[i].nextIds.push(primary.id);
        const altIdx = (i + 1) % nxt.length;
        if (!cur[i].nextIds.includes(nxt[altIdx].id) && rng.next() < 0.65) {
          cur[i].nextIds.push(nxt[altIdx].id);
        }
      }
      // Guarantee every node in next layer has >= 1 parent
      for (let ni = 0; ni < nxt.length; ni++) {
        const n = nxt[ni];
        if (!cur.some((p) => p.nextIds.includes(n.id))) {
          cur[Math.min(cur.length - 1, ni)].nextIds.push(n.id);
        }
      }
    }
    for (const n of layerNodes[4]) {
      n.nextIds.push(bossNode.id);
    }

    nodes.push(bossNode, shopNode);
    acts.push({
      act,
      nodes,
      bossNodeId: bossNode.id,
      intermissionNodeId: shopNode.id,
    });
  }

  return {
    seed: s,
    risk,
    hiddenFinaleUnlocked: risk >= 6,
    acts,
    currentAct: 1,
    currentNodeId: null,
  };
}

export function availableNextNodes(graph: RunMapGraph): RunMapNode[] {
  const actGraph = graph.acts[graph.currentAct - 1];
  if (!actGraph) return [];
  if (!graph.currentNodeId) {
    return actGraph.nodes.filter((n) => n.layer === 0);
  }
  const cur = actGraph.nodes.find((n) => n.id === graph.currentNodeId);
  if (!cur) return [];
  if (cur.kind === 'intermission' && graph.currentAct < 4) {
    return graph.acts[graph.currentAct].nodes.filter((n) => n.layer === 0);
  }
  return actGraph.nodes.filter((n) => cur.nextIds.includes(n.id));
}

export function advanceMapNode(graph: RunMapGraph, nodeId: string): RunMapNode | null {
  const choices = availableNextNodes(graph);
  const picked = choices.find((n) => n.id === nodeId);
  if (!picked) return null;
  picked.cleared = true;
  graph.currentAct = picked.act;
  graph.currentNodeId = picked.id;
  return picked;
}

// ---- Economy & Intermission Shop ----

export function createRunEconomy(playerCount: 1 | 2 = 1, initialShards = 120): RunEconomyState {
  const players: PlayerEconomy[] = [];
  for (let i = 0; i < playerCount; i++) {
    players.push({
      playerIdx: i,
      shards: initialShards,
      overclockCores: 0,
      rerollCount: 0,
      cards: [],
      relics: [],
      consumables: [],
    });
  }
  return { players };
}

export function rerollCost(p: PlayerEconomy): number {
  return SHOP_COSTS.rerollBase + SHOP_COSTS.rerollStep * p.rerollCount;
}

export function awardShards(eco: RunEconomyState, playerIdx: number, shards: number, cores = 0): void {
  const p = eco.players[playerIdx];
  if (!p) return;
  p.shards = Math.max(0, p.shards + Math.round(shards));
  p.overclockCores = Math.max(0, p.overclockCores + Math.round(cores));
}

export type ShopActionResult = { ok: true; cost: number } | { ok: false; reason: 'no_player' | 'insufficient_shards' | 'not_found' | 'max_tier' | 'duplicate' };

export function shopRepair(eco: RunEconomyState, playerIdx: number): ShopActionResult {
  const p = eco.players[playerIdx];
  if (!p) return { ok: false, reason: 'no_player' };
  if (p.shards < SHOP_COSTS.repair) return { ok: false, reason: 'insufficient_shards' };
  p.shards -= SHOP_COSTS.repair;
  return { ok: true, cost: SHOP_COSTS.repair };
}

export function shopReroll(eco: RunEconomyState, playerIdx: number): ShopActionResult {
  const p = eco.players[playerIdx];
  if (!p) return { ok: false, reason: 'no_player' };
  const cost = rerollCost(p);
  if (p.shards < cost) return { ok: false, reason: 'insufficient_shards' };
  p.shards -= cost;
  p.rerollCount++;
  return { ok: true, cost };
}

export function shopBuyCard(eco: RunEconomyState, playerIdx: number, cardId: string): ShopActionResult {
  const p = eco.players[playerIdx];
  if (!p) return { ok: false, reason: 'no_player' };
  if (p.shards < SHOP_COSTS.buyCard) return { ok: false, reason: 'insufficient_shards' };
  if (p.cards.some((c) => c.id === cardId)) return { ok: false, reason: 'duplicate' };
  p.shards -= SHOP_COSTS.buyCard;
  p.cards.push({ id: cardId, tier: 1 });
  return { ok: true, cost: SHOP_COSTS.buyCard };
}

export function shopUpgradeCard(eco: RunEconomyState, playerIdx: number, cardId: string): ShopActionResult {
  const p = eco.players[playerIdx];
  if (!p) return { ok: false, reason: 'no_player' };
  const card = p.cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: 'not_found' };
  if (card.tier >= 3) return { ok: false, reason: 'max_tier' };
  const cost = card.tier === 1 ? SHOP_COSTS.upgradeMk2 : SHOP_COSTS.upgradeMk3;
  if (p.shards < cost) return { ok: false, reason: 'insufficient_shards' };
  p.shards -= cost;
  card.tier = (card.tier + 1) as RuleTier;
  return { ok: true, cost };
}

export function shopBuyRelic(eco: RunEconomyState, playerIdx: number, relicId: string): ShopActionResult {
  const p = eco.players[playerIdx];
  if (!p) return { ok: false, reason: 'no_player' };
  if (p.shards < SHOP_COSTS.buyRelic) return { ok: false, reason: 'insufficient_shards' };
  if (p.relics.includes(relicId)) return { ok: false, reason: 'duplicate' };
  p.shards -= SHOP_COSTS.buyRelic;
  p.relics.push(relicId);
  return { ok: true, cost: SHOP_COSTS.buyRelic };
}

export function shopPurgeCard(eco: RunEconomyState, playerIdx: number, cardId: string): ShopActionResult {
  const p = eco.players[playerIdx];
  if (!p) return { ok: false, reason: 'no_player' };
  const idx = p.cards.findIndex((c) => c.id === cardId);
  if (idx < 0) return { ok: false, reason: 'not_found' };
  if (p.shards < SHOP_COSTS.purgeCard) return { ok: false, reason: 'insufficient_shards' };
  p.shards -= SHOP_COSTS.purgeCard;
  p.cards.splice(idx, 1);
  return { ok: true, cost: SHOP_COSTS.purgeCard };
}

export function shopBuyConsumable(eco: RunEconomyState, playerIdx: number, itemId: string): ShopActionResult {
  const p = eco.players[playerIdx];
  if (!p) return { ok: false, reason: 'no_player' };
  if (p.shards < SHOP_COSTS.buyConsumable) return { ok: false, reason: 'insufficient_shards' };
  p.shards -= SHOP_COSTS.buyConsumable;
  p.consumables.push(itemId);
  return { ok: true, cost: SHOP_COSTS.buyConsumable };
}
