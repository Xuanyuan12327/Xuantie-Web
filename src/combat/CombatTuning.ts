/**
 * Pure combat tuning tables and policy helpers shared by Battle, AI and unit tests.
 * No THREE / DOM imports so the fixed-step simulation and tests stay deterministic.
 */

// ---- input buffering (§5.2) ----

export type BufferKind = 'basic' | 'dash' | 'skill' | 'jump' | 'tech' | 'dive';

export interface BufferWindowDef {
  min: number;
  max: number;
  base: number;
}

export const DEFAULT_INPUT_BUFFER = 0.3;

export const BUFFER_WINDOWS: Record<BufferKind, BufferWindowDef> = {
  basic: { min: 0.18, max: 0.22, base: 0.2 },
  dash: { min: 0.12, max: 0.16, base: 0.14 },
  skill: { min: 0.12, max: 0.2, base: 0.16 },
  jump: { min: 0.12, max: 0.18, base: 0.15 },
  tech: { min: 0.1, max: 0.14, base: 0.12 },
  dive: { min: 0.12, max: 0.18, base: 0.15 },
};

export function bufferScaleFor(sec: number): number {
  const s = Number.isFinite(sec) ? sec : DEFAULT_INPUT_BUFFER;
  return Math.max(0.6, Math.min(1.5, s / DEFAULT_INPUT_BUFFER));
}

/** Per-action buffer duration derived from the legacy `setInputBuffer(sec)` setting. */
export function bufferWindow(kind: BufferKind, sec: number = DEFAULT_INPUT_BUFFER): number {
  const w = BUFFER_WINDOWS[kind];
  const raw = w.base * bufferScaleFor(sec);
  return Math.max(w.min, Math.min(w.max, raw));
}

export const INPUT_PRIORITY = ['tech', 'parry', 'dash', 'skill', 'jump', 'dive', 'basic', 'move'] as const;
export type InputPriority = (typeof INPUT_PRIORITY)[number];

export function bufferPriority(kind: BufferKind): number {
  return INPUT_PRIORITY.length - INPUT_PRIORITY.indexOf(kind);
}

/** High-priority buffers that survive hitstun / knockdown / parry (tech, guard-break burst, dash, air tech). */
export function bufferSurvivesStun(kind: BufferKind): boolean {
  return kind === 'tech' || kind === 'dash' || kind === 'jump';
}

// ---- cancel matrix (§5.3) ----

export type AttackKind = 'light' | 'heavy' | 'finisher' | 'skill';
export type AttackOutcome = 'hit' | 'block' | 'whiff';
export type CancelAction = 'next' | 'skill' | 'jump' | 'dash' | 'dive';

export interface AttackPhaseDef {
  startup: number;
  active: number;
  recovery: number;
  cancelOnHit: number;
  cancelOnBlock: number;
  cancelOnWhiff: number;
}

export const ATTACK_PHASES: Record<AttackKind, AttackPhaseDef> = {
  light: { startup: 0.06, active: 0.08, recovery: 0.12, cancelOnHit: 0.11, cancelOnBlock: 0.14, cancelOnWhiff: 0.18 },
  heavy: { startup: 0.16, active: 0.1, recovery: 0.22, cancelOnHit: 0.2, cancelOnBlock: 0.24, cancelOnWhiff: 0.3 },
  finisher: { startup: 0.1, active: 0.12, recovery: 0.28, cancelOnHit: 0.14, cancelOnBlock: 0.28, cancelOnWhiff: 0.32 },
  skill: { startup: 0.1, active: 0.16, recovery: 0.14, cancelOnHit: 0.1, cancelOnBlock: 0.2, cancelOnWhiff: 0.3 },
};

