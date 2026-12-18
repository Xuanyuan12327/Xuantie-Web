import type { InputState } from '../input';
import { emptyInput } from '../input';
import { MAP_ORDER, MECH_ORDER, type MapId, type MechId } from '../config';
import { storage } from '../io/Storage';
import {
  REPLAY_PROTOCOL_VERSION,
  currentReplayVersions,
  type VersionSet,
} from '../sim/Version';

export const REPLAY_STORAGE_KEY = 'vanta3d_replays_v1';
export const MAX_REPLAYS = 8;
export const PACK_MOVE_SCALE = 1000;
export const PACK_AIM_SCALE = 100;
export const MAX_REPLAY_STEPS = 400000;
const MAX_REPLAY_FRAMES = 200000;
const MAX_CHECKPOINTS = 2000;
const BTN_MASK_LIMIT = (1 << 14) - 1;

/** Quantised logical input: [mx*1000, mz*1000, aimX*100, aimZ*100, aimY*100, buttonMask]. */
export type PackedInput = [number, number, number, number, number, number];

export interface ReplayFrame {
  n: number;
  a: PackedInput;
  b: PackedInput;
  /** time scale of the recorded fixed step (hitstop / slow-mo) */
  s: number;
}

export interface ReplayCheckpoint {
  /** 1-based completed fixed step index */
  n: number;
  h: number;
}

export interface ReplayRuleSnapshot {
  dmgMul: number;
  cdMul: number;
  energyMul: number;
  noHazard: boolean;
}

/** Protocol v3 replay (current). */
export interface ReplayData {
  v: 3;
  id: string;
  ts: number;
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  mode: string;
  difficulty: number;
  bestOf: number;
  seed: number;
  rule?: ReplayRuleSnapshot;
  hpMul?: number;
  versions: VersionSet;
  winner: number;
  wins: [number, number];
  duration: number;
  stepCount: number;
  frames: ReplayFrame[];
  checkpoints: ReplayCheckpoint[];
  finalHash: number;
  label?: string;
}

/** Legacy v1 replay kept on disk only so the UI can flag it as incompatible. */
export interface LegacyReplayV1 {
  v: 1;
  id: string;
  ts: number;
  p1?: string;
  p2?: string;
  mapId?: string;
  mode?: string;
  duration?: number;
  stepCount?: number;
  frames: unknown[];
  label?: string;
}

/** Legacy v2 replay kept on disk only so the UI can flag it as incompatible. */
export interface LegacyReplayV2 {
  v: 2;
  id: string;
  ts: number;
  p1?: string;
  p2?: string;
  mapId?: string;
  mode?: string;
  duration?: number;
  stepCount?: number;
  frames: unknown[];
  label?: string;
}

export interface ReplayEntry {
  id: string;
  ts: number;
  compatible: boolean;
  reason?: string;
  data: ReplayData | LegacyReplayV1 | LegacyReplayV2;
}

export type ReplayFinishMeta = Omit<
  ReplayData,
  'v' | 'id' | 'ts' | 'versions' | 'stepCount' | 'frames' | 'checkpoints' | 'finalHash'
>;

const BTN_KEYS = [
  'basic', 'basicPress', 'guard', 'dash', 'q', 'e', 'r',
  'jump', 'jumpHeld', 'down', 'quickFall', 'interact', 'overdrive', 'lockTarget',
] as const;

export function packInput(inp: InputState): PackedInput {
  let mask = 0;
  for (let i = 0; i < BTN_KEYS.length; i++) if (inp[BTN_KEYS[i]]) mask |= 1 << i;
  return [
    Math.round(inp.mx * PACK_MOVE_SCALE),
    Math.round(inp.mz * PACK_MOVE_SCALE),
    Math.round(inp.aimX * PACK_AIM_SCALE),
    Math.round(inp.aimZ * PACK_AIM_SCALE),
    Math.round(inp.aimY * PACK_AIM_SCALE),
    mask,
  ];
}

