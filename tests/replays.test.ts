import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { emptyInput } from '../src/input';
import {
  PACK_AIM_SCALE, PACK_MOVE_SCALE, MAX_REPLAY_STEPS, REPLAY_STORAGE_KEY,
  ReplayCursor, ReplayRecorder, clearReplays, deleteReplay, getReplay, getReplayEntry,
  isLegacyV1, isLegacyV2, listReplayEntries, listReplays, packInput, replayCompatibility, replaySizeKB,
  saveReplay, unpackInput, validateReplayData,
  type ReplayData, type PackedInput,
} from '../src/meta/Replays';
import { currentReplayVersions, REPLAY_PROTOCOL_VERSION } from '../src/sim/Version';
import { storage } from '../src/io/Storage';

function makeReplay(overrides: Partial<ReplayData> = {}): ReplayData {
  const rec = new ReplayRecorder();
  const a = emptyInput();
  a.mx = 0.5; a.mz = -0.25; a.aimX = -12.34; a.aimZ = 5.5; a.aimY = 1.05;
  a.basic = true; a.basicPress = true; a.jumpHeld = true;
  const b = emptyInput();
  b.mz = -1; b.q = true; b.overdrive = true;
  rec.push(a, b, 1);
  rec.push(a, b, 1);
  rec.push(a, b, 0.3);
  rec.addCheckpoint(2, 0x12345678);
  rec.addCheckpoint(3, 0xabcdef01);
  rec.setFinalHash(0xabcdef01);
  const data = rec.finish({
    p1: 'blade', p2: 'cannon', mapId: 'lava', mode: 'single', difficulty: 1, bestOf: 3,
    seed: 42, winner: 0, wins: [2, 0], duration: 12.5,
  });
  return { ...data, ...overrides };
}

