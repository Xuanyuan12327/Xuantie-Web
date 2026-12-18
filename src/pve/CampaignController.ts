/**
 * CampaignController：真实玩家手操四幕肉鸽 / Risk 6 终幕 / Boss Rush / 每日种子全局编排器（v3.0）。
 * 不包含任何 bot 代打逻辑：战斗全程由 main.ts 的玩家 InputManager + 相机控制器驱动。
 */
import * as THREE from 'three';
import type { MapId, MechId } from '../config';
import type { Battle } from '../battle';
import type { RuleCardDef } from '../combat/rules/BuildRuleEngine';
import { meta } from '../meta/Store';
import { audio } from '../audio';
import { trackAnalytic } from '../sim/Analytics';
import type { MountedScreenHandle } from '../ui/core/MountRoot';
import { mountHeatPactModal } from '../ui/pve/HeatPactModal';
import { mountRunMapScreen } from '../ui/pve/RunMapScreen';
import { mountEventChoiceScreen } from '../ui/pve/EventChoiceScreen';
import { mountCardRewardScreen } from '../ui/pve/CardRewardScreen';
import { mountIntermissionScreen } from '../ui/pve/IntermissionScreen';
import { mountBossHud, type BossHudState } from '../ui/hud/BossHud';
import { mountEndingScreen } from '../ui/pve/EndingScreen';
import { mountBossDialogueOverlay } from '../ui/narrative/BossDialogueOverlay';
import { applyMechSkinPreset } from '../art/mechs/SkinPresets';
import type { MinionKind } from '../art/mechs/builders/Minions';
import type { DemoGate } from '../platform/DemoConfig';
import type { SteamworksClient } from '../platform/SteamworksClient';
import { BOSS_DIALOGUES, NORMAL_ENDING_CG_FRAMES, TRUE_ENDING_CG_FRAMES } from '../narrative/StoryContent';
import {
  advanceMapNode,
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
  type RunEconomyState,
  type RunMapGraph,
  type RunMapNode,
} from './RunMapGraph';
import {
  EVENT_CATALOG,
  RELIC_CATALOG,
  rollCatalogRewards,
  RULE_CARDS,
  RULE_CORES,
  type CatalogEventDef,
  type CatalogRelicDef,
  type CatalogRuleCardDef,
} from './BuildCatalog';
import { computeHeatRisk, type HeatPactSummary } from './HeatPact';
import {
  BossRushRunner,
  buildLeaderboardSubmission,
  DailySeedRunner,
} from './EndgameModes';
import { MinionAffixCoordinator } from './MinionAffixes';
import { spawnAct1MinionWave } from './boss/Act1Encounter';
import {
  CAMPAIGN_BOSS_ORDER,
  CORRUPTED_ELITE_POOL,
  spawnCampaignBoss,
  type CampaignBossHandle,
} from './boss/CampaignEncounters';
import type { BossId } from './boss/BossDefs';

export type CampaignPlayMode = 'campaign' | 'boss_rush' | 'daily';

export type CampaignPhase =
  | 'idle'
  | 'heat_pact'
  | 'map'
  | 'event'
  | 'combat'
  | 'reward'
  | 'intermission'
  | 'ending';

export interface LaunchCampaignBattleSpec {
  mapId: MapId;
  mech: MechId;
  risk: number;
  seed: number;
  isFinale: boolean;
}

export interface CampaignHostBridge {
  launchCampaignBattle(spec: LaunchCampaignBattleSpec): void;
  setBattlePaused(paused: boolean): void;
  toast(msg: string): void;
  onReturnToTitle(): void;
  onProfileChanged(): void;
}

const ACT_MAP_ID: Record<number, MapId> = {
  1: 'dojo',
  2: 'deepsea',
  3: 'cyber',
  4: 'lava',
};

const ACT_MAIN_BOSS: Record<number, BossId> = {
  1: 'zhenyue_remnant',
  2: 'yuantong_deep',
  3: 'lingshu_phantom',
  4: 'taixu_colossus',
};

const ALL_MINION_KINDS: readonly MinionKind[] = ['drone', 'turret', 'trooper', 'shield_heavy', 'caster'];

