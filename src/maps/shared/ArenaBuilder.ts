import * as THREE from 'three';
import { artRandom, getSurfaceFiltering } from '../../art/materials/Surface';
export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = getSurfaceFiltering();
  return t;
}

export function noiseDots(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, light = false): void {
  const random = artRandom(w * 17 + h * 11 + n + Number(light));
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${random() * alpha})`;
    ctx.fillRect(random() * w, random() * h, 1 + random() * 2, 1 + random() * 2);
  }
}

export function makeGlowSprite(color: string, size = 64): THREE.CanvasTexture {
  return canvasTexture(size, size, (ctx) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.4, color.replace('rgb', 'rgba').replace(')', ',0.5)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
}

function collectArenaTexture(v: unknown, texs: Set<THREE.Texture>, rts: Set<THREE.WebGLRenderTarget>): void {
  if (!v || typeof v !== 'object') return;
  const rt = v as THREE.WebGLRenderTarget;
  if (rt.isRenderTarget) { rts.add(rt); return; }
  const tex = v as THREE.Texture;
  // RenderTarget 自带的颜色纹理由 RT 自己释放，避免重复 dispose
  if (tex.isTexture && !tex.isRenderTargetTexture && !tex.userData.persistent) texs.add(tex);
}

/** Disposes every GPU resource reachable from an arena subtree: geometry, materials, plain + ShaderMaterial uniform textures, render targets. */
export function disposeArenaGroup(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  const rts = new Set<THREE.WebGLRenderTarget>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) geos.add(mesh.geometry);
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach(x => mats.add(x));
    else if (m) mats.add(m);
    for (const key of Object.keys(o.userData)) collectArenaTexture(o.userData[key], texs, rts);
  });
  for (const mat of mats) {
    for (const key of Object.keys(mat)) collectArenaTexture((mat as unknown as Record<string, unknown>)[key], texs, rts);
    const uniforms = (mat as THREE.ShaderMaterial).uniforms as Record<string, THREE.IUniform> | undefined;
    if (uniforms) {
      for (const key of Object.keys(uniforms)) collectArenaTexture(uniforms[key]?.value, texs, rts);
    }
    mat.dispose();
  }
  geos.forEach(g => g.dispose());
  texs.forEach(t => t.dispose());
  rts.forEach(rt => rt.dispose());
  root.removeFromParent();
}

export function makeParticles(count: number, color: number, size: number, area: { r: number } | { hw: number; hd: number }): { points: THREE.Points; pos: Float32Array; seed: Float32Array } {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let x = 0, z = 0;
    if ('r' in area) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * area.r;
      x = Math.cos(a) * rr; z = Math.sin(a) * rr;
    } else {
      x = (Math.random() * 2 - 1) * area.hw; z = (Math.random() * 2 - 1) * area.hd;
    }
    pos[i * 3] = x;
    pos[i * 3 + 1] = Math.random() * 6 - 0.5;
    pos[i * 3 + 2] = z;
    seed[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const tex = makeGlowSprite('rgb(255,255,255)');
  const mat = new THREE.PointsMaterial({ color, size, map: tex, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, pos, seed };
}

export function addBox(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addCyl(parent: THREE.Object3D, rt: number, rb: number, h: number, seg: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function emissiveMat(color: number, intensity = 1.5, roughness = 0.35): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness });
}

export function glowMat(color: number, intensity = 1.6): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });
}

/* ============================================================
 *  MAP 1 : LAVA FOUNDRY  (玄武岩六角板块 + 熔岩河 + 玄武岩柱群 + 瀑布)
 * ============================================================ */
