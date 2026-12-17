import { describe, it, expect } from 'vitest';
import { createScriptedBattle, placeFighters } from './combat-harness';

describe('Training dummy · dodge mode (battle.dummyInput)', () => {
  it('dashes away from an attacking player: observable dash state and displacement', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank' });
    const b = h.battle;
    placeFighters(b, 2.4);
    b.setDummyMode('dodge');
    const p = b.fighters[0], d = b.fighters[1];
    const start = { x: d.x, z: d.z, gap: Math.hypot(d.x - p.x, d.z - p.z) };

    // No threat: dodge stays still (unlike move / airmove modes).
    h.step(30);
    expect(d.state).not.toBe('dash');
    expect(Math.hypot(d.x - start.x, d.z - start.z)).toBeLessThan(0.05);

    // Player starts a melee swing aimed at the dummy: it should dash away.
    h.step(1, { basicPress: true, basic: true });
    let dashFrames = 0;
    let maxGap = start.gap;
    for (let i = 0; i < 36; i++) {
      h.step(1, i < 2 ? { basic: true } : {});
      if (d.state === 'dash') dashFrames++;
      maxGap = Math.max(maxGap, Math.hypot(d.x - p.x, d.z - p.z));
    }
    const moved = Math.hypot(d.x - start.x, d.z - start.z);
    expect(dashFrames).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(2.0);
    expect(maxGap).toBeGreaterThan(start.gap + 1.5);
  });

  it('gates repeat dashes by cooldown and keeps the dummy inside the arena bounds', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank' });
    const b = h.battle;
    placeFighters(b, 2.2);
    b.setDummyMode('dodge');
    const p = b.fighters[0], d = b.fighters[1];

    let entries = 0, dashFrames = 0, prevDash = false;
    for (let i = 0; i < 240; i++) {
      // Chasing attacker held in attack startup (telegraphs forever, never connects).
      p.x = d.x - 2.2; p.z = d.z; p.yaw = Math.PI / 2;
      p.state = 'attack'; p.attackT = 0.01; p.attackDur = 999; p.attackMove = 0;
      p.actionHit = false; p.actionBlocked = false;
      h.step(1, { aimX: d.x, aimZ: d.z });
      const inDash = d.state === 'dash';
      if (inDash) dashFrames++;
      if (inDash && !prevDash) entries++;
      prevDash = inDash;
    }

    // 4s of constant pressure → dash only after each cooldown, never a permanent dash.
    expect(entries).toBeGreaterThanOrEqual(2);
    expect(entries).toBeLessThanOrEqual(3);
    expect(dashFrames).toBeLessThan(80);

    const bd = b.arena.bounds;
    if (bd.type === 'circle') {
      expect(Math.hypot(d.x, d.z)).toBeLessThanOrEqual(bd.r - d.radius);
    } else {
      expect(Math.abs(d.x)).toBeLessThanOrEqual(bd.hw - d.radius);
      expect(Math.abs(d.z)).toBeLessThanOrEqual(bd.hd - d.radius);
    }
  });

  it('leaves stand and move dummy modes unchanged (no dash added)', () => {
    // stand: takes the same scripted swing but never enters dash.
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank' });
    placeFighters(h.battle, 2.4);
    h.battle.setDummyMode('stand');
    const d = h.battle.fighters[1];
    h.step(1, { basicPress: true, basic: true });
    let standDash = false;
    for (let i = 0; i < 36; i++) {
      h.step(1, i < 2 ? { basic: true } : {});
      if (d.state === 'dash') standDash = true;
    }
    expect(standDash).toBe(false);

    // move: strafes sideways as before, never dashes.
    const h2 = createScriptedBattle({ p1: 'blade', p2: 'tank' });
    placeFighters(h2.battle, 3.2);
    h2.battle.setDummyMode('move');
    const d2 = h2.battle.fighters[1];
    const sx = d2.x, sz = d2.z;
    let moveDash = false;
    for (let i = 0; i < 60; i++) {
      h2.step(1);
      if (d2.state === 'dash') moveDash = true;
    }
    expect(moveDash).toBe(false);
    expect(Math.hypot(d2.x - sx, d2.z - sz)).toBeGreaterThan(0.5);
  });
});
