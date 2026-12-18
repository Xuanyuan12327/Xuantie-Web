import * as THREE from 'three';
import { publicUrl } from '../../assetUrl';

/**
 * MechTextures — procedural PBR texture bakery for the eight mech material slots.
 *
 * Every texture is generated once (256² / 128² / 64² canvases) and cached by slot key,
 * so two instances of the same mech in battle, or the four menu showroom rigs, only
 * share GPU textures instead of duplicating them.
 *
 * Channels follow the glTF ORM convention so a single texture feeds three maps:
 *   R = ambient occlusion, G = roughness, B = metalness
 * Roughness / metalness are stored normalised against the slot maximum, so the
 * effective value = material.roughness * texel.g stays inside the concept-spec ranges.
 */

export type LayoutKind = 'panel' | 'plate' | 'plain';

const texCache = new Map<string, THREE.Texture>();

// ---------------- deterministic random / noise ----------------
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x: number, y: number, seed: number): number {
  return vnoise(x, y, seed) * 0.62 + vnoise(x * 2.13, y * 2.13, seed + 17) * 0.38;
}

// ---------------- colour helpers ----------------
function css(n: number, a = 1): string {
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function shade(n: number, k: number): number {
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v: number): number => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return (f(r) << 16) | (f(g) << 8) | f(b);
}

export function mixHex(a: number, b: number, t: number): number {
  const f = (sh: number): number => {
    const va = (a >> sh) & 255, vb = (b >> sh) & 255;
    return Math.round(va + (vb - va) * t);
  };
  return (f(16) << 16) | (f(8) << 8) | f(0);
}

// ---------------- canvas plumbing ----------------
function makeCanvas(size: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

function makeTex(key: string, c: HTMLCanvasElement, srgb: boolean, repeat = true): THREE.CanvasTexture {
  const hit = texCache.get(key);
  if (hit) return hit as THREE.CanvasTexture;
  const t = new THREE.CanvasTexture(c);
  t.name = key;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  texCache.set(key, t);
  return t;
}

// ---------------- shared panel layout (paint + ORM + normal stay aligned) ----------------
interface Layout {
  size: number;
  hSeam: number; // y in px, -1 = none
  vSeams: [number, number, number][]; // x, y0, y1 in px
  rivets: [number, number][];
}

function makeLayout(size: number, seed: number, kind: LayoutKind): Layout {
  const r = rng(seed * 7 + 3);
  const lay: Layout = { size, hSeam: -1, vSeams: [], rivets: [] };
  if (kind === 'plain') return lay;
  if (kind === 'panel') {
    lay.hSeam = (0.28 + r() * 0.1) * size;
    const x1 = (0.2 + r() * 0.12) * size;
    const x2 = (0.66 + r() * 0.14) * size;
    lay.vSeams.push([x1, lay.hSeam, size], [x2, 0, lay.hSeam]);
    for (let i = 0; i < 5; i++) lay.rivets.push([(0.07 + i * 0.065) * size, lay.hSeam + 11]);
    for (let i = 0; i < 3; i++) lay.rivets.push([x2 + 9, lay.hSeam + 20 + i * 24]);
    for (let i = 0; i < 2; i++) lay.rivets.push([x1 - 9, lay.hSeam + 22 + i * 26]);
  } else {
    const y1 = (0.4 + r() * 0.16) * size;
    const x1 = (0.42 + (r() - 0.5) * 0.2) * size;
    lay.hSeam = y1;
    lay.vSeams.push([x1, y1, size]);
    for (let i = 0; i < 4; i++) lay.rivets.push([(0.14 + i * 0.24) * size, y1 - 10]);
  }
  return lay;
}

function strokeSeams(ctx: CanvasRenderingContext2D, lay: Layout, dark: string, light: string): void {
  const s = lay.size;
  if (lay.hSeam >= 0) {
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, lay.hSeam); ctx.lineTo(s, lay.hSeam); ctx.stroke();
    ctx.strokeStyle = light;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, lay.hSeam + 2.4); ctx.lineTo(s, lay.hSeam + 2.4); ctx.stroke();
  }
  for (const [x, y0, y1] of lay.vSeams) {
    if (y1 - y0 < 4) continue;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    ctx.strokeStyle = light;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 2.2, y0); ctx.lineTo(x + 2.2, y1); ctx.stroke();
  }
}

