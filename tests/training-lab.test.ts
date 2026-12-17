import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  DUMMY_MODES, DUMMY_HEIGHTS, DUMMY_STATES, DUMMY_BEHAVIORS, createDummySetup, dummyHeightY,
  createDummyState, createTrainingStats, TRIALS,
  type DummyMode, type DummyHeightId, type DummyStateId,
} from '../src/training/Training';
import {
  computeFrameReadout, describeFrameReadout, cancelOpenStates, frameAt, FRAME_PHASE_LABEL,
  type MoveFrameLike,
} from '../src/training/FrameReadout';
import {
  InputHistory, classifyRejectReason, describeInputEntry, INPUT_REJECT_LABEL, INPUT_REJECT_REASONS,
  DEFAULT_INPUT_HISTORY_BUFFER_MS, type InputHistoryEntry, type InputRejectReason,
} from '../src/training/InputHistory';
import {
  evaluateComboTrial, ComboTracker,
  type TrialDef as ComboTrialDef, type TrialInputEvent,
} from '../src/training/ComboTrialEvaluator';
import { TrainingDebugRenderer, DEBUG_COLORS, type DebugState } from '../src/training/TrainingDebugRenderer';

const F = 1 / 60;

describe('Training.ts · configurable dummy targets (COMBAT §8.2)', () => {
  it('DUMMY_MODES has 10 unique modes including dodge, keeping the existing entries intact', () => {
    expect(DUMMY_MODES.length).toBe(10);
    const ids = DUMMY_MODES.map(m => m.id);
    expect(new Set(ids).size).toBe(10);
    expect(ids).toContain('dodge');
    const dodge = DUMMY_MODES.find(m => m.id === 'dodge')!;
    expect(dodge.name).toBe('冲刺闪避');
    expect(dodge.desc).toContain('冲刺');
    // existing order preserved: stand, move, dodge, guard, block, attack, jump, airmove, tech, replay
    expect(ids).toEqual(['stand', 'move', 'dodge', 'guard', 'block', 'attack', 'jump', 'airmove', 'tech', 'replay']);
    expect(DUMMY_MODES[0]).toEqual({ id: 'stand', name: '静止', desc: '假人保持站立不动，便于测量单招伤害。' });
    expect(DUMMY_MODES[2].desc.length).toBeGreaterThan(4);
    expect(DUMMY_MODES[DUMMY_MODES.length - 1].id).toBe('replay');
    for (const m of DUMMY_MODES) {
      expect(m.name.length).toBeGreaterThan(0);
      expect(m.desc.length).toBeGreaterThan(0);
    }
  });

  it('DUMMY_HEIGHTS exposes ground/1.2m/2.4m and dummyHeightY maps ids to y', () => {
    expect(DUMMY_HEIGHTS.map(h => h.id)).toEqual(['ground', 'low', 'high']);
    expect(DUMMY_HEIGHTS.map(h => h.y)).toEqual([0, 1.2, 2.4]);
    expect(DUMMY_HEIGHTS.map(h => h.label)).toEqual(['地面', '低空 1.2m', '高空 2.4m']);
    expect(dummyHeightY('ground')).toBe(0);
    expect(dummyHeightY('low')).toBe(1.2);
    expect(dummyHeightY('high')).toBe(2.4);
    for (const h of DUMMY_HEIGHTS) expect(dummyHeightY(h.id as DummyHeightId)).toBe(h.y);
  });

  it('DUMMY_STATES and DUMMY_BEHAVIORS describe the six states and six behaviors', () => {
    expect(DUMMY_STATES.map(s => s.id)).toEqual(['none', 'airborne', 'knockdown', 'wall', 'corner', 'ledge']);
    expect(DUMMY_STATES.map(s => s.label)).toEqual(['常规', '浮空', '倒地', '靠墙', '靠近掩体', '平台边缘']);
    expect(DUMMY_BEHAVIORS.map(b => b.mode)).toEqual(['stand', 'move', 'dodge', 'block', 'attack', 'tech']);
    expect(DUMMY_BEHAVIORS.map(b => b.label)).toEqual(['静止', '横移', '冲刺闪避', '持续格挡', '攻击', '自动受身']);
    const modeIds = new Set(DUMMY_MODES.map(m => m.id));
    for (const b of DUMMY_BEHAVIORS) expect(modeIds.has(b.mode as DummyMode)).toBe(true);
  });

  it('createDummySetup defaults to stand/ground/none with a fresh object each call', () => {
    const a = createDummySetup();
    const b = createDummySetup();
    expect(a).toEqual({ mode: 'stand', height: 'ground', state: 'none' });
    expect(a).not.toBe(b);
    const state: DummyStateId = 'airborne';
    const setup = { ...a, height: 'high' as DummyHeightId, state };
    expect(dummyHeightY(setup.height)).toBe(2.4);
    expect(DUMMY_STATES.some(s => s.id === setup.state)).toBe(true);
  });

  it('keeps existing Training exports intact', () => {
    expect(TRIALS.length).toBe(12);
    const st = createTrainingStats();
    expect(st.bufferConsumed).toBe(0);
    expect(st.bufferRejected).toBe(0);
    expect(st.bufferRejectReasons).toEqual({});
    expect(createDummyState().dir).toBe(1);
  });
});

const slash: MoveFrameLike = {
  id: 'blade.light.1',
  startup: 6,
  active: [[6, 9]],
  recovery: 12,
  cancelWindows: [
    { window: 'onHit', toAction: 'skillQ', requiresHit: true },
    { window: 'onBlock', toAction: 'dash', requiresBlock: true },
    { window: 'onActive', toAction: 'jump' },
    { window: 'lateRecovery', toAction: 'dash' },
  ],
};

