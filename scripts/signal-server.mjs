#!/usr/bin/env node
/**
 * 玄铁 / VANTA 联机房间码信令服务（零第三方依赖，仅 Node 内置 http）。
 *
 * 只做一件事：在 120s 内短暂中转两段 SDP（房主 offer / 客机 answer），
 * 对局数据仍走 WebRTC DataChannel 点对点直连，信令服务不接触对局流量。
 *
 *   POST /signal/room                 { offer }      -> 201 { ok, code, expiresAt }
 *   GET  /signal/room/{code}                         -> 200 { ok, state, offer }
 *   POST /signal/room/{code}/answer   { answer }     -> 200 { ok, state: 'answered' }  （仅一次，重复 409 room_taken）
 *   GET  /signal/room/{code}/answer                  -> 200 { ok, state, answer? }     （房主 1s 轮询）
 *   POST /signal/room/{code}/close                   -> 200 { ok, state: 'closed' }    （立即释放房间码）
 *   GET  /signal/health                              -> 200 { ok, rooms }
 *
 * 错误：{ ok: false, error: 'room_not_found' | 'room_expired' | 'room_taken' | 'rate_limited'
 *        | 'too_large' | 'bad_request' | 'not_found' }
 * 状态码：404 room_not_found · 410 room_expired · 409 room_taken · 429 rate_limited
 *         · 413 too_large · 400 bad_request · 405 方法不允许（error=bad_request）
 *
 * 设计要点
 * - 4 位房间码，字符集 ABCDEFGHJKLMNPQRSTUVWXYZ23456789（32 字符，剔除 0/O/1/I）；TTL 默认 120s。
 * - 内存 Map 存房间；过期清理 = 访问时惰性判定（返回 room_expired 并释放）+ 定时扫除（默认 15s）。
 * - 每 IP 限流分两桶：写请求（POST 建房/应答/关闭）默认 30 次/分钟；读请求（GET 查房/轮询）默认 240 次/分钟。
 *   拆两桶是因为房主轮询是 1 次/秒 ≈ 60 次/分钟，单一 30 次/分钟桶会把正常轮询 429 掉。
 * - 请求体上限 48KB（与联机协议 MAX_MSG_BYTES 一致），超限返回 413 too_large。
 * - 自带 CORS（`Access-Control-Allow-Origin: *` + OPTIONS 预检），反代/nginx 不要再加 CORS 头。
 * - 客户端 IP：默认仅在直连对端是回环/内网地址（即本机 nginx/caddy 反代）时信任 X-Forwarded-For
 *   的首段，避免公网直连时被伪造 XFF 绕过限流。
 *
 * 运行：`npm run signal`（= node scripts/signal-server.mjs），监听 0.0.0.0:${SIGNAL_PORT || 8787}。
 * 测试：`createSignalServer({ ttlMs, maxRooms, rateLimit, readRateLimit, maxBodyBytes, now, makeCode, sweepMs })`
 * 导出工厂可注入时钟/限额，配合 `listen(0)` 用随机端口做集成测试。
 */
import http from 'node:http';
import { randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
/** A–H / J–N / P–Z（无 I、O）+ 2–9（无 0、1） */
export const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/;

export const DEFAULT_TTL_MS = 120_000;
export const DEFAULT_MAX_ROOMS = 500;
export const DEFAULT_MAX_BODY_BYTES = 48 * 1024;
export const DEFAULT_WRITE_RATE_LIMIT = { windowMs: 60_000, max: 30 };
export const DEFAULT_READ_RATE_LIMIT = { windowMs: 60_000, max: 240 };
export const DEFAULT_SWEEP_MS = 15_000;

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '600',
};

function randomCode() {
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) out += ROOM_ALPHABET[randomInt(0, ROOM_ALPHABET.length)];
  return out;
}

function codeFromUrl(raw) {
  return String(raw ?? '').toUpperCase();
}

