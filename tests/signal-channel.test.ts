import { afterEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DEFAULT_SIGNAL_BASE,
  ROOM_ALPHABET,
  ROOM_CODE_RE,
  SIGNAL_ERROR_TEXT,
  SignalError,
  closeRoom,
  createRoom,
  getRoom,
  isAbortError,
  isCloudSignalBase,
  isSignalError,
  normalizeRoomCode,
  signalBaseUrl,
  submitAnswer,
  waitAnswer,
  type SignalErrorCode,
  type SignalFetch,
  type SignalFetchInit,
  type SignalResponseLike,
} from '../src/netcode/signalChannel';
import {
  buildConnectPacket,
  buildPublishPacket,
  buildSubscribePacket,
  decodeVarInt,
  encodeVarInt,
  parsePackets,
} from '../src/netcode/cloudSignal';
import { DEFAULT_STUN_URLS, buildIceServers } from '../src/net';
import { createSignalServer } from '../scripts/signal-server.mjs';

function jsonResp(status: number, body: unknown): SignalResponseLike {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

interface StubCall {
  url: string;
  init?: SignalFetchInit;
}

function makeFetch(handler: (url: string, init?: SignalFetchInit) => SignalResponseLike | Promise<SignalResponseLike>) {
  const calls: StubCall[] = [];
  const fetchImpl: SignalFetch = async (url, init) => {
    calls.push({ url, init });
    return await handler(url, init);
  };
  return { fetchImpl, calls };
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'no-error';
  } catch (e) {
    return isSignalError(e) ? e.code : `non-signal:${String(e)}`;
  }
}

