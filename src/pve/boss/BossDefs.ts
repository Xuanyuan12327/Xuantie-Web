/**
 * BossDefs：1.0 全量 Boss 招式、阶段切换与处决韧性定义（S14 + S26 + S27）。
 * 包含 4 幕守关主 Boss + 7 机残影精英 + Risk 6 隐藏 3 阶段真 Boss「天枢·原初玄铁」。
 */
import type { MechId } from '../../config';

export type BossId =
  | 'zhenyue_remnant'
  | 'yuantong_deep'
  | 'lingshu_phantom'
  | 'taixu_colossus'
  | 'corrupted_blade'
  | 'corrupted_cannon'
  | 'corrupted_tank'
  | 'corrupted_dash'
  | 'corrupted_falcon'
  | 'corrupted_anvil'
  | 'corrupted_wolf'
  | 'primordial_xuantie';

export type BossMoveKind = 'parryable' | 'unblockable' | 'zone';

export interface BossMoveDef {
  id: string;
  name: string;
  kind: BossMoveKind;
  windup: number;
  active: number;
  recovery: number;
  /** Explicit punish window in [0.8, 1.5] seconds after heavy/unblockable finishes. */
  punishWindow: number;
  damage: number;
  postureOnParry: number;
  range: number;
  arcDeg: number;
  radius: number;
  phaseMin?: number;
}

export interface BossPhaseDef {
  phase: number;
  hpThreshold: number; // 1.0 for phase 1, e.g. 0.60 for phase 2
  moveIds: string[];
  arenaEvent?: string;
}

export interface BossDef {
  id: BossId;
  name: string;
  title: string;
  baseMech: MechId;
  scale: number;
  maxHp: number;
  maxPosture: number;
  staggerDur: number;
  staggerDmgMul: number;
  isElite?: boolean;
  phases: BossPhaseDef[];
  moves: Record<string, BossMoveDef>;
}

const CORRUPTED_BLADE_DEF: BossDef = {
  id: 'corrupted_blade',
  name: '腐蚀赤刃残影',
  title: '失控的先驱回响',
  baseMech: 'blade',
  scale: 1.15,
  maxHp: 580,
  maxPosture: 75,
  staggerDur: 3.5,
  staggerDmgMul: 1.5,
  isElite: true,
  phases: [
    {
      phase: 1,
      hpThreshold: 1.0,
      moveIds: ['cb_flash_cut', 'cb_crimson_lunge'],
    },
  ],
  moves: {
    cb_flash_cut: {
      id: 'cb_flash_cut',
      name: '蚀影双斩',
      kind: 'parryable',
      windup: 0.56,
      active: 0.2,
      recovery: 0.45,
      punishWindow: 0.9,
      damage: 20,
      postureOnParry: 38,
      range: 4.2,
      arcDeg: 165,
      radius: 2.0,
    },
    cb_crimson_lunge: {
      id: 'cb_crimson_lunge',
      name: '赤危·贯心突',
      kind: 'unblockable',
      windup: 0.78,
      active: 0.22,
      recovery: 0.62,
      punishWindow: 1.15,
      damage: 30,
      postureOnParry: 0,
      range: 6.5,
      arcDeg: 95,
      radius: 1.8,
    },
  },
};

function makeCorruptedElite(
  id: BossId,
  name: string,
  title: string,
  baseMech: MechId,
  maxHp: number,
  maxPosture: number,
  move1Name: string,
  move2Name: string,
): BossDef {
  return {
    id,
    name,
    title,
    baseMech,
    scale: 1.18,
    maxHp,
    maxPosture,
    staggerDur: 3.5,
    staggerDmgMul: 1.5,
    isElite: true,
    phases: [{ phase: 1, hpThreshold: 1.0, moveIds: [`${id}_m1`, `${id}_m2`] }],
    moves: {
      [`${id}_m1`]: {
        id: `${id}_m1`,
        name: move1Name,
        kind: 'parryable',
        windup: 0.62,
        active: 0.22,
        recovery: 0.48,
        punishWindow: 0.95,
        damage: 22,
        postureOnParry: 38,
        range: 5.2,
        arcDeg: 160,
        radius: 2.2,
      },
      [`${id}_m2`]: {
        id: `${id}_m2`,
        name: move2Name,
        kind: 'unblockable',
        windup: 0.84,
        active: 0.24,
        recovery: 0.6,
        punishWindow: 1.2,
        damage: 32,
        postureOnParry: 0,
        range: 7.2,
        arcDeg: 105,
        radius: 2.1,
      },
    },
  };
}

