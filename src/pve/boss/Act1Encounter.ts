/**
 * Act1Encounter：Act 1 Boss「镇岳·残剑」与幕中精英「腐蚀赤刃残影」实战遭遇控制器（S18）。
 * - 镇岳基于重装骨架 1.35× 缩放 + 斗笠/披风/太刀挂件；
 * - 2 阶段切换（<=60% HP）引燃 Dojo 地火盆迫使玩家跃上高台立体作战；
 * - 弹反削韧清零触发 3.5s ×1.5 跪地处决；
 * - 支持波次内 3 种低模杂兵生成。
 */
import * as THREE from 'three';
import { Battle, type Fighter } from '../../battle';
import { Rng } from '../../sim/Rng';
import { PVE_RISKS } from '../Pve';
import { buildMinionMesh, type MinionKind } from '../../art/mechs/builders/Minions';
import { armorMaps, getSharedTrimMaps, metalMaps } from '../../art/mechs/MechTextures';
import { disposeArenaGroup } from '../../maps/shared/ArenaBuilder';
import { applyFresnel, createOutlineMesh, createRimUniforms } from '../../art/mechs/CharacterRim';
import { ACT1_BOSS_DEFS, type BossDef, type BossId, type BossMoveDef } from './BossDefs';
import { BossBrain, type BossBrainContext, type BossStepOutput } from './BossBrain';
import type { ColorblindPreset } from './BossTelegraph';

const bossRim = createRimUniforms(1, 0.52);

function makeBossPlateMat(key: string, hex: number, chip: number, seed: number, rough = 0.42, metal = 0.68): THREE.MeshStandardMaterial {
  const m = armorMaps(key, hex, chip, seed, 'plate', { rMax: rough + 0.12, rMin: Math.max(0.18, rough - 0.1), mMax: metal, mMin: Math.max(0.3, metal - 0.16) });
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
  applyFresnel(mat, bossRim);
  return mat;
}

function makeBossMetalMat(key: string, hex: number, chip: number, seed: number): THREE.MeshStandardMaterial {
  const m = metalMaps(key, hex, seed, { rMax: 0.34, rMin: 0.16, mMax: 0.92, mMin: 0.78, brush: 'v', scratches: 18, chip });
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
  applyFresnel(mat, bossRim);
  return mat;
}

function addOutlined(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  if (outline) mesh.add(createOutlineMesh(mesh, 1));
  parent.add(mesh);
  return mesh;
}

