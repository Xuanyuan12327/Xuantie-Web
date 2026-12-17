/**
 * cloudSignal — 零后端公共信令通道（基于 MQTT 3.1.1 over WSS 实时会话）。
 *
 * 用于 GitHub Pages 等纯静态托管场景：无需自建信令服务器即可通过 4 位房间码交换 WebRTC SDP。
 * 房主建立房间后保持一条轻量 WSS 长连接监听 `req` 与 `answer` 主题；
 * 客机加入时向 `req` 发送建房问询，房主实时下发 `offer`，客机随即回复 `answer` 完成 P2P 握手。
 */
import {
  ROOM_ALPHABET, ROOM_CODE_LENGTH, ROOM_CODE_RE, SIGNAL_ERROR_TEXT,
  SignalError, normalizeRoomCode, type AnswerReceived, type RoomCreated, type RoomInfo,
  type RoomState, type SignalHealthResult, type SignalRequestOptions, type SignalWaitOptions,
} from './signalChannel';

export const DEFAULT_CLOUD_BROKERS: readonly string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const TOPIC_PREFIX = 'xuantie/sig/v1';
const DEFAULT_CLOUD_TTL_MS = 120_000;
const CONNECT_TIMEOUT_MS = 4000;
const GET_ROOM_WAIT_MS = 3200;

const utf8Enc = new TextEncoder();
const utf8Dec = new TextDecoder();

// ============================================================================
// Pure MQTT 3.1.1 binary framing helpers (exported for unit tests)
// ============================================================================

export function encodeVarInt(n: number): number[] {
  const out: number[] = [];
  let x = Math.max(0, Math.floor(n));
  do {
    let b = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) b |= 0x80;
    out.push(b);
  } while (x > 0);
  return out;
}

export function decodeVarInt(buf: Uint8Array, offset: number): { value: number; next: number } | null {
  let mul = 1;
  let value = 0;
  let i = offset;
  for (let k = 0; k < 4; k++) {
    if (i >= buf.length) return null;
    const b = buf[i++];
    value += (b & 0x7f) * mul;
    if ((b & 0x80) === 0) return { value, next: i };
    mul *= 128;
  }
  return null;
}

