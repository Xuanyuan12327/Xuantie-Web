/**
 * Five original campaign bodies. They share the joint contract and stance
 * vocabulary with the player roster but never import a player mesh.
 * All plate profiles are in millimetres, +Z towards the camera.
 */
import * as T from 'three';
import { B, tools, strips, vec } from './workshop.mjs';

export const guardians = {
  zhenyue_remnant: {style:'blade', span:467, leg:211, width:333, head:1946,
    paint:{primary:0x705648,secondary:0x871f23,dark:0x271e21,trim:0xc59360,glow:0xff144e,glowHot:0xff9bc3,seed:171}},
  yuantong_deep: {style:'cannon', span:585, leg:287, width:477, head:2010,
    paint:{primary:0x2c505c,secondary:0x163944,dark:0x142932,trim:0xbc9355,glow:0x0be4f3,glowHot:0xa1fafa,seed:187}},
  lingshu_phantom: {style:'dash', span:381, leg:165, width:292, head:2084,
    paint:{primary:0xd4cee8,secondary:0x77558f,dark:0x241e3a,trim:0xd3ae82,glow:0xd347ff,glowHot:0x57f6ff,seed:211}},
  taixu_colossus: {style:'anvil', span:656, leg:307, width:519, head:2062,
    paint:{primary:0x4a3d37,secondary:0x8e3414,dark:0x201a18,trim:0xab6838,glow:0xff5605,glowHot:0xffc141,seed:233}},
  primordial_xuantie: {style:'tank', span:498, leg:236, width:395, head:2027,
    paint:{primary:0x2e2e39,secondary:0x8f6831,dark:0x161922,trim:0xf2c26d,glow:0x14e9a9,glowHot:0xc8ffb5,seed:247}},
};
const P='armorPrimary', S='armorSecondary', D='armorDark', J='joint', G='edgeWear', M='weapon', E='energy', H='energyCore';
const sides = [-1,1];
const ring = (h,slot,x,y,z,r,t,tier=0,n=24) => h.part(new T.TorusGeometry(r,t,6,n).translate(x,y,z),slot,tier);
function flange(h, x,y,z,r, glow=true) {
  h.pipe(D,[x,y,z-51],[x,y,z+30],r,r*0.91,14);
  ring(h,M,x,y,z+27,r*0.84,r*0.112);
  ring(h,G,x,y,z+36,r*0.71,r*0.041,1);
  h.pipe(J,[x,y,z+22],[x,y,z+37],r*0.64,r*0.69,12);
  if (glow) {
    h.pipe(E,[x,y,z+37],[x,y,z+41],r*0.54,r*0.54,12);
    h.pipe(H,[x,y,z+40],[x,y,z+45],r*0.31,r*0.28,12);
  }
  for (let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    h.pin(x+Math.cos(a)*r*0.84,y+Math.sin(a)*r*0.84,z+39,r*0.08,2);
  }
}
function strut(h,start,end,r) {
  const a=vec(start),b=vec(end), p=t=>a.clone().lerp(b,t).toArray();
  h.pipe(J,start,end,r*0.91,r*0.91,10);
  h.pipe(M,p(0.26),p(0.91),r,r,12);
  h.pipe(D,start,p(0.54),r*1.36,r*1.28,12);
  for(const k of [0.07,0.23,0.49,0.84]) h.pipe(k===0.49?G:M,p(k),p(k+0.042),r*1.42,r*1.42,10,1);
}

function skeleton(frame,design) {
  const m=guardians[design], light=design==='lingshu_phantom';
  const {span,leg,head}=m;
  function bind(name,parent,point) { frame.joints.set(name,{parent,matrix:B(point)}); }
  function mark(name,parent,xyz,extras) {
    frame.markers.push({name,parent,translation:xyz.map(n=>n/1000),rotation:[0,0,0,1],extras});
  }
  bind('J_Hip',null,[0,0,0]);
  bind('J_Torso','J_Hip',[0,1370,0]);
  bind('J_Head','J_Torso',[0,head,34]);
  bind('J_Optic','J_Head',[0,head+75,196]);
  mark('M_shield_center','J_Torso',[0,302,365]);
  mark('M_thruster_back','J_Torso',[0,207,-401]);
  bind('D_swing_front','J_Hip',[0,1240,184]);
  bind('D_swing_back','J_Hip',[0,1240,-197]);
  for (const s of sides) {
    const side=s===1?'L':'R', suffix=side.toLowerCase();
    const knee=light?812:706;
    const armY=head-164;
    const handZ=design==='taixu_colossus'?350:270;
    bind('J_Arm'+side,'J_Hip',[span*s,armY,0]);
    bind('J_Elbow'+side,'J_Arm'+side,[(span+111)*s,armY-362,45]);
    bind('J_Palm'+side,'J_Elbow'+side,[(span+143)*s,armY-747,handZ]);
    bind('J_Grip'+side,'J_Palm'+side,[(span+143)*s,armY-740,handZ+69]);
    bind('J_Leg'+side,'J_Hip',[s*leg,1191,0]);
    bind('J_Shin'+side,'J_Leg'+side,[s*(leg+63),knee,20]);
    bind('J_Foot'+side,'J_Shin'+side,[s*(leg+87),130,23]);
    bind('D_swing_side_'+side,'J_Hip',[s*(leg+76),1290,6]);
    mark('M_foot_'+suffix,'J_Foot'+side,[0,-121,97]);
    mark('M_back_thruster_'+suffix,'J_Torso',[s*span*0.56,273,-312]);
    mark('M_thruster_'+suffix,'J_Torso',[s*span*0.56,273,-312]);
    mark('F_'+(s===1?0:1),'J_Torso',[s*span*0.56,273,-322],{flame_w:0.72});
    mark('M_muzzle_'+suffix,'J_Palm'+side,[0,0,169]);
    mark('M_weapon_tip_'+suffix,'J_Palm'+side,design==='zhenyue_remnant' && s===-1 ?
      [1191,1073,372] : design==='yuantong_deep' ? [0,-88,821] : [0,0,220]);
  }
}

