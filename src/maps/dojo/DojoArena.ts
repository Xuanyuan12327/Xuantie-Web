import * as THREE from 'three';
import { type MapDef } from '../../config';
import { canvasTexture, noiseDots, disposeArenaGroup, addBox, addCyl, emissiveMat } from '../shared/ArenaBuilder';
import { hazardCycle, type ArenaBase, type Obstacle, type HazardDef } from '../shared/ArenaTypes';
import { softColumnTexture, tacticalRingTexture } from '../shared/HazardArt';
import { ArenaEnvironmentImpl } from '../../art/vegetation/VegetationRegistry';
import { DecalLibrary } from '../../art/materials/DecalLibrary';
import { bakeMaterialMaps, fbm, disposeBakedMaps } from '../../art/materials/TextureBaker';
import { getArtQuality } from '../../art/ArtDirector';
import { clearCanopyCaches } from '../../art/vegetation/PixelCanopy';

/* ============================================================
 *  MAP 4 : SAKURA DOJO  (低对比木地板/榻榻米 + 调暗障子 + 樱树落瓣 + 石灯笼 + 竹林 + 演武鼓阵 + 地火机关四态)
 *  亮度口径：地面 0.12–0.24，建筑 0.16–0.32；中央不做高对比图案（避免与机关警告环混淆）。
 * ============================================================ */