function encodeUtf8Field(str: string): Uint8Array {
  const bytes = utf8Enc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function framePacket(headerByte: number, ...parts: Uint8Array[]): Uint8Array {
  let len = 0;
  for (const p of parts) len += p.length;
  const rem = encodeVarInt(len);
  const out = new Uint8Array(1 + rem.length + len);
  out[0] = headerByte;
  out.set(rem, 1);
  let pos = 1 + rem.length;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

export function buildConnectPacket(clientId: string): Uint8Array {
  const varHdr = new Uint8Array([
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04, // Protocol level 4 (MQTT 3.1.1)
    0x02, // Clean Session
    0x00, 0x3c, // Keep alive = 60s
  ]);
  const payload = encodeUtf8Field(clientId);
  return framePacket(0x10, varHdr, payload);
}

export function buildPublishPacket(topic: string, payload: string, retain = false): Uint8Array {
  const topicField = encodeUtf8Field(topic);
  const body = payload ? utf8Enc.encode(payload) : new Uint8Array(0);
  const header = 0x30 | (retain ? 0x01 : 0x00);
  return framePacket(header, topicField, body);
}

export function buildSubscribePacket(packetId: number, topic: string): Uint8Array {
  const varHdr = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicField = encodeUtf8Field(topic);
  const qos = new Uint8Array([0x00]);
  return framePacket(0x82, varHdr, topicField, qos);
}

export function buildDisconnectPacket(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export interface ParsedMqttPacket {
  type: number;
  flags: number;
  topic?: string;
  payload?: string;
  connackCode?: number;
  packetId?: number;
}

/** Parse as many complete MQTT packets as available, returning remaining incomplete tail. */
export function parsePackets(buffer: Uint8Array): { packets: ParsedMqttPacket[]; rest: Uint8Array } {
  const packets: ParsedMqttPacket[] = [];
  let pos = 0;
  while (pos + 2 <= buffer.length) {
    const hdr = buffer[pos];
    const type = (hdr >> 4) & 0x0f;
    const flags = hdr & 0x0f;
    const rem = decodeVarInt(buffer, pos + 1);
    if (!rem) break;
    const bodyEnd = rem.next + rem.value;
    if (bodyEnd > buffer.length) break;

    const body = buffer.subarray(rem.next, bodyEnd);
    const pkt: ParsedMqttPacket = { type, flags };

    if (type === 2 && body.length >= 2) {
      pkt.connackCode = body[1];
    } else if (type === 9 && body.length >= 2) {
      pkt.packetId = (body[0] << 8) | body[1];
    } else if (type === 3 && body.length >= 2) {
      const tLen = (body[0] << 8) | body[1];
      const tEnd = 2 + tLen;
      if (tEnd <= body.length) {
        pkt.topic = utf8Dec.decode(body.subarray(2, tEnd));
        const qos = (flags >> 1) & 0x03;
        const pStart = tEnd + (qos > 0 ? 2 : 0);
        pkt.payload = pStart <= body.length ? utf8Dec.decode(body.subarray(pStart)) : '';
      }
    }
    packets.push(pkt);
    pos = bodyEnd;
  }
  return { packets, rest: pos > 0 ? buffer.slice(pos) : buffer };
}

// ============================================================================
// WebSocket / MQTT Session
// ============================================================================

interface HostRoomEntry {
  session: MqttSession;
  brokerUrl: string;
  offer: string;
  expiresAt: number;
  nonce: string;
  bufferedAnswer: string | null;
  onAnswer: ((answer: string) => void) | null;
  onDrop: ((err: SignalError) => void) | null;
}

const hostRooms = new Map<string, HostRoomEntry>();
const guestRoomMeta = new Map<string, { nonce: string; brokerUrl: string }>();

function randomRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  return out;
}

function randomNonce(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function brokerList(baseUrl?: string): string[] {
  const raw = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (raw.startsWith('wss://') || raw.startsWith('ws://')) return [raw];
  return [...DEFAULT_CLOUD_BROKERS];
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (a.length === 0) return b;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

interface MqttSession {
  readonly url: string;
  publish(topic: string, payload: string): void;
  subscribe(topic: string, onMessage: (payload: string) => void): Promise<void>;
  onDisconnect(fn: () => void): void;
  close(): void;
}

function openBrokerSession(url: string, signal?: AbortSignal, timeoutMs = CONNECT_TIMEOUT_MS): Promise<MqttSession> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new SignalError('aborted')); return; }
    if (typeof WebSocket !== 'function') {
      reject(new SignalError('network', '当前运行环境不支持 WebSocket'));
      return;
    }

    let settled = false;
    let closed = false;
    let rxBuf: Uint8Array = new Uint8Array(0);
    let nextPid = 1;
    let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
    let disconnectCb: (() => void) | null = null;
    const listeners = new Map<string, Set<(payload: string) => void>>();
    const pendingSubacks = new Map<number, () => void>();

    const ws = new WebSocket(url, 'mqtt');
    ws.binaryType = 'arraybuffer';

    const cleanup = () => {
      clearTimeout(timer);
      if (keepaliveTimer) { clearInterval(keepaliveTimer); keepaliveTimer = null; }
      signal?.removeEventListener('abort', onAbort);
    };
    const safeClose = () => {
      if (closed) return;
      closed = true;
      for (const fn of pendingSubacks.values()) fn();
      pendingSubacks.clear();
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(buildDisconnectPacket());
      } catch { /* ignore */ }
      try { ws.close(); } catch { /* ignore */ }
    };
    const onAbort = () => {
      cleanup();
      safeClose();
      if (!settled) { settled = true; reject(new SignalError('aborted')); }
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      safeClose();
      reject(new SignalError('timeout', `连接云端信令超时（${url}）`));
    }, timeoutMs);

    ws.onopen = () => {
      if (closed) return;
      const cid = `xt_${Math.random().toString(36).slice(2, 10)}`;
      ws.send(buildConnectPacket(cid));
    };

    ws.onmessage = (ev) => {
      const chunk = ev.data instanceof ArrayBuffer
        ? new Uint8Array(ev.data)
        : typeof ev.data === 'string'
          ? utf8Enc.encode(ev.data)
          : new Uint8Array(0);
      if (chunk.length === 0) return;
      rxBuf = concatBytes(rxBuf, chunk);
      const { packets, rest } = parsePackets(rxBuf);
      rxBuf = rest;

      for (const p of packets) {
        if (p.type === 2 && !settled) {
          if (p.connackCode !== 0) {
            settled = true;
            cleanup();
            safeClose();
            reject(new SignalError('network', `云端信令拒绝连接（code=${p.connackCode ?? -1}）`));
            return;
          }
          settled = true;
          clearTimeout(timer);
          keepaliveTimer = setInterval(() => {
            if (!closed && ws.readyState === WebSocket.OPEN) {
              try { ws.send(new Uint8Array([0xc0, 0x00])); } catch { /* ignore */ }
            }
          }, 25_000);
          resolve({
            url,
            publish(topic: string, payload: string) {
              if (!closed && ws.readyState === WebSocket.OPEN) {
                ws.send(buildPublishPacket(topic, payload, false));
              }
            },
            subscribe(topic: string, onMessage: (payload: string) => void): Promise<void> {
              let set = listeners.get(topic);
              if (!set) { set = new Set(); listeners.set(topic, set); }
              set.add(onMessage);
              if (closed || ws.readyState !== WebSocket.OPEN) return Promise.resolve();
              const pid = nextPid++;
              return new Promise<void>((res) => {
                const subTm = setTimeout(() => { pendingSubacks.delete(pid); res(); }, 1800);
                pendingSubacks.set(pid, () => { clearTimeout(subTm); res(); });
                ws.send(buildSubscribePacket(pid, topic));
              });
            },
            onDisconnect(fn: () => void) { disconnectCb = fn; },
            close() {
              cleanup();
              safeClose();
            },
          });
        } else if (p.type === 9 && p.packetId !== undefined) {
          const cb = pendingSubacks.get(p.packetId);
          if (cb) {
            pendingSubacks.delete(p.packetId);
            cb();
          }
        } else if (p.type === 3 && p.topic) {
          const subs = listeners.get(p.topic);
          if (subs) {
            for (const fn of subs) fn(p.payload ?? '');
          }
        }
      }
    };

    ws.onerror = () => {
      if (!settled) {
        settled = true;
        cleanup();
        safeClose();
        reject(new SignalError('network', SIGNAL_ERROR_TEXT.network));
      } else if (!closed) {
        cleanup();
        closed = true;
        disconnectCb?.();
      }
    };

    ws.onclose = () => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new SignalError('network', SIGNAL_ERROR_TEXT.network));
      } else if (!closed) {
        cleanup();
        closed = true;
        disconnectCb?.();
      }
    };
  });
}

