/**
 * A small offline hard-surface UV unwrapper and three-map painter.
 * Smooth connected faces share one chart until its normal turns through 42°.
 * Distances to the actual open edges of each chart drive paint displacement,
 * burnishing, occlusion and chips. Narrow bevels draw from a dedicated trim bank.
 */
import * as T from 'three';
import { execFileSync } from 'node:child_process';

const SIZE = 2048, BAND = 160, PAD = 5;
const UP = new T.Vector3(0, 1, 0), RIGHT = new T.Vector3(1, 0, 0);
const base = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', 'art-source/frames/weather.png',
  '-vf', 'scale=1024:1024', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 4 << 20 });
const clamp = (n, max = 1) => Math.max(0, Math.min(n, max));
const byte = n => Math.round(clamp(n, 255));
const rgb = hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
const midpoint = (a, b, t) => a.map((c, k) => c + (b[k] - c) * t);
const weld = v => [v.x, v.y, v.z].map(n => Math.round(n * 50000)).join(',');

function chartMesh(item) {
  const { geo, slot } = item;
  const pos = geo.attributes.position;
  const pts = Array.from({ length: pos.count }, (_, i) => new T.Vector3().fromBufferAttribute(pos, i));
  const keys = pts.map(weld);
  const links = new Map(), faces = [];
  for (let i = 0; i < pts.length; i += 3) {
    const n = pts[i + 1].clone().sub(pts[i]).cross(pts[i + 2].clone().sub(pts[i]));
    const area = n.length() * 0.5;
    if (area < 1e-11) continue;
    const f = { i, area, n: n.normalize(), edges: [] };
    for (let k = 0; k < 3; k++) {
      const a = i + k, b = i + (k + 1) % 3;
      const key = keys[a] < keys[b] ? keys[a] + '/' + keys[b] : keys[b] + '/' + keys[a];
      const neighbors = links.get(key) ?? [];
      neighbors.push(f);
      links.set(key, neighbors);
      f.edges.push({ a, b, neighbors });
    }
    faces.push(f);
  }
  faces.sort((a, b) => b.area - a.area);
  const charts = [];
  const tex = new T.BufferAttribute(new Float32Array(pts.length * 2), 2);
  const local = new T.BufferAttribute(new Float32Array(pts.length * 2), 2);
  geo.setAttribute('uv', tex);
  geo.setAttribute('uv1', local);
  for (const start of faces) {
    if (start.chart) continue;
    const chart = { slot, tex, local, uv: [], edges: [], weight: 1 };
    const group = [start];
    start.chart = chart;
    const normal = new T.Vector3();
    for (const f of group) {
      normal.addScaledVector(f.n, f.area);
      for (const edge of f.edges) {
        for (const neighbor of edge.neighbors) {
          if (!neighbor.chart && start.n.dot(neighbor.n) > 0.745 && neighbor.n.dot(f.n) > 0.83) {
            neighbor.chart = chart;
            group.push(neighbor);
          }
        }
      }
    }
    normal.normalize();
    // Align the long dimension of a plate with the dominant seam direction.
    const v = Math.abs(normal.y) < 0.88 ? UP : RIGHT;
    const tangent = new T.Vector3().crossVectors(v, normal).normalize();
    const binormal = new T.Vector3().crossVectors(tangent, normal);
    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    for (const face of group) {
      for (const e of face.edges) {
        const u = pts[e.a].dot(tangent), w = pts[e.a].dot(binormal);
        minU = Math.min(minU, u); minV = Math.min(minV, w);
        maxU = Math.max(maxU, u); maxV = Math.max(maxV, w);
        chart.uv.push([e.a, u, w]);
        if (e.neighbors.filter(n => n.chart === chart).length === 1) chart.edges.push([e.a, e.b]);
      }
    }
    chart.w = Math.max(0.0001, maxU - minU);
    chart.h = Math.max(0.0001, maxV - minV);
    if (/Head|Eye|Grip/.test(item.joint)) chart.weight = 1.55;
    else if (/Torso|Elbow|Arm/.test(item.joint)) chart.weight = 1.19;
    if (!/^armor|^horn|^silk/.test(slot)) chart.weight *= 0.72;
    if (normal.y < -0.65) chart.weight *= 0.62;
    if (item.tier > 0) chart.weight *= 0.66;
    for (const p of chart.uv) {
      p[1] = (p[1] - minU) / chart.w; p[2] = (p[2] - minV) / chart.h;
    }
    charts.push(chart);
  }
  return charts;
}