export class CampaignController {
  playMode: CampaignPlayMode = 'campaign';
  phase: CampaignPhase = 'idle';
  mech: MechId = 'blade';
  seed = 20260401;
  core: RuleCardDef = RULE_CORES[0];
  equippedSkinId = 'skin_blade_obsidian';

  selectedHeatIds: string[] = [];
  heat: HeatPactSummary = computeHeatRisk([]);
  graph: RunMapGraph = generateRunMap(this.seed, 0);
  economy: RunEconomyState = createRunEconomy(1, 140);
  hpRatio = 1;
  runStartMs = 0;
  totalParries = 0;
  stepCount = 0;
  activeNode: RunMapNode | null = null;
  activeEvent: CatalogEventDef | null = null;
  rewardChoices: CatalogRuleCardDef[] = [];
  shopCards: CatalogRuleCardDef[] = [];
  shopRelic: CatalogRelicDef | null = null;

  bossRush: BossRushRunner | null = null;
  dailyRunner: DailySeedRunner | null = null;
  activeBossId: BossId | null = null;
  activeBossHandle: CampaignBossHandle | null = null;
  affixCoord: MinionAffixCoordinator | null = null;
  seenBossDialogues = new Set<string>();
  lastBossHudState: BossHudState | null = null;
  private lastTelegraphMoveId = '';
  private encounterElapsedSec = 0;
  private encounterHitsTaken = 0;
  private lastPlayerHp = 0;
  private encounterSettled = false;

  private activeOverlay: MountedScreenHandle | null = null;
  private bossHudHandle: MountedScreenHandle | null = null;
  private dialogueHandle: MountedScreenHandle | null = null;

  constructor(
    private readonly host: CampaignHostBridge,
    private readonly demoGate: DemoGate,
    private readonly steam: SteamworksClient,
  ) {}

  isInRun(): boolean {
    return this.phase !== 'idle';
  }

  isInCombat(): boolean {
    return this.phase === 'combat';
  }

  hasBlockingOverlay(): boolean {
    return (
      this.phase === 'heat_pact' ||
      this.phase === 'map' ||
      this.phase === 'event' ||
      this.phase === 'reward' ||
      this.phase === 'intermission' ||
      this.phase === 'ending' ||
      this.dialogueHandle !== null
    );
  }

  isFinaleActive(): boolean {
    return this.activeBossId === 'primordial_xuantie';
  }

  private clearScreens(): void {
    this.activeOverlay?.unmount();
    this.activeOverlay = null;
    this.bossHudHandle?.unmount();
    this.bossHudHandle = null;
    this.dialogueHandle?.unmount();
    this.dialogueHandle = null;
  }

  abortToIdle(): void {
    this.clearScreens();
    this.phase = 'idle';
    this.activeBossHandle = null;
    this.affixCoord = null;
    this.activeBossId = null;
  }

  startCampaignFlow(
    mech: MechId,
    mode: CampaignPlayMode = 'campaign',
    coreId = 'core_striker',
    seed = ((Date.now() ^ 0x5f3759df) >>> 0) || 1,
  ): void {
    if (!this.demoGate.canPickMech(mech)) {
      this.host.toast('试玩版仅开放 赤刃 / 雷炮 / 铁壁');
      return;
    }
    this.clearScreens();
    this.playMode = mode;
    this.mech = mech;
    this.core = RULE_CORES.find((c) => c.id === coreId) ?? RULE_CORES[0];
    this.seed = seed;
    this.hpRatio = 1;
    this.totalParries = 0;
    this.stepCount = 0;
    this.activeNode = null;
    this.activeEvent = null;
    this.activeBossId = null;
    this.activeBossHandle = null;
    this.affixCoord = null;
    this.runStartMs = Date.now();
    this.economy = createRunEconomy(1, 140);
    this.bossRush = null;
    this.dailyRunner = null;

    if (mode === 'boss_rush') {
      const risk = this.demoGate.isDemo ? 0 : 2;
      this.heat = computeHeatRisk([]);
      this.bossRush = new BossRushRunner(mech, risk);
      // Demo Boss Rush also runs the real boss chain (ended early by demoGate after 2 clears).
      this.launchNextBossRushEncounter();
      return;
    }

    if (mode === 'daily') {
      this.dailyRunner = new DailySeedRunner();
      this.seed = this.dailyRunner.state.seed;
      this.selectedHeatIds = [...this.dailyRunner.state.presetModifierIds];
      this.heat = computeHeatRisk(this.selectedHeatIds);
      this.graph = this.dailyRunner.state.graph;
      this.openRunMap();
      return;
    }

    // Standard campaign: start at Heat Pact selector when Demo allows or normal clear >= 0
    this.selectedHeatIds = [];
    this.heat = computeHeatRisk([]);
    this.openHeatPactModal();
  }

