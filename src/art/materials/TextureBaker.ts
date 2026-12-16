import * as THREE from 'three';

export interface BakeSpec {
  size?: number;
  color: (u: number, v: number) => [number, number, number];
  height: (u: number, v: number) => number;
  roughness?: (u: number, v: number) => number;
  normalStrength?: number;
  aoStrength?: number;
  tile?: boolean;
  nearest?: boolean;
}

export interface BakedMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

export function hash2(x: number, y: number, seed = 1): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Tileable value noise with integer period. */
export function vnoise(u: number, v: number, period: number, seed = 1): number {
  const x = u * period, y = v * period;
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const w = (a: number, b: number) => hash2(((a % period) + period) % period, ((b % period) + period) % period, seed);
  const a = w(xi, yi), b = w(xi + 1, yi), c = w(xi, yi + 1), d = w(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Tileable fbm (octaves of periodic value noise). */
export function fbm(u: number, v: number, period: number, seed = 1, octaves = 3): number {
  let amp = 0.5, sum = 0, norm = 0, p = period;
  for (let o = 0; o < octaves; o++) {
    sum += vnoise(u, v, p, seed + o * 13) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function makeTex(canvas: HTMLCanvasElement, srgb: boolean, tile: boolean, nearest: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tile ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = tile ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (nearest) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  } else {
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Height -> normal / roughness / AO baker (plan: TextureBaker).
 * Color map is sRGB; normal/roughness/AO maps are linear data textures. All maps tile.
 */
export function bakeMaterialMaps(spec: BakeSpec): BakedMaps {
  const N = spec.size ?? 128;
  const tile = spec.tile !== false;
  const nearest = spec.nearest !== false;
  const nStrength = spec.normalStrength ?? 4;
  const aoStrength = spec.aoStrength ?? 2.2;

  const colCv = document.createElement('canvas'); colCv.width = N; colCv.height = N;
  const nrmCv = document.createElement('canvas'); nrmCv.width = N; nrmCv.height = N;
  const rghCv = document.createElement('canvas'); rghCv.width = N; rghCv.height = N;
  const aoCv = document.createElement('canvas'); aoCv.width = N; aoCv.height = N;
  const cCtx = colCv.getContext('2d')!;
  const nCtx = nrmCv.getContext('2d')!;
  const rCtx = rghCv.getContext('2d')!;
  const aCtx = aoCv.getContext('2d')!;
  const cImg = cCtx.createImageData(N, N);
  const nImg = nCtx.createImageData(N, N);
  const rImg = rCtx.createImageData(N, N);
  const aImg = aCtx.createImageData(N, N);

  const H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N, v = (y + 0.5) / N;
      H[y * N + x] = spec.height(u, v);
      const c = spec.color(u, v);
      const i = (y * N + x) * 4;
      cImg.data[i] = Math.max(0, Math.min(255, c[0]));
      cImg.data[i + 1] = Math.max(0, Math.min(255, c[1]));
      cImg.data[i + 2] = Math.max(0, Math.min(255, c[2]));
      cImg.data[i + 3] = 255;
      const r = spec.roughness ? spec.roughness(u, v) : 0.85 - H[y * N + x] * 0.25;
      const rv = Math.max(0, Math.min(255, Math.round(r * 255)));
      rImg.data[i] = rv; rImg.data[i + 1] = rv; rImg.data[i + 2] = rv; rImg.data[i + 3] = 255;
    }
  }
  const sample = (x: number, y: number): number => {
    if (tile) {
      x = ((x % N) + N) % N; y = ((y % N) + N) % N;
      return H[y * N + x];
    }
    x = Math.max(0, Math.min(N - 1, x)); y = Math.max(0, Math.min(N - 1, y));
    return H[y * N + x];
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const h = H[y * N + x];
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 0.5 * nStrength * N * 0.12;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 0.5 * nStrength * N * 0.12;
      let nx = -dx, ny = dy, nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const i = (y * N + x) * 4;
      nImg.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[i + 3] = 255;
      const avg = (sample(x + 1, y) + sample(x - 1, y) + sample(x, y + 1) + sample(x, y - 1)) * 0.25;
      const occ = Math.max(0, avg - h);
      const ao = Math.max(0.3, Math.min(1, 1 - occ * aoStrength));
      const av = Math.round(ao * 255);
      aImg.data[i] = av; aImg.data[i + 1] = av; aImg.data[i + 2] = av; aImg.data[i + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);
  return {
    map: makeTex(colCv, true, tile, nearest),
    normalMap: makeTex(nrmCv, false, tile, nearest),
    roughnessMap: makeTex(rghCv, false, tile, nearest),
    aoMap: makeTex(aoCv, false, tile, nearest),
  };
}

export function disposeBakedMaps(m: BakedMaps): void {
  m.map.dispose();
  m.normalMap.dispose();
  m.roughnessMap.dispose();
  m.aoMap.dispose();
}
