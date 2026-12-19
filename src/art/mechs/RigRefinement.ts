import * as THREE from 'three';
import type { MechId } from '../../config';
import type { MatSlot } from './GlbMech';

/**
 * Additional hard-surface parts for the shipped seven GLB frames. The dimensions here
 * are millimetres in each authored joint's local coordinates (+Z forward, +X mech left).
 * They are baked into the existing per-joint material batches, never updated separately.
 */
interface Fit {
  // chest half width, height of front core, forward face and radius
  breast: [number, number, number, number];
  // face width, eye line, visor plane
  mask: [number, number, number];
  // lateral shin offset, length, front, greave width, toe
  shin: [number, number, number, number, number];
  // shoulder centre offset, height, front, width
  shoulder: [number, number, number, number];
  // thigh breadth, length, outward offset
  leg: [number, number, number];
}

export const FIT: Record<MechId, Fit> = {
  blade:  { breast: [448, 247, 219, 81], mask: [213, 84, 119], shin: [33, 832, 131, 267, 384], shoulder: [148, 188, 225, 480], leg: [266, 473, 65] },
  cannon: { breast: [429, 365, 352, 149], mask: [219, 36, 164], shin: [51, 770, 189, 397, 545], shoulder: [65, 202, 306, 534], leg: [367, 364, 121] },
  tank:   { breast: [492, 350, 393, 93], mask: [260, 104, 167], shin: [62, 728, 222, 462, 629], shoulder: [97, 91, 267, 274], leg: [435, 336, 140] },
  dash:   { breast: [336, 222, 203, 77], mask: [162, 56, 129], shin: [10, 1066, 168, 225, 490], shoulder: [199, 58, 110, 305], leg: [232, 374, 43] },
  falcon: { breast: [307, 279, 187, 76], mask: [170, 63, 166], shin: [32, 762, 128, 221, 432], shoulder: [97, 30, 140, 296], leg: [225, 556, 36] },
  anvil:  { breast: [321, 311, 215, 96], mask: [186, 87, 118], shin: [23, 659, 116, 287, 347], shoulder: [66, 40, 145, 370], leg: [266, 512, 36] },
  wolf:   { breast: [295, 288, 205, 83], mask: [188, 100, 130], shin: [32, 787, 123, 234, 519], shoulder: [65, 32, 130, 315], leg: [228, 580, 59] },
};

type Point = [number, number];
type V3 = [number, number, number];
type Level = 0 | 1 | 2;
type Attach = (geometry: THREE.BufferGeometry, slot: MatSlot, tier: Level) => void;

const sides = [-1, 1] as const;
const vec = (v: V3) => new THREE.Vector3(...v);

