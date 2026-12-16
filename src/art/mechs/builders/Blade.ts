import type { Object3D } from 'three';
import type { MechKit } from '../MechKit';
import * as G from '../ArmorGeo';
import type { Pt } from '../ArmorGeo';

/**
 * 赤刃 / BLADE — slender forward-leaning samurai frame.
 * Silhouette keys: swept-back red crest, layered V-chevron chest, flaring angular
 * pauldrons, long articulated skirt plates, back blade fins and a 2.6-unit
 * high-frequency katana (≈1.0× body height, flat in the horizontal plane) whose
 * glowing edge is the farthest silhouette part.
 */
export function buildBlade(k: MechKit): void {
  const M = k.mats, D = k.dyn;
  const { torso, head, body } = k;

  // ---- joint layout (slim, tall, slight forward-leaning stance) ----
  k.armL.position.set(-0.46, 1.82, 0);
  k.armR.position.set(0.46, 1.82, 0);
  k.elbowL.position.y = -0.5;
  k.elbowR.position.y = -0.5;
  k.legL.position.set(-0.24, 1.06, 0);
  k.legR.position.set(0.24, 1.06, 0);
  k.shinL.position.y = -0.56;
  k.shinR.position.y = -0.56;
  head.position.set(0, 1.98, 0.03);

  // ================= torso =================
  k.mesh(torso, G.rbox(0.34, 0.3, 0.3, 0.05, 1), M.armorDark, [0, 1.16, 0]);
  k.mesh(torso, G.rbox(0.25, 0.06, 0.2, 0.02, 1), M.edgeWear, [0, 1.09, 0.11], [0.1, 0, 0], { tier: 1 });
  // obi belt
  k.mesh(torso, G.rbox(0.46, 0.12, 0.36, 0.045, 1), M.armorPrimary, [0, 1.06, 0], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.12, 0.1, 0.06, 0.02, 1), M.edgeWear, [0, 1.06, 0.19], [0, 0, 0], { tier: 1 });
  // main chest block
  k.mesh(torso, G.rbox(0.64, 0.46, 0.4, 0.09, 2), M.armorPrimary, [0, 1.54, -0.02], [0, 0, 0], { outline: true });

  // layered chevron chest plates (V)
  for (const sd of [-1, 1]) {
    const p1: Pt[] = [[0.02, 0.17], [0.3, 0.11], [0.36, -0.05], [0.09, 0.0]];
    const p2: Pt[] = [[0.02, 0.11], [0.27, 0.06], [0.33, -0.1], [0.05, -0.06]];
    k.plate(torso, sd > 0 ? p1 : G.mirrorX(p1), 0.12, M.armorPrimary, [sd * 0.03, 1.6, 0.2], [0.06, sd * 0.34, 0], { bevel: 0.025, seg: 2, outline: true });
    k.plate(torso, sd > 0 ? p2 : G.mirrorX(p2), 0.1, M.armorSecondary, [sd * 0.03, 1.445, 0.19], [-0.05, sd * 0.34, 0], { bevel: 0.022, outline: true });
    // glow seam between the chevrons
    k.mesh(torso, G.rbox(0.028, 0.23, 0.03, 0.01, 1), M.energy, [sd * 0.13, 1.51, 0.268], [0, sd * 0.3, -sd * 0.62], { shadow: false, tier: 1 });
    // sub-layer dark chevron
    const p3: Pt[] = [[0.02, 0.06], [0.22, 0.03], [0.27, -0.1], [0.04, -0.07]];
    k.plate(torso, sd > 0 ? p3 : G.mirrorX(p3), 0.07, M.armorDark, [sd * 0.03, 1.335, 0.16], [-0.12, sd * 0.34, 0], { bevel: 0.018, tier: 1 });
  }
  // chest core gem
  k.plate(torso, G.ngon(6, 0.095, Math.PI / 6, 1.0, 1.2), 0.06, M.edgeWear, [0, 1.52, 0.235], [0, 0, 0], { bevel: 0.015, tier: 1 });
  k.plate(torso, G.ngon(6, 0.06, Math.PI / 6, 1.0, 1.2), 0.075, M.energyCore, [0, 1.52, 0.245], [0, 0, 0], { bevel: 0.012, shadow: false });
  k.mesh(torso, G.rbox(0.2, 0.03, 0.04, 0.01, 1), M.energy, [0, 1.31, 0.17], [0.2, 0, 0], { shadow: false });

  // collar + upturned collar guards
  k.mesh(torso, G.rbox(0.36, 0.1, 0.3, 0.035, 1), M.armorDark, [0, 1.85, -0.02]);
  for (const sd of [-1, 1]) {
    const cp: Pt[] = [[0.0, 0.0], [0.09, 0.02], [0.17, 0.25], [0.05, 0.21]];
    k.plate(torso, sd > 0 ? cp : G.mirrorX(cp), 0.045, M.armorSecondary, [sd * 0.13, 1.86, -0.03], [0.1, -sd * 0.5, sd * 0.12], { bevel: 0.014, outline: true });
  }
  // side ribs
  for (const sd of [-1, 1]) {
    k.mesh(torso, G.rbox(0.09, 0.26, 0.28, 0.03, 1), M.armorDark, [sd * 0.33, 1.5, -0.02], [0, 0, sd * 0.08], { tier: 1 });
  }

  // ================= back pack + blade fins =================
  k.mesh(torso, G.rbox(0.42, 0.36, 0.2, 0.06, 2), M.armorDark, [0, 1.58, -0.34], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.16, 0.2, 0.07, 0.03, 1), M.edgeWear, [0, 1.6, -0.45], [0, 0, 0], { tier: 1 });
  k.mesh(torso, G.rbox(0.08, 0.14, 0.05, 0.015, 1), M.energy, [0, 1.6, -0.48], [0, 0, 0], { shadow: false });
  for (const sd of [-1, 1]) {
    const fin: Pt[] = [[-0.02, 0.0], [0.12, 0.02], [0.3, 0.44], [0.46, 0.88], [0.3, 0.7], [0.04, 0.28]];
    const finIn: Pt[] = [[0.0, 0.0], [0.08, 0.01], [0.2, 0.3], [0.28, 0.56], [0.16, 0.44], [0.02, 0.18]];
    k.plate(torso, sd > 0 ? fin : G.mirrorX(fin), 0.05, M.armorPrimary, [sd * 0.12, 1.7, -0.42], [-0.42, sd * 0.25, -sd * 0.12], { bevel: 0.016, outline: true });
    k.plate(torso, sd > 0 ? finIn : G.mirrorX(finIn), 0.035, M.armorSecondary, [sd * 0.1, 1.62, -0.45], [-0.3, sd * 0.2, -sd * 0.06], { bevel: 0.012, tier: 1 });
    k.nozzle(torso, [sd * 0.13, 1.44, -0.44], [-0.18, Math.PI, 0], 0.075, 0.44, { len: 0.16 });
    k.mount(sd < 0 ? 'thruster_l' : 'thruster_r', torso, sd * 0.13, 1.44, -0.53);
    k.mount(sd < 0 ? 'back_thruster_l' : 'back_thruster_r', torso, sd * 0.13, 1.44, -0.53);
  }
  k.mount('thruster_back', torso, 0, 1.46, -0.55);
  k.mount('shield_center', torso, 0, 1.15, 0);

  // ================= head =================
  k.mesh(head, G.cyl(0.075, 0.095, 0.14, 10), M.joint, [0, 0.02, -0.01]);
  k.mesh(head, G.rbox(0.27, 0.23, 0.3, 0.065, 2), M.armorPrimary, [0, 0.17, 0], [0, 0, 0], { outline: true });
  // face mask + chin
  k.plate(head, [[-0.085, -0.1], [0.085, -0.1], [0.115, 0.05], [-0.115, 0.05]], 0.09, M.armorDark, [0, 0.1, 0.12], [0.08, 0, 0], { bevel: 0.02 });
  k.plate(head, [[-0.05, -0.05], [0.05, -0.05], [0.03, 0.06], [-0.03, 0.06]], 0.05, M.edgeWear, [0, 0.035, 0.15], [0.25, 0, 0], { bevel: 0.012, tier: 1 });
  // V visor
  for (const sd of [-1, 1]) {
    k.mesh(head, G.rbox(0.115, 0.026, 0.03, 0.009, 1), M.energyCore, [sd * 0.056, 0.155, 0.162], [0, 0, -sd * 0.24], { shadow: false });
  }
  k.mesh(head, G.rbox(0.3, 0.055, 0.1, 0.02, 1), M.armorPrimary, [0, 0.207, 0.125], [0.35, 0, 0], { tier: 1 });
  // swept-back red crest (fin in the sagittal plane)
  const crest: Pt[] = [[-0.16, 0.0], [0.1, -0.02], [0.52, 0.34], [0.72, 0.58], [0.5, 0.46], [0.2, 0.2], [-0.16, 0.08]];
  k.plate(head, crest, 0.055, M.horn, [0, 0.265, 0], [0, Math.PI / 2, 0], { bevel: 0.018, seg: 2, outline: true });
  // side swept fins
  for (const sd of [-1, 1]) {
    const sf: Pt[] = [[-0.1, 0.0], [0.08, 0.0], [0.5, 0.3], [0.4, 0.34], [0.1, 0.14]];
    k.plate(head, sd > 0 ? sf : G.mirrorX(sf), 0.035, M.armorSecondary, [sd * 0.115, 0.225, 0], [0, Math.PI / 2 - sd * 0.22, 0], { bevel: 0.012, tier: 1 });
  }
  k.mesh(head, G.rbox(0.05, 0.07, 0.1, 0.015, 1), M.energy, [0, 0.26, 0.09], [0, 0, 0], { shadow: false, tier: 1 });

  // ================= shoulders + arms =================
  for (const sd of [-1, 1]) {
    const arm = sd < 0 ? k.armL : k.armR;
    const elbow = sd < 0 ? k.elbowL : k.elbowR;
    k.mesh(arm, G.sphere(0.11, 10, 8), M.joint, [0, 0, 0]);
    const top: Pt[] = [[-0.1, 0.06], [0.02, 0.2], [0.34, 0.26], [0.5, 0.1], [0.42, -0.12], [0.1, -0.16]];
    const under: Pt[] = [[-0.04, -0.02], [0.1, 0.04], [0.42, -0.02], [0.5, -0.18], [0.16, -0.24]];
    const tip: Pt[] = [[0.28, 0.14], [0.52, 0.22], [0.94, 0.36], [0.58, 0.04], [0.34, 0.0]];
    k.plate(arm, sd > 0 ? top : G.mirrorX(top), 0.34, M.armorPrimary, [sd * 0.05, 0.06, 0], [0, 0, -sd * 0.1], { bevel: 0.035, seg: 2, outline: true });
    k.plate(arm, sd > 0 ? under : G.mirrorX(under), 0.28, M.armorSecondary, [sd * 0.06, 0.03, 0], [0, 0, -sd * 0.24], { bevel: 0.03, outline: true });
    k.plate(arm, sd > 0 ? tip : G.mirrorX(tip), 0.075, M.armorSecondary, [sd * 0.02, 0.04, 0], [-0.08, 0, -sd * 0.08], { bevel: 0.022, outline: true });
    k.mesh(arm, G.rbox(0.2, 0.07, 0.32, 0.025, 1), M.edgeWear, [sd * 0.02, 0.19, 0], [0, 0, -sd * 0.2], { tier: 1 });
    // upper arm
    k.mesh(arm, G.cyl(0.075, 0.062, 0.42, 10), M.joint, [0, -0.26, 0]);
    k.mesh(arm, G.rbox(0.17, 0.28, 0.2, 0.045, 1), M.armorPrimary, [0, -0.27, 0.01]);
    // elbow + forearm guard
    k.mesh(elbow, G.cyl(0.07, 0.07, 0.19, 10), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(elbow, G.rbox(0.17, 0.36, 0.2, 0.045, 2), M.armorSecondary, [0, -0.21, 0.02], [0, 0, 0], { outline: true });
    const ef: Pt[] = [[0.0, 0.0], [0.1, 0.02], [0.3, 0.26], [0.16, 0.24], [0.02, 0.1]];
    k.plate(elbow, ef, 0.045, M.armorPrimary, [0, -0.08, -0.08], [0, Math.PI / 2, 0], { bevel: 0.014, outline: true });
    k.mesh(elbow, G.rbox(0.19, 0.06, 0.22, 0.02, 1), M.edgeWear, [0, -0.375, 0.02], [0, 0, 0], { tier: 1 });
    k.mesh(elbow, G.rbox(0.11, 0.12, 0.13, 0.03, 1), M.joint, [0, -0.44, 0.03]);
    k.mesh(elbow, G.rbox(0.02, 0.16, 0.025, 0.008, 1), M.energy, [sd * 0.085, -0.2, 0.05], [0, 0, 0], { shadow: false, tier: 1 });
  }

  // ================= katana (right hand) =================
  const kat = k.groupOf(k.elbowR, [0, -0.45, 0.07]);
  k.mesh(kat, G.cyl(0.034, 0.038, 0.34, 10), M.armorDark, [0, 0, -0.13], [Math.PI / 2, 0, 0]);
  k.mesh(kat, G.cyl(0.043, 0.04, 0.045, 10), M.edgeWear, [0, 0, -0.315], [Math.PI / 2, 0, 0]);
  k.mesh(kat, G.torus(0.042, 0.011, 5, 12), M.edgeWear, [0, 0, -0.22], [0, 0, 0], { tier: 2, shadow: false });
  k.mesh(kat, G.torus(0.042, 0.011, 5, 12), M.edgeWear, [0, 0, -0.1], [0, 0, 0], { tier: 2, shadow: false });
  const tsuba: Pt[] = [[-0.105, -0.03], [-0.062, -0.092], [0.062, -0.092], [0.105, -0.03], [0.105, 0.03], [0.062, 0.092], [-0.062, 0.092], [-0.105, 0.03]];
  k.plate(kat, tsuba, 0.038, M.edgeWear, [0, 0, 0.05], [0, 0, 0], { bevel: 0.012, seg: 2 });
  k.mesh(kat, G.rbox(0.056, 0.086, 0.11, 0.016, 1), M.edgeWear, [0, 0, 0.11]);
  const blade: Pt[] = [[-0.048, 0.0], [0.052, 0.0], [0.06, 1.28], [0.05, 1.94], [0.01, 2.14], [-0.04, 2.02], [-0.047, 1.2]];
  k.mesh(kat, G.extrude(blade, 0.03, 0.008, 1), M.weapon, [0, 0, 0.165], [Math.PI / 2, 0, 0], { outline: true });
  const edgeGlow: Pt[] = [[0.028, 0.04], [0.062, 0.04], [0.068, 1.28], [0.055, 1.95], [0.008, 2.17], [0.026, 1.93], [0.048, 1.25]];
  const edgeCore: Pt[] = [[0.04, 0.1], [0.053, 0.1], [0.058, 1.26], [0.046, 1.88], [0.014, 2.11], [0.034, 1.86], [0.042, 1.2]];
  k.mesh(kat, G.extrude(edgeGlow, 0.044, 0.008, 1), M.energy, [0, 0, 0.165], [Math.PI / 2, 0, 0], { shadow: false });
  k.mesh(kat, G.extrude(edgeCore, 0.056, 0.008, 1), M.energyCore, [0, 0, 0.165], [Math.PI / 2, 0, 0], { shadow: false });
  // spine energy notch near the guard
  k.mesh(kat, G.rbox(0.02, 0.03, 0.26, 0.008, 1), M.energy, [-0.046, 0, 0.32], [0, 0, 0], { shadow: false, tier: 1 });
  k.mount('muzzle_r', kat, 0, 0, 2.2);
  k.mount('weapon_tip_r', kat, 0, 0, 2.312);
  k.mount('muzzle_l', k.elbowL, 0, -0.44, 0.12);
  k.mount('weapon_tip_l', k.elbowL, 0, -0.44, 0.27);

  // scabbard on the left hip
  const saya = k.groupOf(body, [-0.33, 1.08, -0.04], [-0.5, 0.3, 0.3]);
  k.mesh(saya, G.rbox(0.075, 0.095, 1.06, 0.03, 1), M.armorDark, [0, 0, -0.36], [0, 0, 0], { outline: true });
  k.mesh(saya, G.rbox(0.088, 0.108, 0.07, 0.02, 1), M.edgeWear, [0, 0, 0.16], [0, 0, 0], { tier: 1 });
  k.mesh(saya, G.rbox(0.082, 0.102, 0.06, 0.02, 1), M.armorSecondary, [0, 0, -0.5], [0, 0, 0], { tier: 1 });

  // ================= long skirt plates =================
  const addSwing = (obj: Object3D, ax: number, az: number, amp: number, phase: number, flare: number): void => {
    D.swings.push({ obj, bx: obj.rotation.x, by: obj.rotation.y, bz: obj.rotation.z, ax, az, amp, phase, flare });
  };
  for (const sd of [-1, 1]) {
    // front tassets
    const g = k.groupOf(body, [sd * 0.17, 1.12, 0.19], [-0.14, -sd * 0.3, sd * 0.08]);
    const p: Pt[] = [[-0.105, 0.0], [0.105, 0.0], [0.085, -0.42], [-0.065, -0.46]];
    k.plate(g, sd > 0 ? p : G.mirrorX(p), 0.045, M.armorSecondary, [0, 0, 0], [0, 0, 0], { bevel: 0.018, outline: true });
    k.mesh(g, G.rbox(0.04, 0.3, 0.03, 0.01, 1), M.edgeWear, [0, -0.2, 0.03], [0, 0, 0], { tier: 1 });
    addSwing(g, 0.25 * sd, 0, 1.0, sd * 0.7, 0.34);
    // side plates (longest swinging plates)
    const gs = k.groupOf(body, [sd * 0.3, 1.12, 0.02], [0.0, sd * 1.25, sd * 0.24]);
    const ps: Pt[] = [[-0.125, 0.0], [0.125, 0.0], [0.1, -0.56], [-0.095, -0.62]];
    k.plate(gs, sd > 0 ? ps : G.mirrorX(ps), 0.05, M.armorPrimary, [0, 0, 0], [0, 0, 0], { bevel: 0.02, outline: true });
    const ps2: Pt[] = [[-0.1, 0.02], [0.1, 0.02], [0.085, -0.26], [-0.08, -0.28]];
    k.plate(gs, sd > 0 ? ps2 : G.mirrorX(ps2), 0.04, M.armorSecondary, [0, 0, 0.05], [0, 0, 0], { bevel: 0.016, outline: true, tier: 1 });
    addSwing(gs, 0.5, sd * 0.5, 0.8, sd * 1.3 + 0.4, 0.28);
  }
  // long back tail + inner tail + front tasset
  const tail1 = k.groupOf(body, [0, 1.1, -0.19], [0.3, 0, 0]);
  k.plate(tail1, [[-0.13, 0], [0.13, 0], [0.105, -0.72], [0.0, -0.86], [-0.1, -0.7]], 0.05, M.armorPrimary, [0, 0, 0], [0, 0, 0], { bevel: 0.02, outline: true });
  k.mesh(tail1, G.rbox(0.035, 0.5, 0.03, 0.01, 1), M.edgeWear, [0, -0.36, -0.03], [0, 0, 0], { tier: 1 });
  addSwing(tail1, 0.8, 0.15, 1.0, 0.3, 0.32);
  const tail2 = k.groupOf(body, [0, 1.08, -0.25], [0.46, 0, 0]);
  k.plate(tail2, [[-0.095, 0], [0.095, 0], [0.07, -0.54], [-0.07, -0.58]], 0.04, M.armorSecondary, [0, 0, 0], [0, 0, 0], { bevel: 0.016, outline: true });
  addSwing(tail2, 0.7, 0.1, 1.0, 0.9, 0.26);
  const front = k.groupOf(body, [0, 1.1, 0.23], [-0.12, 0, 0]);
  k.plate(front, [[-0.085, 0], [0.085, 0], [0.065, -0.3], [-0.065, -0.3]], 0.04, M.armorDark, [0, 0, 0], [0, 0, 0], { bevel: 0.016 });
  addSwing(front, 0.5, 0, 0.8, 0.1, 0.3);

  // ================= legs =================
  for (const sd of [-1, 1]) {
    const leg = sd < 0 ? k.legL : k.legR;
    const shin = sd < 0 ? k.shinL : k.shinR;
    k.mesh(leg, G.sphere(0.1, 10, 8), M.joint, [0, 0, 0]);
    k.mesh(leg, G.cyl(0.065, 0.055, 0.44, 10), M.joint, [0, -0.28, -0.02]);
    k.mesh(leg, G.rbox(0.17, 0.42, 0.2, 0.05, 2), M.armorPrimary, [0, -0.28, 0.02], [0, 0, 0], { outline: true });
    k.plate(leg, [[-0.085, -0.17], [0.085, -0.15], [0.065, 0.16], [-0.06, 0.18]], 0.04, M.armorSecondary, [sd * 0.105, -0.26, 0], [0, sd * Math.PI / 2, 0], { bevel: 0.014, outline: true, tier: 1 });
    // pointed knee cap
    k.plate(shin, [[-0.085, -0.1], [0.085, -0.1], [0.105, 0.04], [0.0, 0.21], [-0.105, 0.04]], 0.11, M.armorPrimary, [0, 0.02, 0.09], [0.08, 0, 0], { bevel: 0.025, outline: true });
    // shin
    k.mesh(shin, G.rbox(0.155, 0.44, 0.185, 0.05, 2), M.armorPrimary, [0, -0.26, 0], [0, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.11, 0.3, 0.07, 0.03, 1), M.armorSecondary, [0, -0.24, -0.11], [0.08, 0, 0], { tier: 1 });
    k.mesh(shin, G.rbox(0.03, 0.34, 0.035, 0.01, 1), M.edgeWear, [0, -0.27, 0.085], [0, 0, 0], { tier: 1 });
    k.mesh(shin, G.rbox(0.028, 0.12, 0.02, 0.008, 1), M.energy, [0, -0.13, 0.089], [0, 0, 0], { shadow: false, tier: 1 });
    // ankle + foot (sole at local y = -0.50)
    k.mesh(shin, G.cyl(0.058, 0.068, 0.12, 8), M.joint, [0, -0.44, 0]);
    k.mesh(shin, G.rbox(0.17, 0.085, 0.36, 0.035, 1), M.armorDark, [0, -0.4575, 0.06], [0, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.15, 0.07, 0.25, 0.03, 1), M.armorPrimary, [0, -0.405, 0.05]);
    k.mesh(shin, G.rbox(0.16, 0.055, 0.08, 0.022, 1), M.edgeWear, [0, -0.465, 0.215], [0, 0, 0], { tier: 1 });
    k.mount(sd < 0 ? 'foot_l' : 'foot_r', shin, 0, -0.48, 0.1);
  }
}
