/**
 * 房间码信令客户端（联机便捷化 · 纯函数 + 可注入 fetch，便于单测）。
 *
 * 只负责与信令服务交换 SDP 文本：不接触 WebRTC、不持有对局状态，
 * 所有浏览器 API（fetch / AbortController / 计时器）都在调用时惰性使用，
 * 因此在 Node 环境的单测里 import 本模块是安全的。
 *
 * 与 `scripts/signal-server.mjs` 约定的 HTTP 契约（前缀默认同源 `/signal`）：
 *   POST /room                 { offer }   -> { code, expiresAt }
 *   GET  /room/{code}                      -> { state, offer }
 *   POST /room/{code}/answer   { answer }  -> { state: 'answered' }（重复 409 room_taken）
 *   GET  /room/{code}/answer               -> { state, answer? }（轮询）
 *   POST /room/{code}/close                -> { state: 'closed' }
 *
 * 环境变量：`VITE_SIGNAL_URL`（默认同源 `/signal`，末尾斜杠自动去掉）。
 */

import {
  cloudCloseRoom, cloudCreateRoom, cloudGetRoom, cloudPing,
  cloudSubmitAnswer, cloudWaitAnswer,
} from './cloudSignal';

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
/** 4 位、仅含字符集内字符（无 0/O/1/I） */
export const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/;

export const DEFAULT_SIGNAL_BASE = '/signal';
export const CLOUD_SIGNAL_BASE = 'cloud';
export const SIGNAL_URL_STORAGE_KEY = 'xuantie_signal_url_v1';
export const DEFAULT_TIMEOUT_MS = 8000;
export const DEFAULT_POLL_INTERVAL_MS = 1000;
export const DEFAULT_MAX_WAIT_MS = 120_000;

export type RoomState = 'waiting' | 'answered' | 'closed';

export type SignalErrorCode =
  | 'room_not_found'
  | 'room_expired'
  | 'room_taken'
  | 'rate_limited'
  | 'too_large'
  | 'bad_request'
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'bad_response';

/** 面向用户的中文文案（UI 直接展示，单测同时校验错误码与文案可用性）。 */
export const SIGNAL_ERROR_TEXT: Record<SignalErrorCode, string> = {
  room_not_found: '房间不存在或已关闭，请核对房间码后重试',
  room_expired: '房间码已过期，请让房主重新生成房间码',
  room_taken: '房间已被其他玩家应答（一个房间码只能加入一次）',
  rate_limited: '请求过于频繁或信令服务繁忙，请稍后再试',
  too_large: '信令数据过大，无法提交',
  bad_request: '房间码或信令数据格式不正确',
  network: '无法连接信令服务，请检查网络后重试',
  timeout: '等待信令服务响应超时',
  aborted: '已取消等待',
  bad_response: '信令服务返回了无法识别的响应',
};

export class SignalError extends Error {
  readonly code: SignalErrorCode;
  /** 0 表示没有拿到 HTTP 响应（网络 / 超时 / 取消等本地错误）。 */
  readonly status: number;

  constructor(code: SignalErrorCode, message: string = SIGNAL_ERROR_TEXT[code], status = 0) {
    super(message);
    this.name = 'SignalError';
    this.code = code;
    this.status = status;
  }
}

export function isSignalError(e: unknown): e is SignalError {
  return e instanceof SignalError;
}

/** 是否由用户取消（关闭弹窗 / 切换流程）导致的中止。 */
export function isAbortError(e: unknown): boolean {
  return e instanceof SignalError && e.code === 'aborted';
}

/** 最小 fetch 契约：只需要 `ok / status / json()`，便于测试注入桩函数。 */
export interface SignalResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export interface SignalFetchInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

export type SignalFetch = (url: string, init?: SignalFetchInit) => Promise<SignalResponseLike>;

export interface SignalRequestOptions {
  /** 信令服务前缀，默认 `signalBaseUrl()`。 */
  baseUrl?: string;
  /** 注入 fetch（默认全局 fetch，调用时才解析）。 */
  fetchImpl?: SignalFetch;
  /** 单次 HTTP 请求超时（毫秒），默认 8000。 */
  timeoutMs?: number;
  /** 取消信号：中止后所有请求 / 轮询等待都会立刻结束并抛 `aborted`。 */
  signal?: AbortSignal;
}

export interface SignalWaitOptions extends SignalRequestOptions {
  /** 轮询间隔（毫秒），默认 1000。 */
  pollIntervalMs?: number;
  /** 最长等待（毫秒），默认 120000。 */
  maxWaitMs?: number;
  /** 服务端给的过期时间戳（毫秒），与 maxWaitMs 取较早者作为截止。 */
  expiresAt?: number;
  /** 时钟注入（测试用），默认 Date.now。 */
  now?: () => number;
}