function drawRivets(ctx: CanvasRenderingContext2D, lay: Layout): void {
  for (const [x, y] of lay.rivets) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.arc(x, y, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.arc(x - 0.8, y - 0.8, 1.1, 0, Math.PI * 2); ctx.fill();
  }
}

function drawEdgeChips(ctx: CanvasRenderingContext2D, rnd: () => number, size: number, chip: number, strength: number): void {
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < 18; i++) {
      if (rnd() < 0.3) continue;
      const t = rnd() * size;
      const d = rnd() * rnd() * 9 + 1.2;
      const w = 3 + rnd() * 15, h = 1.1 + rnd() * 2.6;
      ctx.save();
      if (side === 0) ctx.translate(t, d);
      else if (side === 1) ctx.translate(t, size - d);
      else if (side === 2) { ctx.translate(d, t); ctx.rotate(Math.PI / 2); }
      else { ctx.translate(size - d, t); ctx.rotate(Math.PI / 2); }
      ctx.fillStyle = css(chip, strength * (0.3 + rnd() * 0.55));
      ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

function drawScratches(ctx: CanvasRenderingContext2D, rnd: () => number, size: number, col: number, count: number, alpha = 0.22): void {
  for (let i = 0; i < count; i++) {
    const x = rnd() * size, y = rnd() * size, l = 8 + rnd() * 40, a = rnd() * Math.PI;
    const bend = (rnd() - 0.5) * 0.5;
    ctx.strokeStyle = css(i % 3 === 0 ? 0x000000 : col, (i % 3 === 0 ? 0.16 : alpha) * (0.5 + rnd() * 0.8));
    ctx.lineWidth = 0.7 + rnd() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a + bend) * l * 0.5, y + Math.sin(a + bend) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
}

function drawStencil(ctx: CanvasRenderingContext2D, size: number, text: string, base: number, rnd: () => number): void {
  const lum = (((base >> 16) & 255) * 0.3 + ((base >> 8) & 255) * 0.59 + (base & 255) * 0.11) / 255;
  const ink = lum > 0.5 ? shade(base, -0.55) : shade(base, 0.72);
  ctx.save();
  ctx.translate(size * 0.63, size * 0.7);
  ctx.rotate(-0.03);
  ctx.font = '700 27px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = css(ink, 0.62);
  ctx.fillText(text, 0, 0);
  // wear the stencil paint off in streaks
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = css(base, 0.55 + rnd() * 0.35);
    ctx.fillRect(-44 + rnd() * 88, -15 + rnd() * 30, 3 + rnd() * 16, 1.5 + rnd() * 2.5);
  }
  ctx.restore();
  // small hazard tick block next to the id
  ctx.fillStyle = css(ink, 0.45);
  ctx.fillRect(size * 0.63 - 21, size * 0.7 - 26, 9, 4);
  ctx.fillRect(size * 0.63 + 12, size * 0.7 - 26, 9, 4);
}

// ---------------- 1. armor paint colour map ----------------
function drawArmorColor(key: string, base: number, chip: number, seed: number, kind: LayoutKind, stencil?: string): THREE.CanvasTexture {
  const hit = texCache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit;
  const size = 256;
  const { c, ctx } = makeCanvas(size);
  const rnd = rng(seed);
  const lay = makeLayout(size, seed, kind);
  ctx.fillStyle = css(base);
  ctx.fillRect(0, 0, size, size);
  // per-face top light / bottom shade so every beveled plate reads with volume
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, 'rgba(255,255,255,0.11)');
  g.addColorStop(0.42, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.26)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // paint mottling
  const light = css(shade(base, 0.24), 0.055);
  const dark = css(shade(base, -0.28), 0.075);
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = i % 2 ? light : dark;
    ctx.beginPath();
    ctx.ellipse(rnd() * size, rnd() * size, 10 + rnd() * 40, 6 + rnd() * 22, rnd() * 3.14, 0, Math.PI * 2);
    ctx.fill();
  }
  // grime streaks running down from the top seam
  for (let i = 0; i < 11; i++) {
    const x = rnd() * size, y0 = rnd() * size * 0.5, len = 26 + rnd() * 80;
    const gg = ctx.createLinearGradient(0, y0, 0, y0 + len);
    gg.addColorStop(0, 'rgba(0,0,0,0.2)');
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(x, y0, 1.5 + rnd() * 3.5, len);
  }
  strokeSeams(ctx, lay, 'rgba(0,0,0,0.55)', 'rgba(255,255,255,0.14)');
  drawRivets(ctx, lay);
  drawEdgeChips(ctx, rnd, size, chip, 0.6);
  drawScratches(ctx, rnd, size, chip, 15, 0.24);
  if (stencil) drawStencil(ctx, size, stencil, base, rnd);
  // corner vignette
  const vg = ctx.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, size, size);
  return makeTex(key, c, true);
}

