/**
 * Multi-directional depth bake over the entire assembled bind pose.
 * Sampling an equal-area Fibonacci sphere keeps exposure stable across frames.
 * The atlas stores cavity dirt, so only broad inter-part shadow is baked here.
 */
import * as T from 'three';

export function occlude(items, directions = 38) {
  const count = items.reduce((n,it)=>n+it.geo.attributes.position.count,0);
  const xyz = new Float32Array(count*3), nrm = new Float32Array(count*3);
  const total = new Float32Array(count), light = new Float32Array(count);
  const x = new Float32Array(count), y = new Float32Array(count), z = new Float32Array(count);
  const res = 704;
  const depth = new Float32Array(res*res);
  let o=0;
  for (const {geo} of items) {
    xyz.set(geo.attributes.position.array, o); nrm.set(geo.attributes.normal.array,o);
    o+=geo.attributes.position.count*3;
  }
  for (let pass=0;pass<directions;pass++) {
    const a = pass * Math.PI * (3 - Math.sqrt(5));
    const h = (pass+0.5)*2/directions-1, r = Math.sqrt(1-h*h);
    const w = new T.Vector3(r*Math.sin(a),h,r*Math.cos(a));
    const u = new T.Vector3(w.z,0,-w.x).normalize().multiplyScalar(res/4.2);
    const v = new T.Vector3().crossVectors(w,u);
    depth.fill(-100);
    for (let i=0; i<count; i++) {
      const px = xyz[3*i], py = xyz[3*i+1]-1.3, pz = xyz[3*i+2];
      x[i]=res/2+u.x*px+u.z*pz;
      y[i]=res/2+v.x*px+v.y*py+v.z*pz;
      z[i]=w.x*px+w.y*py+w.z*pz;
    }
    for (let i=0;i<count;i+=3) {
      const X=x[i],Y=y[i],Z=z[i],x1=x[i+1]-X,y1=y[i+1]-Y,x2=x[i+2]-X,y2=y[i+2]-Y;
      const area = x1*y2-y1*x2;
      if (Math.abs(area)<0.05) continue;
      const l=Math.max(0,Math.floor(Math.min(X,X+x1,X+x2))),t=Math.max(0,Math.floor(Math.min(Y,Y+y1,Y+y2)));
      const b=Math.min(res-1,Math.ceil(Math.max(Y,Y+y1,Y+y2))),r=Math.min(res-1,Math.ceil(Math.max(X,X+x1,X+x2)));
      for (let j=t;j<=b;j++) {
        for (let k=l;k<=r;k++) {
          const p=((k-X)*y2-(j-Y)*x2)/area;
          const q=((j-Y)*x1-(k-X)*y1)/area;
          if (p<0 || q<0 || p+q>1) continue;
          const d=Z+p*(z[i+1]-Z)+q*(z[i+2]-Z);
          if (depth[j*res+k]<d) depth[j*res+k]=d;
        }
      }
    }
    for (let i=0;i<count;i++) {
      const dot = nrm[3*i]*w.x+nrm[3*i+1]*w.y+nrm[3*i+2]*w.z;
      if (dot<0.01) continue;
      const d = depth[Math.round(y[i])*res+Math.round(x[i])] - z[i];
      total[i]+=dot;
      if (d<0.012 || !Number.isFinite(d)) light[i]+=dot;
      else light[i]+=dot*Math.min(0.39,d*0.34);
    }
  }
  let i=0;
  for (const {geo,slot} of items) {
    const col=geo.attributes.color;
    for (let j=0;j<col.count;j++,i++) {
      const ao=light[i]/Math.max(0.01,total[i]);
      const v=slot.startsWith('energy') ? 1 : 0.53+0.47*Math.pow(ao*col.getX(j),0.75);
      col.setXYZ(j,v,v,v);
    }
  }
}
