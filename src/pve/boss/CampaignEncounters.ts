/**
 * CampaignEncounters：Act 1–4 主 Boss、全 7 机腐蚀残影精英 & Risk 6 真 Boss「天枢·原初玄铁」遭遇管理器（S26 + S27）。
 */
import * as THREE from 'three';
import { Battle, type Fighter } from '../../battle';
import { Rng } from '../../sim/Rng';
import { PVE_RISKS } from '../Pve';
import { ALL_BOSS_DEFS, type BossDef, type BossId, type BossMoveDef } from './BossDefs';
import { BossBrain, type BossBrainContext, type BossStepOutput } from './BossBrain';
import type { ColorblindPreset } from './BossTelegraph';
import { applyCorruptedEliteMaterial, attachZhenyueBossProps } from './Act1Encounter';
import { armorMaps, getSharedTrimMaps, metalMaps } from '../../art/mechs/MechTextures';
import { applyFresnel, createOutlineMesh, createRimUniforms } from '../../art/mechs/CharacterRim';

export const CAMPAIGN_BOSS_ORDER: readonly BossId[] = [
  'zhenyue_remnant',
  'corrupted_cannon',
  'yuantong_deep',
  'corrupted_dash',
  'lingshu_phantom',
  'corrupted_falcon',
  'taixu_colossus',
  'corrupted_wolf',
  'primordial_xuantie',
];

export const CORRUPTED_ELITE_POOL: readonly BossId[] = [
  'corrupted_blade',
  'corrupted_cannon',
  'corrupted_tank',
  'corrupted_dash',
  'corrupted_falcon',
  'corrupted_anvil',
  'corrupted_wolf',
];

const campaignBossRim = createRimUniforms(1, 0.52);

function makeCampaignBossMat(key: string, hex: number, chip: number, seed: number, rough = 0.4, metal = 0.72): THREE.MeshStandardMaterial {
  const m = armorMaps(key, hex, chip, seed, 'plate', { rMax: rough + 0.12, rMin: Math.max(0.18, rough - 0.1), mMax: metal, mMin: Math.max(0.32, metal - 0.16) });
  const trim = getSharedTrimMaps();
  const mat = new THREE.MeshStandardMaterial({
    name: `boss:${key}`,
    map: m.map,
    normalMap: trim?.normalMap ?? m.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    aoMap: trim?.ormMap ?? m.orm,
    aoMapIntensity: 0.9,
    roughnessMap: trim?.ormMap ?? m.orm,
    metalnessMap: trim?.ormMap ?? m.orm,
    roughness: rough,
    metalness: metal,
  });
  applyFresnel(mat, campaignBossRim);
  return mat;
}

function makeCampaignBossMetal(key: string, hex: number, chip: number, seed: number): THREE.MeshStandardMaterial {
  const m = metalMaps(key, hex, seed, { rMax: 0.34, rMin: 0.16, mMax: 0.92, mMin: 0.78, brush: 'v', scratches: 16, chip });
  const trim = getSharedTrimMaps();
  const mat = new THREE.MeshStandardMaterial({
    name: `boss:${key}`,
    map: m.map,
    ...(trim ? { normalMap: trim.normalMap, normalScale: new THREE.Vector2(0.55, 0.55) } : {}),
    aoMap: trim?.ormMap ?? m.orm,
    aoMapIntensity: 0.9,
    roughnessMap: trim?.ormMap ?? m.orm,
    metalnessMap: trim?.ormMap ?? m.orm,
    roughness: 0.28,
    metalness: 0.9,
  });
  applyFresnel(mat, campaignBossRim);
  return mat;
}

function bossPart(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  if (outline) mesh.add(createOutlineMesh(mesh, 1));
  parent.add(mesh);
  return mesh;
}

