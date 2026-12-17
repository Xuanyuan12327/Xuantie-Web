import { afterEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DEFAULT_MAX_BODY_BYTES,
  DEFAULT_TTL_MS,
  ROOM_ALPHABET,
  ROOM_CODE_RE,
  createSignalServer,
} from '../scripts/signal-server.mjs';

type ServerOpts = Parameters<typeof createSignalServer>[0];

const started: Server[] = [];

async function start(opts: ServerOpts = {}) {
  const server = createSignalServer(opts);
  started.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  return { server, base: `http://127.0.0.1:${port}/signal` };
}

afterEach(async () => {
  const list = started.splice(0);
  await Promise.all(list.map((s) => new Promise<void>((resolve) => {
    s.close(() => resolve());
    s.closeAllConnections?.();
  })));
});

interface Res {
  status: number;
  headers: Headers;
  json: Record<string, any> | null;
  text: string;
}

async function req(base: string, path: string, init?: RequestInit): Promise<Res> {
  const r = await fetch(base + path, init);
  const text = await r.text();
  let json: Record<string, any> | null = null;
  try { json = JSON.parse(text) as Record<string, any>; } catch { json = null; }
  return { status: r.status, headers: r.headers, json, text };
}

function postJson(base: string, path: string, body: unknown): Promise<Res> {
  return req(base, path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function createRoomReq(base: string, offer = 'VSO2.offer'): Promise<string> {
  const res = await postJson(base, '/room', { offer });
  expect(res.status).toBe(201);
  return String(res.json?.code);
}

describe('signal server · 基本契约', () => {
  it('GET /signal/health 返回 ok 与房间数', async () => {
    const { base } = await start();
    const res = await req(base, '/health');
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true, rooms: 0 });
  });

  it('房间码为 4 位、仅含字符集 ABCDEFGHJKLMNPQRSTUVWXYZ23456789', async () => {
    const { base } = await start();
    expect(ROOM_ALPHABET).toBe('ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    expect(ROOM_ALPHABET.length).toBe(32);
    for (const bad of ['0', 'O', '1', 'I']) expect(ROOM_ALPHABET.includes(bad)).toBe(false);
    for (let i = 0; i < 12; i++) {
      const code = await createRoomReq(base);
      expect(code).toMatch(ROOM_CODE_RE);
      expect(code.length).toBe(4);
      for (const ch of code) expect(ROOM_ALPHABET.includes(ch)).toBe(true);
    }
  });

  it('完整流程：创建 → 查询 → 应答 → 取应答 → 关闭 → 释放', async () => {
    const { base } = await start();
    const offer = 'VSO2.offer-payload';
    const answer = 'VSA2.answer-payload';

    const created = await postJson(base, '/room', { offer });
    expect(created.status).toBe(201);
    expect(created.json?.ok).toBe(true);
    expect(typeof created.json?.expiresAt).toBe('number');
    expect(created.json!.expiresAt).toBeGreaterThan(Date.now());
    expect(created.json!.expiresAt - Date.now()).toBeLessThanOrEqual(DEFAULT_TTL_MS + 100);
    const code: string = created.json!.code;

    const room = await req(base, `/room/${code}`);
    expect(room.status).toBe(200);
    expect(room.json).toEqual({ ok: true, state: 'waiting', offer });

    const pollWaiting = await req(base, `/room/${code}/answer`);
    expect(pollWaiting.status).toBe(200);
    expect(pollWaiting.json).toEqual({ ok: true, state: 'waiting' });

    const answered = await postJson(base, `/room/${code}/answer`, { answer });
    expect(answered.status).toBe(200);
    expect(answered.json).toEqual({ ok: true, state: 'answered' });

    const pollAnswered = await req(base, `/room/${code}/answer`);
    expect(pollAnswered.status).toBe(200);
    expect(pollAnswered.json).toEqual({ ok: true, state: 'answered', answer });

    const closed = await req(base, `/room/${code}/close`, { method: 'POST' });
    expect(closed.status).toBe(200);
    expect(closed.json).toEqual({ ok: true, state: 'closed' });

    const gone = await req(base, `/room/${code}`);
    expect(gone.status).toBe(404);
    expect(gone.json).toEqual({ ok: false, error: 'room_not_found' });
  });

  it('房间码 URL 小写也可访问', async () => {
    const { base } = await start({ makeCode: () => 'ABCD' });
    const code = await createRoomReq(base, 'VSO2.lower');
    expect(code).toBe('ABCD');
    const res = await req(base, '/room/abcd');
    expect(res.status).toBe(200);
    expect(res.json?.state).toBe('waiting');
  });

  it('重复应答返回 409 room_taken，先到的应答保留', async () => {
    const { base } = await start();
    const code = await createRoomReq(base);
    const first = await postJson(base, `/room/${code}/answer`, { answer: 'VSA2.first' });
    expect(first.status).toBe(200);
    const second = await postJson(base, `/room/${code}/answer`, { answer: 'VSA2.second' });
    expect(second.status).toBe(409);
    expect(second.json).toEqual({ ok: false, error: 'room_taken' });
    const poll = await req(base, `/room/${code}/answer`);
    expect(poll.json).toEqual({ ok: true, state: 'answered', answer: 'VSA2.first' });
  });

  it('不存在的房间返回 404 room_not_found（各接口一致）', async () => {
    const { base } = await start();
    const code = 'ZZZZ';
    for (const [method, path, body] of [
      ['GET', `/room/${code}`, undefined],
      ['GET', `/room/${code}/answer`, undefined],
      ['POST', `/room/${code}/answer`, { answer: 'VSA2.x' }],
      ['POST', `/room/${code}/close`, undefined],
    ] as const) {
      const res = body === undefined
        ? await req(base, path, { method })
        : await postJson(base, path, body);
      expect(res.status).toBe(404);
      expect(res.json).toEqual({ ok: false, error: 'room_not_found' });
    }
  });

  it('房间码格式非法返回 400 bad_request', async () => {
    const { base } = await start();
    for (const path of ['/room/0000', '/room/AB0D', '/room/ABC', '/room/ABCDE', '/room/AB-D']) {
      const res = await req(base, path);
      expect(res.status).toBe(400);
      expect(res.json).toEqual({ ok: false, error: 'bad_request' });
    }
  });

  it('非法请求体返回 400 bad_request', async () => {
    const { base } = await start();
    const noOffer = await postJson(base, '/room', {});
    expect(noOffer.status).toBe(400);
    expect(noOffer.json?.error).toBe('bad_request');

    const blankOffer = await postJson(base, '/room', { offer: '   ' });
    expect(blankOffer.status).toBe(400);

    const numericOffer = await postJson(base, '/room', { offer: 123 });
    expect(numericOffer.status).toBe(400);

    const badJson = await postJson(base, '/room', '{"offer":');
    expect(badJson.status).toBe(400);

    const emptyBody = await req(base, '/room', { method: 'POST' });
    expect(emptyBody.status).toBe(400);

    const arrayBody = await postJson(base, '/room', [{ offer: 'x' }]);
    expect(arrayBody.status).toBe(400);

    const code = await createRoomReq(base);
    const noAnswer = await postJson(base, `/room/${code}/answer`, {});
    expect(noAnswer.status).toBe(400);
    expect(noAnswer.json?.error).toBe('bad_request');
  });

  it('请求体超过 48KB 返回 413 too_large（建房与应答）', async () => {
    const { base } = await start();
    expect(DEFAULT_MAX_BODY_BYTES).toBe(48 * 1024);
    const big = 'VSO2.' + 'x'.repeat(50_000);
    const res = await postJson(base, '/room', { offer: big });
    expect(res.status).toBe(413);
    expect(res.json).toEqual({ ok: false, error: 'too_large' });

    const code = await createRoomReq(base, 'VSO2.small');
    const res2 = await postJson(base, `/room/${code}/answer`, { answer: big });
    expect(res2.status).toBe(413);
    expect(res2.json).toEqual({ ok: false, error: 'too_large' });
  });

  it('未匹配路由 404 not_found；方法不允许 405 bad_request', async () => {
    const { base } = await start();
    const unknown = await req(base, '/nope');
    expect(unknown.status).toBe(404);
    expect(unknown.json).toEqual({ ok: false, error: 'not_found' });

    const wrongMethod = await req(base, '/room', { method: 'DELETE' });
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.json).toEqual({ ok: false, error: 'bad_request' });

    const extraSeg = await req(base, '/room/ABCD/answer/extra');
    expect(extraSeg.status).toBe(404);

    const healthPost = await req(base, '/health', { method: 'POST' });
    expect(healthPost.status).toBe(405);
  });

  it('自带 CORS：OPTIONS 预检 204 + 响应头', async () => {
    const { base } = await start();
    const pre = await fetch(`${base}/room`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'POST' },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe('*');
    expect(pre.headers.get('access-control-allow-methods')).toContain('POST');
    expect(pre.headers.get('access-control-allow-headers')).toContain('Content-Type');

    const health = await fetch(`${base}/health`);
    expect(health.headers.get('access-control-allow-origin')).toBe('*');
    expect(health.headers.get('content-type')).toContain('application/json');
    expect(health.headers.get('cache-control')).toBe('no-store');
    await health.text();
  });

  it('makeCode 撞码时自动回退到随机码', async () => {
    const { base } = await start({ makeCode: () => 'ABCD' });
    const first = await createRoomReq(base, 'VSO2.a');
    expect(first).toBe('ABCD');
    const second = await createRoomReq(base, 'VSO2.b');
    expect(second).not.toBe('ABCD');
    expect(second).toMatch(ROOM_CODE_RE);
  });
});

