import { BODY_HEIGHT, MECH_MOBILITY } from '../../physics/VerticalMovement';

export type LocomotionMech = 'blade' | 'cannon' | 'tank' | 'dash' | 'falcon' | 'anvil' | 'wolf';

export interface LocomotionConfig {
  maxSpeedH: number;
  accelH: number;
  frictionH: number;
  jumpHeightH: number;
  jumpHoldHeightH: number;
  gravityH: number;
  airControl: number;
  dashDistH: number;
  dashTime: number;
  dashCd: number;
  airDashCount: number;
  fastFallMin: number;
  fastFallMax: number;
  turnRate: number;
  hitstopMul?: number;
  cameraDistMul?: number;
}

/** §7.1 baseline in mech-height (H) units and seconds; turnRate mirrors battle facing gain 18. */
export const LOCOMOTION_BASE: Readonly<LocomotionConfig> = Object.freeze({
  maxSpeedH: 3.2,
  accelH: 14,
  frictionH: 18,
  jumpHeightH: 1.1,
  jumpHoldHeightH: 1.6,
  gravityH: 22,
  airControl: 0.65,
  dashDistH: 2.4,
  dashTime: 0.16,
  dashCd: 0.55,
  airDashCount: 1,
  fastFallMin: 1.8,
  fastFallMax: 2.4,
  turnRate: 18,
});

/** Shared solid body height used as H when resolving H-based units. */
export const MECH_BODY_HEIGHT = BODY_HEIGHT;

export const MECH_LOCOMOTION: Record<LocomotionMech, LocomotionConfig> = {
  blade: {
    ...LOCOMOTION_BASE,
    airControl: MECH_MOBILITY.blade.airControl,
    airDashCount: MECH_MOBILITY.blade.airDashes,
    hitstopMul: 1,
    cameraDistMul: 1,
  },
  cannon: {
    ...LOCOMOTION_BASE,
    maxSpeedH: 2.6,
    accelH: 11,
    frictionH: 16,
    jumpHeightH: 1.05,
    jumpHoldHeightH: 1.55,
    airControl: MECH_MOBILITY.cannon.airControl,
    dashDistH: 2.0,
    dashTime: 0.18,
    dashCd: 0.6,
    airDashCount: MECH_MOBILITY.cannon.airDashes,
    turnRate: 14,
    hitstopMul: 0.95,
    cameraDistMul: 1.15,
  },
  tank: {
    ...LOCOMOTION_BASE,
    maxSpeedH: 2.35,
    accelH: 9.5,
    frictionH: 23,
    jumpHeightH: 1.1,
    jumpHoldHeightH: 2.4,
    airControl: MECH_MOBILITY.tank.airControl,
    dashDistH: 2.0,
    dashTime: 0.2,
    dashCd: 0.7,
    airDashCount: MECH_MOBILITY.tank.airDashes,
    turnRate: 12,
    hitstopMul: 1.15,
    cameraDistMul: 1.1,
  },
  dash: {
    ...LOCOMOTION_BASE,
    maxSpeedH: 3.8,
    accelH: 18,
    frictionH: 13,
    jumpHeightH: 1.15,
    jumpHoldHeightH: 1.65,
    airControl: MECH_MOBILITY.dash.airControl,
    dashDistH: 2.9,
    dashTime: 0.14,
    dashCd: 0.4,
    airDashCount: MECH_MOBILITY.dash.airDashes,
    turnRate: 26,
    hitstopMul: 0.9,
    cameraDistMul: 1,
  },
  // 猎隼: sniper pivot — between cannon and blade
  falcon: {
    ...LOCOMOTION_BASE,
    maxSpeedH: 2.9,
    accelH: 12,
    frictionH: 16,
    jumpHeightH: 1.08,
    jumpHoldHeightH: 1.6,
    airControl: MECH_MOBILITY.falcon.airControl,
    dashDistH: 2.2,
    dashTime: 0.17,
    dashCd: 0.58,
    airDashCount: MECH_MOBILITY.falcon.airDashes,
    turnRate: 15,
    hitstopMul: 0.95,
    cameraDistMul: 1.15,
  },
  // 炽砧: furnace-heavy frame (tank archetype)
  anvil: {
    ...LOCOMOTION_BASE,
    maxSpeedH: 2.35,
    accelH: 9.5,
    frictionH: 23,
    jumpHeightH: 1.1,
    jumpHoldHeightH: 2.4,
    airControl: MECH_MOBILITY.anvil.airControl,
    dashDistH: 2.0,
    dashTime: 0.2,
    dashCd: 0.7,
    airDashCount: MECH_MOBILITY.anvil.airDashes,
    turnRate: 12,
    hitstopMul: 1.15,
    cameraDistMul: 1.1,
  },
  // 荒狼: prowling hunter — a touch slower than dash, cheaper dash cycle
  wolf: {
    ...LOCOMOTION_BASE,
    maxSpeedH: 3.6,
    accelH: 17,
    frictionH: 14,
    jumpHeightH: 1.13,
    jumpHoldHeightH: 1.62,
    airControl: MECH_MOBILITY.wolf.airControl,
    dashDistH: 2.7,
    dashTime: 0.15,
    dashCd: 0.45,
    airDashCount: MECH_MOBILITY.wolf.airDashes,
    turnRate: 24,
    hitstopMul: 0.92,
    cameraDistMul: 1,
  },
};

export function jumpVelocity(gravity: number, height: number): number {
  return Math.sqrt(Math.max(0, 2 * gravity * height));
}

export interface ResolvedLocomotion {
  maxSpeed: number;
  accel: number;
  friction: number;
  jumpVel: number;
  jumpHoldVel: number;
  gravity: number;
  airControl: number;
  dashDist: number;
  dashTime: number;
  dashSpeed: number;
  dashCd: number;
  airDashCount: number;
  fastFallMin: number;
  fastFallMax: number;
  turnRate: number;
}

export function resolveLocomotion(mech: LocomotionMech, mechHeight: number = MECH_BODY_HEIGHT): ResolvedLocomotion {
  const cfg = MECH_LOCOMOTION[mech];
  const H = mechHeight;
  const gravity = H * cfg.gravityH;
  const jumpVel = jumpVelocity(gravity, H * cfg.jumpHeightH);
  const jumpHoldVel = Math.max(jumpVel, jumpVelocity(gravity, H * cfg.jumpHoldHeightH));
  const dashDist = H * cfg.dashDistH;
  return {
    maxSpeed: H * cfg.maxSpeedH,
    accel: H * cfg.accelH,
    friction: H * cfg.frictionH,
    jumpVel,
    jumpHoldVel,
    gravity,
    airControl: cfg.airControl,
    dashDist,
    dashTime: cfg.dashTime,
    dashSpeed: dashDist / cfg.dashTime,
    dashCd: cfg.dashCd,
    airDashCount: cfg.airDashCount,
    fastFallMin: cfg.fastFallMin,
    fastFallMax: cfg.fastFallMax,
    turnRate: cfg.turnRate,
  };
}
