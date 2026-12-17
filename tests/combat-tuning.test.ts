import { describe, it, expect } from 'vitest';
import {
  BUFFER_WINDOWS, DEFAULT_INPUT_BUFFER, bufferScaleFor, bufferWindow, INPUT_PRIORITY, bufferPriority,
  bufferSurvivesStun, ATTACK_PHASES, CANCEL_POLICY, attackPhase, attackKindFor, canCancel,
  SLAM_TUNING, trackWeight, slamTrackAdjust, AIM_ASSIST, pickAimAssistTarget, aimAssistTurn,
  HITSTOP_RANGES, hitstopFor, hitstopClassFor, hitstopTimeFor, hitstunDecay,
  FORCE_SLAM_COMBO, FORCE_SLAM_HEIGHT, FORCE_SLAM_HEIGHT_COMBO, shouldForceSlam,
  SHAKE_CAP, mergeShake, hitSoundFor, shakeFor,
} from '../src/combat/CombatTuning';

describe('input buffering (§5.1)', () => {
  it('every buffer kind has a bounded window hierarchy', () => {
    const kinds = Object.keys(BUFFER_WINDOWS) as (keyof typeof BUFFER_WINDOWS)[];
    expect(kinds.length).toBeGreaterThanOrEqual(6);
    for (const k of kinds) {
      const w = BUFFER_WINDOWS[k];
      expect(w.min).toBeGreaterThan(0);
      expect(w.min).toBeLessThanOrEqual(w.base);
      expect(w.base).toBeLessThanOrEqual(w.max);
      expect(w.min).toBeLessThan(w.max);
    }
    // basic survives longest, tech shortest
    expect(BUFFER_WINDOWS.basic.base).toBeGreaterThan(BUFFER_WINDOWS.dash.base);
    expect(BUFFER_WINDOWS.dash.base).toBeGreaterThan(BUFFER_WINDOWS.tech.base);
  });

  it('bufferScaleFor clamps sec to the 0.6–1.5 band', () => {
    expect(bufferScaleFor(DEFAULT_INPUT_BUFFER)).toBeCloseTo(1, 5);
    expect(bufferScaleFor(0)).toBeCloseTo(0.6, 5);
    expect(bufferScaleFor(-5)).toBeCloseTo(0.6, 5);
    expect(bufferScaleFor(10)).toBeCloseTo(1.5, 5);
    expect(bufferScaleFor(NaN)).toBeCloseTo(1, 5);
  });

  it('bufferWindow clamps scaled windows into [min, max] and monotonic in sec', () => {
    for (const k of Object.keys(BUFFER_WINDOWS) as (keyof typeof BUFFER_WINDOWS)[]) {
      const w = BUFFER_WINDOWS[k];
      const lo = bufferWindow(k, 0.01);
      const mid = bufferWindow(k, 0.3);
      const hi = bufferWindow(k, 5);
      expect(lo).toBeGreaterThanOrEqual(w.min - 1e-9);
      expect(hi).toBeLessThanOrEqual(w.max + 1e-9);
      expect(lo).toBeLessThanOrEqual(mid);
      expect(mid).toBeLessThanOrEqual(hi);
      // default arg equals explicit 0.3
      expect(bufferWindow(k)).toBeCloseTo(bufferWindow(k, 0.3), 9);
    }
  });

  it('priority orders tech/parry/dash/skill above jump/dive/basic', () => {
    const idx = (k: string): number => INPUT_PRIORITY.indexOf(k as (typeof INPUT_PRIORITY)[number]);
    expect(idx('tech')).toBeLessThan(idx('dash'));
    expect(idx('dash')).toBeLessThan(idx('skill'));
    expect(idx('skill')).toBeLessThan(idx('jump'));
    expect(idx('jump')).toBeLessThan(idx('dive'));
    expect(idx('dive')).toBeLessThan(idx('basic'));
    expect(bufferPriority('tech')).toBeGreaterThan(bufferPriority('basic'));
    expect(INPUT_PRIORITY.indexOf('parry')).toBeLessThan(INPUT_PRIORITY.indexOf('dash'));
  });

  it('low-priority buffers do not survive stun while defensive ones do', () => {
    expect(bufferSurvivesStun('tech')).toBe(true);
    expect(bufferSurvivesStun('dash')).toBe(true);
    expect(bufferSurvivesStun('jump')).toBe(true);
    expect(bufferSurvivesStun('basic')).toBe(false);
    expect(bufferSurvivesStun('skill')).toBe(false);
    expect(bufferSurvivesStun('dive')).toBe(false);
  });
});

