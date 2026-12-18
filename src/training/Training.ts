import type { MechId } from '../config';
import { ALL_BOSS_DEFS, type BossId, type BossMoveDef } from '../pve/boss/BossDefs';

export type DummyMode = 'stand' | 'move' | 'dodge' | 'guard' | 'block' | 'attack' | 'jump' | 'airmove' | 'tech' | 'replay';

export const DUMMY_MODES: { id: DummyMode; name: string; desc: string }[] = [
  { id: 'stand', name: '静止', desc: '假人保持站立不动，便于测量单招伤害。' },
  { id: 'move', name: '移动', desc: '假人绕你左右横向走位，练习追击。' },
  { id: 'dodge', name: '冲刺闪避', desc: '假人朝远离攻击的方向冲刺闪避，练习追击与预判。' },
  { id: 'guard', name: '格挡', desc: '假人周期举盾，练习破防时机。' },
  { id: 'block', name: '持续格挡', desc: '假人始终保持防御姿态，练习抓取与破防。' },
  { id: 'attack', name: '攻击', desc: '假人靠近并普攻，练习弹反与立回。' },
  { id: 'jump', name: '跳跃', desc: '假人反复原地起跳，练习对空。' },
  { id: 'airmove', name: '空中移动', desc: '假人在空中绕场移动并空中冲刺。' },
  { id: 'tech', name: '自动受身', desc: '假人受击浮空后会自动受身，练习压制。' },
  { id: 'replay', name: '录放', desc: '循环播放你录下的 4 秒操作（按「录制我的操作」）。' },
];

export interface DummyState {
  t: number;
  dir: number;
  jumpCd: number;
  attackCd: number;
  attackHold: number;
  dashCd: number;
  aimT: number;
  aimX: number;
  aimZ: number;
}

export function createDummyState(): DummyState {
  return { t: 0, dir: 1, jumpCd: 0.5, attackCd: 0, attackHold: 0, dashCd: 1.4, aimT: 0, aimX: 0, aimZ: 0 };
}

/** Training stats shown in the lab panel. */
export interface TrainingStats {
  totalDealt: number;
  lastHit: number;
  hits: number;
  blockedHits: number;
  maxCombo: number;
  curCombo: number;
  airHits: number;
  parries: number;
  guardBreaks: number;
  slams: number;
  dpsWindow: { t: number; dmg: number }[];
  lastVia: string;
  lastCrit: boolean;
  basicHits: number;
  skillHits: [number, number, number];
  dashHits: number;
  /** Air-slam diagnostics (§8.3): attempts, descent/landing hits, whiffs, follow-ups and punishes. */
  slamAttempts: number;
  slamDiveHits: number;
  slamLandHits: number;
  slamWhiffs: number;
  slamFollowups: number;
  slamPunished: number;
  /** Input-buffer diagnostics: consumed vs expired vs rejected (with reason counts). */
  bufferConsumed: number;
  bufferExpired: number;
  bufferRejected: number;
  bufferRejectReasons: Record<string, number>;
}

export function createTrainingStats(): TrainingStats {
  return {
    totalDealt: 0, lastHit: 0, hits: 0, blockedHits: 0, maxCombo: 0, curCombo: 0, airHits: 0, parries: 0,
    guardBreaks: 0, slams: 0, dpsWindow: [], lastVia: '', lastCrit: false,
    basicHits: 0, skillHits: [0, 0, 0], dashHits: 0,
    slamAttempts: 0, slamDiveHits: 0, slamLandHits: 0, slamWhiffs: 0, slamFollowups: 0, slamPunished: 0,
    bufferConsumed: 0, bufferExpired: 0, bufferRejected: 0, bufferRejectReasons: {},
  };
}

/** Combat input event emitted by the lab so challenges can be evaluated outside the simulation. */
export interface TrainingEvent {
  via: 'basic' | 'skill0' | 'skill1' | 'skill2' | 'slam' | 'grab' | 'dash' | 'other';
  dmg: number;
  blocked: boolean;
  crit: boolean;
  airHit: boolean;
  combo: number;
  t: number;
}

export interface TrainingEventView {
  basic: number;
  skills: [number, number, number];
  slams: number;
  dashHits: number;
  totalDealt: number;
  maxCombo: number;
  airHits: number;
  parries: number;
  guardBreaks: number;
  blockedHits: number;
}

export interface TrialDef {
  id: string;
  mech: MechId;
  tier: number;
  name: string;
  desc: string;
  check: (s: TrainingEventView) => boolean;
}

