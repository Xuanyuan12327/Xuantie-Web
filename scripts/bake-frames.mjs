/**
 * npm run art:frames [-- blade ...]
 * Inputs are kept outside public. Rebuilds can never ingest a previous output GLB.
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { B, mechanics } from './frames/workshop.mjs';
import { gauntlets, identity, cloth } from './frames/identity.mjs';
import { occlude } from './frames/occlusion.mjs';
import { coat } from './frames/surfaces.mjs';
import { names, writeFrame } from './frames/glb.mjs';
import { guardians, forgeGuardian } from './frames/guardians.mjs';
import { animations } from './frames/motion.mjs';

const vite = await createServer({configFile:false, server:{middlewareMode:true,hmr:false,watch:null}, appType:'custom',optimizeDeps:{noDiscovery:true}});
const { FIT, refineJoint } = await vite.ssrLoadModule('/src/art/mechs/RigRefinement.ts');
const { PALETTES } = await vite.ssrLoadModule('/src/art/mechs/MechMaterials.ts');
const { MECHS } = await vite.ssrLoadModule('/src/config.ts');
const poses = await vite.ssrLoadModule('/src/art/mechs/PoseTrack.ts');
const { SENTRY_KINDS, SENTRY_PAINT, SENTRY_STYLE, sentryRig, modelSentry } = await vite.ssrLoadModule('/src/art/mechs/builders/Minions.ts');
await vite.close();

const materials = Object.fromEntries(Object.entries(names).map(([a,b]) => [b,a]));
Object.assign(materials, { fin_cyan:'energy', feather_red:'horn', belt_cream:'edgeWear', claw_gold:'edgeWear' });
const omit = {
  blade:/crescent_horn|shoulder_horn|wing_blade|shoulder_spike|_finger|_thumb|sword_knuckle/,
  cannon:/antenna|fist_finger|fist_knuckle|fist_thumb/,
  tank:/bull_horn|horn_ring|r_knuckle/,
  wolf:/^mane_|claw_finger|claw_tip|eye_visor/,
  falcon:/^mantle_|^eye_lens|^eye_ring|antenna/,
  anvil:/shoulder_tail|crest|^jaw_|^visor/,
  dash:/^ear_fin_back/,
};
const skeletalParent = n => {
  if (n === 'J_Hip') return null;
  const side = n.slice(-1);
  if (n.startsWith('J_Shin')) return 'J_Leg'+side;
  if (n.startsWith('J_Elbow')) return 'J_Arm'+side;
  if (n.startsWith('J_Palm')) return 'J_Elbow'+side;
  if (n.startsWith('J_Grip')) return 'J_Palm'+side;
  if (n.startsWith('J_Foot')) return 'J_Shin'+side;
  if (n === 'J_Optic') return 'J_Head';
  if (n.startsWith('D_wing') || n === 'J_Head') return 'J_Torso';
  if (n === 'D_gun') return 'J_ElbowR';
  if (n === 'D_barrel') return 'D_gun';
  if (n === 'D_shield') return 'J_ElbowL';
  if (n.startsWith('D_shield_')) return 'D_shield';
  return 'J_Hip';
};

function standardize(geo) {
  if (geo.index) geo = geo.toNonIndexed();
  if (!geo.hasAttribute('normal')) geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const ao = geo.attributes.color;
  const rgb = new Float32Array(n.count * 3);
  for (let k=0;k<n.count;k++) {
    const v = Math.min(1, Math.max(0.46, (ao?.getX(k) ?? 0.89) * (0.92 + n.getY(k)*0.11)));
    rgb.set([v,v,v],3*k);
  }
  for (const k of Object.keys(geo.attributes)) if (k!=='position' && k!=='normal') geo.deleteAttribute(k);
  geo.setAttribute('color',new T.BufferAttribute(rgb,3));
  geo.clearGroups();
  return geo;
}

function bindFrame(id) {
  const joints = new Map(), markers = [], items = [];
  const frame = { id, joints, markers, items, add(joint, input, slot, tier=0, weights=null, base=joint) {
    const geo = standardize(input.applyMatrix4(joints.get(base).matrix));
    const partition = /^J_(Elbow|Palm|Grip)/.test(joint) ? joint.slice(-1) : /^D_(barrel|gun)/.test(joint) ? 'R'
      : /^D_shield/.test(joint) ? 'L' : 'body';
    items.push({geo,slot,tier,weights,joint,partition});
  }};
  return frame;
}

async function compile(id) {
  if (SENTRY_KINDS.includes(id)) {
    const style = SENTRY_STYLE[id];
    const frame = bindFrame(style);
    frame.sentry = id;
    for (const [name,point] of Object.entries(sentryRig(id))) {
      frame.joints.set(name,{parent:skeletalParent(name),matrix:B(point)});
    }
    const mark = (name,parent,xyz,extras) => frame.markers.push({
      name,parent,translation:xyz.map(n=>n/1000),rotation:[0,0,0,1],extras
    });
    mark('M_shield_center',id==='shield_heavy'?'J_ElbowL':'J_Torso',id==='shield_heavy'?[0,-117,525]:[0,255,235]);
    mark('M_thruster_back','J_Torso',[0,213,-246]);
    for(const s of [-1,1]) {
      const k=s>0?'L':'R', suffix=k.toLowerCase();
      const tip=id==='drone'?[0,-69,375]:id==='turret'?[0,-69,638]
        :id==='caster'&&s===1?[8,517,191]:[s*15,-318,277];
      mark('M_muzzle_'+suffix,'J_Elbow'+k,tip);
      mark('M_weapon_tip_'+suffix,'J_Elbow'+k,s<0&&tip[1]===-318?[-174,-841,255]:tip);
      mark('M_foot_'+suffix,'J_Foot'+k,[0,-125,32]);
      mark('M_back_thruster_'+suffix,'J_Torso',[s*106,196,-253]);
      mark('M_thruster_'+suffix,'J_Torso',[s*106,196,-253]);
      mark('F_'+(s===1?0:1),'J_Torso',[s*106,196,-253],{flame_w:0.42});
    }
    modelSentry(id,true,frame.add);
    for(const item of frame.items) item.partition='body';
    const pal={ ...PALETTES[style], ...SENTRY_PAINT[id] };
    const clips=animations(frame,MECHS[style],poses);
    occlude(frame.items);
    mkdirSync('public/art/sentries',{recursive:true});
    writeFrame('public/art/sentries/'+id+'.glb',{...frame,id},coat(frame.items,pal,id,true),clips,pal);
    return;
  }
  if (guardians[id]) {
    const model = guardians[id];
    const frame = bindFrame(model.style);
    forgeGuardian(frame,id);
    const clips = animations(frame,MECHS[model.style],poses);
    const pal = { ...PALETTES[model.style], ...model.paint };
    console.log(id, frame.items.length, 'source pieces');
    occlude(frame.items);
    const images = coat(frame.items,pal,id);
    writeFrame('public/art/guardians/'+id+'.glb',{...frame,id},images,clips,pal);
    return;
  }
  if (!MECHS[id]) throw Error('Unknown rig: '+id);
  const bytes = readFileSync('art-source/frames/mech_'+id+'.glb');
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  scene.updateMatrixWorld(true);
  const fit = FIT[id];
  const frame = bindFrame(id);
  const { joints, markers, items } = frame;
  const groups = [];
  scene.traverse(o => {
    if (/^[JD]_/.test(o.name)) {
      joints.set(o.name,{parent:skeletalParent(o.name),matrix:o.matrixWorld.clone()}); groups.push(o);
    }
  });
  for (const side of ['L','R']) {
    const parent = 'J_Shin'+side, sign = side==='L'?1:-1;
    const foot = joints.get(parent).matrix.clone().multiply(B([sign*fit.shin[0],130-fit.shin[1],0]));
    joints.set('J_Foot'+side,{parent,matrix:foot});
  }
  gauntlets(frame);
  identity(frame,fit);
  mechanics(frame,fit);
  cloth(frame);
  for (const o of groups) {
    const base = o.name;
    const inv = o.matrixWorld.clone().invert();
    const shin = /^J_Shin/.test(base);
    for (const c of o.children) {
      if (/^[MF]_/.test(c.name)) {
        const parent = shin && /foot/.test(c.name) ? 'J_Foot'+base.slice(-1) : base;
        const local = joints.get(parent).matrix.clone().invert().multiply(c.matrixWorld);
        const p = new T.Vector3(), q = new T.Quaternion();
        local.decompose(p,q,new T.Vector3());
        markers.push({name:c.name,parent,translation:p.toArray(),rotation:q.toArray(),extras:c.userData});
        continue;
      }
      if (!c.isMesh || omit[id].test(c.name)) continue;
      const g = c.geometry.clone().applyMatrix4(inv.clone().multiply(c.matrixWorld));
      g.computeBoundingBox();
      const size = Math.max(...g.boundingBox.getSize(new T.Vector3()).toArray());
      const slot = materials[c.material.name] ?? 'armorPrimary';
      let bone = base;
      if (shin && /foot|^heel|^boot|^toe|^sole/.test(c.name)) bone = 'J_Foot'+base.slice(-1);
      if (/^J_Elbow/.test(base) && /palm|_hand|^hand|_fist|fist_core/.test(c.name)) bone = 'J_Palm'+base.slice(-1);
      const vital = /foot|hand|neck|visor|eye|grip|wrist|joint|finger|core|pommel|blade|handle|muzzle/.test(c.name);
      let tier = vital || size>=0.18 ? 0 : size>=0.085 ? 1 : 2;
      if (/_bolt|stud_|_seam|hazard_/.test(c.name)) tier = 2;
      frame.add(bone,g,slot,tier,null,base);
    }
    refineJoint(id,base,(geo,slot,tier)=>{
      geo.computeBoundingBox();
      const toe = shin && geo.boundingBox.max.y < -fit.shin[1]*0.74;
      const joint = toe ? 'J_Foot'+base.slice(-1) : base;
      frame.add(joint,geo,slot,tier,null,base);
    });
  }
  console.log(id, items.length, 'source pieces');
  const clipSet = animations(frame, MECHS[id], poses);
  const pal = PALETTES[id];
  occlude(items);
  const images = coat(items,pal,id);
  writeFrame('public/art/mechs/mech_'+id+'.glb',frame,images,clipSet,pal);
}

const ids = process.argv.slice(2);
for (const id of ids.length?ids:[...Object.keys(MECHS), ...Object.keys(guardians), ...SENTRY_KINDS]) await compile(id);
