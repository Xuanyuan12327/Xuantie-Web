import * as THREE from 'three';
import { type MapDef } from '../../config';
import { canvasTexture, noiseDots, disposeArenaGroup, addBox, addCyl, emissiveMat } from '../shared/ArenaBuilder';
import { hazardCycle, type ArenaBase, type Obstacle, type HazardDef } from '../shared/ArenaTypes';
import { tacticalRingTexture } from '../shared/HazardArt';
import { ArenaEnvironmentImpl } from '../../art/vegetation/VegetationRegistry';
import { DecalLibrary } from '../../art/materials/DecalLibrary';

/* ============================================================
 *  MAP 3 : CYBER CORE  (高空屋顶 + 湿面金属 + 霓虹降饱和 + 激光栅栏四态 + 中央数据节点)
 *  颜色口径：环境主色青 + 品红（降饱和、降密度）；危险警告改用黄白/红白，与霓虹明确区分。
 * ============================================================ */
export function buildCyber(def: MapDef): ArenaBase {
  const group = new THREE.Group();
  const bounds = { type: 'rect' as const, hw: 13, hd: 8 };
  const obstacles: Obstacle[] = [];
  const hazards: HazardDef[] = [];
  let id = 0;

  // ---- dark wet metal floor with a restrained grid (desaturated) ----
  const gridTex = canvasTexture(1024, 640, (ctx) => {
    ctx.fillStyle = '#241e3e'; ctx.fillRect(0, 0, 1024, 640);
    // metal tiles
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 10; j++) {
        const x = i * 64, y = j * 64;
        ctx.fillStyle = `rgba(${46 + (i * 7 + j * 4) % 20},${38 + (j * 5) % 16},${80 + (i * 9 + j) % 30},0.62)`;
        ctx.fillRect(x + 2, y + 2, 60, 60);
        if ((i + j * 3) % 5 === 0) {
          ctx.fillStyle = 'rgba(168,112,224,0.1)';
          ctx.fillRect(x + 2, y + 2, 60, 60);
        }
      }
    }
    // panel seams
    ctx.strokeStyle = 'rgba(8,6,18,0.72)'; ctx.lineWidth = 3;
    for (let x = 0; x <= 1024; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 640); ctx.stroke(); }
    for (let y = 0; y <= 640; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke(); }
    // circuit grid (thin, low alpha — fewer lines than before)
    ctx.strokeStyle = 'rgba(150,122,242,0.42)'; ctx.lineWidth = 2;
    for (let x = 0; x <= 1024; x += 256) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 640); ctx.stroke(); }
    for (let y = 0; y <= 640; y += 320) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(88,196,224,0.4)'; ctx.lineWidth = 3;
    for (let x = 0; x <= 1024; x += 512) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 640); ctx.stroke(); }
    for (let y = 0; y <= 640; y += 320) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke(); }
    // painted amber-white hazard chevrons near the spawn edges (warning language stays warm)
    ctx.fillStyle = 'rgba(232,210,144,0.26)';
    for (const cx of [70, 954]) {
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(cx - 20, 250 + k * 46); ctx.lineTo(cx + 10, 273 + k * 46); ctx.lineTo(cx - 20, 296 + k * 46);
        ctx.lineTo(cx - 33, 296 + k * 46); ctx.lineTo(cx - 3, 273 + k * 46); ctx.lineTo(cx - 33, 250 + k * 46);
        ctx.closePath(); ctx.fill();
      }
    }
    // boundary warning band along the rim
    ctx.strokeStyle = 'rgba(206,186,124,0.28)'; ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 1008, 624);
    noiseDots(ctx, 1024, 640, 700, 0.12, true);
  });
  const gridEm = canvasTexture(512, 320, (ctx) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 512, 320);
    ctx.strokeStyle = 'rgba(150,104,236,0.66)'; ctx.lineWidth = 1.5;
    for (let x = 0; x <= 512; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 320); ctx.stroke(); }
    for (let y = 0; y <= 320; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(86,208,238,0.72)'; ctx.lineWidth = 2.5;
    for (let x = 0; x <= 512; x += 256) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 320); ctx.stroke(); }
    for (let y = 0; y <= 320; y += 160) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
  });
  const floorMat = new THREE.MeshStandardMaterial({ map: gridTex, emissiveMap: gridEm, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.24, metalness: 0.38, roughness: 0.48, color: 0xd8d4ea });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(26, 0.6, 16), floorMat);
  floor.position.y = -0.3; floor.receiveShadow = true; group.add(floor);

  // ---- rooftop parapet + restrained neon + AC units + antennas + holo barriers ----
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e1840, metalness: 0.72, roughness: 0.38 });
  const wallDark = new THREE.MeshStandardMaterial({ color: 0x140f2c, metalness: 0.7, roughness: 0.42 });
  const pinkMat = emissiveMat(0xd250be, 0.62, 0.46);
  const cyanMat = emissiveMat(0x3cb6d2, 0.56, 0.46);
  const walls: [number, number, number, number][] = [
    [0, -8.3, 26.8, 0.45], [0, 8.3, 26.8, 0.45], [-13.3, 0, 0.45, 16.8], [13.3, 0, 0.45, 16.8],
  ];
  for (const [x, z, w, d] of walls) {
    addBox(group, w, 2.2, d, wallMat, x, 1.1, z);
    addBox(group, w + 0.05, 0.09, d + 0.05, pinkMat, x, 2.22, z, false);
    addBox(group, w + 0.05, 0.06, d + 0.05, cyanMat, x, 0.25, z, false);
    // parapet panel divisions
    const alongX = w > d;
    const len = alongX ? w : d;
    const n = alongX ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + (i + 0.5) * (len / n);
      if (alongX) addBox(group, 0.22, 1.9, 0.56, wallDark, x + t, 1.05, z);
      else addBox(group, 0.56, 1.9, 0.22, wallDark, x, 1.05, z + t);
    }
  }
  // AC units sitting on top of the walls / corners (with rotating fans)
  const fanMat = new THREE.MeshStandardMaterial({ color: 0x221c3a, metalness: 0.7, roughness: 0.44 });
  const fans: THREE.Object3D[] = [];
  const mkAC = (x: number, y: number, z: number, ry: number): void => {
    const g = new THREE.Group();
    addBox(g, 1.5, 0.85, 1.0, wallDark, 0, 0.43, 0);
    addBox(g, 1.56, 0.1, 1.06, wallMat, 0, 0.88, 0);
    // slats
    for (let i = 0; i < 4; i++) addBox(g, 1.2, 0.05, 0.06, wallMat, 0, 0.2 + i * 0.13, 0.52, false);
    // fan
    const fan = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12), fanMat); hub.rotation.x = Math.PI / 2; fan.add(hub);
    for (let i = 0; i < 4; i++) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.06), cyanMat);
      bl.position.set(Math.cos((i / 4) * Math.PI * 2) * 0.14, Math.sin((i / 4) * Math.PI * 2) * 0.14, 0);
      bl.rotation.z = (i / 4) * Math.PI * 2;
      fan.add(bl);
    }
    fan.position.set(0.35, 0.45, 0.5);
    g.add(fan);
    fans.push(fan);
    const grille = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 18), wallMat);
    grille.position.set(0.35, 0.45, 0.56); g.add(grille);
    // status light
    addBox(g, 0.1, 0.06, 0.04, pinkMat, -0.55, 0.62, 0.53, false);
    const pipe = addCyl(g, 0.07, 0.07, 0.9, 8, wallMat, -0.7, 0.75, 0, 0, 0, Math.PI / 2);
    void pipe;
    g.position.set(x, y, z);
    g.rotation.y = ry;
    group.add(g);
  };
  mkAC(-11.2, 2.45, -8.3, 0); mkAC(11.2, 2.45, -8.3, 0);
  mkAC(-3.6, 2.45, -8.3, 0); mkAC(3.6, 2.45, 8.3, Math.PI);
  mkAC(11.0, 2.45, 8.3, Math.PI);

  // cable bundles snaking along the floor near the edges
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x1a1630, metalness: 0.4, roughness: 0.6 });
  const cableGlowMat = new THREE.MeshBasicMaterial({ color: 0x3fb4cc, transparent: true, opacity: 0.36 });
  const mkCable = (x0: number, z0: number, x1: number, z1: number, sag: number, mat: THREE.Material): void => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x0, 0.06, z0),
      new THREE.Vector3((x0 + x1) / 2, 0.06 + sag, (z0 + z1) / 2),
      new THREE.Vector3(x1, 0.06, z1),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.06, 5, false), mat);
    tube.castShadow = false;
    group.add(tube);
  };
  mkCable(-12.6, -7.6, -6.8, -7.7, 0.12, cableMat);
  mkCable(-12.6, -7.5, -11.6, -2.2, 0.1, cableMat);
  mkCable(12.6, 7.6, 6.8, 7.7, 0.12, cableMat);
  mkCable(12.6, 7.5, 11.6, 2.2, 0.1, cableMat);
  mkCable(-12.4, 7.6, -7.2, 7.6, 0.1, cableGlowMat);
  mkCable(12.4, -7.6, 7.0, -7.6, 0.1, cableGlowMat);

  // antennas with blinking tips (warm red beacon, kept restrained)
  const blinkMat = emissiveMat(0xd85a62, 1.0, 0.42);
  const mkAntenna = (x: number, z: number, h: number): void => {
    addCyl(group, 0.05, 0.09, h, 6, wallMat, x, h / 2 + 2.0, z);
    for (let i = 0; i < 3; i++) addBox(group, 0.5 - i * 0.12, 0.05, 0.05, wallMat, x, h * (0.55 + i * 0.14) + 2.0, z);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), blinkMat);
    tip.position.set(x, h + 2.05, z); group.add(tip);
  };
  mkAntenna(-14.7, -9.7, 4.6); mkAntenna(14.7, -9.7, 5.4); mkAntenna(-14.7, 9.7, 5.0); mkAntenna(14.7, 9.7, 4.4);
  mkAntenna(12.9, -8.0, 3.2); mkAntenna(-12.9, 8.0, 3.6);

  // holo barriers (translucent additive panels along back wall top — dimmer, fewer)
  const holoBarrierTex = canvasTexture(256, 128, (ctx) => {
    ctx.clearRect(0, 0, 256, 128);
    const g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, 'rgba(70,190,220,0.34)'); g.addColorStop(0.5, 'rgba(140,90,200,0.16)'); g.addColorStop(1, 'rgba(200,90,180,0.05)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    for (let y = 0; y < 128; y += 6) ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = 'rgba(150,230,245,0.55)';
    for (let x = 8; x < 256; x += 32) ctx.fillRect(x, 8, 2, 112);
    ctx.fillRect(0, 6, 256, 3);
  }, true);
  const holoBarrierMat = new THREE.MeshBasicMaterial({ map: holoBarrierTex, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const barriers: THREE.Mesh[] = [];
  const barrierBaseX: number[] = [];
  for (const [bx, bz, ry, bw] of [[-6.5, -8.5, 0, 6.2], [6.5, -8.5, 0, 6.2], [-13.5, 3.8, Math.PI / 2, 5.4], [13.5, -3.8, Math.PI / 2, 5.4]] as [number, number, number, number][]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(bw, 2.4), holoBarrierMat);
    p.position.set(bx, 3.75, bz);
    p.rotation.y = ry;
    group.add(p);
    barriers.push(p);
    barrierBaseX.push(bx);
    // small emitters
    for (const s of [-bw / 2, bw / 2]) {
      const ex = ry === 0 ? bx + s : bx;
      const ez = ry === 0 ? bz : bz + s;
      addBox(group, 0.16, 2.6, 0.16, wallDark, ex, 3.7, ez);
      addBox(group, 0.12, 0.2, 0.12, cyanMat, ex, 5.02, ez, false);
    }
  }

  // corner towers (decor, outside bounds)
  for (const [sx, sz] of [[-14.8, -9.8], [14.8, -9.8], [-14.8, 9.8], [14.8, 9.8]]) {
    const tw = new THREE.Group();
    addBox(tw, 2.2, 10, 2.2, wallMat, 0, 5, 0);
    addBox(tw, 2.3, 0.16, 2.3, cyanMat, 0, 5.5, 0, false);
    addBox(tw, 2.3, 0.16, 2.3, pinkMat, 0, 7.2, 0, false);
    addBox(tw, 2.3, 0.16, 2.3, cyanMat, 0, 8.8, 0, false);
    addBox(tw, 0.5, 2.4, 0.5, wallDark, 0, 11.2, 0);
    tw.position.set(sx, 0, sz); group.add(tw);
  }

  // ---- distant skyline with window lights (darker, less saturated) ----
  const skyTex = canvasTexture(128, 256, (ctx) => {
    ctx.fillStyle = '#0a0718'; ctx.fillRect(0, 0, 128, 256);
    for (let y = 8; y < 250; y += 14) {
      for (let x = 8; x < 122; x += 12) {
        if (Math.random() < 0.2) {
          const c = Math.random() < 0.4 ? 'rgba(110,190,215,0.6)' : Math.random() < 0.6 ? 'rgba(200,110,180,0.55)' : 'rgba(220,200,160,0.55)';
          ctx.fillStyle = c;
          ctx.fillRect(x, y, 6, 8);
        } else {
          ctx.fillStyle = 'rgba(24,18,48,0.6)';
          ctx.fillRect(x, y, 6, 8);
        }
      }
    }
  }, true);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, color: 0x9a92c0 });
  const skyline = new THREE.Group();
  const mkTower = (x: number, z: number, w: number, d: number, h: number, neon: boolean): void => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), skyMat);
    t.position.set(x, h / 2 - 4, z);
    skyline.add(t);
    if (neon) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, h * 0.8, 0.16), Math.random() < 0.5 ? pinkMat : cyanMat);
      strip.position.set(x + (Math.random() < 0.5 ? -w / 2 : w / 2), h / 2 - 4, z + d / 2);
      skyline.add(strip);
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.2, 0.14), wallMat);
      mast.position.set(x, h - 4 + 1.6, z);
      skyline.add(mast);
      const bl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), blinkMat);
      bl.position.set(x, h - 4 + 3.3, z);
      skyline.add(bl);
    }
  };
  for (let i = 0; i < 12; i++) {
    const bx = -32 + i * 5.8 + (i % 2) * 1.2;
    const bh = 12 + ((i * 53) % 19);
    mkTower(bx, -26 - (i % 3) * 4, 3.6 + (i % 3) * 0.8, 2.6, bh, i % 3 === 0);
  }
  for (const [sx, sz, sh] of [[-26, -8, 15], [-27, 5, 11], [26, -9, 17], [27, 4, 13], [-24, 16, 9], [24, 16, 10]] as [number, number, number][]) {
    mkTower(sx, sz, 4.2, 3.6, sh, true);
  }
  group.add(skyline);

  // holo screens with abstract data graphics (dimmed, additive lowered)
  const holoScreenTex = canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = '#04040c'; ctx.fillRect(0, 0, 512, 256);
    // frame
    ctx.strokeStyle = 'rgba(70,190,220,0.7)'; ctx.lineWidth = 4; ctx.strokeRect(10, 10, 492, 236);
    ctx.strokeStyle = 'rgba(190,95,180,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(20, 20, 472, 216);
    // concentric radar circles
    ctx.strokeStyle = 'rgba(110,205,225,0.6)'; ctx.lineWidth = 2.5;
    for (let r = 22; r <= 88; r += 22) { ctx.beginPath(); ctx.arc(130, 128, r, 0, 7); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(130, 40); ctx.lineTo(130, 216); ctx.moveTo(42, 128); ctx.lineTo(218, 128); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,95,180,0.65)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(130, 128, 88, -0.9, 0.6); ctx.stroke();
    ctx.fillStyle = 'rgba(110,205,225,0.7)';
    ctx.beginPath(); ctx.arc(152, 92, 6, 0, 7); ctx.fill();
    // bar chart
    ctx.fillStyle = 'rgba(200,95,180,0.55)';
    for (let i = 0; i < 8; i++) ctx.fillRect(252 + i * 30, 200 - ((i * 37) % 100) - 12, 18, ((i * 37) % 100) + 12);
    // abstract waveform
    ctx.strokeStyle = 'rgba(214,190,120,0.6)'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 248; x <= 488; x += 4) {
      const y = 58 + Math.sin(x * 0.09) * 14 + Math.sin(x * 0.23) * 6;
      if (x === 248) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // abstract glyph blocks (no readable text)
    ctx.fillStyle = 'rgba(130,210,230,0.5)';
    for (let i = 0; i < 14; i++) ctx.fillRect(252 + (i % 7) * 34, 220 + Math.floor(i / 7) * 12, 20 + (i % 3) * 5, 6);
  });
  const holoScreenMat = new THREE.MeshBasicMaterial({ map: holoScreenTex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const screens: THREE.Mesh[] = [];
  const screenBase: { x: number; y: number }[] = [];
  for (const [sx, sy, sz, ry, sw, shh] of [[-19, 7.2, -18, 0.35, 9, 4.5], [19, 8.2, -18, -0.35, 9, 4.5], [0, 10.5, -25, 0, 12, 6]] as [number, number, number, number, number, number][]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(sw, shh), holoScreenMat);
    s.position.set(sx, sy, sz);
    s.rotation.y = ry;
    group.add(s);
    screens.push(s);
    screenBase.push({ x: sx, y: sy });
    // faint anchor beams
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.5, 0.08), cyanMat);
    beam.position.set(sx, sy - shh / 2 - 1.75, sz + 0.3);
    group.add(beam);
  }

  // art environment: GPU data motes (thinned) + decals + cue-driven bursts
  const decals = new DecalLibrary(group, 6);
  const env = new ArenaEnvironmentImpl('cyber', group, { decals, bounds: { hw: 13, hd: 8 } });
  env.dataMotes?.setOpacity(0.55);
  env.dataMotes?.setDensity(0.78, 0.05);

  // ---- laser gates: 4-state machinery (yellow-white warning -> red-white beam -> recovery embers) ----
  const laserFx: { h: HazardDef; warnMat: THREE.MeshBasicMaterial; warnLine: THREE.Mesh; beam: THREE.Mesh; beamMat: THREE.MeshBasicMaterial; beamCore: THREE.Mesh; beamCoreMat: THREE.MeshBasicMaterial; emitMat: THREE.MeshBasicMaterial; light: THREE.PointLight }[] = [];
  const mkLaser = (z: number, offset: number): void => {
    const hw = 6.0;
    const h: HazardDef = { id: id++, kind: 'laser', x: 0, z, r: 0, hw, hd: 0.28, period: 4.6, offset, label: '激光栅栏' };
    // subtle hairline targeting projection (hidden at idle; crisp during warn)
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff8c5a, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
    const warnLine = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 0.055), warnMat);
    warnLine.rotation.x = -Math.PI / 2; warnLine.position.set(0, 0.042, z); group.add(warnLine);
    // sleek cylindrical laser beam + needle core (geometry pre-rotated so scale.y scales thickness)
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xff6a5a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const beamGeo = new THREE.CylinderGeometry(0.11, 0.11, hw * 2, 12, 1, true);
    beamGeo.rotateZ(Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 0.55, z); group.add(beam);
    const beamCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff4e2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const coreGeo = new THREE.CylinderGeometry(0.038, 0.038, hw * 2, 10, 1, true);
    coreGeo.rotateZ(Math.PI / 2);
    const beamCore = new THREE.Mesh(coreGeo, beamCoreMat);
    beamCore.position.set(0, 0.55, z); group.add(beamCore);
    const light = new THREE.PointLight(0xff7a5a, 0, 16, 2); light.position.set(0, 1.2, z); group.add(light);
    // sleek industrial rooftop security emitter pylons at both ends
    const emitMat = new THREE.MeshBasicMaterial({ color: 0xff7848, transparent: true, opacity: 0.1 });
    for (const sx of [-hw, hw]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.55, 6), wallMat);
      post.position.set(sx, 0.775, z); post.castShadow = true; group.add(post);
      addBox(group, 0.64, 0.12, 0.64, wallDark, sx, 0.06, z);
      const hood = addBox(group, 0.42, 0.26, 0.38, wallDark, sx, 1.62, z);
      hood.castShadow = true;
      const diode = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.14), emitMat);
      diode.position.set(sx + (sx > 0 ? -0.18 : 0.18), 1.62, z); group.add(diode);
      // recessed laser aperture housing
      addBox(group, 0.08, 0.18, 0.14, wallDark, sx + (sx > 0 ? -0.24 : 0.24), 0.55, z, false);
      addBox(group, 0.06, 0.1, 0.08, emitMat, sx + (sx > 0 ? -0.27 : 0.27), 0.55, z, false);
    }
    h.v = { warnLine, warnMat, beam, beamMat, beamCore, beamCoreMat, light, emitMat };
    hazards.push(h);
    laserFx.push({ h, warnMat, warnLine, beam, beamMat, beamCore, beamCoreMat, emitMat, light });
  };
  mkLaser(-2.75, 0);
  mkLaser(2.75, 2.3);

  // energy node: central data crystal on a solid dais, crisp outline + scanner arc (no busy glow at idle)
  {
    const h: HazardDef = { id: id++, kind: 'node', x: 0, z: 0, r: 2.2, hw: 0, hd: 0, period: 0, offset: 0, label: '数据节点' };
    const daisMat = new THREE.MeshStandardMaterial({ color: 0x12162a, metalness: 0.84, roughness: 0.32 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.46, 0.13, 44), daisMat);
    base.position.set(0, 0.065, 0); base.receiveShadow = true; group.add(base);
    // crisp rim outline (non-emissive steel)
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x34506a, metalness: 0.86, roughness: 0.34 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.36, 0.06, 8, 44), rimMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.13; group.add(rim);
    // restrained dark titanium inlay ribs (no busy cyan/pink radial clutter)
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x1c263a, metalness: 0.85, roughness: 0.38 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      addBox(group, 1.35, 0.025, 0.08, ribMat, Math.cos(a) * 1.25, 0.138, Math.sin(a) * 1.25, false).rotation.y = -a;
    }
    const cyberRingTex = tacticalRingTexture('cyber');
    // restrained perimeter boundary seam (no busy stacked neon decals)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x3de8ff, map: cyberRingTex, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.15, 0); group.add(ring);
    const ring2Mat = new THREE.MeshBasicMaterial({ color: 0x62d8f0, map: cyberRingTex, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring2 = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), ring2Mat);
    ring2.rotation.x = -Math.PI / 2; ring2.position.set(0, 0.155, 0); ring2.visible = false; group.add(ring2);
    const progMat = new THREE.MeshBasicMaterial({ color: 0x8ce8f8, transparent: true, opacity: 0.18, side: THREE.DoubleSide });
    const prog = new THREE.Mesh(new THREE.RingGeometry(1.72, 1.76, 48, 1, 0.2, Math.PI * 1.15), progMat);
    prog.rotation.x = -Math.PI / 2; prog.position.set(0, 0.152, 0); group.add(prog);
    // core crystal + orbiting shards
    const crystalMat = emissiveMat(0x5fd8f0, 1.15, 0.24);
    crystalMat.metalness = 0.3;
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), crystalMat);
    crystal.position.set(0, 1.55, 0); crystal.castShadow = true; group.add(crystal);
    const shards = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), crystalMat);
      const a = (i / 4) * Math.PI * 2;
      s.position.set(Math.cos(a) * 1.05, 0.15 + (i % 2) * 0.35, Math.sin(a) * 1.05);
      shards.add(s);
    }
    shards.position.y = 1.25;
    group.add(shards);
    const light = new THREE.PointLight(0x55cce8, 4.4, 9, 2); light.position.set(0, 1.7, 0); group.add(light);
    h.v = { ring, ring2, ringMat, ring2Mat, prog, progMat, crystal, crystalMat, light, shards };
    hazards.push(h);
  }

  // breakable server racks (dimmed neon strips; 4 damage stages via battle's stage + own overlays)
  const rackM1 = new THREE.MeshStandardMaterial({ color: 0x14122a, metalness: 0.78, roughness: 0.36 });
  const rackM2 = new THREE.MeshStandardMaterial({ color: 0x1e1a3a, metalness: 0.7, roughness: 0.42 });
  const crackTex = canvasTexture(128, 128, (ctx) => {
    ctx.clearRect(0, 0, 128, 128);
    ctx.lineCap = 'round';
    const crack = (x: number, y: number, len: number, ang: number, depth: number): void => {
      let px = x, py = y;
      for (let i = 0; i < len; i++) {
        const step = 6 + Math.random() * 9;
        ang += (Math.random() - 0.5) * 0.9;
        const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
        ctx.strokeStyle = 'rgba(2,3,8,0.9)'; ctx.lineWidth = Math.max(1, 4.2 - depth * 1.2);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
        ctx.strokeStyle = 'rgba(150,215,235,0.22)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + 1, py + 1); ctx.lineTo(nx + 1, ny + 1); ctx.stroke();
        px = nx; py = ny;
        if (depth < 2 && Math.random() < 0.3) crack(px, py, Math.max(2, len * 0.45), ang + (Math.random() < 0.5 ? 0.8 : -0.8), depth + 1);
      }
    };
    crack(14, 120, 6, -0.9, 0);
    crack(116, 36, 5, 2.4, 0);
    crack(40, 6, 4, 1.2, 1);
    crack(92, 122, 4, -1.7, 1);
  });
  const crackMatProto = new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const scorchMat = new THREE.MeshBasicMaterial({ color: 0x06060c, transparent: true, opacity: 0.5, depthWrite: false });
  const debrisMat = new THREE.MeshStandardMaterial({ color: 0x0d0c1c, metalness: 0.7, roughness: 0.55 });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x030308 });
  const rackStages: { o: Obstacle; scorch: THREE.Mesh[]; debris: THREE.Mesh[]; dark: THREE.Mesh; ledCyan: THREE.MeshStandardMaterial; ledPink: THREE.MeshStandardMaterial; ph: number }[] = [];
  let rackSeq = 0;
  const mkRack = (x: number, z: number): void => {
    const g = new THREE.Group();
    addBox(g, 1.5, 2.0, 1.5, rackM1, 0, 1.0, 0);
    addBox(g, 1.62, 0.14, 1.62, rackM2, 0, 2.02, 0);
    addBox(g, 1.56, 0.16, 1.56, rackM2, 0, 0.08, 0);
    const ledCyan = emissiveMat(0x4fc4dc, 0.68, 0.42);
    const ledPink = emissiveMat(0xd05cbe, 0.62, 0.42);
    // front hot-swap bays (facing +z) & side vents
    for (let i = 0; i < 6; i++) {
      addBox(g, 1.24, 0.14, 0.06, rackM2, 0, 0.32 + i * 0.29, 0.77, false);
      addBox(g, 0.22 + ((i * 3) % 2) * 0.2, 0.05, 0.04, i % 2 ? ledCyan : ledPink, -0.42 + ((i * 3) % 2) * 0.1, 0.32 + i * 0.29, 0.81, false);
    }
    for (let i = 0; i < 4; i++) addBox(g, 0.06, 0.06, 1.16, ledCyan, -0.77, 0.4 + i * 0.42, 0, false);
    for (let i = 0; i < 4; i++) addBox(g, 0.06, 0.06, 1.16, ledPink, 0.77, 0.4 + i * 0.42, 0, false);
    // top antenna + light
    addCyl(g, 0.03, 0.05, 0.7, 6, rackM2, 0.45, 2.4, -0.4);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6), ledPink);
    tip.position.set(0.45, 2.78, -0.4); g.add(tip);
    // stage 1+: scorch / arcing patches
    const scorch: THREE.Mesh[] = [];
    const scDefs: Array<[number, number, number, number, number, number]> = [[0.62, 0.5, 0, 0.758, 0, 0], [0.5, 0.66, -0.758, 0, 0, -Math.PI / 2], [0.54, 0.44, 0, -0.758, 0, Math.PI]];
    for (const [w, hh, px, pz, ox, ry] of scDefs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), scorchMat);
      m.position.set(px + (ry === 0 ? ox : 0), ry === 0 ? 1.15 : 1.0, pz + (ry === 0 ? -Math.sign(pz) * 0.004 : 0));
      m.rotation.y = ry;
      m.visible = false;
      g.add(m);
      scorch.push(m);
    }
    // stage 2+: crack overlays (materials registered in dmgFx.sideMats -> battle drives opacity [0,.62,.86,1])
    const crackMats: THREE.MeshBasicMaterial[] = [];
    const mkCrack = (pw: number, px: number, pz: number, rotY: number): void => {
      const mat = crackMatProto.clone();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, 1.86), mat);
      m.position.set(px, 1.0, pz);
      m.rotation.y = rotY;
      g.add(m);
      crackMats.push(mat);
    };
    mkCrack(1.5, 0, 0.772, 0);
    mkCrack(1.5, 0, -0.772, Math.PI);
    mkCrack(1.5, 0.772, 0, Math.PI / 2);
    mkCrack(1.5, -0.772, 0, -Math.PI / 2);
    // stage 3: ruptured top + debris
    const dark = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1.4), darkMat);
    dark.position.set(0, 2.07, 0); dark.visible = false; g.add(dark);
    const debris: THREE.Mesh[] = [];
    for (const [bx, bz, bs] of [[0.92, 0.6, 0.26], [-0.88, -0.7, 0.22], [0.3, -1.0, 0.2]] as [number, number, number][]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(bs, bs * 0.6, bs * 0.8), debrisMat);
      d.position.set(bx, bs * 0.3, bz);
      d.rotation.y = bx * 1.5 + bz;
      d.visible = false;
      g.add(d);
      debris.push(d);
    }
    g.position.set(x, 0, z); group.add(g);
    const o: Obstacle = { id: id++, x, z, hw: 0.8, hd: 0.8, hp: 38, maxHp: 38, breakable: true, alive: true, mesh: g, baseY: 0, dmgFx: { sideMats: crackMats, stage: -1 } };
    obstacles.push(o);
    rackStages.push({ o, scorch, debris, dark, ledCyan, ledPink, ph: rackSeq++ * 2.3 });
  };
  mkRack(5.25, 4.9375);
  mkRack(-3.5625, 6.125);
  mkRack(4.4375, -4.375);
  mkRack(-5.25, -6.5625);

  const spawns: [{ x: number; z: number }, { x: number; z: number }] = [{ x: -9.8, z: -0.65 }, { x: 9.8, z: 0.65 }];

  return {
    mapId: 'cyber', def, group, bounds, obstacles, hazards, spawns, environment: env,
    update(time, dt) {
      env.update(time, dt);
      gridEm.offset.x = (time * 0.014) % 1;
      floorMat.emissiveIntensity = 0.23 + 0.04 * Math.sin(time * 2.0);
      pinkMat.emissiveIntensity = 0.56 + 0.12 * Math.sin(time * 2.8);
      cyanMat.emissiveIntensity = 0.5 + 0.12 * Math.sin(time * 2.8 + 1.5);
      blinkMat.emissiveIntensity = 0.2 + 1.0 * (Math.sin(time * 3.6) > 0 ? 1 : 0);
      skyTex.offset.x = (time * 0.004) % 1;
      for (const f of fans) f.rotation.z += dt * 5.5;
      for (let i = 0; i < barriers.length; i++) {
        const glitch = Math.sin(time * 31 + i * 2.1) > 0.96 ? 0.55 : 0;
        barriers[i].position.x = barrierBaseX[i] + glitch * 0.02 * (i % 2 ? 1 : -1);
      }
      holoBarrierMat.opacity = 0.17 + 0.05 * Math.sin(time * 5.5);
      // screens flicker + glitch slice (offset from base position so nothing drifts)
      for (let i = 0; i < screens.length; i++) {
        const gl = Math.sin(time * 23 + i * 1.7) > 0.94 ? 0.35 : 0;
        screens[i].position.x = screenBase[i].x + (i === 2 ? 0 : gl * 0.04 * (i % 2 ? 1 : -1));
        screens[i].position.y = screenBase[i].y + gl * 0.02;
      }
      holoScreenMat.opacity = 0.46 + 0.08 * Math.sin(time * 6.1);
      // laser gates: four-state cycle
      for (let i = 0; i < laserFx.length; i++) {
        const fx = laserFx[i];
        const c = hazardCycle(fx.h, time);
        if (c.state === 'warn') {
          const blink = Math.abs(Math.sin(time * 16));
          fx.warnMat.opacity = 0.14 + 0.26 * blink;
          fx.emitMat.opacity = 0.28 + 0.55 * blink;
          fx.beamMat.opacity = 0.08 + 0.06 * c.k;
          fx.beamCoreMat.opacity = 0;
          fx.beam.scale.y = 0.08;
          fx.beamCore.scale.y = 0.08;
          fx.beam.position.y = 0.55;
          fx.beamCore.position.y = 0.55;
          fx.light.intensity = 1.0 + 1.8 * c.k;
        } else if (c.state === 'active') {
          const yk = Math.min(1, c.k * 6) * Math.min(1, (1 - c.k) * 6);
          fx.warnMat.opacity = 0.46;
          fx.emitMat.opacity = 0.92;
          fx.beamMat.opacity = 0.3 * yk;
          fx.beamCoreMat.opacity = 0.44 * yk;
          const sy = 1 + 0.2 * Math.sin(time * 46);
          fx.beam.scale.y = sy; fx.beamCore.scale.y = sy;
          fx.beam.position.y = 0.55; fx.beamCore.position.y = 0.55;
          fx.light.intensity = 8.5 * yk;
        } else if (c.state === 'recovery') {
          const k = c.k;
          fx.warnMat.opacity = 0.14 * k;
          fx.emitMat.opacity = 0.16 + 0.4 * k;
          fx.beamMat.opacity = 0.07 * k;
          fx.beamCoreMat.opacity = 0.05 * k;
          fx.beam.scale.y = 0.28 + 0.34 * k;
          fx.beamCore.scale.y = fx.beam.scale.y;
          fx.beam.position.y = 0.55; fx.beamCore.position.y = 0.55;
          fx.light.intensity = 2.2 * k;
        } else {
          fx.warnMat.opacity = 0;
          fx.emitMat.opacity = 0.14 + 0.04 * Math.sin(time * 1.6 + i * 2.1);
          fx.beamMat.opacity = 0;
          fx.beamCoreMat.opacity = 0;
          fx.beam.scale.y = 0.2; fx.beamCore.scale.y = 0.2;
          fx.beam.position.y = 0.3; fx.beamCore.position.y = 0.3;
          fx.light.intensity = 0;
        }
      }
      // node: crisp idle outline, rotating scanner arc, subtle hit-style flicker
      for (const h of hazards) {
        if (h.kind === 'node' && h.v) {
          const ring = h.v.ring as THREE.Mesh;
          const ring2 = h.v.ring2 as THREE.Mesh;
          const ringMat = h.v.ringMat as THREE.MeshBasicMaterial;
          const ring2Mat = h.v.ring2Mat as THREE.MeshBasicMaterial;
          const prog = h.v.prog as THREE.Mesh;
          const crystal = h.v.crystal as THREE.Mesh;
          const cm = h.v.crystalMat as THREE.MeshStandardMaterial;
          ring.rotation.z = time * 0.45;
          ring2.rotation.z = -time * 0.8;
          prog.rotation.z = -time * 0.65;
          ringMat.opacity = 0.11 + 0.03 * Math.sin(time * 2.1);
          ring2Mat.opacity = 0.0;
          crystal.rotation.y = time * 1.1;
          crystal.position.y = 1.55 + Math.sin(time * 2.1) * 0.12;
          cm.emissiveIntensity = 1.0 + 0.22 * Math.sin(time * 2.6) + 0.1 * Math.sin(time * 17.3);
          (h.v.light as THREE.PointLight).intensity = 4.0 + 1.2 * Math.sin(time * 2.6);
          const shards = h.v.shards as THREE.Object3D | undefined;
          if (shards) {
            shards.rotation.y = -time * 1.4;
            shards.position.y = 1.25 + Math.sin(time * 1.7) * 0.08;
          }
        }
      }
      // racks: 4 damage stages (0 intact / 1 scorched / 2 cracked / 3 crumbled)
      for (let i = 0; i < rackStages.length; i++) {
        const rs = rackStages[i];
        const st = Math.max(0, rs.o.dmgFx?.stage ?? 0);
        for (let k = 0; k < rs.scorch.length; k++) rs.scorch[k].visible = st >= 1;
        for (let k = 0; k < rs.debris.length; k++) rs.debris[k].visible = st >= 3;
        rs.dark.visible = st >= 3;
        const flick = st >= 3 ? 0.04 : st === 2 ? 0.5 + 0.5 * Math.sin(time * 19 + rs.ph) * Math.sin(time * 6.1 + rs.ph) : 0.86 + 0.14 * Math.sin(time * 2.2 + rs.ph);
        rs.ledCyan.emissiveIntensity = (0.66 - st * 0.14) * flick;
        rs.ledPink.emissiveIntensity = (0.6 - st * 0.13) * flick;
      }
    },
    dispose() { env.dispose(); decals.dispose(); disposeArenaGroup(group); },
  };
}