describe('signalChannel · 纯函数工具', () => {
  it('signalBaseUrl：默认 /signal，读取 VITE_SIGNAL_URL 并去掉末尾斜杠', () => {
    expect(DEFAULT_SIGNAL_BASE).toBe('/signal');
    expect(signalBaseUrl({})).toBe('/signal');
    expect(signalBaseUrl({ VITE_SIGNAL_URL: '' })).toBe('/signal');
    expect(signalBaseUrl({ VITE_SIGNAL_URL: '   ' })).toBe('/signal');
    expect(signalBaseUrl({ VITE_SIGNAL_URL: '/' })).toBe('/signal');
    expect(signalBaseUrl({ VITE_SIGNAL_URL: 'https://sig.example.com/signal/' })).toBe('https://sig.example.com/signal');
    expect(signalBaseUrl({ VITE_SIGNAL_URL: 'https://sig.example.com/signal///' })).toBe('https://sig.example.com/signal');
    expect(signalBaseUrl({ VITE_SIGNAL_URL: ' /api/sig ' })).toBe('/api/sig');
  });

  it('normalizeRoomCode：转大写、剔除非法字符、截断 4 位', () => {
    expect(normalizeRoomCode('abcd')).toBe('ABCD');
    expect(normalizeRoomCode('ab-cd')).toBe('ABCD');
    expect(normalizeRoomCode(' a b c d ')).toBe('ABCD');
    expect(normalizeRoomCode('ab0oi1')).toBe('AB');
    expect(normalizeRoomCode('ABCDEFGH')).toBe('ABCD');
    expect(normalizeRoomCode('ＸＹＡＢＣ')).toBe('XYAB'); // 全角字母先折回半角
    expect(normalizeRoomCode('ａｂｃｄ')).toBe('ABCD');
    expect(normalizeRoomCode('')).toBe('');
    expect(normalizeRoomCode('9801')).toBe('98');
  });

  it('ROOM_ALPHABET / ROOM_CODE_RE 与方案一致', () => {
    expect(ROOM_ALPHABET).toBe('ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    expect(ROOM_ALPHABET.length).toBe(32);
    expect(ROOM_CODE_RE.test('ABCD')).toBe(true);
    expect(ROOM_CODE_RE.test('2345')).toBe(true);
    expect(ROOM_CODE_RE.test('AB0D')).toBe(false);
    expect(ROOM_CODE_RE.test('ABID')).toBe(false);
    expect(ROOM_CODE_RE.test('ABOD')).toBe(false);
    expect(ROOM_CODE_RE.test('ABC')).toBe(false);
    expect(ROOM_CODE_RE.test('ABCDE')).toBe(false);
    expect(ROOM_CODE_RE.test('abcd')).toBe(false);
  });

  it('SignalError 错误码文案齐全且可判定', () => {
    const codes: SignalErrorCode[] = [
      'room_not_found', 'room_expired', 'room_taken', 'rate_limited', 'too_large',
      'bad_request', 'network', 'timeout', 'aborted', 'bad_response',
    ];
    for (const code of codes) {
      expect(SIGNAL_ERROR_TEXT[code].length).toBeGreaterThan(0);
    }
    const e = new SignalError('room_expired');
    expect(isSignalError(e)).toBe(true);
    expect(isAbortError(e)).toBe(false);
    expect(isAbortError(new SignalError('aborted'))).toBe(true);
    expect(e.status).toBe(0);
    expect(new SignalError('room_taken', undefined, 409).status).toBe(409);
    expect(isSignalError(new Error('x'))).toBe(false);
  });
});

describe('signalChannel · createRoom', () => {
  it('POST /room 提交 offer 并返回 code / expiresAt', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResp(201, { ok: true, code: 'abcd', expiresAt: 1234 }));
    const res = await createRoom('VSO2.offer', { baseUrl: 'https://sig.example.com/signal/', fetchImpl });
    expect(res).toEqual({ code: 'ABCD', expiresAt: 1234 });
    expect(calls.length).toBe(1);
    expect(calls[0].url).toBe('https://sig.example.com/signal/room');
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].init?.headers?.['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ offer: 'VSO2.offer' });
  });

  it('空 offer 直接拒绝（不发起请求）', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResp(201, { ok: true, code: 'ABCD', expiresAt: 1 }));
    expect(await codeOf(createRoom('   ', { fetchImpl }))).toBe('bad_request');
    expect(calls.length).toBe(0);
  });

  it('错误码映射：rate_limited / too_large / bad_request / room_not_found', async () => {
    const mk = (status: number, body: unknown) => makeFetch(() => jsonResp(status, body)).fetchImpl;
    expect(await codeOf(createRoom('x', { fetchImpl: mk(429, { ok: false, error: 'rate_limited' }) }))).toBe('rate_limited');
    expect(await codeOf(createRoom('x', { fetchImpl: mk(413, { ok: false, error: 'too_large' }) }))).toBe('too_large');
    expect(await codeOf(createRoom('x', { fetchImpl: mk(400, { ok: false, error: 'bad_request' }) }))).toBe('bad_request');
    expect(await codeOf(createRoom('x', { fetchImpl: mk(404, { ok: false, error: 'room_not_found' }) }))).toBe('room_not_found');
  });

  it('错误信息带中文可读文案与状态码', async () => {
    try {
      await createRoom('x', { fetchImpl: makeFetch(() => jsonResp(429, { ok: false, error: 'rate_limited' })).fetchImpl });
      throw new Error('should have thrown');
    } catch (e) {
      expect(isSignalError(e)).toBe(true);
      const err = e as SignalError;
      expect(err.code).toBe('rate_limited');
      expect(err.status).toBe(429);
      expect(err.message).toBe(SIGNAL_ERROR_TEXT.rate_limited);
    }
  });

  it('非 JSON / 未知错误 / 路径错误 → bad_response', async () => {
    const garbage: SignalResponseLike = { ok: false, status: 500, json: async () => { throw new Error('not json'); } };
    expect(await codeOf(createRoom('x', { fetchImpl: makeFetch(() => garbage).fetchImpl }))).toBe('bad_response');
    expect(await codeOf(createRoom('x', { fetchImpl: makeFetch(() => jsonResp(200, { ok: false, error: 'weird' })).fetchImpl }))).toBe('bad_response');
    expect(await codeOf(createRoom('x', { fetchImpl: makeFetch(() => jsonResp(404, { ok: false, error: 'not_found' })).fetchImpl }))).toBe('bad_response');
    // 缺字段也算坏响应
    expect(await codeOf(createRoom('x', { fetchImpl: makeFetch(() => jsonResp(201, { ok: true })).fetchImpl }))).toBe('bad_response');
    expect(await codeOf(createRoom('x', { fetchImpl: makeFetch(() => jsonResp(201, { ok: true, code: 'ABCD' })).fetchImpl }))).toBe('bad_response');
  });

  it('网络异常 → network（status 0）', async () => {
    const fetchImpl: SignalFetch = async () => { throw new TypeError('Failed to fetch'); };
    try {
      await createRoom('x', { fetchImpl });
      throw new Error('should have thrown');
    } catch (e) {
      const err = e as SignalError;
      expect(err.code).toBe('network');
      expect(err.status).toBe(0);
      expect(err.message).toContain('无法连接信令服务');
    }
  });

  it('请求超时 → timeout', async () => {
    const hang: SignalFetch = (_url, init) => new Promise<SignalResponseLike>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
    expect(await codeOf(createRoom('x', { fetchImpl: hang, timeoutMs: 10 }))).toBe('timeout');
  });

  it('外部 AbortSignal：调用前已中止 / 调用中中止 → aborted', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResp(201, { ok: true, code: 'ABCD', expiresAt: 1 }));
    const pre = new AbortController();
    pre.abort();
    expect(await codeOf(createRoom('x', { fetchImpl, signal: pre.signal }))).toBe('aborted');
    expect(calls.length).toBe(0);

    const hang: SignalFetch = (_url, init) => new Promise<SignalResponseLike>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
    const live = new AbortController();
    const p = createRoom('x', { fetchImpl: hang, signal: live.signal, timeoutMs: 5000 });
    live.abort();
    expect(await codeOf(p)).toBe('aborted');
  });
});

