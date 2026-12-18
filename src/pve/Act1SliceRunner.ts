/**
 * Act1SliceRunner：Act 1 完整可玩循环控制器（S19）。
 * 串联：选机与规则玄核 -> Act 1 三层分支图（遭遇/精英/抉择/补给/黑市） -> Boss「镇岳·残剑」 -> 战间整备站。
 */
import * as THREE from 'three';
import { MECHS, type MechId } from '../config';
import { Battle, type Fighter } from '../battle';
import { emptyInput } from '../input';
import { Rng } from '../sim/Rng';
import type { RuleCardDef } from '../combat/rules/BuildRuleEngine';
import type { BossHudState } from '../ui/hud/BossHud';
import {
  ACT1_EVENTS,
  ACT1_RELICS,
  ACT1_RULE_CARDS,
  ACT1_RULE_CORES,
  rollAct1RewardCards,
  type Act1EventDef,
  type Act1RelicDef,
} from './Act1Content';
import {
  advanceMapNode,
  availableNextNodes,
  awardShards,
  createRunEconomy,
  generateRunMap,
  shopBuyCard,
  shopBuyConsumable,
  shopBuyRelic,
  shopPurgeCard,
  shopRepair,
  shopReroll,
  shopUpgradeCard,
  type PlayerEconomy,
  type RunEconomyState,
  type RunMapGraph,
  type RunMapNode,
  type ShopActionResult,
} from './RunMapGraph';
import { spawnAct1MinionWave, spawnCorruptedBladeElite, spawnZhenyueBoss, type Act1BossHandle } from './boss/Act1Encounter';

export type SliceStage = 'map' | 'combat' | 'event' | 'reward' | 'intermission' | 'victory' | 'defeat';

export interface Act1SliceOptions {
  mech?: MechId;
  coreId?: string;
  seed?: number;
  risk?: number;
  playerCount?: 1 | 2;
}

export class Act1SliceRunner {
  readonly mech: MechId;
  readonly seed: number;
  readonly risk: number;
  readonly graph: RunMapGraph;
  readonly economy: RunEconomyState;
  readonly core: RuleCardDef;

  stage: SliceStage = 'map';
  hpRatio = 1;
  activeNode: RunMapNode | null = null;
  activeEvent: Act1EventDef | null = null;
  rewardChoices: RuleCardDef[] = [];
  shopCards: RuleCardDef[] = [];
  shopRelic: Act1RelicDef | null = null;
  stepCount = 0;
  bossCleared = false;
  lastBossHud: BossHudState | null = null;

  constructor(opts: Act1SliceOptions = {}) {
    this.mech = opts.mech ?? 'blade';
    this.seed = ((opts.seed ?? 20260401) >>> 0) || 1;
    this.risk = opts.risk ?? 0;
    this.graph = generateRunMap(this.seed, this.risk);
    this.economy = createRunEconomy(opts.playerCount ?? 1, 140);
    this.core = ACT1_RULE_CORES.find((c) => c.id === opts.coreId) ?? ACT1_RULE_CORES[0];
    this.refreshShopStock(0);
  }

  get player0(): PlayerEconomy {
    return this.economy.players[0];
  }

  availableNodes(): RunMapNode[] {
    return availableNextNodes(this.graph);
  }

  private equipBuildToActor(battle: Battle, actor: Fighter, playerIdx = 0): void {
    const eco = this.economy.players[playerIdx] ?? this.player0;
    battle.rules.equip(actor.idx, this.core, 1);
    for (const owned of eco.cards) {
      const def = ACT1_RULE_CARDS.find((c) => c.id === owned.id);
      if (def) battle.rules.equip(actor.idx, def, owned.tier);
    }
    for (const relicId of eco.relics) {
      const relic = ACT1_RELICS.find((r) => r.id === relicId);
      if (relic) battle.rules.equip(actor.idx, relic.card, 1);
    }
  }

