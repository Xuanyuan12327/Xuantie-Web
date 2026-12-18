import { MECH_ORDER, MAP_ORDER, MECHS, MAPS, type MechId, type MapId } from '../config';
import { pveRewardSummary } from '../pve/Pve';
import { storage } from '../io/Storage';
import {
  buyArmoryItem,
  computeCodexCompletion,
  createDefaultArmoryProfile,
  PREMIUM_PASS_ENABLED,
  unlockHonorMilestone,
  upgradeMercyTalent,
  type ArmoryProfileState,
  type CodexProgressSummary,
  type MercyTalentId,
} from './ArmoryMeta';

export { PREMIUM_PASS_ENABLED };

export type ModeTag = 'single' | 'host' | 'guest' | 'training' | 'pve' | 'replay' | 'ugc' | 'sandbox';

export interface MatchRecord {
  id: string;
  ts: number;
  mode: ModeTag;
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  winner: number;
  wins: [number, number];
  reason: 'ko' | 'time' | 'wave';
  duration: number;
  dealt: number;
  taken: number;
  parries: number;
  blocks: number;
  maxCombo: number;
  envKills: number;
  airHits: number;
  guardBreaks: number;
}

export interface MatchOutcome {
  mode: ModeTag;
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  winner: number;
  wins: [number, number];
  reason: 'ko' | 'time' | 'wave';
  duration: number;
  dealt: number;
  taken: number;
  parries: number;
  blocks: number;
  maxCombo: number;
  envKills: number;
  airHits: number;
  guardBreaks: number;
}

export type RewardKind = 'coins' | 'title' | 'avatar' | 'plate';
export interface Reward { xp: number; coins: number; season: number }

export interface TaskDef {
  id: string;
  name: string;
  desc: string;
  event: TaskEvent;
  target: number;
  reward: Reward;
  kind: 'daily' | 'weekly';
}

export type TaskEvent =
  | 'match' | 'win' | 'damage' | 'parry' | 'airHit' | 'envKill'
  | 'trial' | 'pveWave' | 'online' | 'objective';

export const DAILY_TASKS: TaskDef[] = [
  { id: 'd_match', name: '热身完毕', desc: '使用任意机甲完成 1 场比赛（胜负均可）', event: 'match', target: 1, reward: { xp: 40, coins: 20, season: 15 }, kind: 'daily' },
  { id: 'd_dmg', name: '火力压制', desc: '累计造成 300 点伤害', event: 'damage', target: 300, reward: { xp: 50, coins: 25, season: 20 }, kind: 'daily' },
  { id: 'd_parry', name: '铜墙铁壁', desc: '累计精准弹反 2 次', event: 'parry', target: 2, reward: { xp: 50, coins: 30, season: 20 }, kind: 'daily' },
  { id: 'd_air', name: '制空权', desc: '累计空中命中 4 次', event: 'airHit', target: 4, reward: { xp: 45, coins: 25, season: 20 }, kind: 'daily' },
];

export const WEEKLY_TASKS: TaskDef[] = [
  { id: 'w_env', name: '借刀杀人', desc: '借助地图机关完成 1 次地形击杀', event: 'envKill', target: 1, reward: { xp: 90, coins: 45, season: 40 }, kind: 'weekly' },
  { id: 'w_trial', name: '训练有素', desc: '在训练实验室完成 1 项机甲挑战', event: 'trial', target: 1, reward: { xp: 80, coins: 40, season: 35 }, kind: 'weekly' },
  { id: 'w_pve', name: '破阵前锋', desc: '在破阵试炼中清空 3 个波次', event: 'pveWave', target: 3, reward: { xp: 100, coins: 55, season: 45 }, kind: 'weekly' },
  { id: 'w_online', name: '以武会友', desc: '与好友完成 1 场联机对战', event: 'online', target: 1, reward: { xp: 90, coins: 50, season: 40 }, kind: 'weekly' },
  { id: 'w_obj', name: '核心争夺', desc: '累计占领核心或击毁控制台 2 次', event: 'objective', target: 2, reward: { xp: 80, coins: 45, season: 35 }, kind: 'weekly' },
];

