import { describe, it, expect } from 'vitest';
import {
  MOVES, ALL_MOVES, MOVES_BY_ID, CANONICAL_EFFECTS, LATE_RECOVERY_FRAC,
  movesFor, findMove, moveById, moveDurationFrames, framePhase, activeAt, canCancelMove,
} from '../src/combat/moves';
import type { MoveFrameData, MoveType, CancelTo, CancelOutcome } from '../src/combat/moves';

const MECHS = ['blade', 'cannon', 'tank', 'dash', 'falcon', 'anvil', 'wolf'] as const;

const RANGES: Partial<Record<MoveType, { startup: [number, number]; active: [number, number]; recovery: [number, number] }>> = {
  light: { startup: [5, 8], active: [2, 4], recovery: [10, 16] },
  heavy: { startup: [12, 18], active: [3, 5], recovery: [22, 30] },
  skillQ: { startup: [8, 20], active: [3, 8], recovery: [16, 28] },
  skillE: { startup: [8, 20], active: [3, 8], recovery: [16, 28] },
  skillR: { startup: [18, 40], active: [6, 16], recovery: [30, 50] },
  grab: { startup: [10, 16], active: [4, 8], recovery: [20, 30] },
  dashAttack: { startup: [4, 8], active: [2, 4], recovery: [12, 20] },
};

const activeTotal = (m: MoveFrameData): number => m.active.reduce((n, [a, b]) => n + (b - a), 0);
const ALL_TARGETS: CancelTo[] = ['next', 'dash', 'jump', 'skillQ', 'skillE', 'skillR', 'guard', 'grab', 'tech', 'burst', 'airDash', 'slam'];
const ALL_OUTCOMES: CancelOutcome[] = ['hit', 'blocked', 'whiff', 'activeEnd'];

