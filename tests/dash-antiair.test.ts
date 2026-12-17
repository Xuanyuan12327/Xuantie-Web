import { describe, it, expect } from 'vitest';
import { createScriptedBattle, placeFighters, type ScriptedBattle } from './combat-harness';
import { BODY_CENTER } from '../src/physics/VerticalMovement';

/**
 * v2.3.0 (COMBAT checklist #14): every melee mech now has a dedicated anti-air;
 * dash's up-aimed slash launches grounded targets (finisher launches higher).
 */
function runDashBasic(opts: { aimUp: boolean; presses?: number }): { h: ScriptedBattle; maxY: number; hit: number; finalGrounded: boolean; sawAirborne: boolean } {
  const h = createScriptedBattle({ p1: 'dash', p2: 'tank', mode: 'training' });
  placeFighters(h.battle, 2.0);
  const d = h.battle.fighters[1];
  const hp0 = d.hp;
  let maxY = 0;
  let sawAirborne = false;
  const inputAt = (f: number): Record<string, unknown> | undefined => {
    const pressFrames = [0, 14, 28].slice(0, opts.presses ?? 1);
    const o: Record<string, unknown> = {};
    if (pressFrames.includes(f)) { o.basic = true; o.basicPress = true; }
    if (opts.aimUp) {
      o.aimX = d.x; o.aimZ = d.z;
      o.aimY = d.y + BODY_CENTER + 1.5;
    }
    return Object.keys(o).length ? o : undefined;
  };
  for (let f = 0; f < 80; f++) {
    h.step(1, inputAt(f) as Parameters<ScriptedBattle['step']>[1]);
    maxY = Math.max(maxY, d.y);
    if (!d.grounded) sawAirborne = true;
  }
  return { h, maxY, hit: hp0 - d.hp, finalGrounded: d.grounded, sawAirborne };
}

describe('dash anti-air (COMBAT §6.2 #14)', () => {
  it('dash up-aimed basic launches a grounded target off the floor', () => {
    const { maxY, hit, sawAirborne } = runDashBasic({ aimUp: true });
    expect(hit).toBeGreaterThan(0);
    expect(sawAirborne).toBe(true);
    expect(maxY).toBeGreaterThan(0.1);
  });

  it('dash flat-aimed basic keeps the target grounded (no accidental launch)', () => {
    const { maxY, hit, finalGrounded, sawAirborne } = runDashBasic({ aimUp: false });
    expect(hit).toBeGreaterThan(0);
    expect(sawAirborne).toBe(false);
    expect(maxY).toBeLessThan(0.05);
    expect(finalGrounded).toBe(true);
  });
});
