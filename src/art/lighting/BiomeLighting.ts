import * as THREE from 'three';
import { MAPS, type MapId } from '../../config';
import type { Quality } from '../../ui';
import {
  getLightingProfile,
  getPointBudget,
  type LightingProfile,
} from './LightingProfile';

export { getLightingProfile, getPointBudget, LIGHTING_PROFILES, LIGHTING_QUALITY_CAPS, TEAM_RIM } from './LightingProfile';
export type { LightingProfile, BloomConfig, AmbientPointSpec, ShadowProfile } from './LightingProfile';

export interface BiomeLightRig {
  /** every light that was actually added to the scene (main.ts removes these on map switch) */
  lights: THREE.Object3D[];
  /** unique shadow-casting sun light; pass to fitShadowToBounds() */
  key: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** primary fixture-backed accent point light (always present) */
  accent: THREE.PointLight;
  /** secondary fixture-backed accent point light (hidden on low quality) */
  accent2: THREE.PointLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  profile: LightingProfile;
}

interface AmbientRigData {
  points: THREE.PointLight[];
  nx: number[];
  nz: number[];
  ys: number[];
}

/**
 * Per-map battle lighting driven by LightingProfile (master plan §5.1):
 *  - hemisphere ambient + cool fill + cool-white rim (separation) + one shadow-casting key light;
 *  - 0–N accent point lights, each anchored to a real emissive fixture and capped by the
 *    quality point budget (high ≤ 6 / mid ≤ 3 / low ≤ 1);
 *  - low quality drops shadows / extra points but keeps hemi, key, fill, rim and one accent,
 *    so silhouettes, team rims and hazard colours never disappear.
 * The light rig is rebuilt per arena switch by main.ts (old rig removed from scene).
 */
export function applyBiomeLighting(scene: THREE.Scene, mapId: MapId, quality: Quality, envTex: THREE.Texture | null, envIntensity = 0.6): BiomeLightRig {
  const def = MAPS[mapId];
  const profile = getLightingProfile(mapId, 'high');
  const budget = getPointBudget(profile, quality);

  scene.background = new THREE.Color(def.bg);
  scene.fog = new THREE.FogExp2(def.fog, profile.fogDensity);
  scene.environment = envTex;
  // clamp env reflections so the new hemi/fill budget never double-exposes metals
  scene.environmentIntensity = envTex ? Math.min(envIntensity, profile.envIntensity + 0.05) : 0;

  const lights: THREE.Object3D[] = [];

  const hemi = new THREE.HemisphereLight(profile.hemiSky, profile.hemiGround, profile.hemiIntensity);
  hemi.position.set(0, 14, 0);
  scene.add(hemi);
  lights.push(hemi);

  // ---- key: the only shadow caster ----
  const key = new THREE.DirectionalLight(profile.keyColor, profile.keyIntensity);
  key.position.set(profile.keyDir[0], profile.keyDir[1], profile.keyDir[2]);
  key.castShadow = quality !== 'low';
  const size = quality === 'low' ? 512 : quality === 'mid' ? 1024 : 2048;
  key.shadow.mapSize.set(size, size);
  const sc = key.shadow.camera;
  // generous pre-fit frustum covering the enlarged arenas; fitShadowToBounds() tightens it
  sc.left = -27;
  sc.right = 27;
  sc.top = 25;
  sc.bottom = -25;
  sc.near = 1;
  sc.far = 90;
  sc.updateProjectionMatrix();
  key.shadow.bias = profile.shadow.bias;
  key.shadow.normalBias = quality === 'low' ? profile.shadow.normalBias * 1.3 : profile.shadow.normalBias;
  scene.add(key);
  lights.push(key);

  // ---- cool fill: keeps shadow structure readable without flattening it ----
  const fill = new THREE.DirectionalLight(profile.fillColor, profile.fillIntensity);
  fill.position.set(profile.fillDir[0], profile.fillDir[1], profile.fillDir[2]);
  scene.add(fill);
  lights.push(fill);

  // ---- cool-white rim: separates mechs / platforms from busy biome backgrounds ----
  const rim = new THREE.DirectionalLight(profile.rimColor, profile.rimIntensity);
  rim.position.set(profile.rimDir[0], profile.rimDir[1], profile.rimDir[2]);
  scene.add(rim);
  lights.push(rim);

  // ---- fixture-backed accent points (budget-capped) ----
  const [extW, extD] = profile.defaultExtent;
  const allPoints: THREE.PointLight[] = [];
  const rigData: AmbientRigData = { points: [], nx: [], nz: [], ys: [] };
  for (let i = 0; i < profile.ambientPoints.length; i++) {
    const spec = profile.ambientPoints[i];
    const pl = new THREE.PointLight(spec.color, spec.intensity, spec.range, spec.decay ?? 2);
    pl.position.set(spec.nx * extW, spec.y, spec.nz * extD);
    pl.castShadow = false;
    allPoints.push(pl);
    if (i < budget.ambient) {
      scene.add(pl);
      lights.push(pl);
      rigData.points.push(pl);
      rigData.nx.push(spec.nx);
      rigData.nz.push(spec.nz);
      rigData.ys.push(spec.y);
    } else {
      pl.visible = false;
    }
  }
  // accent / accent2 must always exist (legacy contract), even if a profile lists < 2 sources
  while (allPoints.length < 2) {
    const dummy = new THREE.PointLight(0xffffff, 0, 1, 2);
    dummy.visible = false;
    dummy.position.set(allPoints.length === 0 ? -extW * 0.8 : extW * 0.8, 3, 0);
    allPoints.push(dummy);
  }
  const accent = allPoints[0];
  const accent2 = allPoints[1];
  accent2.visible = budget.ambient > 1 && accent2.parent !== null;

  // fitShadowToBounds() repositions the active fixture lights to the real arena bounds
  key.userData.lightRig = rigData;

  return { lights, key, hemi, accent, accent2, fill, rim, profile };
}

