import * as THREE from 'three';
import { createSurface, tileGeometry, artRandom, loadSurfaceTexture } from '../../art/materials/Surface';
import { publicUrl } from '../../assetUrl';
import type { MapDef } from '../../config';
import { canvasTexture, disposeArenaGroup, addBox, addCyl, emissiveMat } from '../shared/ArenaBuilder';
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

  const random = artRandom(532090);
  const floorMat = createSurface('lava');
  const floor = new THREE.Mesh(tileGeometry(new THREE.CylinderGeometry(12, 12.4, 0.7, 64), 6, 6), floorMat);
  floor.name = 'arena-deck';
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

  // Mirror the molten texture at the boundaries. A radial alpha ramp blends the
  // moving apron into the distant foundry instead of a hard horizontal edge.
  const lavaTex = loadSurfaceTexture(publicUrl('/art/textures/env_magma.webp'), '#b93e10');
  lavaTex.wrapS = lavaTex.wrapT = THREE.MirroredRepeatWrapping;
  lavaTex.repeat.set(4.3, 4.3);
  const rimFade = canvasTexture(128, 128, ctx => {
    const g = ctx.createRadialGradient(64, 64, 26, 64, 64, 64);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.56, '#888');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  rimFade.colorSpace = THREE.NoColorSpace;
  const lavaMat = new THREE.MeshStandardMaterial({
    map: lavaTex, emissiveMap: lavaTex, emissive: new THREE.Color(0xffce9e), emissiveIntensity: 0.82,
    roughness: 0.76, metalness: 0.02, alphaMap: rimFade, transparent: true, depthWrite: false,
  });
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(66, 66), lavaMat);
  lava.renderOrder = -20;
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
    for (let i = 0; i < 10; i++) ctx.fillRect(8 + random() * 104, random() * 256, 4 + random() * 8, 18 + random() * 46);
    ctx.fillStyle = 'rgba(60,12,4,0.5)';
    for (let i = 0; i < 14; i++) ctx.fillRect(random() * 128, random() * 256, 3, 12 + random() * 26);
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

  const basaltMat = createSurface('basalt');
  const basaltMat2 = basaltMat.clone();
  basaltMat2.color.set(0xaf9f98);
  const emberRingMat = new THREE.MeshBasicMaterial({ color: 0xb85a24, transparent: true, opacity: 0.13, side: THREE.DoubleSide });
  const emberRingGeo = new THREE.RingGeometry(1.1, 1.45, 16);
  const mkBaseCluster = (cx: number, cz: number, n: number, scale: number): void => {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = random() * Math.PI * 2, rr = random() * 1.5 * scale;
      const h = (2.2 + random() * 3.2) * scale;
      const rad = (0.42 + random() * 0.34) * scale;
      const col = addCyl(g, rad, rad * 1.08, h, 6, i % 2 ? basaltMat : basaltMat2, Math.cos(a) * rr, h / 2 - 0.9, Math.sin(a) * rr);
      col.rotation.y = random() * 3;
    }
    const ring = new THREE.Mesh(emberRingGeo, emberRingMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = -1.05; ring.scale.setScalar(scale); g.add(ring);
    g.position.set(cx, 0, cz);
    group.add(g);
  };
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.9;
    mkBaseCluster(Math.cos(a) * 19.5, Math.sin(a) * 19.5, 5, 0.78 + (i % 2) * 0.35);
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
      const x = 18 + i * 30 + random() * 8;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x - 9 + random() * 18, 48); ctx.lineTo(x - 7 + random() * 14, 96); ctx.stroke();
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
      ctx.fillStyle = `rgba(30,8,4,${0.25 + random() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(random() * 128, random() * 128, 4 + random() * 10, 2 + random() * 4, random() * 3, 0, Math.PI * 2);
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
  const rockMat = basaltMat;
  const rockMat2 = basaltMat2;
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
      lavaTex.offset.x = (time * 0.003) % 2;
      lavaTex.offset.y = (time * 0.006) % 2;
      lavaMat.emissiveIntensity = 0.82 + 0.08 * Math.sin(time * 1.2);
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
