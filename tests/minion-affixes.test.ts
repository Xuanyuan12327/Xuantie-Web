import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle } from '../src/battle';
import { buildMinionMesh, type MinionKind } from '../src/art/mechs/builders/Minions';
import { MinionAffixCoordinator } from '../src/pve/MinionAffixes';

describe('S25 Minion Archetypes & Cooperative Affixes', () => {
  it('builds all 5 minion types within the <= 6,000 tris low-poly budget', () => {
    const kinds: MinionKind[] = ['drone', 'turret', 'trooper', 'shield_heavy', 'caster'];
    for (const k of kinds) {
      const mesh = buildMinionMesh(k);
      expect(mesh.kind).toBe(k);
      expect(mesh.tris).toBeGreaterThanOrEqual(1000);
      expect(mesh.tris).toBeLessThanOrEqual(6000);
    }
  });

  it('triggers shield_link, suppressing_focus, blink_support, and death_detonate deterministically', () => {
    const b = new Battle(new THREE.Scene(), {
      p1: 'blade',
      p2: 'cannon',
      mapId: 'dojo',
      mode: 'sandbox',
      seed: 2501,
      hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
    });
    const p1 = b.actors[0];
    p1.x = 0; p1.z = 0;
    const anchor = b.actors[1];
    anchor.x = 2.0; anchor.z = 0;
    const caster = b.spawnActor({ mech: 'cannon', team: 1, role: 'minion', x: 5.5, z: 0 });
    const trooper = b.spawnActor({ mech: 'dash', team: 1, role: 'minion', x: 3.0, z: 0 });

    const coord = new MinionAffixCoordinator();
    coord.register(anchor.idx, ['shield_link', 'death_detonate']);
    coord.register(caster.idx, ['suppressing_focus', 'blink_support']);
    coord.register(trooper.idx, ['suppressing_focus']);

    // Wounded trooper (< 45% HP) triggers blink_support & shield_link & suppressing_focus
    trooper.hp = Math.round(trooper.maxHp * 0.3);
    const rep1 = coord.step(1 / 60, [anchor, caster, trooper], [p1]);
    expect(rep1.linkedDamageMulByIdx[caster.idx]).toBeCloseTo(0.65, 2);
    expect(rep1.fireRateMulByIdx[caster.idx]).toBeCloseTo(1.35, 2);
    expect(rep1.blinkedActorIdxs).toContain(trooper.idx);

    // Anchor dies -> spawns timed death_detonate blast that damages p1 in range after 1.1s
    anchor.alive = false;
    anchor.hp = 0;
    p1.x = anchor.x + 1.0;
    p1.z = 0;
    const p1Before = p1.hp;
    let exploded = false;
    for (let i = 0; i < 80; i++) {
      const r = coord.step(1 / 60, [anchor, caster, trooper], [p1]);
      if (r.detonationHits.length > 0) exploded = true;
    }
    expect(exploded).toBe(true);
    expect(p1.hp).toBeLessThan(p1Before);
  });
});