export function refineJoint(id: MechId, joint: string, attach: Attach): void {
  if (!joint.startsWith('J_')) return;
  const fit = FIT[id];
  const side = joint.endsWith('L') ? 1 : -1;
  const heavy = id === 'tank' || id === 'cannon' || id === 'anvil';
  const swift = id === 'falcon' || id === 'wolf' || id === 'dash';
  const main = 'armorPrimary', dark = 'armorDark', trim = 'edgeWear';
  const accent = id === 'tank' || id === 'anvil' ? trim : 'armorSecondary';
  const metal = 'joint';

  function part(geo: THREE.BufferGeometry, slot: MatSlot, tier: Level): void {
    const pos = geo.getAttribute('position'), normals = geo.getAttribute('normal');
    // UV charts are cut by the frame baker after every part is in bind space.
    const tint = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const shade = Math.min(1, 0.87 + normals.getY(i) * 0.19 - Math.abs(normals.getX(i)) * 0.08);
      tint.set([shade, shade, shade], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    geo.scale(0.001, 0.001, 0.001);
    attach(geo, slot, tier);
  }

  /** Extrude a cut plate around its centre plane. Mirror outlines before triangulation
   * so the opposite side keeps outward-facing normals and bevels. */
  function plate(slot: MatSlot, shape: Point[], z: number, depth: number, bevel = 5, tier: Level = 0, sign = 1): void {
    const path = new THREE.Shape(shape.map(([x, y]) => new THREE.Vector2(x * sign, y)));
    path.closePath();
    const geo = new THREE.ExtrudeGeometry(path, {
      steps: 1, depth, bevelEnabled: bevel > 0, bevelSegments: 1, bevelSize: bevel, bevelThickness: bevel,
    });
    part(geo.translate(0, 0, z - depth / 2), slot, tier);
  }
  function block(slot: MatSlot, pos: V3, size: V3, roll = 0, tier: Level = 1): void {
    part(new THREE.BoxGeometry(...size).rotateZ(roll).translate(...pos), slot, tier);
  }
  function piston(slot: MatSlot, from: V3, to: V3, radius: number, tier: Level = 1, seg = 8): void {
    const a = vec(from), b = vec(to);
    const unit = b.clone().sub(a).normalize();
    const geo = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), seg);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), unit));
    part(geo.translate(...a.lerp(b, 0.5).toArray()), slot, tier);
  }
  function bolt(x: number, y: number, z: number, r = 9): void {
    piston(metal, [x, y, z - 4], [x, y, z + 5], r, 1, 6);
    piston(trim, [x, y, z + 5], [x, y, z + 7], r * 0.48, 2, 6);
  }

  if (joint === 'J_Head') {
    const [width, y, z] = fit.mask;
    const w = width * 0.5;
    const lens = id === 'falcon';
    for (const s of sides) {
      // Articulated helmet flanges and temple actuators.
      const x = (w + 22) * s;
      piston(dark, [x, y, 8], [x + 25 * s, y, 8], w * 0.52, 0, 12);
      piston(trim, [x + 20 * s, y, 8], [x + 31 * s, y, 8], w * 0.34);
      piston(metal, [x + 30 * s, y, 8], [x + 38 * s, y, 8], w * 0.19);
      plate(main, [[w * 0.66, y - 8], [w * 1.22, y + 18], [w * 1.27, y - 61],
        [w * 0.85, y - 113], [w * 0.57, y - 68]], z * 0.82, 47, 5, 0, s);
      plate(dark, [[w * 0.65, y - 24], [w, y - 7], [w * 0.8, y - 56],
        [w * 0.52, y - 77]], z + 5, 13, 2, 0, s);
      if (!lens) {
        // Recessed, tapered slit under a swept painted brow.
        plate(dark, [[0, y + 16], [w, y + 30], [w * 0.77, y - 13], [0, y - 43]], z + 8, 12, 2, 0, s);
        plate('energy', [[6, y - 6], [w * 0.86, y + 15], [w * 0.63, y - 6], [15, y - 22]], z + 19, 3, 1, 0, s);
        plate(main, [[0, y + 51], [w * 0.88, y + 75], [w * 1.11, y + 33],
          [w * 0.28, y + 7], [0, y - 1]], z + 12, 30, 4, 0, s);
      }
      bolt(x * 0.85, y - 41, z * 0.82 + 28, 8);
    }
    if (lens) {
      const ring = new THREE.TorusGeometry(51, 8, 5, 16);
      part(ring.translate(0, y, z + 1), trim, 0);
      piston('energyCore', [0, y, z - 5], [0, y, z + 5], 17, 0, 12);
    } else {
      const muzzle = id === 'wolf' ? 50 : 24;
      plate(metal, [[-39, y - 38], [0, y - 20], [39, y - 38], [28, y - 91],
        [0, y - 112], [-28, y - 91]], z + muzzle, 26, 5);
      for (const x of [-17, 0, 17]) block(id === 'anvil' ? 'energy' : dark, [x, y - 64, z + muzzle + 19], [8, 47, 6]);
    }
    if (id === 'blade') {
      plate(trim, [[-18, y + 57], [0, y + 120], [18, y + 57], [0, y + 9]], z + 39, 12, 2);
      for (const s of sides) {
        // Curved, swept kabuto crest with a bronze ferrule.
        plate(main, [[62, 160], [172, 237], [258, 365], [362, 592], [336, 372],
          [259, 228], [152, 142], [82, 119]], z - 15, 31, 6, 0, s);
        plate(trim, [[65, 162], [140, 210], [168, 155], [83, 122]], z + 8, 18, 3, 0, s);
      }
    }
  }
  if (joint === 'J_Torso') {
    const [w, y, z, r] = fit.breast;
    const thick = heavy ? 44 : 31;
    for (const s of sides) {
      const taper = swift ? 39 : 0;
      const coat = id === 'anvil' ? 'armorSecondary' : main;
      const profile: Point[] = [[r + 17, y + 29], [w * 0.68, y + 91 + taper], [w - 37, y + 93 + taper],
        [w + 3, y + 39], [w - 66, y - 41], [r + 37, y - 67], [r + 7, y - 26]];
      plate(dark, profile, z + 3, thick + 20, 10, 0, s);
      plate(coat, profile, z + thick * 0.6, thick, 6, 0, s);
      const face = z + thick * 1.1 + 8;
      const cx = (r + w) * 0.5;
      // Two stepped chest panels with a recessed heat exchanger.
      plate(accent, [[r + 35, y - 94], [w - 61, y - 60], [w - 88, y - 104],
        [r + 63, y - 141]], z, 26, 5, 0, s);
      const ventW = (w - r) * 0.53;
      block(dark, [cx * s, y + 16, face], [ventW, 58, 11], 0.14 * s, 0);
      for (let i = 0; i < 3; i++) {
        const slot = i === 2 && (id === 'anvil' || id === 'dash') ? 'energy' : metal;
        block(slot, [cx * s, y + 36 - i * 18, face + 7], [ventW - 15, 8, 12], 0.14 * s, 0);
      }
      bolt(s * (w - 49), y + 54, face, 11);
      bolt(s * (r + 45), y - 34, face, 8);
      // Visible hydraulic struts tie the waist to the rib cage.
      const low: V3 = [w * s * 0.28, -52, z * 0.28];
      const high: V3 = [w * s * 0.61, 142, z * 0.34];
      piston(metal, low, high, heavy ? 46 : 35, 0, 10);
      piston(trim, low, vec(low).lerp(vec(high), 0.58).toArray(), heavy ? 49 : 39, 0, 10);
      // Segmented shoulder blades on the back are especially visible during pursuit.
      const rear = heavy ? -247 : -179;
      for (let j = 0; j < 3; j++) {
        const dy = y + 85 - j * 64;
        plate(j === 1 ? dark : main, [[w * 0.32, dy - 74], [w * 0.32, dy],
          [w * 0.87, dy + 20], [w * 0.77, dy - 37]], rear + j * 10, 58, 5, 0, s);
      }
    }
    // Armoured rim leaves the central energy aperture visible.
    const housing = new THREE.TorusGeometry(r * 0.89, r * 0.108, 6, heavy ? 12 : 8);
    part(housing.translate(0, y, z + 49), metal, 0);
    const edge = new THREE.TorusGeometry(r * 0.72, 4.2, 5, 12);
    part(edge.translate(0, y, z + 54), trim, 0);
    if (id === 'blade' || id === 'tank' || id === 'dash') {
      piston(dark, [0, y, z + 29], [0, y, z + 47], r * 0.68, 0, 12);
      piston('energyCore', [0, y, z + 46], [0, y, z + 55], r * 0.48, 0, id === 'dash' ? 4 : 8);
    }
    for (let j = 0; j < 3; j++) {
      const v = 106 - j * 57;
      const half = w * (0.39 - j * 0.025);
      plate(j === 0 ? main : metal, [[-half, v + 15], [0, v - 8], [half, v + 15],
        [half * 0.86, v - 29], [0, v - 56], [-half * 0.86, v - 29]], z * 0.64 - j * 8, 45, 6);
    }
  }

  if (joint === 'J_ArmL' || joint === 'J_ArmR') {
    const [cx, y, z, w] = fit.shoulder;
    const coat = id === 'cannon' ? 'armorSecondary' : main;
    // Overlapping scales step down over the shoulder pivots. The fastening track
    // and bolt heads are shallow enough to clear the corresponding forearm.
    const count = id === 'blade' ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const a = cx - w * 0.45 + i * 17;
      const b = cx + w * 0.51 - i * 9;
      const v = y + (count - 1) * 36 - i * 79;
      const f = z + (count - 1 - i) * 23;
      const high = id === 'blade' ? 108 : swift ? 84 : 40;
      const shape: Point[] = [[a, v + 15], [b - 65, v + high], [b + 14, v + high * 0.34],
        [b - 20, v - 25], [a + 40, v - 75], [a - 16, v - 38]];
      plate(i === 0 ? coat : main, shape, f, 42, 6, 0, side);
      plate(i === 0 && heavy ? trim : dark, [[a + 39, v - 64], [b - 19, v - 16],
        [b - 20, v - 26], [a + 40, v - 76]], f + 25, 10, 1, 0, side);
      bolt((a + 42) * side, v - 17, f + 29, 10);
      bolt((b - 39) * side, v + 15, f + 29, 10);
      if (i === 0) {
        const slope = 0.12 * side;
        block(dark, [cx * side, v + 14, f + 30], [w * 0.4, 32, 8], slope, 0);
        block('energy', [cx * side, v + 14, f + 35], [w * 0.29, 10, 8], slope, 0);
      }
    }
    if (id !== 'tank') {
      const reach = heavy ? 127 : 94;
      const base: V3 = [side * 64, -42, 28];
      piston(metal, base, [side * reach, -303, 66], 67, 0, 10);
      piston(trim, [side * 74, -139, 44], [side * (reach - 6), -289, 65], 34, 0, 10);
    }
  }

  if (joint === 'J_LegL' || joint === 'J_LegR') {
    const [w, len, dx] = fit.leg;
    const h = len * 0.57;
    piston(metal, [0, -22, 11], [dx * side, -len, 21], w * 0.34, 0, 10);
    piston(trim, [(dx + w * 0.21) * side, -len, 11], [(dx * 0.5 + w * 0.23) * side, -len * 0.36, 21], w * 0.082, 0, 8);
    plate(main, [[-w * 0.38, -h * 0.21], [w * 0.39, -h * 0.17], [dx + w * 0.38, -h],
      [dx, -h * 1.37], [dx - w * 0.32, -h * 1.18]], w * 0.42, w * 0.25, 9, 0, side);
    for (let n = 0; n < 2; n++) block(dark, [side * dx * 0.64, -h * (0.65 + n * 0.13), w * 0.55], [w * 0.47, 12, 12], 0.1 * side);
  }

  if (joint === 'J_ShinL' || joint === 'J_ShinR') {
    const [x, len, z, w, toe] = fit.shin;
    const f = z + 38;
    const width = w * 0.5;
    const tip = -len * 0.73;
    // Greave, lower shin ridge and separate knee guard. Tops stay below the
    // existing thigh pivot so maximum knee bend remains possible.
    plate(main, [[x - width, -116], [x - width * 0.8, 15], [x + width * 0.94, 10],
      [x + width, -147], [x + width * 0.61, tip], [x, tip - 64],
      [x - width * 0.54, tip]], z - 16, 92, 9, 0, side);
    if (id === 'blade') {
      // Extended poleyn articulated over the greave, with a floating brass hinge.
      plate(dark, [[-116, 109], [0, 147], [106, 92], [112, -69], [0, -179], [-113, -57]], f + 9, 72, 10);
      for (let j = 0; j < 3; j++) {
        const k = 91 - j * 12, v = 83 - 74 * j;
        plate(main, [[-k, v - 54], [-k, v], [0, v + 31], [k, v], [k, v - 54], [0, v - 96]], f + 53 - j * 7, 30, 6);
        for (const s of sides) bolt(k * 0.76 * s, v - 32, f + 75 - j * 7, 7);
      }
      plate(dark, [[x - 78, -188], [x + 57, -168], [x + 27, tip + 38], [x, tip], [x - 42, tip + 53]], f + 7, 21, 4, 0, side);
    } else if (id === 'anvil' || id === 'cannon' || id === 'tank') {
      const k = width * (id === 'anvil' ? 1.15 : 0.93);
      plate(dark, [[-k, -78], [-k, 49], [-k * 0.42, 98], [k * 0.7, 83], [k, 17], [k, -116], [0, -148]], f + 6, 51, 10);
      const nose: Point[] = id === 'tank'
        ? [[-k, 28], [0, 145], [k, 31], [k * 0.68, -96], [0, -222], [-k * 0.68, -109]]
        : [[-k, -31], [-k * 0.72, 71], [k * 0.68, 71], [k, 1], [k * 0.87, -68], [k * 0.52, -106], [-k * 0.8, -81]];
      plate(main, nose, f + 54, 42, 11);
      for (const s of sides) bolt(k * 0.75 * s, 4, f + 89, 14);
      for (let j = 0; j < (id === 'tank' ? 2 : 3); j++) {
        const v = -186 - j * 107;
        const span = k * (1 - j * 0.073);
        plate(id === 'anvil' ? 'armorSecondary' : main,
          [[x - span, v - 76], [x - span, v + 31], [x + span, v + 19], [x + span, v - 81], [x, v - 124]], f + 19 - j * 12, 57, 8, 0, side);
        block(id === 'cannon' ? accent : trim, [x * side, v - 57, f + 57 - j * 12], [span * 1.62, 13, 11], -0.04 * side, 1);
      }
      if (id === 'cannon') block(metal, [0, 0, f + 91], [k * 1.1, 21, 8], 0, 1);
    } else if (id === 'wolf') {
      plate(metal, [[-81, 21], [-19, 94], [96, 47], [127, -59], [0, -162], [-71, -90]], f + 16, 67, 7, 0, side);
      plate(main, [[-99, 41], [19, 143], [126, 86], [124, -32], [18, -81], [-76, -51]], f + 49, 44, 6, 0, side);
      plate('energy', [[-41, -23], [84, 12], [42, -20], [-20, -33]], f + 81, 9, 1, 0, side);
      plate(dark, [[x - 78, -170], [x + 57, -128], [x + 96, tip + 128], [x, tip], [x - 54, tip + 95]], f + 7, 21, 4, 0, side);
      for (let j = 0; j < 3; j++) block(main, [x * side, -261 - 59 * j, f + 26], [119, 36, 16], 0.28 * side, 0);
    } else {
    plate(dark, [[x - width * 0.55, -141], [x + width * 0.55, -151],
      [x + width * 0.22, tip + 32], [x, tip], [x - width * 0.21, tip + 67]], f, 21, 4, 0, side);
    plate(accent, [[x - 17, -158], [x + 16, -158], [x + 8, tip + 71],
      [x - 6, tip + 37]], f + 16, 12, 2, 0, side);
    const k = width * 0.85;
    plate(main, [[-k, 39], [0, 116], [k, 39], [k * 0.81, -78], [0, -136],
      [-k * 0.81, -78]], f + 24, 51, 10);
    for (const sign of sides) {
      bolt(sign * k * 0.62, 4, f + 58, 13);
      piston(metal, [(x + sign * width * 0.7) * side, -116, -34],
        [(x + sign * width * 0.62) * side, tip - 41, 0], w * 0.142, 0);
    }
    block('energy', [0, -39, f + 61], [k * 0.68, 11, 7], 0, 0);
    }
    // Reinforced toe and tread. Keep the original sole height and toe reach.
    const low = -len + 14;
    const half = w * 0.45;
    plate(dark, [[x - half, low], [x - half, low + 49], [x + half, low + 49], [x + half, low]],
      toe * 0.56, toe * 0.86, 5, 0, side);
    plate(main, [[x - half, low + 54], [x - half * 0.73, low + 107], [x + half * 0.61, low + 104],
      [x + half, low + 57], [x + half * 0.78, low + 31], [x - half * 0.8, low + 30]],
      toe * 0.77, toe * 0.4, 7, 0, side);
    for (let i = -2; i <= 2; i++) block(metal, [side * x + i * half * 0.35, low + 13, toe * 0.99],
      [half * 0.24, 34, 31], 0, 1);
  }
}