describe('attack phases & cancel matrix (§5.2/§5.3)', () => {
  it('phase definitions are ordered and complete', () => {
    for (const kind of Object.keys(ATTACK_PHASES) as (keyof typeof ATTACK_PHASES)[]) {
      const p = attackPhase(kind);
      expect(p.startup).toBeGreaterThan(0);
      expect(p.active).toBeGreaterThan(0);
      expect(p.recovery).toBeGreaterThan(0);
      // cancels only open once startup is reached, ordered hit <= block <= whiff
      expect(p.cancelOnHit).toBeGreaterThanOrEqual(p.startup);
      expect(p.cancelOnHit).toBeLessThanOrEqual(p.cancelOnBlock);
      expect(p.cancelOnBlock).toBeLessThanOrEqual(p.cancelOnWhiff);
    }
  });

  it('attackKindFor maps mech + finisher flags', () => {
    expect(attackKindFor('blade', true)).toBe('finisher');
    expect(attackKindFor('blade', false)).toBe('light');
    expect(attackKindFor('dash', false)).toBe('light');
    expect(attackKindFor('tank', false)).toBe('heavy');
    expect(attackKindFor('tank', true)).toBe('heavy');
  });

  it('canCancel respects policy membership and phase thresholds', () => {
    // light hit opens next/skill/jump/dash/dive after cancelOnHit
    expect(canCancel('light', 'hit', 'next', 0.05)).toBe(false);
    expect(canCancel('light', 'hit', 'next', 0.11)).toBe(true);
    expect(canCancel('light', 'hit', 'jump', 0.11)).toBe(true);
    expect(canCancel('light', 'hit', 'dive', 0.11)).toBe(true);
    // block only allows skill/dash
    expect(canCancel('light', 'block', 'skill', 0.14)).toBe(true);
    expect(canCancel('light', 'block', 'dash', 0.14)).toBe(true);
    expect(canCancel('light', 'block', 'next', 0.14)).toBe(false);
    expect(canCancel('light', 'block', 'jump', 0.14)).toBe(false);
    // whiff only allows dash and needs the longest window
    expect(canCancel('light', 'whiff', 'dash', 0.14)).toBe(false);
    expect(canCancel('light', 'whiff', 'dash', 0.18)).toBe(true);
    expect(canCancel('light', 'whiff', 'next', 0.18)).toBe(false);
    // finisher hit cannot chain skill; skill hit only dash/jump
    expect(canCancel('finisher', 'hit', 'skill', 0.3)).toBe(false);
    expect(canCancel('finisher', 'hit', 'jump', 0.3)).toBe(true);
    expect(canCancel('skill', 'hit', 'dash', 0.2)).toBe(true);
    expect(canCancel('skill', 'hit', 'jump', 0.2)).toBe(true);
    expect(canCancel('skill', 'hit', 'next', 0.2)).toBe(false);
    expect(canCancel('skill', 'whiff', 'dash', 0.32)).toBe(true);
  });

  it('every policy action exists in the phase table checks', () => {
    for (const kind of Object.keys(CANCEL_POLICY) as (keyof typeof CANCEL_POLICY)[]) {
      for (const outcome of ['hit', 'block', 'whiff'] as const) {
        for (const action of CANCEL_POLICY[kind][outcome]) {
          const p = ATTACK_PHASES[kind];
          const t = outcome === 'hit' ? p.cancelOnHit : outcome === 'block' ? p.cancelOnBlock : p.cancelOnWhiff;
          expect(canCancel(kind, outcome, action, t)).toBe(true);
          expect(canCancel(kind, outcome, action, t - 0.001)).toBe(false);
        }
      }
    }
  });
});

