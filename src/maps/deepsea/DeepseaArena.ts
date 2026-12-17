import * as THREE from 'three';
import { type MapDef } from '../../config';
import { canvasTexture, noiseDots, disposeArenaGroup, addBox, addCyl, emissiveMat } from '../shared/ArenaBuilder';
import { hazardCycle, type ArenaBase, type Obstacle, type HazardDef } from '../shared/ArenaTypes';
import { softColumnTexture, tacticalRingTexture } from '../shared/HazardArt';
import { ArenaEnvironmentImpl } from '../../art/vegetation/VegetationRegistry';
import { DecalLibrary } from '../../art/materials/DecalLibrary';

/* ============================================================
 *  MAP 2 : DEEP SEA RIG  (深渊钻井平台：装甲舱壁 + 中央金属格栅锁压台 + 水渠/渗漏/水柱/推进器)
 *  美术口径：地面 0.12–0.24，建筑 0.16–0.32，静态能量 0.6–1.2，危险警告 1.4–2.2（见主案 §3.1）
 * ============================================================ */
export function buildDeepsea(def: MapDef): ArenaBase {
  const group = new THREE.Group();
  const bounds = { type: 'rect' as const, hw: 13, hd: 8 };
  const obstacles: Obstacle[] = [];
  const hazards: HazardDef[] = [];
  let id = 0;

  // ---- floor: dark welded armor plates, big plate rhythm, low contrast ----
  const floorTex = canvasTexture(1024, 640, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 640);
    g.addColorStop(0, '#0b2230'); g.addColorStop(0.5, '#0e2836'); g.addColorStop(1, '#071722');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 640);
    // plate layout 8x5
    const pw = 128, ph = 128;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 5; j++) {
        const x = i * pw, y = j * ph;
        // tone variation
        ctx.fillStyle = `rgba(${16 + (i * 3 + j * 5) % 16},${50 + (i * 7 + j * 3) % 14},${70 + (i + j * 4) % 14},0.30)`;
        ctx.fillRect(x, y, pw, ph);
        // rust / corrosion clusters (low alpha)
        if ((i * 3 + j * 7) % 4 === 0) {
          const rx = x + 20 + ((i * 53) % 80), ry = y + 20 + ((j * 41) % 80);
          const rg = ctx.createRadialGradient(rx, ry, 0, rx, ry, 46);
          rg.addColorStop(0, 'rgba(130,76,38,0.26)');
          rg.addColorStop(0.6, 'rgba(96,56,30,0.12)');
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = rg; ctx.fillRect(x, y, pw, ph);
          ctx.fillStyle = 'rgba(140,82,40,0.16)';
          for (let k = 0; k < 5; k++) ctx.fillRect(rx - 24 + Math.random() * 48, ry - 24 + Math.random() * 48, 2 + Math.random() * 5, 2 + Math.random() * 5);
        }
        // rivets on plate border
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        for (let k = 0; k < 4; k++) {
          ctx.beginPath(); ctx.arc(x + 10 + k * 36, y + 10, 2.4, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.arc(x + 10 + k * 36, y + ph - 10, 2.4, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.arc(x + 10, y + 10 + k * 36, 2.4, 0, 7); ctx.fill();
        }
        ctx.fillStyle = 'rgba(150,205,230,0.07)';
        for (let k = 0; k < 4; k++) {
          ctx.beginPath(); ctx.arc(x + 9 + k * 36, y + 9, 1.2, 0, 7); ctx.fill();
        }
      }
    }
    // seams
    ctx.strokeStyle = 'rgba(2,10,16,0.85)'; ctx.lineWidth = 4;
    for (let x = 0; x <= 1024; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 640); ctx.stroke(); }
    for (let y = 0; y <= 640; y += 128) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke(); }
    // highlight seams (kept faint)
    ctx.strokeStyle = 'rgba(120,190,220,0.06)'; ctx.lineWidth = 1.5;
    for (let x = 0; x <= 1024; x += 128) { ctx.beginPath(); ctx.moveTo(x + 3, 0); ctx.lineTo(x + 3, 640); ctx.stroke(); }
    for (let y = 0; y <= 640; y += 128) { ctx.beginPath(); ctx.moveTo(0, y + 3); ctx.lineTo(1024, y + 3); ctx.stroke(); }
    // boundary warning band along the outer rim (visual edge cue, dim)
    ctx.strokeStyle = 'rgba(96,186,214,0.20)'; ctx.lineWidth = 8;
    ctx.strokeRect(9, 9, 1006, 622);
    // hazard chevrons near top/bottom edges pointing inward
    ctx.fillStyle = 'rgba(110,200,230,0.11)';
    for (let i = 0; i < 12; i++) {
      const cx = 40 + i * 84, cy = 26;
      ctx.beginPath();
      ctx.moveTo(cx, cy); ctx.lineTo(cx + 16, cy); ctx.lineTo(cx + 30, cy + 14); ctx.lineTo(cx + 16, cy + 14); ctx.closePath(); ctx.fill();
    }
    for (let i = 0; i < 12; i++) {
      const cx = 40 + i * 84, cy = 614;
      ctx.beginPath();
      ctx.moveTo(cx, cy); ctx.lineTo(cx + 16, cy); ctx.lineTo(cx + 2, cy - 14); ctx.lineTo(cx + 16, cy - 14); ctx.closePath(); ctx.fill();
    }
    // scratches
    for (let k = 0; k < 24; k++) {
      ctx.strokeStyle = `rgba(170,215,235,${0.03 + Math.random() * 0.05})`; ctx.lineWidth = 1;
      const x = Math.random() * 1024, y = Math.random() * 640, l = 10 + Math.random() * 40, a = Math.random() * 3.14;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    noiseDots(ctx, 1024, 640, 900, 0.09, true);
    noiseDots(ctx, 1024, 640, 600, 0.10);
  });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.55, color: 0xd9e4ea });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(26, 0.6, 16), floorMat);
  floor.position.y = -0.3; floor.receiveShadow = true; group.add(floor);

  // ---- perimeter walls: armored bulkhead panels + round rivets + cyan edge lines ----
  const wallMetal = new THREE.MeshStandardMaterial({ color: 0x142a3a, metalness: 0.82, roughness: 0.36 });
  const wallTrim = new THREE.MeshStandardMaterial({ color: 0x22475c, metalness: 0.8, roughness: 0.32 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x5fc0ee, transparent: true, opacity: 0.1, roughness: 0.08, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const stripMat = emissiveMat(0x46b4dc, 0.62, 0.42);
  const walls: [number, number, number, number][] = [
    [0, -8.25, 26.6, 0.5], [0, 8.25, 26.6, 0.5], [-13.25, 0, 0.5, 16.6], [13.25, 0, 0.5, 16.6],
  ];
  for (const [x, z, w, d] of walls) {
    addBox(group, w, 1.25, d, wallMetal, x, 0.625, z);
    addBox(group, w, 1.5, d, glassMat, x, 2.0, z, false);
    addBox(group, w + 0.05, 0.06, d + 0.05, stripMat, x, 1.32, z, false);
    // structural ribs
    const alongX = w > d;
    const len = alongX ? w : d;
    const n = alongX ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + (i + 0.5) * (len / n);
      if (alongX) addBox(group, 0.28, 2.8, 0.62, wallTrim, x + t, 1.4, z);
      else addBox(group, 0.62, 2.8, 0.28, wallTrim, x, 1.4, z + t);
    }
  }

  // armored bulkhead plates (instanced) + round rivets (instanced) on the inner wall faces
  interface Plate { x: number; y: number; z: number; sx: number; sy: number; sz: number; tone: number; rivets: Array<[number, number, number]>; }
  const plates: Plate[] = [];
  const pushArmorRow = (alongX: boolean, sign: number, count: number, pitch: number, start: number, y: number, ph: number, pw: number): void => {
    for (let i = 0; i < count; i++) {
      const t = start + i * pitch;
      const tone = (i + (alongX ? 0 : 1)) % 2;
      if (alongX) {
        const pz = sign * 7.99;
        const rv: Array<[number, number, number]> = [];
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) rv.push([t + sx * (pw / 2 - 0.2), y + sy * (ph / 2 - 0.13), pz - sign * 0.09]);
        plates.push({ x: t, y, z: pz, sx: pw, sy: ph, sz: 0.14, tone, rivets: rv });
      } else {
        const px = sign * 12.99;
        const rv: Array<[number, number, number]> = [];
        for (const sz2 of [-1, 1]) for (const sy of [-1, 1]) rv.push([px - sign * 0.09, y + sy * (ph / 2 - 0.13), t + sz2 * (pw / 2 - 0.2)]);
        plates.push({ x: px, y, z: t, sx: 0.14, sy: ph, sz: pw, tone, rivets: rv });
      }
    }
  };
  for (const sign of [1, -1]) {
    pushArmorRow(true, sign, 9, 2.72, -10.88, 0.4, 0.56, 2.36);
    pushArmorRow(true, sign, 9, 2.72, -10.88, 1.0, 0.42, 2.36);
    pushArmorRow(false, sign, 5, 3.0, -6.0, 0.4, 0.56, 2.62);
    pushArmorRow(false, sign, 5, 3.0, -6.0, 1.0, 0.42, 2.62);
  }
  {
    const armorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.78, roughness: 0.42 });
    const armor = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), armorMat, plates.length);
    const dummy = new THREE.Object3D();
    const cA = new THREE.Color(0x1d3d52), cB = new THREE.Color(0x163244);
    let ri = 0;
    for (let i = 0; i < plates.length; i++) {
      const p = plates[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      armor.setMatrixAt(i, dummy.matrix);
      armor.setColorAt(i, p.tone ? cA : cB);
      ri += p.rivets.length;
    }
    armor.instanceMatrix.needsUpdate = true;
    if (armor.instanceColor) armor.instanceColor.needsUpdate = true;
    group.add(armor);

    const rivetMat = new THREE.MeshStandardMaterial({ color: 0x38607a, metalness: 0.85, roughness: 0.32 });
    const rivets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 6, 5), rivetMat, ri);
    let k = 0;
    for (const p of plates) {
      for (const r of p.rivets) {
        dummy.position.set(r[0], r[1], r[2]);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        rivets.setMatrixAt(k++, dummy.matrix);
      }
    }
    rivets.instanceMatrix.needsUpdate = true;
    group.add(rivets);
  }
  // floor boundary cue: 4 dim cyan edge strips just inside the walls
  {
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0x2c7d96, transparent: true, opacity: 0.42 });
    for (const [ex, ez, ew, ed] of [[0, -7.82, 25.2, 0.1], [0, 7.82, 25.2, 0.1], [-12.82, 0, 0.1, 15.2], [12.82, 0, 0.1, 15.2]] as [number, number, number, number][]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ew, 0.03, ed), edgeMat);
      m.position.set(ex, 0.02, ez);
      group.add(m);
    }
  }

  // circular bulkhead doors on long walls
  const doorRingMat = new THREE.MeshStandardMaterial({ color: 0x2d5268, metalness: 0.86, roughness: 0.32 });
  const doorFaceMat = new THREE.MeshStandardMaterial({ color: 0x0b202d, metalness: 0.6, roughness: 0.52 });
  for (const [dx, dz, faceZ] of [[-6.6, -8.02, 1], [6.6, -8.02, 1], [-6.6, 8.02, -1], [6.6, 8.02, -1]] as [number, number, number][]) {
    addCyl(group, 1.28, 1.28, 0.16, 24, doorFaceMat, dx, 1.55, dz, Math.PI / 2, 0, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.13, 8, 28), doorRingMat);
    ring.position.set(dx, 1.55, dz + faceZ * 0.1); group.add(ring);
    // cross locking bars + center hub
    addBox(group, 2.2, 0.14, 0.12, doorRingMat, dx, 1.55, dz + faceZ * 0.12);
    addBox(group, 0.14, 2.2, 0.12, doorRingMat, dx, 1.55, dz + faceZ * 0.12);
    addCyl(group, 0.26, 0.26, 0.14, 12, doorRingMat, dx, 1.55, dz + faceZ * 0.16, Math.PI / 2, 0, 0);
    addBox(group, 0.7, 0.08, 0.06, stripMat, dx, 2.86, dz + faceZ * 0.1, false);
  }

  // glass water channels (vertical, on side walls, animated) — emissive lowered to 0.28–0.42
  const waterTex = canvasTexture(128, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#1d6a94'); g.addColorStop(0.5, '#114a6e'); g.addColorStop(1, '#0a2e46');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = 'rgba(170,225,245,0.22)';
    for (let i = 0; i < 20; i++) ctx.fillRect(Math.random() * 128, Math.random() * 256, 2 + Math.random() * 4, 10 + Math.random() * 34);
    ctx.strokeStyle = 'rgba(180,230,250,0.26)'; ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath(); ctx.arc(Math.random() * 128, Math.random() * 256, 3 + Math.random() * 5, 0, 7); ctx.stroke();
    }
  }, true);
  waterTex.repeat.set(1, 1.6);
  const waterMat = new THREE.MeshStandardMaterial({ map: waterTex, emissiveMap: waterTex, emissive: new THREE.Color(0x7ec4e0), emissiveIntensity: 0.34, transparent: true, opacity: 0.84, roughness: 0.1, metalness: 0.2 });
  const waterChannels: THREE.Mesh[] = [];
  for (const sx of [-13.62, 13.62]) {
    for (const cz of [-4.4, 4.4]) {
      const tube = addBox(group, 0.55, 4.6, 2.2, waterMat, sx, 2.35, cz, false);
      tube.receiveShadow = false;
      waterChannels.push(tube);
      // channel frame caps
      addBox(group, 0.7, 0.24, 2.4, wallTrim, sx, 4.75, cz);
      addBox(group, 0.7, 0.24, 2.4, wallTrim, sx, 0.06, cz);
    }
  }
  // corner light towers (point lights dimmed 12 -> 5)
  for (const [sx, sz] of [[-13.2, -8.2], [13.2, -8.2], [-13.2, 8.2], [13.2, 8.2]]) {
    const t = new THREE.Group();
    addBox(t, 0.9, 5.6, 0.9, wallMetal, 0, 2.8, 0);
    addBox(t, 1.0, 0.3, 1.0, stripMat, 0, 5.1, 0, false);
    addBox(t, 0.7, 0.5, 0.7, wallTrim, 0, 5.55, 0);
    const l = new THREE.PointLight(0x4fc4e8, 5.0, 14, 2); l.position.set(0, 4.6, 0); t.add(l);
    t.position.set(sx, 0, sz); group.add(t);
  }

  // caustic light overlay on the floor (dim)
  const causticTex = canvasTexture(512, 512, (ctx) => {
    ctx.clearRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(140,220,248,0.20)'; ctx.lineWidth = 1.8;
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      const y0 = Math.random() * 512;
      for (let x = 0; x <= 512; x += 16) {
        const yy = y0 + Math.sin(x * 0.045 + i * 1.7) * 16 + Math.sin(x * 0.11 + i) * 6;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(110,200,240,0.09)'; ctx.lineWidth = 3.5;
    for (let i = 0; i < 10; i++) {
      ctx.beginPath(); ctx.arc(Math.random() * 512, Math.random() * 512, 20 + Math.random() * 46, 0, 7); ctx.stroke();
    }
  }, true);
  causticTex.repeat.set(3.0, 1.9);
  const causticMat = new THREE.MeshBasicMaterial({ map: causticTex, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
  const caustic = new THREE.Mesh(new THREE.PlaneGeometry(26, 16), causticMat);
  caustic.rotation.x = -Math.PI / 2; caustic.position.y = 0.018; group.add(caustic);

  // ---- central solid metal grate platform (replaces the old glowing pool) ----
  const grateTex = canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = '#152631'; ctx.fillRect(0, 0, 512, 512);
    // radial slot rings (pressure-lock grating)
    const cx = 256, cy = 256;
    const bands: Array<[number, number]> = [[78, 128], [138, 188], [198, 242]];
    for (const [r0, r1] of bands) {
      const mid = (r0 + r1) / 2;
      const lw = (r1 - r0) * 0.6;
      ctx.strokeStyle = '#060c11';
      ctx.lineWidth = lw;
      const seg = 30;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2 + 0.028;
        const a1 = ((i + 1) / seg) * Math.PI * 2 - 0.028;
        ctx.beginPath(); ctx.arc(cx, cy, mid, a0, a1); ctx.stroke();
      }
      // ring plate edges
      ctx.strokeStyle = '#21394a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, r1 + 2, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(140,205,230,0.12)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, r1 + 4, 0, Math.PI * 2); ctx.stroke();
    }
    // radial ribs over the slots
    ctx.strokeStyle = '#1f3644'; ctx.lineWidth = 9;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58); ctx.lineTo(cx + Math.cos(a) * 250, cy + Math.sin(a) * 250); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(130,195,220,0.10)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.02;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60); ctx.lineTo(cx + Math.cos(a) * 248, cy + Math.sin(a) * 248); ctx.stroke();
    }
    // hub plate with bolts
    ctx.fillStyle = '#223b4b'; ctx.beginPath(); ctx.arc(cx, cy, 54, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a6078'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, 54, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#0e1d27';
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 38, cy + Math.sin(a) * 38, 5, 0, 7); ctx.fill(); }
    // outer rim band
    ctx.strokeStyle = '#2a4c60'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(cx, cy, 250, 0, Math.PI * 2); ctx.stroke();
    noiseDots(ctx, 512, 512, 500, 0.08);
  });
  const grateMat = new THREE.MeshStandardMaterial({ map: grateTex, metalness: 0.72, roughness: 0.46, color: 0xc2d0d8 });
  const grate = new THREE.Mesh(new THREE.CircleGeometry(1.95, 44), grateMat);
  grate.rotation.x = -Math.PI / 2; grate.position.y = 0.045; grate.receiveShadow = true; group.add(grate);
  {
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x1b3444, metalness: 0.82, roughness: 0.4 });
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.96, 2.03, 0.09, 44, 1, true), skirtMat);
    skirt.position.y = 0.045; skirt.receiveShadow = true; group.add(skirt);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x2a5268, metalness: 0.85, roughness: 0.34 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.985, 0.075, 8, 44), rimMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.07; group.add(rim);
    const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 6, 30), rimMat);
    clamp.rotation.x = Math.PI / 2; clamp.position.y = 0.1; group.add(clamp);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      addCyl(group, 0.1, 0.12, 0.12, 8, rimMat, Math.cos(a) * 1.5, 0.1, Math.sin(a) * 1.5, 0, 0, 0);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const bar = addBox(group, 0.18, 0.05, 1.72, skirtMat, Math.cos(a) * 1.02, 0.085, Math.sin(a) * 1.02, false);
      bar.rotation.y = -a + Math.PI / 2;
    }
  }
  // dim cyan rim light ring on the grate (static machinery edge, not a glowing pool)
  const centerRingMat = new THREE.MeshBasicMaterial({ color: 0x2f7d96, transparent: true, opacity: 0.46, side: THREE.DoubleSide });
  const centerRing = new THREE.Mesh(new THREE.RingGeometry(1.8, 1.86, 44), centerRingMat);
  centerRing.rotation.x = -Math.PI / 2; centerRing.position.y = 0.055; group.add(centerRing);

  // ---- background: deep-sea backdrop + cold light shafts + ancient ruins + coral ----
  const seaTex = canvasTexture(512, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#0a3550'); g.addColorStop(0.4, '#051f32'); g.addColorStop(1, '#01070d');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      const x = Math.random() * 512;
      const grd = ctx.createLinearGradient(x, 0, x + 90, 512);
      grd.addColorStop(0, 'rgba(120,205,240,0.12)'); grd.addColorStop(1, 'rgba(120,205,240,0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.moveTo(x - 18, 0); ctx.lineTo(x + 26, 0); ctx.lineTo(x + 150, 512); ctx.lineTo(x + 60, 512); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(140,215,245,0.08)'; ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      const y = Math.random() * 512;
      for (let x = 0; x <= 512; x += 32) {
        const yy = y + Math.sin(x * 0.05 + i) * 10;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }, true);
  seaTex.repeat.set(3, 1.5);
  const sea = new THREE.Mesh(new THREE.CylinderGeometry(34, 34, 30, 36, 1, true), new THREE.MeshBasicMaterial({ map: seaTex, side: THREE.BackSide, color: 0x2c536a, fog: false }));
  sea.position.y = 8;
  sea.rotation.y = Math.PI;
  group.add(sea);

  // volumetric cold-blue light shafts (additive cones, dim)
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0x3fa6d0, transparent: true, opacity: 0.03, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const shafts: THREE.Mesh[] = [];
  for (const [sx, sz, rr] of [[-11.5, -7.2, 4.6], [11.5, -7.2, 4.2], [-11.5, 7.2, 4.2], [11.5, 7.2, 4.6], [0, -11.5, 5.2]] as [number, number, number][]) {
    const sh = new THREE.Mesh(new THREE.ConeGeometry(rr, 15, 18, 1, true), shaftMat);
    sh.position.set(sx, 7.2, sz);
    sh.rotation.x = Math.PI; // widen downward
    group.add(sh);
    shafts.push(sh);
  }

  // ancient seabed ruins: broken columns + arch outside the walls (pushed further back & darkened)
  const ruinMat = new THREE.MeshStandardMaterial({ color: 0x142c38, roughness: 0.94, metalness: 0.08 });
  const mossMat = emissiveMat(0x2fae9c, 0.42, 0.6);
  const mkRuinCol = (x: number, z: number, h: number, tilt = 0): void => {
    const c = addCyl(group, 0.72, 0.9, h, 9, ruinMat, x, h / 2 - 1.4, z, 0, 0, tilt);
    addBox(group, 1.6, 0.36, 1.6, ruinMat, x, h - 1.3, z);
    // broken top jag
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.9, 6), ruinMat);
    top.position.set(x + Math.sin(tilt) * -h * 0.4, h - 0.95, z);
    top.rotation.z = tilt;
    group.add(top);
    // glowing algae band (dimmed)
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.07, 6, 14), mossMat);
    band.position.set(x, 1.2, z); band.rotation.x = Math.PI / 2; group.add(band);
    c.receiveShadow = false;
  };
  mkRuinCol(-20.5, -15.5, 7.5, 0.1); mkRuinCol(-12.5, -18.5, 5.2, -0.16);
  mkRuinCol(19.5, -16.0, 8.2, -0.08); mkRuinCol(25.5, -14.6, 4.6, 0.2);
  mkRuinCol(-21.5, 15.0, 5.4, 0.14); mkRuinCol(21.0, 15.4, 7.2, -0.1);
  // ruined arch (two columns + lintel) behind the far wall
  mkRuinCol(-3.4, -17.5, 6.4, 0.04); mkRuinCol(3.4, -17.5, 6.4, -0.04);
  addBox(group, 10.0, 0.9, 1.3, ruinMat, 0, 4.7, -17.5);
  addBox(group, 9.4, 0.14, 1.36, mossMat, 0, 4.24, -17.5, false);

  // coral & seaweed accents (inside corners + outside walls)
  const coralColors = [0xe07a94, 0xdc9a58, 0x4fc6b8, 0xa078d8];
  const coralMats = coralColors.map((c) => emissiveMat(c, 0.26, 0.62));
  const seaWeeds: { m: THREE.Mesh; ph: number; amp: number }[] = [];
  const seaweedMat = new THREE.MeshStandardMaterial({ color: 0x286f4c, roughness: 0.74, metalness: 0.1, side: THREE.DoubleSide });
  const mkCoral = (x: number, z: number, scale: number): void => {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const mat = coralMats[i % coralMats.length];
      const a = (i / 5) * Math.PI * 2 + Math.random();
      const h = (0.5 + Math.random() * 0.7) * scale;
      const br = addCyl(g, 0.06 * scale, 0.13 * scale, h, 6, mat, Math.cos(a) * 0.18 * scale, h / 2, Math.sin(a) * 0.18 * scale, Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45, false);
      br.castShadow = false;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.13 * scale, 7, 6), mat);
      tip.position.set(Math.cos(a) * 0.18 * scale + Math.sin(a) * 0.45 * h * 0.5, h, Math.sin(a) * 0.18 * scale - Math.cos(a) * 0.45 * h * 0.5);
      g.add(tip);
    }
    g.position.set(x, 0, z);
    group.add(g);
  };
  const mkSeaweed = (x: number, z: number, h: number): void => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, h), seaweedMat);
    m.position.set(x, h / 2, z);
    m.castShadow = false;
    group.add(m);
    seaWeeds.push({ m, ph: Math.random() * 6, amp: 0.14 + Math.random() * 0.08 });
  };
  mkCoral(-12.2, -7.2, 1.0); mkCoral(12.2, -7.2, 0.9); mkCoral(-12.2, 7.2, 0.9); mkCoral(12.2, 7.2, 1.0);
  mkCoral(-16.2, -3.6, 1.4); mkCoral(16.0, 4.4, 1.3); mkCoral(-16.0, 6.2, 1.15); mkCoral(16.4, -5.4, 1.25);
  mkSeaweed(-12.35, -5.6, 2.1); mkSeaweed(-12.2, -4.8, 1.6); mkSeaweed(-12.4, 5.2, 2.2);
  mkSeaweed(12.35, 5.6, 2.0); mkSeaweed(12.2, 4.8, 1.7); mkSeaweed(12.4, -5.0, 2.15);
  mkSeaweed(-8.6, -7.5, 1.8); mkSeaweed(8.4, 7.55, 1.9); mkSeaweed(-16.0, -6.8, 2.6); mkSeaweed(16.1, 6.9, 2.5);

  // art environment: GPU bubbles + swaying seaweed/coral + decals
  const decals = new DecalLibrary(group, 6);
  const env = new ArenaEnvironmentImpl('deepsea', group, { decals, bounds: { hw: 13, hd: 8 } });
  env.bubbles?.setOpacity(0.58);
  for (const sw of seaWeeds) env.addSwayable(sw.m, { axis: 'z', amp: sw.amp, freq: 1.5, phase: sw.ph, gust: 1.0 });

  // ---- hazards ----
  const deepRingTex = tacticalRingTexture('deepsea');
  const deepColTex = softColumnTexture();
  // hydro turbine jump pads = recessed industrial fan well + angled steel blast deflector
  const mkPad = (x: number, z: number, dx: number, dz: number): void => {
    const h: HazardDef & { dirX?: number; dirZ?: number } = { id: id++, kind: 'pad', x, z, r: 1.5, hw: 0, hd: 0, period: 0, offset: 0, label: '气泡推进器' };
    h.dirX = dx; h.dirZ = dz;
    const r = 1.5;
    // heavy bolted housing collar + dark recessed turbine shaft well
    const rimMetal = new THREE.MeshStandardMaterial({ color: 0x132b3b, metalness: 0.84, roughness: 0.38 });
    const darkWell = new THREE.MeshStandardMaterial({ color: 0x051018, metalness: 0.6, roughness: 0.68 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.08, r + 0.16, 0.12, 32), rimMetal);
    base.position.set(x, 0.06, z); base.receiveShadow = true; group.add(base);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(r - 0.05, 0.085, 8, 32), rimMetal);
    bezel.rotation.x = Math.PI / 2; bezel.position.set(x, 0.13, z); bezel.castShadow = true; group.add(bezel);
    const pit = new THREE.Mesh(new THREE.CircleGeometry(r - 0.14, 28), darkWell);
    pit.rotation.x = -Math.PI / 2; pit.position.set(x, 0.122, z); group.add(pit);

    // subtle internal turbine backlight inside the pit (low opacity, not a surface sticker)
    const padMat = new THREE.MeshBasicMaterial({ color: 0x3ba8cc, map: deepRingTex, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.75, r * 1.75), padMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.128, z); group.add(ring);
    const innerMat = new THREE.MeshBasicMaterial({ color: 0x7fd8f0, map: deepRingTex, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.95, r * 0.95), innerMat);
    inner.rotation.x = -Math.PI / 2; inner.position.set(x, 0.132, z); group.add(inner);

    // physical 6-blade steel turbine rotor (stored on h.v.arrow for seamless update compatibility)
    const rotor = new THREE.Group();
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x2a5166, metalness: 0.86, roughness: 0.28 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x3d6d85, metalness: 0.82, roughness: 0.32 });
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.08, 16), hubMat);
    rotor.add(hub);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const arm = new THREE.Group();
      arm.rotation.y = a;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.26), bladeMat);
      blade.position.set(0.68, 0, 0);
      blade.rotation.x = 0.48;
      arm.add(blade);
      rotor.add(arm);
    }
    rotor.position.set(x, 0.11, z);
    group.add(rotor);

    // crossed protective steel safety grille above the spinning blades
    const grillMat = new THREE.MeshStandardMaterial({ color: 0x183446, metalness: 0.84, roughness: 0.36 });
    for (let i = 0; i < 2; i++) {
      const bar = addBox(group, (r - 0.1) * 1.9, 0.035, 0.075, grillMat, x, 0.16, z, false);
      bar.rotation.y = Math.PI / 4 + (i * Math.PI) / 2;
    }

    // bolted rim lugs + directional angled blast deflector hood indicating launch vector
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.26;
      addCyl(group, 0.06, 0.075, 0.08, 6, grillMat, x + Math.cos(a) * (r - 0.04), 0.16, z + Math.sin(a) * (r - 0.04), 0, 0, 0, false);
    }
    const cowlGroup = new THREE.Group();
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.14), hubMat);
    hood.position.set(0, 0.21, -r + 0.14);
    hood.rotation.x = 0.42;
    cowlGroup.add(hood);
    const vaneLeft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.45), grillMat);
    vaneLeft.position.set(-0.5, 0.17, -r + 0.34);
    cowlGroup.add(vaneLeft);
    const vaneRight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.45), grillMat);
    vaneRight.position.set(0.5, 0.17, -r + 0.34);
    cowlGroup.add(vaneRight);
    cowlGroup.position.set(x, 0, z);
    cowlGroup.rotation.y = Math.atan2(dx, dz);
    group.add(cowlGroup);

    const light = new THREE.PointLight(0x49c4e4, 0.9, 4.5, 2); light.position.set(x, 0.75, z); group.add(light);
    h.v = { padMat, arrow: rotor, light, innerMat };
    hazards.push(h);
  };
  mkPad(-7.0, 3.2, 0.9095, -0.4158);
  mkPad(6.8, -4.8, -0.817, 0.5767);

  // leak zone (low bubble puddle + slow spreading ripples; active hazard, no burst visuals)
  const leakRings: { mat: THREE.MeshBasicMaterial; mesh: THREE.Mesh; ph: number }[] = [];
  {
    const h: HazardDef = { id: id++, kind: 'leak', x: 5.375, z: -2.0, r: 0, hw: 2.0, hd: 0.85, period: 0, offset: 0, label: '渗水低压区' };
    const leakTex = canvasTexture(256, 128, (ctx) => {
      ctx.fillStyle = '#0a2436'; ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = 'rgba(120,200,235,0.34)'; ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        ctx.beginPath(); ctx.ellipse(128, 64, 10 + i * 15, 5 + i * 7.5, 0, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(170,225,245,0.3)';
      for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc(Math.random() * 256, Math.random() * 128, 1 + Math.random() * 2.5, 0, 7); ctx.fill(); }
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 248, 120);
    });
    const mat = new THREE.MeshBasicMaterial({ map: leakTex, transparent: true, opacity: 0.36, color: 0x7ba5b8, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 1.7), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(5.375, 0.03, -2.0); group.add(m);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 2.0), new THREE.MeshBasicMaterial({ color: 0x04121c }));
    edge.rotation.x = -Math.PI / 2; edge.position.set(5.375, 0.022, -2.0); group.add(edge);
    // two slow spreading ripple rings (elliptical, matched to the leak footprint)
    for (let i = 0; i < 2; i++) {
      const rm = new THREE.MeshBasicMaterial({ color: 0x6fc4e0, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 0.95, 40), rm);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(5.375, 0.042, -2.0);
      group.add(ring);
      leakRings.push({ mat: rm, mesh: ring, ph: i * 0.5 });
    }
    // breach spot: torn floor plate + dark drain hole
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x09151d, metalness: 0.5, roughness: 0.7 });
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.05, 14), holeMat);
    hole.position.set(5.375, 0.03, -2.0); group.add(hole);
    addBox(group, 0.9, 0.05, 0.16, new THREE.MeshStandardMaterial({ color: 0x27404e, metalness: 0.8, roughness: 0.4 }), 5.375, 0.05, -2.34, false);
    h.v = { mat };
    hazards.push(h);
  }

  // periodic hydro vents (4 states: idle / warn / active / recovery)
  const ventFx: { h: HazardDef; ringMat: THREE.MeshBasicMaterial; ring: THREE.Mesh; warnRing: THREE.Mesh; wm: THREE.MeshBasicMaterial; puff: THREE.Mesh; puffMat: THREE.MeshBasicMaterial; col: THREE.Mesh; colMat: THREE.MeshBasicMaterial; core: THREE.Mesh; coreMat: THREE.MeshBasicMaterial; light: THREE.PointLight; lastBurst: number }[] = [];
  const mkVent = (x: number, z: number, offset: number): void => {
    const r = 2.1;
    const h: HazardDef = { id: id++, kind: 'vent', x, z, r, hw: 0, hd: 0, period: 5.0, offset, label: '高压水柱' };
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x123044, metalness: 0.82, roughness: 0.36 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.2, 0.16, 30), baseMat);
    base.position.set(x, 0.08, z); base.receiveShadow = true; group.add(base);
    const slitMat = new THREE.MeshStandardMaterial({ color: 0x07161f, metalness: 0.7, roughness: 0.52 });
    for (let i = -2; i <= 2; i++) {
      addBox(group, (r - 0.2) * 1.24 - Math.abs(i) * 0.3, 0.05, 0.16, slitMat, x, 0.17, z + i * 0.38, false);
    }
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x3f9cbb, map: deepRingTex, transparent: true, opacity: 0.03, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.08, r * 2.08), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.18, z); group.add(ring);
    const wm = new THREE.MeshBasicMaterial({ color: 0x6fd0ec, map: deepRingTex, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const warnRing = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.12, r * 2.12), wm);
    warnRing.rotation.x = -Math.PI / 2; warnRing.position.set(x, 0.185, z); group.add(warnRing);
    // rising pressure-puff ring (warn steam ring)
    const puffMat = new THREE.MeshBasicMaterial({ color: 0x8fd8f0, map: deepRingTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    const puff = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.4, r * 1.4), puffMat);
    puff.rotation.x = -Math.PI / 2; puff.position.set(x, 0.3, z); group.add(puff);
    const colMat = new THREE.MeshBasicMaterial({ color: 0x5fc4ec, map: deepColTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.54, 5.6, 20, 1, true), colMat);
    col.position.set(x, 2.8, z); group.add(col);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xb8ecff, map: deepColTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.15, r * 0.24, 5.6, 12, 1, true), coreMat);
    core.position.set(x, 2.8, z); group.add(core);
    const light = new THREE.PointLight(0x5fc8e8, 0, 11, 2); light.position.set(x, 1.4, z); group.add(light);
    h.v = { ringMat, ring, warnRing, col, colMat, core, coreMat, light, puff };
    hazards.push(h);
    ventFx.push({ h, ringMat, ring, warnRing, wm, puff, puffMat, col, colMat, core, coreMat, light, lastBurst: -1 });
  };
  mkVent(-5.4, -5.3, 0);
  mkVent(5.0, 4.5, 2.5);

  // breakable corroded cargo crates (cyan straps dimmed; 4 damage stages: intact / rusted / cracked / crumbled)
  const crateMetal = new THREE.MeshStandardMaterial({ color: 0x17374a, metalness: 0.76, roughness: 0.42 });
  const crateMetal2 = new THREE.MeshStandardMaterial({ color: 0x11293a, metalness: 0.8, roughness: 0.44 });
  const crateRust = new THREE.MeshStandardMaterial({ color: 0x5e3c22, roughness: 0.88, metalness: 0.22 });
  const crackTex = canvasTexture(128, 128, (ctx) => {
    ctx.clearRect(0, 0, 128, 128);
    ctx.lineCap = 'round';
    const crack = (x: number, y: number, len: number, ang: number, depth: number): void => {
      let px = x, py = y;
      for (let i = 0; i < len; i++) {
        const step = 6 + Math.random() * 9;
        ang += (Math.random() - 0.5) * 0.9;
        const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
        ctx.strokeStyle = 'rgba(2,7,10,0.9)'; ctx.lineWidth = Math.max(1, 4.2 - depth * 1.2);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
        ctx.strokeStyle = 'rgba(180,225,245,0.22)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + 1, py + 1); ctx.lineTo(nx + 1, ny + 1); ctx.stroke();
        px = nx; py = ny;
        if (depth < 2 && Math.random() < 0.3) crack(px, py, Math.max(2, len * 0.45), ang + (Math.random() < 0.5 ? 0.8 : -0.8), depth + 1);
      }
    };
    crack(12, 120, 6, -0.9, 0);
    crack(120, 40, 5, 2.4, 0);
    crack(44, 4, 4, 1.2, 1);
    crack(92, 122, 4, -1.7, 1);
  });
  const rustMatProto = new THREE.MeshBasicMaterial({ color: 0x7a4c28, transparent: true, opacity: 0, depthWrite: false });
  const crackMatProto = new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const debrisMat = new THREE.MeshStandardMaterial({ color: 0x102633, metalness: 0.7, roughness: 0.55 });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x04090d });
  const crateStages: { o: Obstacle; rust: THREE.Mesh[]; rustMat: THREE.MeshBasicMaterial; debris: THREE.Mesh[]; dark: THREE.Mesh; bandMat: THREE.MeshStandardMaterial; ph: number }[] = [];
  let crateSeq = 0;
  const mkCrate = (x: number, z: number): void => {
    const g = new THREE.Group();
    addBox(g, 1.7, 1.6, 1.7, crateMetal, 0, 0.8, 0);
    // edge frame
    for (const [ex, ez] of [[-0.78, -0.78], [0.78, -0.78], [-0.78, 0.78], [0.78, 0.78]]) addBox(g, 0.16, 1.64, 0.16, crateMetal2, ex, 0.8, ez);
    addBox(g, 1.78, 0.16, 1.78, crateMetal2, 0, 1.62, 0);
    addBox(g, 1.78, 0.14, 1.78, crateMetal2, 0, 0.07, 0);
    // status bands (dim cyan) — per-crate material so damage can flicker it
    const bandMat = emissiveMat(0x36b8dc, 0.55, 0.42);
    addBox(g, 1.74, 0.1, 1.74, bandMat, 0, 1.28, 0, false);
    addBox(g, 1.74, 0.07, 1.74, bandMat, 0, 0.4, 0, false);
    addBox(g, 1.56, 0.2, 0.08, bandMat, 0, 0.84, 0.87, false);
    // light rust patches (always visible, low contrast)
    addBox(g, 0.5, 0.3, 0.06, crateRust, 0.42, 0.62, 0.87, false);
    addBox(g, 0.34, 0.5, 0.06, crateRust, -0.44, 1.0, -0.87, false);
    // top valve
    addCyl(g, 0.16, 0.16, 0.14, 10, crateMetal2, 0.45, 1.76, 0.35);
    // stage 1+: rust halos on the 4 sides
    const rust: THREE.Mesh[] = [];
    const crateRustMat = rustMatProto.clone();
    const rustDefs: Array<[number, number, number, number, number]> = [[0.62, 0.42, 0, 0.876, 0], [0.5, 0.36, 0.876, 0, Math.PI / 2], [0.55, 0.4, -0.876, 0, -Math.PI / 2], [0.48, 0.34, 0, -0.876, Math.PI]];
    for (const [w, hh, px, pz, ry] of rustDefs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), crateRustMat);
      m.position.set(px + (ry === 0 ? 0 : -Math.sign(px) * 0.004), ry === 0 ? 0.95 : 0.62, pz + (ry === 0 ? -Math.sign(pz) * 0.004 : 0));
      m.rotation.y = ry;
      m.visible = false;
      g.add(m);
      rust.push(m);
    }
    // stage 2+: cracks driven by battle's stage machine (materials registered in obstacle.dmgFx.sideMats)
    const crackMats: THREE.MeshBasicMaterial[] = [];
    const mkCrack = (pw: number, px: number, pz: number, rotY: number): void => {
      const mat = crackMatProto.clone();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, 1.5), mat);
      m.position.set(px, 0.8, pz);
      m.rotation.y = rotY;
      g.add(m);
      crackMats.push(mat);
    };
    mkCrack(1.7, 0, 0.876, 0);
    mkCrack(1.7, 0, -0.876, Math.PI);
    mkCrack(1.7, 0.876, 0, Math.PI / 2);
    mkCrack(1.7, -0.876, 0, -Math.PI / 2);
    // stage 3: ruptured top (dark interior) + debris chunks around the base
    const dark = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.07, 1.56), darkMat);
    dark.position.set(0, 1.66, 0); dark.visible = false; g.add(dark);
    const debris: THREE.Mesh[] = [];
    for (const [bx, bz, bs] of [[0.98, 0.52, 0.3], [-0.92, -0.64, 0.26], [0.36, -1.02, 0.2]] as [number, number, number][]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(bs, bs * 0.7, bs), debrisMat);
      d.position.set(bx, bs * 0.35, bz);
      d.rotation.y = bx * 1.7 + bz;
      d.visible = false;
      g.add(d);
      debris.push(d);
    }
    g.position.set(x, 0, z); group.add(g);
    const o: Obstacle = { id: id++, x, z, hw: 0.9, hd: 0.9, hp: 40, maxHp: 40, breakable: true, alive: true, mesh: g, baseY: 0, dmgFx: { sideMats: crackMats, stage: -1 } };
    obstacles.push(o);
    crateStages.push({ o, rust, rustMat: crateRustMat, debris, dark, bandMat, ph: crateSeq++ * 1.9 });
  };
  mkCrate(-3.90625, -1.40625);
  mkCrate(8.75, -2.65625);
  mkCrate(-0.78125, -5.9375);
  mkCrate(0.78125, 6.09375);

  const spawns: [{ x: number; z: number }, { x: number; z: number }] = [{ x: -9.5, z: -2.5 }, { x: 9.5, z: 2.5 }];

  let leakBurstAcc = 0;
  let ventAcc = 0;

  return {
    mapId: 'deepsea', def, group, bounds, obstacles, hazards, spawns, environment: env,
    update(time, dt) {
      env.update(time, dt);
      seaTex.offset.x = (time * 0.008) % 1;
      seaTex.offset.y = (time * 0.004) % 1;
      waterTex.offset.y = (-time * 0.22) % 1;
      causticTex.offset.x = (time * 0.018) % 1;
      causticTex.offset.y = (time * 0.011) % 1;
      causticMat.opacity = 0.09 + 0.025 * Math.sin(time * 1.8);
      waterMat.emissiveIntensity = 0.32 + 0.07 * Math.sin(time * 1.9);
      stripMat.emissiveIntensity = 0.58 + 0.1 * Math.sin(time * 2.0);
      mossMat.emissiveIntensity = 0.38 + 0.1 * Math.sin(time * 1.4);
      shaftMat.opacity = 0.026 + 0.01 * Math.sin(time * 1.1);
      centerRingMat.opacity = 0.4 + 0.08 * Math.sin(time * 1.6);
      for (let i = 0; i < shafts.length; i++) {
        shafts[i].rotation.z = Math.sin(time * 0.5 + i) * 0.04;
      }
      // leak: slow spreading ripples + low bubble trickle
      for (let i = 0; i < leakRings.length; i++) {
        const lr = leakRings[i];
        const s = (((time / 3.6 + lr.ph) % 1) + 1) % 1;
        const sc = 0.3 + s * 1.65;
        lr.mesh.scale.set(sc, sc * 0.44, 1);
        lr.mat.opacity = 0.12 * Math.sin(s * Math.PI);
      }
      leakBurstAcc += dt;
      if (leakBurstAcc > 0.45) {
        leakBurstAcc = 0;
        for (const h of hazards) {
          if (h.kind === 'leak') {
            if (Math.random() < 0.6) env.bubbles?.bubbleBurst(h.x + (Math.random() - 0.5) * h.hw * 1.5, 0.08, h.z + (Math.random() - 0.5) * h.hd * 1.2, 1, 0.5);
          } else if (h.kind === 'pad') {
            env.bubbles?.bubbleBurst(h.x + (Math.random() - 0.5) * 0.9, 0.18, h.z + (Math.random() - 0.5) * 0.9, 1, 1.4);
          }
        }
      }
      for (const h of hazards) {
        if (h.kind === 'pad' && h.v) {
          const mat = h.v.padMat as THREE.MeshBasicMaterial;
          mat.opacity = 0.09 + 0.04 * Math.sin(time * 3.0 + h.x);
          (h.v.innerMat as THREE.MeshBasicMaterial).opacity = 0.05 + 0.03 * Math.sin(time * 3.0 + h.x + 1.2);
          (h.v.arrow as THREE.Object3D).rotation.y += dt * 7.5;
          (h.v.light as THREE.PointLight).intensity = 0.8 + 0.25 * Math.sin(time * 3.0 + h.x);
        } else if (h.kind === 'leak' && h.v) {
          const mat = h.v.mat as THREE.MeshBasicMaterial;
          mat.opacity = 0.34 + 0.05 * Math.sin(time * 1.9);
        }
      }
      // vents: four-state visuals
      ventAcc += dt;
      const ventTick = ventAcc > 0.15;
      if (ventTick) ventAcc = 0;
      for (let i = 0; i < ventFx.length; i++) {
        const fx = ventFx[i];
        const c = hazardCycle(fx.h, time);
        if (c.state === 'warn') {
          fx.ringMat.opacity = 0.26 + 0.3 * c.k;
          fx.ring.scale.setScalar(1);
          fx.warnRing.visible = true;
          const sc = 0.3 + 0.7 * c.k; fx.warnRing.scale.set(sc, sc, sc);
          fx.wm.opacity = 0.1 + 0.26 * c.k;
          fx.puff.visible = true;
          const ps = 0.5 + 0.85 * c.k;
          fx.puff.scale.set(ps, ps, ps);
          fx.puff.position.y = 0.3 + 0.55 * c.k;
          fx.puffMat.opacity = 0.22 * Math.sin(c.k * Math.PI * 0.9);
          fx.colMat.opacity = 0.03 + 0.05 * c.k;
          fx.coreMat.opacity = 0;
          fx.col.scale.y = 0.35 + 0.15 * c.k;
          fx.core.scale.y = fx.col.scale.y;
          fx.light.intensity = 2.6 * c.k;
        } else if (c.state === 'active') {
          fx.ringMat.opacity = 0.52;
          fx.ring.scale.setScalar(1.03);
          fx.warnRing.visible = true; fx.warnRing.scale.set(1.03, 1.03, 1.03); fx.wm.opacity = 0.3;
          fx.puff.visible = false; fx.puffMat.opacity = 0;
          const yk = Math.min(1, c.k * 4) * (1 - Math.max(0, (c.k - 0.75) / 0.25) * 0.5);
          fx.colMat.opacity = 0.2 * yk; fx.coreMat.opacity = 0.28 * yk;
          const sy = 0.86 + 0.18 * Math.sin(time * 30);
          fx.col.scale.y = sy; fx.core.scale.y = sy;
          fx.col.position.y = 2.8 * sy; fx.core.position.y = 2.8 * sy;
          fx.light.intensity = 7 * yk;
          if (ventTick) {
            env.bubbles?.bubbleBurst(fx.h.x + (Math.random() - 0.5) * 1.4, 0.3, fx.h.z + (Math.random() - 0.5) * 1.4, 2, 2.4);
          }
        } else if (c.state === 'recovery') {
          const k = c.k; // 1 -> 0
          fx.ringMat.opacity = 0.2 + 0.2 * k;
          fx.ring.scale.setScalar(1 + 0.02 * k);
          fx.warnRing.visible = false; fx.wm.opacity = 0;
          fx.puff.visible = true;
          const ps = 0.95 + 0.3 * (1 - k);
          fx.puff.scale.set(ps, ps, ps);
          fx.puff.position.y = 0.55 + 0.7 * (1 - k);
          fx.puffMat.opacity = 0.2 * k;
          fx.colMat.opacity = 0.06 * k; fx.coreMat.opacity = 0.08 * k;
          const sy = 0.4 + 0.45 * k;
          fx.col.scale.y = sy; fx.core.scale.y = sy;
          fx.col.position.y = 2.8 * sy; fx.core.position.y = 2.8 * sy;
          fx.light.intensity = 4 * k;
          if (ventTick && k > 0.45) {
            env.bubbles?.bubbleBurst(fx.h.x + (Math.random() - 0.5) * 1.0, 0.25, fx.h.z + (Math.random() - 0.5) * 1.0, 1, 1.4);
          }
        } else {
          fx.ringMat.opacity = 0.03;
          fx.ring.scale.setScalar(1);
          fx.warnRing.visible = false; fx.wm.opacity = 0;
          fx.puff.visible = false; fx.puffMat.opacity = 0;
          fx.colMat.opacity = 0; fx.coreMat.opacity = 0;
          fx.col.scale.y = 0.3; fx.core.scale.y = 0.3;
          fx.col.position.y = 0.84; fx.core.position.y = 0.84;
          fx.light.intensity = 0;
        }
      }
      // crates: 4 damage stages (0 intact / 1 rusted / 2 cracked / 3 crumbled)
      for (let i = 0; i < crateStages.length; i++) {
        const cs = crateStages[i];
        const st = Math.max(0, cs.o.dmgFx?.stage ?? 0);
        const rv = st >= 1;
        for (let k = 0; k < cs.rust.length; k++) cs.rust[k].visible = rv;
        cs.rustMat.opacity = rv ? 0.5 : 0;
        for (let k = 0; k < cs.debris.length; k++) cs.debris[k].visible = st >= 3;
        cs.dark.visible = st >= 3;
        const flick = st >= 3 ? 0 : st === 2 ? 0.55 + 0.45 * Math.sin(time * 17 + cs.ph) * Math.sin(time * 5.3 + cs.ph) : 0.85 + 0.15 * Math.sin(time * 2.1 + cs.ph);
        cs.bandMat.emissiveIntensity = (0.55 - st * 0.12) * flick;
      }
    },
    dispose() { env.dispose(); decals.dispose(); disposeArenaGroup(group); },
  };
}

/* ============================================================
 *  MAP 3 : CYBER CORE  (高空屋顶 + 湿面霓虹 + 空调机组/线缆/天线/全息屏)
 * ============================================================ */
