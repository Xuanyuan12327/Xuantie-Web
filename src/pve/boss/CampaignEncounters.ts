/**
 * CampaignEncounters：Act 1–4 主 Boss、全 7 机腐蚀残影精英 & Risk 6 真 Boss「天枢·原初玄铁」遭遇管理器（S26 + S27）。
 */
import * as THREE from 'three';
import { Battle, type Fighter } from '../../battle';
import { Rng } from '../../sim/Rng';
import { PVE_RISKS } from '../Pve';
import { ALL_BOSS_DEFS, type BossDef, type BossId, type BossMoveDef } from './BossDefs';
import { BossBrain, type BossStepOutput } from './BossBrain';
import type { ColorblindPreset } from './BossTelegraph';
import { applyCorruptedEliteMaterial, attachZhenyueBossProps } from './Act1Encounter';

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

function attachBossVisualVariant(bossId: BossId, rigGroup: THREE.Object3D): void {
  if (bossId === 'zhenyue_remnant') {
    attachZhenyueBossProps(rigGroup);
    return;
  }
  if (bossId.startsWith('corrupted_')) {
    applyCorruptedEliteMaterial(rigGroup);
    return;
  }
  if (rigGroup.getObjectByName(`boss_props_${bossId}`)) return;
  const g = new THREE.Group();
  g.name = `boss_props_${bossId}`;
  const accentHex =
    bossId === 'yuantong_deep'
      ? 0x24d8ff
      : bossId === 'lingshu_phantom'
        ? 0xd64dff
        : bossId === 'taixu_colossus'
          ? 0xff5a22
          : 0xf6cf65;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.045, 10, 28),
    new THREE.MeshBasicMaterial({ color: accentHex }),
  );
  halo.position.set(0, 2.05, -0.2);
  g.add(halo);
  if (bossId === 'primordial_xuantie') {
    const outer = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.05, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xffe49e }),
    );
    outer.position.set(0, 1.85, -0.25);
    outer.rotation.x = 0.45;
    g.add(outer);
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

  const applyEventFlag = (ev: string): void => {
    if (!mechanics.triggeredEvents.includes(ev)) mechanics.triggeredEvents.push(ev);
    if (ev === 'dojo_ignite_braziers') mechanics.brazierZonesActive = true;
    else if (ev === 'deepsea_low_pressure') mechanics.lowPressureActive = true;
    else if (ev === 'cyber_mirror_clones') mechanics.mirrorCloneActive = true;
    else if (ev === 'lava_furnace_overload') mechanics.furnaceOverloadActive = true;
    else if (ev === 'armillary_eclipse') mechanics.armillaryEclipseActive = true;
    else if (ev === 'stellar_convergence') mechanics.stellarConvergenceActive = true;
  };

  const executeBossMove = (move: BossMoveDef): void => {
    if (brain.incomingDamageMultiplier() > 1) return;
    const outcomes = battle.applyBossStrike(boss, move, 1);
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
      if (out.arenaEvent) applyEventFlag(out.arenaEvent);
      // Also ensure any skipped intermediate phase threshold sets its arena flag cleanly
      for (const ph of def.phases) {
        if (hpRatio <= ph.hpThreshold && ph.arenaEvent) {
          applyEventFlag(ph.arenaEvent);
        }
      }
      if (out.strikeTriggered && out.activeMove) {
        executeBossMove(out.activeMove);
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
