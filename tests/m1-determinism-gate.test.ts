import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle } from '../src/battle';
import { emptyInput } from '../src/input';
import type { RuleCardDef } from '../src/combat/rules/BuildRuleEngine';

const CARD_SHOCK: RuleCardDef = {
  id: 'm1_gate_shock',
  name: '震荡聚能',
  mech: 'any',
  triggers: [
    {
      hook: 'onBasicHit',
      effects: [
        { id: 'applyStack', value: 1, param: 5, tag: 'gate_charge' },
        { id: 'addOverdrive', value: 4 },
      ],
    },
    {
      hook: 'onSkillCast',
      effects: [{ id: 'detonateStacks', value: 6, param: 2.5, tag: 'gate_charge' }],
    },
  ],
};

function setupDeterministicBattle(seed: number): Battle {
  const b = new Battle(new THREE.Scene(), {
    p1: 'blade',
    p2: 'cannon',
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
  b.actors[1].team = 1;
  b.actors[1].role = 'minion';
  b.spawnActor({ mech: 'wolf', team: 0, role: 'ally', x: -2.8, z: 1.5 });
  b.spawnActor({ mech: 'dash', team: 1, role: 'minion', x: 2.5, z: -1.0 });
  b.spawnActor({ mech: 'tank', team: 1, role: 'minion', x: 3.2, z: 1.2 });
  b.spawnActor({ mech: 'anvil', team: 1, role: 'boss', x: 4.5, z: 0 });
  b.rules.equip(0, CARD_SHOCK, 2);
  b.rules.equip(2, CARD_SHOCK, 1);
  return b;
}

describe('S13 M1 Determinism Gate', () => {
  it('dual 6-actor runs with BuildRuleEngine active produce identical stateHash at ticks 60, 180, 360', () => {
    const a = setupDeterministicBattle(20261218);
    const b = setupDeterministicBattle(20261218);

    const hashesA: number[] = [];
    const hashesB: number[] = [];

    for (let tick = 1; tick <= 360; tick++) {
      const p1 = emptyInput();
      p1.mx = Math.sin(tick * 0.05) > 0 ? 1 : -0.4;
      p1.mz = Math.cos(tick * 0.04) * 0.5;
      p1.aimX = 3; p1.aimZ = 0;
      p1.basic = tick % 18 < 6;
      p1.basicPress = tick % 18 === 0;
      p1.q = tick === 45 || tick === 220;
      p1.r = tick === 120;

      const ally = emptyInput();
      ally.mx = 0.6;
      ally.aimX = 3;
      ally.basic = tick % 24 < 5;
      ally.basicPress = tick % 24 === 0;

      a.setActorInput(2, ally);
      b.setActorInput(2, ally);

      a.update(1 / 60, p1, emptyInput());
      b.update(1 / 60, p1, emptyInput());

      if (tick === 60 || tick === 180 || tick === 360) {
        hashesA.push(a.stateHash());
        hashesB.push(b.stateHash());
      }
    }

    expect(hashesA).toHaveLength(3);
    expect(hashesA).toEqual(hashesB);
    expect(a.actors).toHaveLength(6);
  });
});