describe('air slam tuning (§4)', () => {
  it('mech profiles are ordered by weight: blade agile, tank heavy, dash fast', () => {
    const b = SLAM_TUNING.blade, t = SLAM_TUNING.tank, d = SLAM_TUNING.dash;
    expect(b.launchSpeed).toBeGreaterThan(t.launchSpeed);
    expect(d.launchSpeed).toBeGreaterThan(b.launchSpeed);
    expect(b.diveSpeed).toBeGreaterThan(t.diveSpeed);
    expect(t.radius).toBeGreaterThan(b.radius);
    expect(b.radius).toBeGreaterThan(d.radius);
    expect(t.damage).toBeGreaterThan(b.damage);
    expect(b.damage).toBeGreaterThan(d.damage);
    expect(t.slow).toBeGreaterThan(0);
    expect(t.slowDur).toBeGreaterThan(0);
    expect(b.slow).toBe(0);
    // parryable flags: hammer tank is unparryable; tank has startup armor
    expect(t.parryable).toBe(false);
    expect(b.parryable).toBe(true);
    expect(t.armorT).toBeGreaterThan(0);
    expect(b.armorT).toBe(0);
    // dash can air-dash cancel its recovery, others cannot
    expect(d.airDashCancel).toBe(true);
    expect(b.airDashCancel).toBe(false);
    expect(t.airDashCancel).toBe(false);
    // telegraph strength and recoveries are sane
    expect(t.telegraph).toBeGreaterThan(b.telegraph);
    for (const m of [b, t, d]) {
      expect(m.hitRadius).toBeGreaterThan(0);
      expect(m.reach).toBeGreaterThan(0);
      expect(m.hitRecover).toBeLessThan(m.whiffRecover);
      expect(m.diveHitRecover).toBeLessThanOrEqual(m.hitRecover);
      expect(m.bounceVy).toBeGreaterThan(0);
    }
  });

  it('trackWeight fades linearly from 1 to 0 across the window', () => {
    expect(trackWeight(0.05, 0.12, 0.05)).toBeCloseTo(1, 6);
    expect(trackWeight(0.11, 0.12, 0.05)).toBeCloseTo(0.5, 6);
    expect(trackWeight(0.17, 0.12, 0.05)).toBeCloseTo(0, 6);
    expect(trackWeight(0.2, 0.12, 0.05)).toBe(0);
    expect(trackWeight(0.01, 0.12, 0.05)).toBe(0);
    expect(trackWeight(0.5, 0)).toBe(0);
  });

  it('slamTrackAdjust rotates toward the aim within the window only, preserving speed', () => {
    const base = { vx: 0, vz: 6, ax: 0, az: 0, aimX: 10, aimZ: 0, t: 0.06, window: 0.2, startup: 0.05, frac: 0.4, fallSpeed: 10, dt: 1 / 60 };
    const adj = slamTrackAdjust(base);
    const speed = Math.hypot(adj.vx, adj.vz);
    expect(speed).toBeCloseTo(6, 5);
    // rotated toward +x from +z
    expect(adj.vx).toBeGreaterThan(0);
    expect(adj.vz).toBeLessThan(6);
    // outside the tracking window nothing changes
    const late = slamTrackAdjust({ ...base, t: 0.4 });
    expect(late.vx).toBe(0);
    expect(late.vz).toBe(6);
    const early = slamTrackAdjust({ ...base, t: 0.01 });
    expect(early.vx).toBe(0);
    expect(early.vz).toBe(6);
    // faster fall fades tracking
    const slowFall = slamTrackAdjust({ ...base, fallSpeed: 0 });
    const fastFall = slamTrackAdjust({ ...base, fallSpeed: 25 });
    expect(slowFall.vx).toBeGreaterThan(fastFall.vx);
    // degenerate input stays unchanged
    expect(slamTrackAdjust({ ...base, vx: 0, vz: 0 })).toEqual({ vx: 0, vz: 0 });
    expect(slamTrackAdjust({ ...base, dt: 0 })).toEqual({ vx: 0, vz: 6 });
  });
});

