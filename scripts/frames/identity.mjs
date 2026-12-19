import { tools, B, strips } from './workshop.mjs';

const primary = 'armorPrimary', second = 'armorSecondary', dark = 'armorDark', iron = 'joint';
const gold = 'edgeWear', steel = 'weapon', lamp = 'energy', white = 'energyCore';

export function identity(frame, fit) {
  const { id } = frame;
  const { block, pipe, pin, panel, fold, line } = tools(frame,'J_Head');
  const [width, y, z] = fit.mask;
  const w = width / 2;
  const s0 = z + 47;
  frame.joints.set('J_Optic', { parent:'J_Head', matrix:frame.joints.get('J_Head').matrix.clone().multiply(B([0,y,z+19])) });
  const optic = tools(frame, 'J_Optic');
  // A servo under the mask and separate temples instead of the old floating light bar.
  pipe(iron,[0,-96,0],[0,32,0],w*0.78,w*0.68,12);
  for (const s of [-1,1]) {
    line(steel,[[s*62,-53,-48],[s*92,-36,-53],[s*87,y-12,-47]],13,0);
    if (id!=='anvil' && id!=='cannon' && id!=='falcon') {
      optic.panel(white,[[12,-16],[w*0.63,2],[w*0.45,-8],[16,-19]],3,2,s,1);
    }
  }
  if (id==='blade' || id==='tank') {
    for (const s of [-1,1]) {
      for (let j=0;j<3;j++) {
        const h = y+83-j*50;
        panel(j===2?second:primary,[[w*0.8,h],[w+54,h+28],[w+92+j*9,h-42],[w+29,h-71],[w-16,h-45]],50-j*10,141,s,6);
        panel(gold, [[w+23,h-63],[w+87+j*9,h-40],[w+81+j*9,h-49],[w+26,h-70]],118-j*10,10,s,1,1);
      }
      fold(primary,[[w*0.64,y-92,z+11,6,6],[w*0.91,y-46,z+11,22,12],[w*1.28,y+21,z-13,15,11]],23,s);
    }
    if (id==='tank') {
      fold(primary,[[0,y+15,z+28,13,5],[0,y+105,z-4,52,31],[0,y+249,-52,32,21]],63);
      fold(gold,[[0,y+37,z+59,2,4],[0,y+116,z+18,12,14],[0,y+258,-28,9,10]],10);
      const shield = tools(frame,'D_shield');
      for (const s of [-1,1]) {
        shield.panel(dark,[[231,-374],[277,408],[362,578],[416,430],[416,-328],[308,-586],[83,-792]],136,49,s,11);
        shield.panel(primary,[[215,-368],[303,-179],[314,407],[368,546],[396,429],[393,-316],[294,-567],[89,-771]],166,31,s,7);
        shield.panel(gold,[[315,410],[372,569],[380,448],[359,409],[354,-263],[320,-329]],195,12,s,2);
        for (let j=0;j<6;j++) shield.pin(s*372,381-119*j,192,11);
        shield.panel(primary, [[25,513],[307,440],[330,564],[293,686],[21,671]],151,38,s,7);
        shield.panel(primary, [[11,-859],[246,-573],[218,-370],[15,-446]],153,39,s,6);
        shield.line(gold,[[s*48,-516,183],[s*129,-478,183],[s*161,-514,183],[s*130,-541,183],
          [s*116,-520,183],[s*141,-513,183],[s*167,-558,183],[s*41,-735,183]],6);
      }
    } else {
      fold(primary,[[0,99,168,14,17],[0,230,76,36,33],[0,314,-56,24,26],[0,367,-159,2,4]],42);
    }
  } else if (id==='cannon') {
    block(dark,[0,y+31,s0-15],[223,105,82],[0,0,0],18);
    block(iron,[0,y+18,s0+24],[191,35,12],[0,0,0],7);
    optic.block(lamp,[0,20,81],[172,14,8],[0,0,0],3);
    block(primary,[0,y+94,113],[261,65,158],[0.14,0,0],13);
    block(iron,[0,y+161,87],[137,69,120],[0,0,0],11);
    for (const s of [-1,1]) {
      pipe(steel,[s*32,y+161,138],[s*32,y+161,157],25,21,12);
      optic.pipe(s===1?lamp:dark,[s*32,161,-27],[s*32,161,-21],14,14,12);
      panel(primary,[[43,y-68],[80,y-34],[133,y-21],[141,y-68],[66,y-113]],s0+8,58,s,6);
      pin(s*95,y-63,s0+44,10);
    }
    pipe(iron,[164,74,-36],[166,330,-68],6,3,7);
    block(gold,[164,135,-42],[21,65,22]);
    const h = tools(frame,'J_ArmR');
    // Opposing four-cell missile racks as drawn on the heavy frame.
    h.block(dark,[-89,329,-42],[338,337,358],[-0.17,0,0],22);
    for (let x=0;x<2;x++) for (let k=0;k<2;k++) {
      const px = -161+x*144, py = 281+k*137;
      h.block(steel,[px,py,145],[131,122,64],[-0.17,0,0],13);
      h.pipe(iron,[px,py,153],[px,py,196],51,49,8);
      h.pipe(lamp,[px,py,194],[px,py,198],14,12,8);
    }
  } else if (id==='dash') {
    for (const s of [-1,1]) {
      fold(second,[[32,y+47,z,32,17],[131,y+111,14,46,27],[277,y+242,-143,12,16],[351,y+327,-251,3,3]],23,s);
      panel(primary,[[0,y+10],[95,y+66],[191,y+134],[88,y+39],[7,y-5]],s0-19,12,s,3);
    }
    fold(primary,[[0,y-129,z+27,2,6],[0,y-62,z+47,30,24],[0,y-31,z+34,21,15]],12);
  } else if (id==='falcon') {
    // Long-range optical sights on the temples and a porcelain beak.
    for (const s of [-1,1]) {
      pipe(iron,[s*95,75,5],[s*137,75,5],65,55,12);
      pipe(gold,[s*132,75,5],[s*146,75,5],52,44,14);
      pipe(lamp,[s*142,75,5],[s*149,75,5],29,29,14);
      fold(second,[[s*38*s,y+10,z+13,34,17],[112,y+136,114,29,21],[222,y+214,-24,8,13],[293,y+256,-137,2,3]],22,s);
      panel(second,[[10,y-48],[78,y-17],[112,y-36],[35,y-130]],z,53,s,5);
      panel(iron,[[5,y+21],[99,y+38],[84,y+4],[9,y-21]],z+38,17,s,4);
      optic.panel(lamp,[[18,6],[73,20],[55,4],[19,-9]],32,5,s,1);
    }
    fold(second,[[0,y-134,z+38,4,7],[0,y-53,z+45,55,37],[0,y+4,z+31,36,23],[0,y+114,z-4,59,38]],33);
  } else if (id==='anvil') {
    pipe(dark,[0,-18,0],[0,197,0],148,111,12);
    pipe(gold,[0,183,0],[0,235,0],127,108,12);
    for (let i=0;i<8;i++) {
      const a = Math.PI*i/4;
      pipe(i%2?dark:lamp,[Math.cos(a)*64,239,Math.sin(a)*64],[Math.cos(a)*72,354,Math.sin(a)*72],24,26,7);
    }
    pipe(iron,[0,320,0],[0,358,0],101,95,12);
    pipe(gold,[0,340,0],[0,347,0],102,102,12);
    block(iron,[0,78,s0],[223,152,56],[0,0,0],17);
    for (const i of [-2,-1,0,1,2]) {
      optic.block(lamp,[i*38,-12,60],[14,95-Math.abs(i)*9,8],[0,0,0],4);
    }
    for (const s of [-1,1]) {
      panel(gold,[[0,136],[167,117],[194,161],[131,156],[79,190],[0,190]],s0+16,31,s,5);
      pin(95*s,153,s0+53,11);
    }
  } else if (id==='wolf') {
    for (const s of [-1,1]) {
      fold(dark,[[81,157,81,40,22],[109,222,64,58,41],[139,351,-33,21,9],[141,409,-94,2,3]],42,s);
      fold(primary,[[74,189,113,21,29],[117,241,99,34,13],[138,338,6,3,2]],19,s);
      fold(steel,[[16,y-111,z+81,9,14],[45,y-38,z+45,35,39],[94,y+7,z+17,36,23],
        [129,y+95,z-8,11,13]],37,s);
      panel(iron,[[16,y-73],[67,y-45],[53,y-124],[27,y-137]],z+89,26,s,4);
      panel(gold,[[26,y-104],[41,y-112],[30,y-166]],z+110,15,s,2);
      panel(lamp,[[14,y-19],[111,y+33],[80,y-3],[23,y-29]],z+79,6,s,2);
    }
    fold(dark,[[0,y-119,z+100,7,10],[0,y-69,z+115,35,28],[0,y-19,z+74,14,13]],42);
  }
}