  selectNode(nodeId: string): RunMapNode | null {
    if (this.stage !== 'map') return null;
    const node = advanceMapNode(this.graph, nodeId);
    if (!node) return null;
    this.activeNode = node;
    this.stepCount++;

    if (node.kind === 'event') {
      const evIdx = (this.seed + this.stepCount) % ACT1_EVENTS.length;
      this.activeEvent = ACT1_EVENTS[evIdx];
      this.stage = 'event';
      return node;
    }

    if (node.kind === 'supply') {
      this.hpRatio = Math.min(1, this.hpRatio + 0.25);
      for (const p of this.economy.players) awardShards(this.economy, p.playerIdx, 65, 1);
      this.openRewardDraft();
      return node;
    }

    if (node.kind === 'black_market') {
      for (const p of this.economy.players) awardShards(this.economy, p.playerIdx, 40, 0);
      this.openRewardDraft();
      return node;
    }

    if (node.kind === 'treasure') {
      const p0 = this.player0;
      const relic = ACT1_RELICS.find((r) => !p0.relics.includes(r.id));
      if (relic) p0.relics.push(relic.id);
      for (const p of this.economy.players) awardShards(this.economy, p.playerIdx, 45, 0);
      this.openRewardDraft();
      return node;
    }

    if (node.kind === 'forge') {
      const up = this.player0.cards.find((c) => c.tier < 3);
      if (up) up.tier = (up.tier + 1) as 1 | 2 | 3;
      else awardShards(this.economy, 0, 95, 0);
      this.openRewardDraft();
      return node;
    }

    if (node.kind === 'intermission') {
      this.refreshShopStock(0);
      this.stage = 'intermission';
      return node;
    }

    // combat / elite / challenge / hidden_elite / boss
    this.stage = 'combat';
    return node;
  }

  chooseEvent(optionIdx: 0 | 1, playerIdx = 0): boolean {
    if (this.stage !== 'event' || !this.activeEvent) return false;
    const opt = this.activeEvent.options[optionIdx];
    if (!opt) return false;
    const p = this.economy.players[playerIdx] ?? this.player0;
    if (opt.shardsDelta < 0 && p.shards + opt.shardsDelta < 0) return false;
    p.shards = Math.max(0, p.shards + opt.shardsDelta);
    this.hpRatio = Math.max(0.1, Math.min(1, this.hpRatio + opt.hpRatioDelta));
    if (opt.grantRandomCard) {
      const choices = rollAct1RewardCards(this.mech, p.cards.map((c) => c.id), this.seed, this.stepCount);
      if (choices[0]) p.cards.push({ id: choices[0].id, tier: 1 });
    }
    if (opt.grantRelic) {
      const nextRelic = ACT1_RELICS.find((r) => !p.relics.includes(r.id));
      if (nextRelic) p.relics.push(nextRelic.id);
    }
    this.activeEvent = null;
    this.stage = 'map';
    return true;
  }

