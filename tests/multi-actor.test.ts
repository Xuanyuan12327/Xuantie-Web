import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle } from '../src/battle';
import { emptyInput } from '../src/input';
import { queryBlastTargets, queryMeleeTargets, type TargetCapsule } from '../src/combat/HitQuery3D';

function createMultiActorBattle(seed = 20261218): Battle {
  const b = new Battle(new THREE.Scene(), {
    p1: 'blade',
    p2: 'blade',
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
  // Turn actor[1] into enemy minion, add 1 ally (team 0) + 3 more enemies (team 1) = 2 players + 4 enemies
  b.actors[1].team = 1;
  b.actors[1].role = 'minion';
  b.spawnActor({ mech: 'cannon', team: 0, role: 'ally', x: -3.5, z: -2 });
  b.spawnActor({ mech: 'dash', team: 1, role: 'minion', x: 2.2, z: 0.4 });
  b.spawnActor({ mech: 'tank', team: 1, role: 'minion', x: 2.4, z: -0.6 });
  b.spawnActor({ mech: 'wolf', team: 1, role: 'boss', x: 3.0, z: 0 });
  return b;
}

describe('S06 Multi-actor team & co-op combat', () => {
  it('supports 2 team-0 allies + 4 team-1 enemies simultaneously with zero friendly fire', () => {
    const b = createMultiActorBattle(777);
    expect(b.actors).toHaveLength(6);
    const p1 = b.actors[0];
    const ally = b.actors[2];
    expect(b.alliesOf(p1).map((a) => a.id)).toEqual([ally.id]);
    expect(b.enemiesOf(p1)).toHaveLength(4);

    // Place p1 right next to ally and two enemies, freeze enemy inputs so only p1 swings
    b.setActorInput(1, emptyInput());
    b.setActorInput(3, emptyInput());
    b.setActorInput(4, emptyInput());
    b.setActorInput(5, emptyInput());
    p1.x = 0; p1.z = 0;
    ally.x = 1.2; ally.z = 0;
    b.actors[1].x = 1.5; b.actors[1].z = 0.2;
    b.actors[3].x = 1.6; b.actors[3].z = -0.3;

    const allyHpBefore = ally.hp;
    const inp = emptyInput();
    inp.aimX = 3; inp.aimZ = 0;
    inp.r = true; // blade R 360° blade storm hits all nearby enemies, zero friendly fire
    b.update(1 / 60, inp, emptyInput());
    for (let i = 0; i < 20; i++) b.update(1 / 60, emptyInput(), emptyInput());

    expect(ally.hp).toBe(allyHpBefore); // zero friendly fire
    expect(b.actors[1].hp).toBeLessThan(b.actors[1].maxHp);
    expect(b.actors[3].hp).toBeLessThan(b.actors[3].maxHp);
  });

  it('cycles lock targets across living enemies cleanly', () => {
    const b = createMultiActorBattle(888);
    const p1 = b.actors[0];
    const enemyIds = b.enemiesOf(p1).map((e) => e.id);
    expect(enemyIds).toHaveLength(4);
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) seen.push(b.cycleLockTarget(0, 1));
    expect(seen).toEqual(enemyIds);
    expect(b.cycleLockTarget(0, 1)).toBe(enemyIds[0]);
  });

  it('is deterministic across dual runs with 6 active actors', () => {
    const b1 = createMultiActorBattle(999);
    const b2 = createMultiActorBattle(999);
    const inp1 = emptyInput();
    inp1.mx = 0.8; inp1.aimX = 4; inp1.basic = true; inp1.basicPress = true;
    const inp2 = emptyInput();
    inp2.q = true; inp2.aimX = 4;

    for (let i = 0; i < 120; i++) {
      const p1Step = i === 10 ? inp2 : inp1;
      b1.update(1 / 60, p1Step, emptyInput());
      b2.update(1 / 60, p1Step, emptyInput());
    }
    expect(b1.stateHash()).toBe(b2.stateHash());
  });

  it('HitQuery3D multi-target queries return deterministic sorted IDs', () => {
    const caps: TargetCapsule[] = [
      { id: 9, x: 2, y: 0, z: 0, radius: 0.6 },
      { id: 3, x: 1.5, y: 0, z: 0.5, radius: 0.6 },
      { id: 5, x: 10, y: 0, z: 0, radius: 0.6 },
    ];
    expect(queryMeleeTargets(0, 0, 0, 1, 0, 3.5, 160, caps)).toEqual([3, 9]);
    expect(queryBlastTargets(1.5, 1, 0, 2.0, caps)).toEqual([3, 9]);
  });
});
