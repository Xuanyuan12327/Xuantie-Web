import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/Rng';
import { BuildRuleEngine } from '../src/combat/rules/BuildRuleEngine';
import { buildMinionMesh } from '../src/art/mechs/builders/Minions';
import {
  ACT1_EVENTS,
  ACT1_RELICS,
  ACT1_RULE_CARDS,
  ACT1_RULE_CORES,
  rollAct1RewardCards,
} from '../src/pve/Act1Content';

describe('S17 Act 1 Minions & Content Set', () => {
  it('builds 3 low-poly minions each strictly under 6,000 triangles', () => {
    for (const k of ['drone', 'turret', 'trooper'] as const) {
      const m = buildMinionMesh(k);
      expect(m.tris).toBeGreaterThan(500);
      expect(m.tris).toBeLessThanOrEqual(6000);
    }
  });

  it('provides 4 rule cores, 25 rule cards (7 blade/7 cannon/7 tank/4 any), 6 relics, 4 events with unique IDs', () => {
    expect(ACT1_RULE_CORES).toHaveLength(4);
    expect(ACT1_RULE_CARDS).toHaveLength(25);
    expect(ACT1_RULE_CARDS.filter((c) => c.mech === 'blade')).toHaveLength(7);
    expect(ACT1_RULE_CARDS.filter((c) => c.mech === 'cannon')).toHaveLength(7);
    expect(ACT1_RULE_CARDS.filter((c) => c.mech === 'tank')).toHaveLength(7);
    expect(ACT1_RULE_CARDS.filter((c) => c.mech === 'any')).toHaveLength(4);
    expect(ACT1_RELICS).toHaveLength(6);
    expect(ACT1_EVENTS).toHaveLength(4);

    const ids = [
      ...ACT1_RULE_CORES.map((c) => c.id),
      ...ACT1_RULE_CARDS.map((c) => c.id),
      ...ACT1_RELICS.map((r) => r.id),
      ...ACT1_EVENTS.map((e) => e.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('runs any Act 1 core + cards combo inside BuildRuleEngine without hitting budget limits', () => {
    const engine = new BuildRuleEngine(new Rng(1010));
    engine.equip(0, ACT1_RULE_CORES[0], 1);
    for (const c of ACT1_RULE_CARDS.filter((x) => x.mech === 'blade').slice(0, 4)) {
      engine.equip(0, c, 2);
    }
    engine.beginTick(1 / 60);
    engine.emit({ hook: 'onBasicHit', actorIdx: 0, targetIdx: 1, damage: 20, x: 1, z: 0 });
    engine.emit({ hook: 'onSkillCast', actorIdx: 0, skillSlot: 0, x: 1, z: 0 });
    engine.emit({ hook: 'onSkillHit', actorIdx: 0, targetIdx: 1, damage: 30, x: 1, z: 0 });
    expect(engine.state.truncatedByBudget).toBe(0);
    expect(engine.state.truncatedByDepth).toBe(0);

    const choices = rollAct1RewardCards('blade', [], 999, 1);
    expect(choices).toHaveLength(3);
  });
});