export function attachZhenyueBossProps(rigGroup: THREE.Object3D): void {
  if (rigGroup.getObjectByName('boss_props_zhenyue')) return;
  const props = new THREE.Group();
  props.name = 'boss_props_zhenyue';

  const kasaMat = makeBossPlateMat('zhenyue:kasa', 0x202330, 0x9fa8bd, 311, 0.45, 0.65);
  const bronzeMat = makeBossPlateMat('zhenyue:bronze', 0xd69e42, 0xfff0c8, 313, 0.34, 0.84);
  const cloakMat = makeBossPlateMat('zhenyue:cloak', 0x521928, 0xb85c70, 317, 0.64, 0.32);
  cloakMat.side = THREE.DoubleSide;
  const bladeMat = makeBossMetalMat('zhenyue:odachi', 0xd8e2f0, 0xffffff, 319);
  const emberMat = new THREE.MeshStandardMaterial({
    name: 'zhenyue:energy_core', color: 0xff3d4d, emissive: new THREE.Color(0xff3d4d), emissiveIntensity: 1.55, roughness: 0.25,
  });

  // 1) Multi-tiered Ronin armored Kasa + 4 radial bronze ribs + crescent crest
  const hatGrp = new THREE.Group();
  hatGrp.position.set(0, 2.24, 0);
  addOutlined(hatGrp, new THREE.CylinderGeometry(0.24, 0.8, 0.24, 8), kasaMat, 0, 0, 0, 0, Math.PI / 8, 0, true);
  addOutlined(hatGrp, new THREE.CylinderGeometry(0.14, 0.3, 0.14, 8), kasaMat, 0, 0.14, 0, 0, Math.PI / 8, 0, true);
  addOutlined(hatGrp, new THREE.TorusGeometry(0.76, 0.028, 6, 16), bronzeMat, 0, -0.1, 0, Math.PI / 2, 0, 0, false);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    addOutlined(hatGrp, new THREE.BoxGeometry(0.05, 0.04, 0.62), bronzeMat, Math.sin(a) * 0.44, 0.02, Math.cos(a) * 0.44, a % Math.PI === 0 ? -0.34 : 0, a, a % Math.PI !== 0 ? 0.34 : 0, false);
  }
  // Forehead bronze & crimson crest
  addOutlined(hatGrp, new THREE.BoxGeometry(0.06, 0.3, 0.06), bronzeMat, -0.16, 0.08, 0.42, 0.2, 0, 0.45, true);
  addOutlined(hatGrp, new THREE.BoxGeometry(0.06, 0.3, 0.06), bronzeMat, 0.16, 0.08, 0.42, 0.2, 0, -0.45, true);
  addOutlined(hatGrp, new THREE.OctahedronGeometry(0.08, 0), emberMat, 0, 0.02, 0.48, 0, 0, 0, false);
  props.add(hatGrp);

  // 2) 5-panel articulated armored war-mantle on upper back
  for (let p = -2; p <= 2; p++) {
    const w = p === 0 ? 0.34 : 0.24;
    const h = p === 0 ? 1.48 : 1.32 - Math.abs(p) * 0.1;
    const x = p * 0.26;
    const z = -0.42 - (2 - Math.abs(p)) * 0.04;
    addOutlined(props, new THREE.BoxGeometry(w, h, 0.05), cloakMat, x, 1.24, z, 0.22, p * 0.12, p * 0.08, true);
    addOutlined(props, new THREE.BoxGeometry(w * 0.85, 0.08, 0.07), bronzeMat, x, 1.24 + h * 0.46, z - 0.02, 0.22, p * 0.12, p * 0.08, false);
  }

  // 3) Sculpted Odachi greatblade with bevel spine, crimson fuller, octagonal tsuba & pommel
  const sword = new THREE.Group();
  sword.position.set(0.62, 1.18, 0.56);
  sword.rotation.set(-0.22, 0.06, -0.08);
  addOutlined(sword, new THREE.BoxGeometry(0.06, 0.12, 2.25), bladeMat, 0, 0, 0.55, 0, 0, 0, true);
  addOutlined(sword, new THREE.BoxGeometry(0.07, 0.03, 2.05), emberMat, 0, -0.03, 0.55, 0, 0, 0, false);
  addOutlined(sword, new THREE.CylinderGeometry(0.14, 0.14, 0.04, 8), bronzeMat, 0, 0, -0.58, Math.PI / 2, 0, 0, true);
  addOutlined(sword, new THREE.CylinderGeometry(0.04, 0.04, 0.48, 8), kasaMat, 0, 0, -0.82, Math.PI / 2, 0, 0, true);
  addOutlined(sword, new THREE.OctahedronGeometry(0.065, 0), bronzeMat, 0, 0, -1.08, 0, 0, 0, false);
  props.add(sword);

  rigGroup.add(props);
}

interface EliteVisualStyle {
  glowHex: number;
  trimHex: number;
  horns: number;
}

const ELITE_STYLES: Record<string, EliteVisualStyle> = {
  corrupted_blade: { glowHex: 0xff2e63, trimHex: 0x9b2858, horns: 2 },
  corrupted_cannon: { glowHex: 0xff8c1a, trimHex: 0x8f4e18, horns: 2 },
  corrupted_tank: { glowHex: 0x3de8ff, trimHex: 0x1e5c8a, horns: 3 },
  corrupted_dash: { glowHex: 0xd64dff, trimHex: 0x62248a, horns: 4 },
  corrupted_falcon: { glowHex: 0x4dff9e, trimHex: 0x1e6b4a, horns: 2 },
  corrupted_anvil: { glowHex: 0xffd23f, trimHex: 0x8a481a, horns: 3 },
  corrupted_wolf: { glowHex: 0xff3838, trimHex: 0x7a1a28, horns: 4 },
};

