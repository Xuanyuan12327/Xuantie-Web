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

export const CANNON_MOVES: MoveFrameData[] = [
  {
    id: 'cannon.light.1', mechId: 'cannon', type: 'light', step: 1, action: 'light_1',
    startup: 7, active: [[7, 9]], recovery: 14,
    damage: 13, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2.5 },
    hitboxes: [proj(0.32)],
    cancelWindows: [...hitRules('cannon.light.1', LIGHT_CANCELS), ...blockRules('cannon.light.1', LIGHT_CANCELS)],
    resourceCost: { cooldown: 18 },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_light'],
  },
  {
    id: 'cannon.light.2', mechId: 'cannon', type: 'light', step: 2, action: 'light_2',
    startup: 7, active: [[7, 9]], recovery: 15,
    damage: 13.5, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2.5 },
    hitboxes: [proj(0.32)],
    cancelWindows: [...hitRules('cannon.light.2', LIGHT_CANCELS), ...blockRules('cannon.light.2', LIGHT_CANCELS)],
    resourceCost: { cooldown: 18 },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_light'],
  },
  {
    id: 'cannon.light.3', mechId: 'cannon', type: 'light', step: 3, action: 'light_3',
    startup: 8, active: [[8, 11]], recovery: 16,
    damage: 16, hitstun: 22, blockstun: 12, knockback: { x: 0, y: 0, z: 3.5 }, launch: 2.5,
    hitboxes: [proj(0.4)],
    cancelWindows: [...hitRules('cannon.light.3', LIGHT_CANCELS), ...blockRules('cannon.light.3', LIGHT_CANCELS)],
    resourceCost: { cooldown: 20 },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_light'],
  },
  {
    id: 'cannon.heavy', mechId: 'cannon', type: 'heavy', action: 'heavy_charged_shot',
    startup: 16, active: [[16, 20]], recovery: 27,
    damage: 22, hitstun: 26, blockstun: 14, knockback: { x: 0, y: 0, z: 4.5 }, launch: 3.5,
    hitboxes: [proj(0.55, 1.3, 1.35)],
    cancelWindows: hitRules('cannon.heavy', ['dash', 'jump']),
    resourceCost: { energy: 8, cooldown: 24 },
    momentum: { forward: -1.2, byFrame: [{ f: 0, forward: 0, up: 0 }, { f: 16, forward: -1.2, up: 0 }] },
    effects: ['projectile_muzzle', 'projectile_trail', 'projectile_explosion', 'melee_hit_heavy'],
  },
  {
    id: 'cannon.skillQ', mechId: 'cannon', type: 'skillQ', action: 'skill_q_rail',
    startup: 20, active: [[20, 26]], recovery: 16,
    damage: 33, hitstun: 30, blockstun: 18, knockback: { x: 0, y: 0, z: 9 }, launch: 6,
    hitboxes: [proj(0.6, 1.4, 1.35)],
    cancelWindows: [
      ...hitRules('cannon.skillQ', SKILL_CANCELS),
      ...blockRules('cannon.skillQ', SKILL_CANCELS),
      ...endRules('cannon.skillQ', SKILL_CANCELS),
    ],
    resourceCost: { energy: 10, cooldown: 360 },
    momentum: { forward: -1.8, byFrame: [{ f: 0, forward: 0, up: 0 }, { f: 20, forward: -1.8, up: 0 }] },
    effects: ['projectile_muzzle', 'projectile_trail', 'melee_hit_heavy'],
  },
  {
    id: 'cannon.skillE', mechId: 'cannon', type: 'skillE', action: 'skill_e_scatter_bomb',
    startup: 18, active: [[18, 22]], recovery: 24,
    damage: 30, hitstun: 28, blockstun: 16, knockback: { x: 0, y: 0, z: 9 },
    hitboxes: [aoe(3.4, 0.12), proj(0.3, 0.8, 1.4)],
    cancelWindows: [
      ...hitRules('cannon.skillE', SKILL_CANCELS),
      ...blockRules('cannon.skillE', SKILL_CANCELS),
      ...endRules('cannon.skillE', SKILL_CANCELS),
    ],
    resourceCost: { energy: 10, cooldown: 480 },
    effects: ['projectile_muzzle', 'projectile_trail', 'projectile_explosion'],
  },
  {
    id: 'cannon.skillR', mechId: 'cannon', type: 'skillR', action: 'skill_r_orbital_barrage',
    startup: 30, active: [[30, 42]], recovery: 40,
    damage: 24, hitstun: 26, blockstun: 16, knockback: { x: 0, y: 0, z: 5.5 },
    hitboxes: [aoe(4.5, 0.12)],
    cancelWindows: [],
    resourceCost: { energy: 25, cooldown: 1200 },
    momentum: { forward: -2.4 },
    effects: ['projectile_explosion', 'slam_shockwave', 'projectile_muzzle'],
  },
  {
    id: 'cannon.grab', mechId: 'cannon', type: 'grab', action: 'grab',
    startup: 14, active: [[14, 18]], recovery: 28,
    damage: 12, hitstun: 24, blockstun: 0, knockback: { x: 0, y: 0, z: 4 },
    hitboxes: [{ kind: 'grab', offsetX: 0, offsetY: 1.1, offsetZ: 1.0, radius: 1.0 }],
    cancelWindows: [{ fromAction: 'cannon.grab', window: 'lateRecovery', toAction: 'dash' }],
    effects: ['melee_hit_light'],
  },
  {
    id: 'cannon.air', mechId: 'cannon', type: 'air', step: 1, action: 'air_shot',
    startup: 8, active: [[8, 11]], recovery: 16,
    damage: 12, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2 },
    hitboxes: [proj(0.3, 1.2, 1.2)],
    cancelWindows: [
      ...hitRules('cannon.air', ['dash', 'skillQ', 'skillE']),
      ...blockRules('cannon.air', ['dash']),
    ],
    resourceCost: { cooldown: 18 },
    effects: ['projectile_muzzle', 'projectile_trail'],
  },
  {
    id: 'cannon.dashAttack', mechId: 'cannon', type: 'dashAttack', action: 'dash_attack',
    startup: 7, active: [[7, 10]], recovery: 18,
    damage: 10, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 3 },
    hitboxes: [aoe(1.8, 0.3), proj(0.28, 0.9, 1.2)],
    cancelWindows: [...hitRules('cannon.dashAttack', ['next', 'jump']), ...blockRules('cannon.dashAttack', ['dash'])],
    momentum: { forward: 2 },
    effects: ['dash_afterimage', 'projectile_muzzle', 'melee_hit_light'],
  },
];