  private openHeatPactModal(): void {
    this.clearScreens();
    this.phase = 'heat_pact';
    this.activeOverlay = mountHeatPactModal({
      selectedIds: this.selectedHeatIds,
      onToggle: (id) => {
        const idx = this.selectedHeatIds.indexOf(id);
        if (idx >= 0) this.selectedHeatIds.splice(idx, 1);
        else this.selectedHeatIds.push(id);
        const next = computeHeatRisk(this.selectedHeatIds);
        if (!this.demoGate.canSelectRisk(next.riskLevel)) {
          this.selectedHeatIds.pop();
          this.host.toast('试玩版最高开放天劫 1 阶');
        }
        this.heat = computeHeatRisk(this.selectedHeatIds);
        this.activeOverlay?.rerender();
      },
      onConfirm: (risk) => {
        this.heat = computeHeatRisk(this.selectedHeatIds);
        this.graph = generateRunMap(this.seed, risk);
        this.openRunMap();
      },
    });
  }

  private openRunMap(): void {
    this.clearScreens();
    this.phase = 'map';
    this.activeOverlay = mountRunMapScreen({
      graph: this.graph,
      shards: this.economy.players[0].shards,
      hpRatio: this.hpRatio,
      onSelectNode: (nodeId) => this.handleNodePick(nodeId),
    });
  }

  private handleNodePick(nodeId: string): void {
    const node = advanceMapNode(this.graph, nodeId);
    if (!node) return;
    this.activeNode = node;
    this.stepCount++;

    if (node.kind === 'event') {
      const evIdx = (this.seed + this.stepCount) % EVENT_CATALOG.length;
      this.activeEvent = EVENT_CATALOG[evIdx];
      this.openEventChoice();
      return;
    }

    if (node.kind === 'supply') {
      const p0 = this.economy.players[0];
      awardShards(this.economy, 0, 65, 1);
      if (!this.heat.selectedIds.includes('hp_no_supply')) {
        this.hpRatio = Math.min(1, this.hpRatio + 0.25);
      }
      void p0;
      this.openCardReward();
      return;
    }

    if (node.kind === 'black_market') {
      awardShards(this.economy, 0, 40, 0);
      this.openCardReward();
      return;
    }

    if (node.kind === 'intermission') {
      this.openIntermission(false);
      return;
    }

    // Combat / Elite / Boss -> launch real 3D player battle!
    const act = this.graph.currentAct;
    const mapId = ACT_MAP_ID[act] ?? 'dojo';
    let bossId: BossId | null = null;
    if (node.kind === 'boss') {
      bossId = act === 4 && this.heat.hiddenFinaleUnlocked ? 'primordial_xuantie' : ACT_MAIN_BOSS[act];
    } else if (node.kind === 'elite') {
      bossId = CORRUPTED_ELITE_POOL[(this.seed + act + this.stepCount) % CORRUPTED_ELITE_POOL.length];
    }
    this.activeBossId = bossId;
    this.phase = 'combat';
    this.clearScreens();
    this.host.launchCampaignBattle({
      mapId,
      mech: this.mech,
      risk: this.heat.riskLevel,
      seed: ((this.seed ^ Math.imul(this.stepCount + 1, 0x9e3779b1)) >>> 0) || 1,
      isFinale: bossId === 'primordial_xuantie',
    });
  }

  private launchNextBossRushEncounter(): void {
    if (!this.bossRush) return;
    const bossId = this.bossRush.currentBossId();
    if (!bossId) return;
    this.activeBossId = bossId;
    const mapId: MapId =
      bossId === 'yuantong_deep' ? 'deepsea'
        : bossId === 'lingshu_phantom' ? 'cyber'
          : bossId === 'taixu_colossus' || bossId === 'primordial_xuantie' ? 'lava'
            : 'dojo';
    this.phase = 'combat';
    this.clearScreens();
    this.host.launchCampaignBattle({
      mapId,
      mech: this.mech,
      risk: this.bossRush.risk,
      seed: ((this.seed ^ Math.imul(this.bossRush.currentIndex + 1, 0x85ebca6b)) >>> 0) || 1,
      isFinale: bossId === 'primordial_xuantie',
    });
  }

