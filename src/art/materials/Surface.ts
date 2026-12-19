import * as THREE from 'three';
import { publicUrl } from '../../assetUrl';
import type { MapId } from '../../config';

type Surface = MapId | 'basalt';
const surfaces: Record<Surface, { metal: number; normal: number; tint: number; fallback: string }> = {
  lava:    { metal: 0.58, normal: 0.76, tint: 0xf4f6ff, fallback: '#514f50' },
  deepsea: { metal: 0.52, normal: 0.71, tint: 0xe4edf7, fallback: '#4f6170' },
  cyber:   { metal: 0.67, normal: 0.63, tint: 0xd6ddf5, fallback: '#50505e' },
  dojo:    { metal: 0.04, normal: 0.63, tint: 0xfff6ea, fallback: '#70422e' },
  basalt:  { metal: 0.06, normal: 0.95, tint: 0xcfc8c5, fallback: '#383331' },
};

let anisotropy = 4;
const pending = new Set<Promise<void>>();
export function setSurfaceFiltering(renderer: THREE.WebGLRenderer): void {
  anisotropy = Math.max(1, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
}
export function getSurfaceFiltering(): number { return anisotropy; }

/** Snapshot requests for the current arena. Network failures keep a material-specific fallback. */
export async function surfacesReady(): Promise<void> { await Promise.all([...pending]); }

export function loadSurfaceTexture(url: string, fallback: string, srgb = true): THREE.Texture {
  const texture = new THREE.Texture();
  texture.name = url;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (typeof Image !== 'undefined') {
    const placeholder = document.createElement('canvas');
    placeholder.width = placeholder.height = 1;
    const ctx = placeholder.getContext('2d')!;
    ctx.fillStyle = fallback;
    ctx.fillRect(0, 0, 1, 1);
    texture.image = placeholder;
    texture.needsUpdate = true;
    const request = new Promise<void>(resolve => {
      new THREE.ImageLoader().load(url, image => {
        // A 1px placeholder may already have immutable GPU storage on a cold frame.
        // Release it before changing dimensions while keeping the material reference.
        texture.dispose();
        texture.image = image;
        texture.needsUpdate = true;
        resolve();
      }, undefined, () => resolve());
    });
    pending.add(request);
    void request.then(() => pending.delete(request));
  }
  return texture;
}

/** One triplet per arena. Cloned materials share the same GPU texture sources.
 * AO and roughness use the red / green channels of the same linear texture. */
export function createSurface(id: Surface): THREE.MeshStandardMaterial {
  const s = surfaces[id];
  const map = loadSurfaceTexture(publicUrl(`/art/textures/env_floor_${id}.webp`), s.fallback);
  const normal = loadSurfaceTexture(publicUrl(`/art/textures/env_floor_${id}_n.webp`), '#8080ff', false);
  const packed = loadSurfaceTexture(publicUrl(`/art/textures/env_floor_${id}_ao.webp`), '#ff9800', false);
  return new THREE.MeshStandardMaterial({
    name: `surface:${id}`, map, color: s.tint, metalness: s.metal, roughness: 1,
    normalMap: normal, normalScale: new THREE.Vector2(s.normal, s.normal),
    roughnessMap: packed, aoMap: packed, aoMapIntensity: 0.86,
  });
}

/** Tiling lives on mesh UVs, allowing the deck, walls and platforms to share textures. */
export function tileGeometry<T extends THREE.BufferGeometry>(geo: T, x: number, y: number): T {
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * x, uv.getY(i) * y);
  return geo;
}

/** Cosmetic PRNG, separate from the simulation, networking and replay seeds. */
export function artRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
