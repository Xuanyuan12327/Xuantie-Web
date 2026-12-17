import * as THREE from 'three';
import { outlineGeo } from './ArmorGeo';

/**
 * CharacterRim — team readability layer for the mechs:
 *  1. Fresnel rim light injected into the painted armor materials via onBeforeCompile
 *     (cool key-side rim + warm bounce-side rim, strength 0.55–0.90);
 *  2. inverted-hull silhouette outline (BackSide, normals pushed outward in view space
 *     by ~0.028 world units) so only a thin team-coloured edge survives — P1 cold
 *     white-cyan, enemy red/magenta;
 *  3. foot team ring colours (built in MechRig, colours exported here).
 * All rim/outline materials are shared across rigs; only uniform values differ per rig.
 */

export type TeamId = 0 | 1;

export interface TeamStyle {
  outline: number;
  rimCool: number;
  rimWarm: number;
  ring: number;
  bubble: number;
}

export const TEAM_STYLES: Record<TeamId, TeamStyle> = {
  // 轮廓色取饱和青蓝/猩红并略压暗，避免 P1 的近白边在 Bloom 下变成一圈泛光，也不再盖住机甲本色
  0: { outline: 0x37aee0, rimCool: 0x86c8f2, rimWarm: 0xf0a46a, ring: 0x7fdcff, bubble: 0x8fe4ff },
  1: { outline: 0xe22e50, rimCool: 0xf05a72, rimWarm: 0xf08038, ring: 0xff5670, bubble: 0xff6a80 },
};

export const OUTLINE_THICKNESS = 0.015;
export const RIM_STRENGTH = 0.42;

// ---------------- Fresnel rim (onBeforeCompile) ----------------
export interface RimUniforms {
  uRimStrength: { value: number };
  uRimPower: { value: number };
  uRimCool: { value: THREE.Color };
  uRimWarm: { value: THREE.Color };
}

export function createRimUniforms(team: TeamId, strength = RIM_STRENGTH): RimUniforms {
  const st = TEAM_STYLES[team];
  return {
    uRimStrength: { value: strength },
    uRimPower: { value: 2.6 },
    uRimCool: { value: new THREE.Color(st.rimCool) },
    uRimWarm: { value: new THREE.Color(st.rimWarm) },
  };
}

export function setRimTeam(u: RimUniforms, team: TeamId): void {
  const st = TEAM_STYLES[team];
  u.uRimCool.value.setHex(st.rimCool);
  u.uRimWarm.value.setHex(st.rimWarm);
}

const RIM_DECL = /* glsl */`
uniform float uRimStrength;
uniform float uRimPower;
uniform vec3 uRimCool;
uniform vec3 uRimWarm;
`;
const RIM_APPLY = /* glsl */`
#include <opaque_fragment>
{
  float vantaNdV = saturate( dot( normalize( normal ), normalize( vViewPosition ) ) );
  float vantaFres = pow( 1.0 - vantaNdV, uRimPower );
  float vantaUp = smoothstep( -0.45, 0.55, normal.y );
  vec3 vantaRim = mix( uRimWarm, uRimCool, vantaUp );
  gl_FragColor.rgb += vantaRim * ( vantaFres * uRimStrength );
}
`;

/** Inject the Fresnel rim term into a standard material (hook the shared uniform objects). */
export function applyFresnel(mat: THREE.MeshStandardMaterial, u: RimUniforms): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimStrength = u.uRimStrength;
    shader.uniforms.uRimPower = u.uRimPower;
    shader.uniforms.uRimCool = u.uRimCool;
    shader.uniforms.uRimWarm = u.uRimWarm;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${RIM_DECL}`)
      .replace('#include <opaque_fragment>', RIM_APPLY);
  };
  mat.customProgramCacheKey = () => 'vanta-rim-v1';
}

// ---------------- inverted-hull outline ----------------
const OUTLINE_CHUNKS = {
  vertexPars: /* glsl */`
uniform float uThickness;
#include <common>
#include <fog_pars_vertex>
`,
  vertexMain: /* glsl */`
void main() {
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  vec3 vantaN = normalize( normalMatrix * normal );
  mvPosition.xyz += vantaN * uThickness;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`,
  fragmentPars: /* glsl */`
uniform vec3 uColor;
#include <common>
#include <fog_pars_fragment>
`,
  fragmentMain: /* glsl */`
void main() {
  gl_FragColor = vec4( uColor, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`,
};

const outlineMats: (THREE.ShaderMaterial | null)[] = [null, null];

export function getOutlineMaterial(team: TeamId): THREE.ShaderMaterial {
  let m = outlineMats[team];
  if (m) return m;
  m = new THREE.ShaderMaterial({
    name: `mech-outline-${team}`,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uColor: { value: new THREE.Color(TEAM_STYLES[team].outline) },
      uThickness: { value: OUTLINE_THICKNESS },
    },
    vertexShader: OUTLINE_CHUNKS.vertexPars + OUTLINE_CHUNKS.vertexMain,
    fragmentShader: OUTLINE_CHUNKS.fragmentPars + OUTLINE_CHUNKS.fragmentMain,
    side: THREE.BackSide,
    fog: true,
  });
  outlineMats[team] = m;
  return m;
}

/** Create an inverted-hull outline mesh (child of the source mesh, identity transform). */
export function createOutlineMesh(src: THREE.Mesh, team: TeamId): THREE.Mesh {
  const m = new THREE.Mesh(outlineGeo(src.geometry), getOutlineMaterial(team));
  m.name = 'hull';
  m.castShadow = false;
  m.receiveShadow = false;
  m.matrixAutoUpdate = false;
  return m;
}

/** Swap team look on a set of outline meshes (called by MechRig.setTeam). */
export function setOutlineTeam(meshes: THREE.Mesh[], team: TeamId): void {
  const mat = getOutlineMaterial(team);
  for (const m of meshes) m.material = mat;
}
