import * as THREE from 'three';
import type { MapDef } from '../../config';
import { canvasTexture, noiseDots, disposeArenaGroup, addBox, addCyl, emissiveMat } from '../shared/ArenaBuilder';
import { hazardCycle, type ArenaBase, type Obstacle, type HazardDef } from '../shared/ArenaTypes';
import { softColumnTexture, tacticalRingTexture } from '../shared/HazardArt';
import { ArenaEnvironmentImpl } from '../../art/vegetation/VegetationRegistry';
import { DecalLibrary } from '../../art/materials/DecalLibrary';
export function buildLava(def: MapDef): ArenaBase {
  const group = new THREE.Group();
  const bounds = { type: 'circle' as const, r: 12 };
  const obstacles: Obstacle[] = [];
  const hazards: HazardDef[] = [];
  let id = 0;

  // ---- floor: large low-frequency basalt flags + forged central inlay (diamond, not ring-shaped) ----
  const floorTex = canvasTexture(1024, 1024, (ctx) => {
    ctx.fillStyle = '#2f2723'; ctx.fillRect(0, 0, 1024, 1024);
    const R = 118;
    const hs = Math.sqrt(3) * R;
    const shades = ['#473c36', '#53463f', '#3f3530', '#4c4039', '#443932'];
    let row = 0;
    for (let y = -R; y < 1024 + R; y += hs * 0.5) {
      const off = row % 2 ? R * 1.5 : 0;
      for (let x = -R * 2; x < 1024 + R * 2; x += R * 3) {
        const cx = x + off, cy = y;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i + Math.PI / 6;
          const px = cx + Math.cos(a) * (R - 5), py = cy + Math.sin(a) * (R - 5);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
        ctx.fill();
        ctx.strokeStyle = 'rgba(10,6,5,0.55)'; ctx.lineWidth = 5; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,214,176,0.08)'; ctx.lineWidth = 2; ctx.stroke();
        // sparse pores only (no busy speckle)
        ctx.fillStyle = 'rgba(12,7,5,0.34)';
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          ctx.arc(cx + (Math.random() - 0.5) * R * 0.8, cy + (Math.random() - 0.5) * R * 0.8, 2 + Math.random() * 4, 0, 7);
          ctx.fill();
        }
      }
      row++;
    }
    // rare faint cooling hairlines in the outer basin
    for (let i = 0; i < 8; i++) {
      const a0 = Math.random() * Math.PI * 2;
      const rr = 300 + Math.random() * 160;
      let lx = 512 + Math.cos(a0) * rr, ly = 512 + Math.sin(a0) * rr;
      ctx.strokeStyle = 'rgba(255,124,48,0.32)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(lx, ly);
      for (let k = 0; k < 3; k++) { lx += (Math.random() - 0.5) * 34; ly += (Math.random() - 0.5) * 34; ctx.lineTo(lx, ly); }
      ctx.stroke();
    }
    // central forged inlay: big steel diamond + cross bars + rivets (deliberately not a circular emblem)
    ctx.save();
    ctx.translate(512, 512);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#4d3f37'; ctx.fillRect(-150, -150, 300, 300);
    ctx.strokeStyle = 'rgba(10,6,5,0.6)'; ctx.lineWidth = 6; ctx.strokeRect(-150, -150, 300, 300);
    ctx.fillStyle = '#3c312b'; ctx.fillRect(-122, -122, 244, 244);
    ctx.strokeStyle = 'rgba(226,152,92,0.20)'; ctx.lineWidth = 3; ctx.strokeRect(-122, -122, 244, 244);
    // corner gusset plates
    ctx.fillStyle = '#493b32';
    for (const [gx, gy] of [[-150, -150], [100, -150], [-150, 100], [100, 100]]) ctx.fillRect(gx, gy, 50, 50);
    // copper cross inlay (deliberately dim & slim so it never rivals hazard telegraphs)
    ctx.fillStyle = '#4a3529';
    ctx.fillRect(-14, -122, 28, 244); ctx.fillRect(-122, -14, 244, 28);
    ctx.fillStyle = 'rgba(196,122,66,0.30)';
    ctx.fillRect(-2, -122, 4, 244); ctx.fillRect(-122, -2, 244, 4);
    // rivets along the diamond frame
    ctx.fillStyle = 'rgba(255,226,190,0.26)';
    for (let i = -2; i <= 2; i++) {
      for (const [rx, ry] of [[i * 52, -142], [i * 52, 142], [-142, i * 52], [142, i * 52]]) {
        ctx.beginPath(); ctx.arc(rx, ry, 5, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
    // soft wear vignette towards the rim
    const cg = ctx.createRadialGradient(512, 512, 150, 512, 512, 512);
    cg.addColorStop(0, 'rgba(0,0,0,0)'); cg.addColorStop(0.7, 'rgba(0,0,0,0.1)'); cg.addColorStop(1, 'rgba(0,0,0,0.36)');
    ctx.fillStyle = cg; ctx.fillRect(0, 0, 1024, 1024);
    noiseDots(ctx, 1024, 1024, 420, 0.06);
  });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8, metalness: 0.2, color: 0xffffff });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(12, 12.4, 0.7, 64), floorMat);
  floor.position.y = -0.35;
  floor.receiveShadow = true;
  group.add(floor);

  // rim torus + dim ember studs (edge warning band, restrained)
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x1e1815, metalness: 0.6, roughness: 0.5 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(12.1, 0.28, 10, 72), rimMat);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.05; group.add(rim);
  const studMat = emissiveMat(0xc86a2c, 0.5, 0.45);
  const studGeo = new THREE.BoxGeometry(0.2, 0.14, 0.46);
  const studs = new THREE.InstancedMesh(studGeo, studMat, 20);
  const studDummy = new THREE.Object3D();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    studDummy.position.set(Math.cos(a) * 12.15, 0.27, Math.sin(a) * 12.15);
    studDummy.rotation.set(0, -a, 0);
    studDummy.updateMatrix();
    studs.setMatrixAt(i, studDummy.matrix);
  }
  studs.instanceMatrix.needsUpdate = true;
  group.add(studs);

  // ---- lava ocean with crust plates (emissive pulled down so the orange never clips) ----
  const lavaTex = canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = '#150503'; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * 512, y = Math.random() * 512, r = 8 + Math.random() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const hot = Math.random();
      g.addColorStop(0, hot > 0.84 ? 'rgba(235,150,70,0.5)' : 'rgba(185,66,20,0.42)');
      g.addColorStop(0.5, 'rgba(110,28,10,0.26)');
      g.addColorStop(1, 'rgba(30,7,4,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    // dark crust plates with faint glowing rims
    for (let i = 0; i < 24; i++) {
      const cx = Math.random() * 512, cy = Math.random() * 512, R = 30 + Math.random() * 44;
      ctx.beginPath();
      const n = 5 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const rr = R * (0.7 + Math.random() * 0.5);
        const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(26,8,5,0.94)'; ctx.fill();
      ctx.strokeStyle = 'rgba(220,110,44,0.34)'; ctx.lineWidth = 2; ctx.stroke();
    }
  }, true);
  lavaTex.repeat.set(4, 4);
  const lavaMat = new THREE.MeshStandardMaterial({ map: lavaTex, emissiveMap: lavaTex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.4, roughness: 0.65, metalness: 0.1 });
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), lavaMat);
  lava.rotation.x = -Math.PI / 2;
  lava.position.y = -1.15;
  group.add(lava);
  // central magma light: reach pulled back to the arena rim, intensity in the 14–24 budget
  const lavaLight = new THREE.PointLight(0xff6a1a, 18, 30, 1.8);
  lavaLight.position.set(0, -0.4, 0);
  group.add(lavaLight);

  // ---- lava falls at arena edge (pouring into the ocean) ----
  const fallTex = canvasTexture(128, 256, (ctx) => {
    ctx.clearRect(0, 0, 128, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#e8b878'); g.addColorStop(0.25, '#d87a30'); g.addColorStop(0.65, '#b8431a'); g.addColorStop(1, '#5a180a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = 'rgba(255,220,170,0.5)';
    for (let i = 0; i < 10; i++) ctx.fillRect(8 + Math.random() * 104, Math.random() * 256, 4 + Math.random() * 8, 18 + Math.random() * 46);
    ctx.fillStyle = 'rgba(60,12,4,0.5)';
    for (let i = 0; i < 14; i++) ctx.fillRect(Math.random() * 128, Math.random() * 256, 3, 12 + Math.random() * 26);
    // fade sides + tail to transparent so the stream reads as molten flow, not a solid card
    ctx.globalCompositeOperation = 'destination-in';
    const hg = ctx.createLinearGradient(0, 0, 128, 0);
    hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(0.24, 'rgba(0,0,0,1)'); hg.addColorStop(0.76, 'rgba(0,0,0,1)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, 0, 128, 256);
    const vg = ctx.createLinearGradient(0, 0, 0, 256);
    vg.addColorStop(0, 'rgba(0,0,0,1)'); vg.addColorStop(0.5, 'rgba(0,0,0,1)'); vg.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, 128, 256);
    ctx.globalCompositeOperation = 'source-over';
  }, true);
  fallTex.repeat.set(1, 2);
  const fallMat = new THREE.MeshStandardMaterial({ map: fallTex, emissiveMap: fallTex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.5, roughness: 0.55, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  const falls: { m: THREE.Mesh; a: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.55;
    // molten spillway slab from floor edge into ocean
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 5.2), fallMat);
    spill.position.set(Math.cos(a) * 14.9, -0.15, Math.sin(a) * 14.9);
    spill.rotation.order = 'YXZ';
    spill.rotation.y = -a + Math.PI / 2;
    spill.rotation.x = -Math.PI / 2 - 1.05;
    group.add(spill);
    // vertical lava fall curtain
    const cur = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.4), fallMat);
    cur.position.set(Math.cos(a) * 13.35, 0.15, Math.sin(a) * 13.35);
    cur.rotation.y = -a + Math.PI / 2;
    group.add(cur);
    // rock lip
    const lipMat = new THREE.MeshStandardMaterial({ color: 0x181210, roughness: 0.92, metalness: 0.05, flatShading: true });
    const lip = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), lipMat);
    lip.position.set(Math.cos(a) * 12.6, 0.1, Math.sin(a) * 12.6);
    lip.scale.set(1.5, 0.7, 1.0);
    lip.rotation.y = -a;
    lip.castShadow = true;
    group.add(lip);
    falls.push({ m: cur, a });
  }

  // ---- outer decor: basalt column clusters + jagged peaks pushed far out & darkened (fog does the rest) ----
  const basaltMat = new THREE.MeshStandardMaterial({ color: 0x1c1614, roughness: 0.94, metalness: 0.06, flatShading: true });
  const basaltMat2 = new THREE.MeshStandardMaterial({ color: 0x14100f, roughness: 0.95, metalness: 0.05, flatShading: true });
  const emberRingMat = new THREE.MeshBasicMaterial({ color: 0xb85a24, transparent: true, opacity: 0.13, side: THREE.DoubleSide });
  const emberRingGeo = new THREE.RingGeometry(1.1, 1.45, 16);
  const mkBaseCluster = (cx: number, cz: number, n: number, scale: number): void => {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.random() * 1.5 * scale;
      const h = (2.2 + Math.random() * 3.2) * scale;
      const rad = (0.42 + Math.random() * 0.34) * scale;
      const col = addCyl(g, rad, rad * 1.08, h, 6, i % 2 ? basaltMat : basaltMat2, Math.cos(a) * rr, h / 2 - 0.9, Math.sin(a) * rr);
      col.rotation.y = Math.random() * 3;
    }
    const ring = new THREE.Mesh(emberRingGeo, emberRingMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = -1.05; ring.scale.setScalar(scale); g.add(ring);
    g.position.set(cx, 0, cz);
    group.add(g);
  };
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.9;
    mkBaseCluster(Math.cos(a) * 19.5, Math.sin(a) * 19.5, 5, 1.2 + (i % 2) * 0.4);
  }
  // jagged rock peaks far out (pushed further + darkened so distance + fog sink them)
  const peakMat = new THREE.MeshStandardMaterial({ color: 0x0f0c0b, roughness: 0.96, metalness: 0.03, flatShading: true });
  const fissureMat = emissiveMat(0xb85a20, 0.7, 0.5);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2;
    const rr = 27 + (i % 3) * 5.5;
    const h = 8 + ((i * 37) % 8);
    const p = new THREE.Mesh(new THREE.ConeGeometry(2.4 + (i % 3) * 1.0, h, 5), peakMat);
    p.position.set(Math.cos(a) * rr, h / 2 - 1.4, Math.sin(a) * rr);
    p.rotation.y = i * 0.7;
    group.add(p);
    // faint fissure strips on a few peaks only
    if (i % 3 === 0) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, h * 0.4, 0.16), fissureMat);
      strip.position.set(Math.cos(a) * (rr - 1.6), h * 0.2 - 1.0, Math.sin(a) * (rr - 1.6));
      group.add(strip);
    }
  }

  // ---- hazards ----
  const crackTex = canvasTexture(256, 96, (ctx) => {
    ctx.clearRect(0, 0, 256, 96);
    const g = ctx.createLinearGradient(0, 0, 0, 96);
    g.addColorStop(0, 'rgba(50,10,3,0)');
    g.addColorStop(0.24, 'rgba(236,100,30,0.78)');
    g.addColorStop(0.5, 'rgba(255,190,110,0.92)');
    g.addColorStop(0.76, 'rgba(236,100,30,0.78)');
    g.addColorStop(1, 'rgba(50,10,3,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = 'rgba(24,5,2,0.92)'; ctx.lineWidth = 3.5;
    for (let i = 0; i < 8; i++) {
      const x = 18 + i * 30 + Math.random() * 8;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x - 9 + Math.random() * 18, 48); ctx.lineTo(x - 7 + Math.random() * 14, 96); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(16,4,2,0.6)';
    ctx.fillRect(0, 0, 256, 16); ctx.fillRect(0, 80, 256, 16);
  });
  const mkLavaStrip = (x: number, z: number, hw: number, hd: number): HazardDef => {
    const h: HazardDef = { id: id++, kind: 'lava', x, z, r: 0, hw, hd, period: 0, offset: 0, label: '岩浆裂缝' };
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 + 0.5, hd * 2 + 0.5), new THREE.MeshBasicMaterial({ color: 0x120504 }));
    edge.rotation.x = -Math.PI / 2; edge.position.set(x, 0.02, z);
    group.add(edge);
    const mat = new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0.6, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hd * 2), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z);
    group.add(m);
    // forged iron channel curbing (neat industrial framing instead of scattered rocks)
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x1e1918, metalness: 0.72, roughness: 0.56 });
    for (const side of [-1, 1]) {
      addBox(group, hw * 2 + 0.52, 0.12, 0.18, curbMat, x, 0.06, z + side * (hd + 0.18));
    }
    for (const end of [-1, 1]) {
      addBox(group, 0.22, 0.14, hd * 2 + 0.52, curbMat, x + end * (hw + 0.18), 0.07, z);
    }
    // iron bridge ribs spanning the magma trench
    for (let i = -2; i <= 2; i++) {
      addBox(group, 0.09, 0.05, hd * 2 + 0.2, curbMat, x + i * (hw * 0.38), 0.045, z, false);
    }
    const light = new THREE.PointLight(0xff6a1a, 2.5, 6, 2);
    light.position.set(x, 0.5, z);
    group.add(light);
    h.v = { mat, light };
    hazards.push(h);
    return h;
  };
  // two cracks in the outer Q2/Q4 quadrants (clear of the vertical kit lanes)
  mkLavaStrip(-6.4, 3.1, 2.0, 0.55);
  mkLavaStrip(6.4, -3.1, 2.0, 0.55);

  const VENT_R = 2.1;
  interface VentFx {
    h: HazardDef;
    ringMat: THREE.MeshBasicMaterial;
    ring: THREE.Mesh;
    warnMat: THREE.MeshBasicMaterial;
    warnRing: THREE.Mesh;
    emberMat: THREE.MeshBasicMaterial;
    emberRing: THREE.Mesh;
    col: THREE.Mesh;
    colMat: THREE.MeshBasicMaterial;
    core: THREE.Mesh;
    coreMat: THREE.MeshBasicMaterial;
    poolMat: THREE.MeshBasicMaterial;
    light: THREE.PointLight;
    prev: string;
  }
  const ventFx: VentFx[] = [];
  // molten pool: hot core -> orange -> crusted rim (replaces the flat single-colour disc)
  const poolTex = canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, '#ffe6a8');
    g.addColorStop(0.28, '#ff9a3c');
    g.addColorStop(0.62, '#b8401a');
    g.addColorStop(0.86, '#54160a');
    g.addColorStop(1, '#220a05');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    ctx.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = `rgba(30,8,4,${0.25 + Math.random() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * 128, Math.random() * 128, 4 + Math.random() * 10, 2 + Math.random() * 4, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
  const forgeRingTex = tacticalRingTexture('forge');
  const lavaColTex = softColumnTexture();
  const mkVent = (x: number, z: number, offset: number): HazardDef => {
    const h: HazardDef = { id: id++, kind: 'vent', x, z, r: VENT_R, hw: 0, hd: 0, period: 5.2, offset, label: '火山口' };
    const R = VENT_R;
    // forged cast-iron furnace collar + bolted bezel clamps (clean industrial machinery)
    const ironDark = new THREE.MeshStandardMaterial({ color: 0x26201e, metalness: 0.72, roughness: 0.52 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.98, R * 1.12, 0.24, 24), ironDark);
    base.position.set(x, 0.12, z); base.receiveShadow = true; group.add(base);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(R * 0.92, 0.11, 8, 28), new THREE.MeshStandardMaterial({ color: 0x382d28, metalness: 0.78, roughness: 0.42 }));
    bezel.rotation.x = Math.PI / 2; bezel.position.set(x, 0.25, z); bezel.castShadow = true; group.add(bezel);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const clamp = addBox(group, 0.36, 0.18, 0.28, ironDark, x + Math.cos(a) * R * 0.98, 0.24, z + Math.sin(a) * R * 0.98);
      clamp.rotation.y = -a;
    }
    const throat = new THREE.Mesh(new THREE.CircleGeometry(R * 0.8, 28), new THREE.MeshBasicMaterial({ color: 0x1d0d08 }));
    throat.rotation.x = -Math.PI / 2; throat.position.set(x, 0.245, z); group.add(throat);
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, color: 0x4a1c0c });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(R * 0.68, 28), poolMat);
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.248, z); group.add(pool);
    // heavy cast-iron louver exhaust grate across the furnace mouth
    for (let i = -2; i <= 2; i++) {
      const span = Math.sqrt(Math.max(0.2, 1 - Math.pow(i * 0.28, 2))) * R * 1.46;
      addBox(group, span, 0.045, 0.1, ironDark, x, 0.258, z + i * 0.42, false);
    }
    // perimeter pressure seam (hidden at idle, glows under pressure)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xc86e34, map: forgeRingTex, transparent: true, opacity: 0.04, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(R * 2.02, R * 2.02), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.264, z); group.add(ring);
    // warning ring (expands during warn, hot during active)
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xffa458, map: forgeRingTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const warnRing = new THREE.Mesh(new THREE.PlaneGeometry(R * 2.35, R * 2.35), warnMat);
    warnRing.rotation.x = -Math.PI / 2; warnRing.position.set(x, 0.06, z); warnRing.visible = false; group.add(warnRing);
    // feathered heat / fire column + core
    const colMat = new THREE.MeshBasicMaterial({ color: 0xd87434, map: lavaColTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.48, R * 0.72, 4.8, 18, 1, true), colMat);
    col.position.set(x, 2.4, z); group.add(col);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffc882, map: lavaColTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.16, R * 0.3, 4.8, 12, 1, true), coreMat);
    core.position.set(x, 2.4, z); group.add(core);
    // recovery embers: low glowing ring fading out
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xe07a34, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const emberRing = new THREE.Mesh(new THREE.RingGeometry(R * 0.42, R * 0.74, 28), emberMat);
    emberRing.rotation.x = -Math.PI / 2; emberRing.position.set(x, 0.345, z); group.add(emberRing);
    const light = new THREE.PointLight(0xff7e30, 0, 12, 2);
    light.position.set(x, 1.4, z); group.add(light);
    h.v = { ringMat, ring, warnRing, col, colMat, core, coreMat, light, poolMat };
    hazards.push(h);
    ventFx.push({ h, ringMat, ring, warnMat, warnRing, emberMat, emberRing, col, colMat, core, coreMat, poolMat, light, prev: 'idle' });
    return h;
  };
  mkVent(-2.8, -4.7, 0);
  mkVent(2.6, 4.5, 2.6);

  // breakable basalt column clusters ("岩柱") — non-mirror cover in the flanks
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x241d1a, roughness: 0.92, metalness: 0.08, flatShading: true });
  const rockMat2 = new THREE.MeshStandardMaterial({ color: 0x191413, roughness: 0.94, metalness: 0.06, flatShading: true });
  const rockGlow = emissiveMat(0xb85e28, 0.55, 0.5);
  const mkRock = (x: number, z: number): void => {
    const g = new THREE.Group();
    const cols: [number, number, number, number][] = [
      // dx, dz, radius, height
      [0, 0, 0.52, 1.95], [0.5, 0.18, 0.34, 1.15], [-0.42, 0.3, 0.32, 1.3], [0.1, -0.48, 0.3, 0.95],
    ];
    cols.forEach(([dx, dz, r, hgt], i) => {
      const c = addCyl(g, r, r * 1.12, hgt, 6, i % 2 ? rockMat2 : rockMat, dx, hgt / 2, dz);
      c.rotation.y = i * 0.7;
      // jagged cap
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.92, r * 1.1, 6), rockMat2);
      cap.position.set(dx, hgt + r * 0.45, dz);
      cap.rotation.y = i;
      cap.castShadow = true;
      g.add(cap);
    });
    // faint magma fissures embedded between columns (low glow, no blinking core)
    const f1 = addBox(g, 0.12, 0.8, 0.07, rockGlow, 0.2, 0.75, 0.5, false); f1.rotation.z = 0.2;
    const f2 = addBox(g, 0.1, 0.55, 0.07, rockGlow, -0.3, 0.55, 0.55, false); f2.rotation.z = -0.25;
    // scorched base apron
    const apron = new THREE.Mesh(new THREE.CircleGeometry(1.02, 20), new THREE.MeshBasicMaterial({ color: 0x100a08, transparent: true, opacity: 0.5, depthWrite: false }));
    apron.rotation.x = -Math.PI / 2; apron.position.y = 0.022; g.add(apron);
    g.position.set(x, 0, z);
    group.add(g);
    obstacles.push({ id: id++, x, z, hw: 0.95, hd: 0.95, hp: 45, maxHp: 45, breakable: true, alive: true, mesh: g, baseY: 0 });
  };
  mkRock(-7.78, -2.4);
  mkRock(-2.4, 5.39);
  mkRock(8.74, 3.23);

  // art environment: GPU embers + decals + cue-driven bursts
  const decals = new DecalLibrary(group, 6);
  const env = new ArenaEnvironmentImpl('lava', group, { decals });
  env.embers?.setOpacity(0.6);

  const spawns: [{ x: number; z: number }, { x: number; z: number }] = [{ x: -8.9, z: 0 }, { x: 8.9, z: 0 }];

  return {
    mapId: 'lava', def, group, bounds, obstacles, hazards, spawns, environment: env,
    update(time, dt) {
      env.update(time, dt);
      lavaTex.offset.x = (time * 0.006) % 1;
      lavaTex.offset.y = (time * 0.01) % 1;
      lavaMat.emissiveIntensity = 0.38 + 0.04 * Math.sin(time * 1.2);
      lavaLight.intensity = 17 + 3 * Math.sin(time * 1.3);
      studMat.emissiveIntensity = 0.42 + 0.1 * Math.sin(time * 1.9);
      rockGlow.emissiveIntensity = 0.48 + 0.1 * Math.sin(time * 2.0);
      fallTex.offset.y = (-time * 0.55) % 1;
      for (const f of falls) {
        f.m.scale.x = 1 + 0.05 * Math.sin(time * 5 + f.a);
      }
      for (const h of hazards) {
        if (h.kind === 'lava' && h.v) {
          const mat = h.v.mat as THREE.MeshBasicMaterial;
          mat.opacity = 0.55 + 0.1 * Math.sin(time * 2.4 + h.x);
          (h.v.light as THREE.PointLight).intensity = 2.3 + 0.7 * Math.sin(time * 2.6 + h.z);
        }
      }
      for (const v of ventFx) {
        const c = hazardCycle(v.h, time);
        const pulse = 0.5 + 0.5 * Math.sin(time * 14);
        if (c.state === 'warn') {
          // 预警：底座升温，警告环扩张脉冲 + 细蒸汽柱渐起
          v.ringMat.opacity = 0.3 + 0.14 * c.k;
          v.ring.scale.setScalar(1 + 0.015 * pulse);
          v.warnRing.visible = true;
          v.warnRing.scale.setScalar(0.45 + 0.55 * c.k + 0.04 * pulse);
          v.warnMat.opacity = 0.22 + 0.38 * c.k;
          v.colMat.opacity = 0.04 + 0.08 * c.k;
          v.col.scale.y = 0.32 + 0.14 * c.k;
          v.coreMat.opacity = 0;
          v.core.scale.y = 0.3;
          v.light.intensity = 4 * c.k + 2 * pulse;
          v.poolMat.color.setHex(0xd8642a);
          v.emberMat.opacity = 0;
        } else if (c.state === 'active') {
          // 喷发：火柱 + 核心 + 粒子（进入瞬间喷一次）
          if (v.prev !== 'active') {
            const ctx = env.embers;
            if (ctx) ctx.emberBurst(v.h.x, 0.5, v.h.z, 12, 3.6);
          }
          const yk = Math.min(1, c.k * 5) * (1 - Math.max(0, (c.k - 0.72) / 0.28) * 0.7);
          v.ringMat.opacity = 0.52;
          v.ring.scale.setScalar(1.02);
          v.warnRing.visible = true;
          v.warnRing.scale.setScalar(1.05);
          v.warnMat.opacity = 0.46;
          v.colMat.opacity = 0.26 * yk;
          v.coreMat.opacity = 0.42 * yk;
          v.col.scale.y = 0.88 + 0.1 * Math.sin(time * 34);
          v.core.scale.y = v.col.scale.y;
          v.light.intensity = 19 * yk;
          v.poolMat.color.setHex(0xffe2b0);
          v.emberMat.opacity = 0.22 * yk;
        } else if (c.state === 'recovery') {
          // 恢复：余烬渐熄（k 1→0）
          v.ringMat.opacity = 0.42 + 0.1 * (1 - c.k);
          v.ring.scale.setScalar(1.02);
          v.warnRing.visible = false;
          v.warnMat.opacity = 0;
          v.colMat.opacity = 0.09 * c.k * c.k;
          v.col.scale.y = 0.45 + 0.2 * c.k;
          v.coreMat.opacity = 0;
          v.core.scale.y = 0.3;
          v.light.intensity = 6.5 * c.k;
          v.poolMat.color.setHex(c.k > 0.45 ? 0xf59a48 : 0xc04a20);
          v.emberMat.opacity = 0.36 * c.k;
          v.emberRing.scale.setScalar(0.7 + 0.3 * c.k);
        } else {
          // 待机：冷却铸铁排热栅格
          v.ringMat.opacity = 0.04;
          v.ring.scale.setScalar(1);
          v.warnRing.visible = false;
          v.warnMat.opacity = 0;
          v.colMat.opacity = 0;
          v.col.scale.y = 0.3;
          v.coreMat.opacity = 0;
          v.core.scale.y = 0.3;
          v.light.intensity = 0;
          v.poolMat.color.setHex(0x4a1c0c);
          v.emberMat.opacity = 0;
        }
        v.prev = c.state;
      }
    },
    dispose() { env.dispose(); decals.dispose(); disposeArenaGroup(group); },
  };
}

/* ============================================================
 *  MAP 2 : DEEP SEA BAY  (腐蚀钢板 + 圆形舱门 + 玻璃水渠 + 古遗迹 + 冷蓝光柱)
 * ============================================================ */
