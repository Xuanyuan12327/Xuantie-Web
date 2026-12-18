import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle } from '../src/battle';
import { AttackTokenPool } from '../src/pve/AttackTokenPool';
import { ACT1_BOSS_DEFS } from '../src/pve/boss/BossDefs';

function makeTestBattle(seed = 3301): Battle {
  const b = new Battle(new THREE.Scene(), {
    p1: 'blade',
    p2: 'tank',
    mapId: 'dojo',
    mode: 'campaign',
    seed,
    hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
  });
  b.frozen = false;
  return b;
}

describe('M3-03 AttackTokenPool & Shield Heavy Directional Block', () => {
  it('caps concurrent attackers at maxTokens=2 and rotates after release/cooldown', () => {
    const pool = new AttackTokenPool(2, 1.6, 0.7);
    const alive = new Set([10, 11, 12, 13]);

    expect(pool.requestToken(10, 0)).toBe(true);
    expect(pool.requestToken(11, 0.1)).toBe(true);
    expect(pool.requestToken(12, 0.2)).toBe(false);
    expect(pool.requestToken(13, 0.3)).toBe(false);
    expect(pool.activeCount(0.3)).toBe(2);

    // Release 10 at t=0.5 -> enters cooldown until 1.2; 12 can take the freed slot immediately
    pool.releaseToken(10, 0.5);
    expect(pool.requestToken(10, 0.6)).toBe(false);
    expect(pool.requestToken(12, 0.6)).toBe(true);

    // After cooldown expires at t=1.25 and 11 expires at t=1.7, 10 can re-acquire
    pool.prune(alive, 1.75);
    expect(pool.requestToken(10, 1.75)).toBe(true);
  });

  it('prunes defeated holders immediately so reinforcements can step in', () => {
    const pool = new AttackTokenPool(2, 1.6, 0.7);
    expect(pool.requestToken(20, 0)).toBe(true);
    expect(pool.requestToken(21, 0)).toBe(true);
    pool.prune(new Set([21, 22]), 0.4);
    expect(pool.activeCount(0.4)).toBe(1);
    expect(pool.requestToken(22, 0.4)).toBe(true);
  });

  it('reduces frontal non-OD hits on shield_heavy by 70% while taking full damage from behind or Overdrive', () => {
    const b = makeTestBattle(3302);
    const player = b.actors[0];
    const shield = b.spawnActor({
      mech: 'tank',
      team: 1,
      role: 'minion',
      minionKind: 'shield_heavy',
      x: 0,
      z: 0,
      hpMul: 2,
    });
    shield.guard = false;
    shield.yaw = 0; // facing +Z

    // Frontal hit (+Z side)
    player.x = 0;
    player.z = 3.5;
    const hp0 = shield.hp;
    b.applyDamage(shield, player.idx, 100, 1, 0, -1, {});
    const frontDmg = hp0 - shield.hp;

    // Backstab (-Z side)
    player.x = 0;
    player.z = -3.5;
    const hp1 = shield.hp;
    b.applyDamage(shield, player.idx, 100, 1, 0, 1, {});
    const backDmg = hp1 - shield.hp;

    // Frontal Overdrive hit bypasses shield block
    player.x = 0;
    player.z = 3.5;
    player.odT = 2.0;
    const hp2 = shield.hp;
    b.applyDamage(shield, player.idx, 100, 1, 0, -1, {});
    const odFrontDmg = hp2 - shield.hp;

    expect(frontDmg).toBeLessThan(backDmg * 0.45);
    expect(odFrontDmg).toBeGreaterThan(frontDmg * 2.5);
  });

  it('respects frozen lockedYaw in applyBossStrike so dodging behind avoids frontal attacks', () => {
    const b = makeTestBattle(3303);
    const player = b.actors[0];
    const boss = b.actors[1];
    boss.boss = true;
    boss.x = 0;
    boss.z = 0;

    // Place player behind the frozen +Z aim vector (yaw = 0) at 2.0m distance
    player.x = 0;
    player.z = -2.0;
    const hpBefore = player.hp;
    const move = ACT1_BOSS_DEFS.zhenyue_remnant.moves.zen_crimson_iai;
    const hits = b.applyBossStrike(boss, move, 1, 0);

    expect(hits).toHaveLength(0);
    expect(player.hp).toBe(hpBefore);
    expect(boss.yaw).toBe(0);
  });
});
