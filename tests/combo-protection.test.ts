import { describe, it, expect } from 'vitest';
import {
  COMBO_PROTECTION, damageDecay, launchDecay, comboFallScale, shouldForceSlam, comboProtectionInfo,
  STATE_FLOWS, canTransition, nextStates, TECH_RULES, BOUNCE_LIMITS, POST_PROTECTION_INVULN_MS,
  grabOutcome,
} from '../src/combat/config/comboProtection';
import {
  FORCE_SLAM_COMBO, FORCE_SLAM_HEIGHT, FORCE_SLAM_HEIGHT_COMBO, shouldForceSlam as tuningShouldForceSlam,
} from '../src/combat/CombatTuning';
import type { CombatStateTag } from '../src/combat/config/comboProtection';

describe('combo protection (§7.2)', () => {
  it('COMBO_PROTECTION mirrors battle.ts constants and reuses CombatTuning force-slam thresholds', () => {
    expect(COMBO_PROTECTION.damageDecayPerHit).toBe(0.055);
    expect(COMBO_PROTECTION.damageDecayMin).toBe(0.4);
    expect(COMBO_PROTECTION.launchDecayPerHit).toBe(0.08);
    expect(COMBO_PROTECTION.launchDecayMin).toBe(0.35);
    expect(COMBO_PROTECTION.comboFallRatePerHit).toBe(0.07);
    expect(COMBO_PROTECTION.comboFallMaxStacks).toBe(8);
    expect(COMBO_PROTECTION.comboWindowMs).toBe(1150);
    expect(COMBO_PROTECTION.forceSlamCombo).toBe(FORCE_SLAM_COMBO);
    expect(COMBO_PROTECTION.forceSlamCombo).toBe(8);
    expect(COMBO_PROTECTION.forceSlamHeight).toBe(FORCE_SLAM_HEIGHT);
    expect(COMBO_PROTECTION.forceSlamHeightCombo).toBe(FORCE_SLAM_HEIGHT_COMBO);
  });

  it('damageDecay: 1 at first hit, 0.945 at second, clamped to 0.4', () => {
    expect(damageDecay(1)).toBe(1);
    expect(damageDecay(0)).toBe(1);
    expect(damageDecay(-3)).toBe(1);
    expect(damageDecay(2)).toBeCloseTo(0.945, 10);
    expect(damageDecay(3)).toBeCloseTo(0.89, 10);
    expect(damageDecay(5)).toBeCloseTo(0.78, 10);
    expect(damageDecay(12)).toBeCloseTo(0.4, 10);
    expect(damageDecay(50)).toBe(0.4);
    expect(damageDecay(1000)).toBe(0.4);
    for (let n = 1; n <= 40; n++) {
      expect(damageDecay(n)).toBeGreaterThanOrEqual(0.4);
      expect(damageDecay(n)).toBeLessThanOrEqual(1);
    }
  });

  it('launchDecay: 1 at first hit, 0.92 at second, clamped to 0.35', () => {
    expect(launchDecay(1)).toBe(1);
    expect(launchDecay(0)).toBe(1);
    expect(launchDecay(2)).toBeCloseTo(0.92, 10);
    expect(launchDecay(5)).toBeCloseTo(0.68, 10);
    expect(launchDecay(9)).toBeCloseTo(0.36, 10);
    expect(launchDecay(10)).toBe(0.35);
    expect(launchDecay(99)).toBe(0.35);
    for (let n = 1; n <= 40; n++) {
      expect(launchDecay(n)).toBeGreaterThanOrEqual(0.35);
      expect(launchDecay(n)).toBeLessThanOrEqual(1);
    }
  });

  it('comboFallScale matches battle.ts fallSpeedScale = 1 + 0.07 * min(n - 1, 8)', () => {
    expect(comboFallScale(1)).toBeCloseTo(1, 10);
    expect(comboFallScale(0)).toBeCloseTo(1, 10);
    expect(comboFallScale(2)).toBeCloseTo(1.07, 10);
    expect(comboFallScale(5)).toBeCloseTo(1.28, 10);
    expect(comboFallScale(9)).toBeCloseTo(1.56, 10);
    expect(comboFallScale(20)).toBeCloseTo(1.56, 10);
    expect(comboFallScale(3, 2)).toBeCloseTo(2.28, 10);
    for (let n = 2; n <= 12; n++) {
      expect(comboFallScale(n)).toBeGreaterThanOrEqual(comboFallScale(n - 1));
    }
  });

  it('shouldForceSlam is aligned with CombatTuning', () => {
    expect(shouldForceSlam).toBe(tuningShouldForceSlam);
    expect(shouldForceSlam(8, false, 1)).toBe(true);
    expect(shouldForceSlam(7, false, 1)).toBe(false);
    expect(shouldForceSlam(8, true, 0)).toBe(false);
    expect(shouldForceSlam(4, false, FORCE_SLAM_HEIGHT)).toBe(true);
    expect(shouldForceSlam(4, false, FORCE_SLAM_HEIGHT - 0.1)).toBe(false);
    expect(shouldForceSlam(3, false, 99)).toBe(false);
  });

  it('comboProtectionInfo reports scaling and the force-slam trigger point', () => {
    expect(comboProtectionInfo(1)).toEqual({ damageScale: 1, launchScale: 1, forceSlamAt: 8, forcedSlam: false });
    const c2 = comboProtectionInfo(2);
    expect(c2.damageScale).toBeCloseTo(0.945, 10);
    expect(c2.launchScale).toBeCloseTo(0.92, 10);
    expect(c2.forcedSlam).toBe(false);
    const c7 = comboProtectionInfo(7);
    expect(c7.forcedSlam).toBe(false);
    expect(c7.forceSlamAt).toBe(8);
    const c8 = comboProtectionInfo(8);
    expect(c8.forcedSlam).toBe(true);
    expect(c8.forceSlamAt).toBe(8);
    expect(comboProtectionInfo(9).forcedSlam).toBe(true);
  });

  it('STATE_FLOWS contains the four unified chains', () => {
    expect(STATE_FLOWS.length).toBe(4);
    expect(STATE_FLOWS[0]).toEqual(['ground_hit', 'hitstun', 'knockdown', 'landing', 'getup', 'invulnerable']);
    expect(STATE_FLOWS[1]).toEqual(['air_hit', 'launch', 'juggle', 'forced_fall', 'knockdown', 'tech', 'getup']);
    expect(STATE_FLOWS[2]).toEqual(['parry', 'parry_stagger', 'counter_window']);
    expect(STATE_FLOWS[3]).toEqual(['guard', 'guard_block', 'guard_break', 'knockdown']);
  });

  it('canTransition allows only consecutive steps along the chains', () => {
    for (const flow of STATE_FLOWS) {
      for (let i = 0; i + 1 < flow.length; i++) {
        expect(canTransition(flow[i], flow[i + 1]), `${flow[i]} -> ${flow[i + 1]}`).toBe(true);
      }
    }
    expect(canTransition('ground_hit', 'hitstun')).toBe(true);
    expect(canTransition('hitstun', 'knockdown')).toBe(true);
    expect(canTransition('knockdown', 'landing')).toBe(true);
    expect(canTransition('knockdown', 'tech')).toBe(true);
    expect(canTransition('landing', 'getup')).toBe(true);
    expect(canTransition('getup', 'invulnerable')).toBe(true);
    expect(canTransition('launch', 'juggle')).toBe(true);
    expect(canTransition('juggle', 'forced_fall')).toBe(true);
    expect(canTransition('forced_fall', 'knockdown')).toBe(true);
    expect(canTransition('tech', 'getup')).toBe(true);
    expect(canTransition('parry', 'parry_stagger')).toBe(true);
    expect(canTransition('parry_stagger', 'counter_window')).toBe(true);
    expect(canTransition('guard', 'guard_block')).toBe(true);
    expect(canTransition('guard_block', 'guard_break')).toBe(true);
    expect(canTransition('guard_break', 'knockdown')).toBe(true);
    // non-adjacent or cross-chain jumps are rejected
    expect(canTransition('hitstun', 'landing')).toBe(false);
    expect(canTransition('ground_hit', 'knockdown')).toBe(false);
    expect(canTransition('getup', 'knockdown')).toBe(false);
    expect(canTransition('invulnerable', 'getup')).toBe(false);
    expect(canTransition('parry', 'counter_window')).toBe(false);
    expect(canTransition('juggle', 'tech')).toBe(false);
    expect(canTransition('air_hit', 'launch_air' as CombatStateTag)).toBe(false);
    expect(canTransition('guard', 'knockdown')).toBe(false);
    expect(canTransition('launch', 'hitstun')).toBe(false);
  });

  it('nextStates lists only chain successors', () => {
    expect(nextStates('ground_hit')).toEqual(['hitstun']);
    expect(nextStates('knockdown').sort()).toEqual(['landing', 'tech']);
    expect(nextStates('parry')).toEqual(['parry_stagger']);
    expect(nextStates('guard_break')).toEqual(['knockdown']);
    expect(nextStates('invulnerable')).toEqual([]);
    expect(nextStates('counter_window')).toEqual([]);
    expect(nextStates('tech')).toEqual(['getup']);
    for (const flow of STATE_FLOWS) {
      for (const tag of flow) {
        for (const next of nextStates(tag)) expect(canTransition(tag, next)).toBe(true);
      }
    }
  });

  it('TECH_RULES define positive, distinct resource costs', () => {
    const costs = [TECH_RULES.techPropulsionCost, TECH_RULES.airTechCost, TECH_RULES.burstCost];
    for (const c of costs) expect(c).toBeGreaterThan(0);
    expect(new Set(costs).size).toBe(3);
    expect(TECH_RULES.groundTechWindowMs).toBeGreaterThan(0);
    expect(TECH_RULES.landingTechWindowMs).toBeGreaterThan(0);
    expect(TECH_RULES.techCooldownMs).toBe(900);
    expect(TECH_RULES.airTechCost).toBe(8);
    expect(TECH_RULES.burstCost).toBe(50);
    expect(TECH_RULES.techPropulsionCost).toBeGreaterThan(TECH_RULES.airTechCost);
    expect(TECH_RULES.burstCost).toBeGreaterThan(TECH_RULES.techPropulsionCost);
    expect(TECH_RULES.airTechInvulnMs).toBe(240);
    expect(TECH_RULES.burstInvulnMs).toBe(750);
  });

  it('bounce limits and post-protection invulnerability window', () => {
    expect(BOUNCE_LIMITS.wallBounceMax).toBe(1);
    expect(BOUNCE_LIMITS.groundBounceMax).toBe(1);
    expect(POST_PROTECTION_INVULN_MS).toBe(300);
    expect(POST_PROTECTION_INVULN_MS).toBe(COMBO_PROTECTION.postProtectionInvulnMs);
    expect(POST_PROTECTION_INVULN_MS).toBeGreaterThan(0);
  });

  it('grabOutcome covers guard crush, armor and normal hit branches', () => {
    expect(grabOutcome({ guarding: true })).toBe('guardCrushed');
    expect(grabOutcome({ guardBlocking: true })).toBe('guardCrushed');
    expect(grabOutcome({ guarding: true, guardBlocking: true })).toBe('guardCrushed');
    expect(grabOutcome({ armored: true })).toBe('armored');
    expect(grabOutcome({ armored: true, guarding: true })).toBe('armored');
    expect(grabOutcome({ guardBroken: true })).toBe('hit');
    expect(grabOutcome({})).toBe('hit');
    expect(grabOutcome({ guarding: false, guardBlocking: false, armored: false, guardBroken: false })).toBe('hit');
  });
});
