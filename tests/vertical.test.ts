import { describe, it, expect } from 'vitest';
import {
  MECH_MOBILITY, makeVerticalBody, integrateVertical, MAX_PROPULSION, PROP_REGEN, PROP_REGEN_DELAY,
  BODY_CENTER, BODY_HEIGHT,
} from '../src/physics/VerticalMovement';

const DT = 1 / 60;

describe('VerticalMovement', () => {
  it('all mechs define the full mobility contract', () => {
    for (const id of ['blade', 'cannon', 'tank', 'dash'] as const) {
      const m = MECH_MOBILITY[id];
      expect(m.gravity).toBeGreaterThan(0);
      expect(m.jumpSpeed).toBeGreaterThan(0);
      expect(m.maxJumpHeight).toBeGreaterThan(m.minJumpHeight);
      expect(m.maxFall).toBeGreaterThan(0);
    }
    expect(BODY_HEIGHT).toBeCloseTo(2.1);
    expect(BODY_CENTER).toBeCloseTo(BODY_HEIGHT / 2);
  });

  it('grounded body resets air resources and regenerates propulsion', () => {
    const b = makeVerticalBody();
    b.prop = 40;
    b.fastFall = true;
    b.hovering = true;
    b.jumpHoldT = 0.2;
    b.coyoteT = 0;
    const r = integrateVertical(b, MECH_MOBILITY.blade, { jumpHeld: false, quickFall: false }, DT);
    expect(r).toEqual({ hovered: false, cut: false, justFastFell: false });
    expect(b.fastFall).toBe(false);
    expect(b.hovering).toBe(false);
    expect(b.jumpHoldT).toBe(0);
    expect(b.coyoteT).toBe(MECH_MOBILITY.blade.coyoteTime);
    expect(b.prop).toBeCloseTo(40 + PROP_REGEN * DT, 6);
  });

  it('propulsion regen waits for the delay and never exceeds max', () => {
    const b = makeVerticalBody();
    b.prop = 90;
    b.propDelay = 0.2;
    integrateVertical(b, MECH_MOBILITY.blade, { jumpHeld: false, quickFall: false }, DT);
    expect(b.prop).toBe(90);
    b.propDelay = 0.001;
    integrateVertical(b, MECH_MOBILITY.blade, { jumpHeld: false, quickFall: false }, DT);
    integrateVertical(b, MECH_MOBILITY.blade, { jumpHeld: false, quickFall: false }, DT);
    expect(b.prop).toBeGreaterThan(90);
    b.prop = MAX_PROPULSION - 0.01;
    b.propDelay = 0;
    integrateVertical(b, MECH_MOBILITY.blade, { jumpHeld: false, quickFall: false }, DT);
    expect(b.prop).toBe(MAX_PROPULSION);
  });

  it('holding jump during rise reduces gravity; releasing cuts upward speed once', () => {
    const mob = MECH_MOBILITY.blade;
    const held = makeVerticalBody();
    const cut = makeVerticalBody();
    for (const b of [held, cut]) {
      b.grounded = false;
      b.vy = 10;
      b.jumpHoldT = mob.holdTime;
    }
    integrateVertical(held, mob, { jumpHeld: true, quickFall: false }, DT);
    const r = integrateVertical(cut, mob, { jumpHeld: false, quickFall: false }, DT);
    expect(held.vy).toBeGreaterThan(cut.vy);
    expect(r.cut).toBe(true);
    expect(cut.jumpHoldT).toBe(0);
    expect(cut.vy).toBeCloseTo(10 * mob.releaseCut - mob.gravity * DT, 5);
  });

  it('air hitstun ignores jump hold and quick fall, and decays', () => {
    const mob = MECH_MOBILITY.blade;
    const b = makeVerticalBody();
    b.grounded = false;
    b.vy = 0;
    b.airHitstun = 0.2;
    b.jumpHoldT = 0.2;
    b.fastFall = false;
    const r = integrateVertical(b, mob, { jumpHeld: true, quickFall: true }, DT);
    expect(r.hovered).toBe(false);
    expect(r.cut).toBe(false);
    expect(b.fastFall).toBe(false);
    expect(b.jumpHoldT).toBe(0);
    expect(b.airHitstun).toBeCloseTo(0.2 - DT, 6);
    expect(b.vy).toBeCloseTo(-mob.gravity * DT, 5);
  });

  it('quick fall triggers once and clamps to fastFallSpeed', () => {
    const mob = MECH_MOBILITY.dash;
    const b = makeVerticalBody();
    b.grounded = false;
    b.vy = -1;
    const first = integrateVertical(b, mob, { jumpHeld: false, quickFall: true }, DT);
    expect(first.justFastFell).toBe(true);
    expect(b.fastFall).toBe(true);
    for (let i = 0; i < 60; i++) integrateVertical(b, mob, { jumpHeld: false, quickFall: true }, DT);
    expect(b.vy).toBeGreaterThanOrEqual(-mob.fastFallSpeed - 1e-9);
    expect(b.vy).toBeLessThan(-mob.maxFall);
  });

  it('normal fall clamps at maxFall', () => {
    const mob = MECH_MOBILITY.tank;
    const b = makeVerticalBody();
    b.grounded = false;
    b.vy = 0;
    for (let i = 0; i < 600; i++) integrateVertical(b, mob, { jumpHeld: false, quickFall: false }, DT);
    expect(b.vy).toBeCloseTo(-mob.maxFall, 4);
  });

  it('cannon hover costs propulsion, sets regen delay and uses hoverMaxFall', () => {
    const mob = MECH_MOBILITY.cannon;
    expect(mob.hover).toBe(true);
    const b = makeVerticalBody();
    b.grounded = false;
    b.y = 6;
    b.vy = 0.2;
    b.prop = 80;
    const r = integrateVertical(b, mob, { jumpHeld: true, quickFall: false }, DT);
    expect(r.hovered).toBe(true);
    expect(b.hovering).toBe(true);
    expect(b.prop).toBeCloseTo(80 - mob.hoverCost * DT, 5);
    expect(b.propDelay).toBeCloseTo(PROP_REGEN_DELAY, 5);
    for (let i = 0; i < 120; i++) integrateVertical(b, mob, { jumpHeld: true, quickFall: false }, DT);
    expect(b.vy).toBeGreaterThanOrEqual(-mob.hoverMaxFall - 1e-6);
    expect(b.prop).toBeLessThan(80);
    for (let i = 0; i < 360; i++) integrateVertical(b, mob, { jumpHeld: true, quickFall: false }, DT);
    expect(b.prop).toBe(0);
    expect(b.vy).toBeLessThan(-mob.hoverMaxFall);
  });

  it('grounded bodies cannot hover or fast-fall', () => {
    const mob = MECH_MOBILITY.cannon;
    const b = makeVerticalBody();
    b.y = 0;
    for (let i = 0; i < 30; i++) {
      const r = integrateVertical(b, mob, { jumpHeld: true, quickFall: true }, DT);
      expect(r.hovered).toBe(false);
      expect(r.justFastFell).toBe(false);
    }
    expect(b.hovering).toBe(false);
    expect(b.fastFall).toBe(false);
  });
});
