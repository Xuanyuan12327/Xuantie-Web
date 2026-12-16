/**
 * Shareable match result card rendered on the client (Canvas 2D → PNG).
 * Contains only gameplay highlights + local profile cosmetics; no room codes or network data.
 */
import type { MechId } from '../config';

export type ShareLayout = 'landscape' | 'portrait';

export interface ShareCardData {
  kicker: string;
  title: string;
  sub: string;
  p1: { mech: MechId; name: string; color: string };
  p2: { mech: MechId; name: string; color: string };
  score: [number, number];
  mapName: string;
  modeLabel: string;
  duration: number;
  rows: { label: string; value: string }[];
  tags: string[];
  actor: { name: string; level: number; title: string; plateColor: string };
  date: string;
  grade?: string;
  total?: number;
}

const FONT_CN = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';
const FONT_EN = '"Bahnschrift", "Arial Black", "Impact", sans-serif';

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function clipText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, accentA: string, accentB: string): void {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0a1020');
  g.addColorStop(0.55, '#111a30');
  g.addColorStop(1, '#1a1026');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // faint technical grid
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 170, 255, 0.06)';
  ctx.lineWidth = 1;
  const step = 44;
  for (let x = step; x < w; x += step) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
  for (let y = step; y < h; y += step) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
  ctx.restore();

  // diagonal ribbons in the two mechs' accent colours
  const ribbon = (color: string, yBase: number, height: number, alpha: number, skew: number): void => {
    ctx.save();
    ctx.globalAlpha = alpha;
    const grd = ctx.createLinearGradient(0, yBase, w, yBase + height);
    grd.addColorStop(0, color);
    grd.addColorStop(0.65, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(-40, yBase + skew);
    ctx.lineTo(w * 0.6, yBase - height + skew);
    ctx.lineTo(w * 0.6 + height, yBase + skew);
    ctx.lineTo(-40 + height, yBase + height + skew);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  ribbon(accentA, h * 0.08, 10, 0.85, 0);
  ribbon(accentB, h * 0.08 + 22, 6, 0.7, 0);

  // bottom-left haze
  const haze = ctx.createRadialGradient(w * 0.15, h * 0.95, 10, w * 0.15, h * 0.95, Math.max(w, h) * 0.6);
  haze.addColorStop(0, 'rgba(80, 140, 255, 0.14)');
  haze.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  // border frame
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, w - 36, h - 36);
}