const doubleHit: MoveFrameLike = {
  id: 'blade.heavy.1',
  startup: 4,
  active: [[4, 6], [10, 13]],
  recovery: 8,
};

describe('FrameReadout · frame data readout (§8.1.1)', () => {
  it('computes 60Hz frame index and phase boundaries for startup/active/recovery/ended', () => {
    expect(frameAt(0)).toBe(0);
    expect(frameAt(0.1)).toBe(6);
    expect(frameAt(0.1 - 1e-7)).toBe(5);
    expect(frameAt(-1)).toBe(0);

    const r0 = computeFrameReadout(slash, 0);
    expect(r0.label).toBe('blade.light.1');
    expect(r0.phase).toBe('startup');
    expect(r0.frame).toBe(0);
    expect(r0.totalFrames).toBe(21);
    expect(r0.startupFrames).toBe(6);
    expect(r0.activeTotalFrames).toBe(3);
    expect(r0.recoveryStartFrame).toBe(9);
    expect(r0.phaseFrame).toBe(0);
    expect(r0.phaseRemainingFrames).toBe(6);
    expect(r0.activeRemainingFrames).toBe(3);

    const lastStartup = computeFrameReadout(slash, 5 * F);
    expect(lastStartup.phase).toBe('startup');
    expect(lastStartup.phaseFrame).toBe(5);
    expect(lastStartup.phaseRemainingFrames).toBe(1);

    const firstActive = computeFrameReadout(slash, 6 * F);
    expect(firstActive.phase).toBe('active');
    expect(firstActive.phaseFrame).toBe(0);
    expect(firstActive.phaseRemainingFrames).toBe(3);
    expect(firstActive.activeRemainingFrames).toBe(3);

    const lastActive = computeFrameReadout(slash, 8 * F);
    expect(lastActive.phase).toBe('active');
    expect(lastActive.phaseFrame).toBe(2);
    expect(lastActive.phaseRemainingFrames).toBe(1);
    expect(lastActive.activeRemainingFrames).toBe(1);

    const firstRecovery = computeFrameReadout(slash, 9 * F);
    expect(firstRecovery.phase).toBe('recovery');
    expect(firstRecovery.phaseFrame).toBe(0);
    expect(firstRecovery.phaseRemainingFrames).toBe(12);
    expect(firstRecovery.activeRemainingFrames).toBe(0);

    const lastRecovery = computeFrameReadout(slash, 20 * F);
    expect(lastRecovery.phase).toBe('recovery');
    expect(lastRecovery.phaseFrame).toBe(11);
    expect(lastRecovery.phaseRemainingFrames).toBe(1);

    const firstEnded = computeFrameReadout(slash, 21 * F);
    expect(firstEnded.phase).toBe('ended');
    expect(firstEnded.phaseFrame).toBe(0);
    expect(firstEnded.phaseRemainingFrames).toBe(0);
    expect(firstEnded.activeRemainingFrames).toBe(0);

    const later = computeFrameReadout(slash, 60 * F);
    expect(later.phase).toBe('ended');
    expect(later.frame).toBe(60);
    expect(later.phaseFrame).toBe(39);
  });

  it('handles multi-span active windows with gaps between active frames', () => {
    const at4 = computeFrameReadout(doubleHit, 4 * F);
    expect(at4.phase).toBe('active');
    expect(at4.activeTotalFrames).toBe(5);
    expect(at4.recoveryStartFrame).toBe(13);
    expect(at4.totalFrames).toBe(21);
    expect(at4.activeRemainingFrames).toBe(5);
    expect(at4.activeSpans).toEqual([[4, 6], [10, 13]]);

    const at5 = computeFrameReadout(doubleHit, 5 * F);
    expect(at5.phase).toBe('active');
    expect(at5.phaseRemainingFrames).toBe(1);
    expect(at5.activeRemainingFrames).toBe(4);

    const gap = computeFrameReadout(doubleHit, 6 * F);
    expect(gap.phase).toBe('recovery');
    expect(gap.phaseRemainingFrames).toBe(15);
    expect(gap.activeRemainingFrames).toBe(3);

    const second = computeFrameReadout(doubleHit, 10 * F);
    expect(second.phase).toBe('active');
    expect(second.phaseFrame).toBe(0);
    expect(second.phaseRemainingFrames).toBe(3);
    expect(second.activeRemainingFrames).toBe(3);

    const secondEnd = computeFrameReadout(doubleHit, 12 * F);
    expect(secondEnd.phase).toBe('active');
    expect(secondEnd.phaseFrame).toBe(2);
    expect(secondEnd.activeRemainingFrames).toBe(1);

    const rec = computeFrameReadout(doubleHit, 13 * F);
    expect(rec.phase).toBe('recovery');
    expect(rec.phaseFrame).toBe(0);
    expect(rec.phaseRemainingFrames).toBe(8);
    expect(rec.activeRemainingFrames).toBe(0);

    expect(computeFrameReadout(doubleHit, 21 * F).phase).toBe('ended');
  });

  it('opens cancel windows on hit / block / onActive / lateRecovery and closes them after the move ends', () => {
    const at = (frame: number, outcome: 'none' | 'hit' | 'blocked'): Record<string, boolean> => {
      const map: Record<string, boolean> = {};
      for (const c of cancelOpenStates(slash, frame, outcome)) map[c.window] = c.open;
      return map;
    };

    // frame 6: active, on hit only the hit window is open
    expect(at(6, 'hit')).toEqual({ onHit: true, onBlock: false, onActive: false, lateRecovery: false });
    expect(at(6, 'blocked')).toEqual({ onHit: false, onBlock: true, onActive: false, lateRecovery: false });
    expect(at(6, 'none')).toEqual({ onHit: false, onBlock: false, onActive: false, lateRecovery: false });

    // frame 10 (recovery): onActive opens at the end of the last active span (frame 9)
    expect(at(10, 'none').onActive).toBe(true);
    expect(at(10, 'blocked').onBlock).toBe(true);
    expect(at(10, 'hit').onHit).toBe(true);
    expect(at(10, 'none').lateRecovery).toBe(false);

    // lateRecovery opens at recoveryStart + ceil(12 * 0.65) = 9 + 8 = 17
    expect(at(16, 'none').lateRecovery).toBe(false);
    expect(at(17, 'none').lateRecovery).toBe(true);
    expect(at(17, 'none').onActive).toBe(true);

    // once the move has ended every window is closed
    expect(at(21, 'hit')).toEqual({ onHit: false, onBlock: false, onActive: false, lateRecovery: false });
    expect(at(21, 'blocked').onBlock).toBe(false);

    // requiresHit / requiresBlock gate the window regardless of outcome
    const gated: MoveFrameLike = {
      startup: 2, active: [[2, 4]], recovery: 10,
      cancelWindows: [
        { window: 'onActive', toAction: 'skillQ', requiresHit: true },
        { window: 'onActive', toAction: 'jump', requiresHit: true, requiresBlock: true },
      ],
    };
    const states = cancelOpenStates(gated, 8, 'none');
    expect(states).toEqual([
      { window: 'onActive', toAction: 'skillQ', open: false },
      { window: 'onActive', toAction: 'jump', open: false },
    ]);
    expect(cancelOpenStates(gated, 8, 'hit').map(s => s.open)).toEqual([true, false]);
    expect(cancelOpenStates(gated, 8, 'blocked').map(s => s.open)).toEqual([false, false]);

    // readout carries the same cancel state
    const r = computeFrameReadout(slash, 10 * F, 'blocked');
    expect(r.cancelOpen).toEqual([
      { window: 'onHit', toAction: 'skillQ', open: false },
      { window: 'onBlock', toAction: 'dash', open: true },
      { window: 'onActive', toAction: 'jump', open: true },
      { window: 'lateRecovery', toAction: 'dash', open: false },
    ]);
  });

  it('describeFrameReadout emits Chinese panel lines for the readout', () => {
    const startup = describeFrameReadout(computeFrameReadout(slash, 0));
    expect(startup[0]).toBe('动作: blade.light.1');
    expect(startup.some(l => l.includes('前摇'))).toBe(true);
    expect(startup.some(l => l.includes('活跃'))).toBe(true);
    expect(startup.some(l => l.includes('恢复'))).toBe(true);
    expect(startup).toContain('前摇 6F');
    expect(startup).toContain('活跃 1-3F');
    expect(startup).toContain('恢复 12F');
    expect(startup).toContain('取消: 命中→skillQ 关闭');
    expect(FRAME_PHASE_LABEL.startup).toBe('前摇');

    const active = describeFrameReadout(computeFrameReadout(slash, 6 * F, 'hit'));
    expect(active[1]).toContain(FRAME_PHASE_LABEL.active);
    expect(active).toContain('取消: 命中→skillQ 开放');
    expect(active).toContain('取消: 格挡→dash 关闭');
    expect(active).toContain('活跃 1-3F');

    const late = describeFrameReadout(computeFrameReadout(slash, 17 * F));
    expect(late).toContain('取消: 后摇末段→dash 开放');
    expect(late).toContain('取消: 命中→skillQ 关闭');

    const multi = describeFrameReadout(computeFrameReadout(doubleHit, 4 * F));
    expect(multi).toContain('活跃 1-2F / 3-5F');
    expect(multi).toContain('前摇 4F');
    expect(multi).toContain('恢复 8F');
    expect(multi).toContain('取消: 无');
  });

  it('returns an idle readout for a null move', () => {
    const r = computeFrameReadout(null, 0.5);
    expect(r.label).toBe('idle');
    expect(r.phase).toBe('idle');
    expect(r.frame).toBe(30);
    expect(r.totalFrames).toBe(0);
    expect(r.startupFrames).toBe(0);
    expect(r.activeTotalFrames).toBe(0);
    expect(r.recoveryStartFrame).toBe(0);
    expect(r.phaseFrame).toBe(0);
    expect(r.phaseRemainingFrames).toBe(0);
    expect(r.activeRemainingFrames).toBe(0);
    expect(r.cancelOpen).toEqual([]);
    expect(r.activeSpans).toEqual([]);
    const lines = describeFrameReadout(r);
    expect(lines[0]).toBe('动作: idle');
    expect(lines[1]).toContain(FRAME_PHASE_LABEL.idle);
    expect(lines).toContain('取消: 无');
    // a move without an explicit id falls back to its action name
    expect(computeFrameReadout({ action: 'basic', startup: 2, active: [[2, 3]], recovery: 4 }, 0).label).toBe('basic');
    expect(computeFrameReadout({ startup: 2, active: [[2, 3]], recovery: 4 }, 0).label).toBe('move');
  });
});

