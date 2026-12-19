import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The waist, guard plates, fasteners and fins share a single mesh and draw call.
 * All additions stay inside the existing platform silhouette and off its walking surface. */
export function platformFrame(w: number, h: number, d: number, wood: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (geo: THREE.BufferGeometry, value: number): void => {
    const count = geo.getAttribute('position').count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(value), 3));
    parts.push(geo);
  };
  const bar = (x: number, y: number, z: number, width: number, height: number, depth: number, gain: number): void => {
    paint(new THREE.BoxGeometry(width, height, depth).toNonIndexed().translate(x, y, z), gain);
  };
  const edge = Math.min(0.085, h * 0.32);
  const radius = Math.min(0.08, h * 0.35);
  paint(new RoundedBoxGeometry(w + 0.02, edge, d + 0.02, 1, 0.022).translate(0, -edge / 2 - 0.012, 0), 0.8);
  if (h > 0.3) {
    paint(new RoundedBoxGeometry(w - 0.05, edge * 0.9, d - 0.05, 1, 0.025).translate(0, -h + edge / 2, 0), 0.46);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const bx = (w / 2 - 0.13) * sx, bz = (d / 2 - 0.13) * sz;
    // Stepped corner locks with hex heads. Their top is flush with the walking surface.
    paint(new RoundedBoxGeometry(0.33, h * 0.97, 0.33, 1, radius)
      .translate(bx, -h * 0.47, bz), 0.91);
    paint(new THREE.CylinderGeometry(0.054, 0.061, 0.025, 6).toNonIndexed()
      .translate(bx, 0.019, bz), 0.2);
    if (h > 0.3) {
      bar(bx, -h * 0.48, bz, 0.35, h * 0.17, 0.35, 0.38);
      bar((w / 2 - 0.28) * sx, -h * 0.85, bz, 0.45, 0.07, 0.31, 0.75);
    }
  }
  if (h > 0.3) for (const s of [-1, 1]) {
    // Keep the wood joists uninterrupted. Metal variants have a recessed cooling grille.
    for (let f = -3; f <= 3; f++) {
      const x = f * (wood ? (w - 0.8) / 7 : 0.092);
      const z = f * (wood ? (d - 0.8) / 7 : 0.092);
      const value = wood ? 0.31 : 0.17;
      bar(x, -h * 0.5, s * d * 0.5, 0.047, h * 0.48, 0.045, value);
      bar(s * w * 0.5, -h * 0.5, z, 0.045, h * 0.48, 0.047, value);
    }
    if (!wood) {
      for (const t of [-1, 1]) {
        bar(t * (w * 0.5 - 0.48), -h * 0.54, s * d * 0.5, 0.11, h * 0.69, 0.065, 0.68);
        bar(s * w * 0.5, -h * 0.54, t * (d * 0.5 - 0.48), 0.065, h * 0.69, 0.11, 0.68);
      }
    }
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach(geo => geo.dispose());
  return merged;
}
