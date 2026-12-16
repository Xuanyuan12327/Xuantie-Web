// 美术资源管线：生成 public/art 下的像素贴图/图标/面板/地图缩略图，并同步像素字体。
// 用法：npm run art
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(root, 'public');

// ---------------------------------------------------------------- PNG encoder
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * stride + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- pixel canvas
const hexCache = new Map();
function hex(c) {
  if (Array.isArray(c)) return c;
  let v = hexCache.get(c);
  if (v) return v;
  const s = c.replace('#', '');
  v = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), s.length >= 8 ? parseInt(s.slice(6, 8), 16) : 255];
  hexCache.set(c, v);
  return v;
}
function makeCanvas(w, h) {
  return { w, h, d: new Uint8Array(w * h * 4) };
}
function put(cv, x, y, col, a) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= cv.w || y >= cv.h) return;
  const c = hex(col);
  const i = (y * cv.w + x) * 4;
  if (a !== undefined) {
    cv.d[i] = c[0]; cv.d[i + 1] = c[1]; cv.d[i + 2] = c[2]; cv.d[i + 3] = a;
  } else {
    cv.d[i] = c[0]; cv.d[i + 1] = c[1]; cv.d[i + 2] = c[2]; cv.d[i + 3] = c[3];
  }
}
function alphaAt(cv, x, y) {
  if (x < 0 || y < 0 || x >= cv.w || y >= cv.h) return 0;
  return cv.d[(y * cv.w + x) * 4 + 3];
}
function blend(cv, x, y, col, a) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= cv.w || y >= cv.h) return;
  const c = hex(col);
  const i = (y * cv.w + x) * 4;
  const da = cv.d[i + 3] / 255;
  const sa = a;
  const oa = sa + da * (1 - sa);
  if (oa <= 0) return;
  cv.d[i] = Math.round((c[0] * sa + cv.d[i] * da * (1 - sa)) / oa);
  cv.d[i + 1] = Math.round((c[1] * sa + cv.d[i + 1] * da * (1 - sa)) / oa);
  cv.d[i + 2] = Math.round((c[2] * sa + cv.d[i + 2] * da * (1 - sa)) / oa);
  cv.d[i + 3] = Math.round(oa * 255);
}
function rect(cv, x, y, w, h, col, a) {
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) put(cv, x + xx, y + yy, col, a);
}
function upscale(cv, s) {
  const o = makeCanvas(cv.w * s, cv.h * s);
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const i = (y * cv.w + x) * 4;
    const a = cv.d[i + 3];
    if (!a) continue;
    for (let sy = 0; sy < s; sy++) for (let sx = 0; sx < s; sx++) {
      const j = ((y * s + sy) * o.w + x * s + sx) * 4;
      o.d[j] = cv.d[i]; o.d[j + 1] = cv.d[i + 1]; o.d[j + 2] = cv.d[i + 2]; o.d[j + 3] = a;
    }
  }
  return o;
}

// logical-resolution drawing surface used for icons / portraits / thumbnails
class L {
  constructor(w, h) { this.w = w; this.h = h; this.c = makeCanvas(w, h); }
  px(x, y, col, a) { put(this.c, x, y, col, a); }
  rect(x, y, w, h, col, a) { rect(this.c, x, y, w, h, col, a); }
  line(x0, y0, x1, y1, col, t = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    const o = Math.floor((t - 1) / 2);
    for (;;) {
      for (let yy = 0; yy < t; yy++) for (let xx = 0; xx < t; xx++) put(this.c, x0 + xx - o, y0 + yy - o, col);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  disc(cx, cy, r, col, a) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r * r) put(this.c, x, y, col, a);
    }
  }
  ring(cx, cy, r, col, a, thick = 1) {
    const r2 = r * r, ri = (r - thick) * (r - thick);
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx, dy = y - cy, d = dx * dx + dy * dy;
      if (d <= r2 && d >= ri) put(this.c, x, y, col, a);
    }
  }
  tri(x0, y0, x1, y1, x2, y2, col) {
    const minX = Math.floor(Math.min(x0, x1, x2)), maxX = Math.ceil(Math.max(x0, x1, x2));
    const minY = Math.floor(Math.min(y0, y1, y2)), maxY = Math.ceil(Math.max(y0, y1, y2));
    const s = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const d1 = s(x0, y0, x1, y1, x, y), d2 = s(x1, y1, x2, y2, x, y), d3 = s(x2, y2, x0, y0, x, y);
      const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(neg && pos)) put(this.c, x, y, col);
    }
  }
  outline(col) {
    const add = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (alphaAt(this.c, x, y) > 0) continue;
      if (alphaAt(this.c, x - 1, y) > 0 || alphaAt(this.c, x + 1, y) > 0 || alphaAt(this.c, x, y - 1) > 0 || alphaAt(this.c, x, y + 1) > 0) add.push([x, y]);
    }
    for (const [x, y] of add) put(this.c, x, y, col);
    return this;
  }
  toCanvas(scale = 2) { return scale === 1 ? this.c : upscale(this.c, scale); }
}

// deterministic RNG
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function save(rel, cv) {
  const p = path.join(PUB, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, encodePng(cv.w, cv.h, cv.d));
  console.log('  +', rel, `${cv.w}x${cv.h}`);
}

