import { describe, it, expect } from 'vitest';
import { meleeHits, downwardMeleeHits } from '../src/combat/HitQuery3D';

describe('HitQuery3D pitch-aware melee sector', () => {
  it('flat pitch keeps the original horizontal/vertical behavior', () => {
    // attacker at y=0, target standing in front (center 0.5 above ground)
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 2.0, 0.5)).toBe(true);
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 3.2, 0.5)).toBe(true);
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 4.5, 0.5)).toBe(false);
    // target 3 units above ground is outside the flat vertical window
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 3.0, 1.5, 0.5)).toBe(false);
  });

  it('upward pitch extends vertical reach to airborne targets', () => {
    const hit = meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 3.2, 1.5, 0.5, 0.8);
    expect(hit).toBe(true);
    // ground target stays hittable too
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 1.8, 0.5, 0.8)).toBe(true);
  });

  it('downward pitch shortens horizontal reach and lowers the vertical window', () => {
    const near = meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 2.0, 0.5, -0.9);
    expect(near).toBe(true);
    // at full downward pitch horizontal range shrinks to 60% => 2.04 + radius 0.5 = 2.54
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 2.9, 0.5, -0.9)).toBe(false);
    // flat pitch hits the same distance
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 2.9, 0.5, 0)).toBe(true);
    // target high above is missed when aiming down
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 3.0, 1.2, 0.5, -0.9)).toBe(false);
  });

  it('pitch is clamped to ±0.9 so extreme values stay stable', () => {
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 3.2, 1.5, 0.5, 5) === meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 3.2, 1.5, 0.5, 0.9)).toBe(true);
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 2.9, 0.5, -5) === meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, 2.9, 0.5, -0.9)).toBe(true);
  });

  it('respects facing arc and horizontal outside range', () => {
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 0, 0, -2.0, 0.5)).toBe(false);
    expect(meleeHits(0, 0, 0, 0, 1, 3.4, 120, 4.5, 0, 0.2, 0.5)).toBe(false);
  });
});

describe('HitQuery3D downwardMeleeHits (air slam dive)', () => {
  it('hits a grounded target below the attacker within reach and radius', () => {
    expect(downwardMeleeHits(0, 2.0, 0, 0, 0, 0, 0.5, 1.7, 1.25)).toBe(true);
  });

  it('misses when the target is too high above the dive capsule', () => {
    // attacker at y=6, reach 1.7 => capsule covers 4.3..6.35; target 0..1.8 => huge gap
    expect(downwardMeleeHits(0, 6.0, 0, 0, 0, 0, 0.5, 1.7, 1.25)).toBe(false);
  });

  it('misses horizontally outside the hit radius', () => {
    // horizontal gap = 3.0 - 0.5 = 2.5 > radius 1.25
    expect(downwardMeleeHits(0, 2.0, 0, 3.0, 0, 0, 0.5, 1.7, 1.25)).toBe(false);
    // gap = 1.4 - 0.5 = 0.9 <= radius 1.25
    expect(downwardMeleeHits(0, 2.0, 0, 1.4, 0, 0, 0.5, 1.7, 1.25)).toBe(true);
  });

  it('hits airborne targets overlapping the vertical capsule', () => {
    // attacker at y=4, capsule 2.3..4.35; target at y=3 covers 3..4.8
    expect(downwardMeleeHits(0, 4.0, 0, 0.5, 3.0, 0, 0.5, 1.7, 1.0)).toBe(true);
    // target slightly below capsule bottom: gap 0.1 within radius
    expect(downwardMeleeHits(0, 4.0, 0, 0, 1.6, 0, 0.5, 1.7, 1.0)).toBe(true);
  });

  it('larger slam radius covers wider horizontal miss distances', () => {
    // tank-ish radius 1.55: gap 1.9 - 0.5 = 1.4 <= 1.55 hits, blade 1.25 misses
    expect(downwardMeleeHits(0, 2.0, 0, 1.9, 0, 0, 0.5, 1.9, 1.55)).toBe(true);
    expect(downwardMeleeHits(0, 2.0, 0, 1.9, 0, 0, 0.5, 1.7, 1.25)).toBe(false);
  });
});
