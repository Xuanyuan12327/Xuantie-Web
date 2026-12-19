import * as T from 'three';

const { PI, sin, cos, max, min, abs } = Math;
const TAU = PI*2;
const saturate = x => min(1,max(x,0));
const ease = x => { const t = saturate(x); return t*t*(3-2*t); };
const bell = (t, peak, end) => ease(t/peak)*(1-ease((t-peak)/(end-peak)));

// Facing +Z. Shoulder, elbow & leg rotations are authored in radians in bind space.
// Lead foot, squat, carry, breathing rate and footfall differ even at rest.
const stances = {
  //            knee   split  pitch  yaw   armL  armR  elbowL elbowR   flare  gait   breath
  blade:      [0.079,  0.16,  0.077, 0.16, 0.04,-0.12,-0.30,-0.28,   0.13,  0.88,  4.7],
  cannon:     [0.052, -0.09, -0.01,  0.07,-0.04, 0.03,-0.09,-0.11,  0.06,  1.07,  5.9],
  tank:       [0.065,  0.10,  0.036,-0.12,-0.02,-0.12, 0.03,-0.19,  0.05,  1.18,  6.5],
  dash:       [0.117, -0.21,  0.12, -0.19,-0.03, 0.22,-0.30,-0.18,  0.22,  0.73,  3.7],
  falcon:     [0.042,  0.09,  0.035, 0.23, 0.06,-0.10, 0.10,-0.28,  0.06,  0.97,  5.4],
  anvil:      [0.111,  0.12,  0.069, 0.09, 0.03, 0.19,-0.12, 0.19,  0.15,  1.15,  5.1],
  wolf:       [0.161,  0.16,  0.27, -0.18,-0.22, 0.18, 0.32,-0.21,  0.29,  0.71,  3.4],
};

function legIK(frame, side, lift, step, drop, forward) {
  const pos = bone => new T.Vector3().setFromMatrixPosition(frame.joints.get('J_'+bone+side).matrix);
  const a = pos('Shin').sub(pos('Leg')), b = pos('Foot').sub(pos('Shin'));
  const angle = Math.atan2(a.z,-a.y);
  const A = Math.hypot(a.y,a.z), B = Math.hypot(b.y,b.z);
  const depth = step + a.z + b.z - forward;
  const down = -a.y-b.y-lift+drop;
  const len = min(A+B-0.0001,max(abs(A-B)+0.0001,Math.hypot(down,depth)));
  const hip = angle - Math.atan2(depth,down) - Math.acos((len*len+A*A-B*B)/(2*len*A));
  const knee = Math.acos((len*len-A*A-B*B)/(2*A*B))-angle;
  return [hip,knee,-hip-knee];
}