function limbs(frame,design) {
  const m=guardians[design];
  const glass=design==='lingshu_phantom', forge=design==='taixu_colossus', ocean=design==='yuantong_deep';
  const royal=design==='primordial_xuantie', dark=design==='zhenyue_remnant';
  const w=m.leg*0.59+22;
  const hip=tools(frame,'J_Hip');
  hip.part(new T.CylinderGeometry(m.leg*1.29,m.leg*0.89,278,12).scale(1,1,0.53).translate(0,1201,0),D);
  hip.part(new T.CylinderGeometry(m.leg*1.46,m.leg*1.56,149,14).scale(1,1,0.55).translate(0,1223,0),D);
  hip.block(J,[0,1240,176],[m.leg*2.4,106,113],[0,0,0],15);
  hip.panel(G,[[-123,1291],[123,1291],[91,1190],[0,1154],[-91,1190]],239,47,1,9);
  hip.panel(D,[[-92,1274],[92,1274],[60,1204],[0,1179],[-60,1204]],264,29,1,7);
  flange(hip,0,1231,271,58,royal);
  for (const s of sides) {
    const span = m.leg*1.27;
    hip.panel(royal?G:P,[[83,1287],[span,1321],[span+76,1206],[span-22,1161],[117,1172]],239,47,s,8);
    for (let i=0;i<3;i++) {
      const x=129+i*(span-109)/3;
      hip.block(i===0?G:M,[s*x,1227,268],[37,96,18],[0,0,-s*0.1],5);
      hip.pin(s*x,1261,281,7);
    }
    hip.panel(royal?G:D,[[45,1148],[span-4,1119],[span+17,884],[span-65,756],[57,895]],204,67,s,8);
    for(let j=0;j<(glass?2:4);j++) {
      const a=1116-j*(glass?126:81);
      hip.panel(royal&&j===0?S:forge&&j%2===0?M:P,[[56,a+68],[span+13,a+77],[span+44,a-8],[span-14,a-74],[86,a-33]],252-16*j,47,s,7);
      hip.panel(royal||dark?G:forge?S:D,[[68,a+5],[span+24,a-19],[span-13,a-51],[88,a-15]],284-16*j,8,s,2,1);
    }
  }
  for (const s of sides) {
    const side = s>0?'L':'R';
    const leg=tools(frame,'J_Leg'+side), calf=tools(frame,'J_Shin'+side), foot=tools(frame,'J_Foot'+side);
    const knee=glass?812:706;
    const upperLength=1191-knee;
    strut(leg,[0,-15,0],[s*63,-upperLength,20],w*0.57);
    for (const j of sides) strut(leg,[w*0.57*j,-23,w*0.31],[s*58+w*0.58*j,-upperLength,39],w*0.16);
    leg.fold(P,[[58,-upperLength+31,w*0.44,49,35],[61,-upperLength*0.57,w*0.67,w*0.87,50],
      [17,-55,w*0.74,w*0.95,53],[4,-17,w*0.55,w*0.65,40]],w*1.05,s);
    for (let k=0;k<3;k++) {
      const y=-149-k*61;
      leg.panel(k===1?J:M,[[-w*0.48,y],[w*1.07,y+20],[w*1.03,y-15],[-w*0.42,y-28]],w*0.81,15,s,4,1);
    }
    const skirt=tools(frame,'D_swing_side_'+side);
    const count = royal?4:dark?5:glass?2:3;
    for(let k=0;k<count;k++) {
      const y=-k*72, a=w*0.95-k*5, dx=k*24;
      skirt.panel(k%2?D:P,[[dx-a,y+51],[dx+a*0.67,y+27],[dx+a,y-37],[dx+a*0.81,y-135],
        [dx+a*0.09,y-175],[dx-a*0.83,y-116]],w*0.95-k*14,w*0.76,s,11);
      skirt.panel(royal||k===0?G:M,[[dx-a*0.77,y-96],[dx+a*0.12,y-144],[dx+a*0.75,y-117],
        [dx+a*0.13,y-165]],w*1.34-k*14,12,s,3);
      skirt.pin((dx+a*0.64)*s,y-55,w*1.34-k*14,12);
    }
    const len=knee-138;
    calf.pipe(J,[-w*0.97,0,0],[w*0.97,0,0],w*0.69,w*0.69,12);
    calf.pipe(G,[s*w*0.88,0,0],[s*w*1.08,0,0],w*0.45,w*0.39,12);
    strut(calf,[0,-61,0],[s*24,-len,0],w*0.57);
    for (const j of sides) {
      strut(calf,[j*w*0.62,-42,-81],[s*21+j*w*0.53,-len,-17],w*0.25);
      calf.fold(P,[[22+j*w*0.68,-len+31,61,w*0.21,19],[j*w*0.84,-len*0.56,59,w*0.38,33],
        [j*w*0.94,-155,w*0.72,w*0.35,44],[j*w*0.74,-67,73,w*0.22,31]],w*1.21,s);
    }
    calf.fold(P,[[22,-len,w*0.74,w*0.32,31],[20,-len+104,w*0.79,w*0.74,37],
      [5,-107,w*0.88,w*0.91,w*0.48],[0,-38,w*0.86,w*0.56,39]],w*0.73,s);
    calf.fold(royal?G:J,[[26,-len+66,w*0.9,6,12],[20,-len+181,w*0.97,30,9],[0,-119,w*1.26,w*0.38,16]],15,s);
    const cap=glass?[[0,-183,w*1.35,22,13],[13,-61,w*1.32,w*0.8,55],[68,131,w*1.12,8,16]]:
      [[0,-143,w*1.4,41,17],[0,-43,w*1.29,w*0.76,60],[0,25,w*1.17,w*0.81,61],[0,114,w*0.93,38,45]];
    calf.fold(royal?S:P,cap,87,s);
    if(ocean) flange(calf,0,-18,w*1.43,w*0.42,true);
    if (forge) {
      calf.panel(D,[[-139,66],[21,144],[177,102],[159,-95],[32,-216],[-134,-148]],w*1.45,94,s,13);
      calf.line(E,[[-63*s,78,412],[11*s,-5,420],[76*s,15,415],[52*s,-89,409],[17*s,-122,402]],8);
      for(let j=0;j<3;j++) calf.block(P,[s*17,-218-79*j,w+15],[w*1.91,87,112],[-0.19,0,0],21);
    } else if (dark) {
      for(let j=0;j<4;j++) {
        const y=74-67*j;
        calf.panel(j===2?S:P,[[-98,y],[0,y+54],[113,y+21],[113,y-46],[33,y-99],[-88,y-68]],246-j*11,48,s,8);
        calf.pin(s*76,y-17,279-j*11,10);
      }
    } else if (royal) {
      calf.fold(G,[[0,-286,266,9,21],[0,-17,317,77,31],[0,183,225,14,13]],43,s);
      calf.panel(P,[[0,-196],[42,-17],[0,96],[-42,-17]],333,15,s,2);
    } else if (glass) {
      calf.fold(S,[[28,-485,167,11,16],[135,-162,135,47,25],[181,108,43,4,7]],28,s);
    }
    for(let k=0;k<4;k++) {
      foot.block(D,[0,-93, -102+k*111],[w*1.97,66,104],[0,0,0],11);
      foot.block(M,[0,-112, -101+k*111],[w*2,22,91],[0,0,0],4,1);
    }
    foot.block(P,[0,-32,62],[w*2,126,396],[0.09,0,0],23);
    for(let k=-1;k<=1;k++) {
      foot.block(k===0 && royal?G:P,[k*w*0.69,-35,237],[w*0.67,103,187],[0.19,0,0],15);
      foot.block(S,[k*w*0.69,-63,318],[w*0.53,13,42],[0,0,0],3);
    }
    foot.pipe(J,[-w*0.86,0,0],[w*0.86,0,0],94,94,12);
    const arm=tools(frame,'J_Arm'+side), fore=tools(frame,'J_Elbow'+side);
    const palm=tools(frame,'J_Palm'+side), fingers=tools(frame,'J_Grip'+side);
    arm.part(new T.SphereGeometry(w*1.04,18,12),D);
    strut(arm,[0,-5,0],[s*111,-362,45],w*0.57);
    arm.pipe(P,[s*34,-91,0],[s*83,-283,35],w*0.87,w*0.76,10);
    for (const j of sides) strut(arm,[s*41+j*w*0.55,-88,w*0.44],[s*103+j*w*0.46,-338,w*0.47],w*0.18);
    const fz=forge?305:225;
    fore.pipe(J,[-w,0,0],[w,0,0],w*0.61,w*0.61,12);
    fore.pipe(G,[s*w*0.89,0,0],[s*w*1.07,0,0],w*0.47,w*0.39,14,1);
    strut(fore,[0,0,0],[s*32,-385,fz],w*0.53);
    for(const j of sides) {
      fore.pipe(D,[s*34+j*w*0.57,-118,85],[s*32+j*w*0.43,-347,fz-21],w*0.38,w*0.25,9);
      fore.fold(P,[[j*w*0.51,-341,fz+64,38,24],[j*w*0.74,-219,fz+48,67,53],
        [j*w*0.78,-96,w*0.74,72,32],[j*w*0.59,18,43,26,17]],w*0.87,s);
    }
    fore.fold(P,[[31,-368,fz+71,w*0.4,31],[12,-171,fz*0.72+w,w*0.81,47],[29,-64,w*1.25,w*0.82,40],[14,69,w*0.72,29,14]],w*0.75,s);
    if(!glass) flange(fore,s*21,-172,fz*0.74+w*1.17,w*0.43,ocean);
    const knuckle = forge?62:ocean?45:34;
    palm.block(J,[0,0,0],[knuckle*4.2,knuckle*3.7,knuckle*3.4],[0,0,0],14);
    palm.block(P,[s*knuckle*1.5,-knuckle*0.12,41],[knuckle*1.66,knuckle*3.08,knuckle*2.78],[0,s*-0.42,0],13);
    for(let i=0;i<4;i++) {
      const x=(i-1.5)*knuckle;
      const r=knuckle*(i===3?0.83:1);
      fingers.block(royal?G:M,[x,0,0],[knuckle*0.91,r*1.66,r*1.16],[0,0,0],8);
      fingers.block(P,[x,-r*1.37,-6],[knuckle*0.9,r*1.05,r],[-0.27,0,0],6);
      fingers.block(J,[x,-r*2.14,-r*0.71],[knuckle*0.88,r*1.52,r*0.74],[1.17,0,0],6);
      fingers.pin(x,0,r*0.6,6);
    }
    // Braided pressure hose follows the two joints without breaking the elbow seam.
    const path = [[-15,-243,-62],[20,-286,-128],[55,-367,-154],[79,-440,-124],[87,-495,0]];
    for(let r=0;r<2;r++) {
      const spline=new T.CatmullRomCurve3(path.map(([x,y,z])=>vec([(x+r*58)*s,y,z])));
      const g=new T.TubeGeometry(spline,14,17,7).scale(0.001,0.001,0.001);
      const weights=Array.from(g.index.array,n=>Math.floor(n/8)/14);
      frame.add('J_Arm'+side,g,'rubber',1,i=>['J_Arm'+side,'J_Elbow'+side,T.MathUtils.smoothstep(weights[i],0.14,0.82)]);
    }
  }
}

