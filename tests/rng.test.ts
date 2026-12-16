import { describe, it, expect } from 'vitest';
import { Rng, hashSeed } from '../src/sim/Rng';

describe('Rng', () => {
  it('produces identical sequences for the same seed', () => {
    const a = new Rng(12345);
    const b = new Rng(12345);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('produces different sequences for different seeds', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    let same = 0;
    for (let i = 0; i < 20; i++) if (a.next() === b.next()) same++;
    expect(same).toBeLessThan(3);
  });

  it('stays within [0, 1)', () => {
    const r = new Rng(999);
    for (let i = 0; i < 500; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('treats seed 0 as a valid stable seed (not random)', () => {
    const a = new Rng(0);
    const b = new Rng(0);
    expect(a.next()).toBe(b.next());
    expect(a.state).toBe(b.state);
  });

  it('exposes its internal state for state hashing', () => {
    const r = new Rng(42);
    const s0 = r.state;
    r.next();
    expect(r.state).not.toBe(s0);
    expect(Number.isInteger(r.state)).toBe(true);
  });

  it('range / int obey bounds', () => {
    const r = new Rng(7);
    for (let i = 0; i < 200; i++) {
      const v = r.range(-2, 5);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThanOrEqual(5);
      const n = r.int(6);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(6);
    }
  });

  it('pick returns a member', () => {
    const r = new Rng(5);
    const arr = ['a', 'b', 'c'];
    for (let i = 0; i < 20; i++) expect(arr).toContain(r.pick(arr));
  });

  it('shuffle is a deterministic permutation without mutating the input', () => {
    const src = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = new Rng(11).shuffle(src);
    const b = new Rng(11).shuffle(src);
    expect(a).toEqual(b);
    expect(src).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(a.slice().sort((x, y) => x - y)).toEqual(src);
  });

  it('hashSeed is stable and case/numeric distinct', () => {
    expect(hashSeed('lava')).toBe(hashSeed('lava'));
    expect(hashSeed('lava')).not.toBe(hashSeed('deepsea'));
    expect(hashSeed('')).toBe(2166136261);
    const s = hashSeed('arena');
    expect(new Rng(s).next()).toBe(new Rng(s).next());
  });
});
