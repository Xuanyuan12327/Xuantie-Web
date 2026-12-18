import { describe, expect, it } from 'vitest';
import { MECH_ORDER } from '../src/config';
import { meta } from '../src/meta/Store';
import {
  createDemoGate,
  DEMO_ALLOWED_MECHS,
  migrateDemoSaveToFull,
} from '../src/platform/DemoConfig';

describe('S46 Act 1 Free Demo Gate & Lossless 1.0 Save Inheritance', () => {
  it('enforces 3 starter mechs, Act 1 only, Risk 0-1 only in Demo mode while keeping full access in 1.0', () => {
    const demo = createDemoGate(true);
    expect(DEMO_ALLOWED_MECHS).toEqual(['blade', 'cannon', 'tank']);
    expect(demo.canPickMech('blade')).toBe(true);
    expect(demo.canPickMech('cannon')).toBe(true);
    expect(demo.canPickMech('tank')).toBe(true);
    for (const locked of ['dash', 'falcon', 'anvil', 'wolf'] as const) {
      expect(demo.canPickMech(locked)).toBe(false);
    }

    expect(demo.canEnterAct(1)).toBe(true);
    expect(demo.canEnterAct(2)).toBe(false);
    expect(demo.canEnterAct(4)).toBe(false);
    expect(demo.canSelectRisk(0)).toBe(true);
    expect(demo.canSelectRisk(1)).toBe(true);
    expect(demo.canSelectRisk(2)).toBe(false);
    expect(demo.canPlayCoop()).toBe(true);
    expect(demo.canPlayAct1BossRush()).toBe(true);

    const full = createDemoGate(false);
    for (const m of MECH_ORDER) expect(full.canPickMech(m)).toBe(true);
    expect(full.canEnterAct(4)).toBe(true);
    expect(full.canSelectRisk(6)).toBe(true);
  });

  it('migrates Demo saves losslessly into full 1.0 Profile keeping coins, codex, and stats', () => {
    meta.resetAll();
    meta.setName('DemoPioneer');
    meta.p.coins = 460;
    meta.recordCodexEntry('boss', 'zhenyue_remnant');
    meta.recordCodexEntry('card', 'a1_b_crimson_arc');

    const rawDemo = JSON.stringify(meta.p);
    const migrated = migrateDemoSaveToFull(rawDemo);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.profile.name).toBe('DemoPioneer');
      expect(migrated.profile.coins).toBe(460);
      expect(migrated.profile.armory.codexBosses).toContain('zhenyue_remnant');
      expect(migrated.profile.armory.codexCards).toContain('a1_b_crimson_arc');
    }
  });
});