describe('aim assist (§6.3)', () => {
  it('AIM_ASSIST: cannon has no melee assist, dash turns most', () => {
    expect(AIM_ASSIST.cannon.maxTurn).toBe(0);
    expect(AIM_ASSIST.dash.maxTurn).toBeGreaterThan(AIM_ASSIST.blade.maxTurn);
    expect(AIM_ASSIST.blade.maxTurn).toBeGreaterThan(AIM_ASSIST.tank.maxTurn);
  });

  it('pickAimAssistTarget prefers locked candidates and skips out-of-range/behind', () => {
    const base = {
      ax: 0, az: 0, yaw: 0, aimX: 0, aimZ: 5, range: 3.6, arcDeg: 120, mech: 'blade',
    };
    const front = { id: 1, x: 0, z: 2, radius: 0.5 };
    expect(pickAimAssistTarget({ ...base, candidates: [front] })?.id).toBe(1);
    // behind is rejected
    expect(pickAimAssistTarget({ ...base, candidates: [{ id: 1, x: 0, z: -2, radius: 0.5 }] })).toBeNull();
    // far outside range is rejected
    expect(pickAimAssistTarget({ ...base, candidates: [{ id: 1, x: 0, z: 9, radius: 0.5 }] })).toBeNull();
    // locked candidate wins even when another is closer to the crosshair
    const a = { id: 1, x: 0, z: 2, radius: 0.5 };
    const b = { id: 2, x: 0.2, z: 2.6, radius: 0.5, locked: true };
    expect(pickAimAssistTarget({ ...base, candidates: [a, b] })?.id).toBe(2);
    // cannon mech returns null
    expect(pickAimAssistTarget({ ...base, mech: 'cannon', candidates: [front] })).toBeNull();
  });

  it('aimAssistTurn clamps turn and never passes through the target', () => {
    const res = aimAssistTurn({ ax: 0, az: 0, yaw: 0, tx: 5, tz: 0, radiusA: 0.5, radiusT: 0.5, maxTurn: 0.22, lunge: 0.55 });
    expect(Math.abs(res.turn)).toBeCloseTo(0.22, 6);
    // target directly to the side: yaw turns toward +x (PI/2), clamped by maxTurn
    expect(res.yaw).toBeCloseTo(0.22, 6);
    expect(res.lunge).toBeCloseTo(0.55, 6);
    // close target: lunge stops at radius sum + margin, not passing through
    const close = aimAssistTurn({ ax: 0, az: 0, yaw: 0, tx: 0, tz: 1.3, radiusA: 0.5, radiusT: 0.5, maxTurn: 0.22, lunge: 0.8 });
    const gapAfter = 1.3 - close.lunge;
    expect(gapAfter).toBeGreaterThanOrEqual(0.5 + 0.5 + 0.05 - 1e-6);
    expect(close.lunge).toBeLessThan(0.8);
    // overlapping already: no lunge
    const overlap = aimAssistTurn({ ax: 0, az: 0, yaw: 0, tx: 0, tz: 0.6, radiusA: 0.5, radiusT: 0.5, maxTurn: 0.22, lunge: 0.5 });
    expect(overlap.lunge).toBe(0);
    // maxTurn 0 disables turning
    const off = aimAssistTurn({ ax: 0, az: 0, yaw: 0.3, tx: 4, tz: 2, radiusA: 0.5, radiusT: 0.5, maxTurn: 0, lunge: 0.5 });
    expect(off.turn).toBe(0);
    expect(off.yaw).toBe(0.3);
    expect(off.lunge).toBe(0);
  });
});

