/**
 * HazardArt：竞技场机关的共享程序化质感贴图。
 * - softColumnTexture()：底部聚光、顶部羽化消散的柔和能量/蒸汽/炎柱贴图，消除生硬截断感；
 * - tacticalRingTexture(style)：按四大地图建筑主题生成的精致刻度/符文预警环贴图，取代刺眼纯色亮环。
 */
import * as THREE from 'three';

export type HazardRingStyle = 'forge' | 'cyber' | 'dojo' | 'deepsea';

const cache = new Map<string, THREE.CanvasTexture>();

function makeTex(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  const hit = cache.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.persistent = true;
  cache.set(key, tex);
  return tex;
}

/** 垂直能量/热焰/水雾光柱贴图（底部集中、中段细腻竖丝、顶部柔和消散） */
export function softColumnTexture(): THREE.CanvasTexture | null {
  return makeTex('col', 64, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.08, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.58)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    // 竖向微流丝，打破均匀塑料感
    ctx.globalCompositeOperation = 'destination-in';
    const sg = ctx.createLinearGradient(0, 0, 64, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0.55)');
    sg.addColorStop(0.18, 'rgba(255,255,255,1)');
    sg.addColorStop(0.36, 'rgba(255,255,255,0.65)');
    sg.addColorStop(0.54, 'rgba(255,255,255,1)');
    sg.addColorStop(0.74, 'rgba(255,255,255,0.6)');
    sg.addColorStop(0.9, 'rgba(255,255,255,0.95)');
    sg.addColorStop(1, 'rgba(255,255,255,0.55)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, 64, 256);
  });
}

/** 分主题战术刻度 / 东方符纹预警圆环贴图（UV 居中于 0.5, 0.5，适用于 PlaneGeometry） */
export function tacticalRingTexture(style: HazardRingStyle): THREE.CanvasTexture | null {
  return makeTex(`ring:${style}`, 256, 256, (ctx) => {
    const cx = 128;
    const cy = 128;
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';

    // 外缘柔光晕圈
    const rg = ctx.createRadialGradient(cx, cy, 86, cx, cy, 126);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.65, 'rgba(255,255,255,0.18)');
    rg.addColorStop(0.84, 'rgba(255,255,255,0.85)');
    rg.addColorStop(0.94, 'rgba(255,255,255,0.28)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, 126, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    if (style === 'forge') {
      // 熔岩工坊：工业警示弧段 + 重型铆点
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a0 = (i * Math.PI) / 2 + 0.14;
        const a1 = ((i + 1) * Math.PI) / 2 - 0.14;
        ctx.beginPath(); ctx.arc(cx, cy, 114, a0, a1); ctx.stroke();
      }
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, 98, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 106, cy + Math.sin(a) * 106, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (style === 'cyber') {
      // 赛博天台：精密分度弧 + 细锐扫描刻度
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 6; i++) {
        const a0 = (i * Math.PI) / 3 + 0.08;
        const a1 = ((i + 1) * Math.PI) / 3 - 0.08;
        ctx.beginPath(); ctx.arc(cx, cy, 115, a0, a1); ctx.stroke();
      }
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const r0 = i % 3 === 0 ? 96 : 104;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112);
        ctx.stroke();
      }
    } else if (style === 'dojo') {
      // 樱花道场：八段八卦断续符环 + 四方菱印
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2 + 0.1;
        const a1 = ((i + 1) * Math.PI) / 4 - 0.1;
        ctx.beginPath(); ctx.arc(cx, cy, 114, a0, a1); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 102, a0 + 0.05, a1 - 0.05); ctx.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 108, cy + Math.sin(a) * 108);
        ctx.rotate(a + Math.PI / 4);
        ctx.fillRect(-4, -4, 8, 8);
        ctx.restore();
      }
    } else {
      // 深海基地：声呐双环 + 24 分度刻度
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(cx, cy, 115, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r0 = i % 6 === 0 ? 94 : 105;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * 114, cy + Math.sin(a) * 114);
        ctx.stroke();
      }
    }
  });
}
