import { describe, it, expect } from 'vitest';
import { createAI, updateAI, type AIFighterView, type AITargetView } from '../src/ai';
import type { ArenaRuntime } from '../src/arena';
import { DIFFS } from '../src/config';
import { Rng } from '../src/sim/Rng';

function fakeArena(): ArenaRuntime {
  return {
    bounds: { type: 'circle', r: 16 },
    obstacles: [],
    platforms: [],
    updrafts: [],
    jumpPads: [],
  } as unknown as ArenaRuntime;
}

function views(): { self: AIFighterView; foe: AITargetView } {
  const base: AIFighterView = {
    x: -3, y: 0, z: 0, vy: 0, grounded: true, hp: 800, maxHp: 1000, energy: 50,
    prop: 100, maxProp: 100, jumpCount: 0, airDashCount: 0, airHitstun: 0, launchT: 0,
    state: 'idle', stateT: 0, castSkill: -1, castT: 0, mech: 'blade',
    skills: [0, 0, 0], dashCd: 0, alive: true, radius: 0.6, guard: false,
    od: 0, odT: 0, odUsed: false, burstUsed: false,
  };
  return {
    self: { ...base },
    foe: { ...base, x: 3, z: 0.5, mech: 'cannon', vx: 0.2, vz: -0.1 },
  };
}

function run(seed: number, steps: number, diffIdx = 1): string[] {
  const rng = new Rng(seed);
  const mem = createAI(rng);
  const { self, foe } = views();
  const arena = fakeArena();
  const out: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = i / 60;
    // move the fighters slowly so distance/aim branches vary
    self.x += 0.01;
    foe.x -= 0.005;
    const inp = updateAI(self, foe, [], arena, DIFFS[diffIdx], mem, t, 1 / 60, []);
    out.push(JSON.stringify(inp));
  }
  return out;
}

describe('AI seeded RNG', () => {
  it('createAI(rng) derives its initial state from the shared RNG', () => {
    const r1 = new Rng(777);
    const a = createAI(r1);
    expect(a.rng).toBe(r1);
    const expected = new Rng(777).next() < 0.5 ? 1 : -1;
    expect(a.strafeDir).toBe(expected);
  });

  it('createAI without a rng still yields a deterministic default seed', () => {
    const a = createAI();
    const b = createAI();
    expect(a.strafeDir).toBe(b.strafeDir);
    expect(a.rng.state).toBe(b.rng.state);
    expect(a.rng.next()).toBe(b.rng.next());
  });

  it('same seed produces identical decision streams', () => {
    const a = run(0x51a7c0de, 300);
    const b = run(0x51a7c0de, 300);
    expect(a).toEqual(b);
    // sanity: the AI is actually producing non-trivial inputs
    expect(a.some((s) => JSON.parse(s).mx !== 0 || JSON.parse(s).mz !== 0)).toBe(true);
  });

  it('different seeds diverge', () => {
    const a = run(1, 300);
    const b = run(2, 300);
    expect(a).not.toEqual(b);
  });

  it('AI decisions advance the shared RNG deterministically', () => {
    const r1 = new Rng(1234);
    const r2 = new Rng(1234);
    const m1 = createAI(r1);
    const m2 = createAI(r2);
    const v1 = views();
    const v2 = views();
    const arena = fakeArena();
    for (let i = 0; i < 180; i++) {
      updateAI(v1.self, v1.foe, [], arena, DIFFS[2], m1, i / 60, 1 / 60, []);
      updateAI(v2.self, v2.foe, [], arena, DIFFS[2], m2, i / 60, 1 / 60, []);
    }
    expect(m1.rng.state).toBe(m2.rng.state);
  });

  it('a dead fighter produces an empty input and does not consume the RNG', () => {
    const rng = new Rng(99);
    const mem = createAI(rng);
    const { self, foe } = views();
    self.alive = false;
    const state = rng.state;
    const inp = updateAI(self, foe, [], fakeArena(), DIFFS[1], mem, 0, 1 / 60, []);
    expect(inp.basic).toBe(false);
    expect(inp.q).toBe(false);
    expect(rng.state).toBe(state);
  });

  it('avoids an active vent hazard when standing inside it', () => {
    const rng = new Rng(5);
    const mem = createAI(rng);
    const { self, foe } = views();
    const arena = fakeArena();
    self.x = 0; self.z = 0; foe.x = 2; foe.z = 0;
    const vent = { id: 1, kind: 'vent', x: 0, z: 0, r: 2.5, hw: 0, hd: 0, period: 10, offset: 1.5, label: '' } as unknown as Parameters<typeof updateAI>[2][number];
    let movedOut = false;
    for (let i = 0; i < 60; i++) {
      const inp = updateAI(self, foe, [vent], arena, DIFFS[1], mem, i / 60, 1 / 60, []);
      if (Math.hypot(inp.mx, inp.mz) > 0.1) movedOut = true;
    }
    expect(movedOut).toBe(true);
  });
});