describe('signal server · 过期 / 清理', () => {
  it('TTL 过期返回 410 room_expired 并惰性释放（各接口一致）', async () => {
    let t = 1_000_000;
    const { base } = await start({ now: () => t, ttlMs: 100 });

    const c1 = await postJson(base, '/room', { offer: 'VSO2.t1' });
    expect(c1.json?.expiresAt).toBe(1_000_100);
    t += 50;
    const alive = await req(base, `/room/${c1.json!.code}`);
    expect(alive.status).toBe(200);
    t += 60; // 越过 expiresAt
    const expired = await req(base, `/room/${c1.json!.code}`);
    expect(expired.status).toBe(410);
    expect(expired.json).toEqual({ ok: false, error: 'room_expired' });
    const afterLazyDelete = await req(base, `/room/${c1.json!.code}`);
    expect(afterLazyDelete.status).toBe(404);
    expect(afterLazyDelete.json?.error).toBe('room_not_found');

    // GET answer
    const c2 = await postJson(base, '/room', { offer: 'VSO2.t2' });
    t += 101;
    const expiredAnswer = await req(base, `/room/${c2.json!.code}/answer`);
    expect(expiredAnswer.status).toBe(410);
    expect(expiredAnswer.json?.error).toBe('room_expired');

    // POST answer
    const c3 = await postJson(base, '/room', { offer: 'VSO2.t3' });
    t += 101;
    const expiredPost = await postJson(base, `/room/${c3.json!.code}/answer`, { answer: 'VSA2.a' });
    expect(expiredPost.status).toBe(410);
    expect(expiredPost.json?.error).toBe('room_expired');

    // POST close
    const c4 = await postJson(base, '/room', { offer: 'VSO2.t4' });
    t += 101;
    const expiredClose = await req(base, `/room/${c4.json!.code}/close`, { method: 'POST' });
    expect(expiredClose.status).toBe(410);
    expect(expiredClose.json?.error).toBe('room_expired');
  });

  it('定时扫除回收过期房间（无需访问触发）', async () => {
    let t = 2_000_000;
    const { base, server } = await start({ now: () => t, ttlMs: 50, sweepMs: 5 });
    await createRoomReq(base, 'VSO2.sweep');
    expect(server.signalStats().rooms).toBe(1);
    t += 100;
    await new Promise((r) => setTimeout(r, 40));
    expect(server.signalStats().rooms).toBe(0);
    const res = await req(base, '/health');
    expect(res.json?.rooms).toBe(0);
  });
});

