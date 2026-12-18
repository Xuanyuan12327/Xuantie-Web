import { describe, it, expect } from 'vitest';
import {
  MAX_MSG_BYTES, MAX_SNAP_PROJS, encodeEnvelope, parseEnvelope, sanitizeInput, validateSnapshot,
  validHello, helloCompatible, makeHello, validateStartControl, sanitizeRule, validSignalId,
  utf8Bytes, freshNetStats,
} from '../src/netcode/protocol';
import { NET_PROTOCOL_VERSION, BUILD_TAG } from '../src/sim/Version';
import { decodeCompactSnapshot, encodeCompactSnapshot } from '../src/netcode/SnapshotCodec';
import type { Snapshot } from '../src/battle';

function fighterSnap(): Record<string, unknown> {
  return {
    x: 0, z: 0, yaw: 0, hp: 1000, en: 50, st: 0, stT: 0, aT: 0, cs: -1, cT: 0, cst: 0,
    sk: [0, 0, 0], dcd: 0, inv: 0, sT: 0, sM: 1, fl: 0, dr: 0, sp: 0, ft: 0, al: 1, dt: 0,
    g: 0, gb: 0, dl: 0, tk: 0, y: 0, vy: 0, gr: 1, gi: -1, jc: 0, adc: 0, lt: 0, ah: 0,
    pr: 100, ff: 0, ad: 0, hov: 0, cm: 0, od: 0, odt: 0, odu: 0, bu: 0, pt: 0, pc: 0,
    gcd: 0, am: 0, bc: 0, pa: 0, bl: 0, gbk: 0, aih: 0, ek: 0,
  };
}

function makeSnap(): Snapshot {
  return {
    tm: 1.5, tl: 97.5, over: 0, winner: -1, reason: 'ko',
    fs: [fighterSnap(), fighterSnap()] as unknown as Snapshot['fs'],
    ps: [], as: [], ob: [3, 3], ev: [{ k: 'shake', m: 0.2 }],
    rd: 1, ws: [0, 0], mo: 0, bo: 3, re: 0,
  };
}

