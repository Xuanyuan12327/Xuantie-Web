export interface Vec3 { x: number; y: number; z: number; }

export type MoveType = 'light' | 'heavy' | 'skillQ' | 'skillE' | 'skillR' | 'grab' | 'air' | 'dashAttack';

export interface HitboxDef {
  kind: 'melee' | 'projectile' | 'aoe' | 'grab' | 'slam';
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  radius: number;
  /** active sub-range in frames */
  from?: number;
  to?: number;
}

export interface ResourceCost {
  energy?: number;
  propulsion?: number;
  cooldown?: number;
}

export interface MomentumCurve {
  forward?: number;
  up?: number;
  byFrame?: Array<{ f: number; forward: number; up: number }>;
}

/** canonical §9.2 VFX event names, e.g. 'melee_swing_light', 'melee_hit_heavy', 'slam_shockwave' */
export type MoveEffectRef = string;

export interface CancelRule {
  fromAction: string;
  window: 'onActive' | 'onHit' | 'onBlock' | 'lateRecovery' | 'onEnd';
  toAction: string;
  requiresHit?: boolean;
  requiresBlock?: boolean;
  cost?: ResourceCost;
}

export interface MoveFrameData {
  id: string;
  mechId: 'blade' | 'cannon' | 'tank' | 'dash' | 'falcon' | 'anvil' | 'wolf';
  type: MoveType;
  step?: number;
  action: string;
  startup: number;
  active: Array<[number, number]>;
  recovery: number;
  damage: number;
  hitstun: number;
  blockstun: number;
  knockback: Vec3;
  launch?: number;
  hitboxes: HitboxDef[];
  cancelWindows: CancelRule[];
  resourceCost?: ResourceCost;
  momentum?: MomentumCurve;
  effects: MoveEffectRef[];
}

export type CancelTo = 'next' | 'dash' | 'jump' | 'skillQ' | 'skillE' | 'skillR' | 'guard' | 'grab' | 'tech' | 'burst' | 'airDash' | 'slam';

export type CancelOutcome = 'hit' | 'blocked' | 'whiff' | 'activeEnd';

export interface CancelCheck {
  ok: boolean;
  rule?: CancelRule;
  reason?: 'window' | 'resource' | 'cooldown' | 'air' | 'none';
}
