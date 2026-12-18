import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle } from '../src/battle';
import { emptyInput } from '../src/input';
import { Act1SliceRunner } from '../src/pve/Act1SliceRunner';
import { generateRunMap, createRunEconomy, advanceMapNode, availableNextNodes } from '../src/pve/RunMapGraph';
import { computeHeatRisk } from '../src/pve/HeatPact';
import { spawnCampaignBoss } from '../src/pve/boss/CampaignEncounters';
import { CoopAggroTracker, CoopIntermissionBarrier, coopDraftSeed, COOP_BOSS_HP_MUL } from '../src/pve/CoopSession';
import { BossRushRunner, DailySeedRunner } from '../src/pve/EndgameModes';
import { createBossDrillState, stepBossDrill } from '../src/training/Training';

describe('S34 M3 All-Modes End-to-End Smoke Suite', () => {
  it('verifies Solo Risk 0, Risk 6 True Finale, and 2P Co-op 4-Act progression cleanly', () => {
    // 1) Solo Risk 0 Act 1 slice
    const solo = new Act1SliceRunner({ mech: 'blade', seed: 3401, risk: 0 });
    expect(solo.availableNodes().length).toBeGreaterThan(0);

    // 2) Risk 6 True Finale spawn & 3-phase flow
    const pact = computeHeatRisk(['hp_twin_elite', 'hp_tight_parry', 'hp_boss_vital']);
    expect(pact.riskLevel).toBe(6);
    expect(pact.hiddenFinaleUnlocked).toBe(true);

    const bTrue = new Battle(new THREE.Scene(), {
      p1: 'blade', p2: 'tank', mapId: 'lava', mode: 'sandbox', seed: 3406,
      hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
    });
    bTrue.frozen = false;
    const prim = spawnCampaignBoss(bTrue, 'primordial_xuantie', pact.riskLevel);
    prim.boss.hp = 1;
    prim.step(1 / 60);
    expect(prim.brain.phase).toBe(3);

    // 3) 2P Co-op 4-Act DAG + Independent Economy + Barrier
    const graph = generateRunMap(3402, 2);
    const eco = createRunEconomy(2, 120);
    expect(coopDraftSeed(3402, 0, 1)).not.toBe(coopDraftSeed(3402, 1, 1));
    expect(COOP_BOSS_HP_MUL).toBe(1.65);

    const barrier = new CoopIntermissionBarrier();
    barrier.setReady(0, true);
    barrier.setReady(1, true);
    expect(barrier.bothReady()).toBe(true);
    expect(eco.players[0].shards).toBe(eco.players[1].shards);

    // Walk Act 1..4 graph to completion
    for (let act = 1; act <= 4; act++) {
      let guard = 0;
      while (graph.currentAct === act && guard++ < 10) {
        const next = availableNextNodes(graph);
        if (next.length === 0) break;
        const picked = advanceMapNode(graph, next[0].id);
        if (!picked) break;
        if (picked.kind === 'intermission') break;
      }
      if (act < 4) {
        const nextAct = availableNextNodes(graph);
        expect(nextAct.length).toBeGreaterThan(0);
        advanceMapNode(graph, nextAct[0].id);
      }
    }
    expect(graph.currentAct).toBe(4);
  });

  it('verifies Boss Rush, Daily Seed, 1v1 Battle, Co-op Aggro, and Training Boss Drill', () => {
    // 4) Boss Rush
    const rush = new BossRushRunner('falcon', 4);
    for (let i = 0; i < 9; i++) rush.recordEncounterClear(35_000, 0, 2, 1000 + i);
    expect(rush.completed).toBe(true);

    // 5) Daily Seed
    const d1 = new DailySeedRunner('2026-12-18');
    const attempt = d1.submitDailyAttempt(300_000, 6, 4, 'blade', 777);
    expect(attempt.isFirstValidForToday).toBe(true);

    // 6) 1v1 Battle
    const b1v1 = new Battle(new THREE.Scene(), {
      p1: 'wolf', p2: 'anvil', mapId: 'cyber', mode: 'single', seed: 3411,
      hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
    });
    b1v1.frozen = false;
    const aggro = new CoopAggroTracker();
    for (let i = 0; i < 20; i++) {
      b1v1.update(1 / 60, emptyInput(), emptyInput());
    }
    expect(aggro.updateAggro(b1v1.actors[1], [b1v1.actors[0]])).not.toBeNull();
    expect(b1v1.stateHash()).toBeGreaterThan(0);

    // 7) Training Boss Drill
    const drill = createBossDrillState('lingshu_phantom', 'ls_blink_backstab');
    const res = stepBossDrill(drill, 0.2, {
      guardPressed: true,
      parriedTimingOk: true,
      dodgedOutOfRange: false,
    });
    expect(res.outcome).toBe('parried');
  });
});