// ================================================================ MECH PORTRAITS (24x24 logical ×2)
function portrait(id) {
  const P = {
    blade: { k: '#120a22', d: '#2c1554', m: '#6a3bc4', l: '#a877f5', g: '#ff6fb8', w: '#ffe6f8', h: '#ff3d4d', s: '#b02a86' },
    cannon: { k: '#141018', d: '#3c424c', m: '#dde2e8', l: '#ffffff', g: '#ff9a22', w: '#ffe8b8', h: '#ff7f1f', s: '#8c96a6' },
    tank: { k: '#081120', d: '#17336a', m: '#2f7fe0', l: '#7fc0ff', g: '#4ef0ff', w: '#e6fbff', h: '#ffc62e', s: '#e9eff7' },
    dash: { k: '#140720', d: '#3d1d72', m: '#c7359b', l: '#ff8fd8', g: '#5ff0ff', w: '#eaffff', h: '#3fd8ff', s: '#63e0ff' },
  }[id];
  const l = new L(24, 24);
  // shoulders / bust
  if (id === 'tank') {
    l.rect(1, 16, 22, 7, P.m); l.rect(1, 16, 22, 2, P.l);
    l.rect(1, 16, 5, 7, P.s); l.rect(18, 16, 5, 7, P.s);
    l.rect(4, 19, 4, 1, P.h); l.rect(16, 19, 4, 1, P.h);
  } else if (id === 'cannon') {
    l.rect(3, 17, 18, 6, P.m); l.rect(3, 17, 18, 2, P.l);
    l.rect(9, 18, 6, 5, P.g); l.rect(10, 19, 4, 3, P.w);
    l.rect(3, 21, 18, 1, P.d);
  } else if (id === 'blade') {
    l.rect(4, 17, 16, 6, P.d); l.rect(4, 17, 16, 2, P.m);
    l.tri(4, 17, 1, 13, 6, 16, P.m); l.tri(20, 17, 23, 13, 18, 16, P.m);
    l.rect(10, 19, 4, 4, P.s); l.rect(11, 20, 2, 2, P.g);
  } else {
    l.rect(5, 17, 14, 6, P.d); l.rect(5, 17, 14, 2, P.m);
    l.tri(5, 17, 1, 12, 5, 15, P.s); l.tri(19, 17, 23, 12, 19, 15, P.s);
    l.rect(9, 19, 6, 3, P.m); l.rect(10, 20, 4, 1, P.g);
  }
  // neck + head
  l.rect(10, 14, 4, 4, P.k);
  if (id === 'blade') {
    l.rect(7, 6, 10, 8, P.m); l.rect(7, 6, 10, 2, P.l);
    l.rect(9, 3, 6, 4, P.d); l.rect(10, 2, 4, 2, P.m);
    l.tri(8, 5, 3, 1, 8, 2, P.m); l.tri(16, 5, 21, 1, 16, 2, P.m);
    l.line(4, 2, 6, 4, P.h, 2); l.line(20, 2, 18, 4, P.h, 2);
    l.rect(8, 9, 3, 2, P.w); l.rect(13, 9, 3, 2, P.w); l.px(10, 10, P.g); l.px(13, 10, P.g);
    l.px(8, 11, P.g); l.px(15, 11, P.g);
    l.rect(6, 7, 2, 5, P.s); l.rect(16, 7, 2, 5, P.s);
  } else if (id === 'cannon') {
    l.rect(7, 6, 10, 8, P.m); l.rect(7, 6, 10, 2, P.l);
    l.rect(8, 3, 8, 4, P.s); l.rect(9, 1, 2, 3, P.h); l.rect(13, 1, 2, 3, P.h);
    l.rect(9, 3, 6, 1, P.h);
    l.rect(6, 5, 2, 6, P.d); l.rect(16, 5, 2, 6, P.d);
    l.rect(9, 9, 4, 2, P.g); l.rect(10, 9, 2, 1, P.w);
    l.rect(8, 12, 8, 1, P.d);
  } else if (id === 'tank') {
    l.rect(5, 6, 14, 8, P.m); l.rect(5, 6, 14, 2, P.l);
    l.rect(8, 3, 8, 4, P.m); l.rect(9, 2, 6, 2, P.l);
    l.rect(10, 1, 4, 2, P.h);
    l.rect(4, 8, 2, 5, P.d); l.rect(18, 8, 2, 5, P.d);
    l.rect(7, 9, 4, 2, P.w); l.rect(13, 9, 4, 2, P.w); l.px(9, 10, P.g); l.px(14, 10, P.g);
    l.rect(9, 12, 6, 2, P.d); l.rect(10, 12, 4, 1, P.s);
  } else {
    l.rect(8, 6, 8, 8, P.m); l.rect(8, 6, 8, 2, P.l);
    l.rect(10, 3, 4, 4, P.d);
    l.tri(9, 4, 4, 2, 8, 7, P.l); l.tri(15, 4, 20, 2, 16, 7, P.l);
    l.rect(9, 9, 7, 2, P.g); l.rect(11, 9, 3, 1, P.w);
    l.rect(7, 8, 1, 4, P.s); l.rect(16, 8, 1, 4, P.s);
    l.px(8, 13, P.g); l.px(15, 13, P.g);
  }
  return l.outline(P.k).toCanvas(2);
}

