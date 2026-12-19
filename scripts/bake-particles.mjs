/**
 * Sprite radiance functions in straight alpha, 4-sample supersampling.
 * Use: node scripts/bake-particles.mjs. Keep RGB beyond the alpha boundary
 * to avoid a dark fringe in the smallest mips of non-additive sprites.
 */
import {execFileSync} from 'node:child_process';
import {statSync} from 'node:fs';

const {abs,cos,sin,atan2,hypot,min,max,floor,exp}=Math;
const unit=x=>max(0,min(1,x));
const smooth=x=>unit(x)**2*(3-2*unit(x));
const gauss=x=>exp(-x*x);
const mix=(a,b,t)=>a+(b-a)*t;
function texel(i,j) {
  let a=Math.imul(i,21701)^Math.imul(j,70001);
  a=Math.imul(a^(a>>>11),0x345b9307);
  return ((a^(a>>>14))>>>0)/4294967296;
}
function noise(x,y) {
  const i=floor(x),j=floor(y),a=smooth(x-i),b=smooth(y-j);
  return mix(mix(texel(i,j),texel(i+1,j),a),mix(texel(i,j+1),texel(i+1,j+1),a),b);
}
function cloud(x,y) {
  let n=0,a=0.56;
  for(let i=0;i<7;i++) {
    n+=a*(noise(x,y)-0.5);
    a*=0.56;
    const ox=x;
    x=x*1.6-y*1.32+5.2;
    y=y*1.6+ox*1.32+2.1;
  }
  return n;
}
function bake(id,size,shader,format='png') {
  const pixels=Buffer.alloc(size*size*4);
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const sum=[0,0,0,0];
    for(const ox of [0.25,0.75]) for(const oy of [0.25,0.75]) {
      const x=(i+ox)*2/size-1,y=(j+oy)*2/size-1;
      const c=shader(x,y);
      for(let k=0;k<4;k++) sum[k]+=unit(c[k])*63.75;
    }
    pixels.set(sum.map(Math.round),(j*size+i)*4);
  }
  const name='public/art/particles/fx_'+id+'_01.'+format;
  execFileSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',size+'x'+size,'-i','-','-frames:v','1',
    ...(format==='webp'?['-c:v','libwebp','-quality','87']:['-compression_level','9']),name],{input:pixels});
  console.log(name,statSync(name).size);
}
bake('ember',160,(x,y)=>{
  const taper=unit((0.93-y)/1.82);
  const line=x-0.16*y-0.015*sin(y*8);
  const a=gauss(line/(0.042+0.078*taper))*smooth((y+0.9)*6)*smooth(taper*2.7);
  const hot=gauss(line*12)*gauss((y+0.36)*2);
  const glow=gauss(line*3.5)*gauss((y+0.18)*2.4);
  return [1,0.42+0.57*hot+0.19*taper,0.09+0.77*hot,0.82*a+hot+0.28*glow];
});
bake('bubble',160,(x,y)=>{
  const r=hypot(x,y), angle=atan2(y,x);
  const rim=gauss((r-0.822)*31),glint=gauss((r-0.73)*15);
  const s=gauss((angle+2.1)*2.3)+0.63*gauss((angle-0.9)*3.6);
  const point=gauss((x+0.32)*15)*gauss((y+0.51)*17);
  const f=sin(8*angle+r*38);
  return [0.72+glint*0.54+0.17*f,0.92+0.09*cos(8*angle+r*38),1,0.045*smooth((0.85-r)*25)+0.53*rim+0.17*gauss((r-0.79)*6)+glint*s+point];
});
bake('petal',192,(x,y)=>{
  const u=x-0.23*y+0.095*cos(4*y),v=y-0.06;
  const s=0.56*(1-0.45*v), h=0.82-0.11*gauss(u*10);
  const r=hypot(u/s,v/h);
  const vein=gauss(sin(44*atan2(u,0.88-v)+0.22*sin(y*17))*2.6);
  const fold=gauss((u-0.045*cos(5*v))*8);
  const tint=0.42*fold+0.64*smooth(v+0.3)+0.16*vein-0.18*r;
  return [1,0.916-0.52*tint,0.944-0.27*tint,smooth((1-r)*98)*(0.94-0.14*r*r)];
});
bake('data',160,(x,y)=>{
  const r=abs(x)+abs(y);
  const rim=gauss((r-0.76)*32);
  const bridge=abs(x)<0.05?smooth((0.9-abs(y))*20):0;
  const bars=abs(y)<0.42 && abs(y%0.23)<0.059 && abs(x)<0.31 && r<0.47;
  return [0.73+rim*0.26,1,0.98,0.96*rim+0.19*gauss(r*1.7)+bridge+(bars?0.89:0)];
});
// Suspended ash / water vapour. Warped fractal field with finite support.
bake('vapor',384,(x,y)=>{
  const r=hypot(x,y);
  const u=cloud(x*3.6+113,y*3.6+29);
  const v=cloud(x*3.4+83,y*3.4+78);
  const shape=cloud(x*3.1+u*2.8+15,y*3.1-v*2.7+21);
  const density=smooth((1-r)*1.5+0.81*u)*smooth(0.64+shape*1.7+v*0.68)*smooth((0.99-r)*6);
  const c=0.89+0.25*shape-0.08*y;
  return [c,c*0.98,c*0.96,density];
},'webp');
