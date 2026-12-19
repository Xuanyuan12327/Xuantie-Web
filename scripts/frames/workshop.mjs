import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const vec = xyz => new T.Vector3(...xyz);
export const B = ([x,y,z]) => new T.Matrix4().makeTranslation(x/1000, y/1000, z/1000);
const Y = new T.Vector3(0,1,0);

export function tools(frame, joint) {
  const part = (geo, slot, tier = 0) => frame.add(joint, geo.scale(0.001,0.001,0.001), slot, tier);
  function block(slot, pos, size, ang = [0,0,0], radius = 5, tier = 0) {
    const geo = radius ? new RoundedBoxGeometry(...size, 1, radius) : new T.BoxGeometry(...size);
    geo.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...ang))).translate(...pos);
    part(geo, slot, tier);
  }
  function pipe(slot, a, b, r1, r2 = r1, n = 10, tier = 0) {
    const start = vec(a), end = vec(b), dir = end.clone().sub(start);
    const q = new T.Quaternion().setFromUnitVectors(Y, dir.clone().normalize());
    part(new T.CylinderGeometry(r2, r1, dir.length(), n).applyQuaternion(q).translate(...start.lerp(end,0.5).toArray()), slot, tier);
  }
  function line(slot, points, r, tier = 1) {
    const curve = new T.CatmullRomCurve3(points.map(vec));
    part(new T.TubeGeometry(curve, points.length*3, r, 6), slot, tier);
  }
  function panel(slot, outline, z, thick, side = 1, bevel = 4, tier = 0, angle = 0) {
    const path = new T.Shape(outline.map(([x,y]) => new T.Vector2(x * side, y)));
    path.closePath();
    const g = new T.ExtrudeGeometry(path, { depth:thick, bevelEnabled:bevel>0, bevelSize:bevel, bevelThickness:bevel, bevelSegments:1 });
    part(g.translate(0, 0, -thick / 2).rotateY(angle * side).translate(0,0,z), slot, tier);
  }
  // Form a folded surface around the centre keel, including the return lip on both sides.
  function fold(slot, sections, depth, side = 1, tier = 0) {
    const positions = [];
    const rings = sections.map(([x,y,z,w,ridge]) => [
      [x-w,y,z], [x,y+ridge*0.17,z+ridge], [x+w,y,z], [x+w*0.94,y-2,z-depth], [x-w*0.94,y-2,z-depth],
    ]);
    const tri = (a,b,c) => {
      for (const [x,y,z] of side > 0 ? [a,b,c] : [b,a,c]) positions.push(x*side,y,z);
    };
    for (let j = 1; j < rings.length; j++) {
      const a = rings[j-1], b = rings[j];
      for (let k = 0; k < 5; k++) {
        const l = (k+1)%5;
        tri(a[k],a[l],b[k]); tri(a[l],b[l],b[k]);
      }
    }
    for (let k = 1; k < 4; k++) {
      tri(rings[0][0],rings[0][k+1],rings[0][k]);
      tri(rings.at(-1)[0],rings.at(-1)[k],rings.at(-1)[k+1]);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions,3)); g.computeVertexNormals();
    part(g, slot, tier);
  }
  function pin(x, y, z, r = 10, tier = 1) {
    pipe('joint', [x,y,z-6], [x,y,z+4], r*1.2, r, 8, tier);
    pipe('edgeWear', [x,y,z+4], [x,y,z+6], r*0.56,r*0.56,6,2);
  }
  return { part, pipe, block, line, panel, fold, pin };
}