export function allTasks(): TaskDef[] {
  return [...DAILY_TASKS, ...WEEKLY_TASKS];
}

export const TITLES: { id: string; name: string }[] = [
  { id: 't_rookie', name: '初入角斗场' },
  { id: 't_ember', name: '熔炉行者' },
  { id: 't_tide', name: '深海潜行者' },
  { id: 't_neon', name: '霓虹漫游者' },
  { id: 't_arena', name: '百战角斗士' },
  { id: 't_trial', name: '训练大师' },
  { id: 't_pve', name: '破阵领主' },
  { id: 't_season', name: '赛季行者' },
  { id: 't_online', name: '联机先锋' },
];

export const AVATARS: { id: string; name: string }[] = [
  { id: 'core', name: '玄铁核心' },
  { id: 'blade', name: '赤刃' },
  { id: 'cannon', name: '雷炮' },
  { id: 'tank', name: '铁壁' },
  { id: 'dash', name: '疾影' },
  { id: 'falcon', name: '猎隼' },
  { id: 'anvil', name: '炽砧' },
  { id: 'wolf', name: '荒狼' },
];

export const PLATES: { id: string; name: string; color: string }[] = [
  { id: 'standard', name: '标准铭牌', color: '#9fb3da' },
  { id: 'ember', name: '熔岩余烬', color: '#ff7a3a' },
  { id: 'tide', name: '深海潮汐', color: '#38c8ff' },
  { id: 'neon', name: '赛博霓虹', color: '#b45cff' },
  { id: 'sakura', name: '樱雪', color: '#ff9ac8' },
  { id: 'gold', name: '鎏金', color: '#ffd34d' },
];

export interface SeasonReward {
  kind: RewardKind;
  /** item id for cosmetics, coin amount for 'coins' */
  value: string | number;
}

export interface SeasonTier {
  tier: number;
  free: SeasonReward;
  premium: SeasonReward;
}

export const SEASON_NAME = '第一赛季 · 熔火觉醒';
export const SEASON_XP_PER_TIER = 100;

export const SEASON_TIERS: SeasonTier[] = [
  { tier: 1, free: { kind: 'avatar', value: 'core' }, premium: { kind: 'plate', value: 'ember' } },
  { tier: 2, free: { kind: 'coins', value: 60 }, premium: { kind: 'title', value: 't_ember' } },
  { tier: 3, free: { kind: 'coins', value: 80 }, premium: { kind: 'avatar', value: 'cannon' } },
  { tier: 4, free: { kind: 'plate', value: 'tide' }, premium: { kind: 'coins', value: 120 } },
  { tier: 5, free: { kind: 'coins', value: 100 }, premium: { kind: 'title', value: 't_tide' } },
  { tier: 6, free: { kind: 'avatar', value: 'tank' }, premium: { kind: 'plate', value: 'neon' } },
  { tier: 7, free: { kind: 'coins', value: 120 }, premium: { kind: 'title', value: 't_neon' } },
  { tier: 8, free: { kind: 'coins', value: 140 }, premium: { kind: 'avatar', value: 'dash' } },
  { tier: 9, free: { kind: 'plate', value: 'sakura' }, premium: { kind: 'coins', value: 180 } },
  { tier: 10, free: { kind: 'title', value: 't_arena' }, premium: { kind: 'plate', value: 'gold' } },
  { tier: 11, free: { kind: 'coins', value: 150 }, premium: { kind: 'avatar', value: 'blade' } },
  { tier: 12, free: { kind: 'coins', value: 160 }, premium: { kind: 'coins', value: 200 } },
  { tier: 13, free: { kind: 'coins', value: 170 }, premium: { kind: 'coins', value: 220 } },
  { tier: 14, free: { kind: 'coins', value: 180 }, premium: { kind: 'coins', value: 240 } },
  { tier: 15, free: { kind: 'title', value: 't_season' }, premium: { kind: 'coins', value: 260 } },
  { tier: 16, free: { kind: 'coins', value: 200 }, premium: { kind: 'coins', value: 280 } },
  { tier: 17, free: { kind: 'coins', value: 220 }, premium: { kind: 'coins', value: 300 } },
  { tier: 18, free: { kind: 'coins', value: 240 }, premium: { kind: 'coins', value: 320 } },
  { tier: 19, free: { kind: 'coins', value: 260 }, premium: { kind: 'coins', value: 360 } },
  { tier: 20, free: { kind: 'coins', value: 320 }, premium: { kind: 'coins', value: 500 } },
];

