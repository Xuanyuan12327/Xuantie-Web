import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/Rng';
import { StateHasher } from '../src/sim/Version';
import {
  BuildRuleEngine,
  MAX_CHAIN_DEPTH,
  MAX_EVENTS_PER_TICK,
  type RuleCardDef,
} from '../src/combat/rules/BuildRuleEngine';
import { EFFECT_PRIMITIVES, resolveTierValue } from '../src/combat/rules/EffectPrimitives';
import { RULE_HOOKS } from '../src/combat/rules/RuleEvents';
import { describeRuleCard, getArchetypeLabel, RULE_CARDS, RULE_CORES } from '../src/pve/BuildCatalog';

describe('S08 BuildRuleEngine & EffectPrimitives', () => {
  it('defines all 18 canonical rule hooks and 28 effect primitives', () => {
    expect(RULE_HOOKS).toHaveLength(18);
    expect(EFFECT_PRIMITIVES).toHaveLength(28);
  });

  it('truncates recursive trigger loops at MAX_CHAIN_DEPTH = 3', () => {
    const engine = new BuildRuleEngine(new Rng(101));
    const loopCard: RuleCardDef = {
      id: 'test_loop',
      name: '递归环测试卡',
      mech: 'any',
      triggers: [
        {
          hook: 'onBasicHit',
          effects: [{ id: 'applyStack', value: 1, param: 99, tag: 'loop' }],
        },
        {
          hook: 'onStatusApply',
          effects: [{ id: 'restoreHp', value: 1 }],
        },
        {
          hook: 'onHeal',
          effects: [{ id: 'applyStack', value: 1, param: 99, tag: 'loop2' }],
        },
      ],
    };
    engine.equip(0, loopCard, 1);
    engine.beginTick(1 / 60);
    engine.emit({ hook: 'onBasicHit', actorIdx: 0, damage: 10 });
    expect(MAX_CHAIN_DEPTH).toBe(3);
    expect(engine.state.truncatedByDepth).toBeGreaterThan(0);
  });

  it('enforces per-tick MAX_EVENTS_PER_TICK = 16 budget', () => {
    const engine = new BuildRuleEngine(new Rng(202));
    const card: RuleCardDef = {
      id: 'test_budget',
      name: '高频计次卡',
      mech: 'any',
      triggers: [{ hook: 'onBasicHit', effects: [{ id: 'bonusDamage', value: 2 }] }],
    };
    engine.equip(0, card, 1);
    engine.beginTick(1 / 60);
    for (let i = 0; i < 25; i++) {
      engine.emit({ hook: 'onBasicHit', actorIdx: 0, damage: 10 });
    }
    expect(MAX_EVENTS_PER_TICK).toBe(16);
    expect(engine.state.tickEvents[0]).toBe(16);
    expect(engine.state.truncatedByBudget).toBe(9);
  });

  it('scales Mk.I/II/III tier values and produces identical StateHasher across identical runs', () => {
    expect(resolveTierValue({ id: 'bonusDamage', value: 10 }, 1)).toBe(10);
    expect(resolveTierValue({ id: 'bonusDamage', value: 10 }, 2)).toBe(13.5);
    expect(resolveTierValue({ id: 'bonusDamage', value: 10 }, 3)).toBe(17.5);

    const run = (seed: number): number => {
      const eng = new BuildRuleEngine(new Rng(seed));
      eng.equip(0, {
        id: 'c_stack',
        name: '雷鸣蓄势',
        mech: 'any',
        triggers: [
          { hook: 'onBasicHit', effects: [{ id: 'applyStack', value: 1, param: 50, tag: 'charge', chance: 0.5 }] },
          { hook: 'onSkillCast', effects: [{ id: 'detonateStacks', value: 8, param: 3, tag: 'charge' }] },
        ],
      }, 2);
      for (let t = 0; t < 20; t++) {
        eng.beginTick(1 / 60);
        eng.emit({ hook: 'onBasicHit', actorIdx: 0, targetIdx: 1, x: t * 0.1, z: 0, damage: 14 });
        if (t === 5) eng.emit({ hook: 'onSkillCast', actorIdx: 0, skillSlot: 0, x: t * 0.1, z: 0 });
      }
      const h = new StateHasher();
      eng.hashState(h);
      return h.value;
    };

    expect(run(4242)).toBe(run(4242));
    expect(run(4242)).not.toBe(run(987654321));
  });

  it('produces localized non-empty descriptions and archetype labels for all 170 cards + 8 cores', () => {
    expect(RULE_CARDS).toHaveLength(170);
    expect(RULE_CORES).toHaveLength(8);
    for (const card of [...RULE_CARDS, ...RULE_CORES]) {
      for (const loc of ['zh', 'en', 'ja'] as const) {
        const desc = describeRuleCard(card, 1, loc);
        expect(desc.length).toBeGreaterThan(5);
        expect(desc).not.toMatch(/onBasicHit|spawnShockwave|refundSkillCd|core_archetype/);
      }
      if ('archetype' in card) {
        for (const loc of ['zh', 'en', 'ja'] as const) {
          const label = getArchetypeLabel(card.archetype, loc);
          expect(label.length).toBeGreaterThan(1);
          expect(label).not.toBe(card.archetype);
        }
      }
    }
  });
});
