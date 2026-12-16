import { describe, it, expect, vi } from 'vitest';
import { StorageService, type StorageFailure } from '../src/io/Storage';

function makeBackend(opts: { failWrites?: boolean; failReads?: boolean } = {}) {
  const map = new Map<string, string>();
  return {
    map,
    getItem(k: string): string | null {
      if (opts.failReads) throw new Error('read denied');
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string): void {
      if (opts.failWrites) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem(k: string): void {
      map.delete(k);
    },
  };
}

describe('StorageService', () => {
  it('reads and writes through the backend', () => {
    const backend = makeBackend();
    const s = new StorageService(() => backend);
    expect(s.readRaw('k')).toBeNull();
    expect(s.writeRaw('k', 'v')).toBe(true);
    expect(backend.map.get('k')).toBe('v');
    expect(s.readRaw('k')).toBe('v');
    s.removeRaw('k');
    expect(s.readRaw('k')).toBeNull();
    expect(s.stats().failures).toBe(0);
  });

  it('reports write failures and falls back to memory', () => {
    const backend = makeBackend({ failWrites: true });
    const s = new StorageService(() => backend);
    const seen: StorageFailure[] = [];
    s.onError((f) => seen.push(f));
    expect(s.writeRaw('k', 'v')).toBe(false);
    expect(seen.length).toBe(1);
    expect(seen[0].op).toBe('write');
    expect(seen[0].backend).toBe(true);
    expect(s.readRaw('k')).toBe('v');
    expect(s.stats().memoryFallbackKeys).toBe(1);
    expect(s.stats().backendAvailable).toBe(true);
    expect(s.stats().lastError).toContain('Quota');
  });

  it('handles a missing backend without throwing', () => {
    const s = new StorageService(() => null);
    expect(s.writeRaw('k', 'v')).toBe(false);
    expect(s.readRaw('k')).toBe('v');
    expect(s.stats().backendAvailable).toBe(false);
    s.removeRaw('k');
    expect(s.readRaw('k')).toBeNull();
  });

  it('handles a throwing backend factory', () => {
    const s = new StorageService(() => { throw new Error('denied'); });
    expect(s.writeRaw('k', 'v')).toBe(false);
    expect(s.readRaw('k')).toBe('v');
    expect(s.stats().failures).toBeGreaterThan(0);
  });

  it('an onError handler that throws cannot break storage', () => {
    const backend = makeBackend({ failWrites: true });
    const s = new StorageService(() => backend);
    s.onError(() => { throw new Error('handler boom'); });
    expect(() => s.writeRaw('k', 'v')).not.toThrow();
  });

  it('readJson validates schema and distinguishes empty / corrupt / invalid', () => {
    const backend = makeBackend();
    const s = new StorageService(() => backend);
    const isObj = (v: unknown): v is { a: number } => !!v && typeof v === 'object' && typeof (v as { a?: unknown }).a === 'number';
    expect(s.readJson('x', isObj)).toEqual({ ok: false, value: null, error: 'empty' });
    backend.map.set('x', '{bad');
    expect(s.readJson('x', isObj)).toEqual({ ok: false, value: null, error: 'corrupt' });
    backend.map.set('x', JSON.stringify({ a: 'nope' }));
    expect(s.readJson('x', isObj)).toEqual({ ok: false, value: null, error: 'invalid' });
    backend.map.set('x', JSON.stringify({ a: 5 }));
    expect(s.readJson('x', isObj)).toEqual({ ok: true, value: { a: 5 } });
  });

  it('writeJson round-trips and reports serialisation failures', () => {
    const backend = makeBackend();
    const s = new StorageService(() => backend);
    expect(s.writeJson('j', { a: 1 })).toBe(true);
    expect(s.readRaw('j')).toBe('{"a":1}');
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(s.writeJson('bad', cyclic)).toBe(false);
    expect(s.failures.length).toBe(1);
  });

  it('exportAll skips missing/corrupt entries and importAll enforces whitelist', () => {
    const backend = makeBackend();
    const s = new StorageService(() => backend);
    backend.map.set('keep', JSON.stringify({ a: 1 }));
    backend.map.set('corrupt', '{oops');
    const bundle = s.exportAll(['keep', 'corrupt', 'missing']);
    expect(bundle.format).toBe('xuantie-save');
    expect(bundle.version).toBe(1);
    expect(bundle.data).toEqual({ keep: { a: 1 } });

    const destBackend = makeBackend();
    const dest = new StorageService(() => destBackend);
    const text = JSON.stringify({ ...bundle, data: { keep: { a: 1 }, evil: { x: 1 } } });
    const res = dest.importAll(text, ['keep']);
    expect(res).toEqual({ ok: true, imported: 1 });
    expect(dest.readRaw('evil')).toBeNull();
    expect(JSON.parse(dest.readRaw('keep')!)).toEqual({ a: 1 });
  });

  it('importAll rejects malformed, wrong-version and empty bundles', () => {
    const s = new StorageService(() => makeBackend());
    expect(s.importAll('not json', ['a']).ok).toBe(false);
    expect(s.importAll(JSON.stringify({ format: 'other', version: 1, data: {} }), ['a']).ok).toBe(false);
    expect(s.importAll(JSON.stringify({ format: 'xuantie-save', version: 2, data: { a: 1 } }), ['a']).ok).toBe(false);
    expect(s.importAll(JSON.stringify({ format: 'xuantie-save', version: 1, data: { b: 1 } }), ['a']).ok).toBe(false);
  });

  it('importAll reports partial write failures', () => {
    const backend = makeBackend({ failWrites: true });
    const s = new StorageService(() => backend);
    const text = JSON.stringify({ format: 'xuantie-save', version: 1, data: { a: 1, b: 2 } });
    const res = s.importAll(text, ['a', 'b']);
    expect(res.ok).toBe(false);
    expect(res.imported).toBe(2);
    expect(res.error).toContain('写入失败');
  });

  it('notifies on each failure and caps the failure log', () => {
    const backend = makeBackend({ failWrites: true });
    const s = new StorageService(() => backend);
    const spy = vi.fn();
    s.onError(spy);
    for (let i = 0; i < 60; i++) s.writeRaw('k', String(i));
    expect(spy).toHaveBeenCalledTimes(60);
    expect(s.failures.length).toBeLessThanOrEqual(40);
  });
});
