import { describe, expect, it } from 'vitest';
import { MECH_ORDER } from '../src/config';
import { Rng } from '../src/sim/Rng';
import { BuildRuleEngine } from '../src/combat/rules/BuildRuleEngine';
import { RULE_HOOKS } from '../src/combat/rules/RuleEvents';
import { EFFECT_PRIMITIVES } from '../src/combat/rules/EffectPrimitives';
import {
  EVENT_CATALOG,
  RELIC_CATALOG,
  RULE_CARDS,
  RULE_CORES,
  rollCatalogRewards,
} from '../src/pve/BuildCatalog';

describe('S24 Full 1.0 Build Catalog (170 Cards + 8 Cores + 24 Relics + 16 Events)', () => {
  it('contains exact counts with unique IDs and >= 2 archetypes per mech', () => {
    expect(RULE_CORES).toHaveLength(8);
    expect(RULE_CARDS).toHaveLength(170);
    expect(RELIC_CATALOG).toHaveLength(24);
    expect(EVENT_CATALOG).toHaveLength(16);

    const coreIds = new Set(RULE_CORES.map((c) => c.id));
    const cardIds = new Set(RULE_CARDS.map((c) => c.id));
    const relicIds = new Set(RELIC_CATALOG.map((r) => r.id));
    const eventIds = new Set(EVENT_CATALOG.map((e) => e.id));

    expect(coreIds.size).toBe(8);
    expect(cardIds.size).toBe(170);
    expect(relicIds.size).toBe(24);
    expect(eventIds.size).toBe(16);

    for (const mech of MECH_ORDER) {
      const exclusive = RULE_CARDS.filter((c) => c.mech === mech);
      expect(exclusive).toHaveLength(18);
      const archetypes = new Set(exclusive.map((c) => c.archetype));
      expect(archetypes.size).toBeGreaterThanOrEqual(2);
    }

    const universal = RULE_CARDS.filter((c) => c.mech === 'any');
    expect(universal).toHaveLength(44);
  });

  it('validates all hooks, primitives, and executes through BuildRuleEngine deterministically', () => {
    const validHooks = new Set<string>(RULE_HOOKS);
    const validPrims = new Set<string>(EFFECT_PRIMITIVES);

    for (const card of [...RULE_CORES, ...RULE_CARDS, ...RELIC_CATALOG.map((r) => r.card)]) {
      expect(card.triggers.length).toBeGreaterThan(0);
      for (const trig of card.triggers) {
        expect(validHooks.has(trig.hook)).toBe(true);
        expect(trig.effects.length).toBeGreaterThan(0);
        for (const eff of trig.effects) {
          expect(validPrims.has(eff.id)).toBe(true);
        }
      }
    }

    const eng = new BuildRuleEngine(new Rng(2026));
    const sample = rollCatalogRewards('wolf', [], 2026, 1, 3);
    expect(sample).toHaveLength(3);
    sample.forEach((c, idx) => eng.equip(0, c, ((idx % 3) + 1) as 1 | 2 | 3));

    for (const hook of RULE_HOOKS) {
      eng.beginTick(1 / 60);
      eng.emit({ hook, actorIdx: 0, targetIdx: 1, damage: 20, healAmount: 10 });
    }
    expect(eng.state.truncatedByDepth).toBe(0);
    expect(eng.state.truncatedByBudget).toBe(0);
  });
});
