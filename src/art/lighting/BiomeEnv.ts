import * as THREE from 'three';
import type { MapId } from '../../config';

interface EnvPanel {
  color: number;
  gain: number;
  pos: [number, number, number];
  size: [number, number, number];
}

interface EnvSpec {
  /** vertical gradient dome stops [0..1 offset, css color] from zenith to nadir */
  dome: [number, string][];
  panels: EnvPanel[];
}

/**
 * PMREM probes combine the arena panorama with local light panels. The small gradient
 * provides a fallback if the image is unavailable. Deepsea = teal
 * caustic strips; cyber = magenta/cyan neon bars; dojo = soft cream key + warm wood bounce.
 */
const ENV_SPECS: Record<MapId, EnvSpec> = {
  lava: {
    dome: [[0, '#bdd2ed'], [0.3, '#7189a0'], [0.58, '#4a2e24'], [0.82, '#652113'], [1, '#fa631c']],
    panels: [
      { color: 0xfff0d2, gain: 1.9, pos: [1, 9, 1], size: [7, 0.4, 4] },
      { color: 0xb5ddff, gain: 2.3, pos: [-4, 8, -5], size: [4, 0.4, 3] },
      { color: 0x8bdcff, gain: 2.8, pos: [8, 2.5, 3], size: [0.5, 5, 3.4] },
      { color: 0xff7a2a, gain: 2.6, pos: [-8, 2.5, -2], size: [0.5, 5, 3.4] },
      { color: 0xffd66a, gain: 3.2, pos: [4, 1.5, -7], size: [2, 2.5, 0.4] },
      { color: 0xffd66a, gain: 3.2, pos: [-5, 1.5, 7], size: [2, 2.5, 0.4] },
      { color: 0xff4a16, gain: 1.6, pos: [0, -8, 0], size: [12, 0.4, 12] },
    ],
  },
  deepsea: {
    dome: [[0, '#d4f6ff'], [0.32, '#3a9cb0'], [0.62, '#0e3a48'], [0.85, '#082028'], [1, '#03131a']],
    panels: [
      { color: 0xd8fbff, gain: 1.9, pos: [0, 9, 0], size: [9, 0.4, 4.5] },
      { color: 0x7fe6ff, gain: 1.5, pos: [-5, 8, 4], size: [4, 0.4, 3] },
      { color: 0x3fe0ff, gain: 2.6, pos: [8, 2, -2], size: [0.5, 6, 4] },
      { color: 0x3fe0ff, gain: 2.6, pos: [-8, 2, 2], size: [0.5, 6, 4] },
      { color: 0x1a7a8c, gain: 1.4, pos: [0, 3, -9], size: [9, 4, 0.5] },
      { color: 0x1a7a8c, gain: 1.4, pos: [0, 3, 9], size: [9, 4, 0.5] },
      { color: 0x0e4a56, gain: 1.2, pos: [0, -8, 0], size: [12, 0.4, 12] },
    ],
  },
  cyber: {
    dome: [[0, '#241546'], [0.4, '#160c2c'], [0.72, '#0d081c'], [1, '#0a0614']],
    panels: [
      { color: 0xff3fd0, gain: 2.8, pos: [8, 2.5, 2], size: [0.4, 6.5, 4.6] },
      { color: 0xff3fd0, gain: 2.8, pos: [-8, 2.5, -2], size: [0.4, 6.5, 4.6] },
      { color: 0x3fe6ff, gain: 2.8, pos: [-8, 3, 3], size: [0.4, 5.5, 4] },
      { color: 0x3fe6ff, gain: 2.8, pos: [8, 3, -3], size: [0.4, 5.5, 4] },
      { color: 0xff3fd0, gain: 2.2, pos: [0, 8.5, -3], size: [8, 0.4, 0.8] },
      { color: 0x3fe6ff, gain: 2.2, pos: [0, 8.5, 3], size: [8, 0.4, 0.8] },
      { color: 0x7a4cff, gain: 1.3, pos: [0, 5, 8], size: [8, 3, 0.4] },
      { color: 0xffd66b, gain: 2.4, pos: [2, 2, -8], size: [2, 2, 0.4] },
      { color: 0x2a1450, gain: 1.1, pos: [0, -8, 0], size: [12, 0.4, 12] },
    ],
  },
  dojo: {
    dome: [[0, '#fff8ea'], [0.3, '#f6e2c4'], [0.58, '#d2a878'], [0.82, '#7a5030'], [1, '#3a2414']],
    panels: [
      { color: 0xffffff, gain: 1.35, pos: [0, 9, 0], size: [10, 0.4, 6] },
      { color: 0xffd8a8, gain: 1.3, pos: [8, 3, -2], size: [0.5, 5, 5] },
      { color: 0xffd8a8, gain: 1.3, pos: [-8, 3, -2], size: [0.5, 5, 5] },
      { color: 0xffb060, gain: 2.4, pos: [5, 2.5, 5], size: [1.4, 1.8, 1.4] },
      { color: 0xffb060, gain: 2.4, pos: [-5, 2.5, 5], size: [1.4, 1.8, 1.4] },
      { color: 0xffc2d6, gain: 1.25, pos: [-4, 5, -7], size: [4, 3, 0.4] },
      { color: 0xffc2d6, gain: 1.25, pos: [4, 5, -7], size: [4, 3, 0.4] },
      { color: 0x8a5a34, gain: 1.0, pos: [0, -8, 0], size: [12, 0.4, 12] },
    ],
  },
};

/**
 * Environment intensity per biome (must match LightingProfile.envIntensity).
 * Lowered vs the old 0.55–0.72 range so PMREM reflections add edge highlights
 * without stacking on top of the new hemi/fill/rim budget and washing out armour colour.
 */
export const BIOME_ENV_INTENSITY: Record<MapId, number> = {
  lava: 0.45,
  deepsea: 0.55,
  cyber: 0.55,
  dojo: 0.42,
};

function makeDomeTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  for (const [off, col] of stops) g.addColorStop(off, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createBiomeEnvTarget(renderer: THREE.WebGLRenderer, mapId: MapId, panorama: THREE.Texture | null): THREE.WebGLRenderTarget {
  const spec = ENV_SPECS[mapId] ?? ENV_SPECS.lava;
  const scene = new THREE.Scene();
  const domeTex = panorama ?? makeDomeTexture(spec.dome);
  const domeGeo = new THREE.SphereGeometry(40, 24, 16);
  if (panorama) {
    const uv = domeGeo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (1 - uv.getX(i)) * 2, (uv.getY(i) - 0.5) * 1.35 + 0.365);
    }
  }
  const domeMat = new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide, depthWrite: false });
  scene.add(new THREE.Mesh(domeGeo, domeMat));
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const mats: THREE.Material[] = [];
  for (const p of spec.panels) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.gain) });
    mats.push(mat);
    const m = new THREE.Mesh(boxGeo, mat);
    m.position.set(p.pos[0], p.pos[1], p.pos[2]);
    m.scale.set(p.size[0], p.size[1], p.size[2]);
    scene.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.035);
  pmrem.dispose();
  boxGeo.dispose();
  domeGeo.dispose();
  domeMat.dispose();
  if (!panorama) domeTex.dispose();
  for (const m of mats) m.dispose();
  return rt;
}
