import { describe, expect, it } from 'vitest';
import {
  defaultBalanceConfigs, formatBalanceReport, hashResults, runBalanceBatch, runBalanceMatch, summarizeBalance,
  type BalanceMatchConfig,
} from '../src/sim/BalanceReport';

const CFG: BalanceMatchConfig[] = [
  { p1: 'blade', p2: 'cannon', mapId: 'lava', seed: 424242, bestOf: 1, maxSeconds: 45 },
  { p1: 'tank', p2: 'dash', mapId: 'dojo', seed: 424243, bestOf: 1, maxSeconds: 45 },
];

describe('AI balance batch report', () => {
  const reportA = runBalanceBatch(CFG);
  const reportB = runBalanceBatch(CFG);

  it('runs headless AI-vs-AI matches with fixed seeds', () => {
    expect(reportA.results).toHaveLength(2);
    for (const r of reportA.results) {
      expect(r.endedNormally).toBe(true);
      expect([0, 1]).toContain(r.winner);
      expect(r.durationSec).toBeGreaterThan(0);
      expect(r.durationSec).toBeLessThan(60);
      expect(r.counters.attackUse[0] + r.counters.attackUse[1]).toBeGreaterThan(0);
      expect(r.dealt[0] + r.dealt[1]).toBeGreaterThan(0);
    }
  });

  it('is deterministic for identical seeds and inputs', () => {
    expect(reportA.hash).toBe(reportB.hash);
    expect(reportA.results).toEqual(reportB.results);
    expect(hashResults(reportA.results)).toBe(reportA.hash);
  });

  it('summarizes win rates, rates, cancels and per-mech stats', () => {
    const s = reportA.summary;
    expect(s.matches).toBe(2);
    expect(s.avgDurationSec).toBeGreaterThan(0);
    expect(s.hitRate).toBeGreaterThan(0);
    expect(s.hitRate).toBeLessThanOrEqual(1);
    expect(s.blockRate).toBeGreaterThanOrEqual(0);
    expect(s.blockRate).toBeLessThanOrEqual(1);
    expect(s.parryRate).toBeGreaterThanOrEqual(0);
    expect(s.dodgeRate).toBeGreaterThanOrEqual(0);
    expect(s.airHitRate).toBeGreaterThanOrEqual(0);
    expect(s.cancels.dash + s.cancels.jump + s.cancels.skill).toBeGreaterThanOrEqual(0);
    const played = (['blade', 'cannon', 'tank', 'dash'] as const).reduce((n, m) => n + s.perMech[m].played, 0);
    expect(played).toBe(4);
    const wins = (['blade', 'cannon', 'tank', 'dash'] as const).reduce((n, m) => n + s.perMech[m].wins, 0);
    expect(wins).toBe(2);
    for (const m of ['blade', 'cannon', 'tank', 'dash'] as const) {
      expect(s.perMech[m].skillUse).toHaveLength(3);
      expect(s.winRate[m]).toBeGreaterThanOrEqual(0);
      expect(s.winRate[m]).toBeLessThanOrEqual(1);
    }
    // counters aggregate exactly into totals
    const sumHits = reportA.results.reduce((n, r) => n + r.counters.hits[0] + r.counters.hits[1], 0);
    expect(s.totals.hits).toBe(sumHits);
  });

  it('formats a readable Chinese report', () => {
    const text = formatBalanceReport(reportA);
    expect(text).toContain('AI 批量平衡报告');
    expect(text).toContain('命中率');
    expect(text).toContain('blade');
    expect(text).toContain(reportA.hash);
  });

  it('single match is stable and default configs cover all pairings and maps', () => {
    const one = runBalanceMatch(CFG[0]);
    expect(one).toEqual(reportA.results[0]);
    const cfgs = defaultBalanceConfigs(1234);
    expect(cfgs).toHaveLength(24);
    expect(new Set(cfgs.map((c) => c.mapId))).toEqual(new Set(['lava', 'deepsea', 'cyber', 'dojo']));
    expect(new Set(cfgs.map((c) => `${c.p1}-${c.p2}`).sort())).toEqual(
      new Set(['blade-cannon', 'blade-tank', 'blade-dash', 'cannon-tank', 'cannon-dash', 'tank-dash'].flatMap((p) => {
        const [a, b] = p.split('-');
        return [`${a}-${b}`, `${b}-${a}`];
      }).sort()),
    );
    expect(summarizeBalance(reportA.results).matches).toBe(2);
  });
});
