import * as THREE from 'three';
import type { Object3D } from 'three';
import type { MechKit } from '../MechKit';
import * as G from '../ArmorGeo';
import type { Pt } from '../ArmorGeo';

/**
 * 雷炮 / CANNON — heavy fire-support frame.
 * Widest shoulders and thickest chest of the roster; right forearm is an
 * integrated 6-barrel rotary cannon (rotating barrel cluster inside fixed clamp
 * rings, shroud muzzle device, feed port, side drum). Back ammo pack + battery
 * cells + exhaust stacks + a draped instanced ammo belt. Short thick legs and
 * wide feet for recoil stability.
 */
export function buildCannon(k: MechKit): void {
  const M = k.mats, D = k.dyn;
  const { torso, head, body } = k;

  // ---- joint layout (wide, heavy, low hips) ----
  k.armL.position.set(-0.74, 1.78, 0);
  k.armR.position.set(0.74, 1.78, 0);
  k.elbowL.position.y = -0.5;
  k.elbowR.position.y = -0.5;
  k.legL.position.set(-0.3, 1.0, 0);
  k.legR.position.set(0.3, 1.0, 0);
  k.shinL.position.y = -0.5;
  k.shinR.position.y = -0.5;
  head.position.set(0, 1.95, 0.06);

  // ================= torso =================
  // pelvis / abdomen
  k.mesh(torso, G.rbox(0.66, 0.28, 0.48, 0.07, 1), M.armorDark, [0, 1.02, 0]);
  k.mesh(torso, G.rbox(0.56, 0.22, 0.42, 0.06, 1), M.joint, [0, 1.15, 0]);
  // hazard waist band
  k.mesh(torso, G.rbox(0.94, 0.1, 0.72, 0.03, 1), M.armorDark, [0, 1.225, 0.02]);
  k.mesh(torso, G.rbox(0.34, 0.085, 0.04, 0.012, 1), M.hazard, [0, 1.225, 0.385]);
  k.mesh(torso, G.rbox(0.2, 0.06, 0.03, 0.01, 1), M.edgeWear, [0, 1.225, 0.405], [0, 0, 0], { tier: 1 });
  k.mount('shield_center', torso, 0, 1.2, 0);

  // main chest (thickest in the roster)
  k.mesh(torso, G.rbox(1.02, 0.62, 0.72, 0.1, 2), M.armorPrimary, [0, 1.52, 0.02], [0, 0, 0], { outline: true });
  // orange chest block
  const chestPlate: Pt[] = [[-0.34, 0.22], [0.34, 0.22], [0.42, -0.16], [0.26, -0.27], [-0.26, -0.27], [-0.42, -0.16]];
  k.plate(torso, chestPlate, 0.14, M.armorSecondary, [0, 1.54, 0.38], [0, 0, 0], { bevel: 0.032, seg: 2, outline: true });
  // side intakes + vents
  for (const sd of [-1, 1]) {
    k.mesh(torso, G.rbox(0.16, 0.36, 0.14, 0.04, 1), M.armorDark, [sd * 0.45, 1.48, 0.34], [0, sd * 0.12, 0], { tier: 0 });
    k.vent(torso, [sd * 0.45, 1.48, 0.42], [0, 0, 0], 0.12, 0.26, 4, 2);
    // shoulder yokes
    k.mesh(torso, G.rbox(0.24, 0.24, 0.52, 0.06, 1), M.armorDark, [sd * 0.55, 1.76, 0], [0, 0, 0], { outline: false });
    k.mesh(torso, G.rbox(0.14, 0.12, 0.62, 0.04, 1), M.armorPrimary, [sd * 0.5, 1.9, 0.0], [0, 0, sd * -0.1], { outline: true });
    // side rib armor
    k.mesh(torso, G.rbox(0.1, 0.3, 0.42, 0.035, 1), M.armorSecondary, [sd * 0.52, 1.46, 0.02], [0, 0, sd * 0.05], { tier: 1 });
    // chest rivets
    for (const zz of [0.1, -0.14]) {
      k.mesh(torso, G.cyl(0.032, 0.032, 0.03, 6), M.edgeWear, [sd * 0.3, 1.71, zz + 0.15], [Math.PI / 2, 0, 0], { tier: 2, shadow: false });
    }
  }
  // coin core on the orange block
  k.mesh(torso, G.torus(0.115, 0.036, 6, 18), M.edgeWear, [0, 1.56, 0.455]);
  k.mesh(torso, G.rbox(0.2, 0.5, 0.03, 0.01, 1), M.armorDark, [0, 1.54, 0.445], [0, 0, 0], { tier: 1 }); // slot backing
  k.mesh(torso, G.cyl(0.085, 0.085, 0.05, 14), M.energyCore, [0, 1.56, 0.46], [Math.PI / 2, 0, 0], { shadow: false });
  k.mesh(torso, G.torus(0.055, 0.016, 5, 12), M.energy, [0, 1.56, 0.49], [0, 0, 0], { shadow: false, tier: 1 });
  // lower chest hazard strip + vent block
  k.mesh(torso, G.rbox(0.46, 0.06, 0.03, 0.01, 1), M.hazard, [0, 1.32, 0.44], [0, 0, 0], { tier: 1 });
  k.vent(torso, [0, 1.285, 0.37], [0, 0, 0], 0.3, 0.07, 3, 2);
  // collar
  k.mesh(torso, G.rbox(0.72, 0.12, 0.56, 0.05, 1), M.armorDark, [0, 1.84, 0]);

  // ================= ammo pack / battery / thrusters =================
  k.mesh(torso, G.rbox(0.86, 0.62, 0.4, 0.09, 2), M.armorDark, [0, 1.56, -0.5], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.72, 0.12, 0.34, 0.04, 2), M.armorSecondary, [0, 1.9, -0.48], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.5, 0.07, 0.04, 0.012, 1), M.hazard, [0, 1.6, -0.71], [0, 0, 0]);
  k.mesh(torso, G.rbox(0.46, 0.24, 0.06, 0.03, 1), M.armorPrimary, [0, 1.4, -0.71], [0, 0, 0], { tier: 1 });
  for (const sd of [-1, 1]) {
    // battery side modules
    k.mesh(torso, G.rbox(0.16, 0.46, 0.36, 0.045, 2), M.armorPrimary, [sd * 0.52, 1.56, -0.5], [0, 0, 0], { outline: false });
    k.mesh(torso, G.rbox(0.05, 0.22, 0.16, 0.015, 1), M.energy, [sd * 0.61, 1.62, -0.5], [0, 0, 0], { shadow: false, tier: 1 });
    k.mesh(torso, G.rbox(0.05, 0.22, 0.16, 0.015, 1), M.energyCore, [sd * 0.61, 1.4, -0.5], [0, 0, 0], { shadow: false, tier: 2 });
    // exhaust stacks
    k.mesh(torso, G.cyl(0.06, 0.078, 0.38, 10), M.weapon, [sd * 0.28, 2.06, -0.52]);
    k.mesh(torso, G.torus(0.066, 0.016, 5, 10), M.joint, [sd * 0.28, 2.24, -0.52], [Math.PI / 2, 0, 0], { tier: 1 });
    k.mesh(torso, G.cyl(0.05, 0.05, 0.02, 10), M.energy, [sd * 0.28, 2.25, -0.52], [Math.PI / 2, 0, 0], { shadow: false, tier: 1 });
    // main back thrusters
    k.nozzle(torso, [sd * 0.24, 1.36, -0.66], [-0.22, Math.PI, 0], 0.11, 0.62, { len: 0.2 });
    k.mount(sd < 0 ? 'thruster_l' : 'thruster_r', torso, sd * 0.24, 1.36, -0.78);
    k.mount(sd < 0 ? 'back_thruster_l' : 'back_thruster_r', torso, sd * 0.24, 1.36, -0.78);
  }
  k.mount('thruster_back', torso, 0, 1.42, -0.8);

  // ammo drum on the pack (right side)
  k.mesh(torso, G.cyl(0.17, 0.17, 0.3, 14), M.weapon, [0.55, 1.7, -0.56], [0, 0, Math.PI / 2]);
  k.mesh(torso, G.torus(0.17, 0.03, 6, 14), M.edgeWear, [0.7, 1.7, -0.56], [0, Math.PI / 2, 0], { tier: 1 });
  k.mesh(torso, G.cyl(0.09, 0.09, 0.05, 10), M.armorSecondary, [0.725, 1.7, -0.56], [0, 0, Math.PI / 2], { tier: 1 });
  k.mesh(torso, G.rbox(0.1, 0.08, 0.16, 0.02, 1), M.armorDark, [0.56, 1.56, -0.42], [0.4, 0, 0], { tier: 1 });

  // instanced visible ammo belt (drum -> right arm feed port zone)
  const BELT_N = 11;
  const beltMesh = new THREE.InstancedMesh(G.rbox(0.075, 0.05, 0.12, 0.016, 1), M.hazard, BELT_N);
  beltMesh.castShadow = false;
  beltMesh.receiveShadow = false;
  beltMesh.frustumCulled = false;
  beltMesh.name = 'ammoBelt';
  torso.add(beltMesh);
  const base = new Float32Array(BELT_N * 6);
  const dummy = new THREE.Object3D();
  const P0 = new THREE.Vector3(0.5, 1.52, -0.38);
  const P1 = new THREE.Vector3(0.76, 1.12, -0.26);
  const P2 = new THREE.Vector3(0.5, 0.98, 0.14);
  const pt = new THREE.Vector3();
  for (let i = 0; i < BELT_N; i++) {
    const t = i / (BELT_N - 1);
    const u = 1 - t;
    pt.set(
      u * u * P0.x + 2 * u * t * P1.x + t * t * P2.x,
      u * u * P0.y + 2 * u * t * P1.y + t * t * P2.y,
      u * u * P0.z + 2 * u * t * P1.z + t * t * P2.z,
    );
    const tx = 2 * u * (P1.x - P0.x) + 2 * t * (P2.x - P1.x);
    const ty = 2 * u * (P1.y - P0.y) + 2 * t * (P2.y - P1.y);
    const tz = 2 * u * (P1.z - P0.z) + 2 * t * (P2.z - P1.z);
    const tl = Math.hypot(tx, ty, tz) || 1;
    const ntx = tx / tl, nty = ty / tl, ntz = tz / tl;
    const ry = Math.asin(Math.max(-1, Math.min(1, ntx)));
    const rx = Math.atan2(-nty, ntz);
    dummy.position.copy(pt);
    dummy.rotation.set(rx, ry, 0);
    dummy.updateMatrix();
    beltMesh.setMatrixAt(i, dummy.matrix);
    base[i * 6] = pt.x;
    base[i * 6 + 1] = pt.y;
    base[i * 6 + 2] = pt.z;
    base[i * 6 + 3] = rx;
    base[i * 6 + 4] = ry;
    base[i * 6 + 5] = 0;
  }
  beltMesh.instanceMatrix.needsUpdate = true;
  D.belt = { mesh: beltMesh, base, n: BELT_N };

  // ================= head =================
  k.mesh(head, G.cyl(0.09, 0.11, 0.14, 10), M.joint, [0, 0.02, -0.01]);
  k.mesh(head, G.rbox(0.34, 0.26, 0.34, 0.07, 2), M.armorPrimary, [0, 0.19, 0], [0, 0, 0], { outline: true });
  // orange brow + dark visor band + glowing slit
  k.mesh(head, G.rbox(0.3, 0.075, 0.12, 0.028, 1), M.armorSecondary, [0, 0.225, 0.15], [0.12, 0, 0]);
  k.mesh(head, G.rbox(0.26, 0.06, 0.08, 0.02, 1), M.armorDark, [0, 0.165, 0.165], [0.05, 0, 0]);
  k.mesh(head, G.rbox(0.2, 0.028, 0.035, 0.01, 1), M.energyCore, [0, 0.165, 0.2], [0, 0, 0], { shadow: false });
  k.mesh(head, G.rbox(0.24, 0.13, 0.14, 0.04, 1), M.armorSecondary, [0, 0.075, 0.125], [0.12, 0, 0]);
  for (const sd of [-1, 1]) {
    k.vent(head, [sd * 0.135, 0.1, 0.06], [0, sd * Math.PI / 2, 0], 0.1, 0.1, 3, 2);
    k.mesh(head, G.rbox(0.07, 0.14, 0.16, 0.02, 1), M.armorDark, [sd * 0.17, 0.2, -0.02], [0, 0, sd * 0.08], { tier: 1 });
    k.mesh(head, G.cyl(0.045, 0.045, 0.06, 8), M.edgeWear, [sd * 0.22, 0.2, -0.02], [0, 0, Math.PI / 2], { tier: 2 });
  }
  // pointed orange crest (sagittal fin) + housing
  const crest: Pt[] = [[-0.14, 0], [0.07, -0.01], [0.26, 0.26], [0.33, 0.46], [0.15, 0.33], [-0.02, 0.1]];
  k.plate(head, crest, 0.075, M.horn, [0, 0.3, -0.02], [0, Math.PI / 2, 0], { bevel: 0.02, seg: 2, outline: true });
  k.mesh(head, G.rbox(0.12, 0.1, 0.26, 0.03, 1), M.armorDark, [0, 0.31, -0.02], [0, 0, 0], { tier: 1 });
  k.mesh(head, G.rbox(0.04, 0.05, 0.12, 0.012, 1), M.energy, [0, 0.33, 0.115], [0, 0, 0], { shadow: false, tier: 1 });

  // ================= legs (short thick, wide feet) =================
  for (const sd of [-1, 1]) {
    const leg = sd < 0 ? k.legL : k.legR;
    const shin = sd < 0 ? k.shinL : k.shinR;
    k.mesh(leg, G.sphere(0.13, 10, 8), M.joint, [0, 0, 0]);
    k.mesh(leg, G.cyl(0.09, 0.08, 0.4, 10), M.joint, [0, -0.25, -0.01]);
    k.mesh(leg, G.rbox(0.3, 0.38, 0.34, 0.07, 2), M.armorPrimary, [0, -0.25, 0.02], [0, 0, 0], { outline: true });
    k.plate(leg, [[-0.13, -0.13], [0.13, -0.11], [0.11, 0.13], [-0.1, 0.15]], 0.06, M.armorSecondary, [sd * 0.165, -0.24, 0.02], [0, sd * Math.PI / 2, 0], { bevel: 0.022, outline: true, tier: 1 });
    k.mesh(leg, G.rbox(0.1, 0.12, 0.26, 0.025, 1), M.armorDark, [sd * 0.19, -0.24, 0.02], [0, 0, 0], { tier: 2 });
    // knee cap with pointed guard
    k.plate(shin, [[-0.13, -0.18], [0.13, -0.18], [0.15, 0.08], [0, 0.25], [-0.15, 0.08]], 0.14, M.armorSecondary, [0, 0.0, 0.16], [0.06, 0, 0], { bevel: 0.03, seg: 2, outline: true });
    // shin
    k.mesh(shin, G.cyl(0.085, 0.085, 0.18, 10), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(shin, G.rbox(0.28, 0.4, 0.34, 0.07, 2), M.armorPrimary, [0, -0.23, -0.02], [0, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.24, 0.26, 0.14, 0.045, 1), M.armorDark, [0, -0.27, -0.2], [0.06, 0, 0], { tier: 1 });
    k.mesh(shin, G.rbox(0.04, 0.3, 0.035, 0.01, 1), M.edgeWear, [0, -0.22, 0.155], [0, 0, 0], { tier: 1 });
    k.mesh(shin, G.rbox(0.14, 0.035, 0.03, 0.01, 1), M.energy, [0, -0.1, 0.162], [0, 0, 0], { shadow: false, tier: 1 });
    // calf pistons
    k.strut(shin, [sd * 0.16, -0.06, 0.1], [sd * 0.17, -0.4, 0.12], 0.032, M.joint, M.edgeWear, 1);
    k.strut(shin, [sd * 0.16, -0.06, -0.14], [sd * 0.17, -0.4, -0.13], 0.028, M.joint, M.edgeWear, 2);
    // foot (wide, sole bottom at shin-local y = -0.50)
    k.mesh(shin, G.cyl(0.08, 0.09, 0.14, 8), M.joint, [0, -0.43, 0]);
    k.mesh(shin, G.rbox(0.38, 0.1, 0.56, 0.04, 1), M.rubber, [0, -0.45, 0.07], [0, 0, 0], { outline: false });
    k.mesh(shin, G.rbox(0.34, 0.1, 0.42, 0.045, 2), M.armorPrimary, [0, -0.36, 0.04], [0, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.36, 0.1, 0.16, 0.035, 1), M.armorSecondary, [0, -0.44, 0.28], [0.08, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.3, 0.11, 0.12, 0.03, 1), M.armorDark, [0, -0.43, -0.17]);
    k.mesh(shin, G.rbox(0.3, 0.035, 0.04, 0.01, 1), M.hazard, [0, -0.32, 0.255], [0, 0, 0], { tier: 1 });
    for (const tx of [-1, 1]) {
      k.mesh(shin, G.rbox(0.05, 0.07, 0.2, 0.02, 1), M.armorDark, [tx * 0.2, -0.43, 0.1], [0, 0, 0], { tier: 1 });
    }
    k.mount(sd < 0 ? 'foot_l' : 'foot_r', shin, 0, -0.48, 0.12);
  }

  // ================= shoulders (widest) + arms =================
  for (const sd of [-1, 1]) {
    const arm = sd < 0 ? k.armL : k.armR;
    k.mesh(arm, G.sphere(0.155, 10, 8), M.joint, [0, 0, 0]);
    const pad: Pt[] = [[-0.2, 0.16], [0.08, 0.32], [0.38, 0.24], [0.46, -0.06], [0.3, -0.28], [-0.12, -0.24], [-0.24, -0.04]];
    const padUnder: Pt[] = [[-0.12, 0.02], [0.1, 0.12], [0.36, 0.02], [0.38, -0.2], [0.02, -0.22], [-0.16, -0.1]];
    k.plate(arm, sd > 0 ? pad : G.mirrorX(pad), 0.62, M.armorPrimary, [sd * 0.06, 0.1, 0], [0, 0, -sd * 0.08], { bevel: 0.045, seg: 2, outline: true });
    k.plate(arm, sd > 0 ? padUnder : G.mirrorX(padUnder), 0.5, M.armorSecondary, [sd * 0.08, 0.04, 0], [0, 0, -sd * 0.2], { bevel: 0.035, outline: true });
    // orange top slab
    k.mesh(arm, G.rbox(0.46, 0.14, 0.6, 0.05, 2), M.armorSecondary, [sd * 0.15, 0.4, 0], [0, 0, -sd * 0.1], { outline: true });
    // hazard accent + bolts
    k.mesh(arm, G.rbox(0.08, 0.07, 0.64, 0.015, 1), M.hazard, [sd * 0.33, 0.28, 0], [0, 0, -sd * 0.06], { tier: 1 });
    k.mesh(arm, G.rbox(0.1, 0.1, 0.5, 0.03, 1), M.armorDark, [sd * 0.42, 0.0, 0], [0, 0, -sd * 0.05], { tier: 1 });
    k.mesh(arm, G.cyl(0.04, 0.04, 0.05, 6), M.edgeWear, [sd * 0.2, 0.47, 0.2], [0, 0, 0], { tier: 2, shadow: false });
    k.mesh(arm, G.cyl(0.04, 0.04, 0.05, 6), M.edgeWear, [sd * 0.2, 0.47, -0.2], [0, 0, 0], { tier: 2, shadow: false });
    // upper arm
    k.mesh(arm, G.cyl(0.11, 0.095, 0.42, 12), M.joint, [0, -0.26, 0]);
    k.mesh(arm, G.rbox(0.26, 0.28, 0.28, 0.06, 1), M.armorPrimary, [sd * 0.02, -0.27, 0.01]);
    k.mesh(arm, G.rbox(0.22, 0.05, 0.24, 0.015, 1), M.armorSecondary, [sd * 0.02, -0.38, 0.01], [0, 0, 0], { tier: 1 });
  }

  // ---- left arm: heavy armored sleeve + fist ----
  k.mesh(k.elbowL, G.cyl(0.1, 0.1, 0.26, 12), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
  k.mesh(k.elbowL, G.rbox(0.3, 0.44, 0.34, 0.07, 2), M.armorSecondary, [0, -0.22, 0.02], [0, 0, 0], { outline: true });
  k.mesh(k.elbowL, G.rbox(0.32, 0.07, 0.36, 0.02, 1), M.edgeWear, [0, -0.4, 0.02], [0, 0, 0], { tier: 1 });
  k.mesh(k.elbowL, G.rbox(0.24, 0.1, 0.26, 0.03, 1), M.armorPrimary, [0, -0.14, 0.14], [0.1, 0, 0]);
  k.mesh(k.elbowL, G.rbox(0.17, 0.16, 0.19, 0.045, 1), M.joint, [0, -0.48, 0.03]);
  k.mesh(k.elbowL, G.rbox(0.12, 0.05, 0.03, 0.01, 1), M.energy, [0, -0.47, 0.13], [0, 0, 0], { shadow: false, tier: 1 });
  k.mount('muzzle_l', k.elbowL, 0, -0.48, 0.14);
  k.mount('weapon_tip_l', k.elbowL, 0, -0.48, 0.28);

  // ---- right arm: integrated rotary cannon ----
  k.mesh(k.elbowR, G.cyl(0.11, 0.11, 0.28, 12), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
  const gun = k.groupOf(k.elbowR, [0, -0.48, 0.06]);
  D.gun = { group: gun, baseZ: 0.06 };
  // receiver
  k.mesh(gun, G.rbox(0.46, 0.44, 0.72, 0.08, 2), M.armorDark, [0, 0, 0.1], [0, 0, 0], { outline: true });
  k.mesh(gun, G.rbox(0.34, 0.34, 0.14, 0.04, 2), M.armorPrimary, [0, 0.02, -0.3], [0, 0, 0], { outline: true });
  k.mesh(gun, G.torus(0.1, 0.028, 5, 12), M.edgeWear, [0, 0.02, -0.39], [0, 0, 0], { tier: 1 });
  // orange shroud plates
  k.mesh(gun, G.rbox(0.4, 0.12, 0.56, 0.04, 2), M.armorSecondary, [0, 0.21, 0.16], [0, 0, 0], { outline: true });
  for (const sd of [-1, 1]) {
    k.mesh(gun, G.rbox(0.09, 0.36, 0.48, 0.035, 1), M.armorSecondary, [sd * 0.245, -0.01, 0.08], [0, 0, 0], { tier: 1 });
  }
  k.mesh(gun, G.rbox(0.47, 0.1, 0.12, 0.02, 1), M.hazard, [0, -0.115, 0.39], [0, 0, 0]);
  k.mesh(gun, G.rbox(0.3, 0.07, 0.3, 0.03, 1), M.armorDark, [0, -0.22, 0.14], [0, 0, 0], { tier: 1 });
  // top glow slot
  k.mesh(gun, G.rbox(0.1, 0.035, 0.32, 0.012, 1), M.energy, [0, 0.275, 0.14], [0, 0, 0], { shadow: false, tier: 1 });
  // feed port (left side) + glow mouth
  k.mesh(gun, G.rbox(0.12, 0.24, 0.28, 0.035, 1), M.edgeWear, [-0.26, 0.06, -0.02], [0, 0, 0]);
  k.mesh(gun, G.rbox(0.03, 0.1, 0.18, 0.01, 1), M.energy, [-0.33, 0.06, -0.02], [0, 0, 0], { shadow: false, tier: 1 });
  k.mesh(gun, G.rbox(0.1, 0.06, 0.06, 0.015, 1), M.energyCore, [-0.33, 0.2, 0.1], [0, 0, 0], { shadow: false, tier: 2 });
  // side ammo drum on the right
  k.mesh(gun, G.cyl(0.15, 0.15, 0.22, 14), M.weapon, [0.34, -0.02, -0.02], [0, 0, Math.PI / 2]);
  k.mesh(gun, G.torus(0.15, 0.03, 6, 14), M.edgeWear, [0.46, -0.02, -0.02], [0, Math.PI / 2, 0], { tier: 1 });
  k.mesh(gun, G.cyl(0.08, 0.08, 0.05, 10), M.armorSecondary, [0.485, -0.02, -0.02], [0, 0, Math.PI / 2], { tier: 1 });

  // rotating barrel cluster (dyn.barrel)
  const barrels = k.groupOf(gun, [0, 0, 0.34]);
  D.barrel = barrels;
  k.mesh(barrels, G.cyl(0.19, 0.21, 0.22, 14), M.weapon, [0, 0, 0.06], [Math.PI / 2, 0, 0]);
  k.mesh(barrels, G.cyl(0.185, 0.185, 0.07, 14), M.edgeWear, [0, 0, 0.2], [Math.PI / 2, 0, 0]);
  k.mesh(barrels, G.cyl(0.045, 0.045, 0.9, 10), M.edgeWear, [0, 0, 0.62], [Math.PI / 2, 0, 0]);
  k.mesh(barrels, G.cyl(0.09, 0.09, 0.62, 10), M.energy, [0, 0, 0.6], [Math.PI / 2, 0, 0], { shadow: false });
  k.mesh(barrels, G.torus(0.115, 0.03, 5, 14), M.armorSecondary, [0, 0, 0.28], [0, 0, 0], { tier: 1 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const bx = Math.cos(a) * 0.115;
    const by = Math.sin(a) * 0.115;
    k.mesh(barrels, G.cyl(0.05, 0.05, 1.12, 10), M.weapon, [bx, by, 0.72], [Math.PI / 2, 0, 0]);
    k.mesh(barrels, G.cyl(0.064, 0.064, 0.1, 10), M.edgeWear, [bx, by, 1.25], [Math.PI / 2, 0, 0]);
    k.mesh(barrels, G.cyl(0.058, 0.058, 0.05, 10), M.armorDark, [bx, by, 0.3], [Math.PI / 2, 0, 0], { tier: 2 });
    k.mesh(barrels, G.torus(0.05, 0.012, 4, 10), M.armorDark, [bx, by, 0.98], [0, 0, 0], { tier: 2 });
  }
  // fixed outer clamp rings + braces (do not rotate)
  k.mesh(gun, G.torus(0.2, 0.038, 6, 14), M.edgeWear, [0, 0, 0.86]);
  k.mesh(gun, G.torus(0.2, 0.038, 6, 14), M.edgeWear, [0, 0, 1.18]);
  k.mesh(gun, G.torus(0.18, 0.02, 5, 14), M.energy, [0, 0, 1.02], [0, 0, 0], { shadow: false, tier: 1 });
  k.mesh(gun, G.rbox(0.1, 0.07, 0.4, 0.02, 1), M.armorDark, [0, 0.225, 0.62], [0.02, 0, 0], { tier: 1 });
  for (const sd of [-1, 1]) {
    k.mesh(gun, G.rbox(0.06, 0.08, 0.46, 0.018, 1), M.armorDark, [sd * 0.225, 0, 0.62], [0, 0, 0], { tier: 1 });
    k.mesh(gun, G.rbox(0.05, 0.05, 0.38, 0.014, 1), M.armorSecondary, [sd * 0.2, 0.02, 1.02], [0, sd * 0.12, 0], { tier: 1 });
  }
  k.mesh(gun, G.rbox(0.06, 0.06, 0.34, 0.014, 1), M.armorDark, [0, 0.205, 1.36], [0, 0, 0], { tier: 1 });
  // layered muzzle device (fixed shroud around the barrel tips)
  k.mesh(gun, G.cyl(0.205, 0.23, 0.16, 14, true), M.weapon, [0, 0, 1.56], [Math.PI / 2, 0, 0], { outline: true });
  k.mesh(gun, G.torus(0.215, 0.032, 6, 16), M.edgeWear, [0, 0, 1.64]);
  k.mesh(gun, G.cyl(0.165, 0.185, 0.07, 12), M.armorDark, [0, 0, 1.5], [Math.PI / 2, 0, 0]);
  k.mesh(gun, G.rbox(0.16, 0.1, 0.18, 0.03, 1), M.armorSecondary, [0, 0.225, 1.52], [0, 0, 0], { outline: false });
  k.mount('muzzle_r', gun, 0, 0, 1.68);
  k.mount('weapon_tip_r', gun, 0, 0, 1.645);

  // ================= hip skirts =================
  const addSwing = (obj: Object3D, ax: number, az: number, amp: number, phase: number, flare: number): void => {
    D.swings.push({ obj, bx: obj.rotation.x, by: obj.rotation.y, bz: obj.rotation.z, ax, az, amp, phase, flare });
  };
  for (const sd of [-1, 1]) {
    const g = k.groupOf(body, [sd * 0.44, 1.04, 0.02], [0.02, sd * 1.2, sd * 0.22]);
    const p: Pt[] = [[-0.17, 0], [0.17, 0], [0.14, -0.34], [-0.13, -0.38]];
    k.plate(g, sd > 0 ? p : G.mirrorX(p), 0.055, M.armorPrimary, [0, 0, 0], [0, 0, 0], { bevel: 0.022, outline: true });
    k.mesh(g, G.rbox(0.3, 0.06, 0.03, 0.01, 1), M.hazard, [0, -0.1, 0.035], [0, 0, 0], { tier: 1 });
    k.mesh(g, G.rbox(0.07, 0.22, 0.035, 0.012, 1), M.armorSecondary, [0, -0.24, 0.035], [0, 0, 0], { tier: 1 });
    addSwing(g, 0.35, sd * 0.4, 0.7, sd * 1.1 + 0.2, 0.22);
  }
  // rear skirt slab
  const gb = k.groupOf(body, [0, 1.02, -0.36], [0.16, 0, 0]);
  k.plate(gb, [[-0.36, 0], [0.36, 0], [0.3, -0.3], [-0.3, -0.3]], 0.07, M.armorPrimary, [0, 0, 0], [0, 0, 0], { bevel: 0.025, outline: true });
  k.mesh(gb, G.rbox(0.5, 0.07, 0.035, 0.012, 1), M.hazard, [0, -0.12, -0.05], [0, 0, 0], { tier: 1 });
  addSwing(gb, 0.55, 0.1, 0.8, 0.5, 0.26);
  // front crotch guard
  const gf = k.groupOf(body, [0, 1.0, 0.36], [-0.04, 0, 0]);
  k.plate(gf, [[-0.2, 0], [0.2, 0], [0.16, -0.3], [0, -0.38], [-0.16, -0.3]], 0.07, M.armorSecondary, [0, 0, 0], [0, 0, 0], { bevel: 0.025, outline: true });
  k.mesh(gf, G.rbox(0.18, 0.05, 0.03, 0.01, 1), M.edgeWear, [0, -0.12, 0.05], [0, 0, 0], { tier: 1 });
  addSwing(gf, 0.45, 0, 0.6, 0.0, 0.2);
}