describe('move frame data (§6.2)', () => {
  it('every mech provides all required move types', () => {
    for (const mech of MECHS) {
      const list = MOVES[mech];
      expect(movesFor(mech, 'light').map(m => m.step)).toEqual([1, 2, 3]);
      for (const type of ['heavy', 'skillQ', 'skillE', 'skillR', 'grab', 'air', 'dashAttack'] as const) {
        expect(movesFor(mech, type).length, `${mech}.${type}`).toBeGreaterThanOrEqual(1);
      }
      expect(list.every(m => m.mechId === mech)).toBe(true);
      expect(movesFor(mech).length).toBe(list.length);
    }
  });

  it('every move satisfies the plan frame ranges for its type', () => {
    for (const m of ALL_MOVES) {
      const r = RANGES[m.type];
      if (!r) {
        expect(m.startup, m.id).toBeGreaterThan(0);
        expect(activeTotal(m), m.id).toBeGreaterThan(0);
        expect(m.recovery, m.id).toBeGreaterThan(0);
        continue;
      }
      expect(m.startup, `${m.id} startup`).toBeGreaterThanOrEqual(r.startup[0]);
      expect(m.startup, `${m.id} startup`).toBeLessThanOrEqual(r.startup[1]);
      const act = activeTotal(m);
      expect(act, `${m.id} active`).toBeGreaterThanOrEqual(r.active[0]);
      expect(act, `${m.id} active`).toBeLessThanOrEqual(r.active[1]);
      expect(m.recovery, `${m.id} recovery`).toBeGreaterThanOrEqual(r.recovery[0]);
      expect(m.recovery, `${m.id} recovery`).toBeLessThanOrEqual(r.recovery[1]);
    }
  });

  it('cancel windows follow the plan matrix per type', () => {
    const has = (m: MoveFrameData, window: string, to: string): boolean =>
      m.cancelWindows.some(r => r.window === window && r.toAction === to);
    for (const m of ALL_MOVES) {
      if (m.type === 'light') {
        for (const to of ['next', 'dash', 'jump', 'skillQ', 'skillE', 'skillR']) {
          expect(has(m, 'onHit', to), `${m.id} onHit ${to}`).toBe(true);
          expect(has(m, 'onBlock', to), `${m.id} onBlock ${to}`).toBe(true);
        }
        expect(m.cancelWindows.every(r => r.window === 'onHit' || r.window === 'onBlock')).toBe(true);
      } else if (m.type === 'heavy') {
        expect(has(m, 'onHit', 'dash'), m.id).toBe(true);
        expect(has(m, 'onHit', 'jump'), m.id).toBe(true);
        expect(m.cancelWindows.every(r => r.window === 'onHit' && r.requiresHit === true)).toBe(true);
      } else if (m.type === 'skillQ' || m.type === 'skillE') {
        for (const to of ['dash', 'jump']) {
          expect(has(m, 'onHit', to), `${m.id} onHit ${to}`).toBe(true);
          expect(has(m, 'onBlock', to), `${m.id} onBlock ${to}`).toBe(true);
          expect(has(m, 'onEnd', to), `${m.id} onEnd ${to}`).toBe(true);
        }
      } else if (m.type === 'skillR') {
        expect(m.cancelWindows, m.id).toEqual([]);
      } else if (m.type === 'grab') {
        expect(m.startup, m.id).toBeGreaterThanOrEqual(10);
        const late = m.cancelWindows.filter(r => r.window === 'lateRecovery');
        expect(late.length, m.id).toBeGreaterThanOrEqual(1);
        expect(late.some(r => r.toAction === 'dash' || r.toAction === 'airDash')).toBe(true);
      } else if (m.type === 'dashAttack') {
        expect(has(m, 'onHit', 'next') || has(m, 'onHit', 'jump'), m.id).toBe(true);
      }
    }
  });

  it('whiff-relevant rules only use lateRecovery and target dash-type escapes', () => {
    for (const m of ALL_MOVES) {
      for (const r of m.cancelWindows) {
        expect(['onActive', 'onHit', 'onBlock', 'lateRecovery', 'onEnd']).toContain(r.window);
        expect(r.fromAction).toBe(m.id);
        if (r.window === 'lateRecovery') {
          expect(['dash', 'airDash']).toContain(r.toAction);
        }
      }
    }
  });

  it('active spans are valid, ordered and cover the active phase', () => {
    for (const m of ALL_MOVES) {
      expect(m.active.length, m.id).toBeGreaterThan(0);
      let prevEnd = m.startup;
      for (const [a, b] of m.active) {
        expect(Number.isInteger(a) && Number.isInteger(b), m.id).toBe(true);
        expect(a, m.id).toBeGreaterThanOrEqual(prevEnd);
        expect(b, m.id).toBeGreaterThan(a);
        prevEnd = b;
      }
      expect(m.active[0][0], `${m.id} active starts at startup`).toBe(m.startup);
      for (const hb of m.hitboxes) {
        if (hb.from !== undefined) expect(hb.from).toBeGreaterThanOrEqual(0);
        if (hb.from !== undefined && hb.to !== undefined) expect(hb.to).toBeGreaterThanOrEqual(hb.from);
        expect(hb.radius, m.id).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('ids are unique and lookups cover every move', () => {
    const ids = ALL_MOVES.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(MOVES_BY_ID).length).toBe(ALL_MOVES.length);
    for (const m of ALL_MOVES) {
      expect(MOVES_BY_ID[m.id]).toBe(m);
      expect(moveById(m.id)).toBe(m);
    }
    expect(moveById('missing.move')).toBeUndefined();
    for (const mech of MECHS) {
      for (const m of MOVES[mech]) expect(ALL_MOVES).toContain(m);
    }
  });

  it('findMove resolves light steps, air steps and falls back to the first of the type', () => {
    expect(findMove('blade', 'light', 2)?.step).toBe(2);
    expect(findMove('blade', 'light', 99)?.step).toBe(1);
    expect(findMove('blade', 'air', 2)?.id).toBe('blade.air.slam');
    expect(findMove('blade', 'air')?.step).toBe(1);
    expect(findMove('cannon', 'heavy')?.type).toBe('heavy');
    expect(findMove('blade', 'dashAttack')?.type).toBe('dashAttack');
  });

  it('effects only reference canonical §9.2 names and are non-empty', () => {
    for (const m of ALL_MOVES) {
      expect(m.effects.length, m.id).toBeGreaterThan(0);
      for (const e of m.effects) expect(CANONICAL_EFFECTS, `${m.id} -> ${e}`).toContain(e);
    }
    expect(CANONICAL_EFFECTS.length).toBe(14);
  });

  it('mech identities hold: blade chain/slam, cannon ranged, tank slow, dash fast', () => {
    const bladeLights = movesFor('blade', 'light');
    expect(bladeLights.every(m => m.startup >= 5 && m.startup <= 6)).toBe(true);
    expect(bladeLights.map(m => m.step)).toEqual([1, 2, 3]);
    expect(bladeLights[2].launch).toBeGreaterThan(bladeLights[0].launch ?? 0);
    expect(findMove('blade', 'air', 2)?.id).toContain('.slam');
    for (const m of movesFor('blade', 'air')) {
      if (m.id.endsWith('.slam')) continue;
      expect(m.cancelWindows.some(r => r.window === 'onHit' && r.toAction === 'jump')).toBe(true);
    }
    for (const type of ['light', 'heavy', 'skillQ', 'skillE', 'skillR', 'air', 'dashAttack'] as const) {
      for (const m of movesFor('cannon', type)) {
        expect(m.hitboxes.some(h => h.kind === 'projectile' || h.kind === 'aoe'), `cannon ${m.id}`).toBe(true);
      }
    }
    expect(movesFor('tank', 'light').every(m => m.startup >= 7)).toBe(true);
    expect(findMove('tank', 'heavy')!.startup).toBeGreaterThan(findMove('blade', 'heavy')!.startup);
    expect(findMove('tank', 'grab')!.startup).toBeGreaterThanOrEqual(13);
    expect(movesFor('tank', 'skillR')[0].hitboxes.some(h => h.kind === 'aoe')).toBe(true);
    expect(movesFor('tank').some(m => m.id.includes('armor'))).toBe(true);
    expect(movesFor('dash', 'light').every(m => m.startup <= 5)).toBe(true);
    expect(findMove('dash', 'dashAttack')!.startup).toBeLessThan(findMove('tank', 'dashAttack')!.startup);
    expect(movesFor('dash', 'air')[0].cancelWindows.some(r => r.toAction === 'airDash')).toBe(true);
    const avg = (list: MoveFrameData[]): number => list.reduce((s, m) => s + m.damage, 0) / list.length;
    expect(avg(movesFor('dash', 'light'))).toBeLessThan(avg(movesFor('tank', 'light')));
    // falcon: sniper — ranged basic chain, piercing rail Q, sky-pierce R
    for (const type of ['light', 'heavy', 'skillQ', 'skillR'] as const) {
      for (const m of movesFor('falcon', type)) {
        expect(m.hitboxes.some(h => h.kind === 'projectile'), `falcon ${m.id}`).toBe(true);
      }
    }
    expect(movesFor('falcon', 'air').some(m => m.step === 2)).toBe(false);
    // anvil: heavy brawler — slower lights, heavier hits, ground-slam R
    expect(movesFor('anvil', 'light').every(m => m.startup >= 7)).toBe(true);
    expect(findMove('anvil', 'heavy')!.startup).toBeGreaterThan(findMove('blade', 'heavy')!.startup);
    expect(movesFor('anvil', 'skillR')[0].hitboxes.some(h => h.kind === 'aoe')).toBe(true);
    expect(findMove('anvil', 'air', 2)?.id).toContain('.slam');
    // wolf: agile hunter — fastest lights, multi-hit Q, slam dive
    expect(movesFor('wolf', 'light').every(m => m.startup <= 5)).toBe(true);
    expect(avg(movesFor('wolf', 'light'))).toBeLessThan(avg(movesFor('anvil', 'light')));
    expect(activeTotal(findMove('wolf', 'skillQ')!)).toBeGreaterThanOrEqual(4);
    expect(findMove('wolf', 'air', 2)?.id).toContain('.slam');
  });

  it('moveDurationFrames, framePhase and activeAt boundaries are consistent', () => {
    for (const m of ALL_MOVES) {
      const total = moveDurationFrames(m);
      expect(total, m.id).toBe(m.startup + activeTotal(m) + m.recovery);
      expect(framePhase(m, 0), m.id).toBe('startup');
      expect(framePhase(m, m.startup - 1), m.id).toBe('startup');
      expect(framePhase(m, m.startup), m.id).toBe('active');
      expect(activeAt(m, m.startup), m.id).toBe(true);
      expect(activeAt(m, m.active[m.active.length - 1][1]), m.id).toBe(false);
      expect(framePhase(m, m.active[m.active.length - 1][1]), m.id).toBe('recovery');
      expect(framePhase(m, total - 1), m.id).toBe('recovery');
      expect(framePhase(m, total), m.id).toBe('ended');
      expect(framePhase(m, total + 10), m.id).toBe('ended');
      let inActive = 0;
      for (let f = 0; f < total; f++) {
        const active = activeAt(m, f);
        if (active) inActive++;
        expect(framePhase(m, f) === 'active', `${m.id}@${f}`).toBe(active);
      }
      expect(inActive, m.id).toBe(activeTotal(m));
    }
  });

  it('canCancelMove: light hit/block opens next/dash/jump/skill, whiff does not', () => {
    const light = findMove('blade', 'light', 1)!;
    const hitFrame = light.startup;
    for (const to of ['next', 'dash', 'jump', 'skillQ', 'skillE', 'skillR'] as const) {
      const res = canCancelMove(light, 'hit', hitFrame, to, { energy: 100, propulsion: 100, grounded: true });
      expect(res.ok, `hit -> ${to}`).toBe(true);
      expect(res.rule?.window).toBe('onHit');
    }
    for (const to of ['next', 'dash', 'jump', 'skillQ', 'skillE', 'skillR'] as const) {
      const res = canCancelMove(light, 'blocked', hitFrame, to, { energy: 100, propulsion: 100, grounded: true });
      expect(res.ok, `blocked -> ${to}`).toBe(true);
      expect(res.rule?.window).toBe('onBlock');
    }
    const total = moveDurationFrames(light);
    const lateFrame = Math.ceil(total * LATE_RECOVERY_FRAC);
    expect(canCancelMove(light, 'whiff', 0, 'dash', { energy: 100, propulsion: 100 }).ok).toBe(false);
    expect(canCancelMove(light, 'whiff', lateFrame, 'dash', { energy: 100, propulsion: 100 }).ok).toBe(false);
    expect(canCancelMove(light, 'whiff', total - 1, 'next', {}).ok).toBe(false);
    expect(canCancelMove(light, 'hit', -1, 'dash', { energy: 100 }).ok).toBe(false);
    expect(canCancelMove(light, 'hit', total, 'dash', { energy: 100 }).ok).toBe(false);
    expect(canCancelMove(light, 'hit', light.startup, 'guard', {}).ok).toBe(false);
  });

  it('canCancelMove: grab whiff only cancels late in recovery', () => {
    for (const mech of MECHS) {
      const grab = findMove(mech, 'grab')!;
      const total = moveDurationFrames(grab);
      const lateFrame = Math.ceil(total * LATE_RECOVERY_FRAC);
      expect(canCancelMove(grab, 'whiff', grab.startup, 'dash', { airDashes: 1, propulsion: 100 }).ok, mech).toBe(false);
      expect(canCancelMove(grab, 'whiff', lateFrame - 1, 'dash', { airDashes: 1, propulsion: 100 }).ok, mech).toBe(false);
      const late = canCancelMove(grab, 'whiff', lateFrame, 'dash', { airDashes: 1, propulsion: 100 });
      expect(late.ok, mech).toBe(true);
      expect(late.rule?.window).toBe('lateRecovery');
      expect(canCancelMove(grab, 'hit', lateFrame, 'dash', { airDashes: 1, propulsion: 100 }).ok, mech).toBe(false);
    }
  });

  it('canCancelMove: non-ultimate skills open dash/jump on hit, block and active end only', () => {
    for (const mech of MECHS) {
      for (const type of ['skillQ', 'skillE'] as const) {
        const m = findMove(mech, type)!;
        const activeEnd = m.startup + activeTotal(m);
        expect(canCancelMove(m, 'hit', m.startup, 'dash', { energy: 100 }).ok, m.id).toBe(true);
        expect(canCancelMove(m, 'blocked', m.startup, 'jump', { grounded: true }).ok, m.id).toBe(true);
        expect(canCancelMove(m, 'activeEnd', activeEnd - 1, 'dash', {}).ok, `${m.id} before active end`).toBe(false);
        expect(canCancelMove(m, 'activeEnd', activeEnd, 'dash', {}).ok, `${m.id} at active end`).toBe(true);
        expect(canCancelMove(m, 'activeEnd', moveDurationFrames(m) - 1, 'jump', { grounded: false }).ok, m.id).toBe(true);
        expect(canCancelMove(m, 'whiff', moveDurationFrames(m) - 1, 'dash', {}).ok, `${m.id} whiff`).toBe(false);
      }
    }
  });

  it('canCancelMove: ultimates never allow any cancel', () => {
    for (const m of ALL_MOVES.filter(x => x.type === 'skillR')) {
      const total = moveDurationFrames(m);
      for (let f = 0; f < total; f += Math.max(1, Math.floor(total / 7))) {
        for (const outcome of ALL_OUTCOMES) {
          for (const to of ALL_TARGETS) {
            const res = canCancelMove(m, outcome, f, to, { energy: 100, propulsion: 100, grounded: true, airDashes: 3 });
            expect(res.ok, `${m.id}@${f} ${outcome}->${to}`).toBe(false);
            expect(res.reason).toBe('window');
          }
        }
      }
    }
  });

  it('canCancelMove: guard only opens after active frames end', () => {
    const light = findMove('blade', 'light', 1)!;
    const activeEnd = light.startup + activeTotal(light);
    const withGuard: MoveFrameData = {
      ...light,
      cancelWindows: [{ fromAction: light.id, window: 'onActive', toAction: 'guard' }],
    };
    expect(canCancelMove(withGuard, 'activeEnd', light.startup, 'guard', {}).ok).toBe(false);
    expect(canCancelMove(withGuard, 'activeEnd', activeEnd - 1, 'guard', {}).ok).toBe(false);
    expect(canCancelMove(withGuard, 'activeEnd', activeEnd, 'guard', {}).ok).toBe(true);
    expect(canCancelMove(withGuard, 'hit', activeEnd, 'guard', {}).ok).toBe(false);
    expect(canCancelMove(light, 'hit', light.startup, 'guard', {}).ok).toBe(false);
  });

  it('canCancelMove: resource shortage reports resource, airDash needs airDashes > 0', () => {
    const air = findMove('dash', 'air')!;
    const f = air.startup;
    const noStock = canCancelMove(air, 'hit', f, 'airDash', { propulsion: 100, airDashes: 0 });
    expect(noStock.ok).toBe(false);
    expect(noStock.reason).toBe('air');
    const noProp = canCancelMove(air, 'hit', f, 'airDash', { propulsion: 10, airDashes: 2 });
    expect(noProp.ok).toBe(false);
    expect(noProp.reason).toBe('resource');
    expect(noProp.rule?.toAction).toBe('airDash');
    const ok = canCancelMove(air, 'hit', f, 'airDash', { propulsion: 17, airDashes: 2 });
    expect(ok.ok).toBe(true);
    expect(ok.rule?.cost?.propulsion).toBe(17);
    const airJump = canCancelMove(air, 'hit', f, 'jump', { grounded: false });
    expect(airJump.ok).toBe(true);
    expect(airJump.rule?.toAction).toBe('jump');
    const noRule = canCancelMove(air, 'hit', f, 'grab', { energy: 100 });
    expect(noRule.ok).toBe(false);
    expect(noRule.reason).toBe('window');
    expect(canCancelMove(air, 'hit', f, 'skillQ', { energy: 0 }).ok).toBe(true);
  });
});