// ================================================================ PARTICLES
function petalSprite() {
  const cv = makeCanvas(16, 16);
  const rows = [
    '................',
    '.......ww.......',
    '......wwww......',
    '.....wwwwwl.....',
    '....wwwwwwwl....',
    '....wwwwwwll....',
    '...wwwwwwwll....',
    '...wwwwwwlll....',
    '...wwwwwllll....',
    '....wwwwllll....',
    '....wwwlllll....',
    '.....wlllll.....',
    '.....lllll......',
    '......lll.......',
    '.......l........',
    '................',
  ];
  const pal = { w: '#ffffff', l: '#cdbfe0' };
  rows.forEach((row, y) => { for (let x = 0; x < 16; x++) { const c = pal[row[x]]; if (c) put(cv, x, y, c); } });
  // soft notch at the petal tip for a sakura silhouette
  put(cv, 7, 0, [0, 0, 0, 0]); put(cv, 8, 0, [0, 0, 0, 0]);
  return cv;
}
function emberSprite() {
  const cv = makeCanvas(12, 12);
  const l = new L(12, 12);
  l.tri(6, 0, 10, 6, 2, 6, '#ff9a3a');
  l.tri(6, 11, 10, 6, 2, 6, '#ff6a20');
  l.disc(6, 6, 2.2, '#fff0b0');
  l.px(6, 6, '#ffffff');
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const i = (y * 12 + x) * 4;
    cv.d[i] = l.c.d[i]; cv.d[i + 1] = l.c.d[i + 1]; cv.d[i + 2] = l.c.d[i + 2]; cv.d[i + 3] = l.c.d[i + 3];
  }
  return cv;
}
function bubbleSprite() {
  const l = new L(16, 16);
  l.ring(8, 8, 6.4, '#d8f6ff', 220, 1.6);
  l.ring(8, 8, 3.6, '#7fd8ff', 90, 1.2);
  l.rect(4, 4, 2, 2, '#ffffff'); l.px(3, 6, '#ffffff');
  l.px(11, 11, '#9fe8ff'); l.px(12, 10, '#9fe8ff');
  return l.c;
}
function dataSprite() {
  const l = new L(12, 12);
  l.tri(6, 0, 11, 6, 6, 11, '#7df3ff');
  l.tri(6, 0, 1, 6, 6, 11, '#ff6fe0');
  l.tri(6, 3, 8, 6, 6, 8, '#ffffff');
  l.px(6, 5, '#ffffff');
  return l.c;
}

// ================================================================ SAKURA CANOPY (hand-drawn pixel clusters)
function canopyLayer(size, opts) {
  const { seed, palette, blobs, stray, puffMin, puffMax, rough = 0.16 } = opts;
  const rnd = rng(seed);
  const cv = makeCanvas(size, size);
  const [dark, mid, lite, hi, edge] = palette;
  // 1) union mask of irregular puffs
  const mask = new Uint8Array(size * size);
  const puffs = [];
  for (let i = 0; i < blobs; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * size * 0.34;
    const cx = size / 2 + Math.cos(a) * rr;
    const cy = size / 2 + Math.sin(a) * rr * 0.9;
    const r = puffMin + rnd() * (puffMax - puffMin);
    puffs.push({ cx, cy, r });
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
      const dx = x - cx, dy = y - cy;
      const wobble = 1 + (rnd() - 0.5) * rough;
      if (dx * dx + dy * dy <= (r * wobble) * (r * wobble)) mask[y * size + x] = 1;
    }
  }
  // 2) shade every masked pixel by puff-local lighting (top-left light) + noise
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!mask[y * size + x]) continue;
    // nearest puff controls shading
    let best = null, bd = 1e9;
    for (const p of puffs) {
      const d = (x - p.cx) * (x - p.cx) + (y - p.cy) * (y - p.cy);
      if (d < bd) { bd = d; best = p; }
    }
    const dx = (x - best.cx) / best.r, dy = (y - best.cy) / best.r;
    const light = -(dx * 0.62 + dy * 0.78) + (rnd() - 0.5) * 0.42;
    let col = dark;
    if (light > 0.72) col = hi;
    else if (light > 0.28) col = lite;
    else if (light > -0.26) col = mid;
    put(cv, x, y, col);
  }
  // 3) pixel blossom "puff marks": 3px bright knots scattered inside clusters
  for (const p of puffs) {
    const knots = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < knots; k++) {
      const kx = Math.round(p.cx + (rnd() - 0.6) * p.r * 0.9), ky = Math.round(p.cy + (rnd() - 0.6) * p.r * 0.9);
      if (kx < 2 || ky < 2 || kx >= size - 2 || ky >= size - 2) continue;
      if (!mask[ky * size + kx]) continue;
      put(cv, kx, ky, hi); put(cv, kx + 1, ky, hi); put(cv, kx, ky + 1, lite);
    }
  }
  // 4) ragged outline: dark edge pixels on lower-right boundary, drop stray border pixels
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    if (!mask[y * size + x]) continue;
    const down = mask[(y + 1) * size + x], right = mask[y * size + x + 1], left = mask[y * size + x - 1], up = mask[(y - 1) * size + x];
    if (!down || !right) {
      if (rnd() < 0.72) put(cv, x, y, edge);
    } else if (!left && !up) put(cv, x, y, edge);
    // ragged: punch small holes at mask edge
    else if ((!left || !up) && rnd() < 0.45) put(cv, x, y, [0, 0, 0, 0]);
  }
  // 5) stray petals / leaves flying off the canopy edge
  for (let i = 0; i < stray; i++) {
    const a = rnd() * Math.PI * 2;
    const r = size * (0.36 + rnd() * 0.14);
    const x = Math.round(size / 2 + Math.cos(a) * r), y = Math.round(size / 2 + Math.sin(a) * r * 0.9);
    if (x < 1 || y < 1 || x >= size - 2 || y >= size - 2) continue;
    put(cv, x, y, rnd() < 0.5 ? lite : mid);
    if (rnd() < 0.55) put(cv, x + 1, y, lite);
    if (rnd() < 0.35) put(cv, x, y + 1, mid);
  }
  return cv;
}