  /** Called from main.ts immediately after `new Battle(...)` builds the scene & actors. */
  onBattleCreated(battle: Battle): void {
    if (!this.isInCombat()) return;
    this.encounterElapsedSec = 0;
    this.encounterHitsTaken = 0;
    this.encounterSettled = false;
    this.lastTelegraphMoveId = '';

    const p1 = battle.actors[0];
    p1.hp = Math.max(1, Math.round(p1.maxHp * this.hpRatio));
    const armorLv = meta.p.armory.talents.emergency_armor ?? 0;
    if (armorLv > 0) p1.hp = Math.min(p1.maxHp, p1.hp + armorLv * 15);
    this.lastPlayerHp = p1.hp;

    // Equip BuildRuleEngine core + picked rule cards + relics onto real player fighter!
    battle.rules.equip(p1.idx, this.core, 1);
    for (const owned of this.economy.players[0].cards) {
      const def = RULE_CARDS.find((c) => c.id === owned.id);
      if (def) battle.rules.equip(p1.idx, def, owned.tier);
    }
    for (const relicId of this.economy.players[0].relics) {
      const relic = RELIC_CATALOG.find((r) => r.id === relicId);
      if (relic) battle.rules.equip(p1.idx, relic.card, 1);
    }

    // Apply equipped visual skin preset onto player rig
    applyMechSkinPreset(p1.rig.group as unknown as THREE.Object3D, this.equippedSkinId);

    const nodeKind = this.activeNode?.kind ?? (this.bossRush ? 'boss' : 'combat');
    this.activeBossHandle = null;
    this.affixCoord = null;

    if (this.activeBossId && (nodeKind === 'boss' || nodeKind === 'elite' || this.bossRush)) {
      this.activeBossHandle = spawnCampaignBoss(battle, this.activeBossId, this.heat.riskLevel, {
        hpScale: this.heat.hpMul,
        postureScale: this.heat.postureMul,
      });
      if (nodeKind === 'boss') {
        spawnAct1MinionWave(battle, ['drone']);
      } else if (this.heat.twinElites) {
        spawnAct1MinionWave(battle, ['shield_heavy', 'caster']);
      }
      audio.setBgmTrack(this.activeBossId === 'primordial_xuantie' ? 'boss_primordial' : 'boss_zhenyue');
      audio.playVoiceCue('boss_entrance');

      this.lastBossHudState = {
        name: this.activeBossHandle.brain.def.name,
        hp: this.activeBossHandle.boss.hp,
        maxHp: this.activeBossHandle.boss.maxHp,
        posture: this.activeBossHandle.brain.posture,
        maxPosture: this.activeBossHandle.brain.maxPosture,
        phase: 1,
        staggered: false,
        telegraphKind: null,
      };
      this.bossHudHandle = mountBossHud(() => this.lastBossHudState!);

      // Pre-fight boss dialogue bubble with auto-skip for seen bosses.
      // Never mount the overlay when the boss was already seen this session: the overlay's
      // synchronous onComplete would otherwise leave a stale non-null handle that blocks combat forever.
      const lines = BOSS_DIALOGUES[this.activeBossId];
      if (lines && lines.length > 0 && !this.bossRush && !this.seenBossDialogues.has(this.activeBossId)) {
        this.host.setBattlePaused(true);
        this.dialogueHandle = mountBossDialogueOverlay({
          bossId: this.activeBossId,
          lines,
          seenBosses: this.seenBossDialogues,
          autoSkipSeen: true,
          onComplete: () => {
            this.dialogueHandle?.unmount();
            this.dialogueHandle = null;
            this.host.setBattlePaused(false);
          },
        });
      }
    } else {
      // Combat node: replace generic duel dummy with real multi-archetype low-poly minion pack + cooperative affixes
      battle.actors[1].hp = 1;
      battle.actors[1].alive = false;
      battle.actors[1].rig.group.visible = false;
      const offset = (this.stepCount + this.seed) % ALL_MINION_KINDS.length;
      const pack: MinionKind[] = [
        ALL_MINION_KINDS[offset],
        ALL_MINION_KINDS[(offset + 1) % ALL_MINION_KINDS.length],
        ALL_MINION_KINDS[(offset + 2) % ALL_MINION_KINDS.length],
      ];
      const wave = spawnAct1MinionWave(battle, pack);
      const coord = new MinionAffixCoordinator();
      wave.actors.forEach((m, i) => {
        if (i === 0) coord.register(m.idx, ['shield_link']);
        else if (i === 1) coord.register(m.idx, ['suppressing_focus']);
        else coord.register(m.idx, ['blink_support', 'death_detonate']);
      });
      this.affixCoord = coord;
      audio.setBgmTrack(`act${this.graph.currentAct}_${ACT_MAP_ID[this.graph.currentAct] ?? 'dojo'}`);
    }
  }

