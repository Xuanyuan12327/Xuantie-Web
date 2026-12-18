import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle } from '../src/battle';
import { spawnCorruptedBladeElite, spawnZhenyueBoss } from '../src/pve/boss/Act1Encounter';

function makeDojoBattle(seed = 2026): Battle {
  const b = new Battle(new THREE.Scene(), {
    p1: 'blade',
    p2: 'tank',
    mapId: 'dojo',
    mode: 'sandbox',
    seed,
    hooks: {
      sound: () => {},
      shake: () => {},
      damageNumber: () => {},
      flash: () => {},
    },
  });
  b.frozen = false;
  return b;
}

describe('S18 Act 1 Boss Zhenyue & Corrupted Blade Elite', () => {
  it('spawns Zhenyue at 1.35x scale with Douli/cloak/odachi props and ignites Dojo braziers at <= 60% HP', () => {
    const b = makeDojoBattle(111);
    const enc = spawnZhenyueBoss(b, 0);
    expect(enc.boss.role).toBe('boss');
    expect(enc.boss.rig.group.scale.x).toBeCloseTo(1.35, 3);
    expect(enc.boss.rig.group.getObjectByName('boss_props_zhenyue')).toBeTruthy();
    expect(enc.brazierZonesActive).toBe(false);

    enc.boss.hp = enc.boss.maxHp * 0.55;
    const out = enc.step(1 / 60);
    expect(out.phaseChangedTo).toBe(2);
    expect(out.arenaEvent).toBe('dojo_ignite_braziers');
    expect(enc.brazierZonesActive).toBe(true);
  });

  it('staggers Zhenyue on parry posture break and spawns Corrupted Blade elite cleanly', () => {
    const b = makeDojoBattle(222);
    const enc = spawnZhenyueBoss(b, 0);
    for (let i = 0; i < 60 && enc.brain.state !== 'windup'; i++) enc.step(1 / 60);
    expect(enc.notifyParried()).toBe(false);
    expect(enc.notifyParried()).toBe(false);
    expect(enc.notifyParried()).toBe(true);
    expect(enc.brain.state).toBe('staggered');

    const elite = spawnCorruptedBladeElite(b, 1);
    expect(elite.elite).toBe(true);
    expect(elite.team).toBe(1);
    expect(b.actors).toHaveLength(3);
  });
});