describe('hit feedback & combo protection (§7)', () => {
  it('hitstop table ranges are ordered and lerp within bounds', () => {
    const order = ['light', 'heavy', 'finisher', 'block', 'parry'] as const;
    expect(HITSTOP_RANGES.light[1]).toBeLessThan(HITSTOP_RANGES.heavy[0]);
    expect(HITSTOP_RANGES.heavy[1]).toBeLessThanOrEqual(HITSTOP_RANGES.finisher[0]);
    expect(HITSTOP_RANGES.block[1]).toBeLessThan(HITSTOP_RANGES.light[0]);
    expect(HITSTOP_RANGES.parry[1]).toBeGreaterThan(HITSTOP_RANGES.heavy[0]);
    for (const w of order) {
      const [lo, hi] = HITSTOP_RANGES[w];
      expect(hitstopFor(w, 0)).toBeCloseTo(lo, 6);
      expect(hitstopFor(w, 1)).toBeCloseTo(hi, 6);
      expect(hitstopFor(w, 0.5)).toBeGreaterThanOrEqual(lo);
      expect(hitstopFor(w, 0.5)).toBeLessThanOrEqual(hi);
      expect(hitstopFor(w, -3)).toBeCloseTo(lo, 6);
      expect(hitstopFor(w, 9)).toBeCloseTo(hi, 6);
    }
  });

  it('hitstopClassFor prioritises parry > block > finisher/crit > heavy > light', () => {
    expect(hitstopClassFor({ parry: true, blocked: true })).toBe('parry');
    expect(hitstopClassFor({ blocked: true, crit: true })).toBe('block');
    expect(hitstopClassFor({ crit: true })).toBe('finisher');
    expect(hitstopClassFor({ finisher: true, heavy: true })).toBe('finisher');
    expect(hitstopClassFor({ slam: true })).toBe('heavy');
    expect(hitstopClassFor({ dmg: 26 })).toBe('heavy');
    expect(hitstopClassFor({ dmg: 15 })).toBe('light');
    expect(hitstopTimeFor({ parry: true })).toBeGreaterThan(hitstopTimeFor({ dmg: 15 }));
    expect(hitstopTimeFor({ parry: true })).toBeGreaterThan(hitstopTimeFor({ blocked: true, dmg: 15 }));
    expect(hitstopTimeFor({ blocked: true, dmg: 10 })).toBeLessThan(hitstopTimeFor({ dmg: 15 }));
    expect(hitstopTimeFor({ finisher: true, dmg: 40 })).toBeGreaterThan(hitstopTimeFor({ parry: true }));
    expect(hitstopTimeFor({})).toBeGreaterThan(0);
  });

  it('hitstunDecay scales down combos to a floor', () => {
    expect(hitstunDecay(1)).toBe(1);
    expect(hitstunDecay(0)).toBe(1);
    expect(hitstunDecay(2)).toBeCloseTo(0.92, 6);
    expect(hitstunDecay(3)).toBeLessThan(hitstunDecay(2));
    expect(hitstunDecay(20)).toBeCloseTo(0.45, 6);
    expect(hitstunDecay(20, 0.1, 0.3)).toBeCloseTo(0.3, 6);
  });

  it('shouldForceSlam triggers on long juggles and high-altitude combos only', () => {
    expect(shouldForceSlam(FORCE_SLAM_COMBO, true, 10)).toBe(false);
    expect(shouldForceSlam(FORCE_SLAM_COMBO, false, 0)).toBe(true);
    expect(shouldForceSlam(FORCE_SLAM_COMBO - 1, false, FORCE_SLAM_HEIGHT - 0.1)).toBe(false);
    expect(shouldForceSlam(FORCE_SLAM_HEIGHT_COMBO, false, FORCE_SLAM_HEIGHT)).toBe(true);
    expect(shouldForceSlam(FORCE_SLAM_HEIGHT_COMBO - 1, false, FORCE_SLAM_HEIGHT)).toBe(false);
  });

  it('mergeShake merges same-step impulses with damping and cap', () => {
    expect(mergeShake(0, 0, 0)).toBe(0);
    expect(mergeShake(0.3, 0.3, 1)).toBeCloseTo(0.3, 6);
    const single = mergeShake(0.3, 0.3, 1);
    const multi = mergeShake(0.3, 0.3 + 0.2 + 0.1, 3);
    expect(multi).toBeGreaterThan(single);
    expect(multi).toBeLessThan(0.3 + 0.2 + 0.1);
    expect(mergeShake(2.0, 2.0, 1)).toBeCloseTo(SHAKE_CAP, 6);
    expect(mergeShake(1.5, 5.0, 5)).toBeLessThanOrEqual(SHAKE_CAP);
    // same inputs are order-independent (only strongest + sum + count matter)
    expect(mergeShake(0.4, 0.9, 3)).toBe(mergeShake(0.4, 0.9, 3));
  });

  it('hitSoundFor layers existing sound names by event class', () => {
    expect(hitSoundFor({ whiff: true })).toEqual(['slash']);
    expect(hitSoundFor({ blocked: true })).toEqual(['block', 'shieldUp']);
    expect(hitSoundFor({ armored: true })).toEqual(['block', 'heavyHit']);
    expect(hitSoundFor({ slam: true })).toEqual(['slam', 'landHeavy']);
    expect(hitSoundFor({ crit: true })).toEqual(['crit', 'heavyHit']);
    expect(hitSoundFor({ heavy: true })).toEqual(['heavyHit']);
    expect(hitSoundFor({})).toEqual(['hit']);
  });

  it('shakeFor ranks categories and stays capped', () => {
    expect(shakeFor({ dmg: 10, parry: true })).toBeGreaterThan(shakeFor({ dmg: 10, blocked: true }));
    expect(shakeFor({ dmg: 10, slam: true })).toBeGreaterThan(shakeFor({ dmg: 10, heavy: true }));
    expect(shakeFor({ dmg: 10, heavy: true })).toBeGreaterThan(shakeFor({ dmg: 10 }));
    expect(shakeFor({ dmg: 100, slam: true })).toBeLessThanOrEqual(SHAKE_CAP);
    expect(shakeFor({ dmg: 100, blocked: true })).toBeLessThanOrEqual(SHAKE_CAP);
    expect(shakeFor({ dmg: 10 })).toBeGreaterThan(shakeFor({ dmg: 5 }));
  });
});
