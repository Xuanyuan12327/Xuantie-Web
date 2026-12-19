/**
 * Campaign sentries. The very same cut profiles build the lightweight fallback
 * and the high-detail, baked and rigged GLBs in scripts/bake-frames.mjs.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { MatSlot } from '../GlbMech';
import type { MechKit } from '../MechKit';
import type { MechId } from '../../../config';
import { applyFresnel, createRimUniforms } from '../CharacterRim';
import { getSharedTrimMaps } from '../MechTextures';

export const SENTRY_KINDS = ['drone','turret','trooper','shield_heavy','caster'] as const;
export type MinionKind = typeof SENTRY_KINDS[number];
export const SENTRY_STYLE: Record<MinionKind,MechId> = {
  drone:'dash',turret:'cannon',trooper:'blade',shield_heavy:'tank',caster:'cannon',
};
export interface MinionMeshBuild { kind: MinionKind; group: THREE.Group; tris: number }
type V = [number,number,number];
type Pt = [number,number];

export const SENTRY_PAINT = {
  drone: { primary:0x516876, secondary:0x7d242e, glow:0xff3454, glowHot:0xffaa84, seed:331 },
  turret:{primary:0x414655,secondary:0xa2411d,glow:0xff7133,glowHot:0xffde77,seed:337},
  trooper:{primary:0x703536,secondary:0xa98444,glow:0xff405e,glowHot:0xffca9e,seed:347},
  shield_heavy:{primary:0x274458,secondary:0xa68249,glow:0x36beff,glowHot:0xaffbff,seed:349},
  caster:{primary:0x58426a,secondary:0x9d6444,glow:0xba5bfa,glowHot:0xf5bbff,seed:353},
};

/** Absolute pivots in the bind pose. The two flying types articulate their
 * wings via shoulder joints. The turret's elevating carriage uses the elbow. */
export function sentryRig(kind: MinionKind): Record<string,V> {
  const drone=kind==='drone', turret=kind==='turret';
  const h=drone?1224:turret?865:1431;
  const w=drone?251:turret?278:kind==='shield_heavy'?416:318;
  const joint: Record<string,V> = {
    J_Hip:[0,0,0], J_Torso:[0,h-263,0], J_Head:[0,h+(drone?30:turret?88:186),0],
    J_Optic:[0,h+(drone?30:turret?88:186),187],
  };
  for(const k of [-1,1]) {
    const s=k>0?'L':'R';
    joint['J_Arm'+s]=[w*k,h,0];
    joint['J_Elbow'+s]=[k*(w+62),h-(drone?39:turret?0:239),31];
    joint['J_Palm'+s]=[k*(w+73),h-(turret||drone?32:548),194];
    joint['J_Grip'+s]=[k*(w+73),h-(turret||drone?62:584),251];
    joint['J_Leg'+s]=[k*147,913,0];
    joint['J_Shin'+s]=[k*203,551,12];
    joint['J_Foot'+s]=[k*231,130,35];
  }
  return joint;
}

