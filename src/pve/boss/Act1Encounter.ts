/**
 * Act1Encounter：Act 1 Boss「镇岳·残剑」与幕中精英「腐蚀赤刃残影」实战遭遇控制器（S18）。
 * - 独立镇岳模型与四组披风骨链随遭遇预载。
 * - 2 阶段切换（<=60% HP）引燃 Dojo 地火盆迫使玩家跃上高台立体作战；
 * - 弹反削韧清零触发 3.5s ×1.5 跪地处决；
 * - 支持五类兵种混编。
 */
import * as THREE from 'three';
import { Battle, type Fighter } from '../../battle';
import { Rng } from '../../sim/Rng';
import { PVE_RISKS } from '../Pve';
import { SENTRY_STYLE, type MinionKind } from '../../art/mechs/builders/Minions';
import { mountRegalia, finishPlate } from '../../art/mechs/FrameSkin';
import { MECH_SKIN_PRESETS } from '../../art/mechs/SkinPresets';
import { ACT1_BOSS_DEFS, type BossDef, type BossId, type BossMoveDef } from './BossDefs';
import { BossBrain, type BossBrainContext, type BossStepOutput } from './BossBrain';
import type { ColorblindPreset } from './BossTelegraph';

/** The campaign loads the dedicated body before spawning. Legacy slice runners
 * and devices that reject the asset retain a joint-mounted ceremonial crest. */
export function attachZhenyueBossProps(rigGroup: THREE.Object3D): void {
  if (rigGroup.userData.frame === 'zhenyue_remnant') return;
  const id = 'boss_props_zhenyue';
  if (rigGroup.getObjectByName(id)) return;
  mountRegalia(rigGroup, MECH_SKIN_PRESETS[0], 0);
  const crown = rigGroup.getObjectByName('regalia_' + MECH_SKIN_PRESETS[0].id);
  if (crown) crown.name = id;
}

export function syncBossAnimation(boss: Fighter, brain: BossBrain): void {
  const m = brain.currentMove;
  const t = brain.stateT;
  const {windup,cooldown} = boss.def.basic;
  if (brain.state === 'staggered') {
    boss.rig.encounterPose = {clip:'hurt',moveAmt:0,speed:0,stateT:Math.min(t,0.12),staggered:true};
  } else if (brain.state === 'phase_transition') {
    boss.rig.encounterPose = {clip:'skill',moveAmt:0,speed:0,stateT:t,castSkill:2};
  } else if (m && ['windup','active','recovery'].includes(brain.state)) {
    const elapsed = brain.state === 'windup' ? windup * t / Math.max(0.001,m.windup)
      : brain.state === 'active' ? windup + 0.04*t/Math.max(0.001,m.active)
        : windup + 0.04 + Math.max(0,cooldown-windup-0.04)*t/Math.max(0.001,m.recovery);
    boss.rig.encounterPose = {clip:'attack', stateT:elapsed, speed:0, moveAmt:0,
      combo:m.kind === 'parryable' ? 0 : m.kind === 'zone' ? 1 : 2, charging:brain.state==='windup'};
  } else boss.rig.encounterPose = null;
}

interface EliteVisualStyle {
  glowHex: number;
  trimHex: number;
}

const ELITE_STYLES: Record<string, EliteVisualStyle> = {
  corrupted_blade: { glowHex: 0xff2e63, trimHex: 0x9b2858 },
  corrupted_cannon: { glowHex: 0xff8c1a, trimHex: 0x8f4e18 },
  corrupted_tank: { glowHex: 0x3de8ff, trimHex: 0x1e5c8a },
  corrupted_dash: { glowHex: 0xd64dff, trimHex: 0x62248a },
  corrupted_falcon: { glowHex: 0x4dff9e, trimHex: 0x1e6b4a },
  corrupted_anvil: { glowHex: 0xffd23f, trimHex: 0x8a481a },
  corrupted_wolf: { glowHex: 0xff3838, trimHex: 0x7a1a28 },
};

export function applyCorruptedEliteMaterial(rigGroup: THREE.Object3D, bossId: BossId = 'corrupted_blade'): void {
  const style = ELITE_STYLES[bossId] ?? ELITE_STYLES.corrupted_blade;

  const index = MECH_SKIN_PRESETS.findIndex(p=>bossId === 'corrupted_' + p.mech);
  if (index < 0 || rigGroup.userData.elite === bossId) return;
  rigGroup.userData.elite = bossId;
  const enamel = { ...MECH_SKIN_PRESETS[index], id:bossId, primaryHex:style.trimHex, accentHex:style.glowHex, trailHex:style.glowHex };
  const visited = new Set<THREE.Material>();
  rigGroup.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (visited.has(m)) continue;
      visited.add(m);
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      if (m.name.includes(':energy_core')) {
        m.emissive.setHex(style.glowHex); m.emissiveIntensity=1.85;
      } else if (m.userData.bakedFrame && /:(armor_primary|armor_secondary|horn_paint)$/.test(m.name)) {
        finishPlate(m,enamel,index);
      } else if (!m.name || /:(armor_primary|armor_secondary)$/.test(m.name)) {
        m.emissive.setHex(style.trimHex); m.emissiveIntensity=0.36;
      }
    }
  });
  mountRegalia(rigGroup,enamel,index,true);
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
      syncBossAnimation(boss,brain);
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
    const mech = SENTRY_STYLE[k];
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
    totalMinionTris += actor.rig.stats.tris;
    actors.push(actor);
  });
  return { actors, totalMinionTris };
}