  /** Stepped once per real simulation frame while player operates P1 manually. */
  stepActiveBattle(dt: number, battle: Battle): void {
    if (!this.isInCombat() || this.encounterSettled || battle.frozen) return;
    this.encounterElapsedSec += dt;

    const p1 = battle.actors[0];
    if (p1.hp < this.lastPlayerHp) this.encounterHitsTaken++;
    this.lastPlayerHp = p1.hp;

    if (this.activeBossHandle) {
      const out = this.activeBossHandle.step(dt);
      const moveId = out.activeMove?.id ?? '';
      if (out.state === 'windup' && out.telegraph && moveId !== this.lastTelegraphMoveId) {
        this.lastTelegraphMoveId = moveId;
        if (out.telegraph.kind === 'parryable') {
          audio.play('parryCue');
          audio.duckMusic(0.45, 0.35);
        } else {
          audio.play('hazardCue');
          audio.duckMusic(0.4, 0.45);
        }
      } else if (out.state !== 'windup') {
        this.lastTelegraphMoveId = '';
      }

      if (out.phaseChangedTo && out.phaseChangedTo >= 2) {
        this.host.toast(`${this.activeBossHandle.brain.def.name} · Phase ${out.phaseChangedTo}!`);
      }

      this.lastBossHudState = {
        name: this.activeBossHandle.brain.def.name,
        hp: this.activeBossHandle.boss.hp,
        maxHp: this.activeBossHandle.boss.maxHp,
        posture: this.activeBossHandle.brain.posture,
        maxPosture: this.activeBossHandle.brain.maxPosture,
        phase: this.activeBossHandle.brain.phase >= 2 ? 2 : 1,
        staggered: out.state === 'staggered',
        telegraphKind: out.telegraph?.kind ?? null,
      };
      this.bossHudHandle?.rerender();
    }

    if (this.affixCoord) {
      this.affixCoord.step(dt, battle.enemiesOf(p1), [p1]);
    }

    if (!p1.alive) {
      this.encounterSettled = true;
      this.hpRatio = 0;
      this.bossHudHandle?.unmount();
      this.bossHudHandle = null;
      this.host.toast('机体失能 · 本局试炼结束');
      this.abortToIdle();
      this.host.onReturnToTitle();
      return;
    }

    if (battle.enemiesOf(p1).length === 0) {
      this.encounterSettled = true;
      this.totalParries += p1.parries;
      this.hpRatio = Math.max(0.2, Math.min(1, p1.hp / Math.max(1, p1.maxHp)));
      battle.notifyWaveCleared(p1.idx);
      this.handleEncounterVictory(battle);
    }
  }

