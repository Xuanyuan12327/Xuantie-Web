import { describe, it, expect } from 'vitest';
import { AI_SLAM_LEAD, predictAhead, shouldAISlam, type AISlamInput } from '../src/ai';

function slamInput(over: Partial<AISlamInput> = {}): AISlamInput {
  return {
    mech: 'blade',
    selfX: 0, selfZ: 0, selfY: 4, selfVy: -6, selfAirHitstun: 0,
    selfGrounded: false,
    foeX: 1.0, foeZ: 0, foeY: 0, foeVx: 0, foeVz: 0,
    foeGrounded: true,
    rngRoll: 0.1,
    ...over,
  };
}

describe('predictAhead', () => {
  it('extrapolates linear horizontal velocity and clamps the lead time', () => {
    expect(AI_SLAM_LEAD).toBeGreaterThanOrEqual(0.1);
    expect(AI_SLAM_LEAD).toBeLessThanOrEqual(0.2);
    const p = predictAhead(1, 2, 4, -2, AI_SLAM_LEAD);
    expect(p.x).toBeCloseTo(1 + 4 * AI_SLAM_LEAD, 6);
    expect(p.z).toBeCloseTo(2 - 2 * AI_SLAM_LEAD, 6);
  });

  it('clamps negative, oversized and non-finite times to the 0–0.2 band', () => {
    expect(predictAhead(1, 2, 10, 0, -5)).toEqual({ x: 1, z: 2 });
    expect(predictAhead(1, 2, 10, 0, 3)).toEqual({ x: 3, z: 2 });
    expect(predictAhead(1, 2, 10, 0, NaN)).toEqual({ x: 1, z: 2 });
  });
});

describe('shouldAISlam (§8.1)', () => {
  it('cannon cannot slam; grounded or recovering self cannot slam', () => {
    expect(shouldAISlam(slamInput({ mech: 'cannon', rngRoll: 0 }))).toBe(false);
    expect(shouldAISlam(slamInput({ selfGrounded: true }))).toBe(false);
    expect(shouldAISlam(slamInput({ selfAirHitstun: 0.2 }))).toBe(false);
    expect(shouldAISlam(slamInput({ selfVy: 1.5 }))).toBe(false);
  });

  it('requires a viable altitude band above the target', () => {
    expect(shouldAISlam(slamInput({ selfY: 0.8, foeY: 0 }))).toBe(false);
    expect(shouldAISlam(slamInput({ selfY: 8.0, foeY: 0 }))).toBe(false);
    expect(shouldAISlam(slamInput({ selfY: 1.6, foeY: 0 }))).toBe(true);
    expect(shouldAISlam(slamInput({ selfY: 7.5, foeY: 0 }))).toBe(true);
  });

  it('blocks repeat whiffs after two failed slams', () => {
    expect(shouldAISlam(slamInput({ whiffStreak: 1 }))).toBe(true);
    expect(shouldAISlam(slamInput({ whiffStreak: 2 }))).toBe(false);
  });

  it('requires predicted target position plus lead error inside slam radius', () => {
    // aligned target in range succeeds
    expect(shouldAISlam(slamInput())).toBe(true);
    // too far horizontally for blade radius 2.3
    expect(shouldAISlam(slamInput({ foeX: 3.0 }))).toBe(false);
    // moving target: 0.15s lead adds error; near the edge the error pushes it out
    expect(shouldAISlam(slamInput({ foeX: 1.8, foeVx: 3 }))).toBe(false);
    expect(shouldAISlam(slamInput({ foeX: 1.5, foeVx: 2 }))).toBe(true);
  });

  it('tank needs a slowed, cornered or dodge-depleted target and a lower roll', () => {
    const tank = slamInput({ mech: 'tank' });
    expect(shouldAISlam(tank)).toBe(false);
    expect(shouldAISlam({ ...tank, foeSlowT: 0.5 })).toBe(true);
    expect(shouldAISlam({ ...tank, foeCornered: true })).toBe(true);
    expect(shouldAISlam({ ...tank, foeDodgeReady: false })).toBe(true);
    expect(shouldAISlam(slamInput({ mech: 'tank', foeSlowT: 0.5, rngRoll: 0.9 }))).toBe(false);
    // roll threshold differs: 0.55 tank, 0.6 dash, 0.5 blade
    expect(shouldAISlam(slamInput({ mech: 'tank', foeSlowT: 0.5, rngRoll: 0.56 }))).toBe(false);
    expect(shouldAISlam(slamInput({ mech: 'dash', rngRoll: 0.55 }))).toBe(true);
    expect(shouldAISlam(slamInput({ mech: 'dash', rngRoll: 0.65 }))).toBe(false);
    expect(shouldAISlam(slamInput({ mech: 'blade', rngRoll: 0.45 }))).toBe(true);
    expect(shouldAISlam(slamInput({ mech: 'blade', rngRoll: 0.55 }))).toBe(false);
  });

  it('defaults rngRoll conservatively when omitted', () => {
    const input = slamInput();
    delete input.rngRoll;
    expect(shouldAISlam(input)).toBe(false);
  });
});