export interface RoomCreated {
  code: string;
  expiresAt: number;
}

export interface RoomInfo {
  state: RoomState;
  offer?: string;
}

export interface AnswerReceived {
  state: 'answered';
  answer: string;
}

function readEnv(): Record<string, string | undefined> {
  try {
    const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
    return meta.env ?? {};
  } catch {
    return {};
  }
}

export function normalizeSignalBaseUrl(url: string): string {
  const raw = String(url ?? '').trim();
  if (!raw || raw === '/') return '';
  return raw.replace(/\/+$/, '');
}

/**
 * 读取浏览器运行时信令地址覆盖（优先 URL `?signal=`，其次 localStorage）。
 * 在 Node 单测环境下安全返回空字符串。
 */
export function getSignalUrlOverride(): string {
  try {
    if (typeof window === 'undefined') return '';
    const qs = new URLSearchParams(window.location.search).get('signal');
    if (qs) {
      const cleanQs = normalizeSignalBaseUrl(qs);
      if (cleanQs) return cleanQs;
    }
    const stored = window.localStorage?.getItem(SIGNAL_URL_STORAGE_KEY) ?? '';
    return normalizeSignalBaseUrl(stored);
  } catch {
    return '';
  }
}

/** 保存或清除运行时信令地址覆盖；传空字符串表示恢复默认。 */
export function setSignalUrlOverride(url: string): string {
  const clean = normalizeSignalBaseUrl(url);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (clean) window.localStorage.setItem(SIGNAL_URL_STORAGE_KEY, clean);
      else window.localStorage.removeItem(SIGNAL_URL_STORAGE_KEY);
    }
  } catch {
    /* ignore storage quota / privacy errors */
  }
  return clean;
}

export function isCloudSignalBase(base: string): boolean {
  const clean = String(base ?? '').trim().toLowerCase();
  return clean === CLOUD_SIGNAL_BASE || clean === 'mqtt' || clean.startsWith('wss://') || clean.startsWith('ws://');
}

function isLocalHostname(host: string): boolean {
  const h = host.toLowerCase();
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]') return true;
  if (h.startsWith('10.') || h.startsWith('192.168.') || h.startsWith('169.254.')) return true;
  if (/^172\.(\d+)\./.test(h)) {
    const n = Number(RegExp.$1);
    if (n >= 16 && n <= 31) return true;
  }
  return false;
}

/** 信令服务前缀：运行时覆盖 > `VITE_SIGNAL_URL` > 公网静态站自动走云端免部署信令 `cloud` / 本地走 `/signal`。 */
export function signalBaseUrl(env?: Record<string, string | undefined>): string {
  if (env === undefined) {
    const override = getSignalUrlOverride();
    if (override) return override;
  }
  const source = env ?? readEnv();
  const base = normalizeSignalBaseUrl(String(source.VITE_SIGNAL_URL ?? ''));
  if (base) return base;
  if (env === undefined && typeof window !== 'undefined' && window.location && !isLocalHostname(window.location.hostname)) {
    return CLOUD_SIGNAL_BASE;
  }
  return DEFAULT_SIGNAL_BASE;
}

/** 房间码输入归一化：全角转半角、转大写、剔除字符集外字符、截断到 4 位（用于输入框实时过滤）。 */
export function normalizeRoomCode(input: string): string {
  const src = String(input ?? '');
  let out = '';
  for (const raw of src) {
    const cp = raw.codePointAt(0) ?? 0;
    // 中文输入法可能打出全角字母 / 数字（U+FF01–U+FF5E），先折回半角
    const half = cp >= 0xff01 && cp <= 0xff5e ? String.fromCharCode(cp - 0xfee0) : raw;
    const ch = half.toUpperCase();
    if (ch.length === 1 && ROOM_ALPHABET.includes(ch)) out += ch;
    if (out.length >= ROOM_CODE_LENGTH) break;
  }
  return out;
}

function defaultFetch(): SignalFetch {
  const g = globalThis as unknown as { fetch?: (url: string, init?: SignalFetchInit) => Promise<SignalResponseLike> };
  const f = g.fetch;
  if (typeof f !== 'function') {
    return () => Promise.reject(new SignalError('network', SIGNAL_ERROR_TEXT.network));
  }
  return (url, init) => f.call(globalThis, url, init);
}

function buildUrl(baseUrl: string | undefined, path: string): string {
  const base = (baseUrl ?? signalBaseUrl()).replace(/\/+$/, '');
  return `${base}${path}`;
}