async function openCloudSession(opts: SignalRequestOptions = {}, preferredUrl?: string): Promise<MqttSession> {
  const baseList = brokerList(opts.baseUrl);
  const urls = preferredUrl && !baseList.includes(preferredUrl)
    ? [preferredUrl, ...baseList]
    : preferredUrl
      ? [preferredUrl, ...baseList.filter((u) => u !== preferredUrl)]
      : baseList;

  let lastErr: unknown = new SignalError('network', SIGNAL_ERROR_TEXT.network);
  for (const u of urls) {
    if (opts.signal?.aborted) throw new SignalError('aborted');
    try {
      return await openBrokerSession(u, opts.signal, Math.min(opts.timeoutMs ?? CONNECT_TIMEOUT_MS, CONNECT_TIMEOUT_MS));
    } catch (e) {
      if (e instanceof SignalError && e.code === 'aborted') throw e;
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new SignalError('network', SIGNAL_ERROR_TEXT.network);
}

// ============================================================================
// Public cloud signaling operations matching HTTP SignalChannel semantics
// ============================================================================

export async function cloudCreateRoom(offer: string, opts: SignalRequestOptions = {}): Promise<RoomCreated> {
  if (typeof offer !== 'string' || !offer.trim()) {
    throw new SignalError('bad_request', '邀请码为空，无法创建房间');
  }
  let code = randomRoomCode();
  for (let i = 0; i < 8 && hostRooms.has(code); i++) code = randomRoomCode();
  const nonce = randomNonce();
  const expiresAt = Date.now() + DEFAULT_CLOUD_TTL_MS;

  const session = await openCloudSession(opts);
  const entry: HostRoomEntry = {
    session,
    brokerUrl: session.url,
    offer,
    expiresAt,
    nonce,
    bufferedAnswer: null,
    onAnswer: null,
    onDrop: null,
  };
  hostRooms.set(code, entry);

  session.onDisconnect(() => {
    if (hostRooms.get(code) === entry) {
      hostRooms.delete(code);
      entry.onDrop?.(new SignalError('network', '与云端信令服务器断开连接，请重试'));
    }
  });

  try {
    await session.subscribe(`${TOPIC_PREFIX}/${code}/req`, () => {
      if (Date.now() >= entry.expiresAt) return;
      session.publish(`${TOPIC_PREFIX}/${code}/offer`, JSON.stringify({ offer: entry.offer, expiresAt: entry.expiresAt, nonce: entry.nonce }));
    });
    await session.subscribe(`${TOPIC_PREFIX}/${code}/answer`, (raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as { answer?: unknown; nonce?: unknown };
        const answer = typeof parsed.answer === 'string' ? parsed.answer : '';
        const msgNonce = typeof parsed.nonce === 'string' ? parsed.nonce : '';
        if (msgNonce && msgNonce !== entry.nonce) return;
        if (!answer) return;
        if (entry.onAnswer) entry.onAnswer(answer);
        else entry.bufferedAnswer = answer;
      } catch {
        /* ignore malformed historical payload */
      }
    });
    return { code, expiresAt };
  } catch (e) {
    hostRooms.delete(code);
    session.close();
    throw e;
  }
}

export async function cloudGetRoom(code: string, opts: SignalRequestOptions = {}): Promise<RoomInfo> {
  const clean = normalizeRoomCode(code);
  if (!ROOM_CODE_RE.test(clean)) throw new SignalError('bad_request', '房间码无效：应为 4 位字母与数字');

  const urls = brokerList(opts.baseUrl);
  let lastErr: SignalError = new SignalError('room_not_found');

  for (const url of urls) {
    if (opts.signal?.aborted) throw new SignalError('aborted');
    let session: MqttSession;
    try {
      session = await openBrokerSession(url, opts.signal, Math.min(opts.timeoutMs ?? CONNECT_TIMEOUT_MS, CONNECT_TIMEOUT_MS));
    } catch (e) {
      if (e instanceof SignalError && e.code === 'aborted') throw e;
      lastErr = e instanceof SignalError ? e : new SignalError('network', SIGNAL_ERROR_TEXT.network);
      continue;
    }

    try {
      const info = await new Promise<RoomInfo>((resolve, reject) => {
        let done = false;
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        const finish = (err?: SignalError, val?: RoomInfo) => {
          if (done) return;
          done = true;
          clearTimeout(waitTimer);
          if (retryTimer) clearTimeout(retryTimer);
          opts.signal?.removeEventListener('abort', onAbort);
          if (err) reject(err);
          else if (val) resolve(val);
        };
        const onAbort = () => finish(new SignalError('aborted'));
        opts.signal?.addEventListener('abort', onAbort, { once: true });

        const waitTimer = setTimeout(() => {
          finish(new SignalError('room_not_found'));
        }, Math.min(opts.timeoutMs ?? GET_ROOM_WAIT_MS, GET_ROOM_WAIT_MS));

        void session.subscribe(`${TOPIC_PREFIX}/${clean}/offer`, (raw) => {
          if (!raw) return;
          try {
            const parsed = JSON.parse(raw) as { offer?: unknown; expiresAt?: unknown; nonce?: unknown };
            const offer = typeof parsed.offer === 'string' ? parsed.offer : '';
            const expiresAt = typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0;
            const nonce = typeof parsed.nonce === 'string' ? parsed.nonce : '';
            if (!offer) return;
            if (expiresAt > 0 && Date.now() >= expiresAt) {
              finish(new SignalError('room_expired'));
              return;
            }
            guestRoomMeta.set(clean, { nonce, brokerUrl: url });
            finish(undefined, { state: 'waiting', offer });
          } catch {
            finish(new SignalError('bad_response'));
          }
        }).then(() => {
          if (done) return;
          session.publish(`${TOPIC_PREFIX}/${clean}/req`, '1');
          retryTimer = setTimeout(() => {
            if (!done) session.publish(`${TOPIC_PREFIX}/${clean}/req`, '1');
          }, 900);
        });
      });
      return info;
    } catch (e) {
      if (e instanceof SignalError && (e.code === 'aborted' || e.code === 'room_expired')) throw e;
      lastErr = e instanceof SignalError ? e : new SignalError('room_not_found');
    } finally {
      session.close();
    }
  }
  throw lastErr;
}

export async function cloudSubmitAnswer(code: string, answer: string, opts: SignalRequestOptions = {}): Promise<RoomState> {
  const clean = normalizeRoomCode(code);
  if (!ROOM_CODE_RE.test(clean)) throw new SignalError('bad_request', '房间码无效：应为 4 位字母与数字');
  if (typeof answer !== 'string' || !answer.trim()) {
    throw new SignalError('bad_request', '应答码为空，无法提交');
  }
  const meta = guestRoomMeta.get(clean);
  const session = await openCloudSession(opts, meta?.brokerUrl);
  try {
    session.publish(`${TOPIC_PREFIX}/${clean}/answer`, JSON.stringify({ answer, nonce: meta?.nonce ?? '' }));
    await new Promise((r) => setTimeout(r, 140));
    return 'answered';
  } finally {
    session.close();
  }
}

export async function cloudWaitAnswer(code: string, opts: SignalWaitOptions = {}): Promise<AnswerReceived> {
  const clean = normalizeRoomCode(code);
  if (!ROOM_CODE_RE.test(clean)) throw new SignalError('bad_request', '房间码无效：应为 4 位字母与数字');
  const entry = hostRooms.get(clean);
  if (!entry) throw new SignalError('room_not_found');

  if (entry.bufferedAnswer) {
    const answer = entry.bufferedAnswer;
    entry.bufferedAnswer = null;
    hostRooms.delete(clean);
    entry.session.close();
    return { state: 'answered', answer };
  }

  const nowFn = opts.now ?? Date.now;
  let deadline = nowFn() + (opts.maxWaitMs ?? DEFAULT_CLOUD_TTL_MS);
  if (typeof opts.expiresAt === 'number' && Number.isFinite(opts.expiresAt)) {
    deadline = Math.min(deadline, opts.expiresAt);
  }
  const waitMs = Math.max(200, deadline - nowFn());

  try {
    return await new Promise<AnswerReceived>((resolve, reject) => {
      let done = false;
      const finish = (err?: SignalError, val?: AnswerReceived) => {
        if (done) return;
        done = true;
        clearTimeout(waitTimer);
        opts.signal?.removeEventListener('abort', onAbort);
        entry.onAnswer = null;
        entry.onDrop = null;
        if (err) reject(err);
        else if (val) resolve(val);
      };
      const onAbort = () => finish(new SignalError('aborted'));
      opts.signal?.addEventListener('abort', onAbort, { once: true });

      const waitTimer = setTimeout(() => {
        finish(new SignalError(
          'timeout',
          '等待对方加入超时：房间码可能已过期，请重新生成房间码，或改用手动连接',
        ));
      }, waitMs);

      entry.onAnswer = (answer: string) => finish(undefined, { state: 'answered', answer });
      entry.onDrop = (err: SignalError) => finish(err);
    });
  } finally {
    if (hostRooms.get(clean) === entry) hostRooms.delete(clean);
    entry.session.close();
  }
}

export async function cloudCloseRoom(code: string): Promise<boolean> {
  const clean = normalizeRoomCode(code);
  if (!ROOM_CODE_RE.test(clean)) return false;
  guestRoomMeta.delete(clean);
  const entry = hostRooms.get(clean);
  if (!entry) return false;
  hostRooms.delete(clean);
  entry.session.close();
  return true;
}

export async function cloudPing(opts: SignalRequestOptions = {}): Promise<SignalHealthResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const session = await openCloudSession(opts);
    session.close();
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(t1 - t0));
    return {
      ok: true,
      latencyMs,
      message: `云端公共信令连接正常（${latencyMs} ms）`,
    };
  } catch (e) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(t1 - t0));
    const msg = e instanceof SignalError ? e.message : (e as Error)?.message || '云端信令暂不可用';
    return { ok: false, latencyMs, message: msg };
  }
}