function carapace(frame,design) {
  const {span,width:w,head}=guardians[design];
  const t=tools(frame,'J_Torso'), mask=tools(frame,'J_Head'), eye=tools(frame,'J_Optic');
  const ocean=design==='yuantong_deep', forge=design==='taixu_colossus', glass=design==='lingshu_phantom', royal=design==='primordial_xuantie';
  const y=head-1370;
  const front=glass?183:forge||ocean?324:234;
  const wide = w>400;
  const fg = tools(frame,'D_swing_front');
  fg.panel(D,[[-w*0.35,12],[w*0.35,12],[w*0.24,-246],[0,-361],[-w*0.24,-246]],0,118,1,11);
  fg.fold(royal?G:P,[[0,-314,54,11,13],[0,-205,63,w*0.19,32],[0,-32,61,w*0.27,40]],41);
  for(let j=0;j<4;j++) {
    const a=tools(frame,'D_swing_back');
    a.panel(j%2===0?P:D,[[-w*0.53,-j*74],[w*0.53,-j*74],[w*0.44,-j*74-133],[0,-j*74-174],[-w*0.44,-j*74-133]],j*11,111,1,12);
  }
  t.pipe(D,[0,-236,0],[0,y-62,0],w*0.61,w*0.94,12);
  t.pipe(J,[0,y-147,0],[0,y+27,0],157,111,12);
  t.pipe(G,[0,y-63,0],[0,y-40,0],159,159,12);
  for (let j=0;j<5;j++) {
    const v=168-63*j, k=w*(0.64-j*0.056);
    t.panel(j===0?P:D,[[-k,v+61],[0,v+12],[k,v+61],[k-36,v-16],[0,v-99],[-k+36,v-16]],
      front*0.72-j*12,99,1,7);
    t.panel(j===2 && forge ? E : royal ? G : M,[[-k+17,v+26],[0,v-18],[k-17,v+26],[k-41,v-5],[0,v-53],[-k+41,v-5]],
      front*0.72-j*12+57,16,1,3);
  }
  for (const s of sides) {
    t.pipe(D,[s*span*0.42,y-194,0],[s*span,y-154,0],178,139,12);
    strut(t,[s*w*0.38,-97,87],[s*w*0.83,y-227,129],wide?48:37);
    strut(t,[s*w*0.52,-91,18],[s*w*0.94,y-237,33],wide?39:28);
    for(let j=0;j<3;j++) t.line(j===1?M:'rubber',[[s*(104+j*41),65,-128],[s*(154+j*41),-9,-109],[s*(217+j*32),128,27],
      [s*(173+j*49),235,172]],wide?23:15);
    t.block(M,[s*w*0.46,y-277,-front*0.73],[w*0.63,388,239],[0,0,0],29);
    for (let j=0;j<5;j++) {
      t.block(j===0 && forge?E:D,[s*w*0.46,y-126-j*53,-front*0.73-129],[w*0.55,31,42],[0.28,0,0],6,1);
    }
    const z=front*0.83;
    const line=glass?y-196:y-241;
    const breast=[[7,line+78],[w*0.48,line+128],[w*0.91,line+183],[w*1.16,line+81],[w*0.95,line-54],
      [w*0.54,line-104],[44,line-124],[4,line-58]];
    t.panel(D,breast,z,front*1.01,s,21,0,0.17);
    t.fold(P,[[w*0.39,line-152,front+27,w*0.26,20],[w*0.54,line-84,front+72,w*0.45,43],
      [w*0.6,line+47,front+73,w*0.52,74],[w*0.74,line+111,front+14,w*0.38,61],[w*0.85,line+181,front-39,w*0.16,46]],106,s);
    const f=front+122;
    const color=royal?G:glass?S:forge?E:M;
    t.panel(color,[[5,line-36],[w*0.61,line+10],[w*1.02,line+127],[w*0.94,line+46],[w*0.65,line-24],[13,line-107]],f,24,s,4,0,0.045);
    t.panel(P,[[9,line-47],[w*0.46,line-14],[w*0.74,line+23],[w*0.65,line-9],[11,line-85]],f+15,21,s,3,0,0.05);
    for (let j=0;j<3;j++) t.pin(s*w*(0.62+j*0.11),line-32+j*21,f-3,11);
    const a=tools(frame,s>0?'J_ArmL':'J_ArmR');
    const size=wide?213:158;
    if (ocean) {
      a.part(new T.SphereGeometry(263,28,16,0,Math.PI*2,0,1.83).scale(1.12,1.01,1).translate(s*75,-18,0),P);
      for (let j=0;j<6;j++) {
        a.pipe(j===1||j===5?G:D,[s*75,-87+j*21,0],[s*75,-68+j*21,0],284-j*3,286-j*3,26);
      }
      flange(a,s*91,43,252,86,false);
      for (let j=-2;j<=2;j++) a.pin(s*(93+j*48),-46,279-Math.abs(j)*13,10);
    } else {
      const L=glass?393:wide?429:359, r=glass?0.75:1;
      for (let j=0;j<(glass?2:3);j++) {
        const v=93-j*80, f=size-j*11;
        const shell = [[-size*0.62,v-47],[13,v+75],[L*0.53,v+121*r],[L*0.77,v+74],[L-21,v-53],
          [L-79,v-94],[L*0.26,v-127],[-size*0.46,v-89]];
        a.panel(j===1 && royal?S:P,shell,f*0.34,size*1.38,s,13,0,0.12);
        a.panel(royal?G:forge&&j===1?E:M,[[3,v-68],[L*0.48,v-79],[L-41,v-29],[L-71,v-64],
          [L*0.34,v-104]],f+27,16,s,3,0,0.12);
        for (const q of [0.11,0.78]) a.pin(s*L*q,v-4,f+18-q*39,11);
      }
      if (forge||royal) flange(a,161*s,78,size+1,79,forge);
    }
    // Split mouth guard and ear mechanisms are visible in the close-up camera.
    if (!ocean) {
      mask.pipe(J,[s*96,63,3],[s*163,63,3],78,71,12);
      mask.pipe(G,[s*155,63,3],[s*176,63,3],51,43,12);
      mask.pipe(D,[s*173,63,3],[s*182,63,3],35,29,10);
      mask.panel(P,[[29,53],[113,108],[155,54],[139,-39],[64,-103],[22,-31]],112,67,s,7,0,0.16);
      mask.panel(M,[[12,19],[131,49],[112,-13],[32,-97],[11,-51]],145,51,s,7);
      mask.panel(D,[[0,107],[147,133],[103,39],[0,23]],193,62,s,5);
      eye.panel(E,[[7,-14],[123,32],[78,-8],[20,-31]],97,10,s,2);
      eye.panel(H,[[14,-17],[83,7],[49,-11],[19,-23]],105,4,s,1);
      mask.panel(royal?G:P, [[0,82],[96,110],[162,156],[103,224],[39,234],[0,186]],148,67,s,7,0,0.29);
      mask.line(G,[[s*55,11,191],[s*68,-8,183],[s*46,-59,181]],5,1);
      mask.pin(s*98,3,179,6);
    }
  }
  if (!ocean) {
    mask.part(new T.SphereGeometry(147,16,12).scale(1,1.21,1).translate(0,94,0),D);
    mask.fold(royal?G:P,[[0,-105,171,13,18],[0,-32,179,53,27],[0,24,158,36,31],[0,55,154,13,26]],41);
    mask.fold(P,[[0,81,194,9,9],[0,158,172,73,48],[0,261,76,76,38],[0,288,-49,28,25]],99);
  }
}