const grip = {
  blade: [[53,-428,116,28],[-19,-240,277,34]], cannon:[[36,-373,257,53],[-7,-25,231,38]],
  tank: [[0,-263,248,41],[102,-271,315,43]], dash: [[67,-362,125,35],[-67,-362,125,35]],
  falcon:[[-148,86,178,25],[109,-231,205,29]], anvil:[[-102,-76,334,72],[219,200,243,68]],
  wolf:[[-80,-70,238,31],[66,-272,188,27]],
};

export function gauntlets(frame) {
  const { id, joints } = frame;
  for (const [index,side] of ['L','R'].entries()) {
    const sign = index===0 ? 1 : -1;
    const elbow = 'J_Elbow'+side, palm = 'J_Palm'+side, fingers = 'J_Grip'+side;
    const [x,y,z,r] = grip[id][index];
    joints.set(palm,{parent:elbow,matrix:joints.get(elbow).matrix.clone().multiply(B([x,y,z]))});
    joints.set(fingers,{parent:palm,matrix:joints.get(palm).matrix.clone().multiply(B([0,r*0.87,r*1.26]))});
    const hand = tools(frame,palm), finger = tools(frame,fingers), forearm = tools(frame,elbow);
    const fist = id==='anvil';
    const claw = (id==='wolf' && !index) || id==='dash';
    if (id==='cannon' && index) {
      for (let k=0;k<6;k++) {
        const a = Math.PI/3*k;
        const barrel = tools(frame,'D_barrel');
        const x = 91*Math.cos(a), y = 91*Math.sin(a);
        barrel.pipe(steel,[x,y,220],[x,y,362],32,32,12);
        barrel.pipe(dark,[x,y,351],[x,y,372],26,24,12);
        barrel.pipe(lamp,[x,y,367],[x,y,373],12,12,10);
      }
      continue;
    }
    const body = [x*0.71,y*0.68,z*0.62];
    if (!fist) {
      forearm.pipe(iron,[0,0,0],body,r*2.2,r*2.3,10);
      forearm.pipe(dark,body,[x,y,z],r*2.65,r*1.48,10);
      for (let i=0;i<3;i++) {
        const t=0.46+0.137*i, p=[x*t,y*t,z*t];
        forearm.block(i===2 ? second : primary,[p[0]+sign*r*1.72,p[1],p[2]+r*0.63],[r*2.66,r*2.15,r*4.1],
          [Math.atan2(-z,-y)*0.7,sign*0.21,-sign*0.12],10);
      }
    }
    hand.block(dark,[0,0,0],[r*4.24,r*3.43,r*3.3],[0,0,0],r*0.37);
    hand.block(steel,[sign*r*1.26,-r*0.48,r*1.54],[r*1.52,r*2.71,r*1.23],[0,-0.41*sign,0.4*sign],r*0.21);
    for (let j=0;j<4;j++) {
      const offs = (j-1.5)*r*1.07;
      const dz = Math.abs(offs)*-0.21+r*0.27;
      const len = (j===3?0.8:1)*r;
      finger.pipe(iron,[offs-len*0.45,0,dz],[offs+len*0.45,0,dz],len*0.57,len*0.57,9);
      finger.block(fist?primary:steel,[offs,-len*0.51,dz+len*0.59],[r*0.88,len*1.51,len],[0.12,0,0],r*0.18);
      finger.block(dark,[offs,-len*1.94,dz+len*0.52],[r*0.82,len*1.15,len],[0.38,0,0],r*0.21);
      finger.block(fist?gold:iron,[offs,-len*2.48,dz-len*0.18],[r*0.79,len*1.05,len],[1.05,0,0],r*0.15,1);
      finger.pin(offs,-len*0.46,dz+len*1.11,len*0.14);
      if (claw) {
        finger.fold(id==='wolf'?gold:steel,[[offs*1.7,-239,134,1,2],[offs*1.48,-162,110,13,15],
          [offs*1.21,-106,62,15,14],[offs,-56,19,9,7]],17);
      }
    }
  }
}

export function cloth(frame) {
  if (frame.id === 'wolf') {
    for (let i=0;i<3;i++) {
      strips(frame,'J_Torso','D_Cape'+i+'_','silk',
        t=>[260+174*i+256*t,441-i*38-t*(821-i*125)+76*Math.sin(t*4),-64-t*(618+i*46)],
        t=>147+t*92,28,18,true,true);
    }
  } else if (frame.id === 'blade' || frame.id === 'dash') {
    const dash = frame.id === 'dash';
    for (let k=0;k<2;k++) {
      strips(frame,'J_Torso','D_Cape'+k+'_','silk',
        t=>[67+t*(1140-143*k), (dash ? 390 : 459) + t*(222-248*k) + t*82*Math.sin(t*9+k*2), -89-t*(908+71*k)],
        t=>(dash ? 47 : 72) * (1+t*0.24) * (1-0.57*Math.pow(t,6)),32,9,true,false);
    }
  }
}
