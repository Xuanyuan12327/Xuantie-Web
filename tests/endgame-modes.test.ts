import { describe, expect, it } from 'vitest';
import {
  BossRushRunner,
  buildLeaderboardSubmission,
  DailySeedRunner,
  dailySeedForDate,
} from '../src/pve/EndgameModes';

describe('S29 Boss Rush & Daily Seed Endgame Modes', () => {
  it('completes 9-boss Boss Rush with S+/S/A/B grading and leaderboard details[] validation', () => {
    const rush = new BossRushRunner('blade', 6);
    expect(rush.order).toHaveLength(9);
    expect(rush.order[8]).toBe('primordial_xuantie');

    let finalRes = null;
    for (let i = 0; i < 9; i++) {
      finalRes = rush.recordEncounterClear(32_000, i % 3 === 0 ? 1 : 0, 1, 0x12345678 + i);
    }
    expect(rush.completed).toBe(true);
    expect(finalRes).not.toBeNull();
    expect(finalRes!.grade).toBe('S+');

    const payload = buildLeaderboardSubmission('boss_rush_v1', finalRes!);
    expect(payload.validFloor).toBe(true);
    expect(payload.details[0]).toBe(0); // blade = 0
    expect(payload.details[1]).toBe(6); // risk = 6
    expect(payload.details[3]).toBe(9); // parries = 9

    const cheatAttempt = buildLeaderboardSubmission('boss_rush_v1', {
      ...finalRes!,
      clearMs: 5_000, // Impossible below physical floor
    });
    expect(cheatAttempt.validFloor).toBe(false);
  });

  it('locks deterministic Daily Seed graph & pact modifiers per UTC date and marks first valid run', () => {
    const s1 = dailySeedForDate('2026-12-18');
    const s2 = dailySeedForDate('2026-12-18');
    const s3 = dailySeedForDate('2026-12-19');
    expect(s1).toBe(s2);
    expect(s1).not.toBe(s3);

    const dayA = new DailySeedRunner('2026-12-18');
    const dayB = new DailySeedRunner('2026-12-18');
    expect(dayA.state.graph.acts[0].nodes.map((n) => n.kind)).toEqual(
      dayB.state.graph.acts[0].nodes.map((n) => n.kind),
    );
    expect(dayA.state.presetModifierIds).toEqual(dayB.state.presetModifierIds);

    const first = dayA.submitDailyAttempt(420_000, 5, 6, 'falcon', 998877);
    expect(first.isFirstValidForToday).toBe(true);
    const second = dayA.submitDailyAttempt(380_000, 7, 3, 'falcon', 998878);
    expect(second.isFirstValidForToday).toBe(false);
  });
});
