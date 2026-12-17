import { describe, it, expect } from 'vitest';
import { groundAoeHits } from '../src/combat/HitQuery3D';
import { createScriptedBattle, placeFighters } from './combat-harness';

/**
 * v2.3.0 (COMBAT checklist #12 / #10): ground AOE height ceiling + slam whiff recovery window.
 */
describe('groundAoeHits height ceiling (§4 / checklist #12)', () => {
  it('hits targets on the floor inside the radius', () => {
    expect(groundAoeHits(0, 0, 2.4, 1.5, 0, 0, 0.5)).toBe(true);
  });

  it('ignores targets above the low-air ceiling even inside the radius', () => {
    expect(groundAoeHits(0, 0, 2.4, 1.5, 1.2, 0, 0.5)).toBe(false);
    expect(groundAoeHits(0, 0, 2.4, 0, 2.4, 0, 0.5)).toBe(false);
  });

  it('respects custom maxAirY and horizontal reach', () => {
    expect(groundAoeHits(0, 0, 2.4, 1.5, 1.2, 0, 0.5, 1.5)).toBe(true);
    expect(groundAoeHits(0, 0, 2.4, 5.0, 0, 0, 0.5)).toBe(false);
  });
});

describe('slam whiff leaves a longer recovery than hit (checklist #10)', () => {
  it('a whiffed slam increments slamWhiffs and keeps the attacker in recovery afterward', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 2.2);
    const a = h.battle.fighters[0];
    // Move the dummy far away so the landing blast whiffs.
    const d = h.battle.fighters[1];
    d.x = a.x + 9; d.z = a.z + 9;
    d.grounded = true;
    // Jump, then down+basic mid-air to slam.
    let landedWhiff = -1;
    let remainingAtLanding = 0;
    for (let f = 0; f < 140; f++) {
      const input = (() => {
        if (f === 0) return { jump: true, jumpHeld: true };
        if (f > 0 && f < 18) return { jumpHeld: true };
        if (f === 22) return { down: true, basic: true, basicPress: true };
        return undefined;
      })();
      h.step(1, input as Parameters<typeof h.step>[1]);
      if (landedWhiff < 0 && h.battle.getTrainingStats().slamWhiffs > 0) {
        landedWhiff = f;
        remainingAtLanding = a.attackDur - a.attackT;
      }
    }
    const st = h.battle.getTrainingStats();
    expect(st.slamAttempts).toBeGreaterThanOrEqual(1);
    expect(st.slamWhiffs).toBe(1);
    expect(landedWhiff).toBeGreaterThan(0);
    // Whiffed slam locks the attacker in a long recovery (whiffRecover 0.25s vs hitRecover 0.13s).
    expect(remainingAtLanding).toBeGreaterThanOrEqual(0.15);
    for (let f = 0; f < 30; f++) h.step(1);
    expect(a.state).toBe('idle');
    expect(a.grounded).toBe(true);
  });

  it('an airborne down+basic just before landing still triggers a slam exactly once (checklist #2)', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 2.2);
    const a = h.battle.fighters[0];
    let pressed = false;
    let pressedAirborne = false;
    for (let f = 0; f < 150; f++) {
      let input: Record<string, unknown> | undefined;
      if (f === 0) input = { jump: true, jumpHeld: true };
      else if (f > 0 && f < 12) input = { jumpHeld: true };
      if (!pressed && f > 10 && !a.grounded && a.y > 0.05 && a.y < 0.35 && a.vy < 0) {
        input = { down: true, basic: true, basicPress: true };
        pressed = true;
        pressedAirborne = !a.grounded;
      }
      h.step(1, input as Parameters<typeof h.step>[1]);
    }
    expect(pressed).toBe(true);
    expect(pressedAirborne).toBe(true);
    const st = h.battle.getTrainingStats();
    const slams = h.analytics.filter((r) => r.type === 'slam_use');
    expect(slams).toHaveLength(1);
    expect(st.slamAttempts).toBe(1);
    // No delayed ground re-trigger after landing.
    expect(a.grounded).toBe(true);
    expect(a.state).toBe('idle');
    expect(a.diveUsed).toBe(false);
  });
});