describe('net protocol v2', () => {
  it('encodes and parses envelopes with version/seq/ts/ack', () => {
    const enc = encodeEnvelope('snap', 7, 1700000000000, { a: 1 }, 12);
    expect(enc.ok).toBe(true);
    if (!enc.ok) return;
    const parsed = parseEnvelope(enc.raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.msg.v).toBe(NET_PROTOCOL_VERSION);
    expect(parsed.msg.t).toBe('snap');
    expect(parsed.msg.seq).toBe(7);
    expect(parsed.msg.ts).toBe(1700000000000);
    expect(parsed.msg.ack).toBe(12);
    expect(parsed.msg.d).toEqual({ a: 1 });
  });

  it('rejects malformed envelopes', () => {
    expect(parseEnvelope(123)).toMatchObject({ ok: false });
    expect(parseEnvelope('')).toMatchObject({ ok: false, error: 'empty' });
    expect(parseEnvelope('{not json')).toMatchObject({ ok: false, error: 'json' });
    expect(parseEnvelope('[]')).toMatchObject({ ok: false });
    expect(parseEnvelope(JSON.stringify({ v: 2, t: 'bogus', seq: 1, ts: 1 }))).toMatchObject({ ok: false, error: 'bad-type' });
    expect(parseEnvelope(JSON.stringify({ v: -1, t: 'ping', seq: 1, ts: 1 }))).toMatchObject({ ok: false, error: 'bad-version' });
    expect(parseEnvelope(JSON.stringify({ v: 2, t: 'ping', seq: 1.5, ts: 1 }))).toMatchObject({ ok: false, error: 'bad-seq' });
    expect(parseEnvelope(JSON.stringify({ v: 2, t: 'ping', seq: 1, ts: -5 }))).toMatchObject({ ok: false, error: 'bad-ts' });
    expect(parseEnvelope(JSON.stringify({ v: 2, t: 'snap', seq: 1, ts: 1, ack: -2 }))).toMatchObject({ ok: false, error: 'bad-ack' });
  });

  it('keeps an old-version hello parseable so the handshake can report the mismatch', () => {
    const raw = JSON.stringify({ v: 1, t: 'hello', seq: 1, ts: 100, d: { v: 1, build: '1.0.0' } });
    const parsed = parseEnvelope(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.msg.v).toBe(1);
      expect(validHello(parsed.msg.d)).toBe(true);
      const compat = helloCompatible(parsed.msg.d as { v: number; build: string });
      expect(compat.ok).toBe(false);
      expect(compat.reason).toContain('版本不匹配');
    }
  });

  it('hello payloads: current build is compatible, garbage is rejected', () => {
    const hello = makeHello();
    expect(hello.v).toBe(NET_PROTOCOL_VERSION);
    expect(hello.build).toBe(BUILD_TAG);
    expect(validHello(hello)).toBe(true);
    expect(helloCompatible(hello)).toEqual({ ok: true });
    expect(validHello(null)).toBe(false);
    expect(validHello({ v: '2', build: 'x' })).toBe(false);
    expect(validHello({ v: 2, build: '' })).toBe(false);
    expect(validHello({ v: 2, build: 'x'.repeat(200) })).toBe(false);
  });

  it('enforces the payload size limit', () => {
    const big = 'x'.repeat(MAX_MSG_BYTES + 100);
    expect(encodeEnvelope('snap', 1, 1, { big }).ok).toBe(false);
    expect(parseEnvelope(JSON.stringify({ v: 2, t: 'snap', seq: 1, ts: 1, d: big }))).toMatchObject({ ok: false, error: 'oversize' });
    expect(utf8Bytes('abc')).toBe(3);
  });

  it('sanitizeInput rebuilds clean inputs and rejects invalid ones', () => {
    const inp = sanitizeInput({ mx: 0.5, mz: -0.25, aimX: 1.5, aimZ: 2.5, aimY: 1, basic: true, q: true, evil: 'x' });
    expect(inp).not.toBeNull();
    if (!inp) return;
    expect(inp.mx).toBe(0.5);
    expect(inp.mz).toBe(-0.25);
    expect(inp.aimY).toBe(1);
    expect(inp.basic).toBe(true);
    expect(inp.q).toBe(true);
    expect(inp.dash).toBe(false);
    expect((inp as unknown as Record<string, unknown>).evil).toBeUndefined();
    expect(sanitizeInput(null)).toBeNull();
    expect(sanitizeInput({ mx: 0.5, mz: 0, aimX: 0, aimZ: 0 })).toBeNull();
    expect(sanitizeInput({ mx: 0.5, mz: 0, aimX: 0, aimZ: 0, aimY: 1, basic: 'yes' })).toBeNull();
    expect(sanitizeInput({ mx: 5, mz: 0, aimX: 0, aimZ: 0, aimY: 1 })).toBeNull();
    expect(sanitizeInput({ mx: NaN, mz: 0, aimX: 0, aimZ: 0, aimY: 1 })).toBeNull();
  });

  it('validateSnapshot accepts a valid snapshot', () => {
    expect(validateSnapshot(makeSnap())).toBe(true);
    const s = makeSnap();
    s.sd = 0; s.oc = [0, 50, -1, 10, 0]; s.cc = 0;
    expect(validateSnapshot(s)).toBe(true);
  });

  it('validateSnapshot rejects invalid fields and oversized arrays', () => {
    const cases: ((s: Record<string, unknown>) => void)[] = [
      (s) => { s.tm = -1; },
      (s) => { s.tm = NaN; },
      (s) => { s.over = 2; },
      (s) => { s.winner = 3; },
      (s) => { s.reason = 'ragequit'; },
      (s) => { s.fs = [fighterSnap()]; },
      (s) => { (s.fs as Record<string, unknown>[])[0].hp = 'full'; },
      (s) => { (s.fs as Record<string, unknown>[])[0].st = 99; },
      (s) => { (s.fs as Record<string, unknown>[])[0].al = 2; },
      (s) => { (s.fs as Record<string, unknown>[])[0].sk = [0, 0]; },
      (s) => { (s.fs as Record<string, unknown>[])[0].y = Infinity; },
      (s) => { s.ps = [{ id: 1 }]; },
      (s) => { s.ps = Array.from({ length: MAX_SNAP_PROJS + 1 }, () => ({})); },
      (s) => { s.as = [{ id: 1, o: 0, x: 0, z: 0, r: 'big', delay: 1, t: 0, c: 0xffffff }]; },
      (s) => { s.ob = [-1]; },
      (s) => { s.ev = [{ k: 'shout', n: { nested: 1 } }]; },
      (s) => { s.rd = -1; },
      (s) => { s.ws = [0]; },
      (s) => { s.mo = 1.5; },
      (s) => { s.bo = 0; },
      (s) => { s.re = 2; },
      (s) => { s.sd = -1; },
      (s) => { s.oc = [1, 2, 3, 4, 5, 6, 7]; },
      (s) => { s.cc = -3; },
      (s) => { s.res = { winner: 9 }; },
    ];
    for (const mutate of cases) {
      const s = makeSnap() as unknown as Record<string, unknown>;
      mutate(s);
      expect(validateSnapshot(s), mutate.toString()).toBe(false);
    }
    expect(validateSnapshot(null)).toBe(false);
  });

  it('validateStartControl sanitises valid payloads and rejects bad ones', () => {
    const ok = validateStartControl({ p1: 'blade', p2: 'tank', mapId: 'lava', bestOf: 5, rule: { dmgMul: 1.5, noHazard: true, junk: 1 } });
    expect(ok).toEqual({ p1: 'blade', p2: 'tank', mapId: 'lava', bestOf: 5, rule: { dmgMul: 1.5, noHazard: true } });
    expect(validateStartControl({ p1: 'blade', p2: 'tank', mapId: 'lava', bestOf: 3 })).toEqual({
      p1: 'blade', p2: 'tank', mapId: 'lava', bestOf: 3, rule: undefined,
    });
    expect(validateStartControl({ p1: 'god', p2: 'tank', mapId: 'lava', bestOf: 3 })).toBeNull();
    expect(validateStartControl({ p1: 'blade', p2: 'tank', mapId: 'moon', bestOf: 3 })).toBeNull();
    expect(validateStartControl({ p1: 'blade', p2: 'tank', mapId: 'lava', bestOf: 12 })).toBeNull();
    expect(validateStartControl({ p1: 'blade', p2: 'tank', mapId: 'lava', bestOf: 3, rule: { dmgMul: 100 } })).toBeNull();
    expect(validateStartControl(null)).toBeNull();
  });

  it('sanitizeRule boundaries', () => {
    expect(sanitizeRule(undefined)).toBeUndefined();
    expect(sanitizeRule(null)).toBeUndefined();
    expect(sanitizeRule('x')).toBeNull();
    expect(sanitizeRule({ cdMul: 0.05 })).toBeNull();
    expect(sanitizeRule({ energyMul: 10 })).toBeNull();
    expect(sanitizeRule({ noHazard: 'yes' })).toBeNull();
    expect(sanitizeRule({ dmgMul: 0.5, cdMul: 1.75, energyMul: 2, noHazard: false })).toEqual({ dmgMul: 0.5, cdMul: 1.75, energyMul: 2, noHazard: false });
  });

  it('validSignalId only accepts known callouts', () => {
    expect(validSignalId('push', ['push', 'help'])).toBe(true);
    expect(validSignalId('help', ['push', 'help'])).toBe(true);
    expect(validSignalId('spam', ['push', 'help'])).toBe(false);
    expect(validSignalId(5, ['push'])).toBe(false);
    expect(validSignalId('x'.repeat(30), ['push'])).toBe(false);
  });

  it('freshNetStats starts zeroed', () => {
    const st = freshNetStats();
    expect(st.txMsgs).toBe(0);
    expect(st.handshake).toBe('pending');
    expect(st.lastSnapSeq).toBe(0);
  });

  it('supports MAX_SNAP_PROJS=128, multi-actor snapshots (up to 16), and compact <4KB encoding', () => {
    expect(MAX_SNAP_PROJS).toBe(128);
    const snap = makeSnap();
    snap.fs = Array.from({ length: 6 }, (_, i) => ({
      ...(fighterSnap() as unknown as Snapshot['fs'][number]),
      id: i + 1,
      tm: i < 2 ? 0 : 1,
      rl: i < 2 ? 'player' : 'minion',
      x: i * 1.5,
      z: -i * 0.5,
    }));
    snap.ps = Array.from({ length: 20 }, (_, i) => ({
      id: i + 1, o: i % 6, kind: 'bolt',
      x: i, y: 1.2, z: -i, vx: 12, vy: 0, vz: 4, gv: 0, c: 0x55f0ff, r: 0.35,
      t: 0.1, dur: 1, sx: 0, sz: 0, tx: 10, tz: 10, y0: 1.2, ty: 1.2,
    }));
    expect(validateSnapshot(snap)).toBe(true);

    const compact = encodeCompactSnapshot(snap);
    const bytes = utf8Bytes(JSON.stringify(compact));
    expect(bytes).toBeLessThan(4096);

    const restored = decodeCompactSnapshot(compact);
    expect(restored.fs).toHaveLength(6);
    expect(restored.ps).toHaveLength(20);
    expect(validateSnapshot(restored)).toBe(true);
  });
});