const ZHENYUE_DEF: BossDef = {
  id: 'zhenyue_remnant',
  name: '镇岳·残剑',
  title: '山门试剑宗师机甲',
  baseMech: 'tank',
  scale: 1.35,
  maxHp: 1150,
  maxPosture: 100,
  staggerDur: 3.5,
  staggerDmgMul: 1.5,
  phases: [
    {
      phase: 1,
      hpThreshold: 1.0,
      moveIds: ['zen_twin_slash', 'zen_delay_cleave', 'zen_crimson_iai'],
    },
    {
      phase: 2,
      hpThreshold: 0.6,
      moveIds: ['zen_twin_slash', 'zen_delay_cleave', 'zen_crimson_iai', 'zen_earth_ring'],
      arenaEvent: 'dojo_ignite_braziers',
    },
  ],
  moves: {
    zen_twin_slash: {
      id: 'zen_twin_slash',
      name: '二连断岳斩',
      kind: 'parryable',
      windup: 0.68,
      active: 0.24,
      recovery: 0.42,
      punishWindow: 0.85,
      damage: 24,
      postureOnParry: 34,
      range: 4.6,
      arcDeg: 170,
      radius: 2.2,
    },
    zen_delay_cleave: {
      id: 'zen_delay_cleave',
      name: '慢刀三段·坠岳',
      kind: 'parryable',
      windup: 1.08,
      active: 0.28,
      recovery: 0.55,
      punishWindow: 1.15,
      damage: 34,
      postureOnParry: 46,
      range: 5.2,
      arcDeg: 200,
      radius: 2.8,
    },
    zen_crimson_iai: {
      id: 'zen_crimson_iai',
      name: '赤危·碎星居合',
      kind: 'unblockable',
      windup: 0.92,
      active: 0.25,
      recovery: 0.65,
      punishWindow: 1.4,
      damage: 42,
      postureOnParry: 0,
      range: 7.5,
      arcDeg: 110,
      radius: 2.4,
    },
    zen_earth_ring: {
      id: 'zen_earth_ring',
      name: '焚台震地波',
      kind: 'zone',
      windup: 1.15,
      active: 0.3,
      recovery: 0.7,
      punishWindow: 1.25,
      damage: 32,
      postureOnParry: 0,
      range: 6.0,
      arcDeg: 360,
      radius: 5.4,
      phaseMin: 2,
    },
  },
};

export const ACT1_BOSS_DEFS: Record<'zhenyue_remnant' | 'corrupted_blade', BossDef> = {
  zhenyue_remnant: ZHENYUE_DEF,
  corrupted_blade: CORRUPTED_BLADE_DEF,
};

