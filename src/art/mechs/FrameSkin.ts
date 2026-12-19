import * as THREE from 'three';
import { publicUrl } from '../../assetUrl';
import { loadSurfaceTexture } from '../materials/Surface';
import { extrude, rbox, type Pt } from './ArmorGeo';
import type { MechSkinPreset } from './SkinPresets';
import { PALETTES } from './MechMaterials';

const laminates = [
  'sin(p.y*29.0 + sin(p.x*26.0 + p.z*6.0)*2.3)',                    // dragon scales
  'cos(p.y*51.0 + sin(p.x*18.0 + p.z*9.0)*3.1)',                    // wave
  'sin(p.x*38.0 - p.y*21.0 - abs(sin(p.z*21.0))*3.0)',               // phoenix
  'sin(p.z*31.0 + cos(p.x*16.0)*cos(p.y*17.0)*4.3)',                 // butterfly
  'sin((p.y+p.x*0.56+abs(sin(p.x*16.0))*0.08)*37.0)',                // feathers
  'sin((p.y+abs(fract(p.x*6.0)-0.5)*0.13)*42.0)',                   // angular thunder
  'sin(p.y*18.0 + p.x*44.0 + sin(p.z*9.0))',                         // talons
  'cos(length(vec2(p.x,p.y-1.42))*50.0 + p.z*3.0)',                 // orbits
];

/** Work in rest coordinates so the engraving travels with the panel. Retain the
 * original normal, wear and cavities, including the shared first-person mesh. */
export function finishPlate(m: THREE.MeshStandardMaterial, preset: MechSkinPreset, index: number): void {
  const main = m.name.endsWith(':armor_primary');
  const id = m.name.split(':')[0] as keyof typeof PALETTES;
  const palette = PALETTES[id];
  if (!palette) return;
  const origin = new THREE.Color(main ? palette.primary : m.name.endsWith(':horn_paint') ? palette.horn : palette.secondary);
  const divisor = Math.max(0.017, origin.r*0.26 + origin.g*0.64 + origin.b*0.1);
  const lacquer = new THREE.Color(preset.primaryHex);
  const accent = new THREE.Color(preset.accentHex);
  if (!main) lacquer.lerp(accent,0.24);
  const old = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    old(shader,renderer);
    shader.uniforms.frameLacquer = {value:lacquer};
    shader.uniforms.frameInlay = {value:accent};
    shader.uniforms.frameGrey = {value:divisor};
    shader.vertexShader = 'varying vec3 vPlatePosition;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvPlatePosition=position;');
    shader.fragmentShader = 'uniform vec3 frameLacquer,frameInlay;\nuniform float frameGrey;\nvarying vec3 vPlatePosition;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', [
        '#include <map_fragment>',
        'vec3 p=vec3(abs(vPlatePosition.x),vPlatePosition.yz);',
        'float vein = '+laminates[index]+';',
        'float lightness=dot(diffuseColor.rgb,vec3(0.26,0.64,0.1))/frameGrey;',
        'float stroke=smoothstep(0.878,0.967,vein)*smoothstep(0.11,0.48,p.x);',
        'vec3 patina = mix(frameLacquer,frameInlay,stroke*0.32);',
        'float chip=smoothstep(1.34,2.42,lightness);',
        'diffuseColor.rgb=mix(patina*clamp(lightness,0.32,1.48),diffuseColor.rgb,chip);',
      ].join('\n'));
  };
  m.customProgramCacheKey = () => 'xuantie-engraved-' + index;
  m.metalness = Math.min(1,preset.metalness*1.31);
  m.roughness = Math.max(0.57, preset.roughness*2.26);
  m.needsUpdate = true;
}

let heraldry: THREE.Texture | undefined;
const faces = new Map<number,THREE.PlaneGeometry>();
function sealFace(i: number): THREE.PlaneGeometry {
  let face = faces.get(i);
  if (face) return face;
  face = new THREE.PlaneGeometry(0.159,0.159);
  const uv = face.getAttribute('uv');
  for (let k=0;k<uv.count;k++) uv.setXY(k, (i%4+uv.getX(k))/4, (i<4?1:0)*0.5+uv.getY(k)/2);
  faces.set(i,face);
  return face;
}

const wings: Pt[][] = [
  [[0,0],[0.12,0.03],[0.24,0.2],[0.22,0.32],[0.41,0.56],[0.18,0.42],[0.13,0.3],[0.02,0.22]],
  [[0,0],[0.15,0.02],[0.24,0.21],[0.18,0.36],[0.09,0.32],[0.05,0.15]],
  [[0,0],[0.2,0.06],[0.52,0.42],[0.18,0.31],[0.05,0.15]],
  [[0,0],[0.17,0.19],[0.26,0.58],[0.09,0.37],[-0.02,0.13]],
  [[0,0],[0.22,0.14],[0.52,0.21],[0.24,0.29],[0.07,0.17]],
  [[0,0],[0.23,0.06],[0.33,0.32],[0.23,0.36],[0.18,0.22],[0.08,0.31],[-0.02,0.25]],
  [[0,0],[0.11,0.04],[0.28,0.45],[0.14,0.38],[0.01,0.25]],
  [[0,0],[0.19,0.07],[0.43,0.42],[0.21,0.31],[0.12,0.37],[0.06,0.19]],
];

