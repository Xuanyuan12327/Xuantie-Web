/**
 * EndgameModes：Boss Rush 连战评分与 Steam 榜单提交包 + Daily Seed 每日种子锁定器（S29）。
 */
import type { MechId } from '../config';
import { CAMPAIGN_BOSS_ORDER } from './boss/CampaignEncounters';
import { generateRunMap, type RunMapGraph } from './RunMapGraph';
import { computeHeatRisk } from './HeatPact';

export type BossRushGrade = 'S+' | 'S' | 'A' | 'B';

export interface BossRushResult {
  mech: MechId;
  risk: number;
  clearMs: number;
  hitsTaken: number;
  parries: number;
  bossesDefeated: number;
  grade: BossRushGrade;
  simHash: number;
}

export interface LeaderboardSubmission {
  boardId: 'boss_rush_v1' | 'daily_seed_v1';
  score: number;
  /** Packed details[] attached to Steam Leaderboard upload: [mechIdx, risk, clearMs, parries, hitsTaken, simHash] */
  details: [number, number, number, number, number, number];
  validFloor: boolean;
}

const MECH_INDEX: Record<MechId, number> = {
  blade: 0,
  cannon: 1,
  tank: 2,
  dash: 3,
  falcon: 4,
  anvil: 5,
  wolf: 6,
};

/** Physical lower-bound kill time (ms) across 9 bosses prevents absurd impossible leaderboard claims. */
export const BOSS_RUSH_MIN_FLOOR_MS = 45_000;

export function gradeBossRush(clearMs: number, hitsTaken: number, parries: number, bossesDefeated: number): BossRushGrade {
  if (bossesDefeated < 9) return 'B';
  if (clearMs <= 360_000 && hitsTaken <= 4 && parries >= 8) return 'S+';
  if (clearMs <= 540_000 && hitsTaken <= 10 && parries >= 4) return 'S';
  if (clearMs <= 780_000) return 'A';
  return 'B';
}

export function buildLeaderboardSubmission(
  boardId: 'boss_rush_v1' | 'daily_seed_v1',
  res: BossRushResult,
): LeaderboardSubmission {
  const validFloor =
    res.bossesDefeated >= 1 &&
    res.clearMs >= (boardId === 'boss_rush_v1' ? BOSS_RUSH_MIN_FLOOR_MS : 20_000) &&
    Number.isFinite(res.simHash);

  const timeScore = Math.max(1000, 1_200_000 - Math.round(res.clearMs));
  const styleBonus = res.parries * 350 - res.hitsTaken * 150 + res.risk * 5000;
  const score = Math.max(0, timeScore + styleBonus);

  return {
    boardId,
    score,
    details: [
      MECH_INDEX[res.mech] ?? 0,
      res.risk,
      Math.round(res.clearMs),
      res.parries,
      res.hitsTaken,
      res.simHash >>> 0,
    ],
    validFloor,
  };
}

export class BossRushRunner {
  readonly order = CAMPAIGN_BOSS_ORDER;
  currentIndex = 0;
  elapsedMs = 0;
  hitsTaken = 0;
  parries = 0;
  bossesDefeated = 0;
  completed = false;

  constructor(
    public readonly mech: MechId,
    public readonly risk = 0,
  ) {}

  currentBossId() {
    return this.order[this.currentIndex] ?? null;
  }

  recordEncounterClear(durationMs: number, hitsTaken: number, parries: number, simHash: number): BossRushResult | null {
    if (this.completed) return null;
    this.elapsedMs += Math.max(1000, Math.round(durationMs));
    this.hitsTaken += Math.max(0, hitsTaken);
    this.parries += Math.max(0, parries);
    this.bossesDefeated++;
    this.currentIndex++;

    if (this.currentIndex >= this.order.length) {
      this.completed = true;
      return {
        mech: this.mech,
        risk: this.risk,
        clearMs: this.elapsedMs,
        hitsTaken: this.hitsTaken,
        parries: this.parries,
        bossesDefeated: this.bossesDefeated,
        grade: gradeBossRush(this.elapsedMs, this.hitsTaken, this.parries, this.bossesDefeated),
        simHash: simHash >>> 0,
      };
    }
    return null;
  }
}

// ---- Daily Seed Mode ----

const DAILY_PACT_POOL = [
  ['hp_hazard_accel', 'hp_posture_hard'],
  ['hp_boss_feint', 'hp_shop_markup'],
  ['hp_start_curse', 'hp_minion_armor', 'hp_hazard_accel'],
  ['hp_twin_elite', 'hp_heal_tax'],
];

export function dailySeedForDate(utcDateStr: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < utcDateStr.length; i++) {
    h ^= utcDateStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

export interface DailyChallengeRun {
  utcDate: string;
  seed: number;
  graph: RunMapGraph;
  presetModifierIds: string[];
  risk: number;
  firstValidClaimed: boolean;
}

export class DailySeedRunner {
  readonly state: DailyChallengeRun;

  constructor(utcDate = new Date().toISOString().slice(0, 10)) {
    const seed = dailySeedForDate(utcDate);
    const modSet = DAILY_PACT_POOL[seed % DAILY_PACT_POOL.length];
    const heat = computeHeatRisk(modSet);
    this.state = {
      utcDate,
      seed,
      graph: generateRunMap(seed, heat.riskLevel),
      presetModifierIds: [...modSet],
      risk: heat.riskLevel,
      firstValidClaimed: false,
    };
  }

  submitDailyAttempt(clearMs: number, parries: number, hitsTaken: number, mech: MechId, simHash: number): {
    isFirstValidForToday: boolean;
    submission: LeaderboardSubmission;
  } {
    const res: BossRushResult = {
      mech,
      risk: this.state.risk,
      clearMs,
      hitsTaken,
      parries,
      bossesDefeated: 4,
      grade: gradeBossRush(clearMs, hitsTaken, parries, 9),
      simHash,
    };
    const submission = buildLeaderboardSubmission('daily_seed_v1', res);
    const isFirstValidForToday = submission.validFloor && !this.state.firstValidClaimed;
    if (isFirstValidForToday) this.state.firstValidClaimed = true;
    return { isFirstValidForToday, submission };
  }
}