export function buildDojo(def: MapDef): ArenaBase {
  const group = new THREE.Group();
  const bounds = { type: 'rect' as const, hw: 12.5, hd: 8 };
  const obstacles: Obstacle[] = [];
  const hazards: HazardDef[] = [];
  let id = 0;

  // ---- floor: low-contrast wooden planks + muted tatami border (no central crest medallion) ----
  const floorTex = canvasTexture(1024, 640, (ctx) => {
    const plankH = 32;
    const tones = ['#684326', '#6d4829', '#633f23', '#714b2b', '#6a4527'];
    for (let row = 0; row * plankH < 640; row++) {
      const y = row * plankH;
      ctx.fillStyle = tones[(row * 2 + (row % 3)) % tones.length];
      ctx.fillRect(0, y, 1024, plankH);
      // plank seams (soft)
      ctx.fillStyle = 'rgba(28,14,7,0.42)'; ctx.fillRect(0, y, 1024, 2);
      const joint = ((row * 197) % 420) + 60;
      ctx.fillStyle = 'rgba(26,13,6,0.34)'; ctx.fillRect(joint, y, 3, plankH);
      ctx.fillRect((joint + 512) % 1024, y, 3, plankH);
      // faint wood grain
      ctx.strokeStyle = 'rgba(40,20,10,0.1)'; ctx.lineWidth = 1;
      for (let g = 0; g < 2; g++) {
        ctx.beginPath();
        const gy = y + 9 + g * 12 + (row % 2) * 2;
        for (let x = 0; x <= 1024; x += 64) {
          const yy = gy + Math.sin(x * 0.02 + row * 1.3 + g) * 2;
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(220,170,110,0.05)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= 1024; x += 64) {
        const yy = y + 15 + Math.sin(x * 0.015 + row * 2.1) * 3;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    // fewer, subtler knot marks
    for (let i = 0; i < 5; i++) {
      const kx = 80 + ((i * 233) % 860), ky = 90 + ((i * 151) % 470);
      ctx.strokeStyle = 'rgba(36,16,8,0.26)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(kx, ky, 8, 5, 0.2, 0, 7); ctx.stroke();
    }
    // muted tatami border frame (narrower band, lower contrast)
    const B = 56;
    const drawTatamiBand = (x: number, y: number, w: number, h: number): void => {
      ctx.fillStyle = '#9a8a5c'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(92,80,44,0.3)'; ctx.lineWidth = 1;
      if (w >= h) {
        for (let yy = y + 3; yy < y + h; yy += 4) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
      } else {
        for (let xx = x + 3; xx < x + w; xx += 4) { ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx, y + h); ctx.stroke(); }
      }
      ctx.fillStyle = '#2b4236';
      if (w >= h) { ctx.fillRect(x, y, w, 6); ctx.fillRect(x, y + h - 6, w, 6); }
      else { ctx.fillRect(x, y, 6, h); ctx.fillRect(x + w - 6, y, 6, h); }
      ctx.fillStyle = '#2b4236';
      if (w >= h) { for (let xx = x + 128; xx < x + w; xx += 128) ctx.fillRect(xx, y, 4, h); }
      else { for (let yy = y + 128; yy < y + h; yy += 128) ctx.fillRect(x, yy, w, 4); }
    };
    drawTatamiBand(0, 0, 1024, B);
    drawTatamiBand(0, 640 - B, 1024, B);
    drawTatamiBand(0, B, B, 640 - B * 2);
    drawTatamiBand(1024 - B, B, B, 640 - B * 2);
    // inner wood frame line
    ctx.strokeStyle = 'rgba(30,14,8,0.55)'; ctx.lineWidth = 4;
    ctx.strokeRect(B, B, 1024 - B * 2, 640 - B * 2);
    // subtle carved inlay ring where the central dais meets the floor (low contrast, lets the hazard rings read clearly)
    const cx = 512, cy = 320;
    ctx.strokeStyle = 'rgba(48,28,14,0.34)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, cy, 100, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(196,160,100,0.16)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 106, 0, 7); ctx.stroke();
    // gentle edge darkening only (no bright center pool)
    const lg = ctx.createRadialGradient(cx, cy, 120, cx, cy, 560);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.7, 'rgba(0,0,0,0.12)'); lg.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, 1024, 640);
    noiseDots(ctx, 1024, 640, 650, 0.07, true);
    noiseDots(ctx, 1024, 640, 600, 0.1);
  });
  const floorBake = bakeMaterialMaps({
    size: 128, normalStrength: 4.6, aoStrength: 2.0,
    color: () => [0, 0, 0],
    height: (u, v) => {
      const bu = 56 / 1024, bv = 56 / 640;
      const inTatami = u < bu || u > 1 - bu || v < bv || v > 1 - bv;
      if (inTatami) {
        const horiz = v < bv || v > 1 - bv;
        const t = horiz ? v * 170 : u * 170;
        const weave = 0.5 + 0.5 * Math.sin(t * Math.PI * 2);
        return 0.56 + weave * 0.18 + fbm(u, v, 16, 5, 2) * 0.05;
      }
      const row = Math.floor(v * 20);
      const fv = v * 20 - row;
      const seam = Math.min(fv, 1 - fv);
      let h = 0.6;
      if (seam < 0.07) h -= 0.26 * (1 - seam / 0.07);
      const jx = ((row * 197) % 420 + 60) / 1024;
      const du = Math.min(Math.abs(u - jx), Math.abs(u - ((jx + 0.5) % 1)));
      if (du < 0.004) h -= 0.2;
      const grain = fbm(u, (v * 4) % 1, 16, 3 + row, 3) - 0.5;
      h += grain * 0.18 + (fbm(u, v, 8, 11, 2) - 0.5) * 0.08;
      return Math.max(0.05, Math.min(1, h));
    },
    roughness: (u, v) => {
      const bu = 56 / 1024, bv = 56 / 640;
      const inTatami = u < bu || u > 1 - bu || v < bv || v > 1 - bv;
      if (inTatami) return 0.8;
      const row = Math.floor(v * 20);
      const grain = fbm(u, (v * 4) % 1, 16, 3 + row, 3) - 0.5;
      return 0.52 + grain * 0.2;
    },
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex, roughness: 1.0, metalness: 0.06, color: 0xe8e2d8,
    normalMap: floorBake.normalMap, normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: floorBake.roughnessMap, aoMap: floorBake.aoMap, aoMapIntensity: 0.7,
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(25, 0.6, 16), floorMat);
  floor.position.y = -0.3; floor.receiveShadow = true; group.add(floor);

  // ---- boundary: wooden railings, shoji walls (dimmed + heavier lattice), pillars, beams ----
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x34200f, roughness: 0.66, metalness: 0.08 });
  const woodMid = new THREE.MeshStandardMaterial({ color: 0x50301c, roughness: 0.62, metalness: 0.08 });
  const woodRed = new THREE.MeshStandardMaterial({ color: 0x5e2719, roughness: 0.6, metalness: 0.08 });
  const shojiTexLong = canvasTexture(512, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#b09a76'); g.addColorStop(1, '#8f7b5c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 128);
    // heavier, denser wooden lattice
    ctx.strokeStyle = '#2f1c10'; ctx.lineWidth = 6;
    for (let x = 0; x <= 512; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke(); }
    for (let y = 0; y <= 128; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
    ctx.lineWidth = 12; ctx.strokeRect(0, 0, 512, 128);
    ctx.fillStyle = '#2f1c10'; ctx.fillRect(0, 112, 512, 16);
  });
  shojiTexLong.wrapS = THREE.RepeatWrapping;
  const shojiLongMat = new THREE.MeshStandardMaterial({ map: shojiTexLong, emissiveMap: shojiTexLong, emissive: new THREE.Color(0xffc98a), emissiveIntensity: 0.11, roughness: 0.76, metalness: 0.04, side: THREE.DoubleSide, color: 0xc4b8a4 });
  const mkShojiWall = (x: number, z: number, w: number, d: number, ry: number, rep: number): void => {
    const m = shojiLongMat.clone();
    m.map = shojiTexLong.clone(); m.map.repeat.set(rep, 1); m.map.needsUpdate = true;
    m.emissiveMap = m.map;
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, 2.1, d), m);
    p.position.set(x, 1.45, z);
    p.rotation.y = ry;
    p.castShadow = true;
    group.add(p);
  };
  mkShojiWall(0, -8.4, 25.4, 0.22, 0, 5);
  mkShojiWall(0, 8.4, 25.4, 0.22, 0, 5);
  mkShojiWall(-12.9, 0, 16.4, 0.22, Math.PI / 2, 3);
  mkShojiWall(12.9, 0, 16.4, 0.22, Math.PI / 2, 3);
  // wall base + top beams (dark wood) + tiled roof lip
  const roofLipMat = new THREE.MeshStandardMaterial({ color: 0x211819, roughness: 0.82 });
  for (const [w, d, x, z] of [[25.8, 0.34, 0, -8.4], [25.8, 0.34, 0, 8.4], [0.34, 16.8, -12.9, 0], [0.34, 16.8, 12.9, 0]] as [number, number, number, number][]) {
    addBox(group, w, 0.42, d, woodDark, x, 0.21, z);
    addBox(group, w + 0.12, 0.3, d + 0.12, woodDark, x, 2.7, z);
    addBox(group, w + 0.7, 0.16, d + 0.7, roofLipMat, x, 2.94, z);
  }
  // pillars
  for (let i = -3; i <= 3; i++) {
    const px = i * 4.25;
    addBox(group, 0.34, 3.0, 0.34, woodRed, px, 1.5, -8.3);
    addBox(group, 0.34, 2.9, 0.34, woodRed, px, 1.45, 8.3);
  }
  for (const pz of [-5.4, 0, 5.4]) {
    addBox(group, 0.34, 3.0, 0.34, woodRed, -12.8, 1.5, pz);
    addBox(group, 0.34, 3.0, 0.34, woodRed, 12.8, 1.5, pz);
  }
  // wooden railing + rope fence along walkable boundary
  const railPosts: [number, number][] = [];
  for (let i = -5; i <= 5; i++) { railPosts.push([i * 2.4, -8.0]); railPosts.push([i * 2.4, 8.0]); }
  for (let i = -3; i <= 3; i++) { railPosts.push([-12.2, i * 2.15]); railPosts.push([12.2, i * 2.15]); }
  for (const [rx, rz] of railPosts) addBox(group, 0.16, 0.95, 0.16, woodDark, rx, 0.475, rz);
  for (const z of [-8.0, 8.0]) {
    addBox(group, 24.4, 0.1, 0.12, woodMid, 0, 0.88, z);
    addBox(group, 24.4, 0.08, 0.1, woodMid, 0, 0.5, z);
  }
  for (const x of [-12.2, 12.2]) {
    addBox(group, 0.12, 0.1, 13.0, woodMid, x, 0.88, 0);
    addBox(group, 0.1, 0.08, 13.0, woodMid, x, 0.5, 0);
  }
  // shimenawa rope with shide (white paper streamers)
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb8a67c, roughness: 0.86, metalness: 0.02 });
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, emissive: new THREE.Color(0xfff6e6), emissiveIntensity: 0.16, roughness: 0.82, side: THREE.DoubleSide });
  const paperSway: THREE.Mesh[] = [];
  for (const rz of [-8.05, 8.05]) {
    addCyl(group, 0.07, 0.07, 9.6, 8, ropeMat, 0, 2.28, rz, 0, 0, Math.PI / 2);
    for (let i = 0; i < 5; i++) {
      const sx = -4 + i * 2;
      for (let k = 0; k < 3; k++) {
        const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.26), paperMat);
        paper.position.set(sx + (k % 2 ? 0.08 : -0.04), 2.02 - k * 0.2, rz + (rz < 0 ? 0.04 : -0.04));
        paper.rotation.y = rz < 0 ? 0 : Math.PI;
        group.add(paper);
        paperSway.push(paper);
      }
    }
  }

  // ---- stone lanterns (dimmed warm local lights) ----
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x66686a, roughness: 0.9, metalness: 0.05, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x484a4c, roughness: 0.92, metalness: 0.05, flatShading: true });
  const lanternGlowMat = emissiveMat(0xffb45c, 1.0, 0.5);
  const lanternLights: THREE.PointLight[] = [];
  const mkLantern = (x: number, z: number): void => {
    const g = new THREE.Group();
    addBox(g, 0.72, 0.2, 0.72, stoneDark, 0, 0.1, 0);
    addCyl(g, 0.14, 0.18, 0.78, 6, stoneMat, 0, 0.6, 0);
    addBox(g, 0.58, 0.1, 0.58, stoneMat, 0, 1.04, 0);
    addBox(g, 0.46, 0.42, 0.46, lanternGlowMat, 0, 1.32, 0, false);
    for (const [fx, fz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) addBox(g, 0.07, 0.48, 0.07, stoneDark, fx, 1.32, fz);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.36, 4), stoneDark);
    roof.position.y = 1.74; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), stoneMat);
    knob.position.y = 1.98; g.add(knob);
    const l = new THREE.PointLight(0xffb35c, 5.2, 11, 2);
    l.position.set(0, 1.5, 0);
    g.add(l);
    lanternLights.push(l);
    g.position.set(x, 0, z);
    group.add(g);
  };
  mkLantern(-11.9, -7.55); mkLantern(0, -7.62); mkLantern(11.9, -7.55);
  mkLantern(-11.9, 7.55); mkLantern(0, 7.62); mkLantern(11.9, 7.55);

  // ---- bamboo clusters (outside side walls) ----
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x467f3a, roughness: 0.62, metalness: 0.05 });
  const bambooMat2 = new THREE.MeshStandardMaterial({ color: 0x386a31, roughness: 0.64, metalness: 0.05 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5a9e46, roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide });
  const bambooGroups: { g: THREE.Group; ph: number }[] = [];
  const mkBamboo = (x: number, z: number, seed: number): void => {
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const bx = (((i * 37 + seed * 13) % 11) / 10 - 0.5) * 1.1;
      const bz = (((i * 53 + seed * 7) % 9) / 8 - 0.5) * 0.9;
      const h = 4.6 + (((i * 29 + seed * 17) % 24) / 10);
      const leanX = (((i * 11 + seed) % 10) / 100 - 0.045), leanZ = (((i * 7 + seed * 3) % 10) / 100 - 0.045);
      addCyl(g, 0.055, 0.07, h, 6, i % 2 ? bambooMat : bambooMat2, bx, h / 2, bz, leanX, 0, leanZ, false);
      for (let k = 1; k < 4; k++) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 6), bambooMat2);
        ring.position.set(bx + leanZ * (k * h / 4) * 0.3, (k * h) / 4, bz); g.add(ring);
      }
      for (let k = 0; k < 3; k++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.8, 4), leafMat);
        leaf.position.set(bx + (((i + k * 3) % 5) / 5 - 0.5) * 0.5, h - 0.3 - k * 0.4, bz + (((i * 2 + k) % 5) / 5 - 0.5) * 0.4);
        leaf.rotation.set(Math.PI / 2 + (((i + k) % 5) / 5 - 0.5) * 0.8, (i * 1.3 + k * 0.7) % 6, ((i * 3 + k) % 5) / 5 - 0.5);
        leaf.castShadow = true;
        g.add(leaf);
      }
    }
    g.position.set(x, 0, z);
    group.add(g);
    bambooGroups.push({ g, ph: seed * 1.7 });
  };
  mkBamboo(-14.6, -4.6, 1); mkBamboo(-14.6, 4.6, 2); mkBamboo(14.6, -4.6, 3); mkBamboo(14.6, 4.6, 4);
  mkBamboo(-12.6, -10.6, 5); mkBamboo(12.6, -10.6, 6);

  // ---- hazards ----
  // 演武鼓阵: central node r=2.2 base (world 3.52) — dais + taiko drum + rotating rings + warm core
  {
    const h: HazardDef = { id: id++, kind: 'node', x: 0, z: 0, r: 2.2, hw: 0, hd: 0, period: 0, offset: 0, label: '演武鼓阵' };
    const daisMat = new THREE.MeshStandardMaterial({ color: 0x3f2614, roughness: 0.56, metalness: 0.1 });
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.48, 0.14, 40), daisMat);
    dais.position.set(0, 0.07, 0); dais.receiveShadow = true; group.add(dais);
    // crisp wooden rim ring (non-emissive)
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x24130a, roughness: 0.6, metalness: 0.12 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.36, 0.06, 7, 40), rimMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.14; group.add(rim);
    const dojoRingTex = tacticalRingTexture('dojo');
    // understated carved gold perimeter seam (no cluttered pink/gold floor rings)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xd4a454, map: dojoRingTex, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.16, 0); group.add(ring);
    const ring2Mat = new THREE.MeshBasicMaterial({ color: 0xeab554, map: dojoRingTex, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring2 = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0), ring2Mat);
    ring2.rotation.x = -Math.PI / 2; ring2.position.set(0, 0.17, 0); ring2.visible = false; group.add(ring2);
    const progMat = new THREE.MeshBasicMaterial({ color: 0xe8c47a, transparent: true, opacity: 0.2, side: THREE.DoubleSide });
    const prog = new THREE.Mesh(new THREE.RingGeometry(1.72, 1.76, 44, 1, 0.2, Math.PI * 1.15), progMat);
    prog.rotation.x = -Math.PI / 2; prog.position.set(0, 0.162, 0); group.add(prog);
    // taiko drum on wooden stand
    const drum = new THREE.Group();
    const drumBodyMat = new THREE.MeshStandardMaterial({ color: 0x8c2a26, roughness: 0.52, metalness: 0.14 });
    const drumHeadMat = new THREE.MeshStandardMaterial({ color: 0xd6c198, emissive: new THREE.Color(0xffc98a), emissiveIntensity: 0.14, roughness: 0.62 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xc39a48, metalness: 0.82, roughness: 0.34 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.9, 20), drumBodyMat);
    body.rotation.x = Math.PI / 2; body.position.y = 1.28; body.castShadow = true; drum.add(body);
    for (const hz of [-0.46, 0.46]) {
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.06, 20), drumHeadMat);
      head.rotation.x = Math.PI / 2; head.position.set(0, 1.28, hz); drum.add(head);
      const dr = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.06, 7, 24), goldMat);
      dr.position.set(0, 1.28, hz * 1.03); drum.add(dr);
    }
    // studs around body (instanced to keep draw calls low)
    const studGeo = new THREE.SphereGeometry(0.045, 6, 5);
    const studs = new THREE.InstancedMesh(studGeo, goldMat, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      for (let s = 0; s < 2; s++) {
        dummy.position.set(Math.cos(a) * 0.88, 1.28 + Math.sin(a) * 0.88, s === 0 ? 0.36 : -0.36);
        dummy.updateMatrix();
        studs.setMatrixAt(i * 2 + s, dummy.matrix);
      }
    }
    studs.instanceMatrix.needsUpdate = true;
    drum.add(studs);
    // stand
    addBox(drum, 0.98, 0.1, 0.74, woodDark, 0, 0.42, 0);
    addBox(drum, 0.14, 0.5, 0.14, woodDark, -0.4, 0.62, 0.25);
    addBox(drum, 0.14, 0.5, 0.14, woodDark, 0.4, 0.62, 0.25);
    addBox(drum, 0.14, 0.5, 0.14, woodDark, -0.4, 0.62, -0.25);
    addBox(drum, 0.14, 0.5, 0.14, woodDark, 0.4, 0.62, -0.25);
    drum.position.y = 0.06;
    group.add(drum);
    // floating sakura energy core above drum (dimmed)
    const crystalMat = emissiveMat(0xff9ec8, 0.92, 0.3);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), crystalMat);
    crystal.position.set(0, 2.68, 0); crystal.castShadow = true; group.add(crystal);
    const light = new THREE.PointLight(0xffa8c8, 3.6, 10, 2); light.position.set(0, 1.9, 0); group.add(light);
    h.v = { ring, ring2, ringMat, ring2Mat, prog, progMat, crystal, crystalMat, light };
    hazards.push(h);
  }

  // 地火机关 (vent): ancient dark-bronze octagonal sunken hearth, r=2.05 base -> 4-state cycle
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x26201c, metalness: 0.72, roughness: 0.48 });
  const pitMat = new THREE.MeshStandardMaterial({ color: 0x15100e, roughness: 0.88, metalness: 0.18 });
  const dojoVentTex = tacticalRingTexture('dojo');
  const dojoColTex = softColumnTexture();
  const emberIdle = new THREE.Color(0x220c06);
  const emberDim = new THREE.Color(0x3a1409);
  const emberWarn = new THREE.Color(0xd86824);
  const emberActive = new THREE.Color(0xffb868);
  const ventBurst = new Map<HazardDef, number>();
  const fireVents: HazardDef[] = [];
  const mkFireVent = (x: number, z: number, offset: number): void => {
    const r = 2.05;
    const h: HazardDef = { id: id++, kind: 'vent', x, z, r, hw: 0, hd: 0, period: 5.0, offset, label: '地火机关' };
    // flush octagonal carved stone & cast-bronze sunken temple hearth
    const stoneRing = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.0, r * 1.08, 0.08, 8), stoneDark);
    stoneRing.position.set(x, 0.04, z); stoneRing.receiveShadow = true; group.add(stoneRing);
    const bronzeRim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.92, 0.075, 7, 8), ironMat);
    bronzeRim.rotation.x = Math.PI / 2; bronzeRim.rotation.z = Math.PI / 8; bronzeRim.position.set(x, 0.09, z); group.add(bronzeRim);
    const pit = new THREE.Mesh(new THREE.CircleGeometry(r * 0.82, 24), pitMat);
    pit.rotation.x = -Math.PI / 2; pit.position.set(x, 0.085, z); group.add(pit);
    // dark ash & charcoal bed that kindles beneath the grate during warn
    const emberMat = new THREE.MeshBasicMaterial({ color: 0x220c06 });
    const embers = new THREE.Mesh(new THREE.CircleGeometry(r * 0.64, 24), emberMat);
    embers.rotation.x = -Math.PI / 2; embers.position.set(x, 0.09, z); group.add(embers);
    // flush forged bronze lattice grille (4 intersecting bars)
    for (let i = 0; i < 4; i++) {
      const bar = addBox(group, r * 1.66, 0.035, 0.085, ironMat, x, 0.11, z, false);
      bar.rotation.y = (i * Math.PI) / 4;
    }
    // subtle perimeter heat seam (invisible at idle, illuminates on warn/active)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xd98042, map: dojoVentTex, transparent: true, opacity: 0.03, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.02, r * 2.02), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.125, z); group.add(ring);
    const warnRingMat = new THREE.MeshBasicMaterial({ color: 0xffca70, map: dojoVentTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const warnRing = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.24, r * 2.24), warnRingMat);
    warnRing.rotation.x = -Math.PI / 2; warnRing.position.set(x, 0.195, z); warnRing.visible = false; group.add(warnRing);
    const colMat = new THREE.MeshBasicMaterial({ color: 0xff8a3a, map: dojoColTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.46, r * 0.68, 5.0, 18, 1, true), colMat);
    col.position.set(x, 2.5, z); group.add(col);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0, map: dojoColTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 5.0, 12, 1, true), coreMat);
    core.position.set(x, 2.5, z); group.add(core);
    const light = new THREE.PointLight(0xff8a3a, 0, 12, 2); light.position.set(x, 1.4, z); group.add(light);
    h.v = { ringMat, ring, warnRingMat, warnRing, col, colMat, core, coreMat, light, emberMat };
    hazards.push(h);
    fireVents.push(h);
  };
  mkFireVent(-2.7, -3.5, 0);
  mkFireVent(3.3, 2.9, 2.5);

  // 演武木箱: 4 breakable wooden supply crates (asymmetric cover; 4 damage stages)
  const woodCrateTex = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#74492a'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(40,20,10,0.42)'; ctx.lineWidth = 2;
    for (let y = 0; y <= 128; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke(); }
    for (let i = 0; i < 20; i++) {
      ctx.strokeStyle = 'rgba(40,20,10,0.16)'; ctx.lineWidth = 1;
      const y = ((i * 37) % 128);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y + (((i * 13) % 7) - 3)); ctx.stroke();
    }
  });
  const crateWood = new THREE.MeshStandardMaterial({ map: woodCrateTex, roughness: 0.7, metalness: 0.06 });
  const crateFrame = new THREE.MeshStandardMaterial({ color: 0x36210f, roughness: 0.68, metalness: 0.08 });
  const crateIron = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.8, roughness: 0.42 });
  const crateMark = new THREE.MeshStandardMaterial({ color: 0xb03434, roughness: 0.62, metalness: 0.1 });
  const crateLabel = new THREE.MeshStandardMaterial({ color: 0xe2d2b4, roughness: 0.72 });
  const crackTex = canvasTexture(128, 128, (ctx) => {
    ctx.clearRect(0, 0, 128, 128);
    ctx.lineCap = 'round';
    const crack = (x: number, y: number, len: number, ang: number, depth: number): void => {
      let px = x, py = y;
      for (let i = 0; i < len; i++) {
        const step = 7 + ((i * 13 + depth * 5) % 9);
        ang += (((i * 7 + depth) % 9) / 9 - 0.5) * 0.9;
        const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
        ctx.strokeStyle = 'rgba(18,8,4,0.88)'; ctx.lineWidth = Math.max(1, 4.4 - depth * 1.2);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
        ctx.strokeStyle = 'rgba(230,190,130,0.24)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + 1, py + 1); ctx.lineTo(nx + 1, ny + 1); ctx.stroke();
        px = nx; py = ny;
        if (depth < 2 && i % 3 === 1) crack(px, py, Math.max(2, len * 0.45), ang + (depth % 2 ? 0.8 : -0.8), depth + 1);
      }
    };
    crack(16, 112, 5, -0.85, 0);
    crack(112, 30, 5, 2.4, 0);
    crack(46, 8, 4, 1.15, 1);
    crack(88, 120, 4, -1.7, 1);
  });
  const crackMatProto = new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const scorchMat = new THREE.MeshBasicMaterial({ color: 0x120804, transparent: true, opacity: 0.42, depthWrite: false });
  const splinterMat = new THREE.MeshStandardMaterial({ color: 0x3a2210, roughness: 0.78, metalness: 0.04 });
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x0a0503 });
  const crateStages: { o: Obstacle; scorch: THREE.Mesh[]; debris: THREE.Mesh[]; hole: THREE.Mesh }[] = [];
  const mkWoodCrate = (x: number, z: number): void => {
    const g = new THREE.Group();
    addBox(g, 1.56, 1.48, 1.56, crateWood, 0, 0.76, 0);
    for (const [ex, ez] of [[-0.74, -0.74], [0.74, -0.74], [-0.74, 0.74], [0.74, 0.74]]) addBox(g, 0.16, 1.56, 0.16, crateFrame, ex, 0.78, ez);
    addBox(g, 1.7, 0.16, 1.7, crateFrame, 0, 1.54, 0);
    addBox(g, 1.7, 0.16, 1.7, crateFrame, 0, 0.08, 0);
    const d1 = addBox(g, 1.9, 0.12, 0.08, crateFrame, 0, 0.8, 0.8); d1.rotation.z = 0.75;
    const d2 = addBox(g, 1.9, 0.12, 0.08, crateFrame, 0, 0.8, -0.8); d2.rotation.z = -0.75;
    addBox(g, 1.62, 0.1, 1.62, crateIron, 0, 1.12, 0, false);
    addBox(g, 1.62, 0.1, 1.62, crateIron, 0, 0.42, 0, false);
    addBox(g, 0.42, 0.42, 0.06, crateMark, 0, 0.8, 0.79, false);
    addBox(g, 0.26, 0.26, 0.07, crateLabel, 0, 0.8, 0.8, false);
    // stage 1+: scorch/splinter overlays on three faces
    const scorch: THREE.Mesh[] = [];
    const scDefs: Array<[number, number, number, number, number]> = [
      [0.72, 0.6, 0, 0.786, 0], [0.66, 0.58, 0.786, 0, Math.PI / 2], [0.68, 0.52, 0, -0.786, Math.PI],
    ];
    for (const [w, hh, px, pz, ry] of scDefs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), scorchMat);
      m.position.set(px, ry === 0 || ry === Math.PI ? 1.2 : 1.0, pz);
      if (ry === 0) m.position.z += 0.004; else if (ry === Math.PI) m.position.z -= 0.004; else m.position.x += 0.004;
      m.rotation.y = ry;
      m.visible = false;
      g.add(m);
      scorch.push(m);
    }
    // stage 2+: crack overlays (registered in dmgFx.sideMats so battle drives their opacity [0,.62,.86,1])
    const crackMats: THREE.MeshBasicMaterial[] = [];
    const mkCrack = (px: number, pz: number, rotY: number): void => {
      const mat = crackMatProto.clone();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 1.48), mat);
      m.position.set(px, 0.78, pz);
      m.rotation.y = rotY;
      g.add(m);
      crackMats.push(mat);
    };
    mkCrack(0, 0.804, 0); mkCrack(0, -0.804, Math.PI); mkCrack(0.804, 0, Math.PI / 2); mkCrack(-0.804, 0, -Math.PI / 2);
    // stage 3: smashed top hole + splinters
    const hole = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.06, 1.46), holeMat);
    hole.position.set(0, 1.63, 0); hole.visible = false; g.add(hole);
    const debris: THREE.Mesh[] = [];
    for (const [bx, bz, bw, bd, ry] of [[0.95, 0.55, 0.62, 0.14, 0.5], [-0.9, -0.62, 0.5, 0.12, -0.8], [0.25, -1.02, 0.46, 0.12, 0.15]] as [number, number, number, number, number][]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.07, bd), splinterMat);
      d.position.set(bx, 0.075, bz);
      d.rotation.y = ry;
      d.visible = false;
      g.add(d);
      debris.push(d);
    }
    g.position.set(x, 0, z); group.add(g);
    const o: Obstacle = { id: id++, x, z, hw: 0.9, hd: 0.9, hp: 40, maxHp: 40, breakable: true, alive: true, mesh: g, baseY: 0, dmgFx: { sideMats: crackMats, stage: -1 } };
    obstacles.push(o);
    crateStages.push({ o, scorch, debris, hole });
  };
  mkWoodCrate(-3.75, 4.0625);
  mkWoodCrate(-9.375, 2.125);
  mkWoodCrate(4.375, -3.4375);
  mkWoodCrate(-2.1875, -6.5625);

  // distant backdrop: night sky gradient + moon disc + far pagoda silhouette
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(60, 20, 12),
    new THREE.MeshBasicMaterial({ color: 0x190f1c, side: THREE.BackSide, fog: false }),
  );
  skyDome.position.y = 6;
  group.add(skyDome);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(4.0, 28), new THREE.MeshBasicMaterial({ color: 0xe8dcc4, fog: false }));
  moon.position.set(-16, 22, -44);
  moon.lookAt(0, 2, 0);
  group.add(moon);
  const farMat = new THREE.MeshStandardMaterial({ color: 0x20121c, roughness: 0.9, metalness: 0.02 });
  const eaveFarMat = new THREE.MeshStandardMaterial({ color: 0x180d16, roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const w = 7 - i * 1.4, h = 2.2;
    addBox(group, w, h, w * 0.6, farMat, 21, 3 + i * 2.5, -24, false);
    addBox(group, w + 1.6, 0.3, w * 0.6 + 1.6, eaveFarMat, 21, 4.2 + i * 2.5, -24, false);
  }
  addCyl(group, 0.12, 0.2, 3.4, 6, farMat, 21, 13.6, -24, 0, 0, 0, false);

  // ---- art environment: pixel-canopy sakura trees, GPU petals (thinned), litter (bounds-derived), swayables, decals ----
  const q = getArtQuality();
  const detail = q === 'high' ? 'high' : q === 'mid' ? 'mid' : 'low';
  const decals = new DecalLibrary(group, 6);
  const env = new ArenaEnvironmentImpl('dojo', group, { detail, decals, bounds: { hw: 12.5, hd: 8 } });
  env.petals?.setOpacity(0.7);
  for (const bw of bambooGroups) env.addSwayable(bw.g, { axis: 'z', amp: 0.028, freq: 1.25, phase: bw.ph, gust: 0.9 });
  for (let i = 0; i < paperSway.length; i++) env.addSwayable(paperSway[i], { axis: 'x', amp: 0.16, freq: 1.8 + (i % 3) * 0.35, phase: i * 0.7, gust: 1.2 });

  const spawns: [{ x: number; z: number }, { x: number; z: number }] = [{ x: -9.3, z: -1.35 }, { x: 9.3, z: 1.35 }];

  return {
    mapId: 'dojo', def, group, bounds, obstacles, hazards, spawns, environment: env,
    update(time, dt) {
      for (const l of lanternLights) {
        l.intensity = 5.0 + 0.8 * Math.sin(time * 5.2 + l.position.x * 0.3);
      }
      lanternGlowMat.emissiveIntensity = 0.95 + 0.18 * Math.sin(time * 5.2);
      env.update(time, dt);
      for (const h of hazards) {
        if (h.kind === 'vent' && h.v) {
          const c = hazardCycle(h, time);
          const ringMat = h.v.ringMat as THREE.MeshBasicMaterial;
          const ring = h.v.ring as THREE.Mesh;
          const warnRing = h.v.warnRing as THREE.Mesh;
          const wm = h.v.warnRingMat as THREE.MeshBasicMaterial;
          const col = h.v.col as THREE.Mesh;
          const core = h.v.core as THREE.Mesh;
          const colMat = h.v.colMat as THREE.MeshBasicMaterial;
          const coreMat = h.v.coreMat as THREE.MeshBasicMaterial;
          const light = h.v.light as THREE.PointLight;
          const emberMat = h.v.emberMat as THREE.MeshBasicMaterial;
          if (c.state === 'warn') {
            const blink = 0.55 + 0.45 * Math.abs(Math.sin(time * 14));
            ringMat.opacity = 0.26 + 0.34 * c.k * blink;
            ring.scale.setScalar(1);
            warnRing.visible = true;
            const sc = 0.42 + 0.58 * c.k; warnRing.scale.set(sc, sc, 1);
            wm.opacity = (0.2 + 0.5 * c.k) * blink;
            colMat.opacity = 0.04 + 0.06 * c.k;
            coreMat.opacity = 0;
            col.scale.y = 0.3; col.position.y = 2.5 * 0.3;
            core.scale.y = 0.3; core.position.y = 2.5 * 0.3;
            light.intensity = 3.2 * c.k;
            emberMat.color.lerpColors(emberDim, emberWarn, c.k * blink);
          } else if (c.state === 'active') {
            const yk = Math.min(1, c.k * 6);
            ringMat.opacity = 0.62 + 0.14 * Math.sin(time * 24);
            ring.scale.setScalar(1.03);
            warnRing.visible = true; warnRing.scale.set(1, 1, 1); wm.opacity = 0.46 * yk;
            colMat.opacity = 0.28 * yk; coreMat.opacity = 0.42 * yk;
            const sy = 0.9 + 0.2 * Math.sin(time * 36);
            col.scale.y = sy; col.position.y = 2.5 * sy;
            core.scale.y = sy; core.position.y = 2.5 * sy;
            light.intensity = 13 * yk;
            emberMat.color.lerpColors(emberWarn, emberActive, Math.min(1, c.k * 3));
            const last = ventBurst.get(h) ?? -9;
            if (time - last > 0.16) {
              ventBurst.set(h, time);
              env.embers?.emberBurst(h.x, 0.25, h.z, 1, 2.6);
            }
          } else if (c.state === 'recovery') {
            const k = c.k;
            ringMat.opacity = 0.26 + 0.24 * k;
            ring.scale.setScalar(1 + 0.02 * k);
            warnRing.visible = k > 0.02; warnRing.scale.set(1, 1, 1); wm.opacity = 0.46 * k;
            colMat.opacity = 0.28 * k; coreMat.opacity = 0.42 * k * k;
            const sy = 0.92 + 0.3 * (1 - k);
            col.scale.y = sy; col.position.y = 2.5 * sy;
            core.scale.y = sy; core.position.y = 2.5 * sy;
            light.intensity = 10 * k;
            emberMat.color.lerpColors(emberIdle, emberActive, k);
            const last = ventBurst.get(h) ?? -9;
            if (k > 0.55 && time - last > 0.3) {
              ventBurst.set(h, time);
              env.embers?.emberBurst(h.x, 0.25, h.z, 0.5, 2.0);
            }
          } else {
            ringMat.opacity = 0.03;
            ring.scale.setScalar(1);
            warnRing.visible = false; wm.opacity = 0;
            colMat.opacity = 0; coreMat.opacity = 0;
            col.scale.y = 0.3; col.position.y = 0.75;
            core.scale.y = 0.3; core.position.y = 0.75;
            light.intensity = 0;
            emberMat.color.lerpColors(emberIdle, emberDim, 0.35 + 0.35 * Math.sin(time * 1.4 + h.offset));
          }
        } else if (h.kind === 'node' && h.v) {
          const ring = h.v.ring as THREE.Mesh;
          const ring2 = h.v.ring2 as THREE.Mesh;
          const ringMat = h.v.ringMat as THREE.MeshBasicMaterial;
          const ring2Mat = h.v.ring2Mat as THREE.MeshBasicMaterial;
          const prog = h.v.prog as THREE.Mesh;
          const crystal = h.v.crystal as THREE.Object3D;
          const cm = h.v.crystalMat as THREE.MeshStandardMaterial;
          ring.rotation.z = time * 0.45;
          ring2.rotation.z = -time * 0.9;
          prog.rotation.z = -time * 0.6;
          ringMat.opacity = 0.11 + 0.03 * Math.sin(time * 2.2);
          ring2Mat.opacity = 0.0;
          crystal.rotation.y = time * 1.3;
          crystal.position.y = 2.68 + Math.sin(time * 2.2) * 0.12;
          cm.emissiveIntensity = 0.86 + 0.2 * Math.sin(time * 3.2) + 0.08 * Math.sin(time * 15.7);
          (h.v.light as THREE.PointLight).intensity = 3.4 + 1.0 * Math.sin(time * 3.2);
        }
      }
      // crates: 4 damage stages driven by battle's dmgFx.stage
      for (let i = 0; i < crateStages.length; i++) {
        const cs = crateStages[i];
        const st = Math.max(0, cs.o.dmgFx?.stage ?? 0);
        for (let k = 0; k < cs.scorch.length; k++) cs.scorch[k].visible = st >= 1;
        for (let k = 0; k < cs.debris.length; k++) cs.debris[k].visible = st >= 3;
        cs.hole.visible = st >= 3;
      }
    },
    dispose() { env.dispose(); decals.dispose(); disposeArenaGroup(group); disposeBakedMaps(floorBake); floorTex.dispose(); clearCanopyCaches(); },
  };
}