export const ALL_BOSS_DEFS: Record<BossId, BossDef> = {
  zhenyue_remnant: ZHENYUE_DEF,
  yuantong_deep: {
    id: 'yuantong_deep',
    name: '渊瞳·重潜',
    title: '深海监听重潜巨构',
    baseMech: 'cannon',
    scale: 1.38,
    maxHp: 1480,
    maxPosture: 120,
    staggerDur: 3.5,
    staggerDmgMul: 1.5,
    phases: [
      {
        phase: 1,
        hpThreshold: 1.0,
        moveIds: ['yt_sonar_sweep', 'yt_torpedo_salvo', 'yt_turbine_surge'],
      },
      {
        phase: 2,
        hpThreshold: 0.58,
        moveIds: ['yt_sonar_sweep', 'yt_torpedo_salvo', 'yt_turbine_surge', 'yt_abyss_minefield'],
        arenaEvent: 'deepsea_low_pressure',
      },
    ],
    moves: {
      yt_sonar_sweep: {
        id: 'yt_sonar_sweep',
        name: '声呐切裂波',
        kind: 'parryable',
        windup: 0.72,
        active: 0.25,
        recovery: 0.45,
        punishWindow: 0.9,
        damage: 26,
        postureOnParry: 40,
        range: 6.0,
        arcDeg: 180,
        radius: 2.5,
      },
      yt_torpedo_salvo: {
        id: 'yt_torpedo_salvo',
        name: '磁轨鱼雷齐射',
        kind: 'parryable',
        windup: 0.88,
        active: 0.3,
        recovery: 0.52,
        punishWindow: 1.1,
        damage: 32,
        postureOnParry: 45,
        range: 8.5,
        arcDeg: 130,
        radius: 2.8,
      },
      yt_turbine_surge: {
        id: 'yt_turbine_surge',
        name: '赤危·深海高压涡旋',
        kind: 'unblockable',
        windup: 0.98,
        active: 0.28,
        recovery: 0.65,
        punishWindow: 1.35,
        damage: 44,
        postureOnParry: 0,
        range: 6.5,
        arcDeg: 360,
        radius: 4.8,
      },
      yt_abyss_minefield: {
        id: 'yt_abyss_minefield',
        name: '深潜触雷阵',
        kind: 'zone',
        windup: 1.1,
        active: 0.32,
        recovery: 0.68,
        punishWindow: 1.25,
        damage: 36,
        postureOnParry: 0,
        range: 7.0,
        arcDeg: 360,
        radius: 5.8,
        phaseMin: 2,
      },
    },
  },
  lingshu_phantom: {
    id: 'lingshu_phantom',
    name: '灵枢·幻影',
    title: '赛博天台折跃刺客',
    baseMech: 'dash',
    scale: 1.28,
    maxHp: 1620,
    maxPosture: 115,
    staggerDur: 3.5,
    staggerDmgMul: 1.5,
    phases: [
      {
        phase: 1,
        hpThreshold: 1.0,
        moveIds: ['ls_blink_backstab', 'ls_neon_flurry', 'ls_rail_slice'],
      },
      {
        phase: 2,
        hpThreshold: 0.55,
        moveIds: ['ls_blink_backstab', 'ls_neon_flurry', 'ls_rail_slice', 'ls_laser_fence'],
        arenaEvent: 'cyber_mirror_clones',
      },
    ],
    moves: {
      ls_blink_backstab: {
        id: 'ls_blink_backstab',
        name: '瞬步背刺弹返刃',
        kind: 'parryable',
        windup: 0.64,
        active: 0.2,
        recovery: 0.45,
        punishWindow: 0.95,
        damage: 28,
        postureOnParry: 42,
        range: 6.2,
        arcDeg: 140,
        radius: 2.2,
      },
      ls_neon_flurry: {
        id: 'ls_neon_flurry',
        name: '霓虹残像四连闪',
        kind: 'parryable',
        windup: 0.85,
        active: 0.26,
        recovery: 0.52,
        punishWindow: 1.1,
        damage: 34,
        postureOnParry: 46,
        range: 5.5,
        arcDeg: 190,
        radius: 2.6,
      },
      ls_rail_slice: {
        id: 'ls_rail_slice',
        name: '赤危·光刃穿裂',
        kind: 'unblockable',
        windup: 0.9,
        active: 0.24,
        recovery: 0.62,
        punishWindow: 1.35,
        damage: 45,
        postureOnParry: 0,
        range: 8.5,
        arcDeg: 90,
        radius: 2.4,
      },
      ls_laser_fence: {
        id: 'ls_laser_fence',
        name: '激光矩阵封锁',
        kind: 'zone',
        windup: 1.05,
        active: 0.3,
        recovery: 0.66,
        punishWindow: 1.2,
        damage: 38,
        postureOnParry: 0,
        range: 7.5,
        arcDeg: 360,
        radius: 6.0,
        phaseMin: 2,
      },
    },
  },
  taixu_colossus: {
    id: 'taixu_colossus',
    name: '太虚·熔核巨像',
    title: '熔火炉心主宰机甲',
    baseMech: 'anvil',
    scale: 1.48,
    maxHp: 1950,
    maxPosture: 140,
    staggerDur: 3.5,
    staggerDmgMul: 1.5,
    phases: [
      {
        phase: 1,
        hpThreshold: 1.0,
        moveIds: ['tx_twin_hammer', 'tx_quake_wave', 'tx_furnace_grab'],
      },
      {
        phase: 2,
        hpThreshold: 0.52,
        moveIds: ['tx_twin_hammer', 'tx_quake_wave', 'tx_furnace_grab', 'tx_core_overload'],
        arenaEvent: 'lava_furnace_overload',
      },
    ],
    moves: {
      tx_twin_hammer: {
        id: 'tx_twin_hammer',
        name: '双锤陨落击',
        kind: 'parryable',
        windup: 0.78,
        active: 0.28,
        recovery: 0.52,
        punishWindow: 1.0,
        damage: 32,
        postureOnParry: 44,
        range: 5.4,
        arcDeg: 200,
        radius: 3.0,
      },
      tx_quake_wave: {
        id: 'tx_quake_wave',
        name: '熔岩震地环',
        kind: 'zone',
        windup: 1.05,
        active: 0.3,
        recovery: 0.65,
        punishWindow: 1.25,
        damage: 36,
        postureOnParry: 0,
        range: 7.0,
        arcDeg: 360,
        radius: 6.2,
      },
      tx_furnace_grab: {
        id: 'tx_furnace_grab',
        name: '赤危·碎柱冲撞',
        kind: 'unblockable',
        windup: 0.96,
        active: 0.26,
        recovery: 0.68,
        punishWindow: 1.45,
        damage: 48,
        postureOnParry: 0,
        range: 8.0,
        arcDeg: 110,
        radius: 2.8,
      },
      tx_core_overload: {
        id: 'tx_core_overload',
        name: '炼狱熔炉过载',
        kind: 'zone',
        windup: 1.2,
        active: 0.35,
        recovery: 0.75,
        punishWindow: 1.35,
        damage: 42,
        postureOnParry: 0,
        range: 8.0,
        arcDeg: 360,
        radius: 6.8,
        phaseMin: 2,
      },
    },
  },
  corrupted_blade: CORRUPTED_BLADE_DEF,
  corrupted_cannon: makeCorruptedElite('corrupted_cannon', '腐蚀雷炮残影', '过载磁轨回响', 'cannon', 640, 82, '脉冲连射', '赤危·聚能炮'),
  corrupted_tank: makeCorruptedElite('corrupted_tank', '腐蚀铁壁残影', '焦土盾卫回响', 'tank', 740, 95, '重盾连击', '赤危·裂地冲锋'),
  corrupted_dash: makeCorruptedElite('corrupted_dash', '腐蚀疾影残影', '虚空瞬刃回响', 'dash', 600, 75, '残影十字斩', '赤危·音速贯穿'),
  corrupted_falcon: makeCorruptedElite('corrupted_falcon', '腐蚀猎隼残影', '高空狙击回响', 'falcon', 620, 78, '长轨连点射', '赤危·天穹坠击'),
  corrupted_anvil: makeCorruptedElite('corrupted_anvil', '腐蚀炽砧残影', '失控熔锤回响', 'anvil', 760, 96, '八边震锤', '赤危·过热重砸'),
  corrupted_wolf: makeCorruptedElite('corrupted_wolf', '腐蚀荒狼残影', '狂化兽爪回响', 'wolf', 650, 80, '双爪狂扑', '赤危·嗜血撕咬'),
  primordial_xuantie: {
    id: 'primordial_xuantie',
    name: '天枢·原初玄铁',
    title: '星穹浑仪终焉真机',
    baseMech: 'tank',
    scale: 1.52,
    maxHp: 2250,
    maxPosture: 165,
    staggerDur: 3.5,
    staggerDmgMul: 1.5,
    phases: [
      {
        phase: 1,
        hpThreshold: 1.0,
        moveIds: ['px_astral_cleave', 'px_armillary_slash', 'px_star_collapse'],
      },
      {
        phase: 2,
        hpThreshold: 0.66,
        moveIds: ['px_astral_cleave', 'px_armillary_slash', 'px_star_collapse', 'px_eclipse_ring'],
        arenaEvent: 'armillary_eclipse',
      },
      {
        phase: 3,
        hpThreshold: 0.33,
        moveIds: ['px_armillary_slash', 'px_star_collapse', 'px_eclipse_ring', 'px_primordial_nova'],
        arenaEvent: 'stellar_convergence',
      },
    ],
    moves: {
      px_astral_cleave: {
        id: 'px_astral_cleave',
        name: '天枢星斩三连',
        kind: 'parryable',
        windup: 0.66,
        active: 0.24,
        recovery: 0.45,
        punishWindow: 0.9,
        damage: 34,
        postureOnParry: 42,
        range: 5.5,
        arcDeg: 185,
        radius: 2.8,
      },
      px_armillary_slash: {
        id: 'px_armillary_slash',
        name: '浑仪交错斩',
        kind: 'parryable',
        windup: 0.92,
        active: 0.26,
        recovery: 0.52,
        punishWindow: 1.1,
        damage: 38,
        postureOnParry: 48,
        range: 6.4,
        arcDeg: 210,
        radius: 3.2,
      },
      px_star_collapse: {
        id: 'px_star_collapse',
        name: '赤危·碎界星陨',
        kind: 'unblockable',
        windup: 0.95,
        active: 0.28,
        recovery: 0.65,
        punishWindow: 1.4,
        damage: 52,
        postureOnParry: 0,
        range: 8.5,
        arcDeg: 120,
        radius: 3.0,
      },
      px_eclipse_ring: {
        id: 'px_eclipse_ring',
        name: '日月蚀环震',
        kind: 'zone',
        windup: 1.05,
        active: 0.3,
        recovery: 0.65,
        punishWindow: 1.25,
        damage: 42,
        postureOnParry: 0,
        range: 7.5,
        arcDeg: 360,
        radius: 6.5,
        phaseMin: 2,
      },
      px_primordial_nova: {
        id: 'px_primordial_nova',
        name: '原初万象终焉波',
        kind: 'zone',
        windup: 1.15,
        active: 0.35,
        recovery: 0.72,
        punishWindow: 1.45,
        damage: 48,
        postureOnParry: 0,
        range: 8.5,
        arcDeg: 360,
        radius: 7.2,
        phaseMin: 3,
      },
    },
  },
};
