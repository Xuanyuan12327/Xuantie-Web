/**
 * 玄铁 · 零成本 Cloudflare Worker + Durable Object 信令中转服务
 *
 * 与前端 `src/netcode/signalChannel.ts` 契约完全一致（支持 `/signal/...` 或根路径 `/...`）：
 *   GET  /health
 *   POST /room                 { offer }   -> 201 { ok: true, code, expiresAt }
 *   GET  /room/:code                       -> 200 { ok: true, state, offer }
 *   POST /room/:code/answer    { answer }  -> 200 { ok: true, state: 'answered' }
 *   GET  /room/:code/answer                -> 200 { ok: true, state, answer? }
 *   POST /room/:code/close                 -> 200 { ok: true, state: 'closed' }
 */

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LEN = 4;
const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/;
const DEFAULT_TTL_MS = 120_000;
const MAX_ROOMS = 500;
const MAX_BODY_BYTES = 48 * 1024;

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '600',
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function fail(status, error, extra = {}) {
  return json(status, { ok: false, error, ...extra });
}

function randomCode() {
  const bytes = new Uint8Array(ROOM_CODE_LEN);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < ROOM_CODE_LEN; i++) {
    out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return out;
}

function stripSignalPrefix(pathname) {
  if (pathname === '/signal') return '/';
  if (pathname.startsWith('/signal/')) return pathname.slice('/signal'.length);
  return pathname;
}

export class SignalRoomHub {
  constructor() {
    /** @type {Map<string, { offer: string, answer: string | null, expiresAt: number }>} */
    this.rooms = new Map();
  }

  sweep(now) {
    for (const [code, room] of this.rooms) {
      if (now >= room.expiresAt) this.rooms.delete(code);
    }
  }

  async readJsonBody(request) {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      throw { status: 413, error: 'too_large' };
    }
    try {
      return raw ? JSON.parse(raw) : {};
    } catch {
      throw { status: 400, error: 'bad_request' };
    }
  }

  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }

    const now = Date.now();
    this.sweep(now);

    const url = new URL(request.url);
    const path = stripSignalPrefix(url.pathname);
    const method = request.method.toUpperCase();

    if (method === 'GET' && path === '/health') {
      return json(200, { ok: true, rooms: this.rooms.size });
    }

    if (method === 'POST' && path === '/room') {
      if (this.rooms.size >= MAX_ROOMS) {
        return fail(429, 'rate_limited');
      }
      let data;
      try {
        data = await this.readJsonBody(request);
      } catch (e) {
        return fail(e.status || 400, e.error || 'bad_request');
      }
      const offer = typeof data?.offer === 'string' ? data.offer.trim() : '';
      if (!offer) return fail(400, 'bad_request');

      let code = '';
      for (let i = 0; i < 16; i++) {
        const candidate = randomCode();
        if (!this.rooms.has(candidate)) {
          code = candidate;
          break;
        }
      }
      if (!code) return fail(429, 'rate_limited');

      const expiresAt = now + DEFAULT_TTL_MS;
      this.rooms.set(code, { offer, answer: null, expiresAt });
      return json(201, { ok: true, code, expiresAt });
    }

    const match = /^\/room\/([^/]+)(?:\/(answer|close))?$/.exec(path);
    if (!match) {
      return fail(404, 'not_found');
    }

    const code = decodeURIComponent(match[1]).toUpperCase();
    const action = match[2] ?? '';
    if (!ROOM_CODE_RE.test(code)) {
      return fail(400, 'bad_request');
    }

    const room = this.rooms.get(code);
    if (!room) {
      return fail(404, 'room_not_found');
    }
    if (now >= room.expiresAt) {
      this.rooms.delete(code);
      return fail(410, 'room_expired');
    }

    if (!action && method === 'GET') {
      return json(200, {
        ok: true,
        state: room.answer ? 'answered' : 'waiting',
        offer: room.offer,
      });
    }

    if (action === 'answer' && method === 'GET') {
      return json(200, room.answer
        ? { ok: true, state: 'answered', answer: room.answer }
        : { ok: true, state: 'waiting' });
    }

    if (action === 'answer' && method === 'POST') {
      if (room.answer) {
        return fail(409, 'room_taken');
      }
      let data;
      try {
        data = await this.readJsonBody(request);
      } catch (e) {
        return fail(e.status || 400, e.error || 'bad_request');
      }
      const answer = typeof data?.answer === 'string' ? data.answer.trim() : '';
      if (!answer) return fail(400, 'bad_request');
      room.answer = answer;
      return json(200, { ok: true, state: 'answered' });
    }

    if (action === 'close' && method === 'POST') {
      this.rooms.delete(code);
      return json(200, { ok: true, state: 'closed' });
    }

    return fail(405, 'bad_request');
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }
    const id = env.SIGNAL_HUB.idFromName('global');
    const stub = env.SIGNAL_HUB.get(id);
    return stub.fetch(request);
  },
};