  private handleEncounterVictory(battle: Battle): void {
    this.bossHudHandle?.unmount();
    this.bossHudHandle = null;

    if (this.activeBossId) {
      meta.recordCodexEntry('boss', this.activeBossId);
      void this.steam.unlockAchievement('ACH_KILL_ZHENYUE');
    }

    if (this.bossRush) {
      const clearMs = Math.max(45_000, Math.round(this.encounterElapsedSec * 1000));
      const res = this.bossRush.recordEncounterClear(
        clearMs,
        this.encounterHitsTaken,
        battle.actors[0].parries,
        battle.stateHash(),
      );
      if (this.demoGate.isDemo && this.bossRush.bossesDefeated >= 2) {
        this.host.toast('Demo Boss Rush 通关!');
        this.openEnding('normal');
        return;
      }
      if (res) {
        const sub = buildLeaderboardSubmission('boss_rush_v1', res);
        void this.steam.uploadLeaderboard(sub);
        void this.steam.unlockAchievement('ACH_BOSS_RUSH_CLEAR');
        this.host.toast(`Boss Rush 通关 · 评级 ${res.grade}!`);
        this.openEnding('normal');
      } else {
        this.launchNextBossRushEncounter();
      }
      return;
    }

    const kind = this.activeNode?.kind ?? 'combat';
    const rewardShards = kind === 'boss' ? 140 : kind === 'elite' ? 95 : 65;
    awardShards(this.economy, 0, rewardShards, kind === 'boss' ? 2 : kind === 'elite' ? 1 : 0);
    trackAnalytic('pve_wave', { act: this.graph.currentAct, kind });

    if (kind === 'boss') {
      if (this.graph.currentAct === 1) void this.steam.unlockAchievement('ACH_ACT1_CLEAR');
      const isFinalClear =
        this.activeBossId === 'primordial_xuantie' ||
        (this.graph.currentAct === 4 && !this.heat.hiddenFinaleUnlocked) ||
        !this.demoGate.canEnterAct(this.graph.currentAct + 1);

      if (this.demoGate.isDemo && this.graph.currentAct === 1) {
        this.host.toast('Demo 第 1 幕通关 · 存档可无损继承至 1.0!');
        this.openIntermission(true);
        return;
      }
      if (isFinalClear && this.graph.currentAct >= 4) {
        this.openEnding(this.activeBossId === 'primordial_xuantie' ? 'true' : 'normal');
        return;
      }
      this.openIntermission(false);
    } else {
      this.openCardReward();
    }
  }

  private openEventChoice(): void {
    if (!this.activeEvent) { this.openRunMap(); return; }
    this.clearScreens();
    this.phase = 'event';
    this.activeOverlay = mountEventChoiceScreen({
      event: this.activeEvent,
      onChoose: (idx) => {
        const opt = this.activeEvent?.options[idx];
        const p0 = this.economy.players[0];
        if (!opt) { this.openRunMap(); return; }
        if (opt.shardsDelta < 0 && p0.shards + opt.shardsDelta < 0) {
          this.host.toast('星骸碎片不足');
          return;
        }
        p0.shards = Math.max(0, p0.shards + opt.shardsDelta);
        this.hpRatio = Math.max(0.15, Math.min(1, this.hpRatio + opt.hpRatioDelta));
        if (opt.grantRandomCard) {
          const rolled = rollCatalogRewards(this.mech, p0.cards.map((c) => c.id), this.seed, this.stepCount, 1);
          if (rolled[0]) {
            p0.cards.push({ id: rolled[0].id, tier: 1 });
            meta.recordCodexEntry('card', rolled[0].id);
          }
        }
        if (opt.grantRelic) {
          const rel = RELIC_CATALOG.find((r) => !p0.relics.includes(r.id));
          if (rel) {
            p0.relics.push(rel.id);
            meta.recordCodexEntry('relic', rel.id);
          }
        }
        this.activeEvent = null;
        this.openRunMap();
      },
    });
  }

  private openCardReward(): void {
    this.clearScreens();
    this.phase = 'reward';
    const ownedIds = this.economy.players[0].cards.map((c) => c.id);
    this.rewardChoices = rollCatalogRewards(this.mech, ownedIds, this.seed, this.stepCount, 3);
    this.activeOverlay = mountCardRewardScreen({
      choices: this.rewardChoices,
      onPick: (cardId) => {
        const p0 = this.economy.players[0];
        if (!p0.cards.some((c) => c.id === cardId)) {
          p0.cards.push({ id: cardId, tier: 1 });
          meta.recordCodexEntry('card', cardId);
        }
        this.host.onProfileChanged();
        this.openRunMap();
      },
      onSkip: () => {
        awardShards(this.economy, 0, 30, 0);
        this.openRunMap();
      },
    });
  }

  private refreshShopStock(): void {
    const p0 = this.economy.players[0];
    this.shopCards = rollCatalogRewards(this.mech, p0.cards.map((c) => c.id), this.seed, this.stepCount + p0.rerollCount, 3);
    this.shopRelic = RELIC_CATALOG.find((r) => !p0.relics.includes(r.id)) ?? null;
  }

