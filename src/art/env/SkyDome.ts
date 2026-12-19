import * as THREE from 'three';
import type { MapId } from '../../config';
import { publicUrl } from '../../assetUrl';

export type SkyDomeBiome = MapId | 'armillary_finale';

export interface SkyDomeBuild {
  biome: SkyDomeBiome;
  group: THREE.Group;
  tris: number;
  ready: Promise<THREE.Texture | null>;
  dispose(): void;
}

const HORIZON: Record<SkyDomeBiome, [number, number, number]> = {
  dojo: [0x9eb7cb, 0xb7a288, 0.88],
  deepsea: [0x126785, 0x031626, 1.34],
  cyber: [0x493765, 0x151222, 1.25],
  lava: [0x67544d, 0x23100b, 1.15],
  armillary_finale: [0x262748, 0x19112b, 1.2],
};

export function panoramaUrl(biome: SkyDomeBiome): string {
  const id = biome === 'armillary_finale' ? 'finale' : biome;
  return publicUrl(`/art/panoramas/env_sky_${id}.webp`);
}

/** Image subtends 180 degrees. Mirroring the reverse view keeps both seams continuous.
 * Remove translation from the camera transform so walking never shifts the mountains.
 * Only foreground props have camera parallax. */
export function createBiomeSkyDome(biome: SkyDomeBiome): SkyDomeBuild {
  const group = new THREE.Group();
  group.name = `skydome_${biome}`;
  const [zenith, nadir, exposure] = HORIZON[biome];
  const geometry = new THREE.SphereGeometry(1, 48, 28);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true,
    uniforms: {
      uSky: { value: null }, uReady: { value: 0 },
      uTop: { value: new THREE.Color(zenith) },
      uBottom: { value: new THREE.Color(nadir) },
      uGain: { value: exposure },
    },
    vertexShader: `
      varying vec2 skyUV;
      void main() {
        skyUV = vec2((1. - uv.x) * 2., (uv.y - .5) * 2.22 + .365);
        vec4 clip = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      varying vec2 skyUV;
      uniform sampler2D uSky;
      uniform vec3 uTop;
      uniform vec3 uBottom;
      uniform float uReady, uGain;
      void main() {
        vec3 falloff = mix(uBottom, uTop, smoothstep(.0, .96, skyUV.y));
        float weight = smoothstep(.0, .12, skyUV.y) * (1. - smoothstep(.86, 1., skyUV.y));
        gl_FragColor = vec4(mix(falloff, texture2D(uSky, skyUV).rgb * uGain, weight * uReady), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.frustumCulled = false;
  // Draw at far depth after opaque scenery to avoid expensive overdraw.
  dome.renderOrder = 10000;
  group.add(dome);
  let disposed = false;
  let map: THREE.Texture | undefined;
  const ready = new Promise<THREE.Texture | null>(resolve => {
    if (typeof Image === 'undefined') return resolve(null);
    map = new THREE.TextureLoader().load(panoramaUrl(biome), texture => {
      if (disposed) return resolve(null);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.MirroredRepeatWrapping;
      material.uniforms.uSky.value = texture;
      material.uniforms.uReady.value = 1;
      resolve(texture);
    }, undefined, () => resolve(null));
  });
  return {
    biome, group, ready, tris: geometry.index!.count / 3,
    dispose() {
      disposed = true;
      geometry.dispose();
      material.dispose();
      map?.dispose();
      group.clear();
    },
  };
}