// ---------------- 2. ORM map (AO / roughness / metalness) ----------------
export interface OrmParams {
  rMax: number;
  rMin: number;
  mMax: number;
  mMin: number;
  edgeWear?: number; // 0..1 how strongly plate borders polish to bare metal
  scratches?: number;
  seams?: boolean;
  brush?: 'h' | 'v' | 'none';
  wearColor?: number; // unused in ORM, kept for API symmetry
}

function buildOrm(key: string, seed: number, kind: LayoutKind, p: OrmParams): THREE.CanvasTexture {
  const hit = texCache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit;
  const n = 256;
  const { c, ctx } = makeCanvas(n);
  const img = ctx.createImageData(n, n);
  const data = img.data;
  const rRange = p.rMax - p.rMin;
  const mRange = p.mMax - p.mMin;
  const midR = p.rMin + rRange * 0.7;
  const midM = p.mMin + mRange * 0.72;
  const lay = makeLayout(n, seed, kind);
  const edge = p.edgeWear ?? 0.45;
  const brush = p.brush ?? 'none';

  // rasterised scratches: [x0,y0,x1,y1,width]
  const rnd = rng(seed + 91);
  const scr: [number, number, number, number, number][] = [];
  const scrN = p.scratches ?? 12;
  for (let i = 0; i < scrN; i++) {
    const x = rnd() * n, y = rnd() * n, l = 8 + rnd() * 42, a = rnd() * Math.PI;
    scr.push([x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.8 + rnd() * 1.4]);
  }

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      const i = y * n + x;
      let r = midR + (fbm(u * 7, v * 7, seed) - 0.5) * rRange * 0.78;
      let m = midM + (fbm(u * 9 + 4.2, v * 9 + 1.7, seed + 3) - 0.5) * mRange * 0.62;
      let ao = 1 - fbm(u * 14, v * 14, seed + 9) * 0.09;
      if (brush !== 'none') {
        const st = brush === 'h' ? vnoise(u * 5, v * 80, seed + 11) - 0.5 : vnoise(u * 80, v * 5, seed + 11) - 0.5;
        r += st * rRange * 0.55;
        m += st * mRange * 0.4;
        ao -= Math.abs(st) * 0.05;
      }
      // plate border wear → polished bare metal
      if (edge > 0) {
        const d = Math.min(x, y, n - 1 - x, n - 1 - y);
        if (d < 8) {
          const w = (1 - d / 8) * (0.45 + 0.55 * fbm(u * 26, v * 26, seed + 21)) * edge;
          if (w > 0.3) {
            const k = Math.min(1, (w - 0.3) / 0.45);
            r += (p.rMin + rRange * 0.1 - r) * k * 0.8;
            m += (p.mMax - m) * k * 0.75;
            ao *= 1 - 0.06 * k;
          }
        }
      }
      // seams: dark groove with a worn lip
      if (p.seams !== false) {
        if (lay.hSeam >= 0) {
          const d = Math.abs(y - lay.hSeam);
          if (d < 1.8) { r += rRange * 0.35; ao *= 0.72; }
          else if (d < 2.8) { r += (p.rMin + rRange * 0.12 - r) * 0.6; m += (p.mMax - m) * 0.55; }
        }
        for (const [sx, y0, y1] of lay.vSeams) {
          if (y < y0 - 3 || y > y1 + 3) continue;
          const d = Math.abs(x - sx);
          if (d < 1.8) { r += rRange * 0.35; ao *= 0.72; }
          else if (d < 2.8) { r += (p.rMin + rRange * 0.12 - r) * 0.6; m += (p.mMax - m) * 0.55; }
        }
      }
      ao = Math.min(1, Math.max(0.5, ao));
      data[i * 4] = Math.round(ao * 255);
      data[i * 4 + 1] = Math.round(Math.max(0.02, Math.min(1, r / p.rMax)) * 255);
      data[i * 4 + 2] = Math.round(Math.max(0.02, Math.min(1, m / p.mMax)) * 255);
      data[i * 4 + 3] = 255;
    }
  }

  // rivet dimples + scratches written straight into the pixel buffer
  const bump = (cx: number, cy: number, rad: number, fn: (idx: number) => void): void => {
    const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(n - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(n - 1, Math.ceil(cy + rad));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= rad * rad) fn(y * n + x);
    }
  };
  const clamp8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  for (const [rx, ry] of lay.rivets) {
    bump(rx, ry, 3.4, (idx) => {
      data[idx * 4] = clamp8(data[idx * 4] * 0.66);
      data[idx * 4 + 1] = clamp8(data[idx * 4 + 1] + 18);
      data[idx * 4 + 2] = clamp8(data[idx * 4 + 2] - 14);
    });
    bump(rx - 0.6, ry - 0.6, 1.2, (idx) => {
      data[idx * 4 + 2] = clamp8(data[idx * 4 + 2] + 40);
      data[idx * 4 + 1] = clamp8(data[idx * 4 + 1] - 22);
    });
  }
  for (const [x0, y0, x1, y1, w] of scr) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(len * 1.3);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
      bump(px, py, w, (idx) => {
        data[idx * 4 + 1] = clamp8(data[idx * 4 + 1] * 0.78 + 12);
        data[idx * 4 + 2] = clamp8(data[idx * 4 + 2] + 26);
        data[idx * 4] = clamp8(data[idx * 4] * 0.93);
      });
    }
  }
  ctx.putImageData(img, 0, 0);
  return makeTex(key, c, false);
}