function remnant(frame) {
  const h=tools(frame,'J_Head'), torso=tools(frame,'J_Torso'), palm=tools(frame,'J_PalmR');
  // 16 curved sectors, with seam lips, central boss and a scalloped bronze brim.
  const n=16;
  for (let i=0;i<n;i++) {
    const a=i*Math.PI*2/n;
    for(let j=0;j<3;j++) {
      const low=126+j*66, r=415-j*123;
      const petal = new T.CylinderGeometry(r-122,r,69,5,1,true,a+0.004,2*Math.PI/n-0.008);
      h.part(petal.translate(0,low+34,0),j===2?M:P);
      h.pipe(i%2===0?M:D,[Math.sin(a)*r,low,Math.cos(a)*r],[Math.sin(a)*(r-128),low+68,Math.cos(a)*(r-128)],7,6,6,1);
    }
    h.pipe(G,[Math.sin(a)*414,122,Math.cos(a)*414],[Math.sin(a+Math.PI/8)*414,122,Math.cos(a+Math.PI/8)*414],7,7,7);
  }
  for(let j=0;j<3;j++) h.part(new T.TorusGeometry(412-j*124,9,6,48).rotateX(Math.PI/2).translate(0,124+j*66,0),j===0?D:J);
  h.pipe(J,[0,127,0],[0,323,0],399,39,32);
  h.pipe(G,[0,316,0],[0,344,0],67,45,14);
  h.panel(D,[[-153,88],[152,89],[131,14],[0,-6],[-119,16]],202,21,1,4);
  h.panel(E,[[-115,67],[11,35],[129,61],[56,24],[0,16],[-57,29]],222,5,1,1);
  for (const s of sides) {
    const a=tools(frame,s>0?'J_ArmL':'J_ArmR');
    for(let j=0;j<4;j++) {
      const y=175-j*46;
      a.fold('silk',[[251,y-117,182,126,31],[186,y-51,183,198,39],[84,y+26,107,217,48],[22,y+56,-96,129,43]],18,s);
    }
    torso.line('silk',[[s*443,417,194],[s*312,493,169],[s*155,535,111],[0,514,152]],58,0);
    torso.block(G,[s*268,434,219],[87,112,37],[0,0.15*s,-0.58*s],8);
  }
  for (let i=0;i<4;i++) {
    strips(frame,'J_Torso','D_Cape'+i+'_','silk',
      t=>[-474+320*i-(0.45+i*0.16)*645*t,495-1415*t+92*Math.sin(t*4.7),-139-481*t-51*Math.sin(t*8+i)],
      t=>231+47*t,25,19,true,true);
  }
  // Sword sections are built around the hand, so hit trails and wrist travel agree.
  const ray = n=>[n*0.704,n*0.648,n*0.21];
  palm.pipe(D,ray(-419),ray(227),37,36,14);
  for(let i=-7;i<5;i++) palm.pipe(i===-7?G:S,ray(i*52),ray(i*52+13),41,41,10,1);
  palm.pipe(G,ray(191),ray(224),143,137,8);
  palm.pipe(M,ray(221),ray(295),71,53,8);
  palm.fold(M,[[187,151,52,45,26],[459,393,134,63,18],[997,811,273,52,17],[1168,1066,362,1,7]],31);
  palm.fold(E,[[175,177,64,12,9],[393,399,144,19,11],[942,844,292,24,8],[1165,1061,365,2,3]],9);
  palm.line(H,[[159,162,71],[382,396,151],[929,848,304],[1165,1061,365]],7,0);
}

