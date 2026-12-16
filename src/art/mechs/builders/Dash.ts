import * as THREE from 'three';
import type { Object3D } from 'three';
import type { MechKit } from '../MechKit';
import * as G from '../ArmorGeo';
import type { Pt } from '../ArmorGeo';

/**
 * 疾影 / DASH — high-speed assassin frame.
 * Narrow waist, long legs, large folding back wings made of sharp trapezoid
 * plates (4 per side, hinged, angle changes idle / dash / air / attack),
 * streamline calf & foot fins, 8 small vector nozzles and dual hand light
 * energy claw blades (cyan + white core, never a long sword).
 */
export function buildDash(k: MechKit): void {
  const M = k.mats, D = k.dyn;
  const { torso, head, body } = k;

  // ---- joint layout (tall, narrow, long legs) ----
  k.armL.position.set(-0.46, 1.9, 0);
  k.armR.position.set(0.46, 1.9, 0);
  k.elbowL.position.y = -0.48;
  k.elbowR.position.y = -0.48;
  k.legL.position.set(-0.24, 1.16, 0);
  k.legR.position.set(0.24, 1.16, 0);
  k.shinL.position.y = -0.62;
  k.shinR.position.y = -0.62;
  head.position.set(0, 2.06, 0.02);

  // ================= torso =================
  // narrow waist + cyan band
  k.mesh(torso, G.rbox(0.3, 0.26, 0.28, 0.05, 1), M.armorDark, [0, 1.32, 0.01]);
  k.mesh(torso, G.rbox(0.24, 0.035, 0.03, 0.01, 1), M.energy, [0, 1.32, 0.155], [0, 0, 0], { shadow: false });
  k.mesh(torso, G.rbox(0.34, 0.14, 0.3, 0.04, 1), M.joint, [0, 1.44, 0]);
  k.mesh(torso, G.rbox(0.38, 0.08, 0.32, 0.03, 1), M.armorPrimary, [0, 1.47, 0], [0, 0, 0], { tier: 1 });
  // chest
  k.mesh(torso, G.rbox(0.6, 0.44, 0.44, 0.09, 2), M.armorPrimary, [0, 1.68, 0], [0, 0, 0], { outline: true });
  // V chest plates + cyan diamond core
  for (const sd of [-1, 1]) {
    const v1: Pt[] = [[0.03, 0.15], [0.29, 0.09], [0.32, -0.06], [0.08, 0.0]];
    const v2: Pt[] = [[0.03, 0.07], [0.24, 0.03], [0.27, -0.1], [0.05, -0.07]];
    k.plate(torso, sd > 0 ? v1 : G.mirrorX(v1), 0.1, M.armorSecondary, [sd * 0.05, 1.725, 0.17], [0.05, sd * 0.32, 0], { bevel: 0.022, seg: 2, outline: true });
    k.plate(torso, sd > 0 ? v2 : G.mirrorX(v2), 0.08, M.armorPrimary, [sd * 0.05, 1.6, 0.16], [-0.04, sd * 0.32, 0], { bevel: 0.018, outline: true });
    k.mesh(torso, G.rbox(0.022, 0.16, 0.025, 0.008, 1), M.energy, [sd * 0.12, 1.64, 0.232], [0, sd * 0.28, -sd * 0.55], { shadow: false, tier: 1 });
    k.mesh(torso, G.rbox(0.08, 0.22, 0.26, 0.03, 1), M.armorDark, [sd * 0.31, 1.68, -0.02], [0, 0, sd * 0.06], { tier: 1 });
    k.mesh(torso, G.rbox(0.16, 0.2, 0.36, 0.05, 1), M.armorPrimary, [sd * 0.36, 1.86, 0], [0, 0, 0], { outline: true });
  }
  // diamond core
  k.plate(torso, G.ngon(4, 0.125, 0, 1.0, 1.5), 0.04, M.edgeWear, [0, 1.7, 0.2], [0, 0, 0], { bevel: 0.012, tier: 1 });
  k.plate(torso, G.ngon(4, 0.085, 0, 1.0, 1.5), 0.055, M.energyCore, [0, 1.7, 0.212], [0, 0, 0], { bevel: 0.01, shadow: false });
  // collar
  k.mesh(torso, G.rbox(0.34, 0.09, 0.28, 0.035, 1), M.armorDark, [0, 1.92, -0.01]);

  // ================= back hub + main thrusters =================
  k.mesh(torso, G.rbox(0.44, 0.44, 0.26, 0.06, 2), M.armorDark, [0, 1.72, -0.32], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.34, 0.28, 0.1, 0.04, 1), M.armorSecondary, [0, 1.75, -0.445], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.06, 0.2, 0.03, 0.01, 1), M.energy, [0, 1.74, -0.5], [0, 0, 0], { shadow: false, tier: 1 });
  for (const sd of [-1, 1]) {
    k.nozzle(torso, [sd * 0.16, 1.62, -0.46], [-0.1, Math.PI, 0], 0.11, 0.62, { len: 0.18 });
    k.mount(sd < 0 ? 'thruster_l' : 'thruster_r', torso, sd * 0.16, 1.62, -0.56);
    k.mount(sd < 0 ? 'back_thruster_l' : 'back_thruster_r', torso, sd * 0.16, 1.62, -0.56);
    k.mesh(torso, G.rbox(0.08, 0.3, 0.12, 0.03, 1), M.armorPrimary, [sd * 0.2, 1.72, -0.4], [0, 0, sd * 0.2], { tier: 1 });
  }
  k.mount('thruster_back', torso, 0, 1.66, -0.58);
  k.mount('shield_center', torso, 0, 1.34, 0.06);

  // ================= folding wings (4 plates per side) =================
  const w1: Pt[] = [[0, 0.14], [0.5, 0.18], [1.3, 0.02], [0.9, -0.1], [0.2, -0.16], [-0.05, -0.05]];
  const w2: Pt[] = [[0, 0.08], [0.36, 0.1], [0.95, -0.03], [0.62, -0.1], [0.12, -0.12], [-0.04, -0.03]];
  const w3: Pt[] = [[0, 0.05], [0.26, 0.06], [0.7, -0.04], [0.44, -0.09], [0.08, -0.09], [-0.03, -0.02]];
  const w4: Pt[] = [[0, 0.04], [0.2, 0.04], [0.52, -0.04], [0.3, -0.07], [0.06, -0.07], [-0.02, -0.02]];
  for (const sd of [-1, 1]) {
    const wr = k.groupOf(torso, [sd * 0.16, 1.84, -0.34]);
    k.mesh(wr, G.cyl(0.09, 0.1, 0.34, 10), M.joint, [sd * 0.02, -0.02, -0.02], [0, 0, sd * 0.3], { outline: false });
    const defs: Array<{ pts: Pt[]; depth: number; mat: THREE.Material; pos: [number, number, number]; bx: number; by: number; bz: number; fx: number; fy: number; fz: number; phase: number; outline: boolean; tier: 0 | 1 }> = [
      { pts: w1, depth: 0.06, mat: M.armorPrimary, pos: [sd * 0.05, 0.17, -0.03], bx: 0.12, by: sd * 0.82, bz: sd * 0.5, fx: 0.1, fy: sd * 0.5, fz: -sd * 0.42, phase: 0.2, outline: true, tier: 0 },
      { pts: w2, depth: 0.05, mat: M.armorSecondary, pos: [sd * 0.02, 0.03, -0.07], bx: 0.0, by: sd * 0.95, bz: sd * 0.3, fx: 0.05, fy: sd * 0.42, fz: -sd * 0.3, phase: 1.1, outline: true, tier: 0 },
      { pts: w3, depth: 0.045, mat: M.armorPrimary, pos: [-sd * 0.02, -0.11, -0.08], bx: -0.08, by: sd * 1.05, bz: sd * 0.12, fx: 0.0, fy: sd * 0.34, fz: -sd * 0.2, phase: 2.0, outline: true, tier: 0 },
      { pts: w4, depth: 0.04, mat: M.armorSecondary, pos: [-sd * 0.05, -0.23, -0.06], bx: -0.16, by: sd * 1.1, bz: -sd * 0.08, fx: -0.05, fy: sd * 0.28, fz: -sd * 0.12, phase: 2.8, outline: false, tier: 1 },
    ];
    defs.forEach((d, idx) => {
      const pivot = k.groupOf(wr, d.pos, [d.bx, d.by, d.bz]);
      k.plate(pivot, sd > 0 ? d.pts : G.mirrorX(d.pts), d.depth, d.mat, [0, 0, 0], [0, 0, 0], { bevel: 0.018, outline: d.outline, tier: d.tier });
      if (idx === 0) {
        k.mesh(pivot, G.rbox(0.52, 0.028, 0.03, 0.008, 1), M.energy, [0.62, 0.06, d.depth * 0.5 + 0.004], [0, 0, -0.04], { shadow: false, tier: 1 });
        k.mesh(pivot, G.cyl(0.05, 0.05, d.depth + 0.03, 10), M.edgeWear, [0, 0.02, 0], [Math.PI / 2, 0, 0], { tier: 2, shadow: false });
      }
      if (idx === 1) {
        k.mesh(pivot, G.cyl(0.042, 0.042, d.depth + 0.03, 8), M.edgeWear, [0, 0.02, 0], [Math.PI / 2, 0, 0], { tier: 2, shadow: false });
      }
      D.wings.push({ obj: pivot, bx: d.bx, by: d.by, bz: d.bz, fx: d.fx, fy: d.fy, fz: d.fz, side: sd, phase: d.phase });
    });
    // small wing-root vector nozzles
    k.nozzle(wr, [sd * 0.12, -0.08, -0.08], [-0.05, Math.PI - sd * 0.35, 0], 0.075, 0.44, { len: 0.14 });
    k.nozzle(wr, [sd * 0.05, -0.3, -0.04], [-0.12, Math.PI - sd * 0.2, 0], 0.06, 0.34, { len: 0.12, tier: 2 });
  }

  // ================= head =================
  k.mesh(head, G.cyl(0.065, 0.085, 0.16, 10), M.joint, [0, 0.02, -0.01]);
  k.mesh(head, G.rbox(0.25, 0.2, 0.28, 0.055, 2), M.armorPrimary, [0, 0.16, 0], [0, 0, 0], { outline: true });
  k.plate(head, [[-0.08, -0.09], [0.08, -0.09], [0.105, 0.04], [-0.105, 0.04]], 0.085, M.armorDark, [0, 0.09, 0.11], [0.08, 0, 0], { bevel: 0.018 });
  for (const sd of [-1, 1]) {
    k.mesh(head, G.rbox(0.09, 0.02, 0.03, 0.007, 1), M.energyCore, [sd * 0.046, 0.15, 0.15], [0, 0, -sd * 0.28], { shadow: false });
    const sf: Pt[] = [[-0.08, 0.0], [0.05, 0.0], [0.36, 0.2], [0.28, 0.24], [0.06, 0.1]];
    k.plate(head, sd > 0 ? sf : G.mirrorX(sf), 0.03, M.armorSecondary, [sd * 0.105, 0.2, 0], [0, Math.PI / 2 - sd * 0.25, 0], { bevel: 0.01, tier: 1, outline: true });
  }
  k.mesh(head, G.rbox(0.26, 0.045, 0.09, 0.016, 1), M.armorPrimary, [0, 0.2, 0.115], [0.32, 0, 0], { tier: 1 });
  // swept-back cyan crest fin
  const crest: Pt[] = [[-0.14, 0], [0.06, -0.01], [0.36, 0.18], [0.52, 0.34], [0.34, 0.28], [0.12, 0.12], [-0.14, 0.05]];
  k.plate(head, crest, 0.045, M.horn, [0, 0.245, -0.01], [0, Math.PI / 2, 0], { bevel: 0.014, seg: 2, outline: true });
  k.mesh(head, G.rbox(0.04, 0.055, 0.08, 0.012, 1), M.energy, [0, 0.24, 0.085], [0, 0, 0], { shadow: false, tier: 1 });

  // ================= shoulders + arms =================
  const claw = (parent: Object3D, sd: number): THREE.Group => {
    const cg = k.groupOf(parent, [0, -0.42, 0.05]);
    // emitter housing
    k.mesh(cg, G.rbox(0.13, 0.12, 0.18, 0.035, 2), M.weapon, [0, -0.02, 0.04]);
    k.mesh(cg, G.rbox(0.145, 0.035, 0.12, 0.012, 1), M.edgeWear, [0, 0.025, 0.06], [0, 0, 0], { tier: 1 });
    k.mesh(cg, G.rbox(0.05, 0.045, 0.05, 0.012, 1), M.energy, [0, 0.0, 0.13], [0, 0, 0], { shadow: false, tier: 1 });
    // long claw (upper-right) + short claw (lower-left), each: energy blade + white core
    const aOut: Pt[] = [[0.035, 0.05], [0.1, 0.07], [0.125, 0.34], [0.105, 0.62], [0.065, 0.88], [0.05, 0.8], [0.072, 0.54], [0.062, 0.28]];
    const aCore: Pt[] = [[0.05, 0.08], [0.092, 0.09], [0.112, 0.36], [0.094, 0.62], [0.058, 0.84], [0.076, 0.56], [0.07, 0.3]];
    k.mesh(cg, G.extrude(aOut, 0.02, 0.006, 1), M.energy, [0, 0, 0.1], [Math.PI / 2, 0, 0], { shadow: false });
    k.mesh(cg, G.extrude(aCore, 0.03, 0.006, 1), M.energyCore, [0, 0, 0.1], [Math.PI / 2, 0, 0], { shadow: false });
    const bOut: Pt[] = [[-0.05, 0.04], [-0.1, 0.06], [-0.12, 0.28], [-0.1, 0.48], [-0.062, 0.7], [-0.048, 0.62], [-0.07, 0.42], [-0.06, 0.22]];
    const bCore: Pt[] = [[-0.062, 0.07], [-0.092, 0.08], [-0.108, 0.29], [-0.088, 0.47], [-0.058, 0.66], [-0.072, 0.44], [-0.068, 0.25]];
    k.mesh(cg, G.extrude(bOut, 0.018, 0.006, 1), M.energy, [0, 0, 0.1], [Math.PI / 2, 0, 0], { shadow: false });
    k.mesh(cg, G.extrude(bCore, 0.028, 0.006, 1), M.energyCore, [0, 0, 0.1], [Math.PI / 2, 0, 0], { shadow: false });
    void sd;
    return cg;
  };

  for (const sd of [-1, 1]) {
    const arm = sd < 0 ? k.armL : k.armR;
    const elbow = sd < 0 ? k.elbowL : k.elbowR;
    k.mesh(arm, G.sphere(0.09, 10, 8), M.joint, [0, 0, 0]);
    // pointed pauldron
    const pd: Pt[] = [[-0.1, 0.04], [0.06, 0.18], [0.3, 0.14], [0.52, 0.0], [0.34, -0.12], [0.04, -0.14]];
    k.plate(arm, sd > 0 ? pd : G.mirrorX(pd), 0.3, M.armorPrimary, [sd * 0.04, 0.06, 0], [-0.05, 0, -sd * 0.28], { bevel: 0.03, seg: 2, outline: true });
    // swept blade fin on the shoulder
    const fin: Pt[] = [[0.18, 0.1], [0.4, 0.06], [0.86, 0.24], [0.46, -0.04], [0.24, -0.06]];
    k.plate(arm, sd > 0 ? fin : G.mirrorX(fin), 0.05, M.armorSecondary, [sd * 0.03, 0.1, -0.05], [-0.15, sd * 0.55, sd * 0.25], { bevel: 0.016, outline: true });
    k.mesh(arm, G.rbox(0.1, 0.025, 0.22, 0.008, 1), M.energy, [sd * 0.12, 0.185, 0.0], [0, 0, -sd * 0.25], { shadow: false, tier: 1 });
    // upper arm
    k.mesh(arm, G.cyl(0.062, 0.052, 0.4, 10), M.joint, [0, -0.24, 0]);
    k.mesh(arm, G.rbox(0.14, 0.24, 0.16, 0.04, 1), M.armorPrimary, [0, -0.25, 0.01]);
    // elbow + forearm
    k.mesh(elbow, G.cyl(0.058, 0.058, 0.16, 10), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(elbow, G.rbox(0.14, 0.34, 0.17, 0.04, 2), M.armorPrimary, [0, -0.2, 0.02], [0, 0, 0], { outline: true });
    k.mesh(elbow, G.rbox(0.16, 0.2, 0.06, 0.02, 1), M.armorSecondary, [0, -0.18, 0.105], [0.05, 0, 0], { tier: 1 });
    // backward elbow spike fin
    const ef: Pt[] = [[0, -0.05], [0.08, 0.0], [0.42, 0.18], [0.3, 0.02], [0.08, -0.1]];
    k.plate(elbow, ef, 0.04, M.armorPrimary, [0, -0.12, -0.11], [0, Math.PI / 2, 0], { bevel: 0.014, outline: true });
    k.mesh(elbow, G.rbox(0.15, 0.05, 0.18, 0.018, 1), M.edgeWear, [0, -0.36, 0.02], [0, 0, 0], { tier: 1 });
    k.mesh(elbow, G.rbox(0.02, 0.14, 0.025, 0.007, 1), M.energy, [sd * 0.072, -0.19, 0.05], [0, 0, 0], { shadow: false, tier: 1 });
    k.mesh(elbow, G.rbox(0.095, 0.11, 0.12, 0.03, 1), M.joint, [0, -0.43, 0.03]);
    // claw blade assembly
    const cg = claw(elbow, sd);
    if (sd > 0) {
      k.mount('muzzle_r', cg, 0.03, 0, 0.96);
      k.mount('weapon_tip_r', cg, 0.065, 0, 1.0);
    } else {
      k.mount('muzzle_l', cg, 0.03, 0, 0.96);
      k.mount('weapon_tip_l', cg, 0.065, 0, 1.0);
    }
  }

  // ================= legs (long, streamlined) =================
  for (const sd of [-1, 1]) {
    const leg = sd < 0 ? k.legL : k.legR;
    const shin = sd < 0 ? k.shinL : k.shinR;
    k.mesh(leg, G.sphere(0.09, 10, 8), M.joint, [0, 0, 0]);
    k.mesh(leg, G.cyl(0.058, 0.05, 0.48, 10), M.joint, [0, -0.3, -0.01]);
    k.mesh(leg, G.rbox(0.15, 0.46, 0.18, 0.045, 2), M.armorPrimary, [0, -0.3, 0.02], [0, 0, 0], { outline: true });
    k.plate(leg, [[-0.075, -0.16], [0.075, -0.14], [0.055, 0.16], [-0.05, 0.18]], 0.035, M.armorSecondary, [sd * 0.095, -0.28, 0.02], [0, sd * Math.PI / 2, 0], { bevel: 0.014, outline: true, tier: 1 });
    // knee joint + pointed knee cap
    k.mesh(shin, G.cyl(0.07, 0.07, 0.17, 10), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
    k.plate(shin, [[-0.075, -0.08], [0.075, -0.08], [0.09, 0.04], [0, 0.22], [-0.09, 0.04]], 0.09, M.armorPrimary, [0, 0.01, 0.085], [0.08, 0, 0], { bevel: 0.022, outline: true });
    // shin
    k.mesh(shin, G.rbox(0.14, 0.5, 0.17, 0.045, 2), M.armorPrimary, [0, -0.29, 0], [0, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.1, 0.32, 0.07, 0.025, 1), M.armorDark, [0, -0.31, -0.1], [0.05, 0, 0], { tier: 1 });
    // streamline calf fin (outer side, swept back-up) + small secondary fin
    const cf: Pt[] = [[0, -0.12], [0.06, -0.06], [0.28, 0.22], [0.2, 0.2], [0.02, 0.04]];
    k.plate(shin, cf, 0.035, M.armorPrimary, [sd * 0.075, -0.26, -0.02], [0, Math.PI / 2 - sd * 0.2, 0], { bevel: 0.012, outline: true });
    const cf2: Pt[] = [[0, -0.08], [0.04, -0.04], [0.18, 0.14], [0.12, 0.12], [0.01, 0.02]];
    k.plate(shin, cf2, 0.03, M.armorSecondary, [sd * 0.07, -0.4, -0.03], [0, Math.PI / 2 - sd * 0.25, 0], { bevel: 0.01, outline: false, tier: 1 });
    k.mesh(shin, G.rbox(0.028, 0.36, 0.03, 0.01, 1), M.edgeWear, [0, -0.28, 0.078], [0, 0, 0], { tier: 1 });
    k.mesh(shin, G.rbox(0.02, 0.1, 0.02, 0.006, 1), M.energy, [0, -0.14, 0.082], [0, 0, 0], { shadow: false, tier: 1 });
    // vector nozzles: calf + heel
    k.nozzle(shin, [0, -0.2, -0.15], [-0.4, Math.PI, 0], 0.075, 0.42, { len: 0.14 });
    k.nozzle(shin, [0, -0.4, -0.2], [-0.85, Math.PI, 0], 0.05, 0.3, { len: 0.1 });
    // ankle + foot with toe / heel fins (sole bottom at shin-local y = -0.54)
    k.mesh(shin, G.cyl(0.05, 0.06, 0.1, 8), M.joint, [0, -0.46, 0]);
    k.mesh(shin, G.rbox(0.15, 0.08, 0.36, 0.035, 1), M.rubber, [0, -0.5, 0.06]);
    k.mesh(shin, G.rbox(0.13, 0.08, 0.26, 0.035, 2), M.armorPrimary, [0, -0.44, 0.03], [0, 0, 0], { outline: true });
    const toe: Pt[] = [[-0.06, 0.0], [0.06, 0.0], [0.045, 0.16], [0.0, 0.3], [-0.04, 0.14]];
    k.plate(shin, toe, 0.06, M.armorSecondary, [0.0, -0.42, 0.14], [Math.PI / 2, 0, 0], { bevel: 0.018, outline: true });
    const heel: Pt[] = [[-0.04, 0.0], [0.04, 0.0], [0.03, -0.14], [0.0, -0.24], [-0.025, -0.12]];
    k.plate(shin, heel, 0.05, M.armorSecondary, [0.0, -0.44, -0.12], [Math.PI / 2, 0, 0], { bevel: 0.015, outline: true });
    k.mesh(shin, G.rbox(0.04, 0.045, 0.1, 0.012, 1), M.energy, [0, -0.4, 0.2], [0, 0, 0], { shadow: false, tier: 1 });
    k.mount(sd < 0 ? 'foot_l' : 'foot_r', shin, 0, -0.5, 0.12);
  }

  // ================= small hip / tail fins =================
  const addSwing = (obj: Object3D, ax: number, az: number, amp: number, phase: number, flare: number): void => {
    D.swings.push({ obj, bx: obj.rotation.x, by: obj.rotation.y, bz: obj.rotation.z, ax, az, amp, phase, flare });
  };
  for (const sd of [-1, 1]) {
    const g = k.groupOf(body, [sd * 0.27, 1.14, -0.02], [0.05, sd * 1.15, sd * 0.3]);
    const p: Pt[] = [[-0.06, 0], [0.06, 0], [0.05, -0.34], [-0.02, -0.44], [-0.06, -0.3]];
    k.plate(g, sd > 0 ? p : G.mirrorX(p), 0.035, M.armorPrimary, [0, 0, 0], [0, 0, 0], { bevel: 0.012, outline: true });
    addSwing(g, 0.5, sd * 0.4, 0.9, sd * 1.4, 0.26);
  }
  const tail = k.groupOf(body, [0, 1.12, -0.17], [0.3, 0, 0]);
  k.plate(tail, [[-0.11, 0], [0.11, 0], [0.08, -0.5], [0, -0.62], [-0.08, -0.5]], 0.04, M.armorSecondary, [0, 0, 0], [0, 0, 0], { bevel: 0.014, outline: true });
  k.mesh(tail, G.rbox(0.03, 0.34, 0.025, 0.008, 1), M.edgeWear, [0, -0.26, -0.03], [0, 0, 0], { tier: 1 });
  addSwing(tail, 0.75, 0.12, 0.9, 0.4, 0.3);
  const front = k.groupOf(body, [0, 1.12, 0.16], [-0.1, 0, 0]);
  k.plate(front, [[-0.06, 0], [0.06, 0], [0.045, -0.26], [-0.045, -0.26]], 0.035, M.armorDark, [0, 0, 0], [0, 0, 0], { bevel: 0.014 });
  addSwing(front, 0.45, 0, 0.7, 0.1, 0.26);
}