/**
 * Tighten the key light's shadow frustum to the arena combat bounds (plus a small margin)
 * so 2048 shadow texels stay dense on the enlarged fight floor instead of covering the backdrop.
 * Defaults are calibrated for the scaled arenas (radius 19–22, platforms up to ~9.5u).
 * Also repositions fixture-backed accent lights to the real arena extents when present.
 */
export function fitShadowToBounds(
  key: THREE.DirectionalLight,
  bounds: { type: 'circle'; r: number } | { type: 'rect'; hw: number; hd: number },
  topY = 10.5,
  pad = 3.0,
): void {
  const hw = bounds.type === 'circle' ? bounds.r : bounds.hw;
  const hd = bounds.type === 'circle' ? bounds.r : bounds.hd;
  const cam = key.shadow.camera;
  const fwd = new THREE.Vector3(-key.position.x, -key.position.y, -key.position.z).normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minD = Infinity, maxD = -Infinity;
  const v = new THREE.Vector3();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const y of [0, topY]) {
        v.set(sx * hw, y, sz * hd).sub(key.position);
        const px = v.dot(right), py = v.dot(up), pd = v.dot(fwd);
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
        if (pd < minD) minD = pd; if (pd > maxD) maxD = pd;
      }
    }
  }
  cam.left = minX - pad;
  cam.right = maxX + pad;
  cam.top = maxY + pad;
  cam.bottom = minY - pad;
  cam.near = Math.max(0.5, minD - pad);
  cam.far = maxD + pad + 2;
  cam.updateProjectionMatrix();

  // re-anchor fixture-backed accent points to the real arena half extents
  const rig = key.userData.lightRig as AmbientRigData | undefined;
  if (rig && rig.points) {
    for (let i = 0; i < rig.points.length; i++) {
      rig.points[i].position.set(rig.nx[i] * hw, rig.ys[i] * Math.min(1.25, Math.max(0.9, hw / 20)), rig.nz[i] * hd);
    }
  }
}
