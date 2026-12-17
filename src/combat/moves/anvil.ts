import type { CancelRule, HitboxDef, MoveFrameData } from './types';

const melee = (offsetZ: number, radius: number, offsetY = 1.1): HitboxDef => ({
  kind: 'melee', offsetX: 0, offsetY, offsetZ, radius,
});

const aoe = (radius: number, offsetY = 0.4): HitboxDef => ({
  kind: 'aoe', offsetX: 0, offsetY, offsetZ: 0, radius,
});

const hitRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onHit' as const, toAction, requiresHit: true }));

const blockRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onBlock' as const, toAction, requiresBlock: true }));

const endRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onEnd' as const, toAction }));

const LIGHT_CANCELS = ['next', 'dash', 'jump', 'skillQ', 'skillE', 'skillR'];
const SKILL_CANCELS = ['dash', 'jump'];

export const ANVIL_MOVES: MoveFrameData[] = [
  {
    id: 'anvil.light.1', mechId: 'anvil', type: 'light', step: 1, action: 'light_1',
    startup: 8, active: [[8, 10]], recovery: 15,
    damage: 18, hitstun: 22, blockstun: 12, knockback: { x: 0, y: 0, z: 5.5 },
    hitboxes: [melee(1.35, 2.0, 1.1)],
    cancelWindows: [...hitRules('anvil.light.1', LIGHT_CANCELS), ...blockRules('anvil.light.1', LIGHT_CANCELS)],
    momentum: { forward: 0.5 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'anvil.light.2', mechId: 'anvil', type: 'light', step: 2, action: 'light_2',
    startup: 8, active: [[8, 10]], recovery: 15,
    damage: 19, hitstun: 22, blockstun: 12, knockback: { x: 0, y: 0, z: 5.5 }, launch: 3.2,
    hitboxes: [melee(1.4, 2.05, 1.1)],
    cancelWindows: [...hitRules('anvil.light.2', LIGHT_CANCELS), ...blockRules('anvil.light.2', LIGHT_CANCELS)],
    momentum: { forward: 0.6 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'anvil.light.3', mechId: 'anvil', type: 'light', step: 3, action: 'light_3',
    startup: 8, active: [[8, 11]], recovery: 16,
    damage: 24, hitstun: 26, blockstun: 15, knockback: { x: 0, y: 0, z: 8.5 }, launch: 6,
    hitboxes: [melee(1.55, 2.25, 1.1)],
    cancelWindows: [...hitRules('anvil.light.3', LIGHT_CANCELS), ...blockRules('anvil.light.3', LIGHT_CANCELS)],
    momentum: { forward: 1.0 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'anvil.heavy', mechId: 'anvil', type: 'heavy', action: 'heavy_furnace_hammer',
    startup: 16, active: [[16, 20]], recovery: 28,
    damage: 30, hitstun: 30, blockstun: 18, knockback: { x: 0, y: 0, z: 9 }, launch: 5.5,
    hitboxes: [melee(1.8, 2.4, 1.1)],
    cancelWindows: hitRules('anvil.heavy', ['dash', 'jump']),
    momentum: { forward: 1.2 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'anvil.skillQ', mechId: 'anvil', type: 'skillQ', action: 'skill_q_octagon_smash',
    startup: 12, active: [[12, 17]], recovery: 22,
    damage: 28, hitstun: 30, blockstun: 22, knockback: { x: 0, y: 0, z: 11 }, launch: 5.5,
    hitboxes: [melee(1.6, 2.6, 1.1), aoe(3.4, 0.5)],
    cancelWindows: [
      ...hitRules('anvil.skillQ', SKILL_CANCELS),
      ...blockRules('anvil.skillQ', SKILL_CANCELS),
      ...endRules('anvil.skillQ', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 360 },
    momentum: { forward: 2.5 },
    effects: ['melee_swing_light', 'melee_hit_heavy', 'guard_break', 'slam_shockwave'],
  },
  {
    id: 'anvil.skillE', mechId: 'anvil', type: 'skillE', action: 'skill_e_hydraulic_ram',
    startup: 11, active: [[11, 16]], recovery: 20,
    damage: 21, hitstun: 28, blockstun: 16, knockback: { x: 0, y: 0, z: 9 }, launch: 3.5,
    hitboxes: [melee(1.2, 2.2, 1.1), aoe(1.7, 0.5)],
    cancelWindows: [
      ...hitRules('anvil.skillE', SKILL_CANCELS),
      ...blockRules('anvil.skillE', SKILL_CANCELS),
      ...endRules('anvil.skillE', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 480 },
    momentum: { forward: 14 },
    effects: ['dash_afterimage', 'melee_hit_heavy', 'landing_dust'],
  },
  {
    id: 'anvil.skillR', mechId: 'anvil', type: 'skillR', action: 'skill_r_final_hammer',
    startup: 24, active: [[24, 34]], recovery: 40,
    damage: 34, hitstun: 32, blockstun: 20, knockback: { x: 0, y: 0, z: 9 }, launch: 5,
    hitboxes: [
      { kind: 'slam', offsetX: 0, offsetY: -0.6, offsetZ: 0.4, radius: 1.6 },
      aoe(4.2, 0.3),
    ],
    cancelWindows: [],
    resourceCost: { energy: 25, cooldown: 1200 },
    momentum: { forward: 2.4, up: 6 },
    effects: ['slam_shockwave', 'melee_hit_heavy', 'landing_dust'],
  },
  {
    id: 'anvil.grab', mechId: 'anvil', type: 'grab', action: 'grab',
    startup: 14, active: [[14, 19]], recovery: 28,
    damage: 16, hitstun: 26, blockstun: 0, knockback: { x: 0, y: 0, z: 5 },
    hitboxes: [{ kind: 'grab', offsetX: 0, offsetY: 1.15, offsetZ: 1.1, radius: 1.2 }],
    cancelWindows: [{ fromAction: 'anvil.grab', window: 'lateRecovery', toAction: 'dash' }],
    effects: ['melee_hit_light'],
  },
  {
    id: 'anvil.air', mechId: 'anvil', type: 'air', step: 1, action: 'air_hammer',
    startup: 8, active: [[8, 11]], recovery: 15,
    damage: 17, hitstun: 24, blockstun: 12, knockback: { x: 0, y: 0, z: 4 }, launch: 3.5,
    hitboxes: [melee(1.3, 2.0, 0.95)],
    cancelWindows: [
      ...hitRules('anvil.air', ['jump', 'dash', 'skillQ', 'skillE']),
      ...blockRules('anvil.air', ['dash']),
    ],
    momentum: { forward: 0.4, up: 0.2 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'anvil.air.slam', mechId: 'anvil', type: 'air', step: 2, action: 'air_slam_dive',
    startup: 7, active: [[7, 15]], recovery: 20,
    damage: 17, hitstun: 26, blockstun: 14, knockback: { x: 0, y: 0, z: 7 },
    hitboxes: [
      { kind: 'slam', offsetX: 0, offsetY: -0.8, offsetZ: 0.4, radius: 1.5 },
      aoe(2.8, 0),
    ],
    cancelWindows: [],
    momentum: { forward: 0.6, up: -24 },
    effects: ['slam_shockwave', 'melee_hit_heavy', 'landing_dust'],
  },
  {
    id: 'anvil.dashAttack', mechId: 'anvil', type: 'dashAttack', action: 'dash_attack',
    startup: 7, active: [[7, 10]], recovery: 18,
    damage: 16, hitstun: 24, blockstun: 14, knockback: { x: 0, y: 0, z: 6.5 },
    hitboxes: [melee(1.5, 2.15, 1.1), aoe(1.6, 0.4)],
    cancelWindows: [...hitRules('anvil.dashAttack', ['next', 'jump']), ...blockRules('anvil.dashAttack', ['dash'])],
    momentum: { forward: 3.2 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_heavy'],
  },
];
