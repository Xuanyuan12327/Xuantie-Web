import { describe, it, expect } from 'vitest';
import {
  PVE_RISKS, PVE_UPGRADES, PVE_MECH_POOL, pveWaveDef, rollPveUpgrades, pveRewardSummary,
} from '../src/pve/Pve';

describe('PvE data & determinism', () => {
  it('exposes three risk tiers with increasing rewards', () => {
    expect(PVE_RISKS.length).toBe(3);
    expect(PVE_RISKS[2].reward).toBeGreaterThan(PVE_RISKS[0].reward);
    expect(PVE_RISKS[2].dmgMul).toBeGreaterThan(PVE_RISKS[1].dmgMul);
    expect(PVE_MECH_POOL).toEqual(['blade', 'cannon', 'tank', 'dash', 'falcon', 'anvil', 'wolf']);
  });

  it('wave composition is deterministic per (seed, wave, risk)', () => {
    for (let wave = 1; wave <= 12; wave++) {
      expect(pveWaveDef(wave, 1, 4242)).toEqual(pveWaveDef(wave, 1, 4242));
    }
    expect(pveWaveDef(3, 1, 1).mech).not.toBe(undefined);
  });

  it('marks elites every 5th wave and bosses every 10th wave', () => {
    expect(pveWaveDef(1, 0, 7).elite).toBe(false);
    expect(pveWaveDef(5, 0, 7).elite).toBe(true);
    expect(pveWaveDef(5, 0, 7).boss).toBe(false);
    expect(pveWaveDef(10, 0, 7).boss).toBe(true);
    expect(pveWaveDef(10, 0, 7).elite).toBe(false);
    expect(pveWaveDef(10, 0, 7).title).toContain('Boss');
    expect(pveWaveDef(5, 0, 7).title).toContain('精英');
    expect(pveWaveDef(4, 0, 7).title).toContain('第 4 波');
  });

  it('early waves use fixed tutorial mechs', () => {
    expect(pveWaveDef(1, 0, 99).mech).toBe('blade');
    expect(pveWaveDef(2, 0, 99).mech).toBe('dash');
  });

  it('scaling grows with wave and risk and clamps out-of-range risk', () => {
    const w1 = pveWaveDef(1, 0, 5);
    const w3 = pveWaveDef(3, 0, 5);
    expect(w3.hpMul).toBeGreaterThan(w1.hpMul);
    expect(w3.dmgMul).toBeGreaterThan(w1.dmgMul);
    expect(pveWaveDef(3, 2, 5).hpMul).toBeGreaterThan(pveWaveDef(3, 0, 5).hpMul);
    expect(pveWaveDef(3, 99, 5)).toEqual(pveWaveDef(3, 2, 5));
    expect(pveWaveDef(3, -4, 5)).toEqual(pveWaveDef(3, 0, 5));
    expect(pveWaveDef(1, 0, 5).diff).toBe(0);
    expect(pveWaveDef(5, 0, 5).diff).toBe(1);
    expect(pveWaveDef(9, 0, 5).diff).toBe(2);
    expect(pveWaveDef(1, 2, 5).diff).toBe(1);
  });

  it('boss and elite affixes are populated', () => {
    expect(pveWaveDef(10, 0, 1).affix).toContain('镇域核心');
    expect(pveWaveDef(5, 0, 1).affix).toContain('精英');
    expect(pveWaveDef(3, 0, 1).affix).toBe('');
  });

  it('upgrade rolls are deterministic, distinct and mech-appropriate', () => {
    const a = rollPveUpgrades('blade', [], 123, 1);
    const b = rollPveUpgrades('blade', [], 123, 1);
    expect(a.map(u => u.id)).toEqual(b.map(u => u.id));
    expect(a.length).toBe(3);
    expect(new Set(a.map(u => u.id)).size).toBe(3);
    for (const u of a) expect(u.mech === 'blade' || u.mech === 'any').toBe(true);
    expect(a.some(u => u.mech === 'blade')).toBe(true);
  });

  it('upgrade rolls exclude owned upgrades and shrink the pool', () => {
    const first = rollPveUpgrades('cannon', [], 77, 2).map(u => u.id);
    const second = rollPveUpgrades('cannon', first, 77, 3);
    for (const id of second.map(u => u.id)) expect(first).not.toContain(id);
    const specific = PVE_UPGRADES.filter(u => u.mech === 'cannon').map(u => u.id);
    const remaining = rollPveUpgrades('cannon', specific, 77, 4);
    expect(remaining.length).toBe(3);
    for (const u of remaining) expect(u.mech).toBe('any');
  });

  it('reward summary scales with wave and risk', () => {
    const base = pveRewardSummary(1, 0);
    const later = pveRewardSummary(5, 0);
    const risky = pveRewardSummary(5, 2);
    expect(later.xp).toBeGreaterThan(base.xp);
    expect(risky.coins).toBeGreaterThan(later.coins);
    expect(pveRewardSummary(0, 0).xp).toBeGreaterThan(0);
    expect(pveRewardSummary(3, 99)).toEqual(pveRewardSummary(3, 2));
  });
});
