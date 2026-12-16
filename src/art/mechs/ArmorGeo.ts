import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * ArmorGeo — shared, cached hard-surface geometry factory for the procedural mechs.
 * Every geometry is cached by its dimensions / bevel / segments so that multiple
 * instances of the same mech (battle + menu backdrop) share buffers and GPU uploads.
 */

export type Pt = [number, number];
export type V3 = [number, number, number];

const cache = new Map<string, THREE.BufferGeometry>();
const outlineCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = make();
    g.name = key;
    cache.set(key, g);
  }
  return g;
}

/** Beveled box. seg = 1 → 108 tris (small parts), seg = 2 → 300 tris (major armor). */
export function rbox(w: number, h: number, d: number, r = 0.05, seg: 1 | 2 = 2): THREE.BufferGeometry {
  const rad = Math.min(r, Math.min(w, h, d) * 0.33);
  return cached(`rb:${r3(w)}:${r3(h)}:${r3(d)}:${r3(rad)}:${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, rad));
}

/**
 * Extruded armor plate from a 2D silhouette (XY plane, extruded & centered along Z).
 * `depth` is the total thickness including both bevels. Total tris ≈ 40–140 per plate.
 */
export function extrude(pts: Pt[], depth: number, bevel = 0.02, seg: 1 | 2 = 1, uvScale = 1.6): THREE.BufferGeometry {
  const key = `ex:${r3(depth)}:${r3(bevel)}:${seg}:${pts.map((p) => `${r3(p[0])},${r3(p[1])}`).join(';')}`;
  return cached(key, () => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const b = Math.max(0.001, Math.min(bevel, depth * 0.42));
    const inner = Math.max(0.004, depth - b * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: inner,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: seg,
      curveSegments: 1,
      steps: 1,
    });
    g.translate(0, 0, -inner / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i) * uvScale);
    uv.needsUpdate = true;
    return g;
  });
}

/** Extruded ring / frame (outer silhouette with an inner hole), centered along Z. */
export function extrudeRing(outer: Pt[], inner: Pt[], depth: number, bevel = 0.025, seg: 1 | 2 = 1): THREE.BufferGeometry {
  const key = `exr:${r3(depth)}:${r3(bevel)}:${seg}:${outer.map((p) => `${r3(p[0])},${r3(p[1])}`).join(';')}|${inner.map((p) => `${r3(p[0])},${r3(p[1])}`).join(';')}`;
  return cached(key, () => {
    const shape = new THREE.Shape();
    shape.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i][0], outer[i][1]);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(inner[0][0], inner[0][1]);
    for (let i = 1; i < inner.length; i++) hole.lineTo(inner[i][0], inner[i][1]);
    hole.closePath();
    shape.holes.push(hole);
    const b = Math.max(0.001, Math.min(bevel, depth * 0.42));
    const innerD = Math.max(0.004, depth - b * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: innerD,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: seg,
      curveSegments: 1,
      steps: 1,
    });
    g.translate(0, 0, -innerD / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6, uv.getY(i) * 1.6);
    uv.needsUpdate = true;
    return g;
  });
}

export function cyl(rt: number, rb: number, h: number, seg = 12, open = false): THREE.BufferGeometry {
  return cached(`cy:${r3(rt)}:${r3(rb)}:${r3(h)}:${seg}:${open ? 1 : 0}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
}

export function cone(r: number, h: number, seg = 8): THREE.BufferGeometry {
  return cached(`co:${r3(r)}:${r3(h)}:${seg}`, () => new THREE.ConeGeometry(r, h, seg, 1));
}

export function sphere(r: number, ws = 12, hs = 8): THREE.BufferGeometry {
  return cached(`sp:${r3(r)}:${ws}:${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
}

export function torus(R: number, tube: number, radial = 6, tubular = 20, arc = Math.PI * 2): THREE.BufferGeometry {
  return cached(`to:${r3(R)}:${r3(tube)}:${radial}:${tubular}:${r3(arc)}`, () => new THREE.TorusGeometry(R, tube, radial, tubular, arc));
}

export function ring(inner: number, outer: number, seg = 48): THREE.BufferGeometry {
  return cached(`ri:${r3(inner)}:${r3(outer)}:${seg}`, () => new THREE.RingGeometry(inner, outer, seg));
}

export function plane(w: number, h: number): THREE.BufferGeometry {
  return cached(`pl:${r3(w)}:${r3(h)}`, () => new THREE.PlaneGeometry(w, h));
}

/** Regular polygon outline points on the XY plane. */
export function ngon(sides: number, radius: number, rot = 0, sx = 1, sy = 1): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    pts.push([Math.cos(a) * radius * sx, Math.sin(a) * radius * sy]);
  }
  return pts;
}

/** Mirror a silhouette across the Y axis (keeps winding valid for ExtrudeGeometry). */
export function mirrorX(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) out.push([-pts[i][0], pts[i][1]]);
  return out;
}

/** Triangle count of an indexed or non-indexed geometry. */
export function triCount(geo: THREE.BufferGeometry): number {
  const n = geo.index ? geo.index.count : geo.attributes.position.count;
  return Math.floor(n / 3);
}

/**
 * Smooth-normal copy of a geometry for inverted-hull outlines. Flat-shaded extrudes
 * would tear apart at hard corners when pushed along split normals, so we weld
 * vertices by position and recompute averaged normals (cached per source geometry).
 */
export function outlineGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  let og = outlineCache.get(geo);
  if (og) return og;
  const src = geo.clone();
  src.deleteAttribute('normal');
  src.deleteAttribute('uv');
  const merged = mergeVertices(src, 1e-3);
  merged.computeVertexNormals();
  og = merged;
  outlineCache.set(geo, og);
  return og;
}

/** Total triangles of every distinct cached geometry (dev diagnostics). */
export function geoCacheSize(): number {
  return cache.size;
}
