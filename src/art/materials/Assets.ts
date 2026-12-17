import * as THREE from 'three';
import { publicUrl } from '../../assetUrl';

const texCache = new Map<string, THREE.Texture>();

/** Load a pixel-art texture from /public with nearest filtering (cached, never mipmapped). */
export function pixelTexture(url: string, opts?: { srgb?: boolean; wrap?: boolean }): THREE.Texture {
  const src = publicUrl(url);
  const key = `${src}|${opts?.srgb ? 's' : 'l'}|${opts?.wrap ? 'w' : 'c'}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const tex = new THREE.TextureLoader().load(src, undefined, undefined, () => {
    if (import.meta.env.DEV) console.warn(`[asset-audit] ⚠ 缺失贴图（加载失败）: ${src}`);
  });
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = opts?.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts?.wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  texCache.set(key, tex);
  return tex;
}

/** Data/linear texture (normal, roughness, AO maps) cached. */
export function dataTexture(url: string, wrap = true): THREE.Texture {
  return pixelTexture(url, { srgb: false, wrap });
}

/** Create a texture from a canvas as pixel-art (nearest, no mips). */
export function canvasPixelTexture(canvas: HTMLCanvasElement, opts?: { srgb?: boolean; wrap?: boolean; repeat?: [number, number] }): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = opts?.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts?.wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (opts?.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.needsUpdate = true;
  return tex;
}

export function disposePixelTexture(url: string): void {
  for (const [k, t] of texCache) {
    if (k.startsWith(publicUrl(url) + '|')) {
      t.dispose();
      texCache.delete(k);
    }
  }
}
