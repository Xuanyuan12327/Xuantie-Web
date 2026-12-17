import * as THREE from 'three';
import { Battle, type BattleResult } from '../battle';
import type { Difficulty, MapId, MechId } from '../config';
import { emptyInput } from '../input';
import type { BattleRule } from './Rules';
import { FORCE_SLAM_COMBO } from '../combat/CombatTuning';

const FIXED = 1 / 60;
const MECHS_ALL: MechId[] = ['blade', 'cannon', 'tank', 'dash', 'falcon', 'anvil', 'wolf'];
const MAPS_ALL: MapId[] = ['lava', 'deepsea', 'cyber', 'dojo'];

export interface BalanceMatchConfig {
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  seed: number;
  difficulty?: Difficulty;
  bestOf?: number;
  maxSeconds?: number;
  rule?: Partial<BattleRule>;
}

export interface BalanceMatchCounters {
  attackUse: [number, number];
  skillUse: [[number, number, number], [number, number, number]];
  slamUse: [number, number];
  grabUse: [number, number];
  hits: [number, number];
  blocks: [number, number];
  parries: [number, number];
  dodges: [number, number];
  airHits: [number, number];
  grabBreaks: [number, number];
  grabHits: [number, number];
  guardBreakTaken: [number, number];
  bursts: [number, number];
  overdrives: [number, number];
  dashCancels: [number, number];
  jumpCancels: [number, number];
  skillCancels: [number, number];
}

export interface BalanceMatchResult {
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  seed: number;
  winner: number;
  reason: 'ko' | 'time' | 'cap';
  endedNormally: boolean;
  durationSec: number;
  dealt: [number, number];
  taken: [number, number];
  maxCombo: [number, number];
  envKills: [number, number];
  counters: BalanceMatchCounters;
}

export interface MechBalanceStats {
  mech: MechId;
  played: number;
  wins: number;
  winRate: number;
  avgDealt: number;
  avgTaken: number;
  attackUse: number;
  skillUse: [number, number, number];
  slamUse: number;
  grabUse: number;
  hits: number;
  blocks: number;
  parries: number;
  dodges: number;
  airHits: number;
  grabBreaks: number;
  guardBreakTaken: number;
  bursts: number;
  overdrives: number;
  dashCancels: number;
  jumpCancels: number;
  skillCancels: number;
  maxCombo: number;
  longCombos: number;
  resourceExhausted: number;
}

export interface BalanceSummary {
  matches: number;
  avgDurationSec: number;
  hitRate: number;
  blockRate: number;
  parryRate: number;
  dodgeRate: number;
  airHitRate: number;
  cancels: { dash: number; jump: number; skill: number };
  totals: {
    hits: number;
    blocks: number;
    parries: number;
    dodges: number;
    airHits: number;
    envKills: number;
    grabBreaks: number;
    guardBreaks: number;
    bursts: number;
    overdrives: number;
    longCombos: number;
    resourceExhausted: number;
  };
  winRate: Record<MechId, number>;
  perMech: Record<MechId, MechBalanceStats>;
}

export interface BalanceReport {
  summary: BalanceSummary;
  results: BalanceMatchResult[];
  hash: string;
}

function emptyCounters(): BalanceMatchCounters {
  return {
    attackUse: [0, 0],
    skillUse: [[0, 0, 0], [0, 0, 0]],
    slamUse: [0, 0],
    grabUse: [0, 0],
    hits: [0, 0],
    blocks: [0, 0],
    parries: [0, 0],
    dodges: [0, 0],
    airHits: [0, 0],
    grabBreaks: [0, 0],
    grabHits: [0, 0],
    guardBreakTaken: [0, 0],
    bursts: [0, 0],
    overdrives: [0, 0],
    dashCancels: [0, 0],
    jumpCancels: [0, 0],
    skillCancels: [0, 0],
  };
}

