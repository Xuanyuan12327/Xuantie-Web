import type { CancelRule, HitboxDef, MoveFrameData } from './types';

const proj = (radius: number, offsetZ = 1.25, offsetY = 1.35): HitboxDef => ({
  kind: 'projectile', offsetX: 0, offsetY, offsetZ, radius,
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

export const FALCON_MOVES: MoveFrameData[] = [
  {
    id: 'falcon.light.1', mechId: 'falcon', type: 'light', step: 1, action: 'light_1',
    startup: 7, active: [[7, 9]], recovery: 13,
    damage: 14, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2.6 },
    hitboxes: [proj(0.3)],
    cancelWindows: [...hitRules('falcon.light.1', LIGHT_CANCELS), ...blockRules('falcon.light.1', LIGHT_CANCELS)],
    resourceCost: { cooldown: 18 },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_light'],
  },
  {
    id: 'falcon.light.2', mechId: 'falcon', type: 'light', step: 2, action: 'light_2',
    startup: 7, active: [[7, 9]], recovery: 14,
    damage: 14.5, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2.6 },
    hitboxes: [proj(0.3)],
    cancelWindows: [...hitRules('falcon.light.2', LIGHT_CANCELS), ...blockRules('falcon.light.2', LIGHT_CANCELS)],
    resourceCost: { cooldown: 18 },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_light'],
  },
  {
    id: 'falcon.light.3', mechId: 'falcon', type: 'light', step: 3, action: 'light_3',
    startup: 8, active: [[8, 11]], recovery: 15,
    damage: 17, hitstun: 22, blockstun: 12, knockback: { x: 0, y: 0, z: 3.6 }, launch: 2.6,
    hitboxes: [proj(0.38)],
    cancelWindows: [...hitRules('falcon.light.3', LIGHT_CANCELS), ...blockRules('falcon.light.3', LIGHT_CANCELS)],
    resourceCost: { cooldown: 20 },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_light'],
  },
  {
    id: 'falcon.heavy', mechId: 'falcon', type: 'heavy', action: 'heavy_charge_shot',
    startup: 16, active: [[16, 19]], recovery: 26,
    damage: 23, hitstun: 26, blockstun: 14, knockback: { x: 0, y: 0, z: 4.6 }, launch: 3.4,
    hitboxes: [proj(0.45, 1.3, 1.35)],
    cancelWindows: hitRules('falcon.heavy', ['dash', 'jump']),
    resourceCost: { energy: 8, cooldown: 24 },
    momentum: { forward: -1.1, byFrame: [{ f: 0, forward: 0, up: 0 }, { f: 16, forward: -1.1, up: 0 }] },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_heavy'],
  },
  {
    id: 'falcon.skillQ', mechId: 'falcon', type: 'skillQ', action: 'skill_q_rail_nail',
    startup: 16, active: [[16, 22]], recovery: 22,
    damage: 34, hitstun: 30, blockstun: 18, knockback: { x: 0, y: 0, z: 8 }, launch: 5.5,
    hitboxes: [proj(0.5, 1.5, 1.35)],
    cancelWindows: [
      ...hitRules('falcon.skillQ', SKILL_CANCELS),
      ...blockRules('falcon.skillQ', SKILL_CANCELS),
      ...endRules('falcon.skillQ', SKILL_CANCELS),
    ],
    resourceCost: { energy: 10, cooldown: 360 },
    momentum: { forward: -1.5, byFrame: [{ f: 0, forward: 0, up: 0 }, { f: 16, forward: -1.5, up: 0 }] },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_heavy'],
  },
  {
    id: 'falcon.skillE', mechId: 'falcon', type: 'skillE', action: 'skill_e_feather_dash',
    startup: 8, active: [[8, 11]], recovery: 16,
    damage: 9, hitstun: 18, blockstun: 8, knockback: { x: 0, y: 0, z: 2 },
    hitboxes: [aoe(1.2, 0.8)],
    cancelWindows: [
      ...hitRules('falcon.skillE', SKILL_CANCELS),
      ...blockRules('falcon.skillE', SKILL_CANCELS),
      ...endRules('falcon.skillE', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 480 },
    momentum: { forward: 11 },
    effects: ['dash_afterimage', 'air_dash_burst'],
  },
  {
    id: 'falcon.skillR', mechId: 'falcon', type: 'skillR', action: 'skill_r_sky_pierce',
    startup: 26, active: [[26, 38]], recovery: 44,
    damage: 30, hitstun: 30, blockstun: 18, knockback: { x: 0, y: 0, z: 7 }, launch: 4,
    hitboxes: [proj(0.85, 1.5, 1.35)],
    cancelWindows: [],
    resourceCost: { energy: 25, cooldown: 1140 },
    momentum: { forward: -2.0 },
    effects: ['projectile_muzzle', 'projectile_trail', 'projectile_explosion', 'melee_hit_heavy'],
  },
  {
    id: 'falcon.grab', mechId: 'falcon', type: 'grab', action: 'grab',
    startup: 13, active: [[13, 17]], recovery: 26,
    damage: 11, hitstun: 22, blockstun: 0, knockback: { x: 0, y: 0, z: 3.8 },
    hitboxes: [{ kind: 'grab', offsetX: 0, offsetY: 1.1, offsetZ: 1.0, radius: 1.0 }],
    cancelWindows: [{ fromAction: 'falcon.grab', window: 'lateRecovery', toAction: 'dash' }],
    effects: ['melee_hit_light'],
  },
  {
    id: 'falcon.air', mechId: 'falcon', type: 'air', step: 1, action: 'air_shot',
    startup: 8, active: [[8, 11]], recovery: 14,
    damage: 12, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2 },
    hitboxes: [proj(0.3, 1.2, 1.2)],
    cancelWindows: [
      ...hitRules('falcon.air', ['dash', 'skillQ', 'skillE']),
      ...blockRules('falcon.air', ['dash']),
    ],
    resourceCost: { cooldown: 18 },
    effects: ['projectile_muzzle', 'projectile_trail'],
  },
  {
    id: 'falcon.dashAttack', mechId: 'falcon', type: 'dashAttack', action: 'dash_attack',
    startup: 6, active: [[6, 9]], recovery: 16,
    damage: 10, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2.8 },
    hitboxes: [aoe(1.6, 0.4), proj(0.28, 0.9, 1.2)],
    cancelWindows: [...hitRules('falcon.dashAttack', ['next', 'jump']), ...blockRules('falcon.dashAttack', ['dash'])],
    momentum: { forward: 2 },
    effects: ['dash_afterimage', 'projectile_muzzle', 'melee_hit_light'],
  },
];