type Emit=(joint:string,g:THREE.BufferGeometry,slot:MatSlot,tier:number)=>void;
export function modelSentry(kind: MinionKind, high: boolean, emit: Emit): void {
  const heavy=kind==='shield_heavy', drone=kind==='drone', turret=kind==='turret', caster=kind==='caster';
  const P='armorPrimary', S='armorSecondary', D='armorDark', J='joint', M='weapon', E='energy', G='edgeWear';
  const V3 = (a:V)=>new THREE.Vector3(...a);
  let owner='J_Torso';
  function part(g:THREE.BufferGeometry,slot:MatSlot,tier=0):void {
    if (high || !tier) emit(owner,g.scale(0.001,0.001,0.001),slot,tier);
  }
  function plate(slot:MatSlot, outline:Pt[], depth:number, z:number, sign=1, tier=0, bevel=6):void {
    if (tier && !high) return;
    const shape=new THREE.Shape(outline.map(([x,y])=>new THREE.Vector2(x*sign,y)));
    shape.closePath();
    part(new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:high || depth>51,bevelSegments:1,
      bevelSize:bevel,bevelThickness:bevel}).translate(0,0,z-depth*0.5),slot,tier);
  }
  function box(slot:MatSlot, p:V, dims:V, r=0, tier=0):void {
    if (!high && tier) return;
    const g=high?new RoundedBoxGeometry(...dims,1,Math.min(12,Math.min(...dims)*0.22)):new THREE.BoxGeometry(...dims);
    part(g.rotateZ(r).translate(...p),slot,tier);
  }
  function shaft(slot:MatSlot,a:V,b:V,w:number,end=w,tier=0):void {
    const A=V3(a), B=V3(b), dir=B.clone().sub(A);
    part(new THREE.CylinderGeometry(end,w,dir.length(),high?14:7)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()))
      .translate(...A.lerp(B,0.5).toArray()),slot,tier);
  }
  function iris(x:number,y:number,z:number,r:number):void {
    shaft(D,[x,y,z-52],[x,y,z+24],r,r*0.93);
    shaft(M,[x,y,z+18],[x,y,z+43],r*0.81,r*0.73);
    shaft(E,[x,y,z+43],[x,y,z+49],r*0.52,r*0.48);
    shaft('energyCore',[x,y,z+47],[x,y,z+56],r*0.35,r*0.31,1);
    part(new THREE.TorusGeometry(r*0.66,r*0.068,high?6:4,high?22:11).translate(x,y,z+43),G);
    if (high) for(let i=0;i<6;i++) {
      const x1=x+Math.sin(i*Math.PI/3)*r*0.9, y1=y+Math.cos(i*Math.PI/3)*r*0.9;
      shaft(J,[x1,y1,z+21],[x1,y1,z+39],r*0.1,r*0.082,2);
    }
  }
  const w=drone?283:turret?314:heavy?382:288;
  const hh=drone||turret?0.91:1.29;
  plate(D,[[-w*0.67,395], [w*0.67,395], [w,265], [w*0.59,135], [0,38],[-w*0.59,135],[-w,265]],335,0);
  for(const s of [-1,1]) {
    plate(P,[[11,329],[w*0.71,417],[w+46,357],[w*0.89,247],[w*0.42,196],[4,239]],139,125,s);
    plate(S,[[17,247],[w*0.38,217],[w*0.91,266],[w*0.73,203],[56,161]],35,209,s,0,3);
    for(let j=0;j<3;j++) box(M,[s*w*0.62,321-j*21,204],[99,11,13],s*0.18,1);
    shaft(J,[s*142,145,-36],[s*w*0.63,366,-160],70,88);
    shaft(D,[s*142,129,-45],[s*w*0.63,338,-197],46,53,1);
    box(P,[s*101,247,-202],[133,280,97],s*-0.07,1);
  }
  iris(0,255,199,drone?124:73);
  if (!drone && !turret) {
    shaft(J,[0,-231,0],[0,133,0],146,200);
    plate(M,[[-207,-157],[0,-211],[207,-157],[218,-263],[0,-354],[-218,-263]],249,3);
    for(const s of [-1,1]) {
      plate(S,[[11,-216],[189,-158],[245,-192],[133,-275],[33,-286]],61,143,s,1);
      plate(P,[[166,-176],[259,-142],[328,-342],[208,-437],[109,-346]],135,29,s,1);
      plate(G,[[183,-196],[244,-161],[267,-187],[214,-233]],13,108,s,2,2);
    }
    for (let j=0;j<4;j++) {
      const v=109-j*72, k=(162-j*14)*hh;
      plate(j%2?D:P,[[-k,v+36],[0,v-11],[k,v+39],[k-16,v-27],[0,v-96],[-k+16,v-23]],48,148-j*14);
      if (high) box(G,[0,v-48,172-j*14],[45,16,17],0,1);
    }
  }
  owner='J_Head';
  if (drone || turret) {
    plate(P,[[-211,57],[-115,173],[95,172],[218,81],[134,14],[0,-21],[-136,19]],252,5);
    for(const s of [-1,1]) {
      shaft(J,[s*129,54,-36],[s*236,205,-87],21,3);
      box(M,[s*141,79,-55],[61,83,57],s*-0.33,1);
    }
    if(turret) iris(0,91,139,71);
    else plate(E,[[-117,84],[0,68],[117,84],[61,47],[-56,48]],22,146);
  } else {
    shaft(D,[0,-86,0],[0,154,0],99,112);
    plate(D,[[-128,44],[-106,123],[89,131],[134,49],[83,-79],[0,-122],[-84,-81]],162,46);
    for (const s of [-1,1]) {
      plate(P,[[0,63],[136,111],[122,167],[26,198],[0,156]],146,63,s);
      plate(P,[[76,33],[149,87],[151,-37],[44,-124],[27,-33]],77,111,s);
      plate(E,[[4,46],[113,75],[88,36],[19,16]],11,155,s,0,2);
      plate(G,[[62,148],[82,228],[caster?182:123,caster?329:269],[126,137]],39,41,s);
    }
    plate(M,[[-39,-11],[0,16],[39,-11],[30,-88],[0,-117],[-30,-88]],34,142);
    for(let k=-1;k<=1;k++) box(J,[k*18,-54,164],[9,54,5],0,1);
  }
  for(const s of [-1,1]) {
    const side=s===1?'L':'R';
    owner='J_Arm'+side;
    if (drone) {
      // Articulated scissor vanes around a ducted rotor.
      for(let j=0;j<3;j++) {
        const v=132-j*96;
        plate(j===1?D:P,[[0,v-58],[132,v+41],[331,v+112],[596-j*58,v+184],[421,v+68],[59,v-128]],63,37-j*35,s);
        plate(j===1?G:E,[[58,v-89],[385,v+52],[451,v+104],[214,v-3]],11,82-j*35,s,0,1);
      }
      const x=s*284;
      part(new THREE.TorusGeometry(133,29,high?7:5,high?28:16).rotateX(1.19).translate(x,-61,-37),M);
      shaft(D,[x,-117,-64],[x,22,-5],54,46);
      for(let j=0;j<6;j++) {
        const a=j*Math.PI/3;
        part(new THREE.BoxGeometry(103,14,34).translate(78,0,0).rotateZ(a).rotateX(1.19).translate(x,-61,-37),P,j>2?1:0);
      }
      shaft(E,[x,-124,-67],[x,-114,-64],35,38);
    } else if (turret) {
      shaft(J,[s*-51,0,0],[s*125,0,0],139,122);
      plate(S,[[46,41],[211,78],[137,4],[168,-77],[102,-147],[66,-35]],81,108,s,1);
      plate(P,[[-76,147],[104,181],[186,43],[119,-129],[-36,-109]],269,4,s);
      iris(s*89,62,153,61);
    } else {
      shaft(M,[0,0,0],[s*63,-259,49],91,73);
      for(let j=0;j<(heavy?3:2);j++) {
        const v=103-j*69;
        plate(j===1?S:P,[[-87,v+19],[77,v+96],[214,v+46],[247,v-83],[88,v-94],[-37,v-56]],208,41-j*29,s);
        box(G,[s*92,v-43,156-j*29],[196,13,15],-s*0.12,1);
      }
    }
    owner='J_Elbow'+side;
    if(drone || turret) {
      const length=drone?363:623;
      shaft(D,[0,-69,-129],[0,-69,length],drone?78:113,drone?53:79);
      shaft(P,[0,-69,-21],[0,-69,length*0.65],drone?106:139,drone?77:119);
      for (let j=0;j<4;j++) {
        const z=length*(0.36+j*0.14);
        shaft(j===1?S:M,[0,-69,z],[0,-69,z+19],drone?89:128,drone?82:121,j===2?1:0);
      }
      iris(0,-69,length,drone?64:89);
    } else {
      shaft(D,[0,-9,0],[s*11,-313,165],97,63);
      plate(P,[[-93,-46],[27,42],[142,32],[132,-176],[69,-259],[-69,-218]],122,95,s);
      shaft(M,[-97,0,0],[93,0,0],63,63,1);
      box(D,[s*11,-307,171],[139,161,145]);
      for(let j=0;j<4;j++) box(j%2?M:P,[s*17+j*31-52,-325,248],[27,86,68],0,1);
      if(heavy && s===1) {
        plate(D,[[-452,298],[297,315],[417,213],[375,-676],[53,-811],[-403,-645]],141,307);
        for(const k of [-1,1]) {
          plate(P,[[24,214],[292,274],[355,162],[308,-593],[28,-721],[104,-315]],73,421,k);
          plate(G,[[151,263],[335,244],[388,142],[316,-567],[292,-498],[331,136]],15,482,k,0,2);
        }
        iris(0,-117,463,182);
      } else if (caster && s===1) {
        shaft(G,[8,-1049,188],[8,561,188],24,19);
        iris(8,517,191,123);
        for(const k of [-1,1]) plate(G,[[47,406],[184,589],[93,744],[102,572]],47,201,k);
      } else if (s<0) {
        plate(M,[[-77,-317],[96,-208],[207,-614],[177,-871],[38,-533]],69,222);
        plate(E,[[68,-373],[164,-654],[172,-842],[98,-596]],14,261,1,0,2);
      }
    }
    owner='J_Hip';
    if (turret) {
      for (const k of [-1,1]) {
        shaft(J,[s*129,406,k*106],[s*370,152,k*347],89,113);
        shaft(P,[s*199,355,k*182],[s*332,169,k*319],123,108);
        box(M,[s*382,91,k*357],[239,160,297]);
        box(S,[s*382,77,k*357],[251,48,303],0,1);
        if(high) {
          plate(P,[[165,396],[306,371],[484,174],[388,131],[245,283]],97,k*327,s,1);
          shaft(M,[s*309,203,k*324],[s*309,203,k*401],55,46,1);
          shaft(E,[s*309,203,k*393],[s*309,203,k*411],24,21,1);
          for(let j=-1;j<2;j++) box(D,[s*382+77*j,66,k*506],[62,96,35],0,1);
        }
      }
    } else if (caster) {
      for(let j=0;j<3;j++) {
        const dx=j*118, y=j*107;
        plate(j===1?S:P,[[71+dx,1139],[167+dx,1006],[241+dx,531+y],[139+dx,196+y],[25+dx,457+y]],107,77-j*79,s);
        plate(E,[[92+dx,731],[142+dx,546+y],[134+dx,289+y],[88+dx,527]],13,144-j*79,s,0,1);
      }
    } else if(!drone) {
      owner='J_Leg'+side;
      shaft(D,[0,14,0],[s*53,-339,17],94,82);
      plate(P,[[-86,41],[166,21],[173,-235],[53,-341],[-91,-176]],152,51,s);
      owner='J_Shin'+side;
      shaft(M,[0,0,0],[s*28,-420,19],95,72);
      plate(P,[[-108,51],[86,39],[153,-167],[69,-394],[-42,-346]],113,89,s);
      plate(S,[[-92,19],[0,104],[94,27],[40,-74],[0,-124],[-85,-61]],77,183,s);
      for(let j=0;j<3;j++) box(J,[s*22,-127-j*56,155],[89,27,16],s*0.14,1);
      owner='J_Foot'+side;
      box(D,[0,-76,79],[222,99,377]);
      plate(P,[[-103,45],[82,44],[131,-79],[-122,-73]],215,134,s);
      for(let j=-1;j<2;j++) box(M,[j*71,-63,247],[66,61,66],0,1);
    }
  }
  if(turret) {
    owner='J_Hip';
    for(let i=0;i<4;i++) shaft(i%2?P:J,[0,169+99*i,0],[0,266+99*i,0],305-i*29,287-i*31);
    shaft(J,[0,492,0],[0,803,0],173,115);
    shaft(G,[0,531,0],[0,564,0],226,224,1);
    shaft(E,[0,575,0],[0,589,0],184,186,1);
    owner='J_Torso';
    shaft(D,[0,-9,0],[0,191,0],203,176);
    shaft(M,[0,2,0],[0,51,0],209,236,1);
    for(let j=0;j<16;j++) {
      const a=j*Math.PI/8;
      box(j%4===0?S:M,[Math.sin(a)*256,-175,Math.cos(a)*256],[54,102,47],0,2);
    }
  }
}

