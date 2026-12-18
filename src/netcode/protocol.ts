/**
 * 联机协议 v2：信封（版本/序号/时间戳/确认号）、载荷大小上限、
 * 输入与快照的字段级校验、版本握手与控制消息校验。
 * 纯函数实现，便于单元测试（不依赖 WebRTC / DOM）。
 */
import type { InputState } from '../input';
import { emptyInput } from '../input';
import type { Snapshot } from '../battle';
import { MAP_ORDER, MECH_ORDER, type MapId, type MechId } from '../config';
import type { BattleRule } from '../sim/Rules';
import { normalizeCoreId, type CoreId } from '../sim/TacticalCores';
import { BUILD_TAG, NET_PROTOCOL_VERSION } from '../sim/Version';

export const MAX_MSG_BYTES = 48 * 1024;
export const MAX_SNAP_PROJS = 128;
export const MAX_SNAP_AOES = 64;
export const MAX_SNAP_EVENTS = 96;

export const NET_MSG_TYPES = [
  'in', 'snap', 'ping', 'pong', 'hello', 'hello-ok', 'hello-err',
  'start', 'again', 'signal',
] as const;
export type NetMsgType = typeof NET_MSG_TYPES[number];

export interface NetEnvelope {
  v: number;
  t: NetMsgType;
  seq: number;
  ts: number;
  /** 接收方输入序号确认（仅 snap 信封携带） */
  ack?: number;
  d?: unknown;
}

export type HelloPayload = { v: number; build: string };
export type NetHandshakeState = 'pending' | 'ok' | 'failed';

export interface NetStats {
  txMsgs: number;
  rxMsgs: number;
  txBytes: number;
  rxBytes: number;
  dropInvalid: number;
  dropOldInput: number;
  dropOldSnap: number;
  dropOversize: number;
  protoErrors: number;
  inputSeq: number;
  snapSeq: number;
  lastInputSeq: number;
  lastSnapSeq: number;
  lastAckSeq: number;
  peerVersion: number | null;
  peerBuild: string | null;
  handshake: NetHandshakeState;
}

export function freshNetStats(): NetStats {
  return {
    txMsgs: 0, rxMsgs: 0, txBytes: 0, rxBytes: 0,
    dropInvalid: 0, dropOldInput: 0, dropOldSnap: 0, dropOversize: 0, protoErrors: 0,
    inputSeq: 0, snapSeq: 0, lastInputSeq: 0, lastSnapSeq: 0, lastAckSeq: 0,
    peerVersion: null, peerBuild: null, handshake: 'pending',
  };
}

/** UTF-8 byte length of a string (browser + Node safe). */
export function utf8Bytes(s: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  return s.length;
}

const MSG_TYPE_SET = new Set<string>(NET_MSG_TYPES);

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/**
 * Parse & validate an inbound envelope. Envelope version `v` is preserved so the
 * handshake can detect and report version mismatches instead of silently failing.
 */
export function parseEnvelope(raw: unknown): { ok: true; msg: NetEnvelope } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'not-string' };
  if (raw.length === 0) return { ok: false, error: 'empty' };
  if (utf8Bytes(raw) > MAX_MSG_BYTES) return { ok: false, error: 'oversize' };
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return { ok: false, error: 'json' }; }
  if (!isObj(v)) return { ok: false, error: 'not-object' };
  if (!isInt(v.v) || v.v < 0 || v.v > 1000) return { ok: false, error: 'bad-version' };
  if (typeof v.t !== 'string' || !MSG_TYPE_SET.has(v.t)) return { ok: false, error: 'bad-type' };
  if (!isInt(v.seq) || v.seq < 0 || v.seq > 0x7fffffff) return { ok: false, error: 'bad-seq' };
  if (!isNum(v.ts) || v.ts < 0 || v.ts > 4e12) return { ok: false, error: 'bad-ts' };
  let ack: number | undefined;
  if (v.ack !== undefined) {
    if (!isInt(v.ack) || v.ack < 0 || v.ack > 0x7fffffff) return { ok: false, error: 'bad-ack' };
    ack = v.ack;
  }
  return {
    ok: true,
    msg: { v: v.v, t: v.t as NetMsgType, seq: v.seq, ts: v.ts, ack, d: v.d },
  };
}