export const CANCEL_POLICY: Record<AttackKind, Record<AttackOutcome, readonly CancelAction[]>> = {
  light: { hit: ['next', 'skill', 'jump', 'dash', 'dive'], block: ['skill', 'dash'], whiff: ['dash'] },
  heavy: { hit: ['next', 'skill', 'jump', 'dash', 'dive'], block: ['skill', 'dash'], whiff: ['dash'] },
  finisher: { hit: ['next', 'jump', 'dash', 'dive'], block: ['dash'], whiff: ['dash'] },
  skill: { hit: ['dash', 'jump'], block: ['dash'], whiff: ['dash'] },
};

export function attackPhase(kind: AttackKind): AttackPhaseDef {
  return ATTACK_PHASES[kind];
}

export function attackKindFor(mech: string, finisher: boolean): AttackKind {
  if (mech === 'blade' && finisher) return 'finisher';
  if (mech === 'tank' || mech === 'anvil') return 'heavy';
  return 'light';
}

export function canCancel(kind: AttackKind, outcome: AttackOutcome, action: CancelAction, t: number): boolean {
  const phase = ATTACK_PHASES[kind];
  if (!CANCEL_POLICY[kind][outcome].includes(action)) return false;
  const th = outcome === 'hit' ? phase.cancelOnHit : outcome === 'block' ? phase.cancelOnBlock : phase.cancelOnWhiff;
  return t >= th;
}

// ---- air-to-ground slam tuning (§4.5) ----

export type SlamMech = 'blade' | 'tank' | 'dash' | 'anvil' | 'wolf';

export interface SlamTuning {
  launchSpeed: number;
  diveSpeed: number;
  /** Landing shockwave AOE radius. */
  radius: number;
  /** Descent hit capsule length below the attacker. */
  reach: number;
  /** Descent hit capsule radius. */
  hitRadius: number;
  diveDamage: number;
  damage: number;
  knock: number;
  slow: number;
  slowDur: number;
  /** Startup before the dive accelerates downward (telegraph/weak tracking lead-in). */
  startup: number;
  trackWindow: number;
  trackFrac: number;
  hitRecover: number;
  whiffRecover: number;
  diveHitRecover: number;
  bounceVy: number;
  armorT: number;
  parryable: boolean;
  telegraph: number;
  airDashCancel: boolean;
}

export const SLAM_TUNING: Record<SlamMech, SlamTuning> = {
  blade: {
    launchSpeed: 5.6, diveSpeed: 25, radius: 2.3, reach: 1.7, hitRadius: 1.25,
    diveDamage: 12, damage: 14, knock: 5, slow: 0, slowDur: 0,
    startup: 0.05, trackWindow: 0.12, trackFrac: 0.4,
    hitRecover: 0.13, whiffRecover: 0.25, diveHitRecover: 0.1, bounceVy: 7.2,
    armorT: 0, parryable: true, telegraph: 1, airDashCancel: false,
  },
  tank: {
    launchSpeed: 3.2, diveSpeed: 18, radius: 3.3, reach: 1.9, hitRadius: 1.55,
    diveDamage: 18, damage: 22, knock: 8, slow: 0.45, slowDur: 1,
    startup: 0.14, trackWindow: 0.1, trackFrac: 0.3,
    hitRecover: 0.17, whiffRecover: 0.3, diveHitRecover: 0.12, bounceVy: 6.2,
    armorT: 0.14, parryable: false, telegraph: 1.4, airDashCancel: false,
  },
  dash: {
    launchSpeed: 7.2, diveSpeed: 23, radius: 1.9, reach: 1.6, hitRadius: 1.1,
    diveDamage: 9, damage: 10, knock: 3.5, slow: 0, slowDur: 0,
    startup: 0.02, trackWindow: 0.13, trackFrac: 0.45,
    hitRecover: 0.12, whiffRecover: 0.22, diveHitRecover: 0.08, bounceVy: 7.6,
    armorT: 0, parryable: true, telegraph: 0.85, airDashCancel: true,
  },
  // 炽砧: heavy furnace slam (tank archetype — armor startup, slower descent, ground shock)
  anvil: {
    launchSpeed: 3.4, diveSpeed: 18, radius: 3.2, reach: 1.9, hitRadius: 1.5,
    diveDamage: 17, damage: 21, knock: 8, slow: 0.4, slowDur: 0.9,
    startup: 0.13, trackWindow: 0.1, trackFrac: 0.32,
    hitRecover: 0.17, whiffRecover: 0.3, diveHitRecover: 0.12, bounceVy: 6.2,
    armorT: 0.14, parryable: false, telegraph: 1.35, airDashCancel: false,
  },
  // 荒狼: agile dive (dash archetype — fast startup, pogo bounce)
  wolf: {
    launchSpeed: 7.0, diveSpeed: 23, radius: 1.95, reach: 1.6, hitRadius: 1.12,
    diveDamage: 9, damage: 10, knock: 3.6, slow: 0, slowDur: 0,
    startup: 0.03, trackWindow: 0.13, trackFrac: 0.44,
    hitRecover: 0.12, whiffRecover: 0.22, diveHitRecover: 0.08, bounceVy: 7.5,
    armorT: 0, parryable: true, telegraph: 0.85, airDashCancel: true,
  },
};