function pack(large, density) {
  const rows = [];
  let start = BAND;
  for (const c of large) {
    c.dx = Math.max(3, Math.min(1640, Math.ceil(density * c.w * c.weight)));
    c.dy = Math.max(3, Math.min(1640, Math.ceil(density * c.h * c.weight)));
    const w = c.dx + 2 * PAD, h = c.dy + 2 * PAD;
    let row;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].x + w <= SIZE && h <= rows[i].h) { row = rows[i]; break; }
    }
    if (!row) {
      if (start + h > SIZE) return false;
      row = { x: 0, y: start, h }; rows.push(row); start += h;
    }
    c.x = row.x + PAD; c.y = row.y + PAD;
    row.x += w;
  }
  return true;
}

function bakeCharts(items, slots) {
  const charts = items.flatMap(chartMesh);
  const large = charts.filter(c => {
    c.main = Math.min(c.w, c.h) * c.weight > 0.022 && c.w * c.h * c.weight ** 2 > 0.0018
      && !c.slot.startsWith('energy');
    return c.main;
  }).sort((a, b) => b.h * b.weight - a.h * a.weight);
  let low = 8, high = 1600;
  for (let i = 0; i < 16; i++) {
    const d = (low + high) / 2;
    if (pack(large, d)) low = d; else high = d;
  }
  if (!pack(large, low)) throw Error('Atlas overflow');
  const pitch = Math.floor(SIZE / slots.length);
  const trims = slots.map((slot, i) => ({ slot, x: i * pitch + PAD, y: PAD, dx: pitch - 2 * PAD, dy: BAND - 2 * PAD, edges: [] }));
  for (const [i, c] of charts.entries()) {
    const region = c.main ? c : trims[slots.indexOf(c.slot)];
    if (!region) throw Error(c.slot);
    const dx = c.main ? c.dx : Math.min(region.dx - 5, Math.max(7, c.w * low * c.weight));
    const dy = c.main ? c.dy : Math.min(region.dy - 5, Math.max(7, c.h * low * c.weight));
    const x = region.x + (region.dx - dx) * ((i * 31 % 83) / 83);
    const y = region.y + (region.dy - dy) * ((i * 17 % 61) / 61);
    for (const [k, u, v] of c.uv) {
      c.tex.setXY(k, (x + u * dx) / SIZE, (y + v * dy) / SIZE);
      c.local.setXY(k, u, v);
    }
  }
  console.log('  UV:', large.length, 'panel charts +', trims.length, 'trim lanes, density', Math.round(low), 'px/m');
  return [...trims, ...large];
}

function edgeDistances(c) {
  const distance = new Float32Array((c.dx + 2 * PAD) * (c.dy + 2 * PAD)).fill(9);
  const w = c.dx + 2 * PAD, h = c.dy + 2 * PAD;
  const x = a => c.tex.getX(a) * SIZE - c.x + PAD;
  const y = a => c.tex.getY(a) * SIZE - c.y + PAD;
  for (const [a,b] of c.edges) {
    const ax = x(a), ay = y(a), dx = x(b) - ax, dy = y(b) - ay;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
    const div = 1 / (dx * dx + dy * dy + 1e-8);
    // Traverse short sections to bound the pixel work on long diagonals.
    for (let s = 0; s <= steps + 5; s += 6) {
      const t = Math.min(1, s / steps);
      const mx = Math.floor(ax + dx * t), my = Math.floor(ay + dy * t);
      for (let j = Math.max(0, my - 6); j < Math.min(h, my + 7); j++) {
        for (let i = Math.max(0, mx - 6); i < Math.min(w, mx + 7); i++) {
          const u = i + 0.5 - ax, v = j + 0.5 - ay;
          const f = clamp((u * dx + v * dy) * div);
          const r = (u - f * dx) ** 2 + (v - f * dy) ** 2;
          if (r < distance[i + w * j] ** 2) distance[i + w * j] = Math.sqrt(r);
        }
      }
    }
  }
  return distance;
}

function jpeg(src, size, quality) {
  return execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-f','rawvideo','-pix_fmt','rgb24','-s', SIZE + 'x' + SIZE,
    '-i','-', '-vf','scale=' + size + ':' + size + ':flags=lanczos', '-frames:v','1','-c:v','mjpeg','-q:v', String(quality),
    '-pix_fmt', 'yuvj444p', '-threads','1','-f','image2pipe','-'], {input:src,maxBuffer:16<<20});
}

