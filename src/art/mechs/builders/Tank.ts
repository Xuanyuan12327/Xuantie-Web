import * as THREE from 'three';
import type { MechKit } from '../MechKit';
import * as G from '../ArmorGeo';
import type { Pt } from '../ArmorGeo';

/**
 * 铁壁 / TANK — fortress defender.
 * Lowest centre of gravity and the widest defensive rectangle (chest + round
 * pauldrons + big round shield). Multi-ring shield with cyan core lives in its
 * own group on the left forearm (supports guard, bash, parry ripple, break).
 * Right hand swings an oversized spiked war hammer. Segmented curved yellow
 * double horns, round pauldrons, widened legs and planted feet.
 */
export function buildTank(k: MechKit): void {
  const M = k.mats, D = k.dyn;
  const { torso, head, body } = k;

  // ---- joint layout (low, wide, heavy) ----
  k.armL.position.set(-0.86, 1.68, 0);
  k.armR.position.set(0.86, 1.68, 0);
  k.elbowL.position.y = -0.5;
  k.elbowR.position.y = -0.5;
  k.legL.position.set(-0.38, 0.98, 0);
  k.legR.position.set(0.38, 0.98, 0);
  k.shinL.position.y = -0.5;
  k.shinR.position.y = -0.5;
  head.position.set(0, 1.84, 0.04);

  // ================= torso =================
  k.mesh(torso, G.rbox(0.74, 0.32, 0.58, 0.08, 1), M.armorDark, [0, 1.05, 0.02]);
  k.mesh(torso, G.rbox(0.6, 0.2, 0.48, 0.05, 1), M.joint, [0, 1.17, 0.02]);
  k.mesh(torso, G.rbox(0.52, 0.045, 0.44, 0.02, 1), M.edgeWear, [0, 1.12, 0.04], [0, 0, 0], { tier: 1 });
  k.mesh(torso, G.rbox(0.52, 0.045, 0.44, 0.02, 1), M.edgeWear, [0, 1.2, 0.04], [0, 0, 0], { tier: 1 });
  // main chest (wide block)
  k.mesh(torso, G.rbox(1.06, 0.64, 0.74, 0.11, 2), M.armorPrimary, [0, 1.42, 0.02], [0, 0, 0], { outline: true });
  // white hex chest slab
  const slab: Pt[] = [[-0.36, 0.16], [-0.2, 0.3], [0.2, 0.3], [0.36, 0.16], [0.3, -0.22], [0, -0.3], [-0.3, -0.22]];
  k.plate(torso, slab, 0.16, M.armorSecondary, [0, 1.46, 0.36], [0, 0, 0], { bevel: 0.035, seg: 2, outline: true });
  // cyan chest core
  k.mesh(torso, G.torus(0.12, 0.036, 6, 20), M.edgeWear, [0, 1.48, 0.45]);
  k.mesh(torso, G.cyl(0.09, 0.09, 0.06, 14), M.energyCore, [0, 1.48, 0.452], [Math.PI / 2, 0, 0], { shadow: false });
  k.mesh(torso, G.torus(0.055, 0.018, 5, 12), M.energy, [0, 1.48, 0.488], [0, 0, 0], { shadow: false, tier: 1 });
  // collar
  k.mesh(torso, G.rbox(0.68, 0.1, 0.52, 0.04, 1), M.armorDark, [0, 1.77, 0.02]);
  // lower chest hazard + seam
  k.mesh(torso, G.rbox(0.36, 0.06, 0.03, 0.01, 1), M.hazard, [0, 1.29, 0.41], [0, 0, 0], { tier: 1 });
  for (const sd of [-1, 1]) {
    // shoulder yokes + side vents
    k.mesh(torso, G.rbox(0.24, 0.32, 0.58, 0.06, 1), M.armorDark, [sd * 0.56, 1.6, 0.02]);
    k.mesh(torso, G.rbox(0.12, 0.22, 0.5, 0.04, 1), M.armorSecondary, [sd * 0.53, 1.4, 0.06], [0, 0, sd * 0.08], { outline: true });
    k.vent(torso, [sd * 0.55, 1.44, 0.2], [0, sd * 0.2, 0], 0.2, 0.12, 3, 2);
    k.mesh(torso, G.rbox(0.1, 0.2, 0.36, 0.03, 1), M.armorPrimary, [sd * 0.5, 1.16, 0.02], [0, 0, sd * 0.1], { tier: 1 });
    for (const yy of [0.24, -0.2]) {
      k.mesh(torso, G.cyl(0.03, 0.03, 0.035, 6), M.edgeWear, [sd * 0.42, 1.46 + yy, 0.2], [Math.PI / 2, 0, 0], { tier: 2, shadow: false });
    }
  }

  // ================= back reactor + thrusters =================
  k.mesh(torso, G.rbox(0.82, 0.56, 0.32, 0.08, 2), M.armorDark, [0, 1.44, -0.49], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.6, 0.1, 0.26, 0.035, 2), M.armorSecondary, [0, 1.75, -0.48], [0, 0, 0], { outline: true });
  k.mesh(torso, G.rbox(0.5, 0.07, 0.04, 0.012, 1), M.energy, [0, 1.52, -0.66], [0, 0, 0], { shadow: false });
  k.mesh(torso, G.rbox(0.34, 0.16, 0.06, 0.02, 1), M.armorPrimary, [0, 1.28, -0.65], [0, 0, 0], { tier: 1 });
  k.vent(torso, [0, 1.66, -0.605], [0, Math.PI, 0], 0.34, 0.1, 3, 2);
  for (const sd of [-1, 1]) {
    k.nozzle(torso, [sd * 0.28, 1.34, -0.6], [-0.35, Math.PI, 0], 0.11, 0.58, { len: 0.2 });
    k.mount(sd < 0 ? 'thruster_l' : 'thruster_r', torso, sd * 0.28, 1.34, -0.72);
    k.mount(sd < 0 ? 'back_thruster_l' : 'back_thruster_r', torso, sd * 0.28, 1.34, -0.72);
    k.mesh(torso, G.rbox(0.08, 0.3, 0.26, 0.03, 1), M.armorPrimary, [sd * 0.44, 1.5, -0.5], [0, 0, sd * 0.1], { tier: 1 });
  }
  k.mount('thruster_back', torso, 0, 1.4, -0.74);

  // ================= head + segmented curved horns =================
  k.mesh(head, G.cyl(0.1, 0.12, 0.14, 10), M.joint, [0, 0.02, -0.01]);
  k.mesh(head, G.rbox(0.4, 0.28, 0.38, 0.08, 2), M.armorPrimary, [0, 0.18, 0], [0, 0, 0], { outline: true });
  // white faceplate + cyan visor + brow
  k.mesh(head, G.rbox(0.3, 0.2, 0.12, 0.05, 2), M.armorSecondary, [0, 0.14, 0.15], [0, 0, 0], { outline: true });
  k.mesh(head, G.rbox(0.24, 0.04, 0.05, 0.012, 1), M.energyCore, [0, 0.18, 0.215], [0, 0, 0], { shadow: false });
  k.mesh(head, G.rbox(0.4, 0.075, 0.18, 0.028, 1), M.armorDark, [0, 0.27, 0.12], [0.28, 0, 0]);
  k.mesh(head, G.rbox(0.26, 0.07, 0.1, 0.025, 1), M.armorDark, [0, 0.045, 0.16]);
  for (const sd of [-1, 1]) {
    k.vent(head, [sd * 0.155, 0.12, 0.08], [0, sd * Math.PI / 2, 0], 0.1, 0.1, 3, 2);
    // curved yellow horns (crescent plates, mirrored)
    const horn: Pt[] = [[0, -0.05], [0.18, -0.02], [0.34, 0.12], [0.36, 0.3], [0.22, 0.52], [0.2, 0.36], [0.2, 0.18], [0.08, 0.06], [0, 0.06]];
    k.plate(head, sd > 0 ? horn : G.mirrorX(horn), 0.13, M.horn, [sd * 0.12, 0.26, 0], [0, 0, 0], { bevel: 0.03, seg: 2, outline: true });
    // horn base socket
    k.mesh(head, G.rbox(0.16, 0.1, 0.2, 0.035, 1), M.armorDark, [sd * 0.17, 0.27, 0], [0, 0, -sd * 0.1], { outline: false });
    // segment bands wrapping the horn
    k.mesh(head, G.rbox(0.22, 0.055, 0.175, 0.02, 1), M.armorDark, [sd * 0.28, 0.29, 0], [0, 0, -sd * 0.62]);
    k.mesh(head, G.rbox(0.22, 0.05, 0.175, 0.02, 1), M.edgeWear, [sd * 0.36, 0.44, 0], [0, 0, -sd * 0.16]);
    k.mesh(head, G.rbox(0.2, 0.05, 0.175, 0.02, 1), M.armorDark, [sd * 0.385, 0.61, 0], [0, 0, sd * 0.48]);
  }

  // ================= shoulders (round pauldrons) + arms =================
  for (const sd of [-1, 1]) {
    const arm = sd < 0 ? k.armL : k.armR;
    const elbow = sd < 0 ? k.elbowL : k.elbowR;
    k.mesh(arm, G.sphere(0.15, 10, 8), M.joint, [0, 0, 0]);
    const pg = k.groupOf(arm, [sd * 0.06, 0.08, 0]);
    k.mesh(pg, G.cyl(0.38, 0.4, 0.36, 18), M.armorPrimary, [0, 0, 0], [0, 0, Math.PI / 2], { outline: true });
    k.mesh(pg, G.rbox(0.34, 0.1, 0.56, 0.045, 2), M.armorSecondary, [0, 0.35, 0], [0, 0, 0], { outline: true });
    k.mesh(pg, G.torus(0.39, 0.045, 6, 22), M.edgeWear, [sd * 0.16, 0, 0], [0, Math.PI / 2, 0]);
    k.mesh(pg, G.cyl(0.3, 0.34, 0.08, 18), M.armorSecondary, [sd * 0.2, 0, 0], [0, 0, Math.PI / 2], { outline: true });
    k.mesh(pg, G.cyl(0.16, 0.2, 0.06, 14), M.edgeWear, [sd * 0.245, 0, 0], [0, 0, Math.PI / 2], { tier: 1 });
    k.mesh(pg, G.torus(0.24, 0.025, 5, 20), M.energy, [sd * 0.243, 0, 0], [0, Math.PI / 2, 0], { shadow: false, tier: 1 });
    k.mesh(pg, G.cyl(0.085, 0.085, 0.04, 12), M.energyCore, [sd * 0.285, 0, 0], [0, 0, Math.PI / 2], { shadow: false });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.mesh(pg, G.sphere(0.03, 6, 5), M.edgeWear, [sd * 0.19, Math.sin(a) * 0.31, Math.cos(a) * 0.31], [0, 0, 0], { tier: 2, shadow: false });
    }
    // upper arm
    k.mesh(arm, G.cyl(0.12, 0.105, 0.42, 12), M.joint, [0, -0.26, 0]);
    k.mesh(arm, G.rbox(0.3, 0.26, 0.3, 0.06, 1), M.armorPrimary, [sd * 0.03, -0.26, 0.01], [0, 0, 0], { outline: true });
    // elbow + forearm
    k.mesh(elbow, G.cyl(0.11, 0.11, 0.26, 12), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(elbow, G.rbox(0.28, 0.4, 0.32, 0.06, 2), M.armorPrimary, [0, -0.22, 0.02], [0, 0, 0], { outline: true });
    k.mesh(elbow, G.rbox(0.3, 0.06, 0.34, 0.02, 1), M.edgeWear, [0, -0.39, 0.02], [0, 0, 0], { tier: 1 });
    k.mesh(elbow, G.rbox(0.22, 0.18, 0.1, 0.03, 1), M.armorSecondary, [0, -0.2, 0.17], [0.06, 0, 0], { outline: false });
    k.mesh(elbow, G.rbox(0.16, 0.15, 0.18, 0.04, 1), M.joint, [0, -0.47, 0.03]);
  }
  k.mount('muzzle_l', k.elbowL, 0, -0.46, 0.1);
  k.mount('weapon_tip_l', k.elbowL, 0, -0.46, 0.2);

  // ================= left arm shield (independent group) =================
  const sh = k.groupOf(k.elbowL, [-0.02, -0.46, 0.06], [1.57, -0.28, 0]);
  const oct = (r: number): Pt[] => G.ngon(8, r, Math.PI / 8);
  // thick octagonal frame
  k.mesh(sh, G.extrudeRing(oct(0.74), oct(0.56), 0.16, 0.03, 2), M.armorPrimary, [0, 0, 0.02], [0, 0, 0], { outline: true });
  // concentric armor rings (rotate subtly in update)
  const ring2g = k.groupOf(sh, [0, 0, 0.035]);
  k.mesh(ring2g, G.extrudeRing(oct(0.575), oct(0.4), 0.12, 0.025, 2), M.armorSecondary, [0, 0, 0], [0, 0, 0], { outline: true });
  const ring3g = k.groupOf(sh, [0, 0, 0.06]);
  k.mesh(ring3g, G.extrudeRing(oct(0.4), oct(0.27), 0.1, 0.022, 1), M.armorDark, [0, 0, 0], [0, 0, 0], { outline: true });
  k.mesh(ring3g, G.torus(0.487, 0.022, 5, 32), M.energy, [0, 0, 0.025], [0, 0, 0], { shadow: false });
  // rim blocks on the octagon corners
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.mesh(sh, G.rbox(0.13, 0.13, 0.15, 0.035, 1), i % 2 === 0 ? M.armorSecondary : M.edgeWear, [Math.sin(a) * 0.65, Math.cos(a) * 0.65, 0.05], [0, 0, -a], { tier: 1, outline: false });
  }
  // spokes
  for (const a of [Math.PI / 2, Math.PI / 2 + (Math.PI * 2) / 3, Math.PI / 2 - (Math.PI * 2) / 3]) {
    k.mesh(sh, G.rbox(0.06, 0.24, 0.08, 0.02, 1), M.armorDark, [Math.sin(a) * 0.3, Math.cos(a) * 0.3, 0.08], [0, 0, -a], { tier: 1 });
  }
  // center energy core group
  const core = k.groupOf(sh, [0, 0, 0.05]);
  k.mesh(core, G.cyl(0.2, 0.24, 0.1, 16), M.edgeWear, [0, 0, -0.02], [Math.PI / 2, 0, 0]);
  k.mesh(core, G.sphere(0.135, 14, 10), M.energyCore, [0, 0, 0.05], [0, 0, 0], { shadow: false });
  k.mesh(core, G.torus(0.165, 0.026, 5, 20), M.energy, [0, 0, 0.03], [0, 0, 0], { shadow: false });
  // back brace
  k.mesh(sh, G.rbox(0.36, 0.52, 0.12, 0.04, 1), M.armorDark, [0, -0.04, -0.1]);
  k.mesh(sh, G.torus(0.11, 0.035, 5, 12), M.joint, [0, -0.06, -0.18], [0, 0, 0], { tier: 1 });
  // additive parry-ripple ring (hidden until flash surges)
  const waveMat = new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  M.all.push(waveMat);
  const wave = new THREE.Mesh(G.torus(0.3, 0.028, 5, 28), waveMat);
  wave.position.set(0, 0, 0.16);
  wave.visible = false;
  wave.name = 'shieldWave';
  sh.add(wave);
  D.shield = { group: sh, rings: [ring2g, ring3g], core, wave, baseX: 1.57, baseY: -0.28, guardX: 2.57, guardY: -0.12 };
  k.mount('shield_center', sh, 0, 0, 0.12);

  // ================= right arm war hammer =================
  const ham = k.groupOf(k.elbowR, [0, -0.48, 0.06]);
  D.hammer = ham;
  const hy = -0.58;
  // handle
  k.mesh(ham, G.cyl(0.05, 0.068, 1.2, 10), M.weapon, [0, -0.33, 0]);
  k.mesh(ham, G.cyl(0.08, 0.07, 0.09, 10), M.edgeWear, [0, 0.3, 0]);
  k.mesh(ham, G.cyl(0.062, 0.062, 0.3, 10), M.armorDark, [0, 0.02, 0]);
  k.mesh(ham, G.torus(0.066, 0.014, 4, 10), M.edgeWear, [0, 0.1, 0], [0, 0, 0], { tier: 2, shadow: false });
  k.mesh(ham, G.torus(0.066, 0.014, 4, 10), M.edgeWear, [0, -0.06, 0], [0, 0, 0], { tier: 2, shadow: false });
  k.mesh(ham, G.cyl(0.088, 0.072, 0.1, 10), M.edgeWear, [0, -0.2, 0]);
  k.mesh(ham, G.torus(0.082, 0.02, 5, 10), M.energy, [0, -0.26, 0], [0, 0, 0], { shadow: false, tier: 1 });
  // head: central block + armor plates + side caps + spikes + energy slots
  k.mesh(ham, G.rbox(0.64, 0.5, 0.62, 0.08, 2), M.weapon, [0, hy, 0], [0, 0, 0], { outline: true });
  k.mesh(ham, G.rbox(0.96, 0.16, 0.72, 0.05, 2), M.armorPrimary, [0, hy + 0.33, 0], [0, 0, 0], { outline: true });
  k.mesh(ham, G.rbox(0.96, 0.14, 0.72, 0.05, 2), M.armorSecondary, [0, hy - 0.32, 0], [0, 0, 0], { outline: true });
  k.mesh(ham, G.rbox(0.5, 0.08, 0.44, 0.025, 1), M.edgeWear, [0, hy + 0.43, 0], [0, 0, 0], { tier: 1 });
  k.mesh(ham, G.rbox(0.34, 0.05, 0.03, 0.01, 1), M.hazard, [0, hy + 0.435, 0.24], [0, 0, 0], { tier: 1 });
  for (const sd of [-1, 1]) {
    // side caps
    k.mesh(ham, G.rbox(0.2, 0.48, 0.66, 0.05, 2), M.armorSecondary, [sd * 0.42, hy, 0], [0, 0, 0], { outline: true });
    k.mesh(ham, G.rbox(0.035, 0.22, 0.5, 0.012, 1), M.hazard, [sd * 0.525, hy, 0], [0, 0, 0], { tier: 1 });
    // main side spikes (cone + collar)
    k.spike(ham, M.weapon, [sd * 0.5, hy, 0], [0, 0, -sd * Math.PI / 2], 0.46, 0.16, { collar: M.armorDark, seg: 6, outline: true });
    // energy slots on front / back
    k.mesh(ham, G.rbox(0.16, 0.12, 0.04, 0.012, 1), M.energyCore, [sd * 0.17, hy, 0.325], [0, 0, 0], { shadow: false });
    k.mesh(ham, G.rbox(0.16, 0.12, 0.04, 0.012, 1), M.energyCore, [sd * 0.17, hy, -0.325], [0, 0, 0], { shadow: false });
    // top corner studs
    k.spike(ham, M.weapon, [sd * 0.36, hy + 0.41, 0], [0, 0, 0], 0.18, 0.07, { collar: M.joint, seg: 6, tier: 1 });
    // front/back secondary spikes
    k.spike(ham, M.weapon, [0, hy, sd * 0.31], [sd * Math.PI / 2, 0, 0], 0.28, 0.1, { collar: M.armorDark, seg: 6, tier: 1 });
  }
  k.mesh(ham, G.torus(0.2, 0.04, 5, 14), M.armorDark, [0, hy + 0.0, 0], [0, 0, 0], { tier: 2 });
  k.mount('hammer_head', ham, 0, hy, 0);
  k.mount('muzzle_r', ham, 0, hy, 0.32);
  k.mount('weapon_tip_r', ham, 0, hy, 0.42);

  // ================= legs (widened, planted) =================
  for (const sd of [-1, 1]) {
    const leg = sd < 0 ? k.legL : k.legR;
    const shin = sd < 0 ? k.shinL : k.shinR;
    k.mesh(leg, G.sphere(0.14, 10, 8), M.joint, [0, 0, 0]);
    k.mesh(leg, G.cyl(0.1, 0.09, 0.38, 10), M.joint, [0, -0.25, -0.01]);
    k.mesh(leg, G.rbox(0.36, 0.36, 0.4, 0.08, 2), M.armorPrimary, [0, -0.26, 0.02], [0, 0, 0], { outline: true });
    k.plate(leg, [[-0.15, -0.13], [0.15, -0.11], [0.13, 0.13], [-0.12, 0.15]], 0.07, M.armorSecondary, [sd * 0.215, -0.25, 0.02], [0, sd * Math.PI / 2, 0], { bevel: 0.025, outline: true, tier: 1 });
    // knee joint + white pointed knee guard
    k.mesh(shin, G.cyl(0.1, 0.1, 0.34, 12), M.joint, [0, 0, 0], [0, 0, Math.PI / 2]);
    k.plate(shin, [[-0.14, -0.16], [0.14, -0.16], [0.16, 0.08], [0, 0.26], [-0.16, 0.08]], 0.14, M.armorSecondary, [0, 0.0, 0.17], [0.06, 0, 0], { bevel: 0.03, seg: 2, outline: true });
    // shin
    k.mesh(shin, G.rbox(0.36, 0.4, 0.42, 0.08, 2), M.armorPrimary, [0, -0.23, -0.02], [0, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.26, 0.28, 0.1, 0.04, 1), M.armorSecondary, [0, -0.25, 0.17], [0.04, 0, 0], { tier: 1 });
    k.mesh(shin, G.rbox(0.28, 0.26, 0.16, 0.05, 1), M.armorDark, [0, -0.25, -0.25], [0.06, 0, 0], { tier: 1 });
    k.mesh(shin, G.rbox(0.04, 0.26, 0.035, 0.01, 1), M.edgeWear, [0, -0.24, 0.225], [0, 0, 0], { tier: 1 });
    k.strut(shin, [sd * 0.2, -0.06, 0.1], [sd * 0.21, -0.4, 0.12], 0.036, M.joint, M.edgeWear, 1);
    k.strut(shin, [sd * 0.2, -0.06, -0.16], [sd * 0.21, -0.4, -0.15], 0.032, M.joint, M.edgeWear, 2);
    // very wide planted foot (sole bottom at shin-local y = -0.48)
    k.mesh(shin, G.cyl(0.1, 0.11, 0.14, 8), M.joint, [0, -0.41, 0]);
    k.mesh(shin, G.rbox(0.54, 0.1, 0.66, 0.045, 1), M.rubber, [0, -0.43, 0.06]);
    k.mesh(shin, G.rbox(0.46, 0.12, 0.44, 0.05, 2), M.armorPrimary, [0, -0.34, 0.03], [0, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.5, 0.11, 0.16, 0.04, 1), M.armorSecondary, [0, -0.41, 0.3], [0.08, 0, 0], { outline: true });
    k.mesh(shin, G.rbox(0.38, 0.12, 0.14, 0.035, 1), M.armorDark, [0, -0.4, -0.19]);
    k.mesh(shin, G.rbox(0.4, 0.035, 0.04, 0.01, 1), M.hazard, [0, -0.3, 0.255], [0, 0, 0], { tier: 1 });
    for (const tx of [-1, 1]) {
      k.mesh(shin, G.rbox(0.13, 0.09, 0.42, 0.035, 1), M.armorDark, [tx * 0.27, -0.42, 0.08], [0, 0, 0], { tier: 1 });
      k.mesh(shin, G.sphere(0.04, 6, 5), M.edgeWear, [tx * 0.27, -0.37, 0.2], [0, 0, 0], { tier: 2, shadow: false });
    }
    k.mount(sd < 0 ? 'foot_l' : 'foot_r', shin, 0, -0.46, 0.12);
  }

  // ================= heavy waist skirts =================
  const addSwing = (obj: THREE.Object3D, ax: number, az: number, amp: number, phase: number, flare: number): void => {
    D.swings.push({ obj, bx: obj.rotation.x, by: obj.rotation.y, bz: obj.rotation.z, ax, az, amp, phase, flare });
  };
  for (const sd of [-1, 1]) {
    const g = k.groupOf(body, [sd * 0.48, 1.0, 0.02], [0.02, sd * 1.2, sd * 0.2]);
    const p: Pt[] = [[-0.2, 0], [0.2, 0], [0.17, -0.44], [-0.15, -0.48]];
    k.plate(g, sd > 0 ? p : G.mirrorX(p), 0.075, M.armorSecondary, [0, 0, 0], [0, 0, 0], { bevel: 0.025, outline: true });
    k.mesh(g, G.rbox(0.3, 0.07, 0.035, 0.012, 1), M.armorPrimary, [0, -0.12, 0.045], [0, 0, 0], { tier: 1 });
    k.mesh(g, G.rbox(0.06, 0.3, 0.04, 0.014, 1), M.edgeWear, [0, -0.3, 0.045], [0, 0, 0], { tier: 1 });
    addSwing(g, 0.35, sd * 0.35, 0.55, sd * 1.1 + 0.2, 0.2);
  }
  const gf = k.groupOf(body, [0, 1.0, 0.34], [-0.06, 0, 0]);
  k.plate(gf, [[-0.18, 0], [0.18, 0], [0.15, -0.4], [0, -0.5], [-0.15, -0.4]], 0.075, M.armorPrimary, [0, 0, 0], [0, 0, 0], { bevel: 0.025, seg: 2, outline: true });
  k.mesh(gf, G.rbox(0.05, 0.3, 0.04, 0.012, 1), M.armorSecondary, [0, -0.24, 0.045], [0, 0, 0], { tier: 1 });
  k.mesh(gf, G.rbox(0.16, 0.045, 0.03, 0.01, 1), M.energy, [0, -0.12, 0.05], [0, 0, 0], { shadow: false, tier: 1 });
  addSwing(gf, 0.5, 0, 0.5, 0.1, 0.22);
  const gb = k.groupOf(body, [0, 1.0, -0.36], [0.12, 0, 0]);
  k.plate(gb, [[-0.32, 0], [0.32, 0], [0.26, -0.36], [-0.26, -0.36]], 0.08, M.armorPrimary, [0, 0, 0], [0, 0, 0], { bevel: 0.028, seg: 2, outline: true });
  k.mesh(gb, G.rbox(0.36, 0.06, 0.035, 0.012, 1), M.hazard, [0, -0.14, -0.05], [0, 0, 0], { tier: 1 });
  addSwing(gb, 0.6, 0.08, 0.55, 0.5, 0.24);
}