export function unpackInput(p: PackedInput): InputState {
  const o = emptyInput();
  o.mx = p[0] / PACK_MOVE_SCALE;
  o.mz = p[1] / PACK_MOVE_SCALE;
  o.aimX = p[2] / PACK_AIM_SCALE;
  o.aimZ = p[3] / PACK_AIM_SCALE;
  o.aimY = p[4] / PACK_AIM_SCALE;
  for (let i = 0; i < BTN_KEYS.length; i++) o[BTN_KEYS[i]] = (p[5] & (1 << i)) !== 0;
  return o;
}

/** Run-length encoder for fixed simulation steps (both players' logical inputs + step scale). */
export class ReplayRecorder {
  frames: ReplayFrame[] = [];
  stepCount = 0;
  checkpoints: ReplayCheckpoint[] = [];
  finalHash = 0;
  private lastKey = '';

  pushPacked(pa: PackedInput, pb: PackedInput, scale: number): void {
    const sc = Math.round(scale * 100) / 100;
    const key = `${pa.join(',')}|${pb.join(',')}|${sc}`;
    const last = this.frames[this.frames.length - 1];
    if (key === this.lastKey && last) {
      last.n++;
    } else {
      this.lastKey = key;
      this.frames.push({ n: 1, a: pa, b: pb, s: sc });
    }
    this.stepCount++;
  }

  push(a: InputState, b: InputState, scale: number): void {
    this.pushPacked(packInput(a), packInput(b), scale);
  }

  addCheckpoint(step: number, hash: number): void {
    if (step <= 0 || this.checkpoints.length >= MAX_CHECKPOINTS) return;
    this.checkpoints.push({ n: step, h: hash >>> 0 });
  }

  setFinalHash(hash: number): void {
    this.finalHash = hash >>> 0;
  }

