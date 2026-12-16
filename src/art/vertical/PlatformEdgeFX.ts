import * as THREE from 'three';

let sharedFloorShadowTex: THREE.CanvasTexture | null = null;

/** Soft dark blob texture used as a height hint on the floor beneath platforms. Shared across platforms/arenas. */
export function floorShadowTexture(): THREE.CanvasTexture {
  if (sharedFloorShadowTex) return sharedFloorShadowTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.58)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.3)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.persistent = true;
  sharedFloorShadowTex = t;
  return t;
}

export interface EdgeHandle {
  group: THREE.Group;
  mats: THREE.MeshBasicMaterial[];
  update(time: number, pulse?: number): void;
  dispose(): void;
}

interface BoxSpec { w: number; h: number; d: number; x: number; y: number; z: number; }

/** Merge a handful of axis-aligned boxes into one non-indexed geometry (single draw call for the whole edge frame). */
function mergeBoxes(boxes: BoxSpec[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const unit = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const p = unit.getAttribute('position');
  const n = unit.getAttribute('normal');
  const u = unit.getAttribute('uv');
  for (const b of boxes) {
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) * b.w + b.x, p.getY(i) * b.h + b.y, p.getZ(i) * b.d + b.z);
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u.getX(i), u.getY(i));
    }
  }
  unit.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Thin, low-intensity walkable-edge line around a platform top. Deliberately restrained
 * (no bloom-white frame): a single unlit material, narrow strips + small corner ticks,
 * so mechs and hazards stay the brightest things on screen.
 */
export function makePlatformEdgeFx(w: number, d: number, color: number, thickness = 0.07): EdgeHandle {
  const group = new THREE.Group();
  const t = Math.min(thickness, 0.05);
  const boxes: BoxSpec[] = [
    { w, h: 0.028, d: t, x: 0, y: 0.02, z: d / 2 - t / 2 },
    { w, h: 0.028, d: t, x: 0, y: 0.02, z: -d / 2 + t / 2 },
    { w: t, h: 0.028, d: d - t * 2, x: w / 2 - t / 2, y: 0.02, z: 0 },
    { w: t, h: 0.028, d: d - t * 2, x: -w / 2 + t / 2, y: 0.02, z: 0 },
    // small corner ticks for height reading
    { w: 0.16, h: 0.04, d: 0.16, x: w / 2 - 0.07, y: 0.03, z: d / 2 - 0.07 },
    { w: 0.16, h: 0.04, d: 0.16, x: -w / 2 + 0.07, y: 0.03, z: d / 2 - 0.07 },
    { w: 0.16, h: 0.04, d: 0.16, x: w / 2 - 0.07, y: 0.03, z: -d / 2 + 0.07 },
    { w: 0.16, h: 0.04, d: 0.16, x: -w / 2 + 0.07, y: 0.03, z: -d / 2 + 0.07 },
  ];
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.42, depthWrite: false });
  const mesh = new THREE.Mesh(mergeBoxes(boxes), mat);
  mesh.renderOrder = 1;
  group.add(mesh);
  const mats = [mat];
  return {
    group, mats,
    update(time: number, pulse = 1): void {
      mat.opacity = Math.min(1, 0.42 * (0.84 + 0.16 * Math.sin(time * 2.2)) * pulse);
    },
    dispose(): void {
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}

/** Add a soft dark shadow blob on the floor under a platform (height hint at low cost). */
export function addFloorShadow(parent: THREE.Object3D, x: number, z: number, w: number, d: number, surfaceY = 0.03, alpha = 0.5): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w * 1.12, d * 1.12);
  const mat = new THREE.MeshBasicMaterial({ map: floorShadowTexture(), transparent: true, opacity: alpha, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, surfaceY, z);
  m.renderOrder = 1;
  parent.add(m);
  return m;
}