describe('InputHistory · input buffering history (COMBAT §8.4)', () => {
  it('records buffered presses and consumes the oldest matching entry', () => {
    const h = new InputHistory();
    expect(h.limit).toBe(64);
    const e = h.press('basic', 100, 6, { bufferMs: 200, context: 'neutral' });
    expect(e.seq).toBe(1);
    expect(e.tMs).toBe(100);
    expect(e.frame).toBe(6);
    expect(e.outcome).toBe('buffered');
    expect(e.buffered).toBe(true);
    expect(e.bufferMs).toBe(200);
    expect(e.expiresAtMs).toBe(300);
    expect(e.context).toBe('neutral');
    expect(e.reason).toBeUndefined();

    const second = h.press('basic', 110, 7, { bufferMs: 120 });
    const consumed = h.consume('basic', 'light.2');
    expect(consumed).toBe(e);
    expect(e.outcome).toBe('consumed');
    expect(e.consumedBy).toBe('light.2');
    expect(second.outcome).toBe('buffered');
    const next = h.consume('basic', 'light.3', 200);
    expect(next).toBe(second);
    expect(second.consumedBy).toBe('light.3');
    expect(h.consume('basic', 'light.4')).toBeNull();
    expect(h.consume('jump', 'jumpStart')).toBeNull();

    const dflt = h.press('jump', 0, 0);
    expect(dflt.bufferMs).toBe(DEFAULT_INPUT_HISTORY_BUFFER_MS);
    expect(dflt.expiresAtMs).toBe(DEFAULT_INPUT_HISTORY_BUFFER_MS);
  });

  it('expires buffered entries only when tMs >= expiresAtMs and keeps early-press reasons', () => {
    const h = new InputHistory();
    const a = h.press('basic', 100, 6, { bufferMs: 200 }); // expires at 300
    const b = h.press('dash', 120, 7, { bufferMs: 100, reason: 'tooEarly' }); // expires at 220
    const c = h.press('jump', 130, 8, { bufferMs: 500 }); // expires at 630
    expect(b.outcome).toBe('buffered');
    expect(b.buffered).toBe(true);
    expect(b.reason).toBe('tooEarly');

    expect(h.expire(219)).toEqual([]);
    expect(b.outcome).toBe('buffered');

    const first = h.expire(220);
    expect(first).toEqual([b]);
    expect(b.outcome).toBe('expired');
    expect(b.reason).toBe('tooEarly');
    expect(b.buffered).toBe(true);

    expect(h.expire(299)).toEqual([]);
    expect(a.outcome).toBe('buffered');

    const secondExpire = h.expire(300);
    expect(secondExpire).toEqual([a]);
    expect(a.outcome).toBe('expired');
    expect(a.reason).toBe('bufferTooShort');
    expect(c.outcome).toBe('buffered');

    // consumed entries never expire afterwards
    h.consume('jump', 'jumpStart');
    expect(h.expire(1000)).toEqual([]);
    expect(c.outcome).toBe('consumed');

    // consume with tMs only consumes entries still alive at that time
    const h2 = new InputHistory();
    const stale = h2.press('basic', 0, 0, { bufferMs: 100 });
    expect(h2.consume('basic', 'light.2', 100)).toBeNull();
    expect(stale.outcome).toBe('expired');
  });

  it('rejects presses with a reason and supports rejecting pending entries by window', () => {
    const h = new InputHistory();
    const stunned = h.press('skillQ', 50, 3, { accepted: false, reason: 'stunned' });
    expect(stunned.outcome).toBe('rejected');
    expect(stunned.buffered).toBe(false);
    expect(stunned.reason).toBe('stunned');
    expect(stunned.bufferMs).toBe(0);
    expect(stunned.expiresAtMs).toBe(50);

    const noReason = h.press('basic', 60, 4, { accepted: false });
    expect(noReason.outcome).toBe('rejected');
    expect(noReason.reason).toBe('stateNotAllowed');

    const h2 = new InputHistory();
    const buffered = h2.press('basic', 0, 0, { bufferMs: 100 });
    expect(h2.reject('basic', 'stateNotAllowed', 'onRecovery')).toBe(true);
    expect(buffered.outcome).toBe('rejected');
    expect(buffered.reason).toBe('stateNotAllowed');
    expect(buffered.consumedBy).toBe('onRecovery');
    expect(h2.reject('basic', 'stunned')).toBe(false);
    expect(h2.reject('dash', 'stunned')).toBe(false);
    expect(h2.consume('basic', 'light.2')).toBeNull();
  });

  it('classifyRejectReason follows the documented priority order', () => {
    // stunned beats everything, including missing resources and a closed window
    expect(classifyRejectReason({ stunned: true, canAct: false, energyShort: true, windowOpen: false })).toBe('stunned');
    // cannot act beats resource shortage
    expect(classifyRejectReason({ canAct: false, energyShort: true })).toBe('stateNotAllowed');
    // resources / cooldown map to resourceShortage
    expect(classifyRejectReason({ energyShort: true })).toBe('resourceShortage');
    expect(classifyRejectReason({ propulsionShort: true })).toBe('resourceShortage');
    expect(classifyRejectReason({ cooldownActive: true })).toBe('resourceShortage');
    // a closed cancel window is a state problem
    expect(classifyRejectReason({ windowOpen: false })).toBe('stateNotAllowed');
    expect(classifyRejectReason({ canAct: true, windowOpen: false })).toBe('stateNotAllowed');
    // open window with resources and no stun → accepted
    expect(classifyRejectReason({ stunned: false, canAct: true, windowOpen: true })).toBeNull();
    expect(classifyRejectReason({})).toBeNull();
  });

  it('summarises outcomes and reasons, caps at the limit and keeps recent entries', () => {
    const h = new InputHistory();
    h.press('basic', 0, 0, { bufferMs: 100 }); // consumed
    h.press('dash', 10, 1, { bufferMs: 50 }); // expires at 60 → bufferTooShort
    h.press('skillQ', 20, 2, { accepted: false, reason: 'stunned' }); // rejected
    h.press('jump', 30, 3, { bufferMs: 500, reason: 'tooEarly' }); // expires at 530 → tooEarly
    h.consume('basic', 'light.2');
    const expired = h.expire(600);
    expect(expired.length).toBe(2);

    const s = h.summary();
    expect(s.total).toBe(4);
    expect(s.consumed).toBe(1);
    expect(s.expired).toBe(2);
    expect(s.rejected).toBe(1);
    expect(s.pending).toBe(0);
    const expectedReasons: Record<InputRejectReason, number> = {
      tooEarly: 1, bufferTooShort: 1, stateNotAllowed: 0, resourceShortage: 0, stunned: 1, guardLocked: 0,
    };
    expect(s.byReason).toEqual(expectedReasons);
    for (const r of INPUT_REJECT_REASONS) expect(s.byReason[r]).toBe(expectedReasons[r]);

    expect(h.recent(2).map(e => e.action)).toEqual(['skillQ', 'jump']);
    expect(h.recent().length).toBe(4);
    expect(h.recent(0)).toEqual([]);

    const capped = new InputHistory(3);
    expect(capped.limit).toBe(3);
    capped.press('basic', 0, 0);
    capped.press('dash', 1, 1);
    capped.press('jump', 2, 2);
    capped.press('skillQ', 3, 3);
    expect(capped.entries.length).toBe(3);
    expect(capped.entries.map(e => e.action)).toEqual(['dash', 'jump', 'skillQ']);
    expect(capped.entries.map(e => e.seq)).toEqual([2, 3, 4]);
    expect(capped.summary().total).toBe(3);

    capped.clear();
    expect(capped.entries.length).toBe(0);
    expect(capped.summary().total).toBe(0);
    expect(capped.press('basic', 10, 1).seq).toBe(1);
  });

  it('round-trips through serialize/deserialize without sharing entry objects', () => {
    const h = new InputHistory();
    h.press('basic', 0, 0, { bufferMs: 100, context: 'ground' });
    h.press('skillQ', 10, 1, { accepted: false, reason: 'resourceShortage' });
    h.consume('basic', 'light.2');
    h.press('dash', 20, 2, { bufferMs: 80 });

    const serialized = h.serialize();
    expect(serialized).toEqual(h.entries);
    expect(serialized[0]).not.toBe(h.entries[0]);
    serialized[0].action = 'tampered';
    expect(h.entries[0].action).toBe('basic');

    const restored = InputHistory.deserialize(h.serialize(), 8);
    expect(restored.limit).toBe(8);
    expect(restored.entries).toEqual(h.entries);
    expect(restored.entries[0]).not.toBe(h.entries[0]);
    expect(restored.summary()).toEqual(h.summary());
    const consumed = restored.consume('dash', 'dashCancel');
    expect(consumed?.outcome).toBe('consumed');
    expect(consumed?.consumedBy).toBe('dashCancel');
    expect(restored.press('jump', 200, 12).seq).toBe(h.entries[h.entries.length - 1].seq + 1);

    const limited = InputHistory.deserialize(h.serialize(), 2);
    expect(limited.entries.length).toBe(2);
    expect(limited.entries.map(e => e.action)).toEqual(['skillQ', 'dash']);
  });

  it('describeInputEntry renders compact Chinese lines and label map is complete', () => {
    expect(INPUT_REJECT_LABEL).toEqual({
      tooEarly: '按太早', bufferTooShort: '缓冲太短', stateNotAllowed: '状态不允许',
      resourceShortage: '资源不足', stunned: '受击僵直', guardLocked: '防御锁定',
    });

    const h = new InputHistory();
    const buffered = h.press('basic', 100, 6, { bufferMs: 200 });
    expect(describeInputEntry(buffered)).toBe('6F 普攻 → 已缓冲(200ms)');
    h.consume('basic', 'light.1');

    const consumed = h.press('basic', 100, 12, { bufferMs: 200 });
    h.consume('basic', 'light.2');
    expect(consumed.consumedBy).toBe('light.2');
    expect(describeInputEntry(consumed)).toBe('12F 普攻 → 命中确认(consumed by light.2)');

    const expired = h.press('skillQ', 200, 14, { bufferMs: 100 });
    h.expire(300);
    expect(describeInputEntry(expired)).toBe('14F 技能Q → 过期(缓冲太短)');

    const early = h.press('dash', 300, 15, { bufferMs: 100, reason: 'tooEarly' });
    h.expire(400);
    expect(describeInputEntry(early)).toBe('15F 冲刺 → 过期(按太早)');

    const rejected = h.press('skillR', 500, 16, { accepted: false, reason: 'resourceShortage', context: 'air' });
    expect(describeInputEntry(rejected)).toBe('16F 技能R → 拒绝(资源不足) [air]');

    const rejectedBy = h.press('basic', 600, 17, { bufferMs: 100 });
    h.reject('basic', 'stateNotAllowed', 'onRecovery');
    expect(describeInputEntry(rejectedBy)).toBe('17F 普攻 → 拒绝(状态不允许 by onRecovery)');

    const pending: InputHistoryEntry = {
      seq: 99, tMs: 0, frame: 18, action: 'customMove', buffered: false, bufferMs: 0, expiresAtMs: 0, outcome: 'pending',
    };
    expect(describeInputEntry(pending)).toBe('18F customMove → 等待');
  });
});

