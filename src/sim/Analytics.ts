/**
 * Local gameplay analytics: event counters + balance metrics persisted in localStorage.
 * Nothing leaves the device; it backs the career "数据" panel and balance tuning.
 */
export type BattleAnalyticsType =
  | 'match_start' | 'round_start' | 'hit' | 'block' | 'perfect_block' | 'dash_cancel'
  | 'jump_cancel' | 'air_hit' | 'launch' | 'slam_kill' | 'wall_bounce' | 'hazard_kill'
  | 'objective_capture' | 'overdrive' | 'combo_break' | 'round_end' | 'match_end'
  | 'sudden_death' | 'time_up' | 'console_break' | 'pve_kill' | 'pve_wave'
  | 'training_trial' | 'replay_save' | 'signal' | 'match_abandon';

export type AnalyticsData = Record<string, number | string | undefined>;

interface AnalyticsState {
  v: 1;
  events: Record<string, number>;
  sums: Record<string, number>;
  picks: Record<string, number>;
  wins: Record<string, number>;
  first: number;
  last: number;
}

const KEY = 'vanta3d_analytics_v1';
const MAX_SUM_KEYS = 160;

function blank(): AnalyticsState {
  return { v: 1, events: {}, sums: {}, picks: {}, wins: {}, first: Date.now(), last: Date.now() };
}

function load(): AnalyticsState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const s = JSON.parse(raw) as Partial<AnalyticsState>;
    if (!s || s.v !== 1) return blank();
    return {
      v: 1,
      events: s.events && typeof s.events === 'object' ? { ...s.events } : {},
      sums: s.sums && typeof s.sums === 'object' ? { ...s.sums } : {},
      picks: s.picks && typeof s.picks === 'object' ? { ...s.picks } : {},
      wins: s.wins && typeof s.wins === 'object' ? { ...s.wins } : {},
      first: typeof s.first === 'number' ? s.first : Date.now(),
      last: typeof s.last === 'number' ? s.last : Date.now(),
    };
  } catch {
    return blank();
  }
}

let state: AnalyticsState = load();
let flushTimer = 0;

function flush(): void {
  if (flushTimer) { globalThis.clearTimeout(flushTimer); flushTimer = 0; }
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota */ }
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = globalThis.setTimeout(flush, 1500) as unknown as number;
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { if (flushTimer) flush(); });
}