/** Serialise an envelope with a byte budget check. */
export function encodeEnvelope(
  t: NetMsgType,
  seq: number,
  ts: number,
  d?: unknown,
  ack?: number,
  version = NET_PROTOCOL_VERSION,
): { ok: true; raw: string; bytes: number } | { ok: false; bytes: number } {
  const msg: Record<string, unknown> = { v: version, t, seq, ts };
  if (ack !== undefined) msg.ack = ack;
  if (d !== undefined) msg.d = d;
  const raw = JSON.stringify(msg);
  const bytes = utf8Bytes(raw);
  if (bytes > MAX_MSG_BYTES) return { ok: false, bytes };
  return { ok: true, raw, bytes };
}

// ---------- input ----------

const INPUT_NUM_KEYS = ['mx', 'mz', 'aimX', 'aimZ', 'aimY'] as const;
const INPUT_BTN_KEYS = [
  'basic', 'basicPress', 'guard', 'dash', 'q', 'e', 'r',
  'jump', 'jumpHeld', 'down', 'quickFall', 'interact', 'overdrive', 'lockTarget',
] as const;

/** Validate an inbound input payload and rebuild it on a clean object. */
export function sanitizeInput(v: unknown): InputState | null {
  if (!isObj(v)) return null;
  const out = emptyInput();
  for (const k of INPUT_NUM_KEYS) {
    const x = v[k];
    if (!isNum(x)) return null;
    if (k === 'mx' || k === 'mz') { if (Math.abs(x) > 2) return null; }
    else if (Math.abs(x) > 1e5) return null;
    out[k] = x;
  }
  for (const k of INPUT_BTN_KEYS) {
    const b = v[k];
    if (b === undefined) { out[k] = false; continue; }
    if (typeof b !== 'boolean') return null;
    out[k] = b;
  }
  return out;
}

// ---------- snapshot ----------

const FIGHTER_SNAP_NUM_KEYS = [
  'x', 'z', 'yaw', 'hp', 'en', 'st', 'stT', 'aT', 'cs', 'cT', 'cst', 'dcd', 'inv',
  'sT', 'sM', 'fl', 'dr', 'sp', 'ft', 'al', 'dt', 'g', 'gb', 'dl', 'tk',
  'y', 'vy', 'gr', 'gi', 'jc', 'adc', 'lt', 'ah', 'pr', 'ff', 'ad', 'hov', 'cm',
  'od', 'odt', 'odu', 'bu', 'pt', 'pc', 'gcd', 'am', 'bc', 'pa', 'bl', 'gbk', 'aih', 'ek',
] as const;

const PROJ_FIELDS: Record<string, 'num' | 'kind'> = {
  id: 'num', o: 'num', kind: 'kind', x: 'num', y: 'num', z: 'num', vx: 'num', vy: 'num', vz: 'num',
  gv: 'num', c: 'num', r: 'num', t: 'num', dur: 'num', sx: 'num', sz: 'num', tx: 'num', tz: 'num',
  y0: 'num', ty: 'num',
};
const AOE_FIELDS = ['id', 'o', 'x', 'z', 'r', 'delay', 't', 'c'] as const;