/** Fades from 1 to 0 across [startup, startup + window]; 0 outside the tracking window. */
export function trackWeight(t: number, window: number, startup: number = 0): number {
  if (!(window > 0)) return 0;
  const x = (t - startup) / window;
  if (x < 0 || x > 1) return 0;
  return 1 - x;
}

export interface SlamTrackInput {
  vx: number; vz: number;
  ax: number; az: number;
  aimX: number; aimZ: number;
  t: number;
  window: number;
  startup?: number;
  frac: number;
  fallSpeed: number;
  dt: number;
}

/**
 * Weak tracking during the early descent window: rotates the horizontal velocity a fraction
 * toward the aim/soft-lock point while preserving speed, fading out with higher fall speed.
 */
export function slamTrackAdjust(inp: SlamTrackInput): { vx: number; vz: number } {
  const out = { vx: inp.vx, vz: inp.vz };
  const speed = Math.hypot(inp.vx, inp.vz);
  if (speed < 0.01 || !(inp.dt > 0) || !(inp.window > 0)) return out;
  const w = trackWeight(inp.t, inp.window, inp.startup ?? 0);
  if (w <= 0) return out;
  const dx = inp.aimX - inp.ax, dz = inp.aimZ - inp.az;
  if (Math.hypot(dx, dz) < 0.05) return out;
  const curYaw = Math.atan2(inp.vx, inp.vz);
  const wantYaw = Math.atan2(dx, dz);
  let diff = wantYaw - curYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const fallFade = 1 / (1 + Math.max(0, inp.fallSpeed - 8) * 0.04);
  const k = Math.max(0, Math.min(1, (2 * inp.frac * w * fallFade * inp.dt) / inp.window));
  const yaw = curYaw + diff * k;
  return { vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed };
}

// ---- startup aim assist (§6.3) ----

export interface AimAssistDef {
  maxTurn: number;
  lunge: number;
  cone: number;
}

export const AIM_ASSIST: Record<string, AimAssistDef> = {
  blade: { maxTurn: 0.22, lunge: 0.55, cone: 0.75 },
  tank: { maxTurn: 0.1, lunge: 0.25, cone: 0.6 },
  dash: { maxTurn: 0.3, lunge: 0.75, cone: 0.85 },
  cannon: { maxTurn: 0, lunge: 0, cone: 0 },
  falcon: { maxTurn: 0, lunge: 0, cone: 0 },
  anvil: { maxTurn: 0.08, lunge: 0.2, cone: 0.55 },
  wolf: { maxTurn: 0.3, lunge: 0.7, cone: 0.86 },
};

export interface AimAssistTarget {
  id: number;
  x: number; z: number;
  radius: number;
  locked?: boolean;
}

