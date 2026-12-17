import { describe, it, expect } from 'vitest';
import { createScriptedBattle, placeFighters, type ScriptedBattle } from './combat-harness';

function fresh(p1: 'falcon' | 'anvil' | 'wolf', p2: 'tank' | 'dash' | 'blade' = 'tank', gap = 2.4): ScriptedBattle {
  const h = createScriptedBattle({ p1, p2, mode: 'training' });
  h.battle.trainingInfinite = false;
  placeFighters(h.battle, gap);
  return h;
}

describe('猎隼 FALCON — 隼眼标记 / 长轨钉射 / 羽披折跃 / 天穹贯穿', () => {
  it('passive 隼眼标记: holding aim on the same target builds stacks and raises follow-up damage', () => {
    // baseline: fire immediately, before any mark can build
    const base = fresh('falcon', 'tank', 8);
    base.step(1, { basic: true, basicPress: true });
    base.step(40);
    const baseDmg = base.battle.fighters[1].maxHp - base.battle.fighters[1].hp;

    // marked: aim at the target for ~2s first
    const marked = fresh('falcon', 'tank', 8);
    marked.step(130);
    expect(marked.battle.fighters[1].markSt).toBe(3);
    expect(marked.battle.fighters[1].markBy).toBe(0);
    marked.step(1, { basic: true, basicPress: true });
    marked.step(40);
    const markedDmg = marked.battle.fighters[1].maxHp - marked.battle.fighters[1].hp;
    expect(baseDmg).toBeGreaterThan(0);
    expect(markedDmg).toBeGreaterThan(baseDmg);
    // marks drop off after looking away long enough
    marked.step(90, { aimX: 999, aimZ: 999 });
    expect(marked.battle.fighters[1].markSt).toBe(0);
  });

  it('Q 长轨钉射: charged rail nail fires after the wind-up and deals heavy piercing damage', () => {
    const h = fresh('falcon', 'tank', 8);
    const dummy = h.battle.fighters[1];
    const hp0 = dummy.hp;
    h.step(1, { q: true });
    expect(h.battle.fighters[0].state).toBe('skill');
    h.step(70);
    expect(hp0 - dummy.hp).toBeGreaterThanOrEqual(30);
    expect(h.battle.fighters[0].state).toBe('idle');
  });

  it('E 羽披折跃: blinks forward and opens a fire-rate buff window', () => {
    const h = fresh('falcon', 'tank', 8);
    const f = h.battle.fighters[0];
    const x0 = f.x;
    h.step(1, { e: true });
    h.step(24);
    expect(f.x).toBeGreaterThan(x0 + 2);
    expect(f.hasteT).toBeGreaterThan(1);
    h.step(1, { basic: true, basicPress: true });
    // 0.52s base cooldown × 0.55 haste multiplier ≈ 0.286s
    expect(f.basicCd).toBeLessThan(0.35);
  });

  it('R 天穹贯穿: delayed sky beam sweeps the locked line for high damage', () => {
    const h = fresh('falcon', 'tank', 8);
    const dummy = h.battle.fighters[1];
    const hp0 = dummy.hp;
    h.step(1, { r: true });
    expect(h.battle.fighters[0].state).toBe('skill');
    h.step(95);
    expect(hp0 - dummy.hp).toBeGreaterThanOrEqual(28);
    expect(h.battle.fighters[0].state).toBe('idle');
  });
});