function canopyBack() {
  return canopyLayer(128, {
    seed: 7, blobs: 26, puffMin: 9, puffMax: 17, stray: 4,
    palette: ['#8c3268', '#a63e7c', '#bd4b8f', '#d460a2', '#4a1838'],
  });
}
function canopyMid() {
  return canopyLayer(128, {
    seed: 21, blobs: 24, puffMin: 8, puffMax: 15, stray: 8,
    palette: ['#c74b92', '#e060a8', '#f27db9', '#ffa6d0', '#7a2554'],
  });
}
function canopyFront() {
  return canopyLayer(96, {
    seed: 43, blobs: 15, puffMin: 6, puffMax: 11, stray: 14,
    palette: ['#ec7cb6', '#ff96c6', '#ffb5d8', '#fff0f8', '#b0407a'],
  });
}
function barkTexture() {
  const cv = makeCanvas(32, 64);
  const rnd = rng(99);
  const tones = ['#3a2620', '#4a3028', '#2e1d18', '#523629', '#261612'];
  for (let y = 0; y < 64; y++) {
    const base = tones[Math.floor(rnd() * 3)];
    rect(cv, 0, y, 32, 1, base);
    for (let k = 0; k < 3; k++) {
      const x = Math.floor(rnd() * 32), w = 2 + Math.floor(rnd() * 7);
      rect(cv, x, y, w, 1, tones[3 + Math.floor(rnd() * 2)]);
    }
    // horizontal bark ridges
    if (y % 7 === 0) rect(cv, 0, y, 32, 1, '#1c100c');
  }
  // moss / sakura light dabb
  for (let i = 0; i < 12; i++) {
    const x = Math.floor(rnd() * 28), y = Math.floor(rnd() * 60);
    rect(cv, x, y, 2 + Math.floor(rnd() * 3), 1, i % 3 === 0 ? '#6b4a3a' : '#1a0f0c');
  }
  return cv;
}

// ================================================================ DECALS
function scorchDecal() {
  const size = 64;
  const cv = makeCanvas(size, size);
  const rnd = rng(5);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x - 32) / 30, dy = (y - 32) / 30;
    const d = Math.sqrt(dx * dx + dy * dy) + (rnd() - 0.5) * 0.18;
    if (d > 1) continue;
    const a = d < 0.45 ? 0.78 : d < 0.75 ? 0.5 : 0.24;
    const edge = d > 0.68 && rnd() < 0.16;
    if (edge) blend(cv, x, y, '#ff7a2a', 0.55);
    else blend(cv, x, y, d < 0.4 ? '#0a0706' : '#161010', a * (1 - d * 0.35));
  }
  // radial crack lines with glowing cores
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    let x = 32, y = 32;
    const len = 12 + rnd() * 18;
    for (let s = 0; s < len; s++) {
      x += Math.cos(a + (rnd() - 0.5) * 0.5); y += Math.sin(a + (rnd() - 0.5) * 0.5);
      blend(cv, x, y, '#070505', 0.85);
      if (s < len * 0.5 && rnd() < 0.6) blend(cv, Math.round(x), Math.round(y), '#ff8a3a', 0.7);
    }
  }
  return cv;
}
function crackDecal() {
  const size = 64;
  const cv = makeCanvas(size, size);
  const rnd = rng(17);
  const branch = (x, y, a, len, depth) => {
    for (let s = 0; s < len; s++) {
      x += Math.cos(a); y += Math.sin(a);
      a += (rnd() - 0.5) * 0.55;
      blend(cv, x, y, '#0b0808', 0.85);
      if (rnd() < 0.3) blend(cv, Math.round(x) + 1, Math.round(y), '#3a2c28', 0.6);
      if (depth > 0 && rnd() < 0.06) branch(x, y, a + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.6), len * 0.45, depth - 1);
    }
  };
  for (let i = 0; i < 5; i++) branch(32 + (rnd() - 0.5) * 6, 32 + (rnd() - 0.5) * 6, (i / 5) * Math.PI * 2 + rnd() * 0.5, 16 + rnd() * 10, 2);
  for (let y = 26; y < 38; y++) for (let x = 26; x < 38; x++) if (rnd() < 0.5) blend(cv, x, y, '#0b0808', 0.55);
  return cv;
}
function petalPileDecal() {
  const cv = makeCanvas(64, 32);
  const rnd = rng(31);
  const cols = ['#ff8fc0', '#ffb3d6', '#ff6fae', '#ffe4f2', '#d4508f', '#ff9ecb'];
  for (let i = 0; i < 46; i++) {
    const cx = 32 + (rnd() - 0.5) * 48 * (0.6 + rnd() * 0.4);
    const cy = 16 + (rnd() - 0.5) * 18 * (1 - Math.abs(cx - 32) / 40);
    const col = cols[Math.floor(rnd() * cols.length)];
    const w = 2 + Math.floor(rnd() * 2), h = 1 + Math.floor(rnd() * 2);
    rect(cv, Math.round(cx), Math.round(cy), w, h, col);
    if (rnd() < 0.4) put(cv, Math.round(cx) + 1, Math.round(cy) + 1, '#7a2554');
  }
  return cv;
}