export const TRIALS: TrialDef[] = [
  // ---- 赤刃 ----
  { id: 'blade_1', mech: 'blade', tier: 1, name: '三连斩', desc: '用普攻三段连斩命中，达成 3 连击。', check: s => s.basic >= 3 && s.maxCombo >= 3 },
  { id: 'blade_2', mech: 'blade', tier: 2, name: '斩月追空', desc: '使用斩月(Q) 命中，并让假人浮空后追加一次空中命中。', check: s => s.skills[0] >= 1 && s.airHits >= 1 && s.basic >= 1 },
  { id: 'blade_3', mech: 'blade', tier: 3, name: '血刃风暴', desc: '释放终极技能(R)，累计命中 4 段。', check: s => s.skills[2] >= 4 },
  // ---- 雷炮 ----
  { id: 'cannon_1', mech: 'cannon', tier: 1, name: '能量压制', desc: '普攻能量连射命中 4 发。', check: s => s.basic >= 4 },
  { id: 'cannon_2', mech: 'cannon', tier: 2, name: '电磁贯通', desc: '电磁炮(Q) 命中一次，且累计造成 60 点伤害。', check: s => s.skills[0] >= 1 && s.totalDealt >= 60 },
  { id: 'cannon_3', mech: 'cannon', tier: 3, name: '天罚覆盖', desc: '天罚轨道炮(R) 的三轮轰炸累计命中 2 次。', check: s => s.skills[2] >= 2 },
  // ---- 铁壁 ----
  { id: 'tank_1', mech: 'tank', tier: 1, name: '重锤压制', desc: '累计造成 80 点伤害并打出一次破防。', check: s => s.totalDealt >= 80 && s.guardBreaks >= 1 },
  { id: 'tank_2', mech: 'tank', tier: 2, name: '震地控场', desc: '震地冲撞(Q) 命中一次，并接一次重锤普攻。', check: s => s.skills[0] >= 1 && s.basic >= 1 },
  { id: 'tank_3', mech: 'tank', tier: 3, name: '铁壁堡垒', desc: '释放终极技能(R)，用震荡波命中 2 次。', check: s => s.skills[2] >= 2 },
  // ---- 疾影 ----
  { id: 'dash_1', mech: 'dash', tier: 1, name: '疾影连刺', desc: '普攻双刃快斩命中 5 次。', check: s => s.basic >= 5 },
  { id: 'dash_2', mech: 'dash', tier: 2, name: '影袭切入', desc: '使用影袭(Q) 命中一次，并接一次冲刺或普攻命中。', check: s => s.skills[0] >= 1 && (s.dashHits >= 1 || s.basic >= 1) && s.totalDealt >= 30 },
  { id: 'dash_3', mech: 'dash', tier: 3, name: '千影乱舞', desc: '释放终极技能(R)，累计命中 4 次。', check: s => s.skills[2] >= 4 },
  // ---- 猎隼 ----
  { id: 'falcon_1', mech: 'falcon', tier: 1, name: '隼眼锁定', desc: '用普攻隼击命中 4 发，叠满隼眼标记。', check: s => s.basic >= 4 },
  { id: 'falcon_2', mech: 'falcon', tier: 2, name: '长轨贯穿', desc: '使用长轨钉射(Q) 命中，并累计造成 60 点伤害。', check: s => s.skills[0] >= 1 && s.totalDealt >= 60 },
  { id: 'falcon_3', mech: 'falcon', tier: 3, name: '天穹贯穿', desc: '释放终极技能(R) 并命中目标。', check: s => s.skills[2] >= 1 },
  // ---- 炽砧 ----
  { id: 'anvil_1', mech: 'anvil', tier: 1, name: '熔炉重拳', desc: '普攻熔炉重拳命中 4 次，打出一次破防。', check: s => s.basic >= 4 && s.guardBreaks >= 1 },
  { id: 'anvil_2', mech: 'anvil', tier: 2, name: '八边崩击', desc: '使用八边崩击(Q) 命中并击破防御。', check: s => s.skills[0] >= 1 && s.guardBreaks >= 1 },
  { id: 'anvil_3', mech: 'anvil', tier: 3, name: '定音落锤', desc: '释放终极技能(R)，累计命中 2 次。', check: s => s.skills[2] >= 2 },
  // ---- 荒狼 ----
  { id: 'wolf_1', mech: 'wolf', tier: 1, name: '追猎连挠', desc: '普攻狼爪命中 5 次。', check: s => s.basic >= 5 },
  { id: 'wolf_2', mech: 'wolf', tier: 2, name: '狼爪裂袭', desc: '使用狼爪裂袭(Q) 命中，并接一次普攻或冲刺命中。', check: s => s.skills[0] >= 1 && (s.basic >= 1 || s.dashHits >= 1) && s.totalDealt >= 30 },
  { id: 'wolf_3', mech: 'wolf', tier: 3, name: '月下围猎', desc: '释放终极技能(R)，累计命中 3 次。', check: s => s.skills[2] >= 3 },
];