export function countObjectTris(root: THREE.Object3D): number {
  let tris=0;
  root.traverse(o=>{
    const g=(o as THREE.Mesh).geometry;
    if(g) tris+=(g.index?.count ?? g.attributes.position.count)/3;
  });
  return Math.round(tris);
}

export function buildMinionMesh(kind:MinionKind, accent?:number): MinionMeshBuild {
  const joint=sentryRig(kind), palette=SENTRY_PAINT[kind], group=new THREE.Group();
  const color: Partial<Record<MatSlot,number>> = {armorPrimary:palette.primary,armorSecondary:palette.secondary,
    armorDark:0x20222d,joint:0x363742,weapon:0x646268,edgeWear:0xb89565,energy:accent??palette.glow};
  const trim=getSharedTrimMaps(), rim=createRimUniforms(1,0.23);
  const mats = new Map<MatSlot,THREE.MeshStandardMaterial>();
  modelSentry(kind,false,(name,g,slot)=>{
    let mat=mats.get(slot);
    if (!mat) {
      const lamp=slot==='energy';
      mat=new THREE.MeshStandardMaterial({
        name:'sentry_'+kind+':'+slot, color:color[slot]??0x483849, roughness:lamp?0.24:0.62,
        metalness:lamp?0.12:0.63, emissive:lamp?color[slot]:0, emissiveIntensity:lamp?1.54:0,
        ...(trim&&!lamp?{normalMap:trim.normalMap,roughnessMap:trim.ormMap,metalnessMap:trim.ormMap}:{}),
      });
      if (!lamp) applyFresnel(mat,rim);
      mats.set(slot,mat);
    }
    const mesh=new THREE.Mesh(g,mat);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.position.fromArray(joint[name]).multiplyScalar(0.001);
    group.add(mesh);
  });
  return {kind,group,tris:countObjectTris(group)};
}
export const buildDroneMinion=(accent?:number)=>buildMinionMesh('drone',accent);
export const buildTurretMinion=(accent?:number)=>buildMinionMesh('turret',accent);
export const buildCasterMinion=(accent?:number)=>buildMinionMesh('caster',accent);
export const buildLightTrooperMinion=(accent?:number)=>buildMinionMesh('trooper',accent);
export const buildShieldHeavyMinion=(accent?:number)=>buildMinionMesh('shield_heavy',accent);

