import { describe, it, expect } from 'vitest';
import {
  LOCOMOTION_BASE, MECH_LOCOMOTION, MECH_BODY_HEIGHT, jumpVelocity, resolveLocomotion,
} from '../src/combat/config/locomotion';
import { BODY_HEIGHT } from '../src/physics/VerticalMovement';
import { MECHS } from '../src/config';

const MECHS_LIST = ['blade', 'cannon', 'tank', 'dash'] as const;

describe('locomotion config (§7.1 / §7.3)', () => {
  it('LOCOMOTION_BASE matches the exact §7.1 table', () => {
    expect(LOCOMOTION_BASE.maxSpeedH).toBe(3.2);
    expect(LOCOMOTION_BASE.accelH).toBe(14);
    expect(LOCOMOTION_BASE.frictionH).toBe(18);
    expect(LOCOMOTION_BASE.jumpHeightH).toBe(1.1);
    expect(LOCOMOTION_BASE.jumpHoldHeightH).toBe(1.6);
    expect(LOCOMOTION_BASE.gravityH).toBe(22);
    expect(LOCOMOTION_BASE.airControl).toBe(0.65);
    expect(LOCOMOTION_BASE.dashDistH).toBe(2.4);
    expect(LOCOMOTION_BASE.dashTime).toBe(0.16);
    expect(LOCOMOTION_BASE.dashCd).toBe(0.55);
    expect(LOCOMOTION_BASE.airDashCount).toBe(1);
    expect(LOCOMOTION_BASE.fastFallMin).toBe(1.8);
    expect(LOCOMOTION_BASE.fastFallMax).toBe(2.4);
    expect(LOCOMOTION_BASE.turnRate).toBe(18);
  });

  it('jumpVelocity derives v0 = sqrt(2gh)', () => {
    expect(jumpVelocity(22, 1.1)).toBeCloseTo(Math.sqrt(48.4), 10);
    expect(jumpVelocity(46.2, 2.31)).toBeCloseTo(Math.sqrt(2 * 46.2 * 2.31), 10);
    for (const [g, h] of [[9.8, 1], [25, 2.5], [46.2, 3.36]] as const) {
      const v = jumpVelocity(g, h);
      expect((v * v) / (2 * g)).toBeCloseTo(h, 9);
    }
    expect(jumpVelocity(0, 5)).toBe(0);
  });

  it('resolveLocomotion converts H-based units to absolute values', () => {
    const H = MECH_BODY_HEIGHT;
    expect(H).toBe(BODY_HEIGHT);
    for (const mech of MECHS_LIST) {
      const cfg = MECH_LOCOMOTION[mech];
      const r = resolveLocomotion(mech, H);
      expect(r.maxSpeed).toBeCloseTo(H * cfg.maxSpeedH, 9);
      expect(r.accel).toBeCloseTo(H * cfg.accelH, 9);
      expect(r.friction).toBeCloseTo(H * cfg.frictionH, 9);
      expect(r.gravity).toBeCloseTo(H * cfg.gravityH, 9);
      expect(r.dashDist).toBeCloseTo(H * cfg.dashDistH, 9);
      expect(r.dashTime).toBe(cfg.dashTime);
      expect(r.dashSpeed).toBeCloseTo(r.dashDist / r.dashTime, 9);
      expect(r.airControl).toBe(cfg.airControl);
      expect(r.dashCd).toBe(cfg.dashCd);
      expect(r.airDashCount).toBe(cfg.airDashCount);
      expect(r.fastFallMin).toBe(cfg.fastFallMin);
      expect(r.fastFallMax).toBe(cfg.fastFallMax);
      expect(r.turnRate).toBe(cfg.turnRate);
      expect(r.jumpVel).toBeCloseTo(jumpVelocity(r.gravity, H * cfg.jumpHeightH), 9);
      expect(r.jumpHoldVel).toBeCloseTo(jumpVelocity(r.gravity, H * cfg.jumpHoldHeightH), 9);
      expect(r.jumpHoldVel).toBeGreaterThanOrEqual(r.jumpVel);
    }
  });

  it('scales linearly with mech height', () => {
    for (const mech of MECHS_LIST) {
      const a = resolveLocomotion(mech, 2.1);
      const b = resolveLocomotion(mech, 3.15);
      expect(b.maxSpeed).toBeCloseTo(a.maxSpeed * 1.5, 9);
      expect(b.accel).toBeCloseTo(a.accel * 1.5, 9);
      expect(b.friction).toBeCloseTo(a.friction * 1.5, 9);
      expect(b.gravity).toBeCloseTo(a.gravity * 1.5, 9);
      expect(b.dashDist).toBeCloseTo(a.dashDist * 1.5, 9);
      expect(b.dashSpeed).toBeCloseTo(a.dashSpeed * 1.5, 9);
      expect(b.jumpVel).toBeCloseTo(a.jumpVel * 1.5, 9);
      expect(b.jumpHoldVel).toBeCloseTo(a.jumpHoldVel * 1.5, 9);
    }
    expect(resolveLocomotion('blade')).toEqual(resolveLocomotion('blade', MECH_BODY_HEIGHT));
  });

  it('mech differences follow §7.3 identities', () => {
    const blade = MECH_LOCOMOTION.blade;
    const cannon = MECH_LOCOMOTION.cannon;
    const tank = MECH_LOCOMOTION.tank;
    const dash = MECH_LOCOMOTION.dash;
    // blade keeps the §7.1 baseline for ground config
    for (const k of ['maxSpeedH', 'accelH', 'frictionH', 'jumpHeightH', 'jumpHoldHeightH', 'gravityH', 'dashDistH', 'dashTime', 'dashCd', 'fastFallMin', 'fastFallMax', 'turnRate'] as const) {
      expect(blade[k], `blade.${k}`).toBe(LOCOMOTION_BASE[k]);
    }
    // dash: faster turn, lower friction, more air dashes, higher speed
    expect(dash.turnRate).toBeGreaterThan(blade.turnRate);
    expect(dash.frictionH).toBeLessThan(blade.frictionH);
    expect(dash.airDashCount).toBeGreaterThanOrEqual(2);
    expect(dash.airDashCount).toBeGreaterThan(blade.airDashCount);
    expect(dash.maxSpeedH).toBeGreaterThan(blade.maxSpeedH);
    expect(dash.accelH).toBeGreaterThan(blade.accelH);
    expect(dash.dashCd).toBeLessThan(blade.dashCd);
    // tank: slower accel/dash, higher friction, slower turn
    expect(tank.accelH).toBeLessThan(blade.accelH);
    expect(tank.maxSpeedH).toBeLessThan(blade.maxSpeedH);
    expect(tank.dashDistH).toBeLessThan(blade.dashDistH);
    expect(tank.frictionH).toBeGreaterThan(blade.frictionH);
    expect(tank.turnRate).toBeLessThan(blade.turnRate);
    expect(tank.dashCd).toBeGreaterThan(blade.dashCd);
    // cannon: slower ground, longer air hang is handled by hover elsewhere
    expect(cannon.maxSpeedH).toBeLessThan(blade.maxSpeedH);
    expect(cannon.frictionH).toBeLessThan(blade.frictionH);
    expect(cannon.turnRate).toBeLessThan(blade.turnRate);
    // resolved comparisons agree
    const rb = resolveLocomotion('blade', 2.1);
    expect(resolveLocomotion('dash', 2.1).turnRate).toBeGreaterThan(rb.turnRate);
    expect(resolveLocomotion('tank', 2.1).accel).toBeLessThan(rb.accel);
    expect(resolveLocomotion('dash', 2.1).airDashCount).toBeGreaterThanOrEqual(2);
    expect(resolveLocomotion('cannon', 2.1).maxSpeed).toBeLessThan(rb.maxSpeed);
  });

  it('vertical values merge from MECH_MOBILITY where present', () => {
    const blade = resolveLocomotion('blade', 2.1);
    const cannon = resolveLocomotion('cannon', 2.1);
    const tank = resolveLocomotion('tank', 2.1);
    const dash = resolveLocomotion('dash', 2.1);
    expect(blade.airControl).toBeCloseTo(0.84, 9);
    expect(cannon.airControl).toBeCloseTo(0.6, 9);
    expect(tank.airControl).toBeCloseTo(0.5, 9);
    expect(dash.airControl).toBeCloseTo(0.92, 9);
    expect(dash.airDashCount).toBe(2);
    expect(blade.airDashCount).toBe(1);
  });

  it('resolved blade ground speed stays within 25% of the existing battle speed', () => {
    const resolved = resolveLocomotion('blade', 2.1);
    const existing = MECHS.blade.speed;
    expect(existing).toBe(8.2);
    expect(Math.abs(resolved.maxSpeed - existing) / existing).toBeLessThanOrEqual(0.25);
  });
});
