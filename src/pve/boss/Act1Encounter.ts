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
import { ACT1_BOSS_DEFS, type BossDef, type BossMoveDef } from './BossDefs';
import { BossBrain, type BossStepOutput } from './BossBrain';
import type { ColorblindPreset } from './BossTelegraph';

export function attachZhenyueBossProps(rigGroup: THREE.Object3D): void {
  if (rigGroup.getObjectByName('boss_props_zhenyue')) return;
  const props = new THREE.Group();
  props.name = 'boss_props_zhenyue';

  const hatMat = new THREE.MeshStandardMaterial({ color: 0x1c1e26, metalness: 0.55, roughness: 0.45 });
  const trimMat = new THREE.MeshBasicMaterial({ color: 0xe6b85c });
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.34, 16), hatMat);
  hat.position.set(0, 2.28, 0);
  const hatRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.025, 8, 24), trimMat);
  hatRing.rotation.x = Math.PI / 2;
  hatRing.position.set(0, 2.13, 0);

  const cloakMat = new THREE.MeshStandardMaterial({ color: 0x3b1822, metalness: 0.3, roughness: 0.7, side: THREE.DoubleSide });
  const cloak = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.45), cloakMat);
  cloak.position.set(0, 1.25, -0.44);
  cloak.rotation.x = 0.22;

  const odachiMat = new THREE.MeshStandardMaterial({ color: 0xdbe6ff, metalness: 0.9, roughness: 0.2 });
  const odachi = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 2.35), odachiMat);
  odachi.position.set(0.55, 1.15, 0.65);

  props.add(hat, hatRing, cloak, odachi);
  rigGroup.add(props);
}

export function applyCorruptedEliteMaterial(rigGroup: THREE.Object3D): void {
  rigGroup.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.emissive) {
        std.emissive.setHex(0x8a2be2);
        std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 0, 0.45);
      }
    }
  });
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

  const executeBossMove = (move: BossMoveDef): void => {
    if (brain.incomingDamageMultiplier() > 1) return;
    const outcomes = battle.applyBossStrike(boss, move, 1);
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
        return {
          state: 'staggered',
          activeMove: null,
          telegraph: null,
          strikeTriggered: false,
          phaseChangedTo: null,
          arenaEvent: null,
          staggerRemaining: 0,
          incomingDamageMul: 1,
        };
      }
      const hpRatio = boss.hp / Math.max(1, boss.maxHp);
      const out = brain.step(dt, hpRatio);
      if (out.arenaEvent === 'dojo_ignite_braziers') {
        brazierZonesActive = true;
        brazierTimer = 0;
      }
      if (out.strikeTriggered && out.activeMove) {
        executeBossMove(out.activeMove);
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
  kinds.forEach((k, i) => {
    const meshBuild = buildMinionMesh(k);
    totalMinionTris += meshBuild.tris;
    const mech = k === 'drone' ? 'dash' : k === 'turret' ? 'cannon' : 'blade';
    const actor = battle.spawnActor({
      mech,
      team: 1,
      role: 'minion',
      x: 4 + i * 2.2,
      z: (i - 1) * 2.5,
      hpMul: 0.45,
      dmgMul: 0.65,
      scale: 0.85,
    });
    // Minions render with their dedicated 3k–6k low-poly mesh instead of a duplicate 20k+ hero rig
    actor.rig.group.clear();
    actor.rig.group.add(meshBuild.group);
    actors.push(actor);
  });
  return { actors, totalMinionTris };
}
