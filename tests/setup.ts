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

/**
 * Headless canvas stub: procedural textures in battle/fx/mech code only need a 2D context that
 * accepts draw calls. Returns the canvas so THREE.CanvasTexture can hold it as its image.
 */
function fakeContext(canvas: unknown): unknown {
  const gradient = { addColorStop() {} };
  const base: Record<PropertyKey, unknown> = {
    canvas,
    measureText: () => ({ width: 8 }),
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    createConicGradient: () => gradient,
    createPattern: () => ({}),
    getImageData: (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
    createImageData: (w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
  };
  return new Proxy(base, {
    get(t, p) {
      if (p in t) return t[p as string];
      return () => undefined;
    },
  });
}

class FakeCanvas {
  width = 300;
  height = 150;
  style: Record<string, string> = {};
  private ctx: unknown;
  getContext(): unknown {
    if (!this.ctx) this.ctx = fakeContext(this);
    return this.ctx;
  }
  toDataURL(): string { return 'data:image/png;base64,'; }
  addEventListener(): void {}
  removeEventListener(): void {}
  getBoundingClientRect(): { left: number; top: number; width: number; height: number; right: number; bottom: number; x: number; y: number } {
    return { left: 0, top: 0, width: this.width, height: this.height, right: this.width, bottom: this.height, x: 0, y: 0 };
  }
}

const doc = (globalThis as unknown as { document?: { createElement?: unknown } }).document;
if (!doc) {
  (globalThis as unknown as { document?: unknown }).document = {
    createElement(tag: string) {
      if (tag === 'canvas') return new FakeCanvas();
      return { style: {}, tagName: tag.toUpperCase(), appendChild() {}, addEventListener() {} };
    },
    createElementNS() { return new FakeCanvas(); },
    body: { classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, style: {} },
  };
}