export function applyCorruptedEliteMaterial(rigGroup: THREE.Object3D, bossId: BossId = 'corrupted_blade'): void {
  const style = ELITE_STYLES[bossId] ?? ELITE_STYLES.corrupted_blade;

  // Targeted corruption: preserve armor textures & joints, infuse energy/horn/trim slots cleanly
  const visited = new Set<THREE.Material>();
  rigGroup.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (visited.has(mat) || mat.side === THREE.BackSide) continue;
      visited.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || !std.emissive) continue;
      const name = std.name || '';
      if (name.endsWith(':energy_core') || name.endsWith(':energy_core_hot')) {
        std.emissive.setHex(style.glowHex);
        std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1.2, 1.8);
      } else if (name.endsWith(':horn_paint') || name.endsWith(':armor_secondary')) {
        std.emissive.setHex(style.trimHex);
        std.emissiveIntensity = 0.28;
      } else if (!name) {
        // Minimal fallback for unit-test rigs with unnamed materials
        std.emissive.setHex(style.glowHex);
        std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 0, 0.45);
      }
    }
  });

  // Attach sculpted corrupted crown/halo Crest (replaces plain recolor)
  const propName = `boss_props_${bossId}`;
  if (rigGroup.getObjectByName(propName)) return;
  const g = new THREE.Group();
  g.name = propName;
  const trimMat = makeBossPlateMat(`${bossId}:crown`, 0x1d1a28, style.trimHex, 401 + bossId.length, 0.36, 0.78);
  const glowMat = new THREE.MeshStandardMaterial({
    name: `${bossId}:energy_core`, color: style.glowHex, emissive: new THREE.Color(style.glowHex), emissiveIntensity: 1.75, roughness: 0.2,
  });

  // Fractured half-halo behind shoulder/head + asymmetric corrupted horns
  addOutlined(g, new THREE.TorusGeometry(0.62, 0.032, 6, 16, Math.PI * 1.25), glowMat, 0, 1.92, -0.3, 0.15, 0, -0.35, false);
  for (let i = 0; i < style.horns; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tier = Math.floor(i / 2);
    addOutlined(
      g,
      new THREE.ConeGeometry(0.055, 0.36 + tier * 0.08, 6),
      trimMat,
      side * (0.24 + tier * 0.12),
      2.18 + tier * 0.06,
      -0.06 * tier,
      -0.18,
      0,
      -side * (0.42 + tier * 0.18),
      true,
    );
  }
  rigGroup.add(g);
}

export interface Act1BossHandle {
  boss: Fighter;
  brain: BossBrain;
  brazierZonesActive: boolean;
  step(dt: number): BossStepOutput;
  notifyParried(): boolean;
}