describe('炽砧 ANVIL — 熔炉加压 / 八边崩击 / 液压突进 / 定音落锤', () => {
  it('passive 熔炉加压: hits build heat; heat scales damage up and makes anvil slightly more fragile', () => {
    // cold hit
    const cold = fresh('anvil', 'tank', 2.5);
    cold.step(1, { basic: true, basicPress: true });
    cold.step(30);
    const coldF = cold.battle.fighters[0];
    const coldDmg = cold.battle.fighters[1].maxHp - cold.battle.fighters[1].hp;
    expect(coldF.heat).toBeGreaterThan(0);

    // hot hit: same swing with a full furnace
    const hot = fresh('anvil', 'tank', 2.5);
    hot.battle.fighters[0].heat = 100;
    hot.battle.fighters[0].heatDecayT = 5;
    hot.step(1, { basic: true, basicPress: true });
    hot.step(30);
    const hotDmg = hot.battle.fighters[1].maxHp - hot.battle.fighters[1].hp;
    expect(hotDmg).toBeGreaterThan(coldDmg);

    // anvil as target: hot furnace takes slightly more damage
    const victimCold = createScriptedBattle({ p1: 'blade', p2: 'anvil', mode: 'training' });
    victimCold.battle.trainingInfinite = false;
    placeFighters(victimCold.battle, 2.2);
    victimCold.step(1, { basic: true, basicPress: true });
    victimCold.step(25);
    const dmgColdTarget = victimCold.battle.fighters[1].maxHp - victimCold.battle.fighters[1].hp;

    const victimHot = createScriptedBattle({ p1: 'blade', p2: 'anvil', mode: 'training' });
    victimHot.battle.trainingInfinite = false;
    placeFighters(victimHot.battle, 2.2);
    victimHot.battle.fighters[1].heat = 100;
    victimHot.battle.fighters[1].heatDecayT = 5;
    victimHot.step(1, { basic: true, basicPress: true });
    victimHot.step(25);
    const dmgHotTarget = victimHot.battle.fighters[1].maxHp - victimHot.battle.fighters[1].hp;
    expect(dmgHotTarget).toBeGreaterThan(dmgColdTarget);
  });

  it('Q 八边崩击: shatters a raised guard outright and still deals full damage', () => {
    const h = fresh('anvil', 'tank', 2.2);
    h.battle.setDummyMode('block');
    const dummy = h.battle.fighters[1];
    h.step(20); // let the dummy settle into a held guard
    expect(dummy.guard).toBe(true);
    const hp0 = dummy.hp;
    h.step(1, { q: true });
    h.step(40);
    expect(dummy.guardBreakT).toBeGreaterThan(0);
    expect(h.battle.fighters[0].guardBreaks).toBeGreaterThanOrEqual(1);
    expect(hp0 - dummy.hp).toBeGreaterThanOrEqual(20);
  });

  it('E 液压突进: rams forward and damages the target in front', () => {
    const h = fresh('anvil', 'tank', 3.2);
    const dummy = h.battle.fighters[1];
    const f = h.battle.fighters[0];
    const hp0 = dummy.hp;
    const x0 = f.x;
    h.step(1, { e: true });
    h.step(45);
    expect(f.x).toBeGreaterThan(x0 + 1.5);
    expect(hp0 - dummy.hp).toBeGreaterThanOrEqual(15);
  });

  it('R 定音落锤: leaps, slams for AoE damage and leaves a lingering burn zone', () => {
    const h = fresh('anvil', 'tank', 3.0);
    const dummy = h.battle.fighters[1];
    const f = h.battle.fighters[0];
    const hp0 = dummy.hp;
    h.step(1, { r: true });
    // leaps off the ground during the cast
    h.step(6);
    expect(f.y).toBeGreaterThan(0.05);
    h.step(84);
    const hpSlam = dummy.hp;
    expect(hp0 - hpSlam).toBeGreaterThanOrEqual(30);
    h.step(120);
    expect(dummy.hp).toBeLessThan(hpSlam); // burn zone keeps ticking DOT
    expect(h.events.some(e => e.k === 'dmg' && e.kind === 'dot')).toBe(true);
  });
});

describe('荒狼 DIREWOLF — 猎杀印记 / 狼爪裂袭 / 尾脊横扫 / 月下围猎', () => {
  it('passive 猎杀印记: attacks on a wounded target stack marks; 3 stacks trigger a bonus claw', () => {
    const h = fresh('wolf', 'tank', 2.3);
    const dummy = h.battle.fighters[1];
    dummy.hp = Math.round(dummy.maxHp * 0.5);
    const hp0 = dummy.hp;
    h.step(1, { basic: true, basicPress: true });
    h.step(22);
    dummy.hp = Math.min(dummy.hp, Math.round(dummy.maxHp * 0.5)); // keep it in the wounded band
    h.step(1, { basic: true, basicPress: true });
    h.step(22);
    expect(h.events.some(e => e.k === 'dmg' && e.t === '猎杀')).toBe(false);
    dummy.hp = Math.min(dummy.hp, Math.round(dummy.maxHp * 0.5));
    h.step(1, { basic: true, basicPress: true });
    h.step(30);
    expect(h.events.some(e => e.k === 'dmg' && e.t === '猎杀')).toBe(true);
    expect(hp0 - dummy.hp).toBeGreaterThan(40);
  });

  it('Q 狼爪裂袭: three quick claw hits that finish with a forward lunge', () => {
    const h = fresh('wolf', 'tank', 2.3);
    const dummy = h.battle.fighters[1];
    const f = h.battle.fighters[0];
    const hp0 = dummy.hp;
    const x0 = f.x;
    h.step(1, { q: true });
    h.step(40);
    // 3 hits land with combo decay: 10 + ~9.5 + ~15 ≈ 33
    expect(hp0 - dummy.hp).toBeGreaterThanOrEqual(24);
    expect(f.x).toBeGreaterThan(x0 + 0.15);
    expect(h.battle.fighters[0].state).toBe('idle');
  });

  it('E 尾脊横扫: 360° tail sweep hits around the wolf and slows the target', () => {
    const h = fresh('wolf', 'tank', 2.2);
    const dummy = h.battle.fighters[1];
    const hp0 = dummy.hp;
    h.step(1, { e: true });
    h.step(40);
    expect(hp0 - dummy.hp).toBeGreaterThanOrEqual(12);
    expect(dummy.slowT).toBeGreaterThan(0);
    expect(dummy.slowMul).toBeLessThan(1);
  });

  it('R 月下围猎: boosts speed and attack speed for its duration', () => {
    const h = fresh('wolf', 'tank', 6);
    const f = h.battle.fighters[0];
    h.step(1, { r: true });
    h.step(26);
    expect(f.huntT).toBeGreaterThan(4);
    h.step(1, { basic: true, basicPress: true });
    // 0.26s base cooldown × 0.55 hunt multiplier ≈ 0.143s
    expect(f.basicCd).toBeLessThan(0.2);
  });
});
