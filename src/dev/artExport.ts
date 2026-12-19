/**
 * Dev-only: export the real in-game procedural mechs to GLB (with their baked canvas
 * textures) so the Blender key-art pipeline lights the exact models players fight with.
 * Loaded by /art-export.html; driven over CDP by scripts/art-export-mechs.mjs.
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MECHS, type MapId, type MechId } from '../config';
import { MechRig, type RigAnim } from '../models';
import { preloadMechAssets } from '../art/mechs/GlbMech';
import { createArena } from '../maps/createArena';
import { createBiomeEnvTarget } from '../art/lighting/BiomeEnv';
import { createBiomeSkyDome } from '../art/env/SkyDome';
import { setSurfaceFiltering, surfacesReady } from '../art/materials/Surface';
import { applyBiomeLighting, fitShadowToBounds } from '../art/lighting/BiomeLighting';

/** Optional hero-pose overrides (radians) applied to named rig nodes after the idle pose settles. */
type PoseOverride = Partial<Record<string, [number, number, number]>>;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(s);
}

async function exportMech(id: MechId, pose: PoseOverride = {}): Promise<string> {
  const rig = new MechRig(MECHS[id], true);
  rig.setDetail('high');
  const idle: RigAnim = { clip: 'idle', stateT: 0, moveAmt: 0, speed: 0 };
  rig.update(1 / 60, idle);
  for (const [name, rot] of Object.entries(pose)) {
    const n = rig.getNode(name);
    if (n && rot) n.rotation.set(rot[0], rot[1], rot[2]);
  }
  rig.group.updateMatrixWorld(true);

  // Keep only the PBR hull: drop inverted-hull outlines, additive FX, contact shadow, team ring, guard bubble.
  rig.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material | THREE.Material[];
    const mats = Array.isArray(mat) ? mat : [mat];
    if (!mats.every((x) => (x as THREE.MeshStandardMaterial).isMeshStandardMaterial)) m.visible = false;
  });

  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(rig.group, { binary: true, onlyVisible: true, maxTextureSize: 1024 });
  rig.dispose();
  return toBase64(glb as ArrayBuffer);
}

const ARENA_SHOTS: Record<MapId, { pos: [number, number, number]; look: [number, number, number]; fov: number; t: number }> = {
  // Dramatic low-angle architectural establishing shots of the REAL in-game arenas
  lava:    { pos: [14.5, 9.8, 17.5],  look: [0.0, 1.4, -1.5], fov: 44, t: 3.4 },
  deepsea: { pos: [-15.5, 9.2, 16.0], look: [0.5, 1.6, -1.5], fov: 44, t: 4.1 },
  cyber:   { pos: [16.0, 8.8, 16.5],  look: [0.0, 1.8, -1.0], fov: 45, t: 2.6 },
  dojo:    { pos: [-14.0, 8.4, 16.5], look: [0.0, 1.8, -1.5], fov: 44, t: 0.8 },
};

async function renderArena(id: MapId): Promise<string> {
  const W = 1280, H = 640;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  setSurfaceFiltering(renderer);
  renderer.setSize(W, H, false);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const dome = createBiomeSkyDome(id);
  scene.add(dome.group);
  const env = createBiomeEnvTarget(renderer, id, await dome.ready);
  const rig = applyBiomeLighting(scene, id, 'high', env.texture, 0.85);
  renderer.toneMappingExposure = rig.profile.exposure * 1.06;

  const arena = createArena(id);
  await surfacesReady();
  scene.add(arena.group);
  fitShadowToBounds(rig.key, arena.bounds, rig.profile.shadow.topY, rig.profile.shadow.pad);

  const shot = ARENA_SHOTS[id];
  // Step arena animations so magma vents, caustics, neon pulse, and sakura settle
  for (let i = 0; i < 6; i++) arena.update(0.05, shot.t + i * 0.05);

  const cam = new THREE.PerspectiveCamera(shot.fov, W / H, 0.2, 180);
  cam.position.set(...shot.pos);
  cam.lookAt(...shot.look);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(W, H),
    rig.profile.bloom.strength * 1.15,
    rig.profile.bloom.radius,
    rig.profile.bloom.threshold * 0.92,
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.render();

  // Crisp downsample (1280x640 -> 520x260, well under 256 KB asset budget) with subtle cinematic vignette
  const out = document.createElement('canvas');
  out.width = 520;
  out.height = 260;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(renderer.domElement, 0, 0, 520, 260);

  const vig = ctx.createRadialGradient(260, 118, 70, 260, 130, 340);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.7, 'rgba(4,7,14,0.12)');
  vig.addColorStop(1, 'rgba(4,7,14,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 520, 260);

  const dataUrl = out.toDataURL('image/png');
  composer.dispose();
  arena.dispose();
  dome.dispose();
  env.dispose();
  renderer.dispose();
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

declare global {
  interface Window {
    __artExport?: (id: MechId, pose?: PoseOverride) => Promise<string>;
    __renderArena?: (id: MapId) => Promise<string>;
    __artReady?: boolean;
  }
}

await preloadMechAssets();
window.__artExport = exportMech;
window.__renderArena = renderArena;
window.__artReady = true;