const KNOWN_CODES: SignalErrorCode[] = [
  'room_not_found', 'room_expired', 'room_taken', 'rate_limited', 'too_large', 'bad_request',
  'network', 'timeout', 'aborted', 'bad_response',
];

function errorCodeFrom(rec: Record<string, unknown> | null, status: number): SignalErrorCode {
  const raw = typeof rec?.error === 'string' ? rec.error : '';
  if (raw === 'not_found') return 'bad_response'; // 路径写错：不是房间码问题
  if ((KNOWN_CODES as string[]).includes(raw)) return raw as SignalErrorCode;
  switch (status) {
    case 404: return 'room_not_found';
    case 410: return 'room_expired';
    case 409: return 'room_taken';
    case 429: return 'rate_limited';
    case 413: return 'too_large';
    case 400: return 'bad_request';
    default: return 'bad_response';
  }
}

async function requestJson<T>(
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  opts: SignalRequestOptions,
): Promise<T> {
  const userSignal = opts.signal;
  if (userSignal?.aborted) throw new SignalError('aborted');
  const fetchImpl = opts.fetchImpl ?? defaultFetch();
  const url = buildUrl(opts.baseUrl, path);
  const timeoutMs = Math.max(1, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  const controller = new AbortController();
  let timedOut = false;
  let abortedByUser = false;
  const onUserAbort = () => { abortedByUser = true; controller.abort(); };
  userSignal?.addEventListener('abort', onUserAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);

  let resp: SignalResponseLike;
  try {
    resp = await fetchImpl(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    if (abortedByUser || userSignal?.aborted) throw new SignalError('aborted');
    if (timedOut) throw new SignalError('timeout', `信令请求超时（${timeoutMs}ms）`);
    const detail = e instanceof Error && e.message ? `（${e.message}）` : '';
    throw new SignalError('network', `${SIGNAL_ERROR_TEXT.network}${detail}`);
  } finally {
    clearTimeout(timer);
    userSignal?.removeEventListener('abort', onUserAbort);
  }

  let data: unknown = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }
  const rec = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  if (resp.ok && rec && rec.ok === true) return rec as unknown as T;
  const code = errorCodeFrom(rec, resp.status);
  throw new SignalError(code, SIGNAL_ERROR_TEXT[code], resp.status);
}

function parseState(v: unknown): RoomState | null {
  return v === 'waiting' || v === 'answered' || v === 'closed' ? v : null;
}

function assertCode(code: string): string {
  const clean = normalizeRoomCode(code);
  if (!ROOM_CODE_RE.test(clean)) throw new SignalError('bad_request', '房间码无效：应为 4 位字母与数字');
  return clean;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(new SignalError('aborted')); return; }
    let done = false;
    const finish = (err?: SignalError) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve();
    };
    const onAbort = () => finish(new SignalError('aborted'));
    const timer = setTimeout(() => finish(), Math.max(0, ms));
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function shouldUseCloud(opts: SignalRequestOptions): boolean {
  if (opts.fetchImpl) return false;
  const base = normalizeSignalBaseUrl(opts.baseUrl ?? signalBaseUrl());
  return isCloudSignalBase(base);
}

/** 房主：提交 offer，换取 4 位房间码。 */
export async function createRoom(offer: string, opts: SignalRequestOptions = {}): Promise<RoomCreated> {
  if (shouldUseCloud(opts)) return cloudCreateRoom(offer, opts);
  if (typeof offer !== 'string' || !offer.trim()) {
    throw new SignalError('bad_request', '邀请码为空，无法创建房间');
  }
  const res = await requestJson<{ code?: unknown; expiresAt?: unknown }>('POST', '/room', { offer }, opts);
  const code = typeof res.code === 'string' ? res.code.toUpperCase() : '';
  const expiresAt = typeof res.expiresAt === 'number' && Number.isFinite(res.expiresAt) ? res.expiresAt : 0;
  if (!ROOM_CODE_RE.test(code) || expiresAt <= 0) throw new SignalError('bad_response');
  return { code, expiresAt };
}

/** 客机：按房间码查询房间并取回房主 offer。 */
export async function getRoom(code: string, opts: SignalRequestOptions = {}): Promise<RoomInfo> {
  if (shouldUseCloud(opts)) return cloudGetRoom(code, opts);
  const clean = assertCode(code);
  const res = await requestJson<{ state?: unknown; offer?: unknown }>('GET', `/room/${clean}`, undefined, opts);
  const state = parseState(res.state);
  if (!state) throw new SignalError('bad_response');
  const info: RoomInfo = { state };
  if (typeof res.offer === 'string' && res.offer) info.offer = res.offer;
  return info;
}