export const TRIAL_VIEW_KEYS = [
  'basic', 'skills', 'slams', 'dashHits', 'totalDealt', 'maxCombo', 'airHits', 'parries', 'guardBreaks', 'blockedHits',
] as const;

/** Recorded dummy sequence (from the player's own inputs) played back on the dummy. */
export interface DummyRecording {
  frames: { n: number; i: [number, number, number, number, number, number] }[];
  steps: number;
}

// ---- configurable dummy targets (COMBAT §8.2) ----

/** Height targets: the dummy hovers at y above the arena floor. */
export const DUMMY_HEIGHTS = [
  { id: 'ground', y: 0, label: '地面' },
  { id: 'low', y: 1.2, label: '低空 1.2m' },
  { id: 'high', y: 2.4, label: '高空 2.4m' },
] as const;
export type DummyHeightId = typeof DUMMY_HEIGHTS[number]['id'];

/** Starting states for the dummy: neutral, airborne, knocked down, wall, cover or ledge. */
export const DUMMY_STATES = [
  { id: 'none', label: '常规' },
  { id: 'airborne', label: '浮空' },
  { id: 'knockdown', label: '倒地' },
  { id: 'wall', label: '靠墙' },
  { id: 'corner', label: '靠近掩体' },
  { id: 'ledge', label: '平台边缘' },
] as const;
export type DummyStateId = typeof DUMMY_STATES[number]['id'];

/** Behavior targets exposed by the lab (a subset of DummyMode). */
export const DUMMY_BEHAVIORS = [
  { mode: 'stand', label: '静止' },
  { mode: 'move', label: '横移' },
  { mode: 'dodge', label: '冲刺闪避' },
  { mode: 'block', label: '持续格挡' },
  { mode: 'attack', label: '攻击' },
  { mode: 'tech', label: '自动受身' },
] as const;

export interface DummySetup {
  mode: DummyMode;
  height: DummyHeightId;
  state: DummyStateId;
}

export function createDummySetup(): DummySetup {
  return { mode: 'stand', height: 'ground', state: 'none' };
}

export function dummyHeightY(id: DummyHeightId): number {
  return DUMMY_HEIGHTS.find(h => h.id === id)?.y ?? 0;
}

// ---- Boss Single-Move Parry / Hazard Drill Mode (S30) ----

export interface BossDrillState {
  bossId: BossId;
  move: BossMoveDef;
  phase: 'windup' | 'active' | 'reset';
  t: number;
  parrySuccesses: number;
  evadeSuccesses: number;
  hitsTaken: number;
  parryAttemptedThisCycle: boolean;
}

export function listDrillMovesForBoss(bossId: BossId): BossMoveDef[] {
  const def = ALL_BOSS_DEFS[bossId];
  return def ? Object.values(def.moves) : [];
}

export function createBossDrillState(bossId: BossId, moveId?: string): BossDrillState {
  const def = ALL_BOSS_DEFS[bossId] ?? ALL_BOSS_DEFS.zhenyue_remnant;
  const moves = Object.values(def.moves);
  const move = (moveId ? def.moves[moveId] : undefined) ?? moves[0];
  return {
    bossId: def.id,
    move,
    phase: 'windup',
    t: 0,
    parrySuccesses: 0,
    evadeSuccesses: 0,
    hitsTaken: 0,
    parryAttemptedThisCycle: false,
  };
}

export function stepBossDrill(
  drill: BossDrillState,
  dt: number,
  playerInput: { guardPressed: boolean; parriedTimingOk: boolean; dodgedOutOfRange: boolean },
): { outcome: 'none' | 'parried' | 'evaded' | 'hit' } {
  drill.t += dt;
  if (drill.phase === 'windup') {
    if (
      drill.move.kind === 'parryable' &&
      playerInput.guardPressed &&
      playerInput.parriedTimingOk &&
      !drill.parryAttemptedThisCycle
    ) {
      drill.parryAttemptedThisCycle = true;
      drill.parrySuccesses++;
      drill.phase = 'reset';
      drill.t = 0;
      return { outcome: 'parried' };
    }
    if (drill.t >= drill.move.windup) {
      drill.phase = 'active';
      drill.t = 0;
    }
    return { outcome: 'none' };
  }
  if (drill.phase === 'active') {
    let outcome: 'none' | 'evaded' | 'hit' = 'none';
    if (drill.t >= drill.move.active) {
      if (playerInput.dodgedOutOfRange) {
        drill.evadeSuccesses++;
        outcome = 'evaded';
      } else {
        drill.hitsTaken++;
        outcome = 'hit';
      }
      drill.phase = 'reset';
      drill.t = 0;
    }
    return { outcome };
  }
  // reset pause before repeating selected move cleanly
  if (drill.t >= 0.6) {
    drill.phase = 'windup';
    drill.t = 0;
    drill.parryAttemptedThisCycle = false;
  }
  return { outcome: 'none' };
}