describe('Replays v2', () => {
  beforeEach(() => clearReplays());
  afterEach(() => clearReplays());

  it('pack/unpack round-trips inputs with fixed-point precision', () => {
    const inp = emptyInput();
    inp.mx = 0.75; inp.mz = -1; inp.aimX = 3.14159; inp.aimZ = -99.999; inp.aimY = 1.5;
    inp.basic = true; inp.guard = true; inp.dash = true; inp.q = true; inp.e = true; inp.r = true;
    inp.jump = true; inp.jumpHeld = true; inp.down = true; inp.quickFall = true;
    inp.interact = true; inp.overdrive = true; inp.lockTarget = true; inp.basicPress = true;
    const p = packInput(inp);
    expect(p).toEqual([
      Math.round(0.75 * PACK_MOVE_SCALE), Math.round(-1 * PACK_MOVE_SCALE),
      Math.round(3.14159 * PACK_AIM_SCALE), Math.round(-99.999 * PACK_AIM_SCALE), Math.round(1.5 * PACK_AIM_SCALE),
      (1 << 14) - 1,
    ]);
    const out = unpackInput(p);
    expect(out.mx).toBe(0.75);
    expect(out.mz).toBe(-1);
    expect(out.aimX).toBeCloseTo(3.14159, 2);
    expect(out.aimZ).toBeCloseTo(-99.999, 2);
    for (const k of ['basic', 'guard', 'dash', 'q', 'e', 'r', 'jump', 'jumpHeld', 'down', 'quickFall', 'interact', 'overdrive', 'lockTarget', 'basicPress'] as const) {
      expect(out[k]).toBe(true);
    }
  });

  it('recorder run-length encodes identical consecutive steps', () => {
    const rec = new ReplayRecorder();
    const a = emptyInput(), b = emptyInput();
    a.mx = 0.5;
    rec.push(a, b, 1);
    rec.push(a, b, 1);
    rec.push(a, b, 1);
    rec.push(a, b, 0.3);
    const d = rec.finish({
      p1: 'blade', p2: 'tank', mapId: 'dojo', mode: 'single', difficulty: 0, bestOf: 1,
      seed: 7, winner: -1, wins: [0, 0], duration: 1,
    });
    expect(d.v).toBe(3);
    expect(d.stepCount).toBe(4);
    expect(d.frames.length).toBe(2);
    expect(d.frames[0].n).toBe(3);
    expect(d.frames[0].s).toBe(1);
    expect(d.frames[1].n).toBe(1);
    expect(d.frames[1].s).toBe(0.3);
    expect(d.versions).toEqual(currentReplayVersions());
    expect(d.seed).toBe(7);
    expect(validateReplayData(d)).toBe(true);
  });

  it('cursor replays frames in order and answers checkpoints', () => {
    const d = makeReplay();
    expect(d.frames.length).toBe(2);
    expect(d.frames[0].n).toBe(2);
    const cur = new ReplayCursor(d);
    expect(cur.total).toBe(3);
    expect(cur.finalHash).toBe(0xabcdef01);
    expect(cur.checkpointFor(1)).toBeNull();
    const f1 = cur.next()!;
    expect(f1.a.mx).toBe(0.5);
    expect(f1.b.mz).toBe(-1);
    expect(f1.s).toBe(1);
    expect(cur.checkpointFor(1)).toBeNull();
    cur.next();
    expect(cur.checkpointFor(2)).toBe(0x12345678);
    const f3 = cur.next()!;
    expect(f3.s).toBe(0.3);
    expect(cur.done).toBe(true);
    expect(cur.next()).toBeNull();
    expect(cur.checkpointFor(3)).toBe(0xabcdef01);
  });

  it('recorder ignores invalid checkpoints and refuses overflow', () => {
    const rec = new ReplayRecorder();
    rec.addCheckpoint(0, 1);
    rec.addCheckpoint(-5, 1);
    expect(rec.checkpoints.length).toBe(0);
    for (let i = 0; i < 2100; i++) rec.addCheckpoint(i + 1, i);
    expect(rec.checkpoints.length).toBe(2000);
  });

  it('validateReplayData accepts a valid v2 replay', () => {
    expect(validateReplayData(makeReplay())).toBe(true);
    expect(validateReplayData(makeReplay({ label: '决赛' }))).toBe(true);
    expect(validateReplayData(makeReplay({ rule: { dmgMul: 1.5, cdMul: 1, energyMul: 1, noHazard: true }, hpMul: 1.2 }))).toBe(true);
  });

  it('validateReplayData rejects malformed replays', () => {
    const base = makeReplay();
    const bad: unknown[] = [
      null, 42, 'x', [],
      { ...base, v: 1 },
      { ...base, id: '' },
      { ...base, id: 'x'.repeat(65) },
      { ...base, ts: -1 },
      { ...base, p1: 'unknown' },
      { ...base, mapId: 'moon' },
      { ...base, mode: '' },
      { ...base, difficulty: 9 },
      { ...base, bestOf: 0 },
      { ...base, seed: 1.5 },
      { ...base, rule: { dmgMul: 0.01, cdMul: 1, energyMul: 1, noHazard: false } },
      { ...base, hpMul: 10 },
      { ...base, versions: { ...base.versions, build: '' } },
      { ...base, winner: 2 },
      { ...base, wins: [1] },
      { ...base, duration: -1 },
      { ...base, stepCount: 0 },
      { ...base, stepCount: base.stepCount + 1 },
      { ...base, frames: [] },
      { ...base, frames: [...base.frames.slice(0, 1), { ...base.frames[1], n: 0 }] },
      { ...base, frames: [{ ...base.frames[0], s: 0.01 }, base.frames[1]] },
      { ...base, frames: [{ ...base.frames[0], a: [0, 0, 0, 0, 0, 1 << 14] as PackedInput }, base.frames[1]] },
      { ...base, frames: [{ ...base.frames[0], a: [9999, 0, 0, 0, 0, 0] as PackedInput }, base.frames[1]] },
      { ...base, frames: [{ ...base.frames[0], a: [0, 0, 0, 0, 0, -1] as PackedInput }, base.frames[1]] },
      { ...base, frames: [{ ...base.frames[0], a: [0, 0, 0, 0, 0] as unknown as PackedInput }, base.frames[1]] },
      { ...base, checkpoints: [{ n: 0, h: 1 }] },
      { ...base, checkpoints: [{ n: 3, h: 1 }, { n: 2, h: 2 }] },
      { ...base, checkpoints: [{ n: 9, h: 1 }] },
      { ...base, checkpoints: [{ n: 1, h: -1 }] },
      { ...base, finalHash: 0x1_0000_0000 },
      { ...base, label: 'x'.repeat(121) },
    ];
    for (const b of bad) expect(validateReplayData(b), JSON.stringify(b).slice(0, 80)).toBe(false);
  });

  it('rejects runs that exceed MAX_REPLAY_STEPS', () => {
    const base = makeReplay();
    const huge = { ...base, frames: [{ ...base.frames[0], n: MAX_REPLAY_STEPS + 1 }], stepCount: MAX_REPLAY_STEPS + 1, checkpoints: [] };
    expect(validateReplayData(huge)).toBe(false);
  });

  it('replayCompatibility flags protocol and ruleset version mismatches', () => {
    const d = makeReplay();
    expect(replayCompatibility(d)).toEqual({ ok: true });
    const oldProto = replayCompatibility({ ...d, versions: { ...d.versions, protocol: REPLAY_PROTOCOL_VERSION - 1 } });
    expect(oldProto.ok).toBe(false);
    expect(oldProto.reason).toContain('回放协议');
    const oldSim = replayCompatibility({ ...d, versions: { ...d.versions, sim: 99, build: 'old' } });
    expect(oldSim.ok).toBe(false);
    expect(oldSim.reason).toContain('版本不匹配');
  });

  it('flags legacy v1 and v2 replays instead of replaying them', () => {
    const legacyV1 = { v: 1, id: 'legacy-1', ts: 5, p1: 'blade', p2: 'cannon', frames: [{ n: 1 }] };
    const legacyV2 = { v: 2, id: 'legacy-2', ts: 6, p1: 'blade', p2: 'cannon', frames: [{ n: 1 }] };
    expect(isLegacyV1(legacyV1)).toBe(true);
    expect(isLegacyV2(legacyV2)).toBe(true);
    expect(isLegacyV1(makeReplay())).toBe(false);
    expect(isLegacyV2(makeReplay())).toBe(false);
    storage.writeRaw(REPLAY_STORAGE_KEY, JSON.stringify([legacyV1, legacyV2, makeReplay({ id: 'fresh', ts: 9999999999999 })]));
    const entries = listReplayEntries();
    expect(entries.length).toBe(3);
    const old1 = entries.find(e => e.id === 'legacy-1')!;
    const old2 = entries.find(e => e.id === 'legacy-2')!;
    expect(old1.compatible).toBe(false);
    expect(old1.reason).toContain('旧版本回放');
    expect(old2.compatible).toBe(false);
    expect(old2.reason).toContain('历史归档版本');
    expect(entries[0].id).toBe('fresh');
    expect(listReplays().map(r => r.id)).toEqual(['fresh']);
    expect(getReplay('legacy-1')).toBeNull();
    expect(getReplay('legacy-2')).toBeNull();
    expect(getReplayEntry('legacy-2')?.compatible).toBe(false);
    expect(getReplay('fresh')?.id).toBe('fresh');
  });

  it('saveReplay validates, deduplicates by id and deleteReplay removes', () => {
    const a = makeReplay({ id: 'a', ts: 10 });
    const b = makeReplay({ id: 'b', ts: 20 });
    expect(saveReplay(a)).toBe(true);
    expect(saveReplay(b)).toBe(true);
    expect(saveReplay({ ...a, ts: 30 })).toBe(true);
    const entries = listReplayEntries();
    expect(entries.map(e => e.id)).toEqual(['a', 'b']);
    expect(entries[0].ts).toBe(30);
    expect(saveReplay({ ...a, stepCount: -1 } as ReplayData)).toBe(false);
    deleteReplay('a');
    expect(listReplays().map(r => r.id)).toEqual(['b']);
    clearReplays();
    expect(listReplayEntries()).toEqual([]);
  });

  it('replaySizeKB reports a positive rounded size', () => {
    const kb = replaySizeKB(makeReplay());
    expect(kb).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(kb)).toBe(true);
  });
});