function idxOf(data: Record<string, number | string> | undefined, key: 'idx' | 'by' = 'idx'): number {
  const v = data?.[key];
  return v === 0 || v === 1 ? Number(v) : -1;
}

function recordAnalytic(c: BalanceMatchCounters, type: string, data?: Record<string, number | string>): void {
  const i = idxOf(data, 'idx');
  const by = idxOf(data, 'by');
  const p = i >= 0 ? i : by;
  if (p < 0) return;
  switch (type) {
    case 'attack_use': c.attackUse[p]++; break;
    case 'skill_use': {
      const s = Math.max(0, Math.min(2, Number(data?.skill ?? 0)));
      c.skillUse[p][s]++;
      break;
    }
    case 'slam_use': c.slamUse[p]++; break;
    case 'grab_use': c.grabUse[p]++; break;
    case 'hit': c.hits[p]++; break;
    case 'block': c.blocks[p]++; break;
    case 'air_hit': c.airHits[p]++; break;
    case 'perfect_block': c.parries[p]++; break;
    case 'dodge': c.dodges[p]++; break;
    case 'grab_break': c.grabBreaks[p]++; break;
    case 'grab_hit': c.grabHits[p]++; break;
    case 'guard_break': c.guardBreakTaken[p]++; break;
    case 'combo_burst': c.bursts[p]++; break;
    case 'overdrive': c.overdrives[p]++; break;
    case 'dash_cancel': c.dashCancels[p]++; break;
    case 'jump_cancel': c.jumpCancels[p]++; break;
    case 'skill_cancel': c.skillCancels[p]++; break;
    default: break;
  }
}

/** Run one headless AI-vs-AI match with fixed seed and collect balance counters. */
export function runBalanceMatch(cfg: BalanceMatchConfig): BalanceMatchResult {
  const counters = emptyCounters();
  let result: BattleResult | null = null;
  const scene = new THREE.Scene();
  const battle = new Battle(scene, {
    p1: cfg.p1, p2: cfg.p2, mapId: cfg.mapId,
    mode: 'single', p1AI: true,
    difficulty: cfg.difficulty ?? 1,
    bestOf: cfg.bestOf ?? 1,
    seed: cfg.seed,
    rule: cfg.rule,
    hooks: {
      sound: () => {},
      shake: () => {},
      damageNumber: () => {},
      flash: () => {},
      onAnalytic: (type, data) => recordAnalytic(counters, type, data),
      onEnd: (r) => { result = r; },
    },
  });
  const empty = emptyInput();
  const maxSteps = Math.ceil((cfg.maxSeconds ?? 120) * 60);
  for (let i = 0; i < maxSteps && !result; i++) battle.update(FIXED, empty, empty);
  const r = result as BattleResult | null;
  const f1 = battle.fighters[0], f2 = battle.fighters[1];
  return {
    p1: cfg.p1, p2: cfg.p2, mapId: cfg.mapId, seed: cfg.seed,
    winner: r ? r.winner : -1,
    reason: r ? r.reason : 'cap',
    endedNormally: !!r,
    durationSec: +(r ? r.duration : battle.time).toFixed(2),
    dealt: [r ? r.p1.dealt : Math.round(f1.dealt), r ? r.p2.dealt : Math.round(f2.dealt)],
    taken: [r ? r.p1.taken : Math.round(f1.taken), r ? r.p2.taken : Math.round(f2.taken)],
    maxCombo: [r ? r.p1.maxCombo : f1.bestCombo, r ? r.p2.maxCombo : f2.bestCombo],
    envKills: [r ? r.p1.envKills : f1.envKills, r ? r.p2.envKills : f2.envKills],
    counters,
  };
}

export function runBalanceBatch(configs: BalanceMatchConfig[]): BalanceReport {
  const results = configs.map(runBalanceMatch);
  return { summary: summarizeBalance(results), results, hash: hashResults(results) };
}