function abyss(frame) {
  const t=tools(frame,'J_Torso'), h=tools(frame,'J_Head'), optic=tools(frame,'J_Optic');
  h.part(new T.SphereGeometry(221,32,20).scale(1,1.1,1).translate(0,96,0),P);
  h.pipe(M,[0,-132,0],[0,-72,0],239,230,24);
  h.pipe(G,[0,-109,0],[0,-91,0],245,245,24);
  for(const s of sides) {
    h.pipe(D,[s*133,80,0],[s*237,80,0],127,105,18);
    h.pipe(G,[s*217,80,0],[s*238,80,0],97,96,18);
    h.pipe(P,[s*227,80,0],[s*257,80,0],84,77,18);
    h.part(new T.TorusGeometry(228,18,8,40).rotateY(Math.PI/2).scale(1,1.07,1).translate(68*s,86,0),M);
    const x=s*342;
    t.pipe(J,[x,120,-292],[x,769,-367],106,119,18);
    for(let i=0;i<4;i++) t.pipe(i===1?G:M,[x,192+i*141,-301-i*17],[x,217+i*141,-304-i*17],114+i*3,114+i*3,16);
    t.pipe(P,[x,752,-364],[x,833,-397],133,85,14);
    t.line('rubber',[[s*140,60,-103],[s*292,-51,-44],[s*392,78,294],[s*391,288,196],[s*310,678,-387]],51,0);
    h.line(J,[[s*146,42,135],[s*226,-37,213],[s*314,-226,52],[s*339,-173,-236],[s*332,82,-394]],38,0);
    const palm=tools(frame,s===1?'J_PalmL':'J_PalmR');
    palm.pipe(D,[0,42,-91],[0,-51,647],147,97,16);
    palm.pipe(P,[0,12,41],[0,-46,511],139,121,10);
    for (let i=0;i<7;i++) {
      const z=81+i*86;
      palm.pipe(i===5?E:i%2?G:M,[0,-i*9,z],[0,-i*9-3,z+23],143-i*5,139-i*5,12,i%2===0?0:1);
    }
    flange(palm,0,-59,657,113);
    for(const j of sides) palm.fold(M,[[j*82,-133,726,24,14],[j*92,-59,752,31,14],[j*90,67,732,18,4]],59,s);
  }
  flange(h,0,88,197,151,false);
  optic.pipe(D,[0,13,17],[0,13,77],86,79,20);
  ring(optic,G,0,13,71,77,11);
  ring(optic,E,0,13,88,57,6);
  optic.part(new T.SphereGeometry(51,24,14).scale(1,1,0.57).translate(0,13,92),H);
  t.panel(P,[[-221,445],[-117,493],[117,493],[221,445],[153,134],[0,87],[-153,134]],457,61,1,27);
  flange(t,0,381,487,82,false);
  for(let i=0;i<5;i++) t.block(M,[0,292-i*31,518],[273-i*17,16,29],[0.27,0,0],4,1);
}

