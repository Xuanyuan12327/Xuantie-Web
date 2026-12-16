/** Node test environment: provide an in-memory localStorage so the default storage backend works. */
class MemoryStorage {
  private readonly map = new Map<string, string>();
  get length(): number { return this.map.size; }
  clear(): void { this.map.clear(); }
  getItem(key: string): string | null { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string): void { this.map.set(key, String(value)); }
  removeItem(key: string): void { this.map.delete(key); }
  key(index: number): string | null { return Array.from(this.map.keys())[index] ?? null; }
}

const g = globalThis as unknown as { localStorage?: unknown };
if (typeof g.localStorage === 'undefined') {
  g.localStorage = new MemoryStorage();
}