function attachBossVisualVariant(bossId: BossId, rigGroup: THREE.Object3D): void {
  if (bossId === 'zhenyue_remnant') {
    attachZhenyueBossProps(rigGroup);
    return;
  }
  if (bossId.startsWith('corrupted_')) {
    applyCorruptedEliteMaterial(rigGroup, bossId);
    return;
  }
  if (rigGroup.getObjectByName(`boss_props_${bossId}`)) return;
  const g = new THREE.Group();
  g.name = `boss_props_${bossId}`;

  if (bossId === 'yuantong_deep') {
    // Abyssal Diver: hydro-turbine pods + bathysphere crest + sonar fins
    const hull = makeCampaignBossMat('yuantong:hull', 0x1a384c, 0x7fdcff, 501, 0.36, 0.78);
    const steel = makeCampaignBossMetal('yuantong:steel', 0x628099, 0xd8fbff, 503);
    const glow = new THREE.MeshStandardMaterial({ name: 'yuantong:energy_core', color: 0x24d8ff, emissive: new THREE.Color(0x24d8ff), emissiveIntensity: 1.7 });
    for (const side of [-1, 1]) {
      bossPart(g, new THREE.CylinderGeometry(0.24, 0.28, 0.62, 12), hull, side * 0.88, 1.82, -0.14, Math.PI / 2.2, 0, side * 0.16, true);
      bossPart(g, new THREE.TorusGeometry(0.22, 0.035, 6, 14), glow, side * 0.88, 1.9, -0.44, 0, 0, 0, false);
    }
    bossPart(g, new THREE.CylinderGeometry(0.18, 0.28, 0.26, 10), hull, 0, 2.22, 0, 0, 0, 0, true);
    bossPart(g, new THREE.BoxGeometry(0.32, 0.06, 0.16), glow, 0, 2.16, 0.2, 0, 0, 0, false);
    for (let i = -1; i <= 1; i++) {
      bossPart(g, new THREE.BoxGeometry(0.06, 0.64, 0.34), steel, i * 0.24, 1.72, -0.52, -0.35, 0, i * 0.22, true);
    }
  } else if (bossId === 'lingshu_phantom') {
    // Cyber Illusionist: 4 swept holographic prism wing-blades + crown optic array
    const armor = makeCampaignBossMat('lingshu:armor', 0x2e1a4a, 0xe8b4ff, 521, 0.3, 0.82);
    const glow = new THREE.MeshStandardMaterial({ name: 'lingshu:energy_core', color: 0xd64dff, emissive: new THREE.Color(0xd64dff), emissiveIntensity: 1.85 });
    for (const side of [-1, 1]) {
      bossPart(g, new THREE.BoxGeometry(0.08, 1.15, 0.28), armor, side * 0.72, 1.92, -0.36, 0.25, side * 0.2, -side * 0.65, true);
      bossPart(g, new THREE.BoxGeometry(0.04, 0.95, 0.12), glow, side * 0.76, 1.92, -0.38, 0.25, side * 0.2, -side * 0.65, false);
      bossPart(g, new THREE.BoxGeometry(0.07, 0.78, 0.22), armor, side * 0.62, 1.38, -0.4, 0.35, side * 0.15, -side * 0.92, true);
    }
    bossPart(g, new THREE.OctahedronGeometry(0.16, 0), glow, 0, 2.38, -0.05, 0, 0, 0, false);
    bossPart(g, new THREE.TorusGeometry(0.56, 0.032, 6, 16), glow, 0, 2.02, -0.32, 0.25, 0, 0, false);
  } else if (bossId === 'taixu_colossus') {
    // Molten Colossus: twin shoulder furnace cannon stacks + magma chest cage + spiked war-crown
    const obsidian = makeCampaignBossMat('taixu:obsidian', 0x2e1e1a, 0xffaa66, 541, 0.44, 0.76);
    const bronze = makeCampaignBossMetal('taixu:bronze', 0xb86624, 0xffe4a8, 543);
    const magma = new THREE.MeshStandardMaterial({ name: 'taixu:energy_core', color: 0xff5a22, emissive: new THREE.Color(0xff4a18), emissiveIntensity: 1.9 });
    for (const side of [-1, 1]) {
      bossPart(g, new THREE.CylinderGeometry(0.22, 0.3, 0.72, 10), obsidian, side * 0.84, 1.98, -0.08, -0.22, 0, -side * 0.18, true);
      bossPart(g, new THREE.CylinderGeometry(0.14, 0.16, 0.24, 10), magma, side * 0.89, 2.3, -0.16, -0.22, 0, -side * 0.18, false);
      bossPart(g, new THREE.ConeGeometry(0.09, 0.44, 6), bronze, side * 0.32, 2.32, 0.05, 0.18, 0, -side * 0.46, true);
    }
    bossPart(g, new THREE.TorusGeometry(0.32, 0.055, 6, 16), magma, 0, 1.56, 0.28, 0, 0, 0, false);
    bossPart(g, new THREE.TorusGeometry(0.86, 0.045, 6, 18), bronze, 0, 1.95, -0.35, 0.2, 0, 0, true);
  } else {
    // Primordial Xuantie (Risk 6 True Boss): 3 concentric armillary bronze astrolabe rings + orbiting celestial blades
    const gold = makeCampaignBossMetal('primordial:gold', 0xeab554, 0xfff8d8, 561);
    const steel = makeCampaignBossMat('primordial:steel', 0x202638, 0x8fe8ff, 563, 0.3, 0.86);
    const astral = new THREE.MeshStandardMaterial({ name: 'primordial:energy_core', color: 0xffe49e, emissive: new THREE.Color(0xf6cf65), emissiveIntensity: 1.95 });
    bossPart(g, new THREE.TorusGeometry(0.96, 0.042, 8, 22), gold, 0, 1.95, -0.28, 0.12, 0.2, 0, true);
    bossPart(g, new THREE.TorusGeometry(1.32, 0.036, 8, 24), astral, 0, 1.9, -0.32, 0.55, -0.3, 0.2, false);
    bossPart(g, new THREE.TorusGeometry(1.62, 0.028, 6, 24), steel, 0, 1.88, -0.36, -0.4, 0.45, 0, true);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      bossPart(g, new THREE.BoxGeometry(0.06, 0.68, 0.12), gold, Math.cos(a) * 1.18, 1.92 + Math.sin(a) * 0.96, -0.34, 0, 0, a + Math.PI / 2, true);
    }
  }
  rigGroup.add(g);
}

