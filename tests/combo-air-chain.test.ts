import { describe, it, expect } from 'vitest';
import { createScriptedBattle, placeFighters, type ScriptedBattle } from './combat-harness';
import type { InputState } from '../src/input';

/**
 * Integration regression tests for the M1/M2/M3 air-combat chains.
 *
 * These drive the real `Battle` update loop through the scripted harness (the only
 * place in the suite where `Battle` is instantiated), so they cover the wiring between
 * jump cancel, dive skill, air slam (下砸), knockdown and the analytics events that the
 * unit-level tests in combat-tuning / combo-protection / vertical cannot see.
 */

type Script = (frame: number) => Partial<InputState> | undefined;

interface DiveObservation {
  maxY: number;
  maxJumpCount: number;
  sawDiveUsed: boolean;
  diveStartedAirborne: boolean;
  sawDiveHit: boolean;
  sawKnockdown: boolean;
  knockdownPairedWithDiveHit: boolean;
}

/** Advance the battle frame by frame with a scripted p1 input, sampling fighter state after each step. */
function runScript(h: ScriptedBattle, frames: number, script: Script) {
  const a = h.battle.fighters[0];
  const d = h.battle.fighters[1];
  const obs: DiveObservation = {
    maxY: 0,
    maxJumpCount: 0,
    sawDiveUsed: false,
    diveStartedAirborne: false,
    sawDiveHit: false,
    sawKnockdown: false,
    knockdownPairedWithDiveHit: false,
  };
  for (let f = 0; f < frames; f++) {
    h.step(1, script(f));
    obs.maxY = Math.max(obs.maxY, a.y);
    obs.maxJumpCount = Math.max(obs.maxJumpCount, a.jumpCount);
    if (a.diveUsed && !obs.sawDiveUsed) {
      obs.sawDiveUsed = true;
      obs.diveStartedAirborne = !a.grounded && a.y > 1;
    }
    if (a.diveHit) obs.sawDiveHit = true;
    if (d.knockdown && !obs.sawKnockdown) {
      obs.sawKnockdown = true;
      obs.knockdownPairedWithDiveHit = a.diveHit;
    }
  }
  return { a, d, obs };
}

function hitTotal(h: ScriptedBattle): number {
  return h.analytics
    .filter((r) => r.type === 'hit')
    .reduce((sum, r) => sum + Number(r.data?.dmg ?? 0), 0);
}

describe('blade air chain (through the Battle loop)', () => {
  it('ground basic → jump cancel → dive skill → jump cancel → air slam that knocks the dummy down', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 2.2);
    const script: Script = (f) => {
      if (f === 0) return { basic: true, basicPress: true };
      if (f === 12) return { jump: true, jumpHeld: true };
      if (f > 12 && f < 34) return { jumpHeld: true };
      if (f === 24) return { basic: true, basicPress: true };
      if (f === 38) return { q: true };
      if (f === 56) return { jump: true, jumpHeld: true };
      if (f === 70) return { basic: true, basicPress: true, down: true, quickFall: true };
      if (f === 71) return { down: true, quickFall: true };
      return undefined;
    };
    const { a, d, obs } = runScript(h, 120, script);

    // Regression baseline of the whole chain: one ground hit, the dive skill hit, the slam hit + air_hit.
    // Input-buffer diagnostics are asserted separately; keep the gameplay event sequence clean here.
    expect(h.analytics.map((r) => r.type).filter((t) => !t.startsWith('buffer_'))).toEqual([
      'attack_use',
      'hit',
      'jump_cancel',
      'skill_use',
      'hit',
      'jump_cancel',
      'slam_use',
      'hit',
      'air_hit',
    ]);

    const hits = h.analytics.filter((r) => r.type === 'hit');
    expect(hits).toHaveLength(3);
    expect(hits.every((r) => r.data?.target === 1 && r.data?.by === 0)).toBe(true);
    // Reported damage must account for every point of hp the dummy lost (no double-counted or dropped hit).
    expect(hitTotal(h)).toBeGreaterThan(0);
    expect(d.maxHp - d.hp).toBe(hitTotal(h));
    expect(d.hp).toBeGreaterThan(0);

    // The second skill press is the blade's dive (skill 0), and the slam fires exactly once.
    expect(h.analytics.find((r) => r.type === 'skill_use')?.data).toMatchObject({ idx: 0, skill: 0, mech: 'blade' });
    expect(h.analytics.filter((r) => r.type === 'slam_use')).toHaveLength(1);

    // Air mobility: two jumps (ground jump + jump cancel), dive started in the air, slam hit knocked down.
    expect(obs.maxY).toBeGreaterThan(2);
    expect(obs.maxJumpCount).toBe(2);
    expect(obs.sawDiveUsed).toBe(true);
    expect(obs.diveStartedAirborne).toBe(true);
    expect(obs.sawDiveHit).toBe(true);
    expect(obs.sawKnockdown).toBe(true);
    expect(obs.knockdownPairedWithDiveHit).toBe(true);

    // Landing clears the air resources so the chain cannot be repeated for free.
    expect(a.grounded).toBe(true);
    expect(a.y).toBe(0);
    expect(a.state).toBe('idle');
    expect(a.diveUsed).toBe(false);
    expect(a.diveHit).toBe(false);
    expect(a.jumpCount).toBe(0);
  });

  it('dash skill passes through and the ground basic chain advances comboStep 0 → 1 → 2', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 2.2);
    const script: Script = (f) => {
      if (f === 0) return { e: true };
      if (f === 30) return { basic: true, basicPress: true };
      if (f === 41) return { basic: true, basicPress: true };
      if (f === 52) return { basic: true, basicPress: true };
      return undefined;
    };
    const { a, d } = runScript(h, 110, script);

    // Input-buffer diagnostics are asserted separately; keep the gameplay event sequence clean here.
    expect(h.analytics.map((r) => r.type).filter((t) => !t.startsWith('buffer_'))).toEqual([
      'skill_use',
      'hit',
      'attack_use',
      'hit',
      'attack_use',
      'hit',
      'attack_use',
      'hit',
    ]);

    // The dash-through skill (skill 1) lands, then the cancel matrix lets the basics chain 0 → 1 → 2.
    expect(h.analytics.filter((r) => r.type === 'skill_use')).toHaveLength(1);
    expect(h.analytics.find((r) => r.type === 'skill_use')?.data).toMatchObject({ idx: 0, skill: 1, mech: 'blade' });
    expect(h.analytics.filter((r) => r.type === 'attack_use').map((r) => Number(r.data?.step))).toEqual([0, 1, 2]);

    const hits = h.analytics.filter((r) => r.type === 'hit');
    expect(hits).toHaveLength(4);
    expect(d.maxHp - d.hp).toBe(hitTotal(h));
    expect(d.hp).toBeGreaterThan(0);

    // The chain ends back in a neutral, grounded state.
    expect(a.grounded).toBe(true);
    expect(a.state).toBe('idle');
  });
});