  private openIntermission(endIntoFinaleAfterReady: boolean): void {
    this.clearScreens();
    this.phase = 'intermission';
    this.refreshShopStock();
    this.activeOverlay = mountIntermissionScreen({
      act: this.graph.currentAct,
      player: this.economy.players[0],
      shopCards: this.shopCards,
      shopRelic: this.shopRelic,
      onRepair: () => {
        if (shopRepair(this.economy, 0).ok) {
          this.hpRatio = Math.min(1, this.hpRatio + this.heat.intermissionHealRatio);
          this.activeOverlay?.rerender();
        }
      },
      onReroll: () => {
        if (shopReroll(this.economy, 0).ok) {
          this.refreshShopStock();
          this.openIntermission(endIntoFinaleAfterReady);
        }
      },
      onBuyCard: (id) => {
        if (shopBuyCard(this.economy, 0, id).ok) {
          meta.recordCodexEntry('card', id);
          this.activeOverlay?.rerender();
        }
      },
      onUpgradeCard: (id) => {
        if (shopUpgradeCard(this.economy, 0, id).ok) this.activeOverlay?.rerender();
      },
      onPurgeCard: (id) => {
        if (shopPurgeCard(this.economy, 0, id).ok) this.activeOverlay?.rerender();
      },
      onBuyRelic: (id) => {
        if (shopBuyRelic(this.economy, 0, id).ok) {
          meta.recordCodexEntry('relic', id);
          this.activeOverlay?.rerender();
        }
      },
      onBuyConsumable: (id) => {
        if (shopBuyConsumable(this.economy, 0, id).ok) this.activeOverlay?.rerender();
      },
      onReady: () => {
        if (endIntoFinaleAfterReady) {
          this.openEnding('normal');
          return;
        }
        // Advance into next Act's shop/map transition
        const nextAct = (this.graph.currentAct + 1) as 1 | 2 | 3 | 4;
        if (nextAct <= 4 && this.demoGate.canEnterAct(nextAct)) {
          const shopNode = this.graph.acts[this.graph.currentAct - 1]?.intermissionNodeId;
          if (shopNode) advanceMapNode(this.graph, shopNode);
          // Entering a new Act starts from its layer-0 nodes: clear the previous Act's node pointer,
          // otherwise availableNextNodes() cannot resolve the old intermission id inside the new Act graph
          // and the run map would open with zero selectable nodes (softlock).
          this.graph.currentAct = nextAct;
          this.graph.currentNodeId = null;
          this.openRunMap();
        } else {
          this.openEnding(this.heat.hiddenFinaleUnlocked ? 'true' : 'normal');
        }
      },
    });
  }

  private openEnding(endingType: 'normal' | 'true'): void {
    this.clearScreens();
    this.phase = 'ending';
    meta.recordCodexEntry('ending', endingType);
    if (endingType === 'true') {
      void this.steam.unlockAchievement('ACH_TRUE_FINALE');
      meta.unlockHonor('honor_risk6_true');
    } else {
      meta.unlockHonor('honor_normal_clear');
    }
    if (this.dailyRunner) {
      this.dailyRunner.submitDailyAttempt(
        Math.max(25_000, Date.now() - this.runStartMs),
        this.totalParries,
        this.encounterHitsTaken,
        this.mech,
        this.seed,
      );
      void this.steam.unlockAchievement('ACH_DAILY_SEED');
    }
    void NORMAL_ENDING_CG_FRAMES;
    void TRUE_ENDING_CG_FRAMES;
    this.host.onProfileChanged();

    this.activeOverlay = mountEndingScreen({
      summary: {
        endingType,
        mech: this.mech,
        coreId: this.core.id,
        risk: this.heat.riskLevel,
        clearSec: Math.max(1, (Date.now() - this.runStartMs) / 1000),
        parries: this.totalParries,
        cardIds: this.economy.players[0].cards.map((c) => c.id),
        relicIds: [...this.economy.players[0].relics],
      },
      onExportShare: () => {
        this.host.toast('已导出本局战绩分享卡摘要');
      },
      onReturnHome: () => {
        this.abortToIdle();
        this.host.onReturnToTitle();
      },
    });
  }
}

export { CAMPAIGN_BOSS_ORDER };
