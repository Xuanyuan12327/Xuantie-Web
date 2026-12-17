import { FORCE_SLAM_COMBO, FORCE_SLAM_HEIGHT, FORCE_SLAM_HEIGHT_COMBO, shouldForceSlam } from '../CombatTuning';

export { shouldForceSlam };

/** Mirrors the live combo-scaling constants in battle.ts applyDamage. */
export const COMBO_PROTECTION = Object.freeze({
  damageDecayPerHit: 0.055,
  damageDecayMin: 0.4,
  launchDecayPerHit: 0.08,
  launchDecayMin: 0.35,
  comboFallRatePerHit: 0.07,
  comboFallMaxStacks: 8,
  comboWindowMs: 1150,
  forceSlamCombo: FORCE_SLAM_COMBO,
  forceSlamHeight: FORCE_SLAM_HEIGHT,
  forceSlamHeightCombo: FORCE_SLAM_HEIGHT_COMBO,
  postProtectionInvulnMs: 300,
});

/** comboIndex is the hit number starting at 1. */
export function damageDecay(comboIndex: number): number {
  if (!(comboIndex > 1)) return 1;
  return Math.max(COMBO_PROTECTION.damageDecayMin, 1 - COMBO_PROTECTION.damageDecayPerHit * (comboIndex - 1));
}

export function launchDecay(comboIndex: number): number {
  if (!(comboIndex > 1)) return 1;
  return Math.max(COMBO_PROTECTION.launchDecayMin, 1 - COMBO_PROTECTION.launchDecayPerHit * (comboIndex - 1));
}

export function comboFallScale(comboIndex: number, base = 1): number {
  const n = Number.isFinite(comboIndex) ? Math.max(1, comboIndex) : 1;
  const stacks = Math.min(n - 1, COMBO_PROTECTION.comboFallMaxStacks);
  return base * (1 + COMBO_PROTECTION.comboFallRatePerHit * stacks);
}

export type CombatStateTag =
  | 'ground_hit' | 'hitstun' | 'knockdown' | 'landing' | 'getup' | 'invulnerable'
  | 'air_hit' | 'launch' | 'juggle' | 'forced_fall' | 'tech'
  | 'parry' | 'parry_stagger' | 'counter_window'
  | 'guard' | 'guard_block' | 'guard_break';

/** §7.2 unified state chains. */
export const STATE_FLOWS: readonly (readonly CombatStateTag[])[] = Object.freeze([
  Object.freeze(['ground_hit', 'hitstun', 'knockdown', 'landing', 'getup', 'invulnerable'] as const),
  Object.freeze(['air_hit', 'launch', 'juggle', 'forced_fall', 'knockdown', 'tech', 'getup'] as const),
  Object.freeze(['parry', 'parry_stagger', 'counter_window'] as const),
  Object.freeze(['guard', 'guard_block', 'guard_break', 'knockdown'] as const),
]);

export function canTransition(from: CombatStateTag, to: CombatStateTag): boolean {
  for (const flow of STATE_FLOWS) {
    for (let i = 0; i + 1 < flow.length; i++) {
      if (flow[i] === from && flow[i + 1] === to) return true;
    }
  }
  return false;
}

export function nextStates(from: CombatStateTag): CombatStateTag[] {
  const out: CombatStateTag[] = [];
  for (const flow of STATE_FLOWS) {
    for (let i = 0; i + 1 < flow.length; i++) {
      if (flow[i] === from && !out.includes(flow[i + 1])) out.push(flow[i + 1]);
    }
  }
  return out;
}

/** Tech / burst economy mirrored from battle.ts (airTechCd 0.9s, air tech prop 8, burst OD 50). */
export const TECH_RULES = Object.freeze({
  groundTechWindowMs: 100,
  landingTechWindowMs: 120,
  techCooldownMs: 900,
  techPropulsionCost: 12,
  airTechCost: 8,
  burstCost: 50,
  airTechInvulnMs: 240,
  burstInvulnMs: 750,
});

export const BOUNCE_LIMITS = Object.freeze({
  wallBounceMax: 1,
  groundBounceMax: 1,
});

export const POST_PROTECTION_INVULN_MS = 300;

export type GrabOutcome = 'grabbed' | 'guardCrushed' | 'armored' | 'blocked' | 'hit';

export function grabOutcome(target: { guarding?: boolean; guardBlocking?: boolean; armored?: boolean; guardBroken?: boolean }): GrabOutcome {
  if (target.armored) return 'armored';
  if (target.guarding || target.guardBlocking) return 'guardCrushed';
  if (target.guardBroken) return 'hit';
  return 'hit';
}

export function comboProtectionInfo(comboIndex: number): { damageScale: number; launchScale: number; forceSlamAt: number; forcedSlam: boolean } {
  const n = Number.isFinite(comboIndex) ? Math.max(1, comboIndex) : 1;
  return {
    damageScale: damageDecay(n),
    launchScale: launchDecay(n),
    forceSlamAt: FORCE_SLAM_COMBO,
    forcedSlam: n >= FORCE_SLAM_COMBO,
  };
}
