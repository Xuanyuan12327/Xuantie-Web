import type { CancelCheck, CancelOutcome, CancelRule, CancelTo, MoveFrameData, MoveType } from './types';
import { BLADE_MOVES } from './blade';
import { CANNON_MOVES } from './cannon';
import { TANK_MOVES } from './tank';
import { DASH_MOVES } from './dash';
import { FALCON_MOVES } from './falcon';
import { ANVIL_MOVES } from './anvil';
import { WOLF_MOVES } from './wolf';

export type {
  Vec3, MoveType, HitboxDef, ResourceCost, MomentumCurve, MoveEffectRef, CancelRule, MoveFrameData,
  CancelTo, CancelOutcome, CancelCheck,
} from './types';

export type MechKey = 'blade' | 'cannon' | 'tank' | 'dash' | 'falcon' | 'anvil' | 'wolf';

export const LATE_RECOVERY_FRAC = 0.65;

/** Canonical §9.2 VFX event names; moves may only reference these. */
export const CANONICAL_EFFECTS: readonly string[] = [
  'melee_swing_light', 'melee_hit_light', 'melee_hit_heavy',
  'projectile_muzzle', 'projectile_trail', 'projectile_explosion',
  'parry_burst', 'guard_block', 'guard_break', 'dash_afterimage', 'air_dash_burst',
  'landing_dust', 'slam_shockwave', 'death_core_burst',
];

export const MOVES: Record<MechKey, MoveFrameData[]> = {
  blade: BLADE_MOVES,
  cannon: CANNON_MOVES,
  tank: TANK_MOVES,
  dash: DASH_MOVES,
  falcon: FALCON_MOVES,
  anvil: ANVIL_MOVES,
  wolf: WOLF_MOVES,
};

export const ALL_MOVES: MoveFrameData[] = [
  ...BLADE_MOVES, ...CANNON_MOVES, ...TANK_MOVES, ...DASH_MOVES,
  ...FALCON_MOVES, ...ANVIL_MOVES, ...WOLF_MOVES,
];

export const MOVES_BY_ID: Record<string, MoveFrameData> = Object.fromEntries(
  ALL_MOVES.map(m => [m.id, m]),
);

export function movesFor(mech: MechKey, type?: MoveType): MoveFrameData[] {
  const list = MOVES[mech] ?? [];
  return type ? list.filter(m => m.type === type) : list.slice();
}

export function findMove(mech: MechKey, type: MoveType, step = 1): MoveFrameData | undefined {
  const list = movesFor(mech, type);
  return list.find(m => (m.step ?? 1) === step) ?? list[0];
}

export function moveById(id: string): MoveFrameData | undefined {
  return MOVES_BY_ID[id];
}

export function activeTotal(m: MoveFrameData): number {
  let n = 0;
  for (const [a, b] of m.active) n += b - a;
  return n;
}

export function moveDurationFrames(m: MoveFrameData): number {
  return m.startup + activeTotal(m) + m.recovery;
}

export function activeAt(m: MoveFrameData, frame: number): boolean {
  for (const [a, b] of m.active) {
    if (frame >= a && frame < b) return true;
  }
  return false;
}

export function framePhase(m: MoveFrameData, frame: number): 'startup' | 'active' | 'recovery' | 'ended' {
  const total = moveDurationFrames(m);
  if (frame >= total) return 'ended';
  if (frame < m.startup) return 'startup';
  if (activeAt(m, frame)) return 'active';
  return 'recovery';
}

function ruleMatches(
  m: MoveFrameData, rule: CancelRule, outcome: CancelOutcome, frame: number, total: number, activeEnd: number,
): boolean {
  if (outcome === 'hit') return rule.window === 'onHit' && rule.requiresHit !== false;
  if (outcome === 'blocked') return rule.window === 'onBlock' && rule.requiresBlock !== false;
  if (outcome === 'whiff') return rule.window === 'lateRecovery' && frame >= Math.ceil(total * LATE_RECOVERY_FRAC);
  if (frame < activeEnd) return false;
  return rule.window === 'onActive' || rule.window === 'onEnd';
}

export function canCancelMove(
  m: MoveFrameData, outcome: CancelOutcome, frame: number, toAction: CancelTo,
  opts: { energy?: number; propulsion?: number; grounded?: boolean; airDashes?: number } = {},
): CancelCheck {
  if (m.type === 'skillR') return { ok: false, reason: 'window' };
  const total = moveDurationFrames(m);
  if (frame < 0 || frame >= total) return { ok: false, reason: 'window' };
  const activeEnd = m.startup + activeTotal(m);
  if (toAction === 'guard' && frame < activeEnd) return { ok: false, reason: 'window' };
  const rules = m.cancelWindows.filter(r => r.toAction === toAction && ruleMatches(m, r, outcome, frame, total, activeEnd));
  if (rules.length === 0) return { ok: false, reason: 'window' };
  if (toAction === 'airDash' && (opts.airDashes ?? 0) <= 0) return { ok: false, rule: rules[0], reason: 'air' };
  let firstFail: CancelCheck | null = null;
  for (const rule of rules) {
    const needEnergy = rule.cost?.energy ?? 0;
    const needProp = rule.cost?.propulsion ?? 0;
    if ((opts.energy ?? 0) < needEnergy || (opts.propulsion ?? 0) < needProp) {
      if (!firstFail) firstFail = { ok: false, rule, reason: 'resource' };
      continue;
    }
    return { ok: true, rule };
  }
  return firstFail ?? { ok: false, reason: 'window' };
}
