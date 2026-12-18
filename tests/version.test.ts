import { describe, it, expect } from 'vitest';
import {
  APP_VERSION, BUILD_TAG, RULESET_SIGNATURE, REPLAY_PROTOCOL_VERSION, NET_PROTOCOL_VERSION,
  REPLAY_CHECKPOINT_INTERVAL, StateHasher, currentReplayVersions, hashString,
} from '../src/sim/Version';

describe('Version', () => {
  it('builds a stable build tag from version parts', () => {
    expect(APP_VERSION).toBe('3.0.0-alpha.1');
    expect(RULESET_SIGNATURE).toBe(`sim4-rules1-maps1-mechs1`);
    expect(BUILD_TAG).toBe(`${APP_VERSION}+${RULESET_SIGNATURE}`);
    expect(REPLAY_PROTOCOL_VERSION).toBe(3);
    expect(NET_PROTOCOL_VERSION).toBe(4);
    expect(REPLAY_CHECKPOINT_INTERVAL).toBe(600);
  });

  it('currentReplayVersions matches the constants', () => {
    const v = currentReplayVersions();
    expect(v.build).toBe(BUILD_TAG);
    expect(v.protocol).toBe(REPLAY_PROTOCOL_VERSION);
    expect(v.sim).toBe(4);
    expect(v.rules).toBe(1);
    expect(v.maps).toBe(1);
    expect(v.mechs).toBe(1);
  });

  it('hashString is FNV-1a 32-bit and deterministic', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(hashString('a'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(hashString('hello')).toBeGreaterThanOrEqual(0);
    expect(hashString('hello')).toBeLessThanOrEqual(0xffffffff);
  });

  it('StateHasher is order-sensitive and value-sensitive', () => {
    const a = new StateHasher().int(1).int(2).value;
    const b = new StateHasher().int(2).int(1).value;
    const c = new StateHasher().int(1).int(3).value;
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
    expect(new StateHasher().int(1).num(0.5).value).toBe(new StateHasher().int(1).num(0.5).value);
  });

  it('StateHasher quantises floats and hashes fields regardless of key order', () => {
    expect(new StateHasher().num(1.23456).value).toBe(new StateHasher().num(1.23456).value);
    expect(new StateHasher().num(1.234).value).not.toBe(new StateHasher().num(1.235).value);
    const x = new StateHasher().fields({ b: 2, a: 1 }).value;
    const y = new StateHasher().fields({ a: 1, b: 2 }).value;
    expect(x).toBe(y);
    expect(new StateHasher().fields({ a: 1, b: 2 }).value).not.toBe(new StateHasher().fields({ a: 1, b: 3 }).value);
  });

  it('supports bool / str chaining', () => {
    const h = new StateHasher().bool(true).str('blade').bool(false).value;
    expect(h).toBe(new StateHasher().bool(true).str('blade').bool(false).value);
    expect(h).not.toBe(new StateHasher().bool(false).str('blade').bool(false).value);
  });
});