function sample(frame, name, t, dur, track, hit, poses) {
  const id = frame.id;
  const [down,split,pitch,yaw,left,right,bendL,bendR,spread] = stances[id];
  const [u,theta] = [t/dur,t/dur*TAU];
  const dash = name==='dash' || name==='air_dash';
  const attack = name.startsWith('attack');
  const volley = id==='cannon' || id==='falcon';
  const heavy = ['anvil','tank','cannon'].includes(id);
  const agile = id==='dash'||id==='wolf';
  const fall = ['hover','fall','jump','launched','air_dash','dive'].includes(name);
  const walking = name==='run' || name==='walk' || name==='start' || name==='stop';
  const stride = walking ? (name==='run'?1.05:0.62)*(name==='start'?ease(u):name==='stop'?ease(1-u):1) : 0;
  const turn = name==='turn';
  const breath = name==='idle' || name==='inspect' ? sin(theta) : 0;
  const weaponLoad = id==='anvil'?0.47:volley?0.56:0.96;
  let l=left, r=right, lx=bendL, rx=bendR, lz=spread, rz=-spread, ly=0, ry=0;
  if (id==='blade') { rz=0.065; ry=0.23; }
  if (id==='tank') { rz=0.07; ry=0.13; }
  if (id==='falcon') { ry=0.72; ly=-0.25; }
  if (id==='wolf') { ry=0.14; rz=-0.13; }
  let tx=pitch,ty=yaw,tz=0, hx=-pitch*0.54,hy=-yaw*0.88, grip=0;
  let rootX=0,rootY=-down,rootZ=0, roll=0, spin=0;
  const action = track ? bell(u+0.048,0.34,1.03) : 0;
  if (track && !attack) {
    const q = poses.evaluatePoseTrack(track,min(t,track.duration));
    const b = ease((1.05-u)*4);
    tx+=q.torsoX*b*0.88; ty+=q.torsoY*b*0.83; tz+=q.torsoZ*b;
    l+=q.armLX*b*(id==='tank'?0.14:weaponLoad);
    r+=q.armRX*b*weaponLoad; lz+=q.armLZ*b*0.76; rz+=q.armRZ*b*0.76;
    lx+=q.elbowLX*b*(id==='tank'?0.17:0.64); rx+=q.elbowRX*b*0.61;
    rootY+=min(0.045,q.bodyY*0.69*b); rootZ+=q.bodyZ*b*0.63;
    grip=-0.31*action;
  }
  if (name==='idle' || name==='inspect') {
    tx+=breath*0.023; tz+=0.014*sin(theta+0.3);
    r+=0.031*sin(theta-0.6); lx+=0.047*sin(theta+0.72);
    hx+=sin(theta-0.45)*0.029; hy+=sin(theta+1.7)*0.104+0.047*sin(theta*2);
    rootY+=sin(theta-0.23)*(heavy?0.009:0.014);
    grip=sin(theta+1.4)*0.086;
    if (name==='inspect') {
      const show=bell(u,0.32,0.83);
      ty+=0.19*show; hy-=0.34*show; hx+=0.11*show;
      r-=(id==='anvil' ? 0.07 : id==='cannon' ? 0.035 : id==='tank'?0.12:0.083)*show;
      rz+=(id==='blade'?0.16 : id==='falcon'?0.21:-0.025)*show;
      if (id==='falcon') ry+=0.23*show;
      rx-=(volley?0.14:id==='anvil'?0.06:0.17)*show; grip=-show*0.22;
    }
  } else if (walking) {
    const wave = sin(theta);
    rootX = 0.046*stride*cos(theta);
    rootY += (abs(wave)*0.087-0.083)*stride;
    tx+=stride*(heavy?0.14:0.26); ty+=stride*wave*0.19; tz+=0.06*stride*cos(theta);
    hy-=stride*wave*0.16; hx-=stride*0.15;
    l+=wave*0.49*stride*(id==='tank'?0.24:1); r-=wave*stride*(volley?0.15:0.42);
    lx-=stride*(id==='tank'?0:0.22); rx-=stride*0.14;
    grip=-0.26*stride;
  } else if (attack) {
    const sign = name==='attack_2'?-1:1;
    const strength = name==='attack_3'?1.16:1;
    const wind = bell(t+hit*0.34,hit*0.80,hit*1.34);
    const fire = bell(t-hit*0.39,hit*0.61,dur-hit*0.39);
    const follow = bell(t-hit*0.67,hit*0.33+0.035,dur-hit*0.67);
    const recoil = bell(t-hit,0.033,dur-hit);
    grip=-0.42*max(wind,fire);
    rootY-=0.062*wind+0.026*follow;
    if (volley) {
      const aim = max(wind,fire);
      r-=(id==='falcon'?0.64:0.17)*aim;
      rx-=(id==='falcon'?0.61:0.25)*aim;
      ry+=(id==='falcon'?-0.48:0.1)*aim; ty+=0.18*aim; l-=0.22*aim;
      tx-=recoil*0.14; r-=recoil*0.14; rootZ-=recoil*0.08; hy-=0.23*aim;
    } else if (id==='anvil') {
      tx+=0.19*fire; ty+=sign*(0.52*fire-0.32*wind);
      rootZ+=0.13*fire-0.07*wind;
      r+=0.63*wind-0.61*fire; rx+=0.55*fire-0.55*wind;
      l-=0.31*wind-0.38*fire; lx+=0.45*wind; rz-=0.19*wind;
    } else if (id==='tank') {
      r-=1.71*wind+0.91*fire; rx-=0.32*wind+0.06*fire;
      rz-=0.29*wind; ry+=0.42*fire; ty+=fire*0.33-wind*0.32;
      tx+=follow*0.29-wind*0.21; rootZ+=follow*0.12; rootY-=0.089*follow;
    } else {
      tx+=0.22*follow-0.09*wind; ty+=sign*(0.58*fire-0.65*wind)*strength;
      tz+=sign*(0.14*wind-0.12*follow);
      const sweep = agile?1.14:1.41;
      r-=sweep*(0.82*wind+0.63*fire)-0.18*follow;
      rx-=0.44*wind+0.31*fire; rz-=0.41*wind-0.24*fire;
      ry+=sign*(0.76*fire-0.72*wind);
      l+=0.51*fire-0.39*wind; lx-=0.23*wind;
      if (agile && sign<0) { [l,r]=[r,l]; [lx,rx]=[rx,lx]; ly=-ry; ry=0; }
      rootZ+=0.16*fire-0.07*wind;
    }
  } else if (name==='guard') {
    tx+=0.08; rootY-=0.072; l-=id==='tank'?0.04:0.59; lx-=id==='tank'?0.03:0.58;
    ly-=id==='tank'?0:0.39; r-=0.46*weaponLoad; rx-=0.36*weaponLoad; hy+=0.04*sin(theta);
  } else if (name==='hurt' || name==='staggered') {
    hx+=0.32*(1-u); tz+=0.14*sin(theta)*ease(1-u); rootX+=0.06*action;
  } else if (name==='victory') {
    const v = ease(u*3); tx-=0.17*v; hx-=0.07*v; ty+=0.21*v; r-=1.16*v*weaponLoad;
    rx-=0.47*v; rz-=0.38*v; l+=0.14*v;
  } else if (name==='dead') {
    const v=ease(u*1.32); rootY-=v*(heavy?0.38:0.16); tx+=0.61*v; roll+=v*(heavy?0.28:1.27);
    hx+=0.36*v; l+=0.34*v; r+=0.38*v;
  } else if (name==='launched') {
    tx-=0.58; hx-=0.24; l-=0.49; r-=0.71; lz+=0.32; rz-=0.49; roll=0.21*sin(theta);
  } else if (turn) {
    spin=0.24*sin(theta*0.5); ty+=0.39*sin(theta); hy+=0.32*sin(theta+0.27);
    rootY-=0.06*sin(theta*0.5); rootX+=0.059*sin(theta);
  } else if (name==='dive') {
    tx+=0.53; l+=0.7; r+=0.57; hx-=0.21;
  } else if (name==='hover' || name==='fall') {
    tx+=0.06+sin(theta)*0.03; lz+=0.27; rz-=0.25; r-=0.12; rootY+=0.046*sin(theta);
  }
  if (dash) { tx+=agile?0.22:0.13; hx-=0.18; rootY-=0.044; }
  if (name.startsWith('skill')) {
    if (id==='tank') { ly-=action*0.18; ty-=action*0.22; }
    if (id==='falcon') { rx-=action*0.52; r-=action*0.46; }
    if (id==='wolf') { tz+=sin(theta)*0.21; }
    if (id==='blade' && name==='skill_r') { r=-1.09; rz=-0.97; l=-1.04; lz=0.71; }
  }
  if (frame.guardian === 'zhenyue_remnant') {
    if (name==='inspect' || name==='idle' || name==='guard') {
      // Keep the iai blade in front of the chest throughout the breathing loop.
      r=-0.18+0.018*breath; rx=0.14; ry=-0.32; rz=0.11;
      l=0.04; lx=-0.12;
    }
    if (attack) {
      const charge=bell(t+hit*0.33,hit*0.91,1.34*hit);
      const impact=bell(t-hit*0.49,hit*0.52,dur-hit*0.49);
      r=-0.22+0.12*charge+0.76*impact; rx=0.15+0.09*charge;
      ry=-0.27+0.49*charge-0.99*impact; rz=0.12-0.24*impact;
    }
  } else if (frame.guardian==='yuantong_deep') {
    l=0.14+0.048*breath; lx=0.08; ly=-0.14;
    r=attack?r:0.12; rx=attack?rx:0.07;
  } else if (frame.guardian==='taixu_colossus') {
    if (!attack) rz-=0.16;
  }
  if(frame.sentry==='drone' || frame.sentry==='turret') {
    const flier=frame.sentry==='drone', swivel=turn?0.65:0.14;
    const recoil=attack?bell(t-hit,0.044,dur-hit):0;
    const wave=sin(theta*2);
    const d=flier && (dash || stride);
    if (name!=='dead' && name!=='hurt' && name!=='launched') {
      rootX=0; rootZ=flier?-0.072*recoil:0;
      rootY=flier?0.062*sin(theta)+0.093*recoil:0;
      roll=flier?(0.052+0.17*stride)*sin(theta):0; spin=0;
      tx=(d?0.14:0.015)-recoil*0.134;
      ty=swivel*sin(theta); tz=0;
      hx=0.064*wave; hy=0.12*sin(theta);
    }
    l=r=flier?0.057*wave+0.18*stride:-recoil*0.09;
    lz=flier?0.15*wave-0.12*stride:0; rz=-lz;
    ly=flier?0.23*stride:0; ry=-ly;
    lx=rx=-tx-0.11*recoil;
  }
  if(frame.sentry==='caster') {
    l=attack?-0.41:0.07*sin(theta); lx=-0.06;
    lz=0.12; ly=-0.08;
    rootY+=0.08+0.035*cos(theta);
  }
  if(frame.sentry==='shield_heavy' && !attack) { l=-0.04; ly=-0.12; lx=-0.05; lz=0.02; }
  const result = {
    J_Hip:[0,spin,roll], J_Torso:[tx,ty,tz], J_Head:[hx,-ty*0.37+hy,-tz*0.4],
    J_Optic:[0.045*cos(theta),0.07*sin(theta),0],
    J_ArmL:[l,ly,lz], J_ArmR:[r,ry,rz], J_ElbowL:[lx,0,0], J_ElbowR:[rx,0,0],
    J_GripL:[grip*0.92,0,0], J_GripR:[grip,0,0],
    J_PalmL:[grip*0.16,0,0.064*cos(theta)], J_PalmR:[grip*0.16,0,-0.052*cos(theta)],
  };
  for (const side of ['L','R']) {
    const s=side==='L'?1:-1;
    const swing=max(0,s*cos(theta)), toe=sin(theta)*s;
    const step=split*s*(1-stride*0.8) + toe*stride*(heavy?0.29:0.41) + (dash?0.31:0)*s;
    const lift=(0.29*stride*swing+ (turn ? swing*0.18 : 0)) * ease(swing*3);
    let [hip,knee,foot] = legIK(frame,side,lift,step,rootY,rootZ);
    if (fall) {
      hip=(s>0?-0.75:-0.17)+0.13*sin(theta)*s;
      if (name==='hover') hip*=0.4;
      if (name==='dive') hip=0.17*s;
      knee=(s>0?0.88:0.54)+cos(theta)*0.08;
      foot=0.17+0.09*sin(theta+0.63);
    }
    result['J_Leg'+side]=[hip,0,(agile?0.10:0.054)*s];
    result['J_Shin'+side]=[knee,0,0];
    result['J_Foot'+side]=[foot+0.20*stride*swing,-s*0.06,-s*(agile?0.10:0.054)];
  }
  for (const bone of frame.joints.keys()) {
    if (!bone.startsWith('D_Cape')) continue;
    const k=Number(bone.slice(-1)), phase=Number(bone[6]);
    const w=(0.067+stride*0.13+action*0.11)*(0.75+0.067*k);
    result[bone]=[w*sin(theta*2-k*0.88+phase),w*cos(theta-k*0.78),w*0.6*sin(theta+phase-k*0.63)];
  }
  return { result, move:[rootX,rootY,rootZ] };
}