function drawBrand(ctx: CanvasRenderingContext2D, x: number, y: number, align: CanvasTextAlign = 'left'): void {
  ctx.save();
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `900 26px ${FONT_EN}`;
  ctx.fillStyle = '#eaf1ff';
  ctx.fillText('VANTA', x, y);
  ctx.font = `700 16px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(180, 205, 255, 0.8)';
  const w = 86;
  ctx.fillText('玄铁 · 钢铁角斗场', align === 'left' ? x + w : x, y - 2);
  ctx.restore();
}

function drawTags(ctx: CanvasRenderingContext2D, tags: string[], x: number, y: number, maxW: number, alignRight = false): number {
  ctx.save();
  ctx.font = `700 16px ${FONT_CN}`;
  const h = 32;
  const padX = 14;
  let cx = x;
  let cy = y;
  if (alignRight) {
    // right-aligned flow: compute widths, lay from right backwards
    for (let i = tags.length - 1; i >= 0; i--) {
      const tw = ctx.measureText(tags[i]).width + padX * 2;
      cx -= tw;
      if (cx < x - maxW) break;
      rr(ctx, cx, cy, tw, h, 8);
      ctx.fillStyle = 'rgba(255, 211, 77, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 211, 77, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffd34d';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(tags[i], cx + padX, cy + h / 2 + 1);
      cx -= 8;
    }
    ctx.restore();
    return cy + h;
  }
  for (const t of tags) {
    const tw = ctx.measureText(t).width + padX * 2;
    if (cx + tw > x + maxW) { cx = x; cy += h + 8; }
    rr(ctx, cx, cy, tw, h, 8);
    ctx.fillStyle = 'rgba(255, 211, 77, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 211, 77, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(t, cx + padX, cy + h / 2 + 1);
    cx += tw + 8;
  }
  ctx.restore();
  return cy + h;
}

function drawMechBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, label: string, align: 1 | -1): void {
  ctx.save();
  // colour disc with glow
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.5);
  glow.addColorStop(0, `${color}55`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 12, 24, 0.9)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = color;
  ctx.stroke();
  // inner hex emblem
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const px = cx + Math.cos(a) * r * 0.52, py = cy + Math.sin(a) * r * 0.52;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.font = `900 ${Math.round(r * 0.66)}px ${FONT_CN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#08101f';
  ctx.fillText(label, cx, cy + 2);
  void align;
  ctx.restore();
}

function drawActor(ctx: CanvasRenderingContext2D, d: ShareCardData, x: number, y: number, w: number): void {
  ctx.save();
  ctx.textBaseline = 'middle';
  const h = 64;
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(10, 16, 32, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // plate strip
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.fillStyle = d.actor.plateColor;
  ctx.fillRect(x, y, 8, h);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.font = `900 22px ${FONT_CN}`;
  ctx.fillStyle = '#eef4ff';
  ctx.fillText(clipText(ctx, d.actor.name, w * 0.34), x + 24, y + h / 2);
  ctx.font = `800 16px ${FONT_EN}`;
  ctx.fillStyle = '#ffd34d';
  ctx.fillText(`LV.${d.actor.level}`, x + 24 + Math.min(w * 0.36, 210), y + h / 2 + 1);

  // title badge
  ctx.font = `700 16px ${FONT_CN}`;
  const tw = Math.min(ctx.measureText(d.actor.title).width + 26, w * 0.34);
  const tx = x + w - tw - 16;
  rr(ctx, tx, y + 16, tw, 32, 8);
  ctx.fillStyle = `${d.actor.plateColor}26`;
  ctx.fill();
  ctx.strokeStyle = d.actor.plateColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = d.actor.plateColor;
  ctx.textAlign = 'center';
  ctx.fillText(clipText(ctx, d.actor.title, tw - 16), tx + tw / 2, y + h / 2 + 1);

  ctx.textAlign = 'left';
  ctx.font = `600 14px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(160, 184, 224, 0.8)';
  ctx.fillText(`${d.date} · ${d.modeLabel} · ${d.mapName}`, x + 24, y + h + 20);
  ctx.restore();
}

function drawStatRow(ctx: CanvasRenderingContext2D, rows: { label: string; value: string }[], x: number, y: number, w: number, h: number, cols: number): void {
  ctx.save();
  const gap = 12;
  const cw = (w - gap * (cols - 1)) / cols;
  const ch = (h - gap * (Math.ceil(rows.length / cols) - 1)) / Math.ceil(rows.length / cols);
  rows.forEach((r, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const rx = x + col * (cw + gap), ry = y + row * (ch + gap);
    rr(ctx, rx, ry, cw, ch, 10);
    ctx.fillStyle = 'rgba(16, 24, 46, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 160, 240, 0.20)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `600 14px ${FONT_CN}`;
    ctx.fillStyle = 'rgba(160, 184, 224, 0.9)';
    ctx.fillText(r.label, rx + 14, ry + 10);
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${Math.min(30, Math.round(ch * 0.44))}px ${FONT_EN}`;
    ctx.fillStyle = '#f2f6ff';
    ctx.fillText(clipText(ctx, r.value, cw - 24), rx + 14, ry + ch - 10);
  });
  ctx.restore();
}