export function spawnZhenyueBoss(
  battle: Battle,
  risk = 0,
  opts: { hpScale?: number; postureScale?: number; colorblind?: ColorblindPreset } = {},
): Act1BossHandle {
  const def: BossDef = ACT1_BOSS_DEFS.zhenyue_remnant;
  const rDef = PVE_RISKS[Math.max(0, Math.min(PVE_RISKS.length - 1, risk))];
  const hpScale = opts.hpScale ?? 1;
  const postureScale = opts.postureScale ?? 1;

  // Replace actor[1] cleanly with Zhenyue Boss configuration or spawn if preferred
  const boss = battle.actors[1];
  boss.team = 1;
  boss.role = 'boss';
  boss.boss = true;
  boss.elite = false;
  boss.maxHp = Math.round(def.maxHp * rDef.hpMul * hpScale);
  boss.hp = boss.maxHp;
  boss.dmgMul = rDef.dmgMul;
  boss.rig.group.scale.setScalar(def.scale);
  boss.radius = boss.def.radius * def.scale * 0.92;
  attachZhenyueBossProps(boss.rig.group);

  const brain = new BossBrain(
    def,
    new Rng(((battle.seed ^ 0x517cc1b7) >>> 0) || 1),
    opts.colorblind ?? 'standard',
    postureScale,
  );

  let brazierZonesActive = false;
  let brazierTimer = 0;
  let lockedYaw: number | undefined;

  const executeBossMove = (move: BossMoveDef, strikeYaw?: number): void => {
    if (brain.incomingDamageMultiplier() > 1) return;
    const outcomes = battle.applyBossStrike(boss, move, 1, strikeYaw);
    if (outcomes.includes('parried')) {
      brain.onParried(move);
    }
  };

  return {
    boss,
    brain,
    get brazierZonesActive() { return brazierZonesActive; },
    notifyParried(): boolean {
      return brain.onParried(brain.currentMove);
    },
    step(dt: number): BossStepOutput {
      if (!boss.alive) {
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
      if (out.arenaEvent === 'dojo_ignite_braziers') {
        brazierZonesActive = true;
        brazierTimer = 0;
      }
      if (out.strikeTriggered && out.activeMove) {
        executeBossMove(out.activeMove, lockedYaw);
      }
      if (brazierZonesActive) {
        brazierTimer += dt;
        if (brazierTimer >= 0.75) {
          brazierTimer -= 0.75;
          // Ground floor thermal hazard nudging players to use Dojo high platforms
          for (const p of battle.enemiesOf(boss)) {
            if (p.grounded && p.y <= 0.35 && Math.hypot(p.x, p.z) > 3.5) {
              p.hp = Math.max(1, p.hp - 6);
            }
          }
        }
      }
      return out;
    },
  };
}

export function spawnCorruptedBladeElite(battle: Battle, risk = 0): Fighter {
  const def = ACT1_BOSS_DEFS.corrupted_blade;
  const rDef = PVE_RISKS[Math.max(0, Math.min(PVE_RISKS.length - 1, risk))];
  const elite = battle.spawnActor({
    mech: 'blade',
    team: 1,
    role: 'boss',
    x: 4.5,
    z: 0,
    hpMul: (def.maxHp / 300) * rDef.hpMul,
    dmgMul: rDef.dmgMul,
    scale: def.scale,
    elite: true,
    boss: false,
  });
  applyCorruptedEliteMaterial(elite.rig.group);
  return elite;
}

export function spawnAct1MinionWave(
  battle: Battle,
  kinds: MinionKind[] = ['drone', 'turret', 'trooper'],
): { actors: Fighter[]; totalMinionTris: number } {
  const actors: Fighter[] = [];
  let totalMinionTris = 0;
  const bnd = battle.arena.bounds;
  const limX = bnd.type === 'circle' ? bnd.r * 0.65 : bnd.hw * 0.72;
  const limZ = bnd.type === 'circle' ? bnd.r * 0.65 : bnd.hd * 0.72;

  kinds.forEach((k, i) => {
    const meshBuild = buildMinionMesh(k);
    totalMinionTris += meshBuild.tris;
    const mech = k === 'drone' ? 'dash' : k === 'turret' || k === 'caster' ? 'cannon' : k === 'shield_heavy' ? 'tank' : 'blade';
    const spread = kinds.length <= 1 ? 0 : (i / (kinds.length - 1) - 0.5) * 1.35;
    const sx = Math.max(-limX, Math.min(limX, Math.cos(spread) * 6.5 + i * 1.6));
    const sz = Math.max(-limZ, Math.min(limZ, Math.sin(spread) * 6.2));
    const actor = battle.spawnActor({
      mech,
      team: 1,
      role: 'minion',
      minionKind: k,
      x: sx,
      z: sz,
      hpMul: 0.45,
      dmgMul: 0.65,
      scale: 0.85,
    });
    battle.fx.ring(sx, sz, 0xff5c5c, 0.4, 2.2, 0.35, 0.08);
    // Dispose the replaced placeholder hero rig meshes cleanly so GPU memory stays flat across waves
    for (const child of [...actor.rig.group.children]) {
      disposeArenaGroup(child);
    }
    actor.rig.group.clear();
    actor.rig.group.add(meshBuild.group);
    actors.push(actor);
  });
  return { actors, totalMinionTris };
}