export function rewardLabel(kind: RewardKind, value: string | number): string {
  if (kind === 'coins') return `合金币 ×${value}`;
  const name = kind === 'title' ? TITLES.find(t => t.id === value)?.name
    : kind === 'avatar' ? AVATARS.find(a => a.id === value)?.name
      : PLATES.find(p => p.id === value)?.name;
  const prefix = kind === 'title' ? '称号' : kind === 'avatar' ? '头像' : '铭牌';
  return `${prefix} · ${name ?? value}`;
}

export interface LevelInfo { level: number; cur: number; need: number; next: number; pct: number }

/** Lifetime XP → account level (thresholds grow linearly). */
export function levelInfo(xp: number): LevelInfo {
  let level = 1, rest = Math.max(0, xp);
  let need = 120;
  while (rest >= need && level < 99) { rest -= need; level++; need = 120 + (level - 1) * 70; }
  return { level, cur: rest, need, next: rest + (need - rest), pct: Math.max(0, Math.min(1, rest / need)) };
}

export interface SeasonInfo { level: number; cur: number; need: number; pct: number; maxed: boolean; nextReward?: SeasonTier }

export function seasonInfo(seasonXp: number): SeasonInfo {
  const maxTier = SEASON_TIERS.length;
  const lv = Math.min(maxTier, Math.floor(Math.max(0, seasonXp) / SEASON_XP_PER_TIER) + 1);
  const maxed = lv >= maxTier && seasonXp >= maxTier * SEASON_XP_PER_TIER;
  const base = (lv - 1) * SEASON_XP_PER_TIER;
  const nextReward = SEASON_TIERS.find(t => t.tier === (maxed ? maxTier : lv) && (maxed ? false : true));
  return {
    level: maxed ? maxTier : lv,
    cur: maxed ? SEASON_XP_PER_TIER : Math.max(0, seasonXp - base),
    need: SEASON_XP_PER_TIER,
    pct: maxed ? 1 : Math.max(0, Math.min(1, (seasonXp - base) / SEASON_XP_PER_TIER)),
    maxed,
    nextReward,
  };
}

export interface TaskState { id: string; prog: number; claimed: boolean }

export interface Profile {
  v: 1;
  name: string;
  xp: number;
  coins: number;
  seasonXp: number;
  premium: boolean;
  mech: Record<MechId, { games: number; wins: number; xp: number }>;
  totals: {
    games: number; wins: number; rounds: number; time: number; dealt: number; taken: number;
    parries: number; blocks: number; envKills: number; maxCombo: number; airHits: number;
  };
  pve: { bestWave: number; runs: number; kills: number };
  trials: string[];
  titles: string[];
  avatars: string[];
  plates: string[];
  equip: { title: string; avatar: string; plate: string };
  tutorial: boolean;
  seasonClaims: string[];
  dailyKey: string;
  weeklyKey: string;
  tasks: TaskState[];
  armory: ArmoryProfileState;
}

export interface MatchRewards {
  xp: number;
  coins: number;
  season: number;
  levelBefore: number;
  levelAfter: number;
  seasonBefore: number;
  seasonAfter: number;
  completed: TaskCompletion[];
  record: MatchRecord;
}

export interface TaskCompletion { def: TaskDef; kind: 'daily' | 'weekly' }

const PROFILE_KEY = 'vanta3d_profile_v1';
const HISTORY_KEY = 'vanta3d_history_v1';
export const MAX_HISTORY = 50;