function wrapAngle(a: number): number {
  let v = a;
  while (v > Math.PI) v -= Math.PI * 2;
  while (v < -Math.PI) v += Math.PI * 2;
  return v;
}

export interface PickAimAssistInput {
  ax: number; az: number;
  yaw: number;
  aimX: number; aimZ: number;
  range: number;
  arcDeg: number;
  mech: string;
  candidates: AimAssistTarget[];
}

/** Selects the best close-combat target using crosshair distance, target distance, lock and attack fan. */
export function pickAimAssistTarget(inp: PickAimAssistInput): AimAssistTarget | null {
  const assist = AIM_ASSIST[inp.mech];
  if (!assist || assist.maxTurn <= 0) return null;
  const halfArc = (inp.arcDeg * Math.PI) / 360 + assist.cone * 0.35;
  const aimYaw = Math.atan2(inp.aimX - inp.ax, inp.aimZ - inp.az);
  let best: AimAssistTarget | null = null;
  let bestScore = Infinity;
  for (const c of inp.candidates) {
    const dx = c.x - inp.ax, dz = c.z - inp.az;
    const dist = Math.hypot(dx, dz);
    const maxDist = inp.range + (c.locked ? 2.5 : 0.9);
    if (dist - c.radius > maxDist) continue;
    const tYaw = Math.atan2(dx, dz);
    const da = Math.abs(wrapAngle(tYaw - inp.yaw));
    if (!c.locked && da > halfArc) continue;
    const daAim = Math.abs(wrapAngle(tYaw - aimYaw));
    if (!c.locked && daAim > halfArc + 0.25) continue;
    const crosshairDist = Math.hypot(inp.aimX - c.x, inp.aimZ - c.z);
    const score = (c.locked ? -2 : 0) + crosshairDist * 0.55 + dist * 0.35 + da * 1.6;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export interface AimAssistTurnInput {
  ax: number; az: number;
  yaw: number;
  tx: number; tz: number;
  radiusA: number;
  radiusT: number;
  maxTurn: number;
  lunge: number;
}

/**
 * First-frame compensation for melee startup: small clamped turn + short lunge that never
 * passes through or overlaps the target (post-lunge distance stays >= radiusA + radiusT + margin).
 */
export function aimAssistTurn(inp: AimAssistTurnInput): { x: number; z: number; yaw: number; turn: number; lunge: number } {
  const out = { x: inp.ax, z: inp.az, yaw: inp.yaw, turn: 0, lunge: 0 };
  const dx = inp.tx - inp.ax, dz = inp.tz - inp.az;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001 || !(inp.maxTurn > 0)) return out;
  const tYaw = Math.atan2(dx, dz);
  const da = wrapAngle(tYaw - inp.yaw);
  const turn = Math.max(-inp.maxTurn, Math.min(inp.maxTurn, da));
  out.yaw = wrapAngle(inp.yaw + turn);
  out.turn = turn;
  const gap = dist - (inp.radiusA + inp.radiusT) - 0.05;
  const lunge = Math.max(0, Math.min(inp.lunge, gap));
  if (lunge > 0) {
    out.x = inp.ax + (dx / dist) * lunge;
    out.z = inp.az + (dz / dist) * lunge;
    out.lunge = lunge;
  }
  return out;
}

// ---- hit feedback / combo protection (§7) ----

export type HitWeight = 'light' | 'heavy' | 'finisher' | 'block' | 'parry';

export const HITSTOP_RANGES: Record<HitWeight, readonly [number, number]> = {
  light: [0.028, 0.045],
  heavy: [0.055, 0.08],
  finisher: [0.08, 0.11],
  block: [0.01, 0.02],
  parry: [0.07, 0.09],
};

export function hitstopFor(weight: HitWeight, t: number = 0.5): number {
  const [lo, hi] = HITSTOP_RANGES[weight];
  const k = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0.5));
  return lo + (hi - lo) * k;
}

