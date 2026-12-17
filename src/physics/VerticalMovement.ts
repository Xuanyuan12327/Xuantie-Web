import type { MechId } from '../config';

export interface JumpDef {
  gravity: number;
  jumpSpeed: number;
  /** gravity multiplier while jump is held and rising */
  holdGravityScale: number;
  /** how long holding jump keeps the low-gravity rise window */
  holdTime: number;
  /** upward velocity retained when jump is released early */
  releaseCut: number;
  maxJumpHeight: number;
  minJumpHeight: number;
  coyoteTime: number;
  jumpBufferTime: number;
  airControl: number;
  fastFallSpeed: number;
  maxFall: number;
  landingRecovery: number;
}

export interface AirMobility extends JumpDef {
  airJumps: number;
  airJumpSpeed: number;
  airJumpCost: number;
  airDashes: number;
  airDashCost: number;
  airDashSpeed: number;
  airDashTime: number;
  hover: boolean;
  hoverGravityScale: number;
  hoverCost: number;
  hoverMaxFall: number;
  chargedJump: boolean;
}

function mk(over: Partial<AirMobility> & Pick<AirMobility, 'gravity' | 'jumpSpeed' | 'holdGravityScale'>): AirMobility {
  const base: AirMobility = {
    gravity: 26, jumpSpeed: 11.2, holdGravityScale: 0.5, holdTime: 0.3, releaseCut: 0.55,
    maxJumpHeight: 0, minJumpHeight: 0,
    coyoteTime: 0.1, jumpBufferTime: 0.14, airControl: 0.72,
    fastFallSpeed: 30, maxFall: 23, landingRecovery: 0.14,
    airJumps: 1, airJumpSpeed: 9.8, airJumpCost: 28,
    airDashes: 1, airDashCost: 26, airDashSpeed: 19, airDashTime: 0.15,
    hover: false, hoverGravityScale: 0.18, hoverCost: 17, hoverMaxFall: 2.2,
    chargedJump: false,
  };
  const m = { ...base, ...over };
  // analytic apex estimates (ignoring discrete stepping)
  const gHold = m.gravity * m.holdGravityScale;
  const tHold = m.holdTime;
  const hHold = Math.max(0, m.jumpSpeed * tHold - 0.5 * gHold * tHold * tHold);
  const vHoldUp = Math.max(0, m.jumpSpeed - gHold * tHold);
  m.maxJumpHeight = hHold + (vHoldUp * vHoldUp) / (2 * m.gravity);
  const vCut = m.jumpSpeed * m.releaseCut;
  m.minJumpHeight = (vCut * vCut) / (2 * m.gravity);
  return m;
}

/** Per-mech jump + air mobility. Values are tuned against the shared platform heights. */
export const MECH_MOBILITY: Record<MechId, AirMobility> = {
  // 赤刃: balanced rise, cheapest double jump and a quick air dash
  blade: mk({
    gravity: 25, jumpSpeed: 11.2, holdGravityScale: 0.5, airControl: 0.84,
    airJumpSpeed: 10.8, airJumpCost: 22, airDashSpeed: 19.5, airDashCost: 22,
  }),
  // 雷炮: hold jump after apex to hover on thrusters; slow drift, cheaper hover
  cannon: mk({
    gravity: 25, jumpSpeed: 11.0, holdGravityScale: 0.56, airControl: 0.6,
    airJumpSpeed: 9.2, airJumpCost: 30, airDashSpeed: 16.5, airDashCost: 28,
    hover: true, hoverGravityScale: 0.16, hoverCost: 16, hoverMaxFall: 2.0,
  }),
  // 铁壁: charged high jump (long hold window, heavy lift), costly air options
  tank: mk({
    gravity: 27, jumpSpeed: 11.2, holdGravityScale: 0.32, holdTime: 0.46, airControl: 0.5,
    airJumpSpeed: 8.8, airJumpCost: 38, airDashCost: 34, airDashSpeed: 14,
    chargedJump: true, landingRecovery: 0.17, fastFallSpeed: 32,
  }),
  // 疾影: multi air dash, agile drift, light double jump
  dash: mk({
    gravity: 25, jumpSpeed: 10.8, holdGravityScale: 0.52, airControl: 0.92,
    airJumpSpeed: 10.0, airJumpCost: 26, airDashes: 2, airDashCost: 17, airDashSpeed: 20.5, airDashTime: 0.14,
  }),
  // 猎隼: sniper perch — light hover, average drift, one air dash
  falcon: mk({
    gravity: 25, jumpSpeed: 11.0, holdGravityScale: 0.56, airControl: 0.66,
    airJumpSpeed: 9.4, airJumpCost: 28, airDashSpeed: 17, airDashCost: 26,
    hover: true, hoverGravityScale: 0.16, hoverCost: 16, hoverMaxFall: 2.0,
  }),
  // 炽砧: furnace-heavy frame — charged high jump, costly air options (tank archetype)
  anvil: mk({
    gravity: 27, jumpSpeed: 11.2, holdGravityScale: 0.32, holdTime: 0.46, airControl: 0.5,
    airJumpSpeed: 8.8, airJumpCost: 38, airDashCost: 34, airDashSpeed: 14,
    chargedJump: true, landingRecovery: 0.17, fastFallSpeed: 32,
  }),
  // 荒狼: prowling hunter — nimble drift, quick air dash
  wolf: mk({
    gravity: 25, jumpSpeed: 10.8, holdGravityScale: 0.52, airControl: 0.9,
    airJumpSpeed: 10.0, airJumpCost: 26, airDashCost: 20, airDashSpeed: 20, airDashTime: 0.14,
  }),
};