function blankProfile(): Profile {
  const mech = {} as Profile['mech'];
  for (const m of MECH_ORDER) mech[m] = { games: 0, wins: 0, xp: 0 };
  return {
    v: 1, name: '角斗士', xp: 0, coins: 0, seasonXp: 0, premium: false, mech,
    totals: { games: 0, wins: 0, rounds: 0, time: 0, dealt: 0, taken: 0, parries: 0, blocks: 0, envKills: 0, maxCombo: 0, airHits: 0 },
    pve: { bestWave: 0, runs: 0, kills: 0 },
    trials: [],
    titles: ['t_rookie'], avatars: ['core'], plates: ['standard'],
    equip: { title: 't_rookie', avatar: 'core', plate: 'standard' },
    tutorial: false, seasonClaims: [], dailyKey: '', weeklyKey: '', tasks: [],
    armory: createDefaultArmoryProfile(),
  };
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** ISO-ish week key: year + week-of-year (Monday start). */
function weekKey(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function isMech(v: unknown): v is MechId { return typeof v === 'string' && (MECH_ORDER as string[]).includes(v); }
function isMap(v: unknown): v is MapId { return typeof v === 'string' && (MAP_ORDER as string[]).includes(v); }

export class MetaStore {
  private profile: Profile = blankProfile();
  private history: MatchRecord[] = [];
  private flushTimer = 0;

  constructor() {
    this.load();
    this.ensureTasks();
  }

  private load(): void {
    try {
      const raw = storage.readRaw(PROFILE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Partial<Profile>;
        if (s && s.v === 1) {
          const p = blankProfile();
          p.name = typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 16) : p.name;
          const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
          p.xp = num(s.xp, 0); p.coins = num(s.coins, 0); p.seasonXp = num(s.seasonXp, 0);
          p.premium = !!s.premium;
          if (s.mech && typeof s.mech === 'object') {
            for (const m of MECH_ORDER) {
              const e = (s.mech as Record<string, unknown>)[m] as { games?: number; wins?: number; xp?: number } | undefined;
              p.mech[m] = { games: num(e?.games, 0), wins: num(e?.wins, 0), xp: num(e?.xp, 0) };
            }
          }
          if (s.totals && typeof s.totals === 'object') {
            for (const k of Object.keys(p.totals) as (keyof Profile['totals'])[]) p.totals[k] = num(s.totals[k], 0);
          }
          if (s.pve && typeof s.pve === 'object') {
            p.pve.bestWave = num(s.pve.bestWave, 0); p.pve.runs = num(s.pve.runs, 0); p.pve.kills = num(s.pve.kills, 0);
          }
          p.trials = Array.isArray(s.trials) ? s.trials.filter((t): t is string => typeof t === 'string') : [];
          p.titles = Array.isArray(s.titles) ? s.titles.filter(t => TITLES.some(x => x.id === t)) : p.titles;
          p.avatars = Array.isArray(s.avatars) ? s.avatars.filter(a => AVATARS.some(x => x.id === a)) : p.avatars;
          p.plates = Array.isArray(s.plates) ? s.plates.filter(a => PLATES.some(x => x.id === a)) : p.plates;
          if (!p.titles.includes('t_rookie')) p.titles.unshift('t_rookie');
          if (!p.avatars.includes('core')) p.avatars.push('core');
          if (!p.plates.includes('standard')) p.plates.push('standard');
          const eq = s.equip as Partial<Profile['equip']> | undefined;
          p.equip.title = eq && typeof eq.title === 'string' && p.titles.includes(eq.title) ? eq.title : 't_rookie';
          p.equip.avatar = eq && typeof eq.avatar === 'string' && p.avatars.includes(eq.avatar) ? eq.avatar : 'core';
          p.equip.plate = eq && typeof eq.plate === 'string' && p.plates.includes(eq.plate) ? eq.plate : 'standard';
          p.tutorial = !!s.tutorial;
          p.seasonClaims = Array.isArray(s.seasonClaims) ? s.seasonClaims.filter((c): c is string => typeof c === 'string') : [];
          p.dailyKey = typeof s.dailyKey === 'string' ? s.dailyKey : '';
          p.weeklyKey = typeof s.weeklyKey === 'string' ? s.weeklyKey : '';
          p.tasks = Array.isArray(s.tasks)
            ? s.tasks.filter(t => t && typeof t.id === 'string').map(t => ({ id: t.id, prog: num(t.prog, 0), claimed: !!t.claimed }))
            : [];
          if (s.armory && typeof s.armory === 'object') {
            const defArmory = createDefaultArmoryProfile();
            const rawA = s.armory as Partial<ArmoryProfileState>;
            const rawTalents = rawA.talents as Record<string, unknown> | undefined;
            p.armory = {
              talents: {
                emergency_armor: num(rawTalents?.emergency_armor, 0),
                intermission_discount: num(rawTalents?.intermission_discount, 0),
                posture_focus: num(rawTalents?.posture_focus ?? rawTalents?.revive_charge, 0),
              },
              ownedArmoryIds: Array.isArray(rawA.ownedArmoryIds) ? rawA.ownedArmoryIds.filter((x): x is string => typeof x === 'string') : defArmory.ownedArmoryIds,
              equippedHangar: typeof rawA.equippedHangar === 'string' ? rawA.equippedHangar : defArmory.equippedHangar,
              unlockedHonors: Array.isArray(rawA.unlockedHonors) ? rawA.unlockedHonors.filter((x): x is string => typeof x === 'string') : [],
              codexBosses: Array.isArray(rawA.codexBosses) ? rawA.codexBosses.filter((x): x is string => typeof x === 'string') : [],
              codexCards: Array.isArray(rawA.codexCards) ? rawA.codexCards.filter((x): x is string => typeof x === 'string') : [],
              codexRelics: Array.isArray(rawA.codexRelics) ? rawA.codexRelics.filter((x): x is string => typeof x === 'string') : [],
              codexEndings: Array.isArray(rawA.codexEndings) ? rawA.codexEndings.filter((x): x is 'normal' | 'true' => x === 'normal' || x === 'true') : [],
            };
          }
          this.profile = p;
        }
      }
    } catch { /* fallback blank */ }
    try {
      const raw = storage.readRaw(HISTORY_KEY);
      if (raw) {
        const arr = JSON.parse(raw) as MatchRecord[];
        if (Array.isArray(arr)) this.history = arr.filter(r => this.validRecord(r)).slice(0, MAX_HISTORY);
      }
    } catch { this.history = []; }
  }

  private validRecord(r: unknown): r is MatchRecord {
    if (!r || typeof r !== 'object') return false;
    const o = r as Partial<MatchRecord>;
    return typeof o.id === 'string' && typeof o.ts === 'number' && isMech(o.p1) && isMech(o.p2) && isMap(o.mapId) && typeof o.winner === 'number';
  }

  private save(): void {
    storage.writeRaw(PROFILE_KEY, JSON.stringify(this.profile));
  }

  private scheduleSave(): void {
    if (this.flushTimer) return;
    this.flushTimer = window.setTimeout(() => { this.flushTimer = 0; this.save(); }, 400);
  }

  private saveHistory(): void {
    storage.writeRaw(HISTORY_KEY, JSON.stringify(this.history.slice(0, MAX_HISTORY)));
  }

  get p(): Profile { return this.profile; }

  get level(): LevelInfo { return levelInfo(this.profile.xp); }
  get season(): SeasonInfo { return seasonInfo(this.profile.seasonXp); }

  upgradeTalent(talentId: MercyTalentId): boolean {
    const res = upgradeMercyTalent(this.profile.armory, this.profile.coins, talentId);
    if (!res.ok) return false;
    this.profile.coins = res.newCoins;
    this.save();
    return true;
  }

  buyArmory(itemId: string): boolean {
    const res = buyArmoryItem(this.profile.armory, this.profile.coins, itemId);
    if (!res.ok) return false;
    this.profile.coins = res.newCoins;
    this.save();
    return true;
  }

  unlockHonor(honorId: string): boolean {
    const ok = unlockHonorMilestone(this.profile.armory, honorId);
    if (ok) this.save();
    return ok;
  }

  recordCodexEntry(kind: 'boss' | 'card' | 'relic' | 'ending', id: string): void {
    const a = this.profile.armory;
    const arr =
      kind === 'boss'
        ? a.codexBosses
        : kind === 'card'
          ? a.codexCards
          : kind === 'relic'
            ? a.codexRelics
            : a.codexEndings;
    if (!arr.includes(id as never)) {
      (arr as string[]).push(id);
      this.save();
    }
  }

  getCodexProgress(): CodexProgressSummary {
    return computeCodexCompletion(this.profile.armory);
  }

  setName(name: string): void {
    const n = name.trim().slice(0, 16);
    if (!n) return;
    this.profile.name = n;
    this.save();
  }

  setPremium(on: boolean): void {
    this.profile.premium = on;
    this.save();
  }

  setTutorialDone(done: boolean): void {
    this.profile.tutorial = done;
    this.save();
  }

  /** Roll daily / weekly task lists when the calendar day or week changes. */
  ensureTasks(now = new Date()): void {
    const dk = dateKey(now), wk = weekKey(now);
    const p = this.profile;
    let changed = false;
    if (p.dailyKey !== dk) { p.dailyKey = dk; changed = true; }
    if (p.weeklyKey !== wk) { p.weeklyKey = wk; changed = true; }
    if (changed) {
      const keep = new Map<string, TaskState>();
      for (const t of p.tasks) {
        const def = allTasks().find(d => d.id === t.id);
        if (!def) continue;
        const samePeriod = def.kind === 'daily' ? p.dailyKey === dk && t.claimed : p.weeklyKey === wk && t.claimed;
        if (samePeriod) keep.set(t.id, t);
      }
      p.tasks = allTasks().map((def) => {
        const prev = keep.get(def.id);
        return prev ? prev : { id: def.id, prog: 0, claimed: false };
      });
      this.save();
    } else if (p.tasks.length !== allTasks().length) {
      const have = new Set(p.tasks.map(t => t.id));
      for (const def of allTasks()) if (!have.has(def.id)) p.tasks.push({ id: def.id, prog: 0, claimed: false });
      this.save();
    }
  }

  taskState(id: string): TaskState {
    let st = this.profile.tasks.find(t => t.id === id);
    if (!st) { st = { id, prog: 0, claimed: false }; this.profile.tasks.push(st); }
    return st;
  }

  /** Advance every unclaimed task listening to `event`; returns tasks that just completed. */
  taskEvent(event: TaskEvent, n = 1): TaskCompletion[] {
    this.ensureTasks();
    const done: TaskCompletion[] = [];
    for (const def of allTasks()) {
      if (def.event !== event) continue;
      const st = this.taskState(def.id);
      if (st.claimed || st.prog >= def.target) continue;
      const before = st.prog;
      st.prog = Math.min(def.target, st.prog + Math.max(0, n));
      if (before < def.target && st.prog >= def.target) done.push({ def, kind: def.kind });
    }
    if (done.length) this.scheduleSave();
    else this.scheduleSave();
    return done;
  }

  claimTask(id: string): Reward | null {
    this.ensureTasks();
    const def = allTasks().find(d => d.id === id);
    if (!def) return null;
    const st = this.taskState(id);
    if (st.claimed || st.prog < def.target) return null;
    st.claimed = true;
    this.grant(def.reward);
    return { ...def.reward };
  }

  private grant(r: Reward): void {
    const p = this.profile;
    p.xp += Math.max(0, Math.round(r.xp));
    p.coins += Math.max(0, Math.round(r.coins));
    p.seasonXp += Math.max(0, Math.round(r.season));
    this.save();
  }

  /** Record a completed standard / ugc / online match and grant progression rewards. */
  applyMatch(m: MatchOutcome): MatchRewards {
    const p = this.profile;
    const lvB = this.level.level, snB = this.season.level;
    const won = m.winner === 0 || (m.mode === 'guest' && m.winner === 1);
    const xp = 30 + (won ? 35 : 12) + Math.min(30, Math.round(m.duration / 5)) + Math.min(20, m.parries * 2) + Math.min(20, m.maxCombo * 2);
    const coins = 12 + (won ? 18 : 6) + m.envKills * 6;
    const season = 20 + (won ? 15 : 8) + Math.round(m.duration / 8);
    p.xp += xp; p.coins += coins; p.seasonXp += season;
    p.totals.games++; p.totals.rounds += Math.max(1, m.wins[0] + m.wins[1] + (m.reason === 'time' ? 1 : 0));
    p.totals.time += m.duration;
    p.totals.dealt += m.dealt; p.totals.taken += m.taken;
    p.totals.parries += m.parries; p.totals.blocks += m.blocks;
    p.totals.envKills += m.envKills; p.totals.airHits += m.airHits;
    p.totals.maxCombo = Math.max(p.totals.maxCombo, m.maxCombo);
    const mech = p.mech[m.p1];
    mech.games++; mech.xp += xp;
    if (won) { p.totals.wins++; mech.wins++; }
    const completed = [
      ...this.taskEvent('match', 1),
      ...(won ? this.taskEvent('win', 1) : []),
      ...this.taskEvent('damage', Math.round(m.dealt)),
      ...this.taskEvent('parry', m.parries),
      ...this.taskEvent('airHit', m.airHits),
      ...this.taskEvent('envKill', m.envKills),
      ...(m.mode === 'host' || m.mode === 'guest' ? this.taskEvent('online', 1) : []),
    ];
    const record: MatchRecord = {
      id: `m${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      ts: Date.now(), mode: m.mode, p1: m.p1, p2: m.p2, mapId: m.mapId,
      winner: m.winner, wins: [m.wins[0], m.wins[1]], reason: m.reason, duration: m.duration,
      dealt: m.dealt, taken: m.taken, parries: m.parries, blocks: m.blocks,
      maxCombo: m.maxCombo, envKills: m.envKills, airHits: m.airHits, guardBreaks: m.guardBreaks,
    };
    this.history.unshift(record);
    if (this.history.length > MAX_HISTORY) this.history.length = MAX_HISTORY;
    this.save(); this.saveHistory();
    return {
      xp, coins, season,
      levelBefore: lvB, levelAfter: this.level.level,
      seasonBefore: snB, seasonAfter: this.season.level,
      completed, record,
    };
  }

  /** PvE run reward (scales with wave + risk, no PvP power granted). */
  applyPveRun(wave: number, risk: number, kills: number): MatchRewards {
    const p = this.profile;
    const lvB = this.level.level, snB = this.season.level;
    const r = pveRewardSummary(wave, risk);
    p.xp += r.xp; p.coins += r.coins; p.seasonXp += r.season;
    p.pve.runs++; p.pve.kills += kills;
    if (wave > p.pve.bestWave) p.pve.bestWave = wave;
    p.totals.games++; p.totals.time += 0;
    const completed = [...this.taskEvent('pveWave', wave)];
    const record: MatchRecord = {
      id: `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      ts: Date.now(), mode: 'pve', p1: 'blade', p2: 'tank', mapId: 'lava',
      winner: 1, wins: [0, 0], reason: 'wave', duration: 0,
      dealt: 0, taken: 0, parries: 0, blocks: 0, maxCombo: 0, envKills: 0, airHits: 0, guardBreaks: 0,
    };
    this.save();
    return { xp: r.xp, coins: r.coins, season: r.season, levelBefore: lvB, levelAfter: this.level.level, seasonBefore: snB, seasonAfter: this.season.level, completed, record };
  }

  /** Complete a training trial (idempotent). Returns true when newly completed. */
  completeTrial(id: string): TaskCompletion[] {
    if (this.profile.trials.includes(id)) return [];
    this.profile.trials.push(id);
    const completed = this.taskEvent('trial', 1);
    if (this.profile.trials.length >= 12 && !this.profile.titles.includes('t_trial')) this.grantCosmetic('title', 't_trial');
    this.save();
    return completed;
  }

  grantCosmetic(kind: RewardKind, value: string | number): boolean {
    const p = this.profile;
    if (kind === 'coins') { p.coins += Number(value) || 0; this.save(); return true; }
    const id = String(value);
    const list = kind === 'title' ? p.titles : kind === 'avatar' ? p.avatars : p.plates;
    if (list.includes(id)) return false;
    list.push(id);
    this.save();
    return true;
  }

  get trialCount(): number { return this.profile.trials.length; }

  /** Milestone titles for long-term goals. */
  refreshTitles(): void {
    const p = this.profile;
    const add = (id: string): void => { if (!p.titles.includes(id)) p.titles.push(id); };
    if (p.totals.games >= 10) add('t_arena');
    if (p.pve.bestWave >= 10) add('t_pve');
    if (p.seasonXp >= SEASON_XP_PER_TIER * 10) add('t_season');
    if (p.totals.games >= 3 && p.trials.length >= 3) add('t_online');
    this.save();
  }

  claimSeason(tier: number, track: 'free' | 'premium'): { reward: SeasonReward } | { error: string } {
    const p = this.profile;
    const row = SEASON_TIERS.find(t => t.tier === tier);
    if (!row) return { error: '无此层级' };
    const key = `${track}:${tier}`;
    if (p.seasonClaims.includes(key)) return { error: '已领取' };
    const reachedTier = Math.min(SEASON_TIERS.length, Math.floor(p.seasonXp / SEASON_XP_PER_TIER) + 1);
    if (tier > reachedTier || p.seasonXp < (tier - 1) * SEASON_XP_PER_TIER) return { error: '赛季经验不足' };
    if (track === 'premium' && !p.premium) return { error: '高级轨道未解锁' };
    const reward = track === 'free' ? row.free : row.premium;
    if (!this.grantCosmetic(reward.kind, reward.value)) {
      // duplicate cosmetic → convert to coins
      p.coins += 40;
    }
    p.seasonClaims.push(key);
    this.save();
    return { reward };
  }

  equip(kind: 'title' | 'avatar' | 'plate', id: string): boolean {
    const p = this.profile;
    if (kind === 'title' && !p.titles.includes(id)) return false;
    if (kind === 'avatar' && !p.avatars.includes(id)) return false;
    if (kind === 'plate' && !p.plates.includes(id)) return false;
    p.equip[kind] = id;
    this.save();
    return true;
  }

  // ---- match history ----

  getHistory(): MatchRecord[] { return this.history.slice(); }

  addHistory(rec: MatchRecord): void {
    this.history.unshift(rec);
    if (this.history.length > MAX_HISTORY) this.history.length = MAX_HISTORY;
    this.saveHistory();
  }

  clearHistory(): void {
    this.history = [];
    this.saveHistory();
  }

  exportHistory(): string {
    return JSON.stringify({ v: 1, ts: Date.now(), list: this.history }, null, 0);
  }

  /** Merge an exported history file into local history. Throws on malformed input. */
  importHistory(json: string): number {
    let data: unknown;
    try { data = JSON.parse(json); } catch { throw new Error('战绩文件不是有效的 JSON'); }
    const obj = data as { v?: number; list?: unknown };
    const list = Array.isArray(obj) ? obj : obj && obj.v === 1 && Array.isArray(obj.list) ? obj.list : null;
    if (!list) throw new Error('战绩文件格式不符（缺少 list 数组）');
    const seen = new Set(this.history.map(r => r.id));
    let added = 0;
    for (const raw of list) {
      if (!this.validRecord(raw) || seen.has(raw.id)) continue;
      seen.add(raw.id);
      this.history.push(raw);
      added++;
    }
    this.history.sort((a, b) => b.ts - a.ts);
    if (this.history.length > MAX_HISTORY) this.history.length = MAX_HISTORY;
    this.saveHistory();
    return added;
  }

  /** Reset all local progression (used by tests / troubleshooting). */
  resetAll(): void {
    this.profile = blankProfile();
    this.history = [];
    this.ensureTasks();
    this.save(); this.saveHistory();
  }

  /** Convenience labels for history rows. */
  static modeLabel(mode: string): string {
    switch (mode) {
      case 'single': return '单人挑战';
      case 'local': return '旧版对战';
      case 'host': return '联机房主';
      case 'guest': return '联机客机';
      case 'pve': return '破阵试炼';
      case 'ugc': return '自定义规则';
      case 'training': return '训练实验室';
      case 'replay': return '回放';
      case 'sandbox': return '试炼场';
      default: return mode;
    }
  }

  static recordTitle(r: MatchRecord): string {
    const a = MECHS[r.p1]?.name ?? r.p1, b = MECHS[r.p2]?.name ?? r.p2;
    if (r.mode === 'pve') return `破阵试炼 · 清空 ${r.wins[1] || 0} 波`;
    return `${a} vs ${b}`;
  }

  static mapName(mapId: string): string {
    return MAPS[mapId as MapId]?.name ?? mapId;
  }
}

export const meta = new MetaStore();

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    storage.writeRaw(PROFILE_KEY, JSON.stringify(meta.p));
  });
}