export function strips(frame, joint, name, slot, center, width, segments, cols, ragged, hang) {
  const xyz = [], idx = [];
  const count = 5;
  const anchor = frame.joints.get(joint).matrix;
  for (let k = 0; k <= count; k++) {
    const matrix = anchor.clone().multiply(B(center(k/count)));
    frame.joints.set(name+k, { parent:k === 0 ? joint : name+(k-1), matrix });
  }
  // Use the pre-expanded longitudinal coordinate for continuous skin weights.
  const longitudinal = [];
  for (let j = 0; j <= segments; j++) {
    for (let i = 0; i <= cols; i++) {
      const u = j/segments, v = i/cols*2-1;
      const end = ragged ? (0.11 * Math.sin(i*16.3) + 0.045 * Math.cos(i*51.2)) : Math.abs(v)*0.05;
      const t = Math.min(1, u * (1 - Math.abs(end)*Math.pow(u,3)));
      const [x,y,z] = center(t);
      const w = v * width(t);
      const ripple = Math.sin(v * 8 + t * 6) * (7 + 13*t);
      const p = hang ? [x+w,y+ripple*0.2,z+ripple+v*v*32] : [x+w*0.22,y+w,z+ripple+v*27];
      xyz.push(...p.map(n => n/1000)); longitudinal.push(t * count);
      if (j < segments && i < cols) {
        const a = j*(cols+1) + i, b = a+cols+1;
        idx.push(a,b,b+1,a,b+1,a+1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setIndex(idx); g.computeVertexNormals();
  frame.add(joint, g, slot, 0, i => {
    const s = longitudinal[idx[i]];
    const k = Math.min(count-1,Math.floor(s));
    return [name+k,name+(k+1),s-k];
  });
}

export function mechanics(frame, fit) {
  const { id } = frame;
  const heavy = ['tank','anvil','cannon'].includes(id);
  const main = 'armorPrimary', dark = 'armorDark', joint = 'joint', gold = 'edgeWear', wear = 'weapon';
  const { block, pin, line, pipe, panel, fold } = tools(frame, 'J_Torso');
  const [w,y,z,r] = fit.breast;
  for (const s of [-1,1]) {
    // A pair of angled telescoping pistons behind the floating breastplates.
    const base = [s*w*0.36,-76,z*0.5], top = [s*w*0.72,y-51,z*0.64];
    pipe(dark,base,top,heavy?55:43,heavy?48:38,12);
    pipe(wear,base,vec(base).lerp(vec(top),0.94).toArray(),heavy?47:35,heavy?46:34,12);
    for (const f of [0.17,0.27,0.68,0.79]) {
      pipe(f<0.3?joint:gold,vec(base).lerp(vec(top),f).toArray(),vec(base).lerp(vec(top),f+0.045).toArray(),
        heavy?58:46,heavy?58:46,12,1);
    }
    const inset = z+56;
    line(joint,[[s*(r+21),y-45,inset],[s*(w*0.55),y-40,inset+1],[s*(w-56),y-13,inset]],4);
    if (id==='tank' || id==='anvil') {
      // Ruyi cloud etched along the leading edge of the breastplate.
      line(gold, [[s*(r+37),y+44,inset+6],[s*(r+25),y+63,inset+7],[s*(r+50),y+67,inset+7],
        [s*(r+49),y+57,inset+7],[s*(r+69),y+54,inset+7],[s*(r+90),y+71,inset+7],
        [s*(w-92),y+78,inset+7]], 2.7, 1);
    }
    if (id==='blade' || id==='dash' || id==='falcon') {
      fold(id === 'falcon' ? 'armorSecondary' : main, [[r+27,y-83,z+46,10,12],[r+60,y+43,z+61,46,22],
        [w*0.58,y+101,z+18,69,23],[w-49,y+161,z*0.68,38,24],[w+36,y+180,z*0.28,3,6]],23,s);
    }
    for (let j=0;j<3;j++) {
      const t = j * 34;
      panel(j===1 ? joint : dark, [[w*0.4+t,-44],[w*0.51+t,83],[w*0.55+t,96],[w*0.46+t,-51]], z*0.81-t*0.21,24,s,4,1,0.12);
    }
    if (id==='anvil') {
      // Bronze shoulder and hip lamellae on the much wider furnace frame.
      const h = tools(frame,s>0?'J_ArmL':'J_ArmR');
      for (let j=0;j<3;j++) {
        const v = 100-j*84;
        h.panel(j===0?main:'armorSecondary',[[-118,v],[140,v+104],[257,v+92],[310,v+26],[273,v-56],[42,v-78]],155-j*14,116,s,12);
        h.panel(gold,[[40,v-75],[271,v-53],[279,v-45],[43,v-62]],225-j*14,8,s,2);
      }
    }
  }
  if (id==='anvil' || id==='cannon') {
    // Protective shutter over the reactor. The foundry frame reads as an open kiln.
    const f = z+79;
    for (let j=-2;j<=2;j++) {
      const dx = j*r*0.25;
      block(id==='anvil'? gold : joint,[dx,y,f],[10,Math.sqrt(1-dx*dx/(r*r))*r*1.3,14],[0,0,0],2);
      pin(dx,y+0.57*r,f+8,5);
    }
  }
  if (id==='blade') {
    for (const s of [-1,1]) {
      const h = tools(frame, s>0?'J_ArmL':'J_ArmR');
      h.fold(main, [[188,108,130,101,34],[277,256,85,98,57],[348,401,24,63,44],[397,543,-62,3,5]],42,s);
      h.fold(dark, [[204,101,160,37,38],[289,254,150,31,48],[356,403,69,11,12]],9,s,1);
    }
  }
  // Flexible service lines bridge two joints. Both ends stay attached under elbow and knee flexion.
  for (const s of [-1,1]) {
    const side = s>0?'L':'R';
    for (const [baseBone, tip, dz, rad] of [['Arm','Elbow',-114,14],['Leg','Shin',-94,13]]) {
      const a = 'J_'+baseBone+side, b = 'J_'+tip+side;
      const inv = frame.joints.get(a).matrix.clone().invert();
      const end = new T.Vector3().setFromMatrixPosition(inv.multiply(frame.joints.get(b).matrix));
      for (let j=0;j<2;j++) {
        const ax = end.x*1000+s*(24+j*36), ay = end.y*1000, az = end.z*1000;
        const p = [[ax,ay+130,az+dz*0.33],[ax,ay+85,az+dz*1.3],[ax,ay,az+dz*1.51],[ax,ay-67,az+dz*1.32],[ax,ay-127,az+dz*0.33]];
        const curve = new T.CatmullRomCurve3(p.map(vec));
        const g = new T.TubeGeometry(curve,12,rad,7).scale(0.001,0.001,0.001);
        const weights = Array.from(g.index.array, n => Math.floor(n/8)/12);
        frame.add(a,g,'rubber',1,i=>[a,b,T.MathUtils.smoothstep(weights[i],0.12,0.88)]);
        const h = tools(frame, a);
        h.pipe(joint,p[0],p[1],rad*1.3,rad*1.5,8,1);
      }
    }
    // Joint and ankle actuators, split sole, heel cleat and upper toe shield.
    const [cx,len,front,breadth,toe] = fit.shin;
    const foot = tools(frame,'J_Foot'+side);
    const ankle = heavy ? 72 : 56;
    foot.pipe(joint,[-s*breadth*0.54,0,0],[s*breadth*0.54,0,0],ankle,ankle,12);
    foot.pipe(wear,[s*breadth*0.5,0,0],[s*breadth*0.61,0,0],ankle*0.8,ankle*0.68,12);
    foot.pipe(gold,[s*breadth*0.59,0,0],[s*breadth*0.62,0,0],ankle*0.45,ankle*0.45,8,1);
    for (let j=0;j<3;j++) {
      const zz = 100+j*(toe-141)/3;
      foot.block(j===2?main:dark,[0,-20-j*10,zz],[breadth*(0.85-j*0.04),65,(toe-100)/3],
        [0.24,0,0],12);
    }
    const leg = tools(frame,'J_Leg'+side);
    const [width,thigh,dx] = fit.leg;
    const shell = (id==='anvil' ? 1.44 : id==='tank' ? 1.13 : 1.19)*width;
    leg.fold(main,[[dx,-thigh*0.82,width*0.32,26,13],[dx,-thigh*0.48,width*0.42,shell*0.44,38],
      [dx*0.41,-48,width*0.4,shell*0.39,43],[dx*0.19,-5,width*0.27,shell*0.27,22]],60,s);
    const calf = tools(frame,'J_Shin'+side);
    for (const a of [-1,1]) {
      calf.fold(main,[[cx+a*0.32*breadth,-len*0.77,front*0.39,25,15],[cx+a*0.46*breadth,-len*0.53,front*0.7,breadth*0.14,42],
        [cx+a*0.52*breadth,-len*0.23,front*0.9,breadth*0.16,45],[cx+a*0.43*breadth,-64,front,12,11]],front*1.5,s);
    }
    // Four overlapping articulated skirt plates, with dark return lips.
    const skirtName = 'D_swing_side_'+side;
    if (frame.joints.has(skirtName)) {
      const hip = tools(frame,skirtName);
      const layers = id==='anvil' || id==='blade' ? 4 : 2;
      for (let n=0;n<layers;n++) {
        const v = 18-n*79;
        const off = n*23;
        hip.panel(n===0 ? main : id==='anvil' ? dark : 'armorSecondary',
          [[-93+off,v+36],[76+off,v+22],[108+off,v-89],[62+off,v-147],[-84+off,v-98]],111-n*13,79,s,8);
        hip.panel(gold,[[-78+off,v-84],[75+off,v-123],[65+off,v-135],[-78+off,v-97]],158-n*13,7,s,2,1);
        hip.pin((off+50)*s,v-34,161-n*13,9);
      }
    }
  }
}