/** 直连对端是回环 / 内网地址时，才可能来自本机或同网段的反向代理。 */
function isPrivatePeer(addr) {
  const a = String(addr ?? '').replace(/^::ffff:/, '');
  if (!a) return false;
  if (a === '::1' || a.startsWith('127.')) return true;
  if (a.startsWith('10.') || a.startsWith('192.168.') || a.startsWith('169.254.')) return true;
  if (/^172\.(\d+)\./.test(a)) {
    const n = Number(RegExp.$1);
    if (n >= 16 && n <= 31) return true;
  }
  if (a.startsWith('fc') || a.startsWith('fd') || a.startsWith('fe80:')) return true;
  return false;
}

function sendJson(res, status, body, extraHeaders) {
  if (res.writableEnded) return;
  const payload = JSON.stringify(body);
  const headers = { ...JSON_HEADERS, 'Content-Length': Buffer.byteLength(payload) };
  if (extraHeaders) Object.assign(headers, extraHeaders);
  res.writeHead(status, headers);
  res.end(payload);
}

/**
 * 错误响应。`opts.body` 附加 JSON 字段，`opts.headers` 附加响应头（如 413 时 `Connection: close`）。
 */
function fail(res, status, error, opts) {
  sendJson(res, status, { ok: false, error, ...(opts?.body ?? {}) }, opts?.headers);
}

/** 读取请求体，超过 maxBytes 立刻停止累积并标记 too_large（剩余数据丢弃）。 */
function readText(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > maxBytes) {
        chunks.length = 0;
        finish({ ok: false, error: 'too_large' });
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => finish({ ok: true, text: Buffer.concat(chunks).toString('utf8') }));
    req.on('error', () => finish({ ok: false, error: 'bad_request' }));
    req.on('aborted', () => finish({ ok: false, error: 'bad_request' }));
  });
}

async function readJsonObject(req, maxBytes) {
  const r = await readText(req, maxBytes);
  if (!r.ok) return r;
  if (!r.text.trim()) return { ok: false, error: 'bad_request' };
  try {
    const v = JSON.parse(r.text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'bad_request' };
    return { ok: true, value: v };
  } catch {
    return { ok: false, error: 'bad_request' };
  }
}

/** 固定窗口计数限流：按 key 计数，窗口结束自动重置。 */
function allowRequest(buckets, key, limit, now) {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + limit.windowMs });
    return true;
  }
  if (b.count >= limit.max) return false;
  b.count += 1;
  return true;
}

function pruneBuckets(buckets, now) {
  for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key);
}

/**
 * 创建信令服务（未 listen）。
 * @param {{
 *   ttlMs?: number, maxRooms?: number, maxBodyBytes?: number,
 *   rateLimit?: { windowMs?: number, max?: number },
 *   readRateLimit?: { windowMs?: number, max?: number },
 *   sweepMs?: number, now?: () => number, makeCode?: () => string, trustProxy?: boolean
 * }} [options]
 * @returns {http.Server}
 */