/** Network fallback keeps gameplay sockets and the same silhouette. Only its
 * unshared geometry belongs to the actor. The kit owns the materials. */
export function equipSentry(kit: MechKit, kind: MinionKind): THREE.BufferGeometry[] {
  const p=sentryRig(kind);
  const pivots:Record<string,THREE.Object3D>={J_Hip:kit.body};
  const pieces:THREE.BufferGeometry[]=[];
  const palette=SENTRY_PAINT[kind];
  kit.mats.armorPrimary.color.setHex(palette.primary);
  kit.mats.armorSecondary.color.setHex(palette.secondary);
  kit.mats.energy.emissive.setHex(palette.glow);
  function bind(obj:THREE.Object3D,name:string,root='J_Hip') {
    const a=p[name], b=p[root];
    obj.position.set(a[0]-b[0],a[1]-b[1],a[2]-b[2]).multiplyScalar(0.001);
    pivots[name]=obj;
  }
  bind(kit.torso,'J_Torso'); bind(kit.head,'J_Head','J_Torso');
  for (const side of ['L','R'] as const) {
    const s=side==='L'?1:-1, tag=side.toLowerCase();
    const shin=kit[`shin${side}`], elbow=kit[`elbow${side}`];
    bind(kit[`arm${side}`],'J_Arm'+side);
    bind(elbow,'J_Elbow'+side,'J_Arm'+side);
    bind(kit[`leg${side}`],'J_Leg'+side);
    bind(shin,'J_Shin'+side,'J_Leg'+side);
    const foot=kit.groupOf(shin);
    bind(foot,'J_Foot'+side,'J_Shin'+side);
    kit.mount('foot_'+tag,foot,0,-0.125,0.032);
    kit.mount('back_thruster_'+tag,kit.torso,s*0.106,0.196,-0.253);
    kit.mount('thruster_'+tag,kit.torso,s*0.106,0.196,-0.253);
    const z=kind==='drone'?0.375:kind==='turret'?0.638:0.277;
    kit.mount('muzzle_'+tag,elbow,0,z>0.3?-0.069:-0.318,z);
    kit.mount('weapon_tip_'+tag,elbow,0,z>0.3?-0.069:-0.759,z);
  }
  kit.mount('shield_center',kit.torso,0,0.255,0.235);
  kit.mount('thruster_back',kit.torso,0,0.213,-0.246);
  modelSentry(kind,false,(bone,g,slot)=>{
    kit.mesh(pivots[bone],g,kit.mats[slot==='silk'?'rubber':slot],undefined,undefined,{receive:true});
    pieces.push(g);
  });
  return pieces;
}
