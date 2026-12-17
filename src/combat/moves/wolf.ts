import type { CancelRule, HitboxDef, MoveFrameData } from './types';

const melee = (offsetZ: number, radius: number, offsetY = 1.05): HitboxDef => ({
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

export const WOLF_MOVES: MoveFrameData[] = [
  {
    id: 'wolf.light.1', mechId: 'wolf', type: 'light', step: 1, action: 'light_1',
    startup: 5, active: [[5, 7]], recovery: 10,
    damage: 10, hitstun: 16, blockstun: 8, knockback: { x: 0, y: 0, z: 2.2 },
    hitboxes: [melee(1.1, 1.7, 1.0)],
    cancelWindows: [...hitRules('wolf.light.1', LIGHT_CANCELS), ...blockRules('wolf.light.1', LIGHT_CANCELS)],
    momentum: { forward: 0.9 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'wolf.light.2', mechId: 'wolf', type: 'light', step: 2, action: 'light_2',
    startup: 5, active: [[5, 7]], recovery: 10,
    damage: 10, hitstun: 16, blockstun: 8, knockback: { x: 0, y: 0, z: 2.2 },
    hitboxes: [melee(1.15, 1.75, 1.0)],
    cancelWindows: [...hitRules('wolf.light.2', LIGHT_CANCELS), ...blockRules('wolf.light.2', LIGHT_CANCELS)],
    momentum: { forward: 1.0 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'wolf.light.3', mechId: 'wolf', type: 'light', step: 3, action: 'light_3',
    startup: 5, active: [[5, 8]], recovery: 12,
    damage: 13, hitstun: 21, blockstun: 11, knockback: { x: 0, y: 0, z: 3.2 }, launch: 5,
    hitboxes: [melee(1.2, 1.85, 1.0)],
    cancelWindows: [...hitRules('wolf.light.3', LIGHT_CANCELS), ...blockRules('wolf.light.3', LIGHT_CANCELS)],
    momentum: { forward: 1.3 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'wolf.heavy', mechId: 'wolf', type: 'heavy', action: 'heavy_cleaver',
    startup: 12, active: [[12, 15]], recovery: 22,
    damage: 17, hitstun: 24, blockstun: 12, knockback: { x: 0, y: 0, z: 3.8 }, launch: 4.5,
    hitboxes: [melee(1.35, 1.95, 1.05)],
    cancelWindows: hitRules('wolf.heavy', ['dash', 'jump']),
    momentum: { forward: 1.8 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'wolf.skillQ', mechId: 'wolf', type: 'skillQ', action: 'skill_q_claw_flurry',
    startup: 8, active: [[8, 14]], recovery: 16,
    damage: 10, hitstun: 22, blockstun: 12, knockback: { x: 0, y: 0, z: 3.5 }, launch: 4,
    hitboxes: [melee(1.15, 1.85, 1.05), aoe(1.7, 0.4)],
    cancelWindows: [
      ...hitRules('wolf.skillQ', SKILL_CANCELS),
      ...blockRules('wolf.skillQ', SKILL_CANCELS),
      ...endRules('wolf.skillQ', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 300 },
    momentum: { forward: 10 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'wolf.skillE', mechId: 'wolf', type: 'skillE', action: 'skill_e_tail_sweep',
    startup: 9, active: [[9, 13]], recovery: 17,
    damage: 18, hitstun: 24, blockstun: 14, knockback: { x: 0, y: 0, z: 5.5 }, launch: 3.5,
    hitboxes: [aoe(2.8, 1.0)],
    cancelWindows: [
      ...hitRules('wolf.skillE', SKILL_CANCELS),
      ...blockRules('wolf.skillE', SKILL_CANCELS),
      ...endRules('wolf.skillE', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 420 },
    momentum: { forward: 1.5 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'wolf.skillR', mechId: 'wolf', type: 'skillR', action: 'skill_r_moon_hunt',
    startup: 18, active: [[18, 30]], recovery: 34,
    damage: 12, hitstun: 22, blockstun: 12, knockback: { x: 0, y: 0, z: 4 }, launch: 3,
    hitboxes: [aoe(2.2, 1.0)],
    cancelWindows: [],
    resourceCost: { energy: 25, cooldown: 1080 },
    momentum: { forward: 5, up: 1 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'wolf.grab', mechId: 'wolf', type: 'grab', action: 'grab',
    startup: 10, active: [[10, 14]], recovery: 20,
    damage: 11, hitstun: 22, blockstun: 0, knockback: { x: 0, y: 0, z: 3.5 },
    hitboxes: [{ kind: 'grab', offsetX: 0, offsetY: 1.05, offsetZ: 1.0, radius: 1.0 }],
    cancelWindows: [{ fromAction: 'wolf.grab', window: 'lateRecovery', toAction: 'dash' }],
    effects: ['melee_hit_light'],
  },
  {
    id: 'wolf.air', mechId: 'wolf', type: 'air', step: 1, action: 'air_slash',
    startup: 5, active: [[5, 7]], recovery: 12,
    damage: 10, hitstun: 17, blockstun: 9, knockback: { x: 0, y: 0, z: 2 }, launch: 3.5,
    hitboxes: [melee(1.05, 1.65, 0.9)],
    cancelWindows: [
      ...hitRules('wolf.air', ['jump', 'dash', 'skillQ', 'skillE']),
      ...blockRules('wolf.air', ['dash']),
    ],
    momentum: { forward: 0.7, up: 0.3 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'wolf.air.slam', mechId: 'wolf', type: 'air', step: 2, action: 'air_slam_dive',
    startup: 5, active: [[5, 11]], recovery: 16,
    damage: 10, hitstun: 22, blockstun: 11, knockback: { x: 0, y: 0, z: 4 },
    hitboxes: [
      { kind: 'slam', offsetX: 0, offsetY: -0.7, offsetZ: 0.3, radius: 1.2 },
      aoe(1.95, 0),
    ],
    cancelWindows: [],
    momentum: { forward: 1.0, up: -25 },
    effects: ['slam_shockwave', 'melee_hit_light', 'landing_dust'],
  },
  {
    id: 'wolf.dashAttack', mechId: 'wolf', type: 'dashAttack', action: 'dash_attack',
    startup: 4, active: [[4, 6]], recovery: 12,
    damage: 9, hitstun: 16, blockstun: 8, knockback: { x: 0, y: 0, z: 2 }, launch: 3,
    hitboxes: [melee(1.25, 1.8, 1.0)],
    cancelWindows: [...hitRules('wolf.dashAttack', ['next', 'jump']), ...blockRules('wolf.dashAttack', ['dash'])],
    momentum: { forward: 3.8 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_light'],
  },
];