const threeHitTrial: ComboTrialDef = {
  id: 'blade_bnb',
  name: '赤刃三段',
  mech: 'blade',
  steps: [
    { action: 'basic', requiresHit: true, maxGapMs: 400 },
    { action: 'basic', requiresHit: true, maxGapMs: 400 },
    { action: 'skillQ', requiresHit: true },
  ],
  timeLimitMs: 2000,
  minDamage: 30,
};

const threeHitEvents: TrialInputEvent[] = [
  { tMs: 100, frame: 6, kind: 'press', action: 'basic' },
  { tMs: 140, frame: 8, kind: 'hit', damage: 12 },
  { tMs: 300, frame: 18, kind: 'press', action: 'basic' },
  { tMs: 350, frame: 21, kind: 'hit', damage: 14 },
  { tMs: 600, frame: 36, kind: 'press', action: 'skillQ' },
  { tMs: 700, frame: 42, kind: 'hit', damage: 16 },
];

describe('ComboTrialEvaluator · combo challenges and recording stats (§8.1.4–§8.1.5)', () => {
  it('evaluates a successful 3-step sequence with hits as an S rank', () => {
    const r = evaluateComboTrial(threeHitTrial, threeHitEvents);
    expect(r.success).toBe(true);
    expect(r.completedSteps).toBe(3);
    expect(r.totalSteps).toBe(3);
    expect(r.failStep).toBeNull();
    expect(r.failFrame).toBeNull();
    expect(r.completedAtMs).toBe(700);
    expect(r.damage).toBe(42);
    expect(r.score).toBe('S');
    expect(r.scoreValue).toBe(83); // round(100 * 0.65 * 0.5 + 50)
  });

  it('applies S/A/B score thresholds by completion ratio and fails past the time limit', () => {
    const trial: ComboTrialDef = { id: 'q', name: '单步', steps: [{ action: 'basic' }], timeLimitMs: 1000 };
    const run = (tMs: number, frame: number) => evaluateComboTrial(trial, [{ tMs, frame, kind: 'press', action: 'basic' }]);

    const s = run(700, 42);
    expect(s.success).toBe(true);
    expect(s.score).toBe('S');
    expect(s.scoreValue).toBe(65);
    expect(s.failFrame).toBeNull();

    const aAtBoundary = run(850, 51);
    expect(aAtBoundary.score).toBe('A');
    expect(aAtBoundary.scoreValue).toBe(58);

    const aInside = run(701, 42);
    expect(aInside.score).toBe('A');

    const b = run(851, 51);
    expect(b.score).toBe('B');

    const atLimit = run(1000, 60);
    expect(atLimit.success).toBe(true);
    expect(atLimit.score).toBe('B');
    expect(atLimit.scoreValue).toBe(50);

    const late = run(1001, 60);
    expect(late.success).toBe(false);
    expect(late.score).toBe('fail');
    expect(late.scoreValue).toBe(0);
    expect(late.completedSteps).toBe(0);
    expect(late.failStep).toBe(0);
    expect(late.failFrame).toBe(60);
    expect(late.completedAtMs).toBeNull();
  });

  it('fails when a required hit is missing before the next press', () => {
    const r = evaluateComboTrial(threeHitTrial, [
      { tMs: 100, frame: 6, kind: 'press', action: 'basic' },
      { tMs: 300, frame: 18, kind: 'press', action: 'basic' },
      { tMs: 400, frame: 24, kind: 'hit', damage: 12 },
    ]);
    expect(r.success).toBe(false);
    expect(r.failStep).toBe(0);
    expect(r.failFrame).toBe(18);
    expect(r.completedSteps).toBe(0);
    expect(r.completedAtMs).toBeNull();
    expect(r.score).toBe('fail');
    expect(r.scoreValue).toBe(0);
  });

  it('fails when the gap between presses exceeds maxGapMs', () => {
    const r = evaluateComboTrial(threeHitTrial, [
      { tMs: 100, frame: 6, kind: 'press', action: 'basic' },
      { tMs: 120, frame: 7, kind: 'hit', damage: 12 },
      { tMs: 600, frame: 36, kind: 'press', action: 'basic' },
      { tMs: 650, frame: 39, kind: 'hit', damage: 14 },
    ]);
    expect(r.success).toBe(false);
    expect(r.failStep).toBe(1);
    expect(r.failFrame).toBe(36);
    expect(r.completedSteps).toBe(1);
    expect(r.damage).toBe(12);
    expect(r.completedAtMs).toBeNull();
  });

  it('fails on wrong presses, explicit end events and incomplete runs at the deadline frame', () => {
    const single: ComboTrialDef = { id: 'one', name: '单招', steps: [{ action: 'basic' }], timeLimitMs: 500 };

    const wrong = evaluateComboTrial(single, [{ tMs: 100, frame: 6, kind: 'press', action: 'dash' }]);
    expect(wrong.success).toBe(false);
    expect(wrong.failStep).toBe(0);
    expect(wrong.failFrame).toBe(6);
    expect(wrong.completedSteps).toBe(0);

    const endedEarly = evaluateComboTrial(single, [{ tMs: 200, frame: 12, kind: 'end' }]);
    expect(endedEarly.success).toBe(false);
    expect(endedEarly.failStep).toBe(0);
    expect(endedEarly.failFrame).toBe(12);

    const noInput = evaluateComboTrial(single, []);
    expect(noInput.success).toBe(false);
    expect(noInput.failStep).toBe(0);
    expect(noInput.failFrame).toBe(30); // floor(500ms * 60 / 1000)
    expect(noInput.completedAtMs).toBeNull();

    // unsorted events still evaluate chronologically
    const unsorted = evaluateComboTrial(single, [
      { tMs: 400, kind: 'end' },
      { tMs: 100, frame: 6, kind: 'press', action: 'basic' },
    ]);
    expect(unsorted.success).toBe(true);
    expect(unsorted.completedAtMs).toBe(100);

    // label matching and cancel events
    const labeled: ComboTrialDef = { id: 'l', name: '标签', steps: [{ action: 'skillQ' }], timeLimitMs: 1000 };
    const viaLabel = evaluateComboTrial(labeled, [{ tMs: 200, kind: 'cancel', label: 'blade.skillQ' }]);
    expect(viaLabel.success).toBe(true);
    expect(viaLabel.completedAtMs).toBe(200);
    expect(viaLabel.score).toBe('S');
    expect(viaLabel.scoreValue).toBe(90); // round(100 * 0.8 * 0.5 + 50)
  });

  it('fails when minDamage is not reached even if all steps land', () => {
    const weak = threeHitEvents.map(e => (e.kind === 'hit' ? { ...e, damage: 5 } : e));
    const r = evaluateComboTrial(threeHitTrial, weak);
    expect(r.success).toBe(false);
    expect(r.score).toBe('fail');
    expect(r.scoreValue).toBe(0);
    expect(r.damage).toBe(15);
    expect(r.completedSteps).toBe(3);
    expect(r.failStep).toBe(2);
    expect(r.failFrame).toBe(36);
    expect(r.completedAtMs).toBeNull();
  });

  it('ComboTracker records attempts, best damage and success rate', () => {
    const tracker = new ComboTracker(threeHitTrial);
    expect(tracker.attempts).toBe(0);
    expect(tracker.bestDamage).toBe(0);
    expect(tracker.lastResult).toBeNull();
    expect(tracker.successRate).toBe(0);

    const failed = tracker.step([{ tMs: 100, frame: 6, kind: 'press', action: 'dash' }]);
    expect(failed.success).toBe(false);
    expect(tracker.attempts).toBe(1);
    expect(tracker.bestDamage).toBe(0);
    expect(tracker.successRate).toBe(0);
    expect(tracker.lastResult).toBe(failed);

    const full = tracker.step(threeHitEvents);
    expect(full.success).toBe(true);
    expect(tracker.attempts).toBe(2);
    expect(tracker.bestDamage).toBe(42);
    expect(tracker.successRate).toBe(0.5);
    expect(tracker.lastResult).toBe(full);

    const lighter = threeHitEvents.map(e => (e.kind === 'hit' ? { ...e, damage: 11 } : e));
    const second = tracker.step(lighter);
    expect(second.success).toBe(true);
    expect(second.damage).toBe(33);
    expect(tracker.attempts).toBe(3);
    expect(tracker.bestDamage).toBe(42);
    expect(tracker.successRate).toBeCloseTo(2 / 3, 9);

    tracker.reset();
    expect(tracker.attempts).toBe(0);
    expect(tracker.bestDamage).toBe(0);
    expect(tracker.successRate).toBe(0);
    expect(tracker.lastResult).toBeNull();
  });

  it('ComboTracker buffers frame steps without scoring and evaluates on step()', () => {
    const tracker = new ComboTracker(threeHitTrial);
    tracker.recordFrameStep([threeHitEvents[0]], 1);
    tracker.recordFrameStep([threeHitEvents[1]], 2);
    expect(tracker.attempts).toBe(0);
    expect(tracker.lastResult).toBeNull();
    expect(tracker.pendingEvents.length).toBe(2);
    expect(tracker.pendingFrames).toBe(3);

    const r = tracker.step(threeHitEvents.slice(2));
    expect(r.success).toBe(true);
    expect(r.damage).toBe(42);
    expect(tracker.attempts).toBe(1);
    expect(tracker.pendingEvents.length).toBe(0);
    expect(tracker.pendingFrames).toBe(0);
  });

  it('ComboTracker without a trial scores freeform combos from recorded events', () => {
    const tracker = new ComboTracker();
    const r = tracker.step([
      { tMs: 100, frame: 6, kind: 'press', action: 'basic' },
      { tMs: 150, frame: 9, kind: 'hit', damage: 10 },
      { tMs: 300, frame: 18, kind: 'press', action: 'dash' },
      { tMs: 340, frame: 20, kind: 'hit', damage: 7 },
    ]);
    expect(r.success).toBe(true);
    expect(r.completedSteps).toBe(2);
    expect(r.damage).toBe(17);
    expect(r.score).toBe('B');
    expect(tracker.attempts).toBe(1);
    expect(tracker.bestDamage).toBe(17);
    expect(tracker.successRate).toBe(1);
  });
});