export function createSignalServer(options = {}) {
  const ttlMs = Number.isFinite(options.ttlMs) ? Number(options.ttlMs) : DEFAULT_TTL_MS;
  const maxRooms = Number.isFinite(options.maxRooms) ? Number(options.maxRooms) : DEFAULT_MAX_ROOMS;
  const maxBodyBytes = Number.isFinite(options.maxBodyBytes) ? Number(options.maxBodyBytes) : DEFAULT_MAX_BODY_BYTES;
  const sweepMs = Number.isFinite(options.sweepMs) && Number(options.sweepMs) > 0 ? Number(options.sweepMs) : DEFAULT_SWEEP_MS;
  const now = typeof options.now === 'function' ? options.now : Date.now;
  const makeCode = typeof options.makeCode === 'function' ? options.makeCode : randomCode;
  const trustProxy = options.trustProxy;
  const writeLimit = {
    windowMs: options.rateLimit?.windowMs ?? DEFAULT_WRITE_RATE_LIMIT.windowMs,
    max: options.rateLimit?.max ?? DEFAULT_WRITE_RATE_LIMIT.max,
  };
  const readLimit = {
    windowMs: options.readRateLimit?.windowMs ?? DEFAULT_READ_RATE_LIMIT.windowMs,
    max: options.readRateLimit?.max ?? DEFAULT_READ_RATE_LIMIT.max,
  };

  /** @type {Map<string, { offer: string, answer: string | null, state: 'waiting' | 'answered', createdAt: number, expiresAt: number, answeredAt: number | null }>} */
  const rooms = new Map();
  const writeBuckets = new Map();
  const readBuckets = new Map();

  const isExpired = (room, t) => t >= room.expiresAt;

  function sweep() {
    const t = now();
    for (const [code, room] of rooms) if (isExpired(room, t)) rooms.delete(code);
    pruneBuckets(writeBuckets, t);
    pruneBuckets(readBuckets, t);
  }

  function allocateCode() {
    for (let i = 0; i < 16; i++) {
      const c = codeFromUrl(makeCode());
      if (ROOM_CODE_RE.test(c) && !rooms.has(c)) return c;
    }
    // 注入的生成器持续撞码时的兜底：随机分配直到找到空位（32^4 = 1,048,576 个码）。
    for (let i = 0; i < 256; i++) {
      const c = randomCode();
      if (!rooms.has(c)) return c;
    }
    return null;
  }

  function clientIp(req) {
    const peer = req.socket?.remoteAddress ?? '';
    const xff = req.headers['x-forwarded-for'];
    const trust = trustProxy === true || (trustProxy !== false && isPrivatePeer(peer));
    if (trust && typeof xff === 'string') {
      const first = xff.split(',')[0].trim();
      if (first && first.length <= 64) return first;
    }
    return peer || 'unknown';
  }

  function overLimit(req, kind) {
    const t = now();
    const ip = clientIp(req);
    const buckets = kind === 'write' ? writeBuckets : readBuckets;
    const limit = kind === 'write' ? writeLimit : readLimit;
    return !allowRequest(buckets, ip, limit, t);
  }

  /** 取房间并做惰性过期判定；过期即释放。 */
  function lookup(code) {
    const room = rooms.get(code);
    if (!room) return { room: null, error: 'room_not_found' };
    if (isExpired(room, now())) {
      rooms.delete(code);
      return { room: null, error: 'room_expired' };
    }
    return { room, error: null };
  }

  const ERROR_STATUS = {
    room_not_found: 404,
    room_expired: 410,
    room_taken: 409,
    rate_limited: 429,
    too_large: 413,
    bad_request: 400,
    not_found: 404,
  };

  async function handle(req, res) {
    const method = String(req.method ?? 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.writeHead(204, JSON_HEADERS);
      res.end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://signal.local');
    const rawSegs = url.pathname.split('/').filter(Boolean);
    if (rawSegs[0] !== 'signal') {
      fail(res, 404, 'not_found');
      return;
    }
    const segs = rawSegs.slice(1);

    // 写/读分桶限流（health 不计数，便于探活与监控）
    const isHealth = segs.length === 1 && segs[0] === 'health';
    if (!isHealth) {
      const write = method === 'POST';
      if (overLimit(req, write ? 'write' : 'read')) {
        fail(res, 429, 'rate_limited');
        return;
      }
    }

    if (isHealth) {
      if (method !== 'GET') { fail(res, 405, 'bad_request'); return; }
      sendJson(res, 200, { ok: true, rooms: rooms.size });
      return;
    }

    if (segs[0] !== 'room') {
      fail(res, 404, 'not_found');
      return;
    }

    // /signal/room
    if (segs.length === 1) {
      if (method !== 'POST') { fail(res, 405, 'bad_request'); return; }
      const body = await readJsonObject(req, maxBodyBytes);
      if (!body.ok) {
        const err = body.error;
        fail(res, ERROR_STATUS[err] ?? 400, err, err === 'too_large' ? { headers: { Connection: 'close' } } : undefined);
        return;
      }
      const offer = body.value.offer;
      if (typeof offer !== 'string' || !offer.trim() || offer.length > maxBodyBytes) {
        fail(res, 400, 'bad_request');
        return;
      }
      sweep();
      if (rooms.size >= maxRooms) {
        fail(res, 429, 'rate_limited', { body: { reason: 'room_capacity' } });
        return;
      }
      const code = allocateCode();
      if (!code) {
        fail(res, 429, 'rate_limited', { body: { reason: 'room_capacity' } });
        return;
      }
      const t = now();
      const room = {
        offer,
        answer: null,
        state: 'waiting',
        createdAt: t,
        expiresAt: t + ttlMs,
        answeredAt: null,
      };
      rooms.set(code, room);
      sendJson(res, 201, { ok: true, code, expiresAt: room.expiresAt });
      return;
    }

    // /signal/room/{code}[/answer|/close]
    const code = codeFromUrl(segs[1]);
    if (!ROOM_CODE_RE.test(code)) {
      fail(res, 400, 'bad_request');
      return;
    }

    if (segs.length === 2) {
      if (method !== 'GET') { fail(res, 405, 'bad_request'); return; }
      const { room, error } = lookup(code);
      if (!room) { fail(res, ERROR_STATUS[error] ?? 404, error); return; }
      sendJson(res, 200, { ok: true, state: room.state, offer: room.offer });
      return;
    }

    const action = segs[2];
    if (segs.length !== 3 || (action !== 'answer' && action !== 'close')) {
      fail(res, 404, 'not_found');
      return;
    }

    if (action === 'answer') {
      if (method === 'GET') {
        const { room, error } = lookup(code);
        if (!room) { fail(res, ERROR_STATUS[error] ?? 404, error); return; }
        if (room.state === 'answered' && room.answer !== null) {
          sendJson(res, 200, { ok: true, state: 'answered', answer: room.answer });
        } else {
          sendJson(res, 200, { ok: true, state: 'waiting' });
        }
        return;
      }
      if (method === 'POST') {
        const body = await readJsonObject(req, maxBodyBytes);
        if (!body.ok) {
          const err = body.error;
          fail(res, ERROR_STATUS[err] ?? 400, err, err === 'too_large' ? { headers: { Connection: 'close' } } : undefined);
          return;
        }
        const answer = body.value.answer;
        if (typeof answer !== 'string' || !answer.trim() || answer.length > maxBodyBytes) {
          fail(res, 400, 'bad_request');
          return;
        }
        const { room, error } = lookup(code);
        if (!room) { fail(res, ERROR_STATUS[error] ?? 404, error); return; }
        if (room.answer !== null) { fail(res, 409, 'room_taken'); return; }
        room.answer = answer;
        room.state = 'answered';
        room.answeredAt = now();
        sendJson(res, 200, { ok: true, state: 'answered' });
        return;
      }
      fail(res, 405, 'bad_request');
      return;
    }

    // action === 'close'
    if (method !== 'POST') { fail(res, 405, 'bad_request'); return; }
    const { room, error } = lookup(code);
    if (!room) { fail(res, ERROR_STATUS[error] ?? 404, error); return; }
    rooms.delete(code);
    sendJson(res, 200, { ok: true, state: 'closed' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error('[signal] handler error:', err);
      if (!res.headersSent) fail(res, 500, 'bad_request');
      else if (!res.writableEnded) res.end();
    });
  });

  const timer = setInterval(sweep, sweepMs);
  if (typeof timer.unref === 'function') timer.unref();
  server.on('close', () => clearInterval(timer));
  // 暴露只读诊断信息，便于测试与运维排障
  server.signalStats = () => ({ rooms: rooms.size });
  return server;
}

const isMain = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(entry).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (isMain) {
  const port = Number(process.env.SIGNAL_PORT || 8787);
  const server = createSignalServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(
      `[signal] 玄铁信令服务已启动 http://0.0.0.0:${port}/signal`
      + ` · TTL ${DEFAULT_TTL_MS / 1000}s`
      + ` · 房间上限 ${DEFAULT_MAX_ROOMS}`
      + ` · 限流 写 ${DEFAULT_WRITE_RATE_LIMIT.max}/min 读 ${DEFAULT_READ_RATE_LIMIT.max}/min`,
    );
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