describe('signalChannel · getRoom / submitAnswer / closeRoom', () => {
  it('getRoom 返回 state 与 offer', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResp(200, { ok: true, state: 'waiting', offer: 'VSO2.offer' }));
    const info = await getRoom('abcd', { baseUrl: '/signal', fetchImpl });
    expect(info).toEqual({ state: 'waiting', offer: 'VSO2.offer' });
    expect(calls[0].url).toBe('/signal/room/ABCD');
    expect(calls[0].init?.method).toBe('GET');
  });

  it('getRoom 错误：404 → room_not_found；410 → room_expired；非法码本地拒绝', async () => {
    expect(await codeOf(getRoom('ZZZZ', { fetchImpl: makeFetch(() => jsonResp(404, { ok: false, error: 'room_not_found' })).fetchImpl }))).toBe('room_not_found');
    expect(await codeOf(getRoom('ZZZZ', { fetchImpl: makeFetch(() => jsonResp(410, { ok: false, error: 'room_expired' })).fetchImpl }))).toBe('room_expired');
    const { fetchImpl, calls } = makeFetch(() => jsonResp(200, { ok: true, state: 'waiting' }));
    expect(await codeOf(getRoom('0000', { fetchImpl }))).toBe('bad_request');
    expect(calls.length).toBe(0);
  });

  it('submitAnswer：成功返回 answered；409 → room_taken；空应答本地拒绝', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResp(200, { ok: true, state: 'answered' }));
    expect(await submitAnswer('abcd', 'VSA2.ans', { baseUrl: '/signal', fetchImpl })).toBe('answered');
    expect(calls[0].url).toBe('/signal/room/ABCD/answer');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ answer: 'VSA2.ans' });
    expect(await codeOf(submitAnswer('ABCD', 'VSA2.ans', { fetchImpl: makeFetch(() => jsonResp(409, { ok: false, error: 'room_taken' })).fetchImpl }))).toBe('room_taken');
    const empty = makeFetch(() => jsonResp(200, { ok: true, state: 'answered' }));
    expect(await codeOf(submitAnswer('ABCD', '  ', { fetchImpl: empty.fetchImpl }))).toBe('bad_request');
    expect(empty.calls.length).toBe(0);
  });

  it('closeRoom 永不抛错：成功 true，404/网络失败 false，非法码 false', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResp(200, { ok: true, state: 'closed' }));
    expect(await closeRoom('abcd', { baseUrl: '/signal', fetchImpl })).toBe(true);
    expect(calls[0].init?.method).toBe('POST');
    expect(await closeRoom('ABCD', { fetchImpl: makeFetch(() => jsonResp(404, { ok: false, error: 'room_not_found' })).fetchImpl })).toBe(false);
    expect(await closeRoom('ABCD', { fetchImpl: makeFetch(() => jsonResp(410, { ok: false, error: 'room_expired' })).fetchImpl })).toBe(false);
    const dead: SignalFetch = async () => { throw new TypeError('offline'); };
    expect(await closeRoom('ABCD', { fetchImpl: dead })).toBe(false);
    const { fetchImpl: notCalled, calls: c2 } = makeFetch(() => jsonResp(200, { ok: true }));
    expect(await closeRoom('12', { fetchImpl: notCalled })).toBe(false);
    expect(c2.length).toBe(0);
  });
});