describe('TrainingDebugRenderer · pooled hitbox debug rendering (§8.1.3)', () => {
  const fullState: DebugState = {
    attacker: { x: 0, y: 1, z: 0, radius: 0.5, height: 2 },
    defender: { x: 3, y: 1, z: 0, radius: 0.5, height: 2 },
    attackBoxes: [
      { x: 1.2, y: 1, z: 0, radius: 0.8, height: 1.2 },
      { x: 1.4, y: 1.1, z: 0, radius: 0.5 },
    ],
    grabBox: { x: 1, y: 1, z: 0, radius: 0.6 },
    hurtBoxes: [
      { x: 3, y: 1, z: 0, radius: 0.5, height: 2 },
      { x: 3, y: 1.8, z: 0, radius: 0.4 },
    ],
    aoes: [{ x: 2, z: 1, radius: 2.2 }],
    projectiles: [{ x: 0, y: 1.2, z: 0, vx: 10, vz: 0, radius: 0.3 }],
    landingPoint: { x: 2, y: 0, z: 1, radius: 1.5 },
    groundY: 0.5,
    groundArenas: [
      { x: 0, z: 0, halfW: 6, halfD: 4, y: 0.5 },
      { x: 1, z: 1, halfW: 2, halfD: 2, y: 2.4 },
    ],
  };

  const visibleChildren = (r: TrainingDebugRenderer): number => r.group.children.filter(c => c.visible).length;

  it('builds the pool up-front and never grows the group across updates', () => {
    const r = new TrainingDebugRenderer();
    expect(r.group.name).toBe('TrainingDebug');
    expect(r.group.visible).toBe(true);
    const baseline = r.group.children.length;
    expect(baseline).toBe(24 + 8 + 12 * 2 + 1 + 1);
    expect(r.activeCount).toEqual({ boxes: 0, aoes: 0, projectiles: 0 });
    expect(visibleChildren(r)).toBe(0);

    r.update(fullState);
    expect(r.group.children.length).toBe(baseline);
    r.update({ ...fullState, attackBoxes: Array.from({ length: 40 }, (_, i) => ({ x: i, y: 1, z: 0, radius: 0.5 })) });
    expect(r.group.children.length).toBe(baseline);
    r.update({});
    expect(r.group.children.length).toBe(baseline);
    expect(visibleChildren(r)).toBe(0);

    const small = new TrainingDebugRenderer({ boxes: 2, aoes: 1, projectiles: 1 });
    expect(small.group.children.length).toBe(2 + 1 + 1 * 2 + 1 + 1);
    small.update(fullState);
    expect(small.group.children.length).toBe(7);
    expect(small.activeCount).toEqual({ boxes: 2, aoes: 1, projectiles: 1 });
    small.update({});
    expect(small.group.children.length).toBe(7);
  });

  it('activates the expected pool slots for a full state and hides all for an empty state', () => {
    const r = new TrainingDebugRenderer();
    r.update(fullState);
    expect(r.activeCount).toEqual({ boxes: 7, aoes: 1, projectiles: 1 });
    expect(visibleChildren(r)).toBe(7 + 1 + 2 + 1 + 1); // boxes, aoe, projectile + path, landing, ground

    const firstBox = r.group.children[0] as THREE.Mesh;
    expect(firstBox.visible).toBe(true);
    expect(firstBox.position.x).toBe(1.2);
    expect(firstBox.scale.x).toBeCloseTo(1.6, 6);
    expect(firstBox.scale.y).toBeCloseTo(1.2, 6);
    expect((firstBox.material as THREE.MeshBasicMaterial).color.getHex()).toBe(DEBUG_COLORS.attack);
    const grabBox = r.group.children[2] as THREE.Mesh;
    expect((grabBox.material as THREE.MeshBasicMaterial).color.getHex()).toBe(DEBUG_COLORS.grab);
    const hurtBox = r.group.children[3] as THREE.Mesh;
    expect((hurtBox.material as THREE.MeshBasicMaterial).color.getHex()).toBe(DEBUG_COLORS.hurt);
    const aoe = r.group.children[24] as THREE.Mesh;
    expect(aoe.visible).toBe(true);
    expect(aoe.position.y).toBeCloseTo(0.5 + 0.4, 6);
    expect(aoe.scale.x).toBeCloseTo(2.2, 6);

    // per-box color overrides reuse the pooled material
    r.update({ attackBoxes: [{ x: 0, y: 1, z: 0, radius: 1, color: 0x123456, yaw: 0.5 }] });
    expect(r.activeCount).toEqual({ boxes: 1, aoes: 0, projectiles: 0 });
    const custom = r.group.children[0] as THREE.Mesh;
    expect((custom.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0x123456);
    expect(custom.rotation.y).toBe(0.5);
    expect(r.group.children[1].visible).toBe(false);
    expect((r.group.children[24] as THREE.Mesh).visible).toBe(false);

    r.update({});
    expect(r.activeCount).toEqual({ boxes: 0, aoes: 0, projectiles: 0 });
    expect(visibleChildren(r)).toBe(0);
  });

  it('toggles visibility and disposes geometries, materials and children', () => {
    const r = new TrainingDebugRenderer();
    r.setVisible(false);
    expect(r.group.visible).toBe(false);
    r.setVisible(true);
    expect(r.group.visible).toBe(true);

    r.update(fullState);
    expect(r.group.children.length).toBeGreaterThan(0);
    r.dispose();
    expect(r.group.children.length).toBe(0);
    expect(r.activeCount).toEqual({ boxes: 0, aoes: 0, projectiles: 0 });
    expect(() => r.update(fullState)).not.toThrow();
    expect(r.group.children.length).toBe(0);
    expect(() => r.dispose()).not.toThrow();
  });
});