/** Six pairings × every map, alternating sides, fixed derived seeds. */
export function defaultBalanceConfigs(baseSeed = 20261217, maps: MapId[] = MAPS_ALL, bestOf = 1): BalanceMatchConfig[] {
  const pairs: [MechId, MechId][] = [
    ['blade', 'cannon'], ['blade', 'tank'], ['blade', 'dash'],
    ['cannon', 'tank'], ['cannon', 'dash'], ['tank', 'dash'],
  ];
  const out: BalanceMatchConfig[] = [];
  for (const [a, b] of pairs) {
    for (let mi = 0; mi < maps.length; mi++) {
      const seed = ((baseSeed + out.length * 7919) >>> 0) || 1;
      const swap = (out.length & 1) === 1;
      out.push({ p1: swap ? b : a, p2: swap ? a : b, mapId: maps[mi], seed, bestOf });
    }
  }
  return out;
}

function emptyMechStats(mech: MechId): MechBalanceStats {
  return {
    mech, played: 0, wins: 0, winRate: 0, avgDealt: 0, avgTaken: 0,
    attackUse: 0, skillUse: [0, 0, 0], slamUse: 0, grabUse: 0,
    hits: 0, blocks: 0, parries: 0, dodges: 0, airHits: 0, grabBreaks: 0, guardBreakTaken: 0,
    bursts: 0, overdrives: 0, dashCancels: 0, jumpCancels: 0, skillCancels: 0,
    maxCombo: 0, longCombos: 0, resourceExhausted: 0,
  };
}

export function summarizeBalance(results: BalanceMatchResult[]): BalanceSummary {
  const perMech: Record<MechId, MechBalanceStats> = {
    blade: emptyMechStats('blade'), cannon: emptyMechStats('cannon'), tank: emptyMechStats('tank'), dash: emptyMechStats('dash'),
    falcon: emptyMechStats('falcon'), anvil: emptyMechStats('anvil'), wolf: emptyMechStats('wolf'),
  };
  const totals = {
    hits: 0, blocks: 0, parries: 0, dodges: 0, airHits: 0, envKills: 0,
    grabBreaks: 0, guardBreaks: 0, bursts: 0, overdrives: 0, longCombos: 0, resourceExhausted: 0,
  };
  const cancels = { dash: 0, jump: 0, skill: 0 };
  let durationSum = 0;
  let attackUseSum = 0;
  let skillUseSum = 0;
  let slamUseSum = 0;

  for (const r of results) {
    durationSum += r.durationSec;
    const sides: Array<{ mech: MechId; idx: 0 | 1 }> = [{ mech: r.p1, idx: 0 }, { mech: r.p2, idx: 1 }];
    for (const s of sides) {
      const m = perMech[s.mech];
      const i = s.idx;
      const c = r.counters;
      m.played++;
      if (r.winner === i) m.wins++;
      m.avgDealt += r.dealt[i];
      m.avgTaken += r.taken[i];
      m.attackUse += c.attackUse[i];
      for (let k = 0; k < 3; k++) m.skillUse[k] += c.skillUse[i][k];
      m.slamUse += c.slamUse[i];
      m.grabUse += c.grabUse[i];
      m.hits += c.hits[i];
      m.blocks += c.blocks[i];
      m.parries += c.parries[i];
      m.dodges += c.dodges[i];
      m.airHits += c.airHits[i];
      m.grabBreaks += c.grabBreaks[i];
      m.guardBreakTaken += c.guardBreakTaken[i];
      m.bursts += c.bursts[i];
      m.overdrives += c.overdrives[i];
      m.dashCancels += c.dashCancels[i];
      m.jumpCancels += c.jumpCancels[i];
      m.skillCancels += c.skillCancels[i];
      m.maxCombo = Math.max(m.maxCombo, r.maxCombo[i]);
      if (r.maxCombo[i] > FORCE_SLAM_COMBO) { m.longCombos++; totals.longCombos++; }
      m.resourceExhausted += c.guardBreakTaken[i];
      totals.hits += c.hits[i];
      totals.blocks += c.blocks[i];
      totals.parries += c.parries[i];
      totals.dodges += c.dodges[i];
      totals.airHits += c.airHits[i];
      totals.envKills += r.envKills[i];
      totals.grabBreaks += c.grabBreaks[i];
      totals.guardBreaks += c.guardBreakTaken[i];
      totals.bursts += c.bursts[i];
      totals.overdrives += c.overdrives[i];
      totals.resourceExhausted += c.guardBreakTaken[i];
      cancels.dash += c.dashCancels[i];
      cancels.jump += c.jumpCancels[i];
      cancels.skill += c.skillCancels[i];
      attackUseSum += c.attackUse[i];
      slamUseSum += c.slamUse[i];
      for (let k = 0; k < 3; k++) skillUseSum += c.skillUse[i][k];
    }
  }

  const n = Math.max(1, results.length);
  for (const mech of MECHS_ALL) {
    const m = perMech[mech];
    if (m.played > 0) {
      m.winRate = +(m.wins / m.played).toFixed(4);
      m.avgDealt = +(m.avgDealt / m.played).toFixed(1);
      m.avgTaken = +(m.avgTaken / m.played).toFixed(1);
    }
  }
  const winRate = {} as Record<MechId, number>;
  for (const mech of MECHS_ALL) winRate[mech] = perMech[mech].winRate;

  return {
    matches: results.length,
    avgDurationSec: +(durationSum / n).toFixed(2),
    hitRate: +(totals.hits / Math.max(1, attackUseSum + skillUseSum + slamUseSum)).toFixed(4),
    blockRate: +(totals.blocks / Math.max(1, totals.hits + totals.blocks)).toFixed(4),
    parryRate: +(totals.parries / Math.max(1, totals.hits + totals.blocks + totals.parries)).toFixed(4),
    dodgeRate: +(totals.dodges / Math.max(1, totals.hits + totals.dodges)).toFixed(4),
    airHitRate: +(totals.airHits / Math.max(1, totals.hits)).toFixed(4),
    cancels,
    totals,
    winRate,
    perMech,
  };
}