const finishes = new WeakMap<THREE.Object3D, {materials: THREE.Material[]; mounts: THREE.Group[]}>();
export function releaseRegalia(root: THREE.Object3D): void {
  const old = finishes.get(root);
  if (!old) return;
  for (const group of old.mounts) group.removeFromParent();
  for (const mat of old.materials) mat.dispose();
  finishes.delete(root);
}

export function mountRegalia(root: THREE.Object3D, p: MechSkinPreset, index: number, corrupted = false): void {
  const chest = root.getObjectByName('Chest');
  const head = root.getObjectByName('Head');
  if (!head || !chest || !wings[index]) return;
  releaseRegalia(root);
  const lacquer = new THREE.MeshStandardMaterial({color:p.primaryHex, metalness:p.metalness, roughness:p.roughness});
  const brass = new THREE.MeshStandardMaterial({color:0xd4b17c, metalness:0.88, roughness:0.39});
  const edge = new THREE.MeshStandardMaterial({color:p.trailHex, emissive:p.accentHex, emissiveIntensity:0.76, metalness:0.64, roughness:0.29});
  heraldry ??= loadSurfaceTexture(publicUrl('/art/textures/mech_seals.webp'),'#000000',false);
  const seal = new THREE.MeshStandardMaterial({alphaMap:heraldry, alphaTest:0.39, color:0xf9db93, emissive:p.accentHex,
    emissiveIntensity:0.24, roughness:0.47, metalness:0.78, polygonOffset:true, polygonOffsetFactor:-1});
  const mounts: THREE.Group[]=[];
  finishes.set(root,{materials:[lacquer,brass,edge,seal],mounts});
  const holder = (parent: THREE.Object3D) => {
    const group = new THREE.Group();
    parent.add(group); mounts.push(group);
    group.name='regalia_'+p.id;
    return group;
  };
  for (const s of [-1,1]) {
    const arm = root.getObjectByName(s===1?'UpperArm.L':'UpperArm.R');
    if (!arm) continue;
    const g = holder(arm);
    const heavy = index===1 || index===2 || index===5;
    const mount = root.userData.mech==='blade' ? 0.26 : heavy?0.25:0.18;
    g.position.set(s*mount,heavy?0.16:0.1,0);
    g.rotation.y=-s*0.31;
    const n = [2,1,3,2,4,1,3,2][index];
    if (corrupted) {
      // The different fractured silhouettes deliberately avoid the hero insignia.
      const spine = holder(chest);
      spine.position.set(s*(0.16+0.025*index),0.26,-0.31);
      for (let j=0;j<n+2;j++) {
        const fracture = new THREE.Mesh(extrude(wings[(index+j)%7], 0.069, 0.009),j===1?edge:lacquer);
        const angle = (j-1.8)*0.49+index*0.19;
        fracture.rotation.set(-0.29-0.09*j,-s*0.34,-s*angle);
        fracture.scale.set(s*(1.1+j*0.15),1.25+index*0.1,1);
        fracture.position.set(s*(0.06+j*0.084),0.28-j*0.105,-0.018*j);
        fracture.castShadow=true;
        spine.add(fracture);
      }
    }
    for (let i=0;i<n;i++) {
      const shape = wings[index].map(([x,y]):Pt=>[s*x,y]);
      const plate = new THREE.Mesh(extrude(shape,0.081,0.009),i%2?brass:lacquer);
      plate.castShadow = true;
      plate.rotation.z=-s*(i*0.31-0.16);
      plate.position.set(s*i*0.041,-i*0.053,-i*0.08);
      g.add(plate);
      const inset = new THREE.Mesh(extrude(shape,0.009,0.002),i===0?edge:lacquer);
      inset.position.set(0,0.02,0.044); inset.scale.set(0.86,0.84,1);
      plate.add(inset);
    }
    if (index===7 || index===0 || index===6) {
      const crown=holder(head);
      crown.position.set(s*0.104,0.153,-0.076);
      const plume=new THREE.Mesh(extrude(wings[index],0.053,0.006),brass);
      plume.scale.set(s*0.57,0.67,0.45); plume.rotation.x=-0.85; crown.add(plume);
    }
    if (corrupted) continue;
    const insignia = holder(arm);
    const dims: Record<string, number[]> = {
      blade:[0.173,0.166,0.325],cannon:[0.105,0.15,0.385],tank:[0.105,0.14,0.367],
      dash:[0.204,0.065,0.182],falcon:[0.122,0.046,0.212],anvil:[0.118,0.109,0.242],wolf:[0.105,0.046,0.209],
    };
    const [x,y,z] = dims[root.userData.mech] ?? dims.blade;
    insignia.position.set(x*s,y,z); insignia.rotation.y=0.18*s;
    const bezel = new THREE.Mesh(rbox(0.187,0.198,0.033,0.014),brass);
    const field = new THREE.Mesh(rbox(0.175,0.186,0.035,0.011),lacquer);
    const sign = new THREE.Mesh(sealFace(index),seal);
    field.position.z=0.005; sign.position.z=0.024;
    insignia.add(bezel,field,sign);
  }
}
