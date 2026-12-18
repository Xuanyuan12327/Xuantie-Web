import { describe, expect, it } from 'vitest';
import {
  ARMORY_ITEMS,
  buyArmoryItem,
  computeCodexCompletion,
  createDefaultArmoryProfile,
  HANGAR_THEMES,
  HONOR_MILESTONES,
  isSkinUnlocked,
  MECH_UNLOCK_MILESTONES,
  MERCY_TALENTS,
  PREMIUM_PASS_ENABLED,
  unlockHonorMilestone,
  upgradeMercyTalent,
} from '../src/meta/ArmoryMeta';
import { meta } from '../src/meta/Store';

describe('S31 Meta Store Buy-to-Play Refactor, Armory & 7-Mech Codex', () => {
  it('disables premium battlepass and validates 7-mech milestones & 3 capped mercy talents', () => {
    expect(PREMIUM_PASS_ENABLED).toBe(false);
    expect(MECH_UNLOCK_MILESTONES).toHaveLength(7);
    expect(MERCY_TALENTS).toHaveLength(3);
    expect(HANGAR_THEMES).toHaveLength(4);

    const starters = MECH_UNLOCK_MILESTONES.filter((m) => m.unlockedByDefault).map((m) => m.mech);
    expect(starters).toEqual(['blade', 'cannon', 'tank']);

    const wolfDef = MECH_UNLOCK_MILESTONES.find((m) => m.mech === 'wolf')!;
    expect(wolfDef.checkUnlocked({ normalClears: 1, parries: 20, maxRisk: 0, bossesDefeated: 4 })).toBe(false);
    expect(wolfDef.checkUnlocked({ normalClears: 1, parries: 20, maxRisk: 3, bossesDefeated: 4 })).toBe(true);

    const armory = createDefaultArmoryProfile();
    let coins = 1000;
    for (let i = 0; i < 3; i++) {
      const r = upgradeMercyTalent(armory, coins, 'emergency_armor');
      expect(r.ok).toBe(true);
      if (r.ok) coins = r.newCoins;
    }
    expect(armory.talents.emergency_armor).toBe(3);
    const overCap = upgradeMercyTalent(armory, coins, 'emergency_armor');
    expect(overCap.ok).toBe(false);
    if (!overCap.ok) expect(overCap.reason).toBe('maxed');
  });

  it('supports Armory purchases, non-purchasable Honor milestones, and Codex completion %', () => {
    const armory = createDefaultArmoryProfile();
    expect(ARMORY_ITEMS.filter((i) => i.kind === 'skin')).toHaveLength(7);
    expect(isSkinUnlocked(armory, '')).toBe(true);
    expect(isSkinUnlocked(armory, 'skin_blade_obsidian')).toBe(false);
    expect(buyArmoryItem(armory, 500, 'skin_blade_obsidian').ok).toBe(true);
    expect(isSkinUnlocked(armory, 'skin_blade_obsidian')).toBe(true);

    const cyberHangar = ARMORY_ITEMS.find((i) => i.id === 'hangar_cyber_spire')!;
    const buy = buyArmoryItem(armory, 500, cyberHangar.id);
    expect(buy.ok).toBe(true);
    expect(armory.equippedHangar).toBe('cyber_spire');

    expect(unlockHonorMilestone(armory, HONOR_MILESTONES[0].id)).toBe(true);
    expect(unlockHonorMilestone(armory, HONOR_MILESTONES[0].id)).toBe(false);

    meta.resetAll();
    meta.recordCodexEntry('boss', 'zhenyue_remnant');
    meta.recordCodexEntry('card', 'a1_b_crimson_arc');
    meta.recordCodexEntry('relic', 'relic_iron_talisman');
    meta.recordCodexEntry('ending', 'normal');
    const prog = meta.getCodexProgress();
    expect(prog.bosses).toBe(1);
    expect(prog.pct).toBeGreaterThan(0);
    expect(computeCodexCompletion(armory).honors).toBe(1);
  });
});
