import type { CancelRule, HitboxDef, MoveFrameData } from './types';

const melee = (offsetZ: number, radius: number, offsetY = 1.05): HitboxDef => ({
  kind: 'melee', offsetX: 0, offsetY, offsetZ, radius,
});

const hitRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onHit' as const, toAction, requiresHit: true }));

const blockRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onBlock' as const, toAction, requiresBlock: true }));

const endRules = (id: string, to: string[]): CancelRule[] =>
  to.map(toAction => ({ fromAction: id, window: 'onEnd' as const, toAction }));

const airDashRule = (id: string, window: CancelRule['window']): CancelRule => ({
  fromAction: id, window, toAction: 'airDash', cost: { propulsion: 17 },
  ...(window === 'onHit' ? { requiresHit: true } : {}),
});

const LIGHT_CANCELS = ['next', 'dash', 'jump', 'skillQ', 'skillE', 'skillR'];
const SKILL_CANCELS = ['dash', 'jump'];

export const DASH_MOVES: MoveFrameData[] = [
  {
    id: 'dash.light.1', mechId: 'dash', type: 'light', step: 1, action: 'light_1',
    startup: 5, active: [[5, 7]], recovery: 10,
    damage: 11, hitstun: 17, blockstun: 8, knockback: { x: 0, y: 0, z: 2.5 },
    hitboxes: [melee(1.15, 1.75)],
    cancelWindows: [...hitRules('dash.light.1', LIGHT_CANCELS), ...blockRules('dash.light.1', LIGHT_CANCELS)],
    momentum: { forward: 0.8 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'dash.light.2', mechId: 'dash', type: 'light', step: 2, action: 'light_2',
    startup: 5, active: [[5, 7]], recovery: 10,
    damage: 11, hitstun: 17, blockstun: 8, knockback: { x: 0, y: 0, z: 2.5 },
    hitboxes: [melee(1.2, 1.8)],
    cancelWindows: [...hitRules('dash.light.2', LIGHT_CANCELS), ...blockRules('dash.light.2', LIGHT_CANCELS)],
    momentum: { forward: 0.9 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'dash.light.3', mechId: 'dash', type: 'light', step: 3, action: 'light_3',
    startup: 5, active: [[5, 8]], recovery: 12,
    damage: 14, hitstun: 22, blockstun: 11, knockback: { x: 0, y: 0, z: 3.5 }, launch: 5.5,
    hitboxes: [melee(1.25, 1.9)],
    cancelWindows: [...hitRules('dash.light.3', LIGHT_CANCELS), ...blockRules('dash.light.3', LIGHT_CANCELS)],
    momentum: { forward: 1.2 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'dash.heavy', mechId: 'dash', type: 'heavy', action: 'heavy',
    startup: 12, active: [[12, 15]], recovery: 22,
    damage: 18, hitstun: 24, blockstun: 12, knockback: { x: 0, y: 0, z: 4 }, launch: 4.5,
    hitboxes: [melee(1.35, 1.95)],
    cancelWindows: [...hitRules('dash.heavy', ['dash', 'jump']), airDashRule('dash.heavy', 'onHit')],
    momentum: { forward: 1.6 },
    effects: ['melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'dash.skillQ', mechId: 'dash', type: 'skillQ', action: 'skill_q_shadow_rush',
    startup: 8, active: [[8, 11]], recovery: 16,
    damage: 22, hitstun: 26, blockstun: 13, knockback: { x: 0, y: 0, z: 3 }, launch: 4.5,
    hitboxes: [melee(0.9, 2.4)],
    cancelWindows: [
      ...hitRules('dash.skillQ', SKILL_CANCELS),
      ...blockRules('dash.skillQ', SKILL_CANCELS),
      ...endRules('dash.skillQ', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 240 },
    momentum: { forward: 12 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_heavy'],
  },
  {
    id: 'dash.skillE', mechId: 'dash', type: 'skillE', action: 'skill_e_afterimage',
    startup: 8, active: [[8, 11]], recovery: 16,
    damage: 16, hitstun: 24, blockstun: 12, knockback: { x: 0, y: 0, z: 6 },
    hitboxes: [{ kind: 'aoe', offsetX: 0, offsetY: 1.0, offsetZ: 0, radius: 2.9 }],
    cancelWindows: [
      ...hitRules('dash.skillE', SKILL_CANCELS),
      ...blockRules('dash.skillE', SKILL_CANCELS),
      ...endRules('dash.skillE', SKILL_CANCELS),
    ],
    resourceCost: { cooldown: 480 },
    momentum: { forward: 6 },
    effects: ['dash_afterimage', 'air_dash_burst', 'melee_hit_light'],
  },
  {
    id: 'dash.skillR', mechId: 'dash', type: 'skillR', action: 'skill_r_thousand_shadows',
    startup: 18, active: [[18, 32]], recovery: 30,
    damage: 11, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2.5 },
    hitboxes: [melee(0.8, 1.9)],
    cancelWindows: [],
    resourceCost: { cooldown: 1080 },
    momentum: { forward: 4, up: 1 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'dash.grab', mechId: 'dash', type: 'grab', action: 'grab',
    startup: 10, active: [[10, 14]], recovery: 20,
    damage: 11, hitstun: 22, blockstun: 0, knockback: { x: 0, y: 0, z: 3.5 },
    hitboxes: [{ kind: 'grab', offsetX: 0, offsetY: 1.05, offsetZ: 1.0, radius: 1.0 }],
    cancelWindows: [
      { fromAction: 'dash.grab', window: 'lateRecovery', toAction: 'dash' },
      { fromAction: 'dash.grab', window: 'lateRecovery', toAction: 'airDash', cost: { propulsion: 17 } },
    ],
    effects: ['melee_hit_light'],
  },
  {
    id: 'dash.air', mechId: 'dash', type: 'air', step: 1, action: 'air_light',
    startup: 5, active: [[5, 7]], recovery: 12,
    damage: 10, hitstun: 18, blockstun: 9, knockback: { x: 0, y: 0, z: 2 }, launch: 3.5,
    hitboxes: [melee(1.1, 1.7, 0.9)],
    cancelWindows: [
      ...hitRules('dash.air', ['jump', 'dash', 'skillQ', 'skillE']),
      airDashRule('dash.air', 'onHit'),
      ...blockRules('dash.air', ['dash']),
      airDashRule('dash.air', 'onBlock'),
    ],
    momentum: { forward: 0.7, up: 0.3 },
    effects: ['melee_swing_light', 'melee_hit_light'],
  },
  {
    id: 'dash.dashAttack', mechId: 'dash', type: 'dashAttack', action: 'dash_attack',
    startup: 4, active: [[4, 6]], recovery: 12,
    damage: 9, hitstun: 16, blockstun: 8, knockback: { x: 0, y: 0, z: 2 }, launch: 3,
    hitboxes: [melee(1.3, 1.85)],
    cancelWindows: [
      ...hitRules('dash.dashAttack', ['next', 'jump', 'dash']),
      airDashRule('dash.dashAttack', 'onHit'),
      ...blockRules('dash.dashAttack', ['dash']),
    ],
    momentum: { forward: 3.5 },
    effects: ['dash_afterimage', 'melee_swing_light', 'melee_hit_light'],
  },
];