function spectre(frame) {
  const head = tools(frame,'J_Head');
  for (const s of sides) {
    head.fold(P,[[96,142,121,47,15],[118,255,91,46,22],[127,463,-63,2,4]],41,s);
    head.fold(S,[[110,186,141,17,7],[119,278,89,22,12],[127,434,-39,2,2]],12,s);
    head.fold(P,[[27,-43,177,12,21],[118,43,107,41,29],[279,218,-67,4,7]],34,s);
    const side=s===1?'L':'R';
    const a=tools(frame,'J_Arm'+side);
    a.fold(P,[[246,-128,153,52,11],[168,6,180,145,56],[239,171,65,135,59],[335,322,-84,17,21]],68,s);
    a.panel(E,[[139,82],[259,159],[242,123],[147,43]],206,7,s,2);
    const fist=tools(frame,'J_Palm'+side);
    for (let k=0;k<2;k++) {
      const dx=51+k*62;
      fist.fold(k===0?H:E,[[dx+162,-467,459,1,6],[dx+68,-239,272,32,28],[dx,-46,65,28,21]],24,s);
    }
    for (let j=0; j<3; j++) {
      const key='D_wing_'+['up','mid','low'][j]+'_'+side;
      frame.joints.set(key,{parent:'J_Torso',matrix:B([s*174,2010-j*94,-237])});
      const wing=tools(frame,key);
      const angle=0.81-j*0.53;
      const L=[1130,1290,1050][j];
      const point=(u,v)=>[Math.cos(angle)*u-Math.sin(angle)*v,Math.sin(angle)*u+Math.cos(angle)*v];
      wing.panel(D,[[0,-33],[344,-104],[588,-55],[524,13],[331,96],[51,46]].map(p=>point(...p)),0,94,s,8);
      wing.panel(P,[[119,-66],[391,-87],[568,-37],[449,21],[372,101],[268,75]].map(p=>point(...p)),57,40,s,7);
      wing.panel(S,[[452,-41],[562,-108],[L-229,-71],[L,0],[L-287,96],[614,94]].map(p=>point(...p)),0,77,s,7);
      wing.panel(E,[[514,-42],[644,-77],[L-254,-61],[L,0],[L-259,71],[619,65]].map(p=>point(...p)),46,19,s,3);
      wing.panel(H,[[217,-19],[374,-22],[581,4],[773,-32],[L-73,1],[771,16],[602,37],[376,25]].map(p=>point(...p)),81,8,s,1);
      for (let i=0;i<3;i++) {
        const [x,y]=point(326+i*53,-47);
        wing.pin(s*x,y,92,8);
      }
    }
  }
  const torso=tools(frame,'J_Torso');
  torso.fold(P,[[0,204,303,12,7],[0,334,352,151,39],[0,504,305,121,57],[0,556,236,31,31]],77);
  torso.panel(E,[[-11,274],[17,332],[139,406],[61,337]],389,12,1,3);
}