export interface HitstopInfo {
  blocked?: boolean;
  parry?: boolean;
  crit?: boolean;
  finisher?: boolean;
  slam?: boolean;
  heavy?: boolean;
  dmg?: number;
}

export function hitstopClassFor(info: HitstopInfo): HitWeight {
  if (info.parry) return 'parry';
  if (info.blocked) return 'block';
  if (info.finisher || info.crit) return 'finisher';
  if (info.slam || info.heavy || (info.dmg ?? 0) >= 26) return 'heavy';
  return 'light';
}

export function hitstopTimeFor(info: HitstopInfo): number {
  const cls = hitstopClassFor(info);
  const dmg = info.dmg ?? 15;
  const t = cls === 'parry' ? 0.75 : cls === 'block' ? Math.min(1, dmg / 20) : Math.min(1, dmg / 40);
  return hitstopFor(cls, t);
}

/** Combo hitstun scaling: base × max(min, 1 - perHit × (n - 1)). */
export function hitstunDecay(n: number, perHit: number = 0.08, min: number = 0.45): number {
  if (!(n > 1)) return 1;
  return Math.max(min, 1 - perHit * (n - 1));
}

export const FORCE_SLAM_COMBO = 8;
export const FORCE_SLAM_HEIGHT = 6.5;
export const FORCE_SLAM_HEIGHT_COMBO = 4;

/** Forced knockdown/fast-fall ender on long juggles or high-altitude air combos. */
export function shouldForceSlam(combo: number, grounded: boolean, y: number): boolean {
  if (grounded) return false;
  if (combo >= FORCE_SLAM_COMBO) return true;
  return y >= FORCE_SLAM_HEIGHT && combo >= FORCE_SLAM_HEIGHT_COMBO;
}

export const SHAKE_CAP = 1.6;

/**
 * Merges same-step multi-source camera shake: strongest impulse plus a damped share of the
 * remaining impulses, always clamped and always <= sum.
 */
export function mergeShake(strongest: number, sum: number, count: number): number {
  if (!(strongest > 0) || !(count > 0)) return 0;
  if (count === 1) return Math.min(SHAKE_CAP, strongest);
  const extra = Math.max(0, sum - strongest);
  return Math.min(SHAKE_CAP, strongest + extra * 0.35 + 0.015 * (count - 1));
}

export type CombatSfx = 'hit' | 'heavyHit' | 'block' | 'shieldUp' | 'slam' | 'landHeavy' | 'crit' | 'slash';

export interface HitSoundOpts {
  blocked?: boolean;
  armored?: boolean;
  crit?: boolean;
  heavy?: boolean;
  whiff?: boolean;
  slam?: boolean;
}

/** Layered feedback using only existing sound assets. */
export function hitSoundFor(o: HitSoundOpts): CombatSfx[] {
  if (o.whiff) return ['slash'];
  if (o.armored) return ['block', 'heavyHit'];
  if (o.blocked) return ['block', 'shieldUp'];
  if (o.slam) return ['slam', 'landHeavy'];
  if (o.crit) return ['crit', 'heavyHit'];
  if (o.heavy) return ['heavyHit'];
  return ['hit'];
}

export interface ShakeInfo {
  dmg: number;
  blocked?: boolean;
  parry?: boolean;
  slam?: boolean;
  heavy?: boolean;
}

export function shakeFor(info: ShakeInfo): number {
  const dmg = Math.max(0, info.dmg ?? 0);
  if (info.parry) return 0.32;
  if (info.blocked) return Math.min(SHAKE_CAP, 0.08 + dmg * 0.004);
  if (info.slam) return Math.min(SHAKE_CAP, 0.32 + dmg * 0.012);
  if (info.heavy) return Math.min(SHAKE_CAP, 0.14 + dmg * 0.014);
  return Math.min(0.6, 0.08 + dmg * 0.01);
}
