import type { CancelRule, HitboxDef, MoveFrameData } from './types';

const melee = (offsetZ: number, radius: number, offsetY = 1.1): HitboxDef => ({
  kind: 'melee', offsetX: 0, offsetY, offsetZ, radius,
});

const aoe = (radius: number, offsetY = 0.3): HitboxDef => ({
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

export const TANK_MOVES: MoveFrameData[] = [
  {
    id: 'tank.light.1.armor', mechId: 'tank', type: 'light', step: 1, action: 'light_1',
    startup: 8, active: [[8, 12]], recovery: 16,
    damage: 14, hitstun: 22, blockstun: 13, knockback: { x: 0, y: 0, z: 5 },
    hitboxes: [melee(1.4, 2.0)],
    cancelWindows: [...hitRules('tank.light.1.armor', LIGHT_CANCELS), ...blockRules('tank.light.1.armor', LIGHT_CANCELS)],
    momentum: { forward: 0.4 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'tank.light.2.armor', mechId: 'tank', type: 'light', step: 2, action: 'light_2',
    startup: 8, active: [[8, 12]], recovery: 16,
    damage: 16, hitstun: 23, blockstun: 13, knockback: { x: 0, y: 0, z: 5 },
    hitboxes: [melee(1.45, 2.05)],
    cancelWindows: [...hitRules('tank.light.2.armor', LIGHT_CANCELS), ...blockRules('tank.light.2.armor', LIGHT_CANCELS)],
    momentum: { forward: 0.5 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'tank.light.3.armor', mechId: 'tank', type: 'light', step: 3, action: 'light_3',
    startup: 8, active: [[8, 12]], recovery: 16,
    damage: 20, hitstun: 26, blockstun: 15, knockback: { x: 0, y: 0, z: 6 }, launch: 4.2,
    hitboxes: [melee(1.5, 2.15)],
    cancelWindows: [...hitRules('tank.light.3.armor', LIGHT_CANCELS), ...blockRules('tank.light.3.armor', LIGHT_CANCELS)],
    momentum: { forward: 0.7 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'tank.heavy.armor', mechId: 'tank', type: 'heavy', action: 'heavy_hammer',
    startup: 18, active: [[18, 23]], recovery: 30,
    damage: 30, hitstun: 32, blockstun: 18, knockback: { x: 0, y: 0, z: 8 }, launch: 4.5,
    hitboxes: [melee(1.5, 2.2, 1.0)],
    cancelWindows: hitRules('tank.heavy.armor', ['dash', 'jump']),
    momentum: { forward: 0.9 },
    effects: ['melee_swing_light', 'melee_hit_heavy', 'landing_dust'],
  },
  {
    id: 'tank.skillQ.armor', mechId: 'tank', type: 'skillQ', action: 'skill_q_quake_ram',
    startup: 18, active: [[18, 24]], recovery: 26,
    damage: 21, hitstun: 30, blockstun: 18, knockback: { x: 0, y: 0, z: 11 },
    hitboxes: [aoe(3.3, 0.2), melee(2.1, 2.6, 1.0)],
    cancelWindows: [
      ...hitRules('tank.skillQ.armor', SKILL_CANCELS),
      ...blockRules('tank.skillQ.armor', SKILL_CANCELS),
      ...endRules('tank.skillQ.armor', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 360 },
    momentum: { forward: 4 },
    effects: ['slam_shockwave', 'melee_hit_heavy', 'landing_dust'],
  },
  {
    id: 'tank.skillE.guard', mechId: 'tank', type: 'skillE', action: 'skill_e_bulwark',
    startup: 10, active: [[10, 18]], recovery: 16,
    damage: 0, hitstun: 0, blockstun: 0, knockback: { x: 0, y: 0, z: 0 },
    hitboxes: [aoe(2.4, 0.6)],
    cancelWindows: [
      ...hitRules('tank.skillE.guard', SKILL_CANCELS),
      ...blockRules('tank.skillE.guard', SKILL_CANCELS),
      ...endRules('tank.skillE.guard', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 600 },
    effects: ['guard_block'],
  },
  {
    id: 'tank.skillR.fortress.shockwave', mechId: 'tank', type: 'skillR', action: 'skill_r_fortress',
    startup: 28, active: [[28, 40]], recovery: 45,
    damage: 18, hitstun: 28, blockstun: 16, knockback: { x: 0, y: 0, z: 9 },
    hitboxes: [aoe(3.0, 0.2)],
    cancelWindows: [],
    resourceCost: { energy: 20, cooldown: 1200 },
    effects: ['slam_shockwave', 'guard_block', 'landing_dust'],
  },
  {
    id: 'tank.grab.strong', mechId: 'tank', type: 'grab', action: 'grab_breaker',
    startup: 16, active: [[16, 22]], recovery: 30,
    damage: 18, hitstun: 30, blockstun: 0, knockback: { x: 0, y: 0, z: 5 },
    hitboxes: [{ kind: 'grab', offsetX: 0, offsetY: 1.1, offsetZ: 1.1, radius: 1.25 }],
    cancelWindows: [{ fromAction: 'tank.grab.strong', window: 'lateRecovery', toAction: 'dash' }],
    effects: ['guard_break', 'melee_hit_heavy'],
  },
  {
    id: 'tank.air.armor', mechId: 'tank', type: 'air', step: 1, action: 'air_light',
    startup: 8, active: [[8, 12]], recovery: 18,
    damage: 16, hitstun: 24, blockstun: 13, knockback: { x: 0, y: 0, z: 4 }, launch: 4.2,
    hitboxes: [melee(1.3, 2.0, 0.9)],
    cancelWindows: [...hitRules('tank.air.armor', ['jump', 'dash']), ...blockRules('tank.air.armor', ['dash'])],
    momentum: { forward: 0.3, up: 0.3 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'tank.dashAttack.armor', mechId: 'tank', type: 'dashAttack', action: 'dash_attack_shoulder',
    startup: 8, active: [[8, 12]], recovery: 20,
    damage: 16, hitstun: 24, blockstun: 14, knockback: { x: 0, y: 0, z: 6 },
    hitboxes: [melee(1.2, 2.0, 1.0)],
    cancelWindows: [...hitRules('tank.dashAttack.armor', ['next', 'jump']), ...blockRules('tank.dashAttack.armor', ['dash'])],
    momentum: { forward: 4.5 },
    effects: ['dash_afterimage', 'melee_hit_heavy', 'landing_dust'],
  },
];