function validFighterSnap(v: unknown): boolean {
  if (!isObj(v)) return false;
  for (const k of FIGHTER_SNAP_NUM_KEYS) {
    if (!isNum(v[k])) return false;
  }
  const st = v.st as number;
  if (!isInt(st) || st < 0 || st > 15) return false;
  const al = v.al as number, gr = v.gr as number, g = v.g as number;
  for (const flag of [al, gr, g, v.ff, v.ad, v.hov, v.odu, v.bu]) {
    if (flag !== 0 && flag !== 1) return false;
  }
  const sk = v.sk;
  if (!Array.isArray(sk) || sk.length !== 3 || !sk.every(isNum)) return false;
  if ((v.hp as number) < -1 || (v.hp as number) > 1e6 || (v.en as number) < -1 || (v.en as number) > 1e6) return false;
  return true;
}

function validProjSnap(v: unknown): boolean {
  if (!isObj(v)) return false;
  for (const k of Object.keys(PROJ_FIELDS)) {
    if (PROJ_FIELDS[k] === 'kind') {
      if (v.kind !== 'bolt' && v.kind !== 'rail' && v.kind !== 'bomb') return false;
    } else if (!isNum(v[k])) return false;
  }
  return true;
}

function validAoeSnap(v: unknown): boolean {
  if (!isObj(v)) return false;
  for (const k of AOE_FIELDS) if (!isNum(v[k])) return false;
  return true;
}

function validEvent(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (typeof v.k !== 'string' || v.k.length === 0 || v.k.length > 24) return false;
  for (const key of Object.keys(v)) {
    const x = v[key];
    if (typeof x === 'number') { if (!Number.isFinite(x)) return false; }
    else if (typeof x === 'string') { if (x.length > 64) return false; }
    else if (typeof x !== 'boolean') return false;
  }
  return true;
}

function validResult(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (!isInt(v.winner) || v.winner < -1 || v.winner > 1) return false;
  if (v.reason !== 'ko' && v.reason !== 'time') return false;
  if (!isNum(v.duration) || v.duration < 0 || v.duration > 86400) return false;
  if (!isInt(v.bestOf) || v.bestOf < 1 || v.bestOf > 9) return false;
  if (!Array.isArray(v.wins) || v.wins.length !== 2 || !isInt(v.wins[0]) || !isInt(v.wins[1])) return false;
  if (!Array.isArray(v.rounds) || v.rounds.length > 16) return false;
  const okSide = (p: unknown): boolean => {
    if (!isObj(p)) return false;
    if (typeof p.mech !== 'string' || !(MECH_ORDER as string[]).includes(p.mech)) return false;
    for (const k of ['dealt', 'taken', 'hp', 'maxHp', 'maxCombo', 'parries', 'blocks', 'guardBreaks', 'airHits', 'envKills']) {
      if (!isNum(p[k])) return false;
    }
    return true;
  };
  if (!okSide(v.p1) || !okSide(v.p2)) return false;
  if (!Array.isArray(v.curve) || v.curve.length !== 2) return false;
  for (const arr of v.curve) {
    if (!Array.isArray(arr) || arr.length > 20000 || !arr.every(isNum)) return false;
  }
  return true;
}