/** Deterministic 32-bit FNV-1a over the match results — detects balance drift across runs. */
export function hashResults(results: BalanceMatchResult[]): string {
  const text = JSON.stringify(results);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function formatBalanceReport(report: BalanceReport): string {
  const s = report.summary;
  const pct = (v: number): string => `${(v * 100).toFixed(1)}%`;
  const lines = [
    `AI 批量平衡报告 · ${s.matches} 场 · hash ${report.hash}`,
    `平均时长 ${s.avgDurationSec}s · 命中率 ${pct(s.hitRate)} · 格挡率 ${pct(s.blockRate)} · 弹反率 ${pct(s.parryRate)} · 闪避率 ${pct(s.dodgeRate)} · 空中命中占比 ${pct(s.airHitRate)}`,
    `取消：冲刺 ${s.cancels.dash} / 跳跃 ${s.cancels.jump} / 技能 ${s.cancels.skill} · 地形击杀 ${s.totals.envKills} · 抓取破防 ${s.totals.grabBreaks} · 爆发脱困 ${s.totals.bursts} · 异常长连段 ${s.totals.longCombos} · 资源耗尽 ${s.totals.resourceExhausted}`,
  ];
  for (const mech of MECHS_ALL) {
    const m = s.perMech[mech];
    lines.push(
      `${mech.padEnd(6)} 场次 ${m.played} 胜率 ${pct(m.winRate)} 均伤 ${m.avgDealt} 普攻 ${m.attackUse} 技能 Q/E/R ${m.skillUse.join('/')} 下砸 ${m.slamUse} 抓取 ${m.grabUse} 命中 ${m.hits} 被挡 ${m.blocks} 弹反 ${m.parries} 闪避 ${m.dodges} 空击 ${m.airHits} 破防 ${m.grabBreaks} 最长连段 ${m.maxCombo}`,
    );
  }
  return lines.join('\n');
}