  finish(meta: ReplayFinishMeta): ReplayData {
    return {
      v: 3,
      id: `r${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      ts: Date.now(),
      ...meta,
      seed: meta.seed >>> 0,
      versions: currentReplayVersions(),
      stepCount: this.stepCount,
      frames: this.frames,
      checkpoints: this.checkpoints,
      finalHash: this.finalHash,
    };
  }
}

/** Sequential step cursor over the RLE frames (used by replay mode and dummy step-playback). */
export class ReplayCursor {
  private fi = 0;
  private remain = 0;
  private cpIdx = 0;
  index = 0;

  constructor(private data: ReplayData) {
    if (data.frames.length) this.remain = data.frames[0].n;
  }

  get done(): boolean {
    return this.fi >= this.data.frames.length;
  }

  get total(): number {
    return this.data.stepCount;
  }

  get finalHash(): number {
    return this.data.finalHash;
  }

  /** Expected state hash after completing `step` (1-based), or null when no checkpoint is stored there. */
  checkpointFor(step: number): number | null {
    const cps = this.data.checkpoints;
    while (this.cpIdx < cps.length && cps[this.cpIdx].n < step) this.cpIdx++;
    return this.cpIdx < cps.length && cps[this.cpIdx].n === step ? cps[this.cpIdx].h : null;
  }

  next(): { a: InputState; b: InputState; s: number } | null {
    if (this.done) return null;
    const f = this.data.frames[this.fi];
    const out = { a: unpackInput(f.a), b: unpackInput(f.b), s: f.s };
    this.remain--;
    this.index++;
    if (this.remain <= 0) {
      this.fi++;
      if (this.fi < this.data.frames.length) this.remain = this.data.frames[this.fi].n;
    }
    return out;
  }
}

// ---- validation ----

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

function validPacked(p: unknown): p is PackedInput {
  if (!Array.isArray(p) || p.length !== 6) return false;
  for (let i = 0; i < 6; i++) if (!isInt(p[i])) return false;
  const [mx, mz, ax, az, ay, mask] = p as number[];
  if (mx < -PACK_MOVE_SCALE * 1.5 || mx > PACK_MOVE_SCALE * 1.5) return false;
  if (mz < -PACK_MOVE_SCALE * 1.5 || mz > PACK_MOVE_SCALE * 1.5) return false;
  if (Math.abs(ax) > 2e6 || Math.abs(az) > 2e6 || Math.abs(ay) > 2e6) return false;
  if (mask < 0 || mask > BTN_MASK_LIMIT) return false;
  return true;
}

function validRule(v: unknown): v is ReplayRuleSnapshot {
  if (!v || typeof v !== 'object') return false;
  const r = v as Partial<ReplayRuleSnapshot>;
  return isFiniteNum(r.dmgMul) && isFiniteNum(r.cdMul) && isFiniteNum(r.energyMul)
    && r.dmgMul > 0.05 && r.dmgMul < 10 && r.cdMul > 0.05 && r.cdMul < 10 && r.energyMul > 0.05 && r.energyMul < 10
    && typeof r.noHazard === 'boolean';
}

function validVersions(v: unknown): v is VersionSet {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<VersionSet>;
  return typeof o.build === 'string' && o.build.length > 0 && o.build.length <= 64
    && isInt(o.sim) && isInt(o.rules) && isInt(o.maps) && isInt(o.mechs) && isInt(o.protocol);
}

/** Strict structural + numeric validation for protocol v3 replays. */
export function validateReplayData(v: unknown): v is ReplayData {
  if (!v || typeof v !== 'object') return false;
  const r = v as Partial<ReplayData>;
  if (r.v !== 3) return false;
  if (typeof r.id !== 'string' || r.id.length === 0 || r.id.length > 64) return false;
  if (!isFiniteNum(r.ts) || r.ts < 0) return false;
  if (typeof r.p1 !== 'string' || !(MECH_ORDER as string[]).includes(r.p1)) return false;
  if (typeof r.p2 !== 'string' || !(MECH_ORDER as string[]).includes(r.p2)) return false;
  if (typeof r.mapId !== 'string' || !(MAP_ORDER as string[]).includes(r.mapId)) return false;
  if (typeof r.mode !== 'string' || r.mode.length === 0 || r.mode.length > 24) return false;
  if (!isInt(r.difficulty) || r.difficulty < 0 || r.difficulty > 8) return false;
  if (!isInt(r.bestOf) || r.bestOf < 1 || r.bestOf > 9) return false;
  if (!isInt(r.seed)) return false;
  if (r.rule !== undefined && !validRule(r.rule)) return false;
  if (r.hpMul !== undefined && (!isFiniteNum(r.hpMul) || r.hpMul < 0.25 || r.hpMul > 4)) return false;
  if (!validVersions(r.versions)) return false;
  if (!isInt(r.winner) || r.winner < -1 || r.winner > 1) return false;
  if (!Array.isArray(r.wins) || r.wins.length !== 2 || !isInt(r.wins[0]) || !isInt(r.wins[1]) || r.wins[0] < 0 || r.wins[1] < 0) return false;
  if (!isFiniteNum(r.duration) || r.duration < 0 || r.duration > 86400) return false;
  if (!isInt(r.stepCount) || r.stepCount <= 0 || r.stepCount > MAX_REPLAY_STEPS) return false;
  if (!Array.isArray(r.frames) || r.frames.length === 0 || r.frames.length > MAX_REPLAY_FRAMES) return false;
  let total = 0;
  for (const f of r.frames) {
    if (!f || typeof f !== 'object') return false;
    const fr = f as Partial<ReplayFrame>;
    if (!isInt(fr.n) || fr.n <= 0 || fr.n > MAX_REPLAY_STEPS) return false;
    if (!isFiniteNum(fr.s) || fr.s < 0.05 || fr.s > 4) return false;
    if (!validPacked(fr.a) || !validPacked(fr.b)) return false;
    total += fr.n;
    if (total > MAX_REPLAY_STEPS) return false;
  }
  if (total !== r.stepCount) return false;
  if (!Array.isArray(r.checkpoints) || r.checkpoints.length > MAX_CHECKPOINTS) return false;
  let prevN = 0;
  for (const c of r.checkpoints) {
    if (!c || typeof c !== 'object') return false;
    const cp = c as Partial<ReplayCheckpoint>;
    if (!isInt(cp.n) || cp.n <= prevN || cp.n > r.stepCount) return false;
    if (!isInt(cp.h) || cp.h < 0 || cp.h > 0xffffffff) return false;
    prevN = cp.n;
  }
  if (!isInt(r.finalHash) || r.finalHash < 0 || r.finalHash > 0xffffffff) return false;
  if (r.label !== undefined && (typeof r.label !== 'string' || r.label.length > 120)) return false;
  return true;
}

export function isLegacyV1(v: unknown): v is LegacyReplayV1 {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<LegacyReplayV1>;
  return o.v === 1 && typeof o.id === 'string' && o.id.length > 0 && o.id.length <= 64 && Array.isArray(o.frames);
}

export function isLegacyV2(v: unknown): v is LegacyReplayV2 {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<LegacyReplayV2>;
  return o.v === 2 && typeof o.id === 'string' && o.id.length > 0 && o.id.length <= 64 && Array.isArray(o.frames);
}

/** Protocol / version compatibility of a structurally valid v2 replay against this build. */
export function replayCompatibility(data: ReplayData): { ok: boolean; reason?: string } {
  const cur = currentReplayVersions();
  const v = data.versions;
  if (v.protocol !== REPLAY_PROTOCOL_VERSION) return { ok: false, reason: `回放协议 v${v.protocol} 不受支持（当前 v${REPLAY_PROTOCOL_VERSION}）` };
  if (v.sim !== cur.sim || v.rules !== cur.rules || v.maps !== cur.maps || v.mechs !== cur.mechs) {
    return { ok: false, reason: `回放版本不匹配（${v.build} ≠ ${cur.build}）` };
  }
  return { ok: true };
}

// ---- persistence ----

function readRawList(): unknown[] {
  const raw = storage.readRaw(REPLAY_STORAGE_KEY);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/** All stored entries: compatible v3 replays plus legacy v1/v2 entries flagged as incompatible. */
export function listReplayEntries(): ReplayEntry[] {
  const out: ReplayEntry[] = [];
  for (const item of readRawList()) {
    if (validateReplayData(item)) {
      const compat = replayCompatibility(item);
      out.push({ id: item.id, ts: item.ts, compatible: compat.ok, reason: compat.reason, data: item });
    } else if (isLegacyV2(item)) {
      out.push({ id: item.id, ts: isFiniteNum(item.ts) ? item.ts : 0, compatible: false, reason: '历史归档版本，无法在当前引擎播放', data: item });
    } else if (isLegacyV1(item)) {
      out.push({ id: item.id, ts: isFiniteNum(item.ts) ? item.ts : 0, compatible: false, reason: '旧版本回放，不可播放', data: item });
    }
  }
  return out.sort((a, b) => b.ts - a.ts);
}

export function listReplays(): ReplayData[] {
  return listReplayEntries().filter(e => e.compatible).map(e => e.data as ReplayData);
}

export function getReplayEntry(id: string): ReplayEntry | null {
  return listReplayEntries().find(e => e.id === id) ?? null;
}

export function getReplay(id: string): ReplayData | null {
  const e = getReplayEntry(id);
  return e && e.compatible ? (e.data as ReplayData) : null;
}

function writeReplays(list: unknown[]): boolean {
  return storage.writeRaw(REPLAY_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_REPLAYS)));
}

export function saveReplay(data: ReplayData): boolean {
  if (!validateReplayData(data)) return false;
  const raw = readRawList().filter(r => {
    const id = r && typeof r === 'object' ? (r as { id?: unknown }).id : undefined;
    return id !== data.id;
  });
  raw.unshift(data);
  raw.sort((a, b) => ((b as { ts?: number })?.ts ?? 0) - ((a as { ts?: number })?.ts ?? 0));
  // drop oldest until the write fits the storage quota
  while (raw.length > 0) {
    if (writeReplays(raw)) return true;
    raw.pop();
  }
  return false;
}

export function deleteReplay(id: string): void {
  writeReplays(readRawList().filter(r => !(r && typeof r === 'object' && (r as { id?: unknown }).id === id)));
}

export function clearReplays(): void {
  storage.removeRaw(REPLAY_STORAGE_KEY);
}

export function replaySizeKB(data: ReplayData | LegacyReplayV1 | LegacyReplayV2): number {
  try {
    return Math.round(JSON.stringify(data).length / 1024);
  } catch {
    return 0;
  }
}