  /** Run deterministic combat simulation for the active combat/elite/boss node. */
  resolveActiveCombat(maxSeconds = 60): {
    won: boolean;
    ticks: number;
    battle: Battle;
    p1Hp: number;
    enemiesRemaining: number;
  } {
    const kind = this.activeNode?.kind ?? 'combat';
    const scene = new THREE.Scene();
    const battle = new Battle(scene, {
      p1: this.mech,
      p2: kind === 'boss' ? 'tank' : 'blade',
      mapId: 'dojo',
      mode: 'sandbox',
      seed: ((this.seed ^ Math.imul(this.stepCount + 1, 0x9e3779b1)) >>> 0) || 1,
      hooks: {
        sound: () => {},
        shake: () => {},
        damageNumber: () => {},
        flash: () => {},
      },
    });
    battle.frozen = false;

    const p1 = battle.actors[0];
    p1.x = -2;
    p1.z = 0;
    p1.hp = Math.max(1, Math.round(p1.maxHp * this.hpRatio));
    this.equipBuildToActor(battle, p1, 0);

    let bossHandle: Act1BossHandle | null = null;
    if (kind === 'boss') {
      bossHandle = spawnZhenyueBoss(battle, this.risk);
      bossHandle.boss.x = 2.5;
      bossHandle.boss.z = 0;
      spawnAct1MinionWave(battle, ['drone']);
    } else if (kind === 'elite') {
      battle.actors[1].hp = 1;
      battle.actors[1].alive = false;
      const elite = spawnCorruptedBladeElite(battle, this.risk);
      elite.x = 2.5;
      elite.z = 0;
      spawnAct1MinionWave(battle, ['drone']);
    } else {
      battle.actors[1].x = 2.5;
      battle.actors[1].z = 0;
      battle.actors[1].hp = Math.round(battle.actors[1].maxHp * 0.4);
      spawnAct1MinionWave(battle, ['drone', 'turret']);
    }

    const totalTicks = Math.round(maxSeconds / (1 / 60));
    const dt = 1 / 60;
    let ticks = 0;
    let parryTriggered = false;

    for (; ticks < totalTicks; ticks++) {
      const target = battle.primaryTargetOf(p1);
      if (!target) break;
      const dx = target.x - p1.x;
      const dz = target.z - p1.z;
      const dist = Math.hypot(dx, dz) || 1;
      const p1In = emptyInput();
      p1In.aimX = target.x;
      p1In.aimZ = target.z;
      p1In.aimY = target.y + 1;

      const isRanged = MECHS[this.mech].basic.type === 'ranged';
      const idealDist = isRanged ? 6.5 : 2.4;
      const fireRange = isRanged ? 12.0 : 3.6;

      const bossMove = bossHandle?.brain.currentMove;
      const bossTele = bossMove?.kind;
      const bossWindup = bossHandle?.brain.state === 'windup';
      const bossActive = bossHandle?.brain.state === 'active';
      const windupRem = bossMove && bossHandle ? bossMove.windup - bossHandle.brain.stateT : 99;
      const prepareParry = bossTele === 'parryable' && dist <= 6.0 && (bossWindup || bossActive);
      if (prepareParry && ((bossWindup && windupRem <= 0.12) || bossActive)) {
        p1In.guard = true;
        parryTriggered = true;
      } else {
        parryTriggered = false;
        void parryTriggered;
        if (bossWindup && (bossTele === 'unblockable' || bossTele === 'zone') && dist <= 5.5) {
          p1In.mx = -dx / dist;
          p1In.mz = -dz / dist;
          if (ticks % 18 === 0) p1In.dash = true;
        } else if (dist > idealDist) {
          p1In.mx = dx / dist;
          p1In.mz = dz / dist;
        } else if (isRanged && dist < 3.6) {
          p1In.mx = -dx / dist;
          p1In.mz = -dz / dist;
        }
        if (!prepareParry && bossHandle?.brazierZonesActive && p1.grounded && ticks % 30 === 0) {
          p1In.jump = true;
        }
        if (!prepareParry && dist <= fireRange) {
          p1In.basic = ticks % 6 !== 0;
          p1In.basicPress = ticks % 10 === 0;
          if (ticks % 45 === 0) p1In.q = true;
          if (ticks % 60 === 15) p1In.e = true;
          if (!bossWindup && ticks % 75 === 30) p1In.r = true;
          if (p1.od >= 100) p1In.overdrive = true;
        }
      }
      battle.setActorInput(p1.idx, p1In);

      let p2In = emptyInput();
      for (const e of battle.enemiesOf(p1)) {
        const eIn = emptyInput();
        const edx = p1.x - e.x;
        const edz = p1.z - e.z;
        const edist = Math.hypot(edx, edz) || 1;
        eIn.aimX = p1.x;
        eIn.aimZ = p1.z;
        if (edist > 3.0) {
          eIn.mx = (edx / edist) * 0.55;
          eIn.mz = (edz / edist) * 0.55;
        } else if (!e.boss && ticks % 55 === 0) {
          eIn.basic = true;
          eIn.basicPress = true;
        }
        if (e.idx === 1) p2In = eIn;
        battle.setActorInput(e.idx, eIn);
      }

      if (bossHandle) {
        const out = bossHandle.step(dt);
        if (bossHandle.brain.state === 'staggered') {
          bossHandle.boss.hp = Math.max(0, bossHandle.boss.hp - 1.2);
        }
        if (bossHandle.boss.hp <= 0) {
          bossHandle.boss.alive = false;
        }
        this.lastBossHud = {
          name: bossHandle.brain.def.name,
          hp: bossHandle.boss.hp,
          maxHp: bossHandle.boss.maxHp,
          posture: bossHandle.brain.posture,
          maxPosture: bossHandle.brain.maxPosture,
          phase: bossHandle.brain.phase >= 2 ? 2 : 1,
          staggered: out.state === 'staggered',
          telegraphKind: out.telegraph?.kind ?? null,
        };
      }

      battle.update(dt, p1In, p2In);
      if (!p1.alive) break;
      if (battle.enemiesOf(p1).length === 0) break;
    }

    const enemiesLeft = battle.enemiesOf(p1);
    const won = p1.alive && enemiesLeft.length === 0;
    if (!p1.alive) {
      this.hpRatio = 0;
      this.stage = 'defeat';
      return { won: false, ticks, battle, p1Hp: 0, enemiesRemaining: enemiesLeft.length };
    }

    this.hpRatio = Math.max(0.15, Math.min(1, p1.hp / Math.max(1, p1.maxHp)));
    const shardReward = kind === 'boss' ? 140 : kind === 'elite' ? 95 : 65;
    const coreReward = kind === 'boss' ? 2 : kind === 'elite' ? 1 : 0;
    for (const p of this.economy.players) {
      awardShards(this.economy, p.playerIdx, shardReward, coreReward);
    }

    if (kind === 'boss') {
      this.bossCleared = true;
      this.refreshShopStock(0);
      this.stage = 'intermission';
    } else {
      this.openRewardDraft();
    }
    return { won, ticks, battle, p1Hp: p1.hp, enemiesRemaining: enemiesLeft.length };
  }