export function animations(frame, def, poses) {
  const p = stances[frame.id];
  const durations = { idle:p[10], inspect:3.8, walk:p[9], run:p[9]*0.68, turn:0.42, start:0.23, stop:0.27,
    attack:def.basic.cooldown, attack_2:def.basic.cooldown, attack_3:def.basic.cooldown,
    guard:1.84, hover:1.7, fall:1.14, dive:1.08, air_dash:0.36, launched:0.62, dead:0.86, victory:1.76 };
  for (const key of poses.ALL_M2_POSE_CLIP_KEYS) {
    if (key!=='attack') durations[key]=poses.findM2PoseTrack(def.id,key).duration;
  }
  return Object.entries(durations).map(([name,duration])=>{
    const track=poses.findM2PoseTrack(def.id,name);
    const hit=def.basic.windup;
    const slices=min(32,max(10,Math.ceil(duration*30)));
    const keys = Array.from({length:slices+1},(_,i)=>Math.fround(i*duration/slices));
    if (name.startsWith('attack')) keys.push(Math.fround(hit), Math.fround(hit+0.033));
    if (track) for (const k of track.keyframes) if (k.t<=duration) keys.push(Math.fround(k.t));
    const times = Float32Array.from([...new Set(keys)].sort((a,b)=>a-b));
    const samples=Array.from(times,t=>sample(frame,name,t,duration,track,hit,poses));
    const tracks=[['J_Hip','translation',samples.flatMap(s=>s.move)]];
    for (const bone of Object.keys(samples[0].result)) {
      const values=samples.flatMap(s=>new T.Quaternion().setFromEuler(new T.Euler(...s.result[bone])).toArray());
      tracks.push([bone,'rotation',values]);
    }
    const extras = name.startsWith('attack') ? {contact:hit,recover:duration,kind:def.basic.type} : {};
    return {name,times,tracks,extras};
  });
}