// ---------------- 3. normal map from a height field ----------------
function buildNormal(key: string, seed: number, kind: LayoutKind, strength = 2.4): THREE.CanvasTexture {
  const hit = texCache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit;
  const n = 256;
  const h = new Float32Array(n * n);
  const lay = makeLayout(n, seed, kind);
  const rnd = rng(seed + 37);
  const scr: [number, number, number, number][] = [];
  for (let i = 0; i < 12; i++) {
    const x = rnd() * n, y = rnd() * n, l = 8 + rnd() * 40, a = rnd() * Math.PI;
    scr.push([x, y, x + Math.cos(a) * l, y + Math.sin(a) * l]);
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      let hv = 0.5 + (fbm(u * 10, v * 10, seed + 31) - 0.5) * 0.14;
      if (lay.hSeam >= 0) {
        const d = Math.abs(y - lay.hSeam);
        if (d < 3.2) hv -= 0.34 * (1 - d / 3.2);
      }
      for (const [sx, y0, y1] of lay.vSeams) {
        if (y < y0 - 3 || y > y1 + 3) continue;
        const d = Math.abs(x - sx);
        if (d < 3.2) hv -= 0.34 * (1 - d / 3.2);
      }
      // plate border bevel lip
      const db = Math.min(x, y, n - 1 - x, n - 1 - y);
      if (db < 4) hv -= 0.12 * (1 - db / 4);
      h[y * n + x] = hv;
    }
  }
  const stamp = (cx: number, cy: number, rad: number, delta: number): void => {
    const x0 = Math.max(1, Math.floor(cx - rad)), x1 = Math.min(n - 2, Math.ceil(cx + rad));
    const y0 = Math.max(1, Math.floor(cy - rad)), y1 = Math.min(n - 2, Math.ceil(cy + rad));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      const q = 1 - Math.sqrt(dx * dx + dy * dy) / rad;
      if (q > 0) h[y * n + x] += delta * q;
    }
  };
  for (const [rx, ry] of lay.rivets) stamp(rx, ry, 3.6, 0.3);
  for (const [x0, y0, x1, y1] of scr) {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.2);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      stamp(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 1.4, -0.12);
    }
  }
  const { c, ctx } = makeCanvas(n);
  const img = ctx.createImageData(n, n);
  const d = img.data;
  const at = (x: number, y: number): number => h[Math.max(0, Math.min(n - 1, y)) * n + Math.max(0, Math.min(n - 1, x))];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dyv = (at(x, y - 1) - at(x, y + 1)) * strength; // canvas y down → v up
      const nx = -dx, ny = dyv, nz = 1;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const i = (y * n + x) * 4;
      d[i] = Math.round((nx * il * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * il * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * il * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return makeTex(key, c, false);
}

// ---------------- public: painted armor slot ----------------
export interface ArmorMaps {
  map: THREE.CanvasTexture;
  orm: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export interface ArmorSpec {
  rMax: number;
  rMin: number;
  mMax: number;
  mMin: number;
  edgeWear?: number;
  scratches?: number;
  stencil?: string;
}

export function armorMaps(key: string, base: number, chip: number, seed: number, kind: LayoutKind, spec: ArmorSpec): ArmorMaps {
  return {
    map: drawArmorColor(`armor:${key}:map`, base, chip, seed, kind, spec.stencil),
    orm: buildOrm(`armor:${key}:orm`, seed, kind, {
      rMax: spec.rMax, rMin: spec.rMin, mMax: spec.mMax, mMin: spec.mMin,
      edgeWear: spec.edgeWear ?? (kind === 'plain' ? 0.3 : 0.55),
      scratches: spec.scratches ?? 12,
    }),
    normalMap: buildNormal(`armor:${key}:nrm`, seed, kind, kind === 'plain' ? 1.6 : 2.3),
  };
}

// ---------------- public: bare / machined metal slot ----------------
export interface MetalMaps {
  map: THREE.CanvasTexture;
  orm: THREE.CanvasTexture;
}

export interface MetalSpec {
  rMax: number;
  rMin: number;
  mMax: number;
  mMin: number;
  brush?: 'h' | 'v' | 'none';
  scratches?: number;
  chip?: number;
  seam?: boolean;
}

export function metalMaps(key: string, base: number, seed: number, spec: MetalSpec): MetalMaps {
  const mapKey = `metal:${key}:map`;
  const ormKey = `metal:${key}:orm`;
  let map = texCache.get(mapKey) as THREE.CanvasTexture | undefined;
  if (!map) {
    const size = 256;
    const { c, ctx } = makeCanvas(size);
    const rnd = rng(seed + 5);
    ctx.fillStyle = css(base);
    ctx.fillRect(0, 0, size, size);
    const brush = spec.brush ?? 'none';
    // brushed streaks
    for (let i = 0; i < 110; i++) {
      const light = i % 2 === 0;
      ctx.strokeStyle = light ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 0.6 + rnd() * 1.8;
      ctx.beginPath();
      if (brush === 'v') {
        const x = rnd() * size, y = rnd() * size, l = 30 + rnd() * 120;
        ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 3, y + l);
      } else if (brush === 'h') {
        const x = rnd() * size, y = rnd() * size, l = 30 + rnd() * 120;
        ctx.moveTo(x, y); ctx.lineTo(x + l, y + (rnd() - 0.5) * 3);
      } else {
        const x = rnd() * size, y = rnd() * size, l = 8 + rnd() * 26, a = rnd() * Math.PI;
        ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      }
      ctx.stroke();
    }
    // oil stains
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.09})`;
      ctx.beginPath();
      ctx.ellipse(rnd() * size, rnd() * size, 8 + rnd() * 26, 5 + rnd() * 16, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (spec.seam) {
      const lay = makeLayout(size, seed, 'plate');
      strokeSeams(ctx, lay, 'rgba(0,0,0,0.6)', 'rgba(255,255,255,0.2)');
      drawRivets(ctx, lay);
    }
    drawEdgeChips(ctx, rnd, size, spec.chip ?? shade(base, 0.45), 0.65);
    drawScratches(ctx, rnd, size, spec.chip ?? shade(base, 0.5), spec.scratches ?? 18, 0.34);
    map = makeTex(mapKey, c, true);
  }
  const orm = buildOrm(ormKey, seed, 'plain', {
    rMax: spec.rMax, rMin: spec.rMin, mMax: spec.mMax, mMin: spec.mMin,
    edgeWear: 0.5, scratches: spec.scratches ?? 18, seams: false, brush: spec.brush ?? 'none',
  });
  return { map, orm };
}

// ---------------- public: energy core slot (colour + emissive flow) ----------------
export interface EnergyMaps {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export function energyMaps(key: string, glow: number, hot: number): EnergyMaps {
  const mapKey = `energy:${key}:map`;
  const emKey = `energy:${key}:em`;
  let map = texCache.get(mapKey) as THREE.CanvasTexture | undefined;
  if (!map) {
    const size = 128;
    const { c, ctx } = makeCanvas(size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.72);
    g.addColorStop(0, css(hot));
    g.addColorStop(0.55, css(mixHex(glow, hot, 0.35)));
    g.addColorStop(1, css(shade(glow, -0.3)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    map = makeTex(mapKey, c, true);
  }
  let em = texCache.get(emKey) as THREE.CanvasTexture | undefined;
  if (!em) {
    const size = 128;
    const { c, ctx } = makeCanvas(size);
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size;
        const band = 0.66 + 0.34 * Math.pow(Math.abs(Math.sin(u * Math.PI * 2 + 0.6)), 1.4);
        const vf = 0.58 + 0.42 * Math.sin(v * Math.PI);
        // soft hot-node pulses along the strip
        const pulse = 0.86 + 0.14 * Math.abs(Math.sin(u * Math.PI * 4 + 1.1));
        const val = Math.max(0.18, Math.min(1, band * vf * pulse));
        const i = (y * size + x) * 4;
        d[i] = Math.round(val * 255);
        d[i + 1] = Math.round(val * 255);
        d[i + 2] = Math.round(val * 255);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    em = makeTex(emKey, c, false);
  }
  return { map, emissiveMap: em };
}

// ---------------- public: hazard stripes ----------------
export function stripeTex(c1: number, c2: number): THREE.CanvasTexture {
  const key = `stripe:${c1}:${c2}`;
  const hit = texCache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit;
  const w = 128;
  const { c, ctx } = makeCanvas(w);
  const rnd = rng(c1 ^ (c2 * 31 + 7));
  ctx.fillStyle = css(c1);
  ctx.fillRect(0, 0, w, w);
  ctx.fillStyle = css(c2);
  const step = w / 4;
  for (let i = -4; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step + step * 0.5, 0);
    ctx.lineTo(i * step + step * 0.5 + w, w);
    ctx.lineTo(i * step + w, w);
    ctx.closePath();
    ctx.fill();
  }
  // scuffs & grime so the stripes are not flat plastic
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(rnd() * w, rnd() * w, 3 + rnd() * 16, 1 + rnd() * 2.4);
  }
  drawScratches(ctx, rnd, w, 0xffffff, 8, 0.2);
  const g = ctx.createLinearGradient(0, 0, 0, w);
  g.addColorStop(0, 'rgba(255,255,255,0.1)');
  g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, w);
  return makeTex(key, c, true);
}

// ---------------- public: soft contact shadow blob ----------------
export function shadowTex(): THREE.CanvasTexture {
  const key = 'mech:contact-shadow';
  const hit = texCache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit;
  const { c, ctx } = makeCanvas(64);
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.66)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.44)');
  g.addColorStop(0.82, 'rgba(0,0,0,0.14)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return makeTex(key, c, true, false);
}

export interface SharedTrimMaps {
  normalMap: THREE.Texture;
  ormMap: THREE.Texture;
}

let sharedTrimCache: SharedTrimMaps | null = null;

/** Lazily load shared 1024px hard-surface Trim Sheet normal + ORM textures in browser builds. */
export function getSharedTrimMaps(): SharedTrimMaps | null {
  if (sharedTrimCache) return sharedTrimCache;
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  const loader = new THREE.TextureLoader();
  const prep = (url: string): THREE.Texture => {
    const tex = loader.load(url);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };
  sharedTrimCache = {
    normalMap: prep(publicUrl('/art/textures/mech_trim_normal_01.png')),
    ormMap: prep(publicUrl('/art/textures/mech_trim_orm_01.png')),
  };
  return sharedTrimCache;
}

/** Number of baked textures (dev diagnostics). */
export function textureCount(): number {
  return texCache.size;
}