  private openRewardDraft(): void {
    this.rewardChoices = rollAct1RewardCards(
      this.mech,
      this.player0.cards.map((c) => c.id),
      this.seed,
      this.stepCount,
    );
    this.stage = 'reward';
  }

  pickRewardCard(cardId: string, playerIdx = 0): boolean {
    if (this.stage !== 'reward') return false;
    const card = this.rewardChoices.find((c) => c.id === cardId);
    if (!card) return false;
    const p = this.economy.players[playerIdx] ?? this.player0;
    if (!p.cards.some((c) => c.id === card.id)) {
      p.cards.push({ id: card.id, tier: 1 });
    }
    this.rewardChoices = [];
    this.stage = 'map';
    return true;
  }

  refreshShopStock(playerIdx = 0): void {
    const p = this.economy.players[playerIdx] ?? this.player0;
    const rng = new Rng(((this.seed ^ Math.imul(p.rerollCount + this.stepCount + 1, 0xc2b2ae35)) >>> 0) || 1);
    this.shopCards = rollAct1RewardCards(
      this.mech,
      p.cards.map((c) => c.id),
      this.seed,
      this.stepCount + p.rerollCount + playerIdx * 17,
    );
    const availRelics = ACT1_RELICS.filter((r) => !p.relics.includes(r.id));
    this.shopRelic = availRelics.length > 0 ? availRelics[rng.int(availRelics.length)] : null;
  }

  performShopAction(
    action:
      | { type: 'repair' }
      | { type: 'reroll' }
      | { type: 'buyCard'; cardId: string }
      | { type: 'upgradeCard'; cardId: string }
      | { type: 'purgeCard'; cardId: string }
      | { type: 'buyRelic'; relicId: string }
      | { type: 'buyConsumable'; itemId: string },
    playerIdx = 0,
  ): ShopActionResult {
    switch (action.type) {
      case 'repair': {
        const res = shopRepair(this.economy, playerIdx);
        if (res.ok) this.hpRatio = Math.min(1, this.hpRatio + 0.35);
        return res;
      }
      case 'reroll': {
        const res = shopReroll(this.economy, playerIdx);
        if (res.ok) this.refreshShopStock(playerIdx);
        return res;
      }
      case 'buyCard':
        return shopBuyCard(this.economy, playerIdx, action.cardId);
      case 'upgradeCard':
        return shopUpgradeCard(this.economy, playerIdx, action.cardId);
      case 'purgeCard':
        return shopPurgeCard(this.economy, playerIdx, action.cardId);
      case 'buyRelic':
        return shopBuyRelic(this.economy, playerIdx, action.relicId);
      case 'buyConsumable':
        return shopBuyConsumable(this.economy, playerIdx, action.itemId);
    }
  }

  finishIntermission(): void {
    if (this.stage === 'intermission' && this.bossCleared) {
      this.stage = 'victory';
    }
  }
}