/** Solidity height of the hurt capsule / body. */
export const BODY_HEIGHT = 2.1;
export const BODY_CENTER = 1.05;
export const MAX_PROPULSION = 100;
export const PROP_REGEN = 26;
export const PROP_REGEN_DELAY = 0.45;
export const LANDING_RECOVERY_FAST = 0.085;

export interface VerticalBody {
  y: number; vy: number;
  grounded: boolean; groundId: number;
  jumpCount: number; airDashCount: number;
  jumpHoldT: number; coyoteT: number; landingT: number;
  fastFall: boolean; airHitstun: number; launchT: number;
  hovering: boolean;
  prop: number; maxProp: number; propDelay: number;
  fallSpeedScale: number;
  dropThroughT: number;
}

export function makeVerticalBody(): VerticalBody {
  return {
    y: 0, vy: 0, grounded: true, groundId: -1,
    jumpCount: 0, airDashCount: 0, jumpHoldT: 0, coyoteT: 0, landingT: 0,
    fastFall: false, airHitstun: 0, launchT: 0, hovering: false,
    prop: MAX_PROPULSION, maxProp: MAX_PROPULSION, propDelay: 0, fallSpeedScale: 1, dropThroughT: 0,
  };
}

export interface VerticalStepResult { hovered: boolean; cut: boolean; justFastFell: boolean }

/**
 * Integrate vertical velocity for one fixed step. Position / landing resolution is
 * performed by the caller (Battle.moveVertical) because it needs world colliders.
 */
export function integrateVertical(
  v: VerticalBody, mob: AirMobility, inp: { jumpHeld: boolean; quickFall: boolean }, dt: number,
): VerticalStepResult {
  const res: VerticalStepResult = { hovered: false, cut: false, justFastFell: false };
  if (v.propDelay > 0) v.propDelay = Math.max(0, v.propDelay - dt);
  if (v.grounded) {
    v.coyoteT = mob.coyoteTime;
    v.fastFall = false;
    v.jumpHoldT = 0;
    v.hovering = false;
    if (v.propDelay <= 0 && v.prop < v.maxProp) v.prop = Math.min(v.maxProp, v.prop + PROP_REGEN * dt);
    return res;
  }
  if (v.coyoteT > 0) v.coyoteT = Math.max(0, v.coyoteT - dt);
  if (v.launchT > 0) v.launchT = Math.max(0, v.launchT - dt);
  // staggered / knocked bodies ignore jump-hold and fast fall
  if (v.airHitstun > 0) {
    v.airHitstun = Math.max(0, v.airHitstun - dt);
    v.jumpHoldT = 0;
    v.hovering = false;
    const g = mob.gravity * (v.vy < 0 ? v.fallSpeedScale : 1);
    v.vy -= g * dt;
    if (v.vy < -mob.maxFall) v.vy = -mob.maxFall;
    return res;
  }

  let g = mob.gravity;
  if (v.jumpHoldT > 0) {
    if (inp.jumpHeld && v.vy > 0) {
      g *= mob.holdGravityScale;
    } else {
      if (v.vy > 0) { v.vy *= mob.releaseCut; res.cut = true; }
      v.jumpHoldT = 0;
    }
    v.jumpHoldT = Math.max(0, v.jumpHoldT - dt);
  } else if (mob.hover && inp.jumpHeld && v.prop > 0 && v.vy <= 0.4 && !v.fastFall) {
    // thruster hover: hold jump after the rise window to hang in the air
    res.hovered = true;
    v.hovering = true;
    g *= mob.hoverGravityScale;
    v.prop = Math.max(0, v.prop - mob.hoverCost * dt);
    v.propDelay = PROP_REGEN_DELAY;
  } else {
    v.hovering = false;
  }
  if (v.vy < 0) g *= v.fallSpeedScale;
  v.vy -= g * dt;

  if (inp.quickFall && !v.fastFall && v.vy < 5.0) {
    v.fastFall = true;
    res.justFastFell = true;
  }
  if (v.fastFall) {
    v.vy = Math.max(v.vy - mob.fastFallSpeed * 8 * dt, -mob.fastFallSpeed);
  }
  const maxFall = res.hovered ? mob.hoverMaxFall : (v.fastFall ? Math.max(mob.fastFallSpeed, mob.maxFall) : mob.maxFall);
  if (v.vy < -maxFall) v.vy = -maxFall;
  return res;
}