function titan(frame) {
  const head=tools(frame,'J_Head'), t=tools(frame,'J_Torso');
  const z=428,y=321;
  t.part(new T.SphereGeometry(211,24,17).scale(1,1,0.72).translate(0,y,z),E);
  t.part(new T.SphereGeometry(135,23,15).translate(0,y,z+55),H);
  ring(t,M,0,y,z+84,214,33,0,16);
  ring(t,G,0,y,z+114,177,11,0,16);
  for (let k=0;k<8;k++) {
    const a=Math.PI*k/4;
    const x=Math.sin(a), v=Math.cos(a);
    t.block(J,[x*227,y+v*227,z+119],[67,221,46],[0.08,0,-a],13);
    t.block(G,[x*227,y+v*227,z+143],[38,114,22],[0.08,0,-a],4);
    t.pin(x*192,y+v*192,z+157,14);
  }
  for(const s of sides) {
    head.fold(M,[[111,124,12,71,24],[234,181,38,64,29],[337,217,40,51,23],[384,312,19,29,17],[349,491,-101,1,2]],85,s);
    head.fold(G,[[164,178,81,29,17],[253,212,74,24,21],[338,256,61,13,11],[376,315,41,8,2]],26,s);
    for(let j=0;j<3;j++) {
      const x=s*(78+j*98);
      t.pipe(M,[x,471,-176],[x*1.28,985-j*84,-356],71,59,12);
      t.pipe(S,[x*1.24,925-j*84,-328],[x*1.29,1012-j*84,-363],79,72,12);
      t.pipe(E,[x*1.28,1003-j*84,-361],[x*1.29,1014-j*84,-365],58,57,12);
    }
    const a=tools(frame,s===1?'J_ArmL':'J_ArmR');
    for(let j=0;j<3;j++) {
      const x=35+129*j;
      a.fold(j===1?S:P,[[x,61,77,71,26],[x+34,211,51,97,53],[x+134,397-j*51,-94,18,17]],113,s);
      a.line(E,[[s*(x-38),142,183],[s*(x+62),207,121],[s*(x+47),232,107],[s*(x+105),294-j*23,37]],7,0);
    }
    t.line(E,[[s*178,309,523],[s*272,391,469],[s*327,369,481],[s*358,432,463],[s*462,478,424]],8,0);
    const f=tools(frame,s===1?'J_ElbowL':'J_ElbowR');
    f.block(D,[0,-291,196],[498,389,411],[-0.41,0,0],62);
    for(let j=0;j<3;j++) {
      const x=(j-1)*151;
      f.block(P,[x,-287,403],[143,321,161],[-0.33,0,0],31);
      f.line(E,[[x-33,-372,506],[x-12,-223,471],[x+39,-237,480],[x+52,-166,457]],8,0);
    }
  }
}

