import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/Rng';
import { ACT1_BOSS_DEFS } from '../src/pve/boss/BossDefs';
import { BossBrain, aimLockCutoffSec, scoreMoveUtility } from '../src/pve/boss/BossBrain';
import { resolveTelegraphStyle, type ColorblindPreset } from '../src/pve/boss/BossTelegraph';

describe('S14 BossBrain & Accessible Telegraphs', () => {
  it('transitions to Phase 2 at <= 60% HP and emits dojo_ignite_braziers once', () => {
    const brain = new BossBrain(ACT1_BOSS_DEFS.zhenyue_remnant, new Rng(101));
    expect(brain.phase).toBe(1);
    const out1 = brain.step(0.1, 0.85);
    expect(out1.phaseChangedTo).toBeNull();

    const out2 = brain.step(0.1, 0.58);
    expect(out2.phaseChangedTo).toBe(2);
    expect(out2.arenaEvent).toBe('dojo_ignite_braziers');
    expect(brain.phase).toBe(2);

    const out3 = brain.step(0.1, 0.45);
    expect(out3.arenaEvent).toBeNull();
  });

  it('staggers for 3.5s with 1.5x incoming damage when posture breaks from parries', () => {
    const brain = new BossBrain(ACT1_BOSS_DEFS.zhenyue_remnant, new Rng(202));
    // Advance until windup starts
    for (let i = 0; i < 60 && brain.state !== 'windup'; i++) {
      brain.step(1 / 60, 1.0);
    }
    expect(brain.state).toBe('windup');
    const move = ACT1_BOSS_DEFS.zhenyue_remnant.moves.zen_delay_cleave;
    expect(brain.onParried(move)).toBe(false);
    expect(brain.onParried(move)).toBe(false);
    expect(brain.onParried(move)).toBe(true); // 3 * 46 >= 100 posture broken!
    expect(brain.state).toBe('staggered');
    expect(brain.incomingDamageMultiplier()).toBe(1.5);

    // Advance 3.6s to recover posture
    for (let i = 0; i < 216; i++) brain.step(1 / 60, 1.0);
    expect(brain.state).not.toBe('staggered');
    expect(brain.posture).toBe(brain.maxPosture);
    expect(brain.incomingDamageMultiplier()).toBe(1.0);
  });

  it('reaches punish window deterministically after active/recovery', () => {
    const run = (seed: number): string[] => {
      const b = new BossBrain(ACT1_BOSS_DEFS.zhenyue_remnant, new Rng(seed));
      const states: string[] = [];
      for (let i = 0; i < 360; i++) {
        const res = b.step(1 / 60, 1.0);
        if (states[states.length - 1] !== res.state) states.push(res.state);
      }
      return states;
    };
    const a = run(777);
    const b = run(777);
    expect(a).toEqual(b);
    expect(a).toContain('windup');
    expect(a).toContain('active');
    expect(a).toContain('recovery');
    expect(a).toContain('punish');
  });

  it('provides distinct shapes, glyphs, and audio cues across all 4 colorblind presets', () => {
    const presets: ColorblindPreset[] = ['standard', 'deuteranopia', 'protanopia', 'tritanopia'];
    for (const p of presets) {
      const parry = resolveTelegraphStyle('parryable', p);
      const unb = resolveTelegraphStyle('unblockable', p);
      const zone = resolveTelegraphStyle('zone', p);
      expect(parry.shape).toBe('four_star');
      expect(unb.shape).toBe('danger_triangle');
      expect(zone.shape).toBe('zone_ring');
      expect(parry.audioCue).toBe('parryCue');
      expect(unb.audioCue).toBe('hazardCue');
      expect(parry.colorHex).not.toBe(unb.colorHex);
    }
  });

  it('uses Utility Scoring based on distance, guard state, and locks aim late in windup', () => {
    const brain = new BossBrain(ACT1_BOSS_DEFS.zhenyue_remnant, new Rng(808));
    const twin = ACT1_BOSS_DEFS.zhenyue_remnant.moves.zen_twin_slash;
    const iai = ACT1_BOSS_DEFS.zhenyue_remnant.moves.zen_crimson_iai;

    // Close range should score close slash higher than far-away penalty; guarding boosts unblockable score
    const closeSlashScore = scoreMoveUtility(
      twin,
      1,
      '',
      [],
      0,
      { dist: 3.2, targetAirborne: false, targetGuarding: false },
    );
    const kitedSlashScore = scoreMoveUtility(
      twin,
      1,
      '',
      [],
      0,
      { dist: 14.0, targetAirborne: false, targetGuarding: false },
    );
    const guardUnbScore = scoreMoveUtility(
      iai,
      1,
      '',
      [],
      0,
      { dist: 8.5, targetAirborne: false, targetGuarding: true },
    );
    const repeatedUnbScore = scoreMoveUtility(
      iai,
      1,
      '',
      [iai.id],
      0,
      { dist: 8.5, targetAirborne: false, targetGuarding: true },
    );
    expect(closeSlashScore).toBeGreaterThan(kitedSlashScore * 3);
    expect(guardUnbScore).toBeGreaterThan(repeatedUnbScore);

    // Advance into windup with context and verify aimLocked starts false and flips true past cutoff
    let sawUnlockedWindup = false;
    let sawLockedWindup = false;
    for (let i = 0; i < 180; i++) {
      const out = brain.step(1 / 60, 0.9, { dist: 4.0, targetAirborne: false, targetGuarding: false });
      if (out.state === 'windup' && out.activeMove) {
        const remaining = out.activeMove.windup - brain.stateT;
        const cutoff = aimLockCutoffSec(out.activeMove.windup);
        if (remaining > cutoff + 0.05) {
          expect(out.aimLocked).toBe(false);
          sawUnlockedWindup = true;
        } else if (remaining < cutoff - 0.01) {
          expect(out.aimLocked).toBe(true);
          sawLockedWindup = true;
          break;
        }
      }
    }
    expect(sawUnlockedWindup).toBe(true);
    expect(sawLockedWindup).toBe(true);
  });
});
