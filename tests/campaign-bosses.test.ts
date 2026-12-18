import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle } from '../src/battle';
import { ALL_BOSS_DEFS, type BossId } from '../src/pve/boss/BossDefs';
import {
  CAMPAIGN_BOSS_ORDER,
  CORRUPTED_ELITE_POOL,
  spawnCampaignBoss,
} from '../src/pve/boss/CampaignEncounters';

function makeTestBattle(mapId: 'dojo' | 'deepsea' | 'cyber' | 'lava', seed = 2601): Battle {
  const b = new Battle(new THREE.Scene(), {
    p1: 'blade',
    p2: 'tank',
    mapId,
    mode: 'sandbox',
    seed,
    hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
  });
  b.frozen = false;
  return b;
}

describe('S26 & S27 Campaign Main Bosses, 7 Corrupted Elites & Risk 6 True Boss', () => {
  it('defines 9 Boss Rush campaign bosses and all 7 corrupted mech elites cleanly', () => {
    expect(CAMPAIGN_BOSS_ORDER).toHaveLength(9);
    expect(CORRUPTED_ELITE_POOL).toHaveLength(7);

    const allIds = Object.keys(ALL_BOSS_DEFS) as BossId[];
    expect(allIds).toHaveLength(12); // 4 act bosses + 7 corrupted elites + primordial_xuantie
    for (const id of [...CAMPAIGN_BOSS_ORDER, ...CORRUPTED_ELITE_POOL]) {
      expect(ALL_BOSS_DEFS[id]).toBeDefined();
    }
    for (const eliteId of CORRUPTED_ELITE_POOL) {
      const moves = Object.values(ALL_BOSS_DEFS[eliteId].moves);
      expect(moves.length).toBeGreaterThanOrEqual(3);
      const kinds = new Set(moves.map((m) => m.kind));
      expect(kinds.has('parryable')).toBe(true);
      expect(kinds.has('unblockable')).toBe(true);
      expect(kinds.has('zone')).toBe(true);
    }
  });

  it('spawns all 4 Act bosses and triggers their biome-specific phase 2 arena events', () => {
    const cases: Array<{ bossId: BossId; mapId: 'dojo' | 'deepsea' | 'cyber' | 'lava'; eventKey: keyof ReturnType<typeof spawnCampaignBoss>['mechanics'] }> = [
      { bossId: 'zhenyue_remnant', mapId: 'dojo', eventKey: 'brazierZonesActive' },
      { bossId: 'yuantong_deep', mapId: 'deepsea', eventKey: 'lowPressureActive' },
      { bossId: 'lingshu_phantom', mapId: 'cyber', eventKey: 'mirrorCloneActive' },
      { bossId: 'taixu_colossus', mapId: 'lava', eventKey: 'furnaceOverloadActive' },
    ];

    for (const c of cases) {
      const b = makeTestBattle(c.mapId, 2602);
      const handle = spawnCampaignBoss(b, c.bossId, 0);
      expect(handle.mechanics[c.eventKey]).toBe(false);

      handle.boss.hp = Math.round(handle.boss.maxHp * 0.45);
      const out = handle.step(1 / 60);
      expect(out.phaseChangedTo).toBe(2);
      expect(handle.mechanics[c.eventKey]).toBe(true);

      // Verify stagger & defeat flow cleanly
      handle.notifyParried();
      handle.brain.applyPostureDamage(999);
      expect(handle.brain.state).toBe('staggered');
      handle.boss.hp = 0;
      handle.step(1 / 60);
      expect(handle.boss.alive).toBe(false);
    }
  });

  it('runs all 7 corrupted elites and the 3-phase Risk 6 True Boss primordial_xuantie', () => {
    for (const eliteId of CORRUPTED_ELITE_POOL) {
      const b = makeTestBattle('cyber', 2701);
      const handle = spawnCampaignBoss(b, eliteId, 2);
      expect(handle.boss.elite).toBe(true);
      const out = handle.step(0.7);
      expect(['idle', 'windup', 'active']).toContain(out.state);
    }

    const bTrue = makeTestBattle('lava', 2706);
    const prim = spawnCampaignBoss(bTrue, 'primordial_xuantie', 6);
    expect(prim.brain.phase).toBe(1);
    expect(prim.boss.boss).toBe(true);

    // Phase 2 (<= 66% HP)
    prim.boss.hp = Math.round(prim.boss.maxHp * 0.6);
    const p2 = prim.step(1 / 60);
    expect(p2.phaseChangedTo).toBe(2);
    expect(prim.mechanics.armillaryEclipseActive).toBe(true);

    // Finish transition, then Phase 3 (<= 33% HP)
    for (let i = 0; i < 65; i++) prim.step(1 / 60);
    prim.boss.hp = Math.round(prim.boss.maxHp * 0.28);
    const p3 = prim.step(1 / 60);
    expect(p3.phaseChangedTo).toBe(3);
    expect(prim.mechanics.stellarConvergenceActive).toBe(true);
  });
});
