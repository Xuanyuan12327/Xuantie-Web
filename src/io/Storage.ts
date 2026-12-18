/**
 * StorageService：localStorage 的显式失败 / 校验 / 导入导出封装。
 * - 读写失败（隐私模式、配额已满、后端缺失）不再静默吞掉：记录 failures 并通知 onError；
 * - 写入失败时回退到内存副本，保证当前会话仍可继续，但会明确上报；
 * - 所有 JSON 读取都经过调用方提供的校验函数，损坏数据不会污染内存状态；
 * - exportAll / importAll 提供带版本的存档包（仅白名单 key）。
 */

export interface StorageFailure {
  key: string;
  op: 'read' | 'write' | 'remove' | 'parse';
  message: string;
  ts: number;
  /** true when the failure came from a quota / security error of the browser backend */
  backend: boolean;
}

export interface StorageStats {
  failures: number;
  lastError: string | null;
  backendAvailable: boolean;
  memoryFallbackKeys: number;
}

export interface StorageExport {
  format: 'xuantie-save';
  version: 1;
  exportedAt: string;
  data: Record<string, unknown>;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface CloudMirror {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
}

const MAX_FAILURES = 40;

export class StorageService {
  private readonly mem = new Map<string, string>();
  private readonly failureList: StorageFailure[] = [];
  private handler: ((f: StorageFailure) => void) | null = null;
  private cloudMirror: CloudMirror | null = null;

  constructor(private readonly backend: () => StorageLike | null = defaultBackend) {}

  setCloudMirror(mirror: CloudMirror | null): void {
    this.cloudMirror = mirror;
  }

  onError(cb: ((f: StorageFailure) => void) | null): void {
    this.handler = cb;
  }

  get failures(): readonly StorageFailure[] { return this.failureList; }

  private backendAvailable(): boolean {
    try { return !!this.backend(); } catch { return false; }
  }

  private fail(key: string, op: StorageFailure['op'], err: unknown, backend: boolean): void {
    const message = err instanceof Error ? err.message : String(err ?? 'unknown error');
    const f: StorageFailure = { key, op, message, ts: Date.now(), backend };
    this.failureList.push(f);
    if (this.failureList.length > MAX_FAILURES) this.failureList.splice(0, this.failureList.length - MAX_FAILURES);
    try { this.handler?.(f); } catch { /* handler must never break storage */ }
  }

  readRaw(key: string): string | null {
    let b: StorageLike | null = null;
    try { b = this.backend(); } catch (e) { this.fail(key, 'read', e, true); }
    if (b) {
      try {
        const v = b.getItem(key);
        if (v !== null) return v;
      } catch (e) {
        this.fail(key, 'read', e, true);
      }
    }
    const memVal = this.mem.get(key);
    if (memVal !== undefined) return memVal;
    if (this.cloudMirror) {
      try {
        const cloudVal = this.cloudMirror.read(key);
        if (cloudVal !== null) return cloudVal;
      } catch { /* cloud mirror best-effort */ }
    }
    return null;
  }

  /** Returns true when persisted to the browser backend, false when only kept in memory. */
  writeRaw(key: string, value: string): boolean {
    if (this.cloudMirror) {
      try { this.cloudMirror.write(key, value); } catch { /* best-effort cloud dual-write */ }
    }
    let b: StorageLike | null = null;
    try { b = this.backend(); } catch (e) { this.fail(key, 'write', e, true); }
    if (b) {
      try {
        b.setItem(key, value);
        this.mem.delete(key);
        return true;
      } catch (e) {
        this.fail(key, 'write', e, true);
      }
    }
    this.mem.set(key, value);
    return false;
  }

  removeRaw(key: string): void {
    this.mem.delete(key);
    if (this.cloudMirror) {
      try { this.cloudMirror.remove(key); } catch { /* best-effort cloud delete */ }
    }
    let b: StorageLike | null = null;
    try { b = this.backend(); } catch (e) { this.fail(key, 'remove', e, true); }
    if (b) {
      try { b.removeItem(key); } catch (e) { this.fail(key, 'remove', e, true); }
    }
  }

  readJson<T>(key: string, validate: (v: unknown) => v is T): { ok: boolean; value: T | null; error?: string } {
    const raw = this.readRaw(key);
    if (raw === null) return { ok: false, value: null, error: 'empty' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      this.fail(key, 'parse', e, false);
      return { ok: false, value: null, error: 'corrupt' };
    }
    if (!validate(parsed)) {
      this.fail(key, 'parse', 'schema validation failed', false);
      return { ok: false, value: null, error: 'invalid' };
    }
    return { ok: true, value: parsed };
  }

  writeJson(key: string, value: unknown): boolean {
    let text: string;
    try {
      text = JSON.stringify(value);
    } catch (e) {
      this.fail(key, 'write', e, false);
      return false;
    }
    return this.writeRaw(key, text);
  }

  exportAll(keys: readonly string[]): StorageExport {
    const data: Record<string, unknown> = {};
    for (const key of keys) {
      const raw = this.readRaw(key);
      if (raw === null) continue;
      try { data[key] = JSON.parse(raw); } catch { /* skip corrupt entries from export */ }
    }
    return { format: 'xuantie-save', version: 1, exportedAt: new Date().toISOString(), data };
  }

  /**
   * Import a previously exported save bundle. Only keys present in `allowed` are
   * accepted; values must be JSON-serialisable. Returns the number of keys written.
   */
  importAll(text: string, allowed: readonly string[]): { ok: boolean; imported: number; error?: string } {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { return { ok: false, imported: 0, error: '存档文件不是有效的 JSON' }; }
    const bundle = parsed as Partial<StorageExport>;
    if (!bundle || bundle.format !== 'xuantie-save' || bundle.version !== 1 || !bundle.data || typeof bundle.data !== 'object') {
      return { ok: false, imported: 0, error: '存档格式不受支持' };
    }
    const allow = new Set(allowed);
    let imported = 0;
    let failed = 0;
    for (const [key, value] of Object.entries(bundle.data)) {
      if (!allow.has(key)) continue;
      if (!this.writeJson(key, value)) failed++;
      imported++;
    }
    if (imported === 0) return { ok: false, imported: 0, error: '存档中没有可导入的数据' };
    return failed > 0 ? { ok: false, imported, error: `已导入 ${imported} 项，其中 ${failed} 项写入失败` } : { ok: true, imported };
  }

  stats(): StorageStats {
    const last = this.failureList[this.failureList.length - 1];
    return {
      failures: this.failureList.length,
      lastError: last ? last.message : null,
      backendAvailable: this.backendAvailable(),
      memoryFallbackKeys: this.mem.size,
    };
  }
}

function defaultBackend(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export const storage = new StorageService();

/** Storage keys that belong to the user save bundle (profile, history, replays, custom maps, settings). */
export const SAVE_KEYS = [
  'vanta3d_profile_v1',
  'vanta3d_history_v1',
  'vanta3d_replays_v1',
  'vanta3d_custom_maps_v1',
  'vanta3d_settings_v1',
] as const;