describe('signal server · 限流与容量', () => {
  it('写请求每 IP 限流：超限 429 rate_limited，窗口过后恢复', async () => {
    let t = 3_000_000;
    const { base } = await start({ now: () => t, rateLimit: { windowMs: 1000, max: 2 } });
    const a = await postJson(base, '/room', { offer: 'VSO2.1' });
    const b = await postJson(base, '/room', { offer: 'VSO2.2' });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const c = await postJson(base, '/room', { offer: 'VSO2.3' });
    expect(c.status).toBe(429);
    expect(c.json).toEqual({ ok: false, error: 'rate_limited' });
    t += 1001;
    const d = await postJson(base, '/room', { offer: 'VSO2.4' });
    expect(d.status).toBe(201);
  });

  it('读请求每 IP 限流：超限 429 rate_limited', async () => {
    let t = 4_000_000;
    const { base } = await start({ now: () => t, readRateLimit: { windowMs: 60_000, max: 2 } });
    const code = await createRoomReq(base, 'VSO2.read');
    expect((await req(base, `/room/${code}`)).status).toBe(200);
    expect((await req(base, `/room/${code}/answer`)).status).toBe(200);
    const third = await req(base, `/room/${code}`);
    expect(third.status).toBe(429);
    expect(third.json).toEqual({ ok: false, error: 'rate_limited' });
    t += 60_001;
    expect((await req(base, `/room/${code}`)).status).toBe(200);
  });

  it('health 不计入限流桶', async () => {
    const { base } = await start({ rateLimit: { max: 1 }, readRateLimit: { max: 1 } });
    for (let i = 0; i < 4; i++) {
      const res = await req(base, '/health');
      expect(res.status).toBe(200);
    }
  });

  it('房间总数达到上限后拒绝新建（429 rate_limited + reason=room_capacity）', async () => {
    const { base } = await start({ maxRooms: 1 });
    const first = await postJson(base, '/room', { offer: 'VSO2.only' });
    expect(first.status).toBe(201);
    const second = await postJson(base, '/room', { offer: 'VSO2.more' });
    expect(second.status).toBe(429);
    expect(second.json).toEqual({ ok: false, error: 'rate_limited', reason: 'room_capacity' });
  });
});