/** Strict field-level validation for host snapshots (bounds arrays, finite numbers). */
export function validateSnapshot(v: unknown): v is Snapshot {
  if (!isObj(v)) return false;
  for (const k of ['tm', 'tl']) {
    if (!isNum(v[k]) || (v[k] as number) < 0 || (v[k] as number) > 1e6) return false;
  }
  if (v.over !== 0 && v.over !== 1) return false;
  if (!isInt(v.winner) || v.winner < -1 || v.winner > 1) return false;
  if (v.reason !== 'ko' && v.reason !== 'time') return false;
  if (!Array.isArray(v.fs) || v.fs.length < 2 || v.fs.length > 16 || !v.fs.every(validFighterSnap)) return false;
  if (!Array.isArray(v.ps) || v.ps.length > MAX_SNAP_PROJS || !v.ps.every(validProjSnap)) return false;
  if (!Array.isArray(v.as) || v.as.length > MAX_SNAP_AOES || !v.as.every(validAoeSnap)) return false;
  if (!Array.isArray(v.ob) || v.ob.length > 32 || !v.ob.every((x) => isNum(x) && x >= 0)) return false;
  if (!Array.isArray(v.ev) || v.ev.length > MAX_SNAP_EVENTS || !v.ev.every(validEvent)) return false;
  if (!isInt(v.rd) || v.rd < 0 || v.rd > 99) return false;
  if (!Array.isArray(v.ws) || v.ws.length !== 2 || !isInt(v.ws[0]) || !isInt(v.ws[1])) return false;
  if (v.mo !== 0 && v.mo !== 1) return false;
  if (!isInt(v.bo) || v.bo < 1 || v.bo > 9) return false;
  if (v.re !== 0 && v.re !== 1) return false;
  if (v.sd !== undefined && (!isNum(v.sd) || v.sd < 0 || v.sd > 1e5)) return false;
  if (v.oc !== undefined) {
    if (!Array.isArray(v.oc) || v.oc.length > 6 || !v.oc.every(isNum)) return false;
  }
  if (v.cc !== undefined && (!isNum(v.cc) || v.cc < 0 || v.cc > 1e6)) return false;
  if (v.res !== undefined && !validResult(v.res)) return false;
  return true;
}

// ---------- handshake / control ----------

export function validHello(d: unknown): d is HelloPayload {
  if (!isObj(d)) return false;
  if (!isInt(d.v) || d.v < 0 || d.v > 1000) return false;
  if (typeof d.build !== 'string' || d.build.length === 0 || d.build.length > 96) return false;
  return true;
}

export function helloCompatible(peer: HelloPayload): { ok: boolean; reason?: string } {
  if (peer.v !== NET_PROTOCOL_VERSION) {
    return { ok: false, reason: `联机协议版本不匹配（对方 v${peer.v}，本机 v${NET_PROTOCOL_VERSION}），无法联机` };
  }
  return { ok: true };
}

export function makeHello(): HelloPayload {
  return { v: NET_PROTOCOL_VERSION, build: BUILD_TAG };
}

export interface StartControl {
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  bestOf: number;
  rule?: Partial<BattleRule>;
  p1Core?: CoreId;
}

export function sanitizeRule(v: unknown): Partial<BattleRule> | undefined | null {
  if (v === undefined || v === null) return undefined;
  if (!isObj(v)) return null;
  const out: Partial<BattleRule> = {};
  for (const k of ['dmgMul', 'cdMul', 'energyMul'] as const) {
    const x = v[k];
    if (x === undefined) continue;
    if (!isNum(x) || x <= 0.05 || x >= 10) return null;
    out[k] = x;
  }
  if (v.noHazard !== undefined) {
    if (typeof v.noHazard !== 'boolean') return null;
    out.noHazard = v.noHazard;
  }
  return out;
}

/** Validate host → guest `start` control payload before touching the battle. */
export function validateStartControl(d: unknown): StartControl | null {
  if (!isObj(d)) return null;
  if (typeof d.p1 !== 'string' || !(MECH_ORDER as string[]).includes(d.p1)) return null;
  if (typeof d.p2 !== 'string' || !(MECH_ORDER as string[]).includes(d.p2)) return null;
  if (typeof d.mapId !== 'string' || !(MAP_ORDER as string[]).includes(d.mapId)) return null;
  if (!isInt(d.bestOf) || d.bestOf < 1 || d.bestOf > 9) return null;
  const rule = sanitizeRule(d.rule);
  if (rule === null) return null;
  return {
    p1: d.p1 as MechId,
    p2: d.p2 as MechId,
    mapId: d.mapId as MapId,
    bestOf: d.bestOf,
    rule,
    p1Core: d.p1Core !== undefined ? normalizeCoreId(d.p1Core) : undefined,
  };
}

export function validSignalId(id: unknown, allowed: readonly string[]): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 24 && allowed.includes(id);
}