// ================================================================ MAP THUMBNAILS (160x90 logical ×2 → 320x180)
function drawArenaFrame(l, floorFn, meta) {
  const { w, h, bg, rimA, rimB, shape } = meta;
  // backdrop
  l.rect(0, 0, w, h, bg);
  // vignette corners via ordered dither
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - w / 2) / (w / 2), dy = (y - h / 2) / (h / 2);
    const d = dx * dx + dy * dy;
    if (d > 1.15 && ((x + y) & 1) === 0) blend(l.c, x, y, '#000000', 0.35);
  }
  if (shape === 'circle') {
    // circular arena centered (80,45) r 37
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x - 80, dy = y - 45;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 37) {
        const c = floorFn(x, y, dx, dy, d);
        l.px(x, y, c);
        if (d > 35.4) l.px(x, y, dx + dy < 0 ? rimA : rimB);
        if (d > 36.5) l.px(x, y, '#060303');
      }
    }
  } else {
    // rectangular arena with beveled rim (uniform margin & camera for every map)
    const x0 = 16, y0 = 12, x1 = w - 16, y1 = h - 12;
    for (let y = y0 - 3; y < y1 + 3; y++) for (let x = x0 - 3; x < x1 + 3; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const edge = x < x0 || x >= x1 || y < y0 || y >= y1;
      if (edge) {
        const top = y < y0, left = x < x0;
        const outer = x < x0 - 2 || x >= x1 + 2 || y < y0 - 2 || y >= y1 + 2;
        if (outer) l.px(x, y, '#07060a');
        else l.px(x, y, top || left ? rimA : rimB);
      } else {
        l.px(x, y, floorFn(x, y, (x - 80) / 64, (y - 45) / 33, 0));
      }
    }
    // bevel highlight on arena inner top/left
    for (let x = x0; x < x1; x++) { blend(l.c, x, y0, '#ffffff', 0.18); blend(l.c, x, y1 - 1, '#000000', 0.25); }
    for (let y = y0; y < y1; y++) { blend(l.c, x0, y, '#ffffff', 0.14); blend(l.c, x1 - 1, y, '#000000', 0.25); }
  }
  // outer frame
  l.rect(0, 0, w, 2, '#05040a'); l.rect(0, h - 2, w, 2, '#05040a'); l.rect(0, 0, 2, h, '#05040a'); l.rect(w - 2, 0, 2, h, '#05040a');
  l.rect(2, 2, w - 4, 1, '#2a2f4a'); l.rect(2, 2, 1, h - 4, '#2a2f4a');
}
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function thumbLava() {
  const l = new L(160, 90);
  const rnd = rng(101);
  const vents = [[52, 34], [108, 56]];
  const rocks = [[66, 30], [96, 60], [62, 62], [98, 28], [80, 24], [80, 68]];
  drawArenaFrame(l, (x, y, dx, dy, d) => {
    // basalt hex-ish plates (6px cells, offset rows)
    const cx = Math.floor((x + (Math.floor(y / 6) % 2) * 3) / 6), cy = Math.floor(y / 6);
    const hv = hash2(cx, cy);
    let col = hv < 0.3 ? '#2a1512' : hv < 0.62 ? '#341a15' : hv < 0.86 ? '#24110f' : '#3c1f18';
    if ((x + (Math.floor(y / 6) % 2) * 3) % 6 === 0 || y % 6 === 0) col = '#150908';
    // lava veins ring near edge
    if (d > 27 && d < 31 && hash2(Math.floor(x / 2), Math.floor(y / 2)) > 0.32) col = (dx + dy) < 0 ? '#ffcf5a' : '#ff6a1e';
    if (d > 31 && d < 33.5) col = '#0d0605';
    // lava cracks radiating
    const ang = Math.atan2(dy, dx);
    if (Math.abs(Math.sin(ang * 5 + 1.3)) < 0.07 && d > 8 && d < 27 && hash2(x, y) > 0.2) col = (x + y) % 3 === 0 ? '#ffe08a' : '#ff7a2a';
    if (d > 34) col = d > 35.4 ? '#2a1512' : '#1a0c0a';
    return col;
  }, { w: 160, h: 90, bg: '#0c0504', rimA: '#5a2a1c', rimB: '#1c0b08', shape: 'circle' });
  // vents (orange grates)
  for (const [vx, vy] of vents) {
    l.rect(vx - 5, vy - 5, 10, 10, '#17100e');
    for (let i = -4; i <= 4; i += 2) { l.rect(vx - 4, vy + i, 8, 1, '#ff8a3a'); l.rect(vx - 3, vy + i, 6, 1, '#ffd27a'); }
    l.px(vx - 6, vy - 6, '#ffd27a'); l.px(vx + 5, vy - 6, '#ff8a3a'); l.px(vx - 6, vy + 5, '#ff8a3a');
  }
  // basalt pillars (top-down: lit top, dark right/bottom)
  for (const [rx, ry] of rocks) {
    l.rect(rx - 3, ry - 3, 6, 6, '#4a3a36'); l.rect(rx - 3, ry - 3, 4, 1, '#7a6760'); l.rect(rx - 3, ry - 3, 1, 4, '#655550');
    l.rect(rx + 1, ry - 2, 2, 5, '#2c211f'); l.rect(rx - 2, ry + 1, 5, 2, '#2c211f');
    l.px(rx - 1, ry - 1, '#ff8a3a');
  }
  // ember specks
  for (let i = 0; i < 26; i++) { const x = 20 + Math.floor(rnd() * 120), y = 8 + Math.floor(rnd() * 74); if (alphaAt(l.c, x, y) > 0) l.px(x, y, i % 3 ? '#ffb347' : '#ffe08a'); }
  return l.toCanvas(2);
}
function thumbDeepsea() {
  const l = new L(160, 90);
  const rnd = rng(202);
  drawArenaFrame(l, (x, y) => {
    const gx = (x - 16) % 10, gy = (y - 12) % 10;
    const tile = hash2(Math.floor((x - 16) / 10), Math.floor((y - 12) / 10));
    let col = tile < 0.33 ? '#124158' : tile < 0.66 ? '#0f3a52' : '#0d3449';
    if (gx === 0 || gy === 0) col = '#0a2436';
    if (gx === 1 && gy === 1) col = '#1e5a78';
    return col;
  }, { w: 160, h: 90, bg: '#03101c', rimA: '#3a8aa8', rimB: '#0a2233', shape: 'rect' });
  // central glass tank (round reactor with cyan water)
  l.disc(80, 45, 12, '#0a2c40'); l.ring(80, 45, 12, '#2a7a9a', undefined, 2);
  l.disc(80, 45, 9, '#12587a');
  for (let i = 0; i < 5; i++) l.line(76 + i, 38 + i, 76 + i, 46, '#3fa8cc', 1);
  l.disc(77, 41, 2, '#aef2ff'); l.px(83, 49, '#7fe4ff'); l.px(84, 40, '#7fe4ff');
  // boost pads (cyan chevrons)
  for (const [px, py] of [[38, 32], [122, 58]]) {
    l.rect(px - 5, py - 3, 10, 6, '#0a2a3c');
    l.line(px - 3, py - 2, px + 1, py, '#4fd8ff'); l.line(px - 3, py + 2, px + 1, py, '#4fd8ff');
    l.line(px, py - 2, px + 4, py, '#b8f4ff'); l.line(px, py + 2, px + 4, py, '#b8f4ff');
  }
  // leaks (dark water pools)
  for (const [lx, ly] of [[34, 60], [126, 30]]) {
    l.disc(lx, ly, 7, '#082030'); l.disc(lx - 1, ly - 1, 5, '#0c3248');
    for (let i = 0; i < 4; i++) l.ring(lx + (rnd() - 0.5) * 4, ly + (rnd() - 0.5) * 4, 2 + i, '#3a8aa8', 110, 1);
  }
  // coral clusters near corners
  for (const [cx, cy, col] of [[24, 22, '#ff7ab8'], [136, 70, '#ff9d5c'], [138, 22, '#ff7ab8'], [24, 70, '#6fe0d0']]) {
    l.rect(cx - 2, cy - 4, 2, 8, col); l.rect(cx + 1, cy - 5, 2, 9, col);
    l.rect(cx - 5, cy - 2, 3, 2, col); l.rect(cx + 4, cy - 3, 3, 2, col);
    l.rect(cx - 2, cy - 1, 5, 3, '#0d3449');
    l.px(cx - 2, cy - 4, '#ffe0f0'); l.px(cx + 1, cy - 5, '#ffe0f0');
  }
  // crates
  for (const [cx, cy] of [[60, 24], [100, 66]]) {
    l.rect(cx - 4, cy - 4, 8, 8, '#1e4a60'); l.rect(cx - 4, cy - 4, 8, 1, '#3a7a98'); l.rect(cx + 2, cy - 3, 2, 7, '#0c2a3a'); l.rect(cx - 4, cy + 3, 8, 1, '#0c2a3a');
    l.line(cx - 3, cy - 3, cx + 3, cy + 3, '#2a6a88', 1);
  }
  // bubbles
  for (let i = 0; i < 22; i++) l.px(20 + Math.floor(rnd() * 120), 12 + Math.floor(rnd() * 66), '#9fe8ff');
  return l.toCanvas(2);
}
function thumbCyber() {
  const l = new L(160, 90);
  const rnd = rng(303);
  drawArenaFrame(l, (x, y) => {
    const gx = (x - 16) % 8, gy = (y - 12) % 8;
    const hv = hash2(Math.floor((x - 16) / 8), Math.floor((y - 12) / 8));
    let col = hv < 0.3 ? '#1b1142' : hv < 0.6 ? '#241658' : hv < 0.85 ? '#160d38' : '#2c1a66';
    if (gx === 0 || gy === 0) col = '#0e0828';
    if (gx === 3 && gy === 3 && hv > 0.7) col = '#3a2a80';
    return col;
  }, { w: 160, h: 90, bg: '#07031a', rimA: '#7a4fd0', rimB: '#12082e', shape: 'rect' });
  // neon grid lines
  for (let x = 24; x < 136; x += 16) for (let y = 14; y < 76; y += 2) blend(l.c, x, y, '#4ee6ff', 0.28);
  for (let y = 20; y < 70; y += 14) for (let x = 18; x < 142; x += 2) blend(l.c, x, y, '#ff4fd8', 0.22);
  // laser fences
  for (const [x0, y0, _x1, y1] of [[62, 20, 62, 34], [98, 56, 98, 70]]) {
    l.rect(x0 - 2, y0 - 2, 4, 4, '#3a3f6a'); l.rect(x0 - 2, y1 - 2, 4, 4, '#3a3f6a');
    for (let y = y0; y <= y1; y += 2) l.rect(x0, y, 1, 1, '#ff5a6a');
    l.px(x0, y0 + 2, '#ffb0b8'); l.px(x0, y1 - 2, '#ffb0b8');
  }
  // central energy node (cyan/magenta diamond)
  l.rect(76, 41, 8, 8, '#0c1a3a'); l.ring(80, 45, 7, '#4ee6ff', 200, 1);
  l.tri(80, 39, 84, 45, 80, 51, '#4ee6ff'); l.tri(80, 39, 76, 45, 80, 51, '#ff5fd8');
  l.rect(79, 44, 2, 2, '#ffffff');
  // crates / racks
  for (const [cx, cy] of [[40, 30], [118, 34], [42, 62], [120, 62], [80, 22], [80, 68]]) {
    l.rect(cx - 4, cy - 4, 8, 8, '#252a56'); l.rect(cx - 4, cy - 4, 8, 1, '#4a54a0'); l.rect(cx + 2, cy - 3, 2, 7, '#12142e'); l.rect(cx - 4, cy + 3, 8, 1, '#12142e');
    l.rect(cx - 2, cy - 1, 4, 1, rnd() < 0.5 ? '#ff5fd8' : '#4ee6ff');
  }
  // data sparks
  for (let i = 0; i < 24; i++) { const x = 20 + Math.floor(rnd() * 120), y = 16 + Math.floor(rnd() * 60); if (alphaAt(l.c, x, y) > 0) l.px(x, y, i % 2 ? '#ff7fe4' : '#7df3ff'); }
  return l.toCanvas(2);
}
function thumbDojo() {
  const l = new L(160, 90);
  const rnd = rng(404);
  drawArenaFrame(l, (x, y) => {
    // tatami border ring (within 7px of inner edge)
    const inArena = x >= 16 && x < 144 && y >= 12 && y < 78;
    if (!inArena) return '#2a1810';
    const bx = x - 16, by = y - 12;
    const border = bx < 6 || bx >= 122 || by < 6 || by >= 60;
    if (border) {
      const along = (by < 6 || by >= 60) ? bx : by;
      if ((along % 12) === 0) return '#274a38';
      if ((by < 6 || by >= 60) ? (by === 6 || by === 59) : (bx === 6 || bx === 121)) return '#274a38';
      return ((by + (Math.floor(along / 12) % 2)) % 2 === 0) ? '#b9a46a' : '#a89457';
    }
    // wooden planks running along x, 5px rows
    const row = Math.floor((y - 12 - 6) / 5);
    const tones = ['#6b4326', '#754a2b', '#633d22', '#7d5230', '#6f4628'];
    let col = tones[(row * 3 + (row % 2) + 5) % tones.length];
    if ((y - 12 - 6) % 5 === 0) col = '#3a2214';
    const joint = ((row * 37) % 90) + 12;
    if (((x - 16 - 6) - joint) === 0 || ((x - 16 - 6) - joint - 46) === 0) col = '#3a2214';
    // wood grain flecks
    if (hash2(x, Math.floor(y / 2)) > 0.9) col = '#5a3620';
    // center medallion
    const d = Math.hypot(x - 80, y - 45);
    if (d < 15) col = d < 13 ? '#3a2214' : '#d8a84e';
    if (d < 11) {
      col = '#34201a';
      const ang = Math.atan2(y - 45, x - 80);
      const pa = ((ang + Math.PI * 2) % (Math.PI * 2 / 5));
      if (d > 4 && d < 9 && Math.abs(pa - Math.PI / 5) < 0.24) col = '#ff96c4';
    }
    if (d < 2.2) col = '#d8a84e';
    return col;
  }, { w: 160, h: 90, bg: '#150b10', rimA: '#5a3620', rimB: '#2a1810', shape: 'rect' });
  // shoji wall markers (warm dots along top/bottom edges)
  for (let x = 24; x < 138; x += 22) { l.rect(x, 3, 10, 3, '#e9d8b6', 200); l.rect(x, 3, 10, 1, '#3a2214'); l.rect(x + 4, 3, 2, 3, '#3a2214'); }
  // corner sakura canopies (layered pixel clusters)
  const canopyAt = (cx, cy, rad) => {
    const cols = ['#7a2554', '#d4508f', '#ff8fc0', '#ffc2e2', '#ffe4f2'];
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.28, rr = Math.sqrt(rnd()) * rad;
      const px = Math.round(cx + Math.cos(a) * rr), py = Math.round(cy + Math.sin(a) * rr * 0.8);
      const tier = py < cy - rad * 0.1 ? 3 : py < cy + rad * 0.25 ? 2 : 1;
      l.disc(px, py, 2.2 + rnd() * 2, cols[tier]);
      l.rect(px - 1, py - 2, 2, 1, cols[Math.min(4, tier + 1)]);
      if (rnd() < 0.4) l.px(px + 3, py + 2, cols[4]);
    }
    l.rect(cx - 1, cy + rad, 2, 5, '#3a2620');
  };
  canopyAt(10, 12, 8); canopyAt(150, 12, 8); canopyAt(10, 78, 7); canopyAt(150, 78, 7);
  // scattering petals on floor
  for (let i = 0; i < 40; i++) { const x = 18 + Math.floor(rnd() * 124), y = 14 + Math.floor(rnd() * 62); l.px(x, y, i % 3 ? '#ff9ecb' : '#ffe0f0'); }
  // fire vents
  for (const [vx, vy] of [[56, 58], [104, 32]]) {
    l.rect(vx - 4, vy - 4, 8, 8, '#1c1412'); l.rect(vx - 4, vy - 4, 8, 1, '#4a403c');
    l.px(vx - 2, vy - 1, '#ff7a2a'); l.px(vx, vy + 1, '#ffd27a'); l.px(vx + 2, vy, '#ff8a3a');
  }
  // crates + lanterns
  for (const [cx, cy] of [[42, 36], [118, 54]]) {
    l.rect(cx - 4, cy - 4, 8, 8, '#5a3620'); l.rect(cx - 4, cy - 4, 8, 1, '#8a5a36'); l.rect(cx + 2, cy - 3, 2, 7, '#2e1b12');
    l.line(cx - 3, cy + 3, cx + 3, cy - 3, '#3d2616', 1); l.rect(cx - 1, cy - 1, 2, 2, '#c23a3a');
  }
  for (const [lx, ly] of [[28, 6], [80, 6], [132, 6], [28, 83], [80, 83], [132, 83]]) {
    l.rect(lx - 1, ly - 1, 3, 3, '#6d6f70'); l.px(lx, ly, '#ffb45c');
    blend(l.c, lx, ly, '#ffb45c', 0.4); blend(l.c, lx - 1, ly, '#ffb45c', 0.25); blend(l.c, lx + 1, ly, '#ffb45c', 0.25);
  }
  // bamboo clusters outside corners
  for (const [bx, by] of [[6, 40], [154, 44]]) {
    for (let i = 0; i < 4; i++) { const x = bx + i * 2 - 3; l.rect(x, by - 8 + (i % 2) * 2, 1, 12, '#4c8a3e'); l.rect(x, by - 9 + (i % 2) * 2, 2, 2, '#66b04c'); l.rect(x, by - 3, 1, 1, '#2e5a28'); }
  }
  // center drum glow
  l.ring(80, 45, 16, '#ff8ab8', 90, 1);
  l.px(80, 45, '#ffd27a'); l.px(79, 44, '#ffe6b8');
  return l.toCanvas(2);
}