function renderLandscape(ctx: CanvasRenderingContext2D, d: ShareCardData): void {
  const W = 1200, H = 630;
  drawBackground(ctx, W, H, d.p1.color, d.p2.color);

  drawBrand(ctx, 52, 66);
  // date at top-right
  ctx.save();
  ctx.font = `700 16px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(170, 195, 240, 0.85)';
  ctx.textAlign = 'right';
  ctx.fillText(d.date, W - 52, 62);
  ctx.restore();

  // kicker + title
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 18px ${FONT_CN}`;
  ctx.fillStyle = '#7fd0ff';
  ctx.fillText(d.kicker, 56, 128);
  ctx.font = `900 78px ${FONT_CN}`;
  ctx.fillStyle = '#ffffff';
  const title = clipText(ctx, d.title, 640);
  ctx.fillText(title, 52, 212);
  // underline accent
  const tw = Math.min(ctx.measureText(title).width, 520);
  const ug = ctx.createLinearGradient(56, 0, 56 + tw, 0);
  ug.addColorStop(0, d.p1.color);
  ug.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ug;
  ctx.fillRect(56, 230, tw, 5);
  ctx.font = `600 20px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(196, 214, 246, 0.92)';
  ctx.fillText(clipText(ctx, d.sub, 600), 56, 270);
  ctx.restore();

  // hero versus block (right side of header)
  const hx = 870, hy = 176;
  drawMechBadge(ctx, hx - 92, hy, 52, d.p1.color, d.p1.name.slice(0, 1), -1);
  drawMechBadge(ctx, hx + 92, hy, 52, d.p2.color, d.p2.name.slice(0, 1), 1);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 28px ${FONT_EN}`;
  ctx.fillStyle = 'rgba(200,220,255,0.55)';
  ctx.fillText('VS', hx, hy - 2);
  // score
  ctx.font = `900 54px ${FONT_EN}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${d.score[0]} : ${d.score[1]}`, hx, hy + 86);
  ctx.font = `700 15px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(170, 195, 240, 0.85)';
  ctx.fillText(clipText(ctx, `${d.p1.name}  vs  ${d.p2.name}`, 240), hx, hy + 132);
  ctx.restore();

  // stat cards
  const rows = d.rows.slice(0, 6);
  drawStatRow(ctx, rows, 52, 306, 730, 190, 3);

  // tags (right column)
  if (d.tags.length) {
    ctx.save();
    ctx.font = `700 15px ${FONT_CN}`;
    ctx.fillStyle = 'rgba(170, 195, 240, 0.85)';
    ctx.textAlign = 'left';
    ctx.fillText('本局高光', 818, 322);
    ctx.restore();
    drawTags(ctx, d.tags.slice(0, 6), 818, 336, 330);
  }

  // grade stamp
  if (d.grade) {
    ctx.save();
    const gx = 1092, gy = 512;
    ctx.translate(gx, gy);
    ctx.rotate(-0.14);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 64px ${FONT_EN}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffd34d';
    ctx.strokeText(d.grade, 0, 0);
    ctx.fillStyle = 'rgba(255, 211, 77, 0.22)';
    ctx.fillText(d.grade, 0, 0);
    ctx.restore();
  }

  // actor footer
  drawActor(ctx, d, 52, 520, 700);

  ctx.save();
  ctx.textAlign = 'right';
  ctx.font = `600 13px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(140, 165, 210, 0.65)';
  ctx.fillText('VANTA LOCAL CAREER CARD · 本地生成', W - 52, H - 34);
  ctx.restore();
}