describe('signalChannel · waitAnswer 轮询', () => {
  it('轮询到 answered 后返回应答码', async () => {
    let n = 0;
    const { fetchImpl, calls } = makeFetch(() => {
      n += 1;
      if (n < 3) return jsonResp(200, { ok: true, state: 'waiting' });
      return jsonResp(200, { ok: true, state: 'answered', answer: 'VSA2.answer' });
    });
    const res = await waitAnswer('abcd', { baseUrl: '/signal', fetchImpl, pollIntervalMs: 1, maxWaitMs: 500 });
    expect(res).toEqual({ state: 'answered', answer: 'VSA2.answer' });
    expect(calls.length).toBe(3);
    expect(calls.every((c) => c.url === '/signal/room/ABCD/answer' && c.init?.method === 'GET')).toBe(true);
  });

  it('超过 maxWaitMs 仍未应答 → timeout', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResp(200, { ok: true, state: 'waiting' }));
    const t0 = Date.now();
    expect(await codeOf(waitAnswer('ABCD', { fetchImpl, pollIntervalMs: 5, maxWaitMs: 30 }))).toBe('timeout');
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('expiresAt 早于 maxWaitMs 时以 expiresAt 为截止', async () => {
    const { fetchImpl } = makeFetch(() => jsonResp(200, { ok: true, state: 'waiting' }));
    const t0 = Date.now();
    const code = await codeOf(waitAnswer('ABCD', {
      fetchImpl, pollIntervalMs: 5, maxWaitMs: 60_000, expiresAt: Date.now() + 20,
    }));
    expect(code).toBe('timeout');
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it('等待中被 AbortSignal 取消 → aborted', async () => {
    const ac = new AbortController();
    const { fetchImpl, calls } = makeFetch(() => {
      if (calls.length === 1) ac.abort();
      return jsonResp(200, { ok: true, state: 'waiting' });
    });
    const p = waitAnswer('ABCD', { fetchImpl, pollIntervalMs: 20, maxWaitMs: 5000, signal: ac.signal });
    expect(await codeOf(p)).toBe('aborted');
    expect(calls.length).toBe(1);
  });

  it('服务端错误在轮询中直接抛出（404 / 410 / 429）', async () => {
    const mk = (status: number, body: unknown) => makeFetch(() => jsonResp(status, body)).fetchImpl;
    expect(await codeOf(waitAnswer('ABCD', { fetchImpl: mk(404, { ok: false, error: 'room_not_found' }), pollIntervalMs: 1 }))).toBe('room_not_found');
    expect(await codeOf(waitAnswer('ABCD', { fetchImpl: mk(410, { ok: false, error: 'room_expired' }), pollIntervalMs: 1 }))).toBe('room_expired');
    expect(await codeOf(waitAnswer('ABCD', { fetchImpl: mk(429, { ok: false, error: 'rate_limited' }), pollIntervalMs: 1 }))).toBe('rate_limited');
  });

  it('异常响应：state=closed → room_not_found；answered 缺 answer → bad_response', async () => {
    expect(await codeOf(waitAnswer('ABCD', {
      fetchImpl: makeFetch(() => jsonResp(200, { ok: true, state: 'closed' })).fetchImpl, pollIntervalMs: 1,
    }))).toBe('room_not_found');
    expect(await codeOf(waitAnswer('ABCD', {
      fetchImpl: makeFetch(() => jsonResp(200, { ok: true, state: 'answered' })).fetchImpl, pollIntervalMs: 1,
    }))).toBe('bad_response');
    expect(await codeOf(waitAnswer('ABCD', {
      fetchImpl: makeFetch(() => jsonResp(200, { ok: true, state: 'bogus' })).fetchImpl, pollIntervalMs: 1,
    }))).toBe('bad_response');
  });
});

describe('signalChannel ↔ signal server 端到端（真实 HTTP）', () => {
  const servers: Server[] = [];

  async function startServer(opts: Parameters<typeof createSignalServer>[0] = {}) {
    const server = createSignalServer(opts);
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const port = (server.address() as AddressInfo).port;
    return `http://127.0.0.1:${port}/signal`;
  }

  afterEach(async () => {
    const list = servers.splice(0);
    await Promise.all(list.map((s) => new Promise<void>((resolve) => {
      s.close(() => resolve());
      s.closeAllConnections?.();
    })));
  });

  it('房主建房 → 客机取 offer → 提交应答 → 房主轮询取应答 → 关闭', async () => {
    const baseUrl = await startServer();
    const created = await createRoom('VSO2.host-offer', { baseUrl });
    expect(created.code).toMatch(ROOM_CODE_RE);
    expect(created.expiresAt).toBeGreaterThan(Date.now());

    const hostWait = waitAnswer(created.code, { baseUrl, pollIntervalMs: 10, maxWaitMs: 3000 });

    const info = await getRoom(created.code, { baseUrl });
    expect(info.state).toBe('waiting');
    expect(info.offer).toBe('VSO2.host-offer');

    expect(await submitAnswer(created.code, 'VSA2.guest-answer', { baseUrl })).toBe('answered');
    const got = await hostWait;
    expect(got.answer).toBe('VSA2.guest-answer');

    expect(await closeRoom(created.code, { baseUrl })).toBe(true);
    expect(await codeOf(getRoom(created.code, { baseUrl }))).toBe('room_not_found');
  });

  it('第二个应答者收到 room_taken；过期房间收到 room_expired', async () => {
    const baseUrl = await startServer();
    const created = await createRoom('VSO2.host', { baseUrl });
    expect(await submitAnswer(created.code, 'VSA2.a', { baseUrl })).toBe('answered');
    expect(await codeOf(submitAnswer(created.code, 'VSA2.b', { baseUrl }))).toBe('room_taken');

    let t = 5_000_000;
    const baseUrl2 = await startServer({ now: () => t, ttlMs: 50 });
    const createdAt = await createRoom('VSO2.exp', { baseUrl: baseUrl2 });
    expect(createdAt.expiresAt).toBe(5_000_050);
    t += 100;
    expect(await codeOf(getRoom(createdAt.code, { baseUrl: baseUrl2 }))).toBe('room_expired');
    expect(await codeOf(waitAnswer(createdAt.code, { baseUrl: baseUrl2, pollIntervalMs: 1 }))).toBe('room_not_found');
  });

  it('房间不存在 → room_not_found；rate_limited 透传', async () => {
    const baseUrl = await startServer({ rateLimit: { windowMs: 60_000, max: 1 } });
    expect(await codeOf(getRoom('ZZZZ', { baseUrl }))).toBe('room_not_found');
    expect(await codeOf(createRoom('VSO2.first', { baseUrl }))).toBe('no-error');
    expect(await codeOf(createRoom('VSO2.second', { baseUrl }))).toBe('rate_limited');
  });
});

describe('ICE 配置（E4：STUN 可配置 + 可选 TURN）', () => {
  it('默认列表保留既有 3 个 STUN 并含国内候选，无 TURN', () => {
    const servers = buildIceServers({});
    expect(servers.length).toBe(DEFAULT_STUN_URLS.length);
    const urls = servers.map((s) => String(s.urls));
    expect(urls).toContain('stun:stun.l.google.com:19302');
    expect(urls).toContain('stun:stun1.l.google.com:19302');
    expect(urls).toContain('stun:stun.miwifi.com:3478');
    expect(urls).toContain('stun:stun.qq.com:3478');
    for (const s of servers) {
      expect(s.username).toBeUndefined();
      expect(s.credential).toBeUndefined();
    }
  });

  it('VITE_STUN_URLS 覆盖默认列表；空串回退默认', () => {
    const custom = buildIceServers({ VITE_STUN_URLS: ' stun:a.example:3478 , stun:b.example:3478 ,, stun:a.example:3478 ' });
    expect(custom.map((s) => s.urls)).toEqual(['stun:a.example:3478', 'stun:b.example:3478']);
    expect(buildIceServers({ VITE_STUN_URLS: '' }).map((s) => s.urls)).toEqual([...DEFAULT_STUN_URLS]);
    expect(buildIceServers({ VITE_STUN_URLS: '   ' }).map((s) => s.urls)).toEqual([...DEFAULT_STUN_URLS]);
  });

  it('TURN 三者齐备才注入；支持多条 URL；不写 credentialType', () => {
    const on = buildIceServers({
      VITE_TURN_URL: 'turn:turn.example.com:3478,turns:turn.example.com:5349',
      VITE_TURN_USER: 'vanta',
      VITE_TURN_CRED: 'secret',
    });
    const turns = on.filter((s) => typeof s.username === 'string');
    expect(turns.length).toBe(2);
    expect(turns.map((s) => s.urls)).toEqual(['turn:turn.example.com:3478', 'turns:turn.example.com:5349']);
    for (const t of turns) {
      expect(t.username).toBe('vanta');
      expect(t.credential).toBe('secret');
      expect('credentialType' in (t as unknown as Record<string, unknown>)).toBe(false);
    }
    // STUN 仍保留
    expect(on.length).toBe(DEFAULT_STUN_URLS.length + 2);

    for (const env of [
      { VITE_TURN_URL: 'turn:t.example.com:3478', VITE_TURN_USER: 'u' },
      { VITE_TURN_URL: 'turn:t.example.com:3478', VITE_TURN_CRED: 'c' },
      { VITE_TURN_USER: 'u', VITE_TURN_CRED: 'c' },
      { VITE_TURN_URL: '', VITE_TURN_USER: '', VITE_TURN_CRED: '' },
      { VITE_TURN_URL: '   ', VITE_TURN_USER: 'u', VITE_TURN_CRED: 'c' },
    ]) {
      const list = buildIceServers(env);
      expect(list.length).toBe(DEFAULT_STUN_URLS.length);
      expect(list.every((s) => s.username === undefined)).toBe(true);
    }
  });
});

describe('cloudSignal · MQTT 封包与云端标识', () => {
  it('isCloudSignalBase 识别 cloud / mqtt / wss://', () => {
    expect(isCloudSignalBase('cloud')).toBe(true);
    expect(isCloudSignalBase('mqtt')).toBe(true);
    expect(isCloudSignalBase('wss://broker.emqx.io:8084/mqtt')).toBe(true);
    expect(isCloudSignalBase('/signal')).toBe(false);
    expect(isCloudSignalBase('https://sig.example.com/signal')).toBe(false);
  });

  it('encodeVarInt / decodeVarInt 支持多字节 SDP 长度', () => {
    for (const val of [0, 127, 128, 16383, 16384, 3456]) {
      const enc = Uint8Array.from(encodeVarInt(val));
      const dec = decodeVarInt(enc, 0);
      expect(dec).toEqual({ value: val, next: enc.length });
    }
  });

  it('buildPublishPacket + parsePackets 完整还原 2KB+ SDP 载荷与分片粘包', () => {
    const bigSdp = JSON.stringify({ offer: 'VSO2.' + 'A'.repeat(2400), expiresAt: 999999999, nonce: 'n1' });
    const conn = buildConnectPacket('xt_test');
    expect(conn[0]).toBe(0x10);
    const sub = buildSubscribePacket(7, 'xuantie/sig/v1/ABCD/answer');
    expect(sub[0]).toBe(0x82);
    const pub = buildPublishPacket('xuantie/sig/v1/ABCD/offer', bigSdp, true);
    expect(pub[0]).toBe(0x31);

    // 模拟 TCP/WS 分片接收（先收一半再收另一半）
    const half = Math.floor(pub.length / 2);
    const first = parsePackets(pub.subarray(0, half));
    expect(first.packets.length).toBe(0);
    expect(first.rest.length).toBe(half);

    const combined = new Uint8Array(first.rest.length + (pub.length - half));
    combined.set(first.rest, 0);
    combined.set(pub.subarray(half), first.rest.length);
    const second = parsePackets(combined);
    expect(second.rest.length).toBe(0);
    expect(second.packets.length).toBe(1);
    expect(second.packets[0].topic).toBe('xuantie/sig/v1/ABCD/offer');
    expect(second.packets[0].payload).toBe(bigSdp);
  });
});