// ================================================================ main
// 字体只保留一份：public/art/fonts 下的 woff2 子集（由 scripts/subset-font.py 生成）。
function subsetFont() {
  const script = path.join(root, 'scripts', 'subset-font.py');
  const src = path.join(root, '..', 'assets', 'fonts', 'fusion-pixel-12px-monospaced-zh_hans.ttf');
  if (!fs.existsSync(src)) { console.warn('  ! font source missing:', src); return; }
  const py = process.platform === 'win32' ? 'python' : 'python3';
  const r = spawnSync(py, [script], { stdio: 'inherit' });
  if (r.status !== 0) console.warn('  ! font subset failed (needs: pip install fonttools brotli)');
}

/** UI 机甲头像 / 地图缩略图（面板与技能图标均已改为 CSS / 内联 SVG，不再生成 ui_*_9slice / ui_icon_*） */
function genUiAssets() {
  // mech portraits
  for (const id of ['blade', 'cannon', 'tank', 'dash']) {
    save(`art/ui/mechs/ui_portrait_${id}.png`, portrait(id));
  }
  // map thumbnails
  save('art/ui/maps/ui_map_lava.png', thumbLava());
  save('art/ui/maps/ui_map_deepsea.png', thumbDeepsea());
  save('art/ui/maps/ui_map_cyber.png', thumbCyber());
  save('art/ui/maps/ui_map_dojo.png', thumbDojo());
}

console.log('[art] generating pixel assets →', PUB);
const only = process.argv[2] ?? '';
if (only === 'ui') {
  genUiAssets();
  console.log('[art] done');
  process.exit(0);
}
if (only) { console.error('unknown target:', only); process.exit(1); }
subsetFont();
// particles
save('art/particles/fx_petal_01.png', petalSprite());
save('art/particles/fx_ember_01.png', emberSprite());
save('art/particles/fx_bubble_01.png', bubbleSprite());
save('art/particles/fx_data_01.png', dataSprite());
// vegetation
save('art/vegetation/sakura/env_dojo_sakura_canopy_back.png', canopyBack());
save('art/vegetation/sakura/env_dojo_sakura_canopy_mid.png', canopyMid());
save('art/vegetation/sakura/env_dojo_sakura_canopy_front.png', canopyFront());
save('art/vegetation/sakura/env_dojo_sakura_bark.png', barkTexture());
// decals
save('art/decals/decal_scorch_01.png', scorchDecal());
save('art/decals/decal_crack_01.png', crackDecal());
save('art/decals/decal_petal_pile_01.png', petalPileDecal());
// UI panels / portraits / map thumbnails
genUiAssets();
console.log('[art] done');