/** 客机：提交 answer（每个房间只接受一次，重复应答返回 409 room_taken）。 */
export async function submitAnswer(
  code: string,
  answer: string,
  opts: SignalRequestOptions = {},
): Promise<RoomState> {
  if (shouldUseCloud(opts)) return cloudSubmitAnswer(code, answer, opts);
  const clean = assertCode(code);
  if (typeof answer !== 'string' || !answer.trim()) {
    throw new SignalError('bad_request', '应答码为空，无法提交');
  }
  const res = await requestJson<{ state?: unknown }>('POST', `/room/${clean}/answer`, { answer }, opts);
  const state = parseState(res.state);
  if (!state) throw new SignalError('bad_response');
  return state;
}

/**
 * 房主：轮询等待客机应答，直到 `answered` 或超时 / 被取消。
 * 截止时间 = min(now + maxWaitMs, expiresAt)，默认 1s 轮询 / 120s 上限。
 */
export async function waitAnswer(
  code: string,
  opts: SignalWaitOptions = {},
): Promise<AnswerReceived> {
  if (shouldUseCloud(opts)) return cloudWaitAnswer(code, opts);
  const clean = assertCode(code);
  const now = opts.now ?? Date.now;
  const pollIntervalMs = Math.max(0, opts.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
  const maxWaitMs = Math.max(1, opts.maxWaitMs ?? DEFAULT_MAX_WAIT_MS);
  let deadline = now() + maxWaitMs;
  if (typeof opts.expiresAt === 'number' && Number.isFinite(opts.expiresAt)) {
    deadline = Math.min(deadline, opts.expiresAt);
  }
  const timeoutError = () => new SignalError(
    'timeout',
    '等待对方加入超时：房间码可能已过期，请重新生成房间码，或改用手动连接',
  );
  const signal = opts.signal;

  for (;;) {
    if (signal?.aborted) throw new SignalError('aborted');
    const remaining = deadline - now();
    if (remaining <= 0) throw timeoutError();
    const perRequestTimeout = Math.min(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, Math.max(1000, remaining));
    const res = await requestJson<{ state?: unknown; answer?: unknown }>(
      'GET',
      `/room/${clean}/answer`,
      undefined,
      { ...opts, timeoutMs: perRequestTimeout },
    );
    const state = parseState(res.state);
    if (!state) throw new SignalError('bad_response');
    if (state === 'answered') {
      if (typeof res.answer !== 'string' || !res.answer) throw new SignalError('bad_response');
      return { state: 'answered', answer: res.answer };
    }
    if (state === 'closed') throw new SignalError('room_not_found', '房间已关闭');
    const left = deadline - now();
    if (left <= 0) throw timeoutError();
    await sleep(Math.min(pollIntervalMs, left), signal);
  }
}

/**
 * 释放房间码（任意一方可调用）。**永不抛错**：返回 true 表示服务端已确认释放，
 * false 表示网络失败 / 房间已不存在 / 已过期（都无需重试）。
 */
export async function closeRoom(code: string, opts: SignalRequestOptions = {}): Promise<boolean> {
  if (shouldUseCloud(opts)) return cloudCloseRoom(code);
  const clean = normalizeRoomCode(code);
  if (!ROOM_CODE_RE.test(clean)) return false;
  try {
    await requestJson('POST', `/room/${clean}/close`, undefined, opts);
    return true;
  } catch {
    return false;
  }
}

export interface SignalHealthResult {
  ok: boolean;
  latencyMs: number;
  rooms?: number;
  message: string;
}

/** 探测信令服务器 `/health` 连通性与延迟。 */
export async function pingSignalServer(opts: SignalRequestOptions = {}): Promise<SignalHealthResult> {
  if (shouldUseCloud(opts)) return cloudPing(opts);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await requestJson<{ rooms?: unknown }>('GET', '/health', undefined, {
      ...opts,
      timeoutMs: opts.timeoutMs ?? 5000,
    });
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(t1 - t0));
    const rooms = typeof res.rooms === 'number' ? res.rooms : undefined;
    return {
      ok: true,
      latencyMs,
      rooms,
      message: `信令服务连接正常（${latencyMs} ms${rooms !== undefined ? ` · 当前活跃房间 ${rooms}` : ''}）`,
    };
  } catch (e) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(t1 - t0));
    const msg = isSignalError(e) ? e.message : (e as Error)?.message || '信令服务不可达';
    return { ok: false, latencyMs, message: msg };
  }
}