export function trackAnalytic(type: string, data?: AnalyticsData): void {
  state.events[type] = (state.events[type] ?? 0) + 1;
  if (data) {
    for (const k of Object.keys(data)) {
      const v = data[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const key = `${type}.${k}`;
      if (!(key in state.sums) && Object.keys(state.sums).length >= MAX_SUM_KEYS) continue;
      state.sums[key] = (state.sums[key] ?? 0) + v;
    }
  }
  state.last = Date.now();
  scheduleFlush();
}

/** Record a finished match for pick / win-rate breakdowns. */
export function trackMatchResult(mech: string, won: boolean): void {
  state.picks[mech] = (state.picks[mech] ?? 0) + 1;
  if (won) state.wins[mech] = (state.wins[mech] ?? 0) + 1;
  state.last = Date.now();
  scheduleFlush();
}

export interface AnalyticsSummary {
  totalEvents: number;
  matches: number;
  avgRoundSec: number;
  timeUpRatio: number;
  parryRate: number;
  cancelRate: number;
  airHitRatio: number;
  envKillRatio: number;
  objCapture: number;
  consoleBreak: number;
  pveKills: number;
  suddenDeath: number;
  perMech: { mech: string; picks: number; wins: number; winRate: number; rate: number }[];
  since: number;
}

const sumOf = (type: string, field: string): number => state.sums[`${type}.${field}`] ?? 0;
const count = (type: string): number => state.events[type] ?? 0;

export function getAnalyticsSummary(): AnalyticsSummary {
  const matches = count('match_end');
  const hits = count('hit');
  const blocks = count('block');
  const perfect = count('perfect_block');
  const picks = Object.values(state.picks).reduce((a, b) => a + b, 0) || 1;
  const perMech = Object.keys(state.picks).map((mech) => {
    const p = state.picks[mech] ?? 0;
    const w = state.wins[mech] ?? 0;
    return { mech, picks: p, wins: w, winRate: p > 0 ? w / p : 0, rate: p / picks };
  }).sort((a, b) => b.picks - a.picks);
  return {
    totalEvents: Object.values(state.events).reduce((a, b) => a + b, 0),
    matches,
    avgRoundSec: count('round_end') > 0 ? sumOf('round_end', 'dur') / count('round_end') : 0,
    timeUpRatio: count('round_end') > 0 ? count('time_up') / count('round_end') : 0,
    parryRate: blocks + perfect > 0 ? perfect / (blocks + perfect) : 0,
    cancelRate: hits > 0 ? (count('dash_cancel') + count('jump_cancel')) / hits : 0,
    airHitRatio: hits > 0 ? count('air_hit') / hits : 0,
    envKillRatio: matches > 0 ? count('hazard_kill') / matches : 0,
    objCapture: count('objective_capture'),
    consoleBreak: count('console_break'),
    pveKills: count('pve_kill'),
    suddenDeath: count('sudden_death'),
    perMech,
    since: state.first,
  };
}

export function getAnalyticsEvents(): Record<string, number> {
  return { ...state.events };
}

export function getAnalyticsSums(): Record<string, number> {
  return { ...state.sums };
}

export function resetAnalytics(): void {
  state = blank();
  flush();
}

export function flushAnalytics(): void {
  flush();
}

// ---- S44 Opt-in Anonymous Telemetry & Crash Reporting ----

export type TelemetryConsent = 'undecided' | 'opted_in' | 'opted_out';
const CONSENT_KEY = 'vanta3d_telemetry_consent_v1';
const CRASH_KEY = 'vanta3d_crash_buffer_v1';
const MAX_CRASH_ENTRIES = 12;

let consentCache: TelemetryConsent | null = null;

export function getTelemetryConsent(): TelemetryConsent {
  if (consentCache) return consentCache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CONSENT_KEY) : null;
    if (raw === 'opted_in' || raw === 'opted_out' || raw === 'undecided') {
      consentCache = raw;
      return raw;
    }
  } catch { /* ignore */ }
  consentCache = 'undecided';
  return 'undecided';
}

export function setTelemetryConsent(next: TelemetryConsent): void {
  consentCache = next;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CONSENT_KEY, next);
  } catch { /* ignore */ }
}

export interface SanitizedCrashEntry {
  ts: number;
  name: string;
  message: string;
}

const crashBuffer: SanitizedCrashEntry[] = [];

export function recordCrashStack(err: unknown): SanitizedCrashEntry {
  const name = err instanceof Error ? err.name.slice(0, 48) : 'UnknownError';
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  // Strip any file paths / home directories from crash strings to stay strictly anonymous
  const sanitized = rawMsg.replace(/[A-Za-z]:\\[^\s]+|\/home\/[^\s]+|\/Users\/[^\s]+/g, '<path>').slice(0, 220);
  const entry: SanitizedCrashEntry = { ts: Date.now(), name, message: sanitized };
  crashBuffer.push(entry);
  if (crashBuffer.length > MAX_CRASH_ENTRIES) crashBuffer.shift();
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CRASH_KEY, JSON.stringify(crashBuffer));
  } catch { /* ignore */ }
  return entry;
}

export function getRecordedCrashStacks(): readonly SanitizedCrashEntry[] {
  return crashBuffer.slice();
}

export interface AnonymousTelemetryPayload {
  schema: 'xuantie_telemetry_v1';
  ts: number;
  events: Record<string, number>;
  picks: Record<string, number>;
  wins: Record<string, number>;
  crashes: SanitizedCrashEntry[];
}

export function buildAnonymousTelemetryPayload(): AnonymousTelemetryPayload {
  return {
    schema: 'xuantie_telemetry_v1',
    ts: Date.now(),
    events: { ...state.events },
    picks: { ...state.picks },
    wins: { ...state.wins },
    crashes: crashBuffer.slice(),
  };
}

export async function flushTelemetryIfConsented(
  endpoint: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ sent: boolean; reason?: 'not_consented' | 'network_error' }> {
  if (getTelemetryConsent() !== 'opted_in') {
    return { sent: false, reason: 'not_consented' };
  }
  try {
    const payload = buildAnonymousTelemetryPayload();
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok ? { sent: true } : { sent: false, reason: 'network_error' };
  } catch {
    return { sent: false, reason: 'network_error' };
  }
}
