import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle, type Fighter } from '../src/battle';
import { emptyInput } from '../src/input';
import { spawnZhenyueBoss } from '../src/pve/boss/Act1Encounter';
import { ACT1_BOSS_DEFS } from '../src/pve/boss/BossDefs';
import {
  buildTeammateHudState,
  COOP_BOSS_HP_MUL,
  COOP_BOSS_POSTURE_MUL,
  CoopAggroTracker,
  CoopDownedSystem,
  CoopIntermissionBarrier,
  coopDraftSeed,
  effectiveParryWindow,
} from '../src/pve/CoopSession';

describe('S20 2-Player Online Co-op Act 1 Prototype', () => {
  it('generates distinct player draft seeds, syncs dual-ready barrier, and adds +40ms guest parry bonus', () => {
    const s0 = coopDraftSeed(2026, 0, 1);
    const s1 = coopDraftSeed(2026, 1, 1);
    expect(s0).not.toBe(s1);
    expect(s0).toBe(coopDraftSeed(2026, 0, 1));

    const barrier = new CoopIntermissionBarrier();
    expect(barrier.bothReady()).toBe(false);
    barrier.setReady(0, true);
    expect(barrier.bothReady()).toBe(false);
    barrier.setReady(1, true);
    expect(barrier.bothReady()).toBe(true);
    barrier.reset();
    expect(barrier.bothReady()).toBe(false);

    expect(effectiveParryWindow(0.18, false)).toBeCloseTo(0.18, 5);
    expect(effectiveParryWindow(0.18, true)).toBeCloseTo(0.22, 5);
  });

  it('scales Boss HP x1.65 & Posture x1.5, tracks dynamic aggro, handles 15s bleedout / 2.5s revive, and outputs HUD badge', () => {
    const makeBattle = (seed: number): Battle => {
      const b = new Battle(new THREE.Scene(), {
        p1: 'blade',
        p2: 'tank',
        mapId: 'dojo',
        mode: 'sandbox',
        seed,
        hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
      });
      b.frozen = false;
      return b;
    };

    const runCoop = (seed: number): { hash: number; bossHp: number; aggroTarget: number } => {
      const b = makeBattle(seed);
      const ally = b.spawnActor({ mech: 'cannon', team: 0, role: 'ally', x: -3.5, z: -1 });
      const enc = spawnZhenyueBoss(b, 0, {
        hpScale: COOP_BOSS_HP_MUL,
        postureScale: COOP_BOSS_POSTURE_MUL,
      });

      expect(enc.boss.maxHp).toBe(Math.round(ACT1_BOSS_DEFS.zhenyue_remnant.maxHp * COOP_BOSS_HP_MUL));
      expect(enc.brain.maxPosture).toBe(Math.round(ACT1_BOSS_DEFS.zhenyue_remnant.maxPosture * COOP_BOSS_POSTURE_MUL));

      const aggro = new CoopAggroTracker();
      aggro.recordDamage(ally.idx, 320);
      const players: Fighter[] = [b.actors[0], ally];
      const laser = aggro.updateAggro(enc.boss, players)!;
      expect(laser.targetIdx).toBe(ally.idx);

      for (let i = 0; i < 30; i++) {
        const pIn = emptyInput();
        pIn.aimX = enc.boss.x;
        pIn.aimZ = enc.boss.z;
        b.setActorInput(ally.idx, emptyInput());
        b.setActorInput(enc.boss.idx, emptyInput());
        b.update(1 / 60, pIn, emptyInput());
        enc.step(1 / 60);
      }

      return { hash: b.stateHash(), bossHp: enc.boss.hp, aggroTarget: laser.targetIdx };
    };

    // Deterministic dual-run verification (zero desync between identical-seed peers)
    const rA = runCoop(4242);
    const rB = runCoop(4242);
    expect(rA).toEqual(rB);

    // Downed bleedout (15s) and channeled revive (2.5s within 2.6m)
    const b = makeBattle(555);
    const p1 = b.actors[0];
    const ally = b.spawnActor({ mech: 'cannon', team: 0, role: 'ally', x: 5, z: 0 });
    p1.x = 0;
    p1.z = 0;

    const downed = new CoopDownedSystem();
    downed.markDowned(ally.idx);
    ally.hp = 0;

    // Tick 4s out of range -> bleedout decreases from 15s to 11s
    for (let i = 0; i < 240; i++) downed.step(1 / 60, [p1, ally]);
    const stAfter4s = downed.getState(ally.idx)!;
    expect(stAfter4s.bleedoutRemaining).toBeCloseTo(11, 1);

    const badge = buildTeammateHudState(ally, stAfter4s, 'P2');
    expect(badge.downed).toBe(true);
    expect(badge.bleedoutSec).toBeCloseTo(11, 1);

    // Move p1 within 2.6m and channel for 2.5s -> revive at 35% HP
    p1.x = 3.2;
    const revivedIds: number[] = [];
    for (let i = 0; i < 160; i++) {
      const out = downed.step(1 / 60, [p1, ally]);
      revivedIds.push(...out.revived);
    }
    expect(revivedIds).toContain(ally.idx);
    expect(ally.alive).toBe(true);
    expect(ally.hp).toBe(Math.round(ally.maxHp * 0.35));
    expect(buildTeammateHudState(ally, downed.getState(ally.idx), 'P2').downed).toBe(false);
  });
});