export function coat(items, p, id, small = false) {
  const slots = [...new Set(items.map(it => it.slot))];
  const regions = bakeCharts(items, slots);
  const color = Buffer.alloc(SIZE * SIZE * 3), orm = Buffer.alloc(color.length);
  const normal = Buffer.alloc(color.length), depth = new Float32Array(SIZE * SIZE);
  const dark = rgb(p.dark), trim = rgb(p.trim);
  const paint = {
    armorPrimary: rgb(p.primary), armorSecondary: rgb(p.secondary), armorDark: dark, horn: rgb(p.horn),
    weapon: midpoint(dark, [170, 163, 157], 0.45), joint: midpoint(dark, [111, 112, 118], 0.29), edgeWear: trim,
    hazard: rgb(p.hazard[0]), energy: rgb(p.glow), energyCore: rgb(p.glowHot), rubber: [34, 33, 36],
    silk: rgb(({ zhenyue_remnant:0x7d191f, blade:0x92202b, dash:0x167672, wolf:0x585540, tank:0x152341, cannon:0xaf5420, falcon:0x214143, anvil:0x702a1d })[id] || p.primary),
  };
  const seed = p.seed;
  const paper = (x,y) => base[(x & 1023) + ((y & 1023) << 10)];
  const harsh = id === 'anvil' || id === 'wolf' ? 1.28 : id === 'dash' ? 0.77 : 1;
  for (const c of regions) {
    const dist = edgeDistances(c);
    const slot = c.slot;
    const cloth = slot === 'silk', metal = ['edgeWear','weapon','joint'].includes(slot);
    const rubber = slot === 'rubber';
    const tint = paint[slot];
    for (let j = -PAD; j < c.dy + PAD; j++) {
      for (let i = -PAD; i < c.dx + PAD; i++) {
        const x = i + c.x, y = j + c.y, k = y * SIZE + x, a = k * 3;
        const d = dist[i + PAD + (j + PAD) * (c.dx + 2 * PAD)];
        const grain = paper(x + seed * 7, y - seed * 3) - 166;
        const scars = paper(2 * x - seed, 2 * y + seed * 6) - 166;
        const coarse = paper((x + seed) >> 2, (y + seed * 5) >> 2) - 166;
        const chip = clamp((-grain - 16 + Math.max(0, 2 - d) * 11 + scars * 0.34) / 22 * harsh);
        const edge = clamp(1.2 - d * 0.8 + (scars - coarse) * 0.054);
        const fleck = clamp(0.3 + 0.03*scars - 0.035*coarse);
        const burnish = (cloth || rubber) ? 0 : clamp(chip * 0.53 + edge * fleck * (metal ? 0.24 : 0.59));
        const hazard = slot === 'hazard' && (x - y & 15) < 8;
        const shade = (0.92 - 0.16 * clamp((4.5 - d) / 3.2) + grain * 0.006 + scars * 0.003 + coarse * 0.0035);
        const weave = cloth ? Math.sin(x * 2.25 + Math.sin(y * 2.25)) : 0;
        for (let m = 0; m < 3; m++) {
          const pigment = hazard ? dark[m] : tint[m];
          color[a + m] = byte(pigment * (1 - burnish) * shade + (145 + 4 * m + scars * 1.5) * burnish + weave * 8);
        }
        orm[a] = byte(245 - 46 * clamp((5 - d) / 4) + coarse * 0.7);
        orm[a + 1] = byte((cloth ? 218 : rubber ? 183 : metal ? 110 : 142) - burnish * 31 + grain * 0.54 - scars * 0.76);
        orm[a + 2] = byte(cloth ? 9 : rubber ? 23 : metal ? 215 : 139 + burnish * 86);
        depth[k] = grain * 0.002 + scars * 0.0014 - chip * 0.29 - edge * 0.14 + weave * 0.03;
      }
    }
  }
  for (let i = 0; i < depth.length; i++) {
    const x = ((depth[i - 1] || 0) - (depth[i + 1] || 0)) * 1.1;
    const y = ((depth[i + SIZE] || 0) - (depth[i - SIZE] || 0)) * 1.1;
    const s = 127 / Math.hypot(x, y, 1);
    normal[3*i] = byte(128 + s * x); normal[3*i+1] = byte(128 + s * y); normal[3*i+2] = byte(128 + s);
  }
  return [jpeg(color, small?1024:SIZE, 3), jpeg(normal, small?512:1024, 3), jpeg(orm, small?512:1024, 3)];
}