function celestial(frame) {
  const h=tools(frame,'J_Head'),t=tools(frame,'J_Torso');
  for (const s of sides) {
    h.panel(G,[[0,56],[62,142],[118,176],[219,324],[97,249],[49,168]],198,21,s,6,0,0.27);
    h.panel(G,[[0,4],[24,-54],[70,-119],[57,-58],[113,15],[81,23],[42,-21]],189,12,s,2);
    const a=tools(frame,s===1?'J_ArmL':'J_ArmR');
    a.fold(G,[[45,34,234,77,16],[232,127,211,111,31],[385,259,81,73,32],[469,427,-66,4,6]],71,s);
    a.fold(P,[[91,51,257,41,11],[217,127,243,94,19],[372,254,143,54,22],[433,346,37,5,4]],27,s);
    for(let j=0;j<3;j++) {
      const x=s*(125+116*j);
      t.line(G,[[x,114,296],[x*1.11,154,352],[x*1.05,241,391]],9,1);
    }
    const p=tools(frame,s===1?'J_PalmL':'J_PalmR');
    flange(p,0,9,94,119);
    p.fold(G,[[s*137,-597,166,6,9],[s*107,-219,143,74,34],[s*119,-91,96,61,32],[s*112,111,86,22,11]],58);
  }
  h.fold(G,[[0,74,211,12,8],[0,189,224,61,28],[0,367,118,32,27],[0,522,53,4,6]],32);
  flange(h,0,161,229,37);
  flange(t,0,357,432,97);
  for (let j=0;j<3;j++) {
    const name = 'D_Astrolabe'+j;
    frame.joints.set(name,{parent:'J_Torso',matrix:B([0,1913,-435-j*98])});
    const a=tools(frame,name);
    const r=693+231*j;
    ring(a,G,0,0,0,r,26,0,84);
    ring(a,P,0,0,0,r+33,17,0,84);
    ring(a,S,0,0,0,r-56,14,0,84);
    const count = j===2?48:32;
    for (let i=0;i<count;i++) {
      const phi=i*2*Math.PI/count;
      const x=Math.sin(phi)*r, y=Math.cos(phi)*r;
      a.block(i%4===0?H:G,[x,y,19],[i%4===0?17:9,i%4===0?94:42,21],[0,0,-phi],0,i%4===0?0:1);
      if (j===1 && i%8===0) {
        ring(a,G,x,y,0,162,18,0,32);
        ring(a,S,x,y,20,132,12,1);
        flange(a,x,y,42,69);
        for(let k=0;k<6;k++) {
          const th=k*Math.PI/3;
          a.block(G,[x+108*Math.cos(th),y+108*Math.sin(th),14],[121,14,27],[0,0,th],0);
        }
      }
    }
  }
}

export function forgeGuardian(frame,design) {
  frame.guardian=design;
  skeleton(frame,design);
  limbs(frame,design);
  carapace(frame,design);
  const finish = {zhenyue_remnant:remnant,yuantong_deep:abyss,lingshu_phantom:spectre,taixu_colossus:titan,primordial_xuantie:celestial};
  finish[design](frame);
}
