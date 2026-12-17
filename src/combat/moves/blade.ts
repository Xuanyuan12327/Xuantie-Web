import type { CancelRule, HitboxDef, MoveFrameData } from './types';

const melee = (offsetZ: number, radius: number, offsetY = 1.1): HitboxDef => ({
  kind: 'melee', offsetX: 0, offsetY, offsetZ, radius,
});

const hitRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onHit' as const, toAction, requiresHit: true }));

const blockRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onBlock' as const, toAction, requiresBlock: true }));

const endRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onEnd' as const, toAction }));

const LIGHT_CANCELS = ['next', 'dash', 'jump', 'skillQ', 'skillE', 'skillR'];
const SKILL_CANCELS = ['dash', 'jump'];

export const BLADE_MOVES: MoveFrameData[] = [
  {
    id: 'blade.light.1', mechId: 'blade', type: 'light', step: 1, action: 'light_1',
    startup: 5, active: [[5, 7]], recovery: 11,
    damage: 15, hitstun: 20, blockstun: 10, knockback: { x: 0, y: 0, z: 4.5 },
    hitboxes: [melee(1.4, 1.9)],
    cancelWindows: [...hitRules('blade.light.1', LIGHT_CANCELS), ...blockRules('blade.light.1', LIGHT_CANCELS)],
    momentum: { forward: 0.6 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'blade.light.2', mechId: 'blade', type: 'light', step: 2, action: 'light_2',
    startup: 5, active: [[5, 7]], recovery: 12,
    damage: 16, hitstun: 22, blockstun: 10, knockback: { x: 0, y: 0, z: 4.5 }, launch: 3.4,
    hitboxes: [melee(1.45, 1.95)],
    cancelWindows: [...hitRules('blade.light.2', LIGHT_CANCELS), ...blockRules('blade.light.2', LIGHT_CANCELS)],
    momentum: { forward: 0.7 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'blade.light.3', mechId: 'blade', type: 'light', step: 3, action: 'light_3',
    startup: 6, active: [[6, 9]], recovery: 15,
    damage: 21, hitstun: 26, blockstun: 14, knockback: { x: 0, y: 0, z: 6.5 }, launch: 7.8,
    hitboxes: [melee(1.6, 2.15)],
    cancelWindows: [...hitRules('blade.light.3', LIGHT_CANCELS), ...blockRules('blade.light.3', LIGHT_CANCELS)],
    momentum: { forward: 1.1 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'blade.heavy', mechId: 'blade', type: 'heavy', action: 'heavy',
    startup: 12, active: [[12, 15]], recovery: 24,
    damage: 24, hitstun: 28, blockstun: 15, knockback: { x: 0, y: 0, z: 5.5 }, launch: 5,
    hitboxes: [melee(1.8, 2.3)],
    cancelWindows: hitRules('blade.heavy', ['dash', 'jump']),
    momentum: { forward: 1.4 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'blade.skillQ', mechId: 'blade', type: 'skillQ', action: 'skill_q_crescent',
    startup: 10, active: [[10, 15]], recovery: 20,
    damage: 30, hitstun: 30, blockstun: 16, knockback: { x: 0, y: 0, z: 8 }, launch: 6.5,
    hitboxes: [melee(2.2, 2.6)],
    cancelWindows: [
      ...hitRules('blade.skillQ', SKILL_CANCELS),
      ...blockRules('blade.skillQ', SKILL_CANCELS),
      ...endRules('blade.skillQ', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 300 },
    momentum: { forward: 6, byFrame: [{ f: 10, forward: 3, up: 0 }, { f: 15, forward: 0, up: 0 }] },
    effects: ['melee_swing_light', 'melee_hit_heavy', 'dash_afterimage'],
  },
  {
    id: 'blade.skillE', mechId: 'blade', type: 'skillE', action: 'skill_e_swallow',
    startup: 9, active: [[9, 13]], recovery: 18,
    damage: 24, hitstun: 28, blockstun: 14, knockback: { x: 0, y: 0, z: 4 }, launch: 5.5,
    hitboxes: [melee(1.0, 2.5)],
    cancelWindows: [
      ...hitRules('blade.skillE', SKILL_CANCELS),
      ...blockRules('blade.skillE', SKILL_CANCELS),
      ...endRules('blade.skillE', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 420 },
    momentum: { forward: 10 },
    effects: ['melee_swing_light', 'melee_hit_heavy', 'dash_afterimage'],
  },
  {
    id: 'blade.skillR', mechId: 'blade', type: 'skillR', action: 'skill_r_crimson_storm',
    startup: 18, active: [[18, 30]], recovery: 38,
    damage: 17, hitstun: 24, blockstun: 14, knockback: { x: 0, y: 0, z: 5 },
    hitboxes: [{ kind: 'aoe', offsetX: 0, offsetY: 1.0, offsetZ: 0, radius: 4.1 }],
    cancelWindows: [],
    resourceCost: { cooldown: 1080 },
    effects: ['melee_swing_light', 'melee_hit_heavy', 'slam_shockwave'],
  },
  {
    id: 'blade.grab', mechId: 'blade', type: 'grab', action: 'grab',
    startup: 12, active: [[12, 16]], recovery: 26,
    damage: 14, hitstun: 26, blockstun: 0, knockback: { x: 0, y: 0, z: 4.5 },
    hitboxes: [{ kind: 'grab', offsetX: 0, offsetY: 1.1, offsetZ: 1.05, radius: 1.1 }],
    cancelWindows: [{ fromAction: 'blade.grab', window: 'lateRecovery', toAction: 'dash' }],
    effects: ['melee_hit_light'],
  },
  {
    id: 'blade.air', mechId: 'blade', type: 'air', step: 1, action: 'air_light',
    startup: 6, active: [[6, 9]], recovery: 14,
    damage: 14, hitstun: 20, blockstun: 10, knockback: { x: 0, y: 0, z: 3.5 }, launch: 3.4,
    hitboxes: [melee(1.3, 1.85, 0.9)],
    cancelWindows: [
      ...hitRules('blade.air', ['jump', 'dash', 'skillQ', 'skillE']),
      ...blockRules('blade.air', ['dash']),
    ],
    momentum: { forward: 0.5, up: 0.4 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'blade.air.slam', mechId: 'blade', type: 'air', step: 2, action: 'air_slam_dive',
    startup: 6, active: [[6, 14]], recovery: 18,
    damage: 14, hitstun: 24, blockstun: 12, knockback: { x: 0, y: 0, z: 5 },
    hitboxes: [
      { kind: 'slam', offsetX: 0, offsetY: -0.8, offsetZ: 0.4, radius: 1.25 },
      { kind: 'aoe', offsetX: 0, offsetY: 0, offsetZ: 0, radius: 2.3 },
    ],
    cancelWindows: [],
    momentum: { forward: 0.8, up: -25 },
    effects: ['slam_shockwave', 'melee_hit_heavy', 'landing_dust'],
  },
  {
    id: 'blade.dashAttack', mechId: 'blade', type: 'dashAttack', action: 'dash_attack',
    startup: 5, active: [[5, 8]], recovery: 14,
    damage: 12, hitstun: 20, blockstun: 10, knockback: { x: 0, y: 0, z: 4 },
    hitboxes: [melee(1.5, 2.0)],
    cancelWindows: [...hitRules('blade.dashAttack', ['next', 'jump']), ...blockRules('blade.dashAttack', ['dash'])],
    momentum: { forward: 3 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_light'],
  },
];