function renderPortrait(ctx: CanvasRenderingContext2D, d: ShareCardData): void {
  const W = 900, H = 1200;
  drawBackground(ctx, W, H, d.p1.color, d.p2.color);

  drawBrand(ctx, 56, 76);
  ctx.save();
  ctx.font = `700 16px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(170, 195, 240, 0.85)';
  ctx.textAlign = 'right';
  ctx.fillText(d.date, W - 56, 70);
  ctx.restore();

  // header
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 20px ${FONT_CN}`;
  ctx.fillStyle = '#7fd0ff';
  ctx.fillText(d.kicker, W / 2, 146);
  ctx.font = `900 108px ${FONT_CN}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(clipText(ctx, d.title, W - 120), W / 2, 258);
  const tw = Math.min(ctx.measureText(clipText(ctx, d.title, W - 120)).width, 420);
  const ug = ctx.createLinearGradient(W / 2 - tw / 2, 0, W / 2 + tw / 2, 0);
  ug.addColorStop(0, 'rgba(0,0,0,0)');
  ug.addColorStop(0.5, '#ffd34d');
  ug.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ug;
  ctx.fillRect(W / 2 - tw / 2, 282, tw, 5);
  ctx.font = `600 22px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(196, 214, 246, 0.92)';
  ctx.fillText(clipText(ctx, d.sub, W - 120), W / 2, 326);
  ctx.restore();

  // versus panel
  const py = 372, ph = 250;
  ctx.save();
  rr(ctx, 56, py, W - 112, ph, 20);
  const pg = ctx.createLinearGradient(56, py, W - 56, py + ph);
  pg.addColorStop(0, `${d.p1.color}22`);
  pg.addColorStop(0.5, 'rgba(12, 18, 36, 0.6)');
  pg.addColorStop(1, `${d.p2.color}22`);
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  drawMechBadge(ctx, 190, py + 104, 66, d.p1.color, d.p1.name.slice(0, 1), -1);
  drawMechBadge(ctx, W - 190, py + 104, 66, d.p2.color, d.p2.name.slice(0, 1), 1);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 76px ${FONT_EN}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${d.score[0]} : ${d.score[1]}`, W / 2, py + 96);
  ctx.font = `900 24px ${FONT_EN}`;
  ctx.fillStyle = 'rgba(200,220,255,0.55)';
  ctx.fillText('VS', W / 2, py + 40);
  ctx.font = `800 22px ${FONT_CN}`;
  ctx.fillStyle = d.p1.color;
  ctx.fillText(clipText(ctx, d.p1.name, 180), 190, py + 206);
  ctx.fillStyle = d.p2.color;
  ctx.fillText(clipText(ctx, d.p2.name, 180), W - 190, py + 206);
  ctx.restore();

  // stat cards 2x3
  const rows = d.rows.slice(0, 6);
  drawStatRow(ctx, rows, 56, 652, W - 112, 214, 2);

  // tags
  let ty = 900;
  if (d.tags.length) {
    ctx.save();
    ctx.font = `700 16px ${FONT_CN}`;
    ctx.fillStyle = 'rgba(170, 195, 240, 0.85)';
    ctx.textAlign = 'left';
    ctx.fillText('本局高光', 58, 898);
    ctx.restore();
    ty = drawTags(ctx, d.tags.slice(0, 6), 58, 910, W - 116);
  }

  // grade stamp
  if (d.grade) {
    ctx.save();
    ctx.translate(W - 120, 1004);
    ctx.rotate(-0.12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 74px ${FONT_EN}`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffd34d';
    ctx.strokeText(d.grade, 0, 0);
    ctx.fillStyle = 'rgba(255, 211, 77, 0.22)';
    ctx.fillText(d.grade, 0, 0);
    ctx.restore();
  }

  // actor footer
  drawActor(ctx, d, 56, 1040, W - 112);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `600 13px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(140, 165, 210, 0.65)';
  ctx.fillText('VANTA LOCAL CAREER CARD · 本地生成', W / 2, H - 38);
  ctx.restore();
  void ty;
}

export const SHARE_SIZES: Record<ShareLayout, { w: number; h: number }> = {
  landscape: { w: 1200, h: 630 },
  portrait: { w: 900, h: 1200 },
};

export function renderShareCard(canvas: HTMLCanvasElement, d: ShareCardData, layout: ShareLayout = 'landscape'): void {
  const size = SHARE_SIZES[layout];
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, size.w, size.h);
  if (layout === 'portrait') renderPortrait(ctx, d);
  else renderLandscape(ctx, d);
}

export function createShareCanvas(d: ShareCardData, layout: ShareLayout = 'landscape'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  renderShareCard(canvas, d, layout);
  return canvas;
}

export function shareCardDataUrl(d: ShareCardData, layout: ShareLayout = 'landscape'): string {
  return createShareCanvas(d, layout).toDataURL('image/png');
}

export function shareCardBlob(d: ShareCardData, layout: ShareLayout = 'landscape'): Promise<Blob | null> {
  return new Promise((resolve) => {
    createShareCanvas(d, layout).toBlob((b) => resolve(b), 'image/png');
  });
}

export async function downloadShareCard(d: ShareCardData, layout: ShareLayout = 'landscape'): Promise<boolean> {
  const blob = await shareCardBlob(d, layout);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vanta_card_${layout}_${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