export interface CampaignBossMechanics {
  brazierZonesActive: boolean;
  lowPressureActive: boolean;
  mirrorCloneActive: boolean;
  furnaceOverloadActive: boolean;
  armillaryEclipseActive: boolean;
  stellarConvergenceActive: boolean;
  breakablePillarsRemaining: number;
  triggeredEvents: string[];
}

export interface CampaignBossHandle {
  bossId: BossId;
  boss: Fighter;
  brain: BossBrain;
  mechanics: CampaignBossMechanics;
  step(dt: number): BossStepOutput;
  notifyParried(): boolean;
  damagePillar(count?: number): number;
}

export function spawnCampaignBoss(
  battle: Battle,
  bossId: BossId,
  risk = 0,
  opts: { hpScale?: number; postureScale?: number; colorblind?: ColorblindPreset } = {},
): CampaignBossHandle {
  const def: BossDef = ALL_BOSS_DEFS[bossId];
  const rDef = PVE_RISKS[Math.max(0, Math.min(PVE_RISKS.length - 1, risk))];
  const hpScale = opts.hpScale ?? 1;
  const postureScale = opts.postureScale ?? 1;

  const boss = battle.actors[1];
  boss.team = 1;
  boss.role = 'boss';
  boss.boss = !def.isElite;
  boss.elite = !!def.isElite;
  boss.maxHp = Math.round(def.maxHp * rDef.hpMul * hpScale);
  boss.hp = boss.maxHp;
  boss.dmgMul = rDef.dmgMul;
  boss.rig.group.scale.setScalar(def.scale);
  boss.radius = boss.def.radius * def.scale * 0.92;
  attachBossVisualVariant(bossId, boss.rig.group);

  const brain = new BossBrain(
    def,
    new Rng(((battle.seed ^ Math.imul(bossId.length + 1, 0x517cc1b7)) >>> 0) || 1),
    opts.colorblind ?? 'standard',
    postureScale,
  );

  const mechanics: CampaignBossMechanics = {
    brazierZonesActive: false,
    lowPressureActive: false,
    mirrorCloneActive: false,
    furnaceOverloadActive: false,
    armillaryEclipseActive: false,
    stellarConvergenceActive: false,
    breakablePillarsRemaining: bossId === 'taixu_colossus' ? 4 : 0,
    triggeredEvents: [],
  };

  let hazardTick = 0;
  let lockedYaw: number | undefined;

  const applyEventFlag = (ev: string): void => {
    if (!mechanics.triggeredEvents.includes(ev)) mechanics.triggeredEvents.push(ev);
    if (ev === 'dojo_ignite_braziers') mechanics.brazierZonesActive = true;
    else if (ev === 'deepsea_low_pressure') mechanics.lowPressureActive = true;
    else if (ev === 'cyber_mirror_clones') mechanics.mirrorCloneActive = true;
    else if (ev === 'lava_furnace_overload') mechanics.furnaceOverloadActive = true;
    else if (ev === 'armillary_eclipse') mechanics.armillaryEclipseActive = true;
    else if (ev === 'stellar_convergence') mechanics.stellarConvergenceActive = true;
  };

  const executeBossMove = (move: BossMoveDef, strikeYaw?: number): void => {
    if (brain.incomingDamageMultiplier() > 1) return;
    const outcomes = battle.applyBossStrike(boss, move, 1, strikeYaw);
    if (outcomes.includes('parried')) {
      brain.onParried(move);
    }
  };

  return {
    bossId,
    boss,
    brain,
    mechanics,
    notifyParried(): boolean {
      return brain.onParried(brain.currentMove);
    },
    damagePillar(count = 1): number {
      mechanics.breakablePillarsRemaining = Math.max(0, mechanics.breakablePillarsRemaining - count);
      return mechanics.breakablePillarsRemaining;
    },
    step(dt: number): BossStepOutput {
      if (!boss.alive || boss.hp <= 0) {
        boss.alive = false;
        lockedYaw = undefined;
        return {
          state: 'staggered',
          activeMove: null,
          telegraph: null,
          strikeTriggered: false,
          aimLocked: false,
          phaseChangedTo: null,
          arenaEvent: null,
          staggerRemaining: 0,
          incomingDamageMul: 1,
        };
      }
      const target = battle.enemiesOf(boss)[0];
      const ctx: BossBrainContext | undefined = target
        ? {
            dist: Math.hypot(target.x - boss.x, target.z - boss.z),
            targetAirborne: !target.grounded,
            targetGuarding: target.guard,
            hasLos: true,
          }
        : undefined;
      const hpRatio = boss.hp / Math.max(1, boss.maxHp);
      const out = brain.step(dt, hpRatio, ctx);
      if (out.state === 'windup') {
        if (!out.aimLocked && target) {
          boss.yaw = Math.atan2(target.x - boss.x, target.z - boss.z);
          lockedYaw = boss.yaw;
        }
      } else if (out.state !== 'active') {
        lockedYaw = undefined;
      }
      if (out.arenaEvent) applyEventFlag(out.arenaEvent);
      // Also ensure any skipped intermediate phase threshold sets its arena flag cleanly
      for (const ph of def.phases) {
        if (hpRatio <= ph.hpThreshold && ph.arenaEvent) {
          applyEventFlag(ph.arenaEvent);
        }
      }
      if (out.strikeTriggered && out.activeMove) {
        executeBossMove(out.activeMove, lockedYaw);
      }
      if (
        mechanics.brazierZonesActive ||
        mechanics.lowPressureActive ||
        mechanics.furnaceOverloadActive ||
        mechanics.stellarConvergenceActive
      ) {
        hazardTick += dt;
        if (hazardTick >= 0.85) {
          hazardTick -= 0.85;
          for (const p of battle.enemiesOf(boss)) {
            if (p.grounded && p.y <= 0.35 && Math.hypot(p.x, p.z) > 4.0) {
              p.hp = Math.max(1, p.hp - 5);
            }
          }
        }
      }
      return out;
    },
  };
}
