import { describe, it, expect } from 'vitest';
import { emptyInput, type InputState } from '../src/input';
import { packInput, unpackInput } from '../src/meta/Replays';
import {
  DEFAULT_BUFFER_MS,
  INPUT_PRIORITY,
  priorityOf,
  type SerializedInputQueue,
} from '../src/combat/input/inputTypes';
import {
  classifyContext,
  derivedFlags,
  mapInputState,
  mapInputStateToQueue,
  type MapContext,
} from '../src/combat/input/inputMapping';
import { InputQueue } from '../src/combat/input/InputQueue';

function btn(o: Partial<InputState> = {}): InputState {
  return { ...emptyInput(), ...o };
}

describe('InputQueue', () => {
  it('INPUT_PRIORITY follows the plan order and priorityOf maps actions to indices', () => {
    expect(INPUT_PRIORITY).toEqual([
      'overdrive', 'guard', 'dash', 'jump', 'down', 'attack', 'skillQ', 'skillE', 'skillR', 'grab', 'lock', 'switchTarget',
    ]);
    expect(priorityOf('overdrive')).toBe(0);
    expect(priorityOf('guard')).toBeLessThan(priorityOf('dash'));
    expect(priorityOf('dash')).toBeLessThan(priorityOf('jump'));
    expect(priorityOf('jump')).toBeLessThan(priorityOf('down'));
    expect(priorityOf('down')).toBeLessThan(priorityOf('attack'));
    expect(priorityOf('attack')).toBeLessThan(priorityOf('skillQ'));
    expect(priorityOf('skillQ')).toBeLessThan(priorityOf('skillE'));
    expect(priorityOf('skillE')).toBeLessThan(priorityOf('skillR'));
    expect(priorityOf('skillR')).toBeLessThan(priorityOf('grab'));
    expect(priorityOf('grab')).toBeLessThan(priorityOf('lock'));
    expect(priorityOf('lock')).toBeLessThan(priorityOf('switchTarget'));
    expect(priorityOf('switchTarget')).toBe(INPUT_PRIORITY.length - 1);
  });

  it('expires a buffered intent exactly at the 120ms boundary (expiresAt <= now)', () => {
    const q = new InputQueue();
    expect(q.bufferMs).toBe(DEFAULT_BUFFER_MS);
    expect(DEFAULT_BUFFER_MS).toBe(120);
    const intent = q.enqueue('attack', { nowMs: 0 });
    expect(intent.pressedAt).toBe(0);
    expect(intent.expiresAt).toBe(120);
    expect(q.tick(119)).toEqual([]);
    expect(q.now).toBe(119);
    expect(q.has('attack')).toBe(true);
    const expired = q.tick(1);
    expect(q.now).toBe(120);
    expect(expired).toHaveLength(1);
    expect(expired[0].intent.id).toBe(intent.id);
    expect(expired[0].outcome).toBe('expired');
    expect(expired[0].reason).toBe('bufferTooShort');
    expect(expired[0].atMs).toBe(120);
    expect(q.has('attack')).toBe(false);
    expect(q.pending).toHaveLength(0);
    expect(q.history[q.history.length - 1]).toEqual(expired[0]);
  });

  it('honours custom bufferMs and clamps setBufferMs / per-enqueue overrides to 40–500ms', () => {
    const q = new InputQueue(60);
    expect(q.bufferMs).toBe(60);
    const d = q.enqueue('dash', { nowMs: 0 });
    expect(d.expiresAt).toBe(60);
    expect(q.tick(59)).toEqual([]);
    expect(q.tick(1).map(r => r.intent.action)).toEqual(['dash']);

    q.setBufferMs(9999);
    expect(q.bufferMs).toBe(500);
    q.setBufferMs(1);
    expect(q.bufferMs).toBe(40);
    q.setBufferMs(Number.NaN);
    expect(q.bufferMs).toBe(120);

    q.setBufferMs(200);
    const a = q.enqueue('attack', { nowMs: q.now });
    expect(a.expiresAt - a.pressedAt).toBe(200);
    const b = q.enqueue('skillQ', { nowMs: q.now, bufferMs: 50 });
    expect(b.expiresAt - b.pressedAt).toBe(50);
    const c = q.enqueue('skillE', { nowMs: q.now, bufferMs: 5000 });
    expect(c.expiresAt - c.pressedAt).toBe(500);
    const e = q.enqueue('skillR', { nowMs: q.now, bufferMs: 5 });
    expect(e.expiresAt - e.pressedAt).toBe(40);

    expect(new InputQueue(10).bufferMs).toBe(40);
    expect(new InputQueue(1000).bufferMs).toBe(500);
    expect(new InputQueue(Number.NaN).bufferMs).toBe(120);
  });

  it('queues same-frame attack/skill/jump presses independently and resolves by INPUT_PRIORITY', () => {
    const q = new InputQueue();
    const mapped = mapInputState(
      btn({ q: true, basicPress: true, basic: true, dash: true, jump: true, jumpHeld: true }),
      { grounded: true },
      0,
    );
    expect(mapped.presses.map(p => p.action)).toEqual(['dash', 'jump', 'attack', 'skillQ']);
    expect(mapped.presses.every(p => p.isNewPress)).toBe(true);
    q.ingest(mapped, 0);
    expect(q.pending.map(i => i.action)).toEqual(['dash', 'jump', 'attack', 'skillQ']);
    expect(new Set(q.pending.map(i => i.id)).size).toBe(4);
    expect(new Set(q.pending.map(i => i.expiresAt))).toEqual(new Set([120]));
    expect(q.peek('attack')?.expiresAt).toBe(120);
    expect(q.peek('skillQ')?.expiresAt).toBe(120);
    expect(q.peek('jump')?.expiresAt).toBe(120);

    const resolved = q.resolve({ attack: true, skillQ: true, jump: true, dash: true }, { by: 'comboWindow' });
    expect(resolved.map(r => r.action)).toEqual(['dash', 'jump', 'attack', 'skillQ']);
    expect(resolved.every(r => r.intent.expiresAt === 120)).toBe(true);
    expect(q.pending).toHaveLength(0);
    expect(q.history.map(h => h.outcome)).toEqual(['consumed', 'consumed', 'consumed', 'consumed']);
    expect(q.history.every(h => h.by === 'comboWindow')).toBe(true);
  });

  it('classifyContext distinguishes ground, air, guard and combo states', () => {
    expect(classifyContext({ grounded: true })).toBe('ground');
    expect(classifyContext({ grounded: true, state: 'idle' })).toBe('ground');
    expect(classifyContext({ grounded: false })).toBe('air');
    expect(classifyContext({ grounded: false, state: 'idle' })).toBe('air');
    expect(classifyContext({ grounded: true, guarding: true })).toBe('guard');
    expect(classifyContext({ grounded: true, state: 'parry' })).toBe('guard');
    expect(classifyContext({ grounded: true, state: 'attack' })).toBe('combo');
    expect(classifyContext({ grounded: false, state: 'attack' })).toBe('combo');
    expect(classifyContext({ grounded: true, state: 'hurt' })).toBe('combo');
    expect(classifyContext({ grounded: true, combo: 2 })).toBe('combo');
    expect(classifyContext({ grounded: true, state: 'hold' })).toBe('hold');
  });

  it('derivedFlags keeps dropThrough, fastFall, airAttack and airSkill independent', () => {
    const base = {
      down: false, quickFall: false, jump: false, basic: false, basicPress: false,
      q: false, e: false, r: false, grounded: true,
    };
    expect(derivedFlags(base)).toEqual({ dropThrough: false, fastFall: false, airAttack: false, airSkill: false });
    expect(derivedFlags({ ...base, down: true, jump: true })).toEqual({
      dropThrough: true, fastFall: false, airAttack: false, airSkill: false,
    });
    expect(derivedFlags({ ...base, quickFall: true })).toMatchObject({ fastFall: true });
    expect(derivedFlags({ ...base, grounded: false, down: true, jump: true, basic: true, basicPress: true, q: true })).toEqual({
      dropThrough: false, fastFall: true, airAttack: true, airSkill: true,
    });
    expect(derivedFlags({ ...base, grounded: false, e: true })).toEqual({
      dropThrough: false, fastFall: false, airAttack: false, airSkill: true,
    });
    expect(derivedFlags({ ...base, grounded: false, basic: true }).airAttack).toBe(true);
  });

  it('emits air attack and air skill as separate intents with independent timers', () => {
    const q = new InputQueue(200);
    const mapped = mapInputState(
      btn({ basicPress: true, q: true, e: true, jump: true, jumpHeld: true, down: true }),
      { grounded: false },
      50,
    );
    expect(mapped.frame.context).toBe('air');
    expect(mapped.presses.map(p => p.action)).toEqual(['jump', 'attack', 'skillQ', 'skillE']);
    expect(mapped.presses[0].tag).toBe('fastFall');
    q.ingest(mapped, 50);
    expect(q.pending.map(i => i.action)).toEqual(['jump', 'attack', 'skillQ', 'skillE']);
    expect(q.peek('attack')?.context).toBe('air');
    expect(q.peek('skillQ')?.context).toBe('air');
    expect(q.peek('attack')?.expiresAt).toBe(250);
    expect(q.peek('skillE')?.expiresAt).toBe(250);
    expect(q.peek('jump')?.compound).toBe('fastFall');

    const resolved = q.resolve({ attack: true }, { by: 'airAttack' });
    expect(resolved.map(r => r.action)).toEqual(['attack']);
    expect(q.has('skillQ')).toBe(true);
    expect(q.has('skillE')).toBe(true);
    expect(q.has('jump')).toBe(true);
    expect(q.tick(200).map(r => r.intent.action)).toEqual(['jump', 'skillQ', 'skillE']);
    expect(q.now).toBe(250);
  });

  it('S+Space tags the jump press as dropThrough and contextualDropThrough consumes it', () => {
    const q = new InputQueue();
    const mapped = mapInputState(btn({ down: true, jump: true, jumpHeld: true }), { grounded: true }, 0);
    expect(mapped.frame.context).toBe('hold');
    expect(mapped.presses).toEqual([{ action: 'jump', hold: false, isNewPress: true, tag: 'dropThrough' }]);
    q.ingest(mapped, 0);
    expect(q.peek('jump')?.compound).toBe('dropThrough');
    const intent = q.contextualDropThrough(20);
    expect(intent?.action).toBe('jump');
    expect(intent?.compound).toBe('dropThrough');
    expect(q.has('jump')).toBe(false);
    expect(q.contextualDropThrough()).toBeNull();
    expect(q.history[q.history.length - 1]).toMatchObject({ outcome: 'consumed', by: 'dropThrough', atMs: 20 });
  });

  it('Ctrl/S fastFall tags down and jump; contextualFastFall picks higher priority and never touches air attack/skill', () => {
    const q = new InputQueue();
    const mapped = mapInputState(btn({ quickFall: true, basicPress: true, q: true }), { grounded: false }, 0);
    expect(mapped.presses).toEqual([
      { action: 'down', hold: false, isNewPress: true, tag: 'fastFall' },
      { action: 'attack', hold: false, isNewPress: true },
      { action: 'skillQ', hold: false, isNewPress: true },
    ]);
    q.ingest(mapped, 0);
    const ff = q.contextualFastFall(10);
    expect(ff?.action).toBe('down');
    expect(ff?.compound).toBe('fastFall');
    expect(q.has('attack')).toBe(true);
    expect(q.has('skillQ')).toBe(true);
    expect(q.has('down')).toBe(false);

    const q2 = new InputQueue();
    q2.enqueue('down', { compound: 'fastFall', nowMs: 0 });
    q2.enqueue('jump', { compound: 'fastFall', nowMs: 0 });
    const picked = q2.contextualFastFall(5);
    expect(picked?.action).toBe('jump');
    expect(picked?.compound).toBe('fastFall');
    expect(q2.has('down')).toBe(true);
    expect(q2.has('jump')).toBe(false);

    const q3 = new InputQueue();
    q3.enqueue('jump', { nowMs: 0 });
    q3.enqueue('down', { nowMs: 0 });
    expect(q3.contextualFastFall()?.action).toBe('down');
    expect(q3.has('jump')).toBe(true);

    const airJump = mapInputState(btn({ down: true, jump: true, jumpHeld: true }), { grounded: false }, 0);
    expect(airJump.presses).toEqual([{ action: 'jump', hold: false, isNewPress: true, tag: 'fastFall' }]);
    const groundJump = mapInputState(btn({ down: true, jump: true, jumpHeld: true }), { grounded: true }, 0);
    expect(groundJump.presses[0].tag).toBe('dropThrough');
  });

  it('jump cancel consumes jump during the attack window while lower-priority skill survives', () => {
    const q = new InputQueue();
    q.ingest(mapInputState(btn({ basicPress: true, basic: true }), { grounded: true, state: 'attack' }, 0), 0);
    q.ingest(mapInputState(btn({ jump: true, jumpHeld: true, q: true }), { grounded: true, state: 'attack' }, 20), 20);
    expect(q.latest.context).toBe('combo');
    expect(q.peek('attack')?.context).toBe('combo');
    expect(q.peek('jump')?.context).toBe('combo');
    expect(q.peek('skillQ')?.context).toBe('combo');

    const jumped = q.resolve({ jump: true }, { by: 'jumpCancel', atMs: 40 });
    expect(jumped.map(r => r.action)).toEqual(['jump']);
    expect(jumped[0].intent.pressedAt).toBe(20);
    expect(q.has('jump')).toBe(false);
    expect(q.has('attack')).toBe(true);
    expect(q.has('skillQ')).toBe(true);
    expect(q.peek('skillQ')?.expiresAt).toBe(140);
    const consumed = q.history.filter(h => h.outcome === 'consumed');
    expect(consumed).toHaveLength(1);
    expect(consumed[0].by).toBe('jumpCancel');
    expect(consumed[0].atMs).toBe(40);
  });

  it('dash cancel consumes only dash and leaves pending skill/attack queues intact', () => {
    const q = new InputQueue();
    q.ingest(mapInputState(btn({ dash: true, q: true, basicPress: true, r: true }), { grounded: true, state: 'skill' }, 0), 0);
    expect(q.pending.map(i => i.action)).toEqual(['dash', 'attack', 'skillQ', 'skillR']);
    const out = q.resolve({ dash: true }, { by: 'dashCancel' });
    expect(out.map(r => r.action)).toEqual(['dash']);
    expect(q.has('skillQ')).toBe(true);
    expect(q.has('skillR')).toBe(true);
    expect(q.has('attack')).toBe(true);
    expect(q.history[q.history.length - 1]).toMatchObject({ outcome: 'consumed', by: 'dashCancel' });

    const q2 = new InputQueue();
    q2.enqueue('attack', { nowMs: 0 });
    q2.enqueue('dash', { nowMs: 5 });
    expect(q2.resolve({ attack: true, dash: true }).map(r => r.action)).toEqual(['dash', 'attack']);
  });

  it('distinguishes tap and held jump, upgrades once past holdThresholdMs, and re-press while held is a fresh intent', () => {
    const q = new InputQueue(300);
    const m0 = mapInputState(btn({ jump: true, jumpHeld: true }), { grounded: true }, 0, { prev: { jumpHeld: false } });
    expect(m0.presses).toEqual([{ action: 'jump', hold: false, isNewPress: true }]);
    q.ingest(m0, 0);
    expect(q.peek('jump')?.hold).toBe(false);
    const tapId = q.peek('jump')?.id;

    expect(mapInputState(btn({ jumpHeld: true }), { grounded: true }, 100, { prev: { jumpHeld: true } }).presses).toEqual([]);
    expect(mapInputState(btn({ jumpHeld: true }), { grounded: true }, 179, { prev: { jumpHeld: true } }).presses).toEqual([]);
    const m2 = mapInputState(btn({ jumpHeld: true }), { grounded: true }, 180, { prev: { jumpHeld: true } });
    expect(m2.presses).toEqual([{ action: 'jump', hold: true, isNewPress: false }]);
    q.ingest(m2, 180);
    expect(q.pending.filter(i => i.action === 'jump')).toHaveLength(1);
    expect(q.peek('jump')?.hold).toBe(true);
    expect(q.peek('jump')?.id).not.toBe(tapId);
    expect(q.peek('jump')?.expiresAt).toBe(480);
    expect(q.history[q.history.length - 1]).toMatchObject({ outcome: 'rejected', reason: 'conflict', atMs: 180 });
    expect(q.history[q.history.length - 1].intent.id).toBe(tapId);

    expect(mapInputState(btn({ jumpHeld: true }), { grounded: true }, 260, { prev: { jumpHeld: true } }).presses).toEqual([]);

    const m4 = mapInputState(btn({ jump: true, jumpHeld: true }), { grounded: true }, 300, { prev: { jumpHeld: true } });
    expect(m4.presses).toEqual([{ action: 'jump', hold: true, isNewPress: true }]);
    q.ingest(m4, 300);
    expect(q.pending.filter(i => i.action === 'jump')).toHaveLength(1);
    expect(q.peek('jump')?.pressedAt).toBe(300);
    expect(q.peek('jump')?.expiresAt).toBe(600);
    expect(q.peek('jump')?.hold).toBe(true);

    // a tap released before the threshold never upgrades
    mapInputState(btn({ jump: true, jumpHeld: true }), { grounded: true }, 400, { prev: { jumpHeld: false } });
    expect(mapInputState(btn({}), { grounded: true }, 450, { prev: { jumpHeld: true } }).presses).toEqual([]);
    expect(mapInputState(btn({ jumpHeld: true }), { grounded: true }, 700, { prev: { jumpHeld: false } }).presses).toEqual([]);
    mapInputState(btn({}), { grounded: true }, 750, { prev: { jumpHeld: true } });

    // custom threshold
    const f0 = mapInputState(btn({ jump: true, jumpHeld: true }), { grounded: true }, 800, { prev: { jumpHeld: false }, holdThresholdMs: 100 });
    expect(f0.presses).toEqual([{ action: 'jump', hold: false, isNewPress: true }]);
    const f1 = mapInputState(btn({ jumpHeld: true }), { grounded: true }, 900, { prev: { jumpHeld: true }, holdThresholdMs: 100 });
    expect(f1.presses).toEqual([{ action: 'jump', hold: true, isNewPress: false }]);
    mapInputState(btn({}), { grounded: true }, 950, { prev: { jumpHeld: true } });
  });

  it('repeated attack replaces only the attack intent and leaves dash untouched', () => {
    const q = new InputQueue();
    const a1 = q.enqueue('attack', { nowMs: 0 });
    const d1 = q.enqueue('dash', { nowMs: 0 });
    const a2 = q.enqueue('attack', { nowMs: 30 });
    expect(q.pending.map(i => i.action)).toEqual(['dash', 'attack']);
    expect(q.peek('attack')?.id).toBe(a2.id);
    expect(q.peek('dash')?.id).toBe(d1.id);
    expect(q.history).toHaveLength(1);
    expect(q.history[0]).toMatchObject({ outcome: 'rejected', reason: 'conflict', atMs: 30 });
    expect(q.history[0].intent.id).toBe(a1.id);
    expect(a1.expiresAt).toBe(120);
    expect(a2.expiresAt).toBe(150);
    expect(q.tick(120).map(r => r.intent.action)).toEqual(['dash']);
    expect(q.has('attack')).toBe(true);

    const q2 = new InputQueue();
    const old = q2.enqueue('attack', { nowMs: 0 });
    const fresh = q2.enqueue('attack', { nowMs: 121 });
    expect(q2.peek('attack')?.id).toBe(fresh.id);
    expect(q2.history[0]).toMatchObject({ outcome: 'expired', reason: 'bufferTooShort', atMs: 120 });
    expect(q2.history[0].intent.id).toBe(old.id);
  });

  it('enqueue snapshots the latest frame values and honours explicit overrides', () => {
    const q = new InputQueue();
    q.latest = { moveX: 0.5, moveZ: -0.5, aimX: 1, aimY: 2, aimZ: 3, holds: { guard: true }, context: 'air' };
    const snap = q.enqueue('attack');
    expect(snap).toMatchObject({
      id: 1, action: 'attack', pressedAt: 0, expiresAt: 120, sequence: 0,
      moveX: 0.5, moveZ: -0.5, aimX: 1, aimY: 2, aimZ: 3, hold: false, context: 'air',
    });
    expect(snap.compound).toBeUndefined();
    const custom = q.enqueue('skillQ', {
      moveX: -1, context: 'ground', hold: true, nowMs: 50, bufferMs: 80, compound: 'fastFall', aimY: 9,
    });
    expect(custom).toMatchObject({
      id: 2, action: 'skillQ', pressedAt: 50, expiresAt: 130, sequence: 1,
      moveX: -1, hold: true, context: 'ground', compound: 'fastFall', aimY: 9,
    });
    expect(q.nextId).toBe(3);
    expect(q.sequence).toBe(2);
  });

  it('mapInputStateToQueue refreshes latest (latest value wins), emits guard on the rising edge only, lock is toggle state', () => {
    const q = new InputQueue();
    const ctx: MapContext = { grounded: true };
    const f0 = mapInputStateToQueue(
      q,
      btn({ guard: true, mx: 0.5, mz: -0.25, aimX: 2.5, aimY: 1.25, aimZ: -1.5, lockTarget: true }),
      ctx,
      0,
    );
    expect(f0).toMatchObject({ moveX: 0.5, moveZ: -0.25, aimX: 2.5, aimY: 1.25, aimZ: -1.5, context: 'ground' });
    expect(q.latest.holds).toMatchObject({ guard: true, lock: true, attack: false, jump: false, down: false });
    expect(q.has('guard')).toBe(true);
    expect(q.has('lock')).toBe(false);
    expect(q.peek('guard')?.pressedAt).toBe(0);

    const f1 = mapInputStateToQueue(q, btn({ guard: true, mx: 0 }), ctx, 16);
    expect(f1.moveX).toBe(0);
    expect(q.latest.moveX).toBe(0);
    expect(q.pending.filter(i => i.action === 'guard')).toHaveLength(1);
    expect(q.peek('guard')?.pressedAt).toBe(0);

    mapInputStateToQueue(q, btn({}), ctx, 32);
    expect(q.latest.holds.guard).toBe(false);
    mapInputStateToQueue(q, btn({ guard: true }), ctx, 48);
    expect(q.peek('guard')?.pressedAt).toBe(48);
    expect(q.history[q.history.length - 1]).toMatchObject({ outcome: 'rejected', reason: 'conflict', atMs: 48 });
  });

  it('reject records the rejection reason and rejectAll clears low-priority intents only', () => {
    const q = new InputQueue();
    const a = q.enqueue('attack', { nowMs: 0 });
    q.enqueue('skillQ', { nowMs: 0 });
    q.enqueue('overdrive', { nowMs: 0 });
    q.enqueue('guard', { nowMs: 0 });
    q.enqueue('dash', { nowMs: 0 });
    q.enqueue('jump', { nowMs: 0 });
    q.enqueue('down', { nowMs: 0 });
    q.enqueue('grab', { nowMs: 0 });
    expect(q.reject('attack', 'stunned', 'hitstun', 10)).toBe(true);
    expect(q.reject('attack', 'stunned')).toBe(false);
    expect(q.has('attack')).toBe(false);
    const last = q.history[q.history.length - 1];
    expect(last).toMatchObject({ outcome: 'rejected', reason: 'stunned', by: 'hitstun', atMs: 10 });
    expect(last.intent.id).toBe(a.id);

    q.rejectAll('stunned', 'hitstun');
    expect(q.has('skillQ')).toBe(false);
    expect(q.has('down')).toBe(false);
    expect(q.has('grab')).toBe(false);
    expect(q.has('overdrive')).toBe(true);
    expect(q.has('guard')).toBe(true);
    expect(q.has('dash')).toBe(true);
    expect(q.has('jump')).toBe(true);
    expect(q.pending.map(i => i.action)).toEqual(['overdrive', 'guard', 'dash', 'jump']);
    expect(q.history.filter(h => h.reason === 'stunned')).toHaveLength(4);
    expect(q.history.every(h => h.by === 'hitstun')).toBe(true);
  });

  it('serialize/deserialize round-trips exactly and clamps invalid buffer values', () => {
    const q = new InputQueue(150);
    q.ingest(mapInputState(btn({ mx: 0.5, mz: -0.25, aimX: 2.5, aimY: 1.25, aimZ: -3.5, basicPress: true }), { grounded: true }, 0), 0);
    q.enqueue('jump', { nowMs: 10, compound: 'dropThrough', hold: true, context: 'hold' });
    q.enqueue('skillQ', { nowMs: 20 });
    q.enqueue('guard', { nowMs: 25 });
    q.consume('skillQ', 'test', 40);
    q.reject('guard', 'stunned', 'hitstun', 50);
    q.tick(150);
    const snap = q.serialize();
    expect(snap.v).toBe(1);
    expect(snap.latest).toMatchObject({ moveX: 0.5, moveZ: -0.25, aimX: 2.5, aimY: 1.25, aimZ: -3.5, context: 'ground' });
    expect(snap.pending.map(i => i.action)).toEqual(['jump']);
    expect(snap.pending[0]).toMatchObject({
      action: 'jump', pressedAt: 10, expiresAt: 160, hold: true, context: 'hold', compound: 'dropThrough',
      moveX: 0.5, moveZ: -0.25, aimX: 2.5, aimY: 1.25, aimZ: -3.5,
    });
    expect(snap.history.map(h => [h.outcome, h.reason ?? h.by])).toEqual([
      ['consumed', 'test'],
      ['rejected', 'stunned'],
      ['expired', 'bufferTooShort'],
    ]);

    const restored = InputQueue.deserialize(snap);
    expect(restored.serialize()).toEqual(snap);
    expect(restored.bufferMs).toBe(150);
    expect(restored.now).toBe(150);
    expect(restored.nextId).toBe(snap.nextId);
    expect(restored.sequence).toBe(snap.sequence);
    expect(restored.pending).toEqual(snap.pending);
    expect(restored.history).toEqual(snap.history);
    expect(restored.latest).toEqual(snap.latest);

    const fromJson = InputQueue.deserialize(JSON.parse(JSON.stringify(snap)) as SerializedInputQueue);
    expect(fromJson.serialize()).toEqual(snap);

    const expired = restored.tick(10);
    expect(expired.map(r => r.intent.action)).toEqual(['jump']);
    expect(expired[0].atMs).toBe(160);
    expect(snap.pending).toHaveLength(1);

    expect(InputQueue.deserialize({ ...snap, bufferMs: 9999 }).bufferMs).toBe(500);
    expect(InputQueue.deserialize({ ...snap, bufferMs: -3 }).bufferMs).toBe(40);
    expect(InputQueue.deserialize({ ...snap, bufferMs: Number.NaN }).bufferMs).toBe(120);
  });

  it('caps history at the last 128 resolutions (FIFO drop oldest)', () => {
    const q = new InputQueue();
    for (let i = 0; i < 140; i++) {
      q.enqueue('attack', { nowMs: i });
      expect(q.consume('attack', 'test', i)?.pressedAt).toBe(i);
    }
    expect(q.history).toHaveLength(128);
    expect(q.history[0].intent.pressedAt).toBe(12);
    expect(q.history[127].intent.pressedAt).toBe(139);
    expect(q.pending).toHaveLength(0);
  });

  it('replay consistency: raw and pack/unpack round-tripped inputs yield identical serialized queues', () => {
    const stepMs = 1000 / 60;
    const raw: InputState[] = [];
    const push = (o: Partial<InputState>): void => { raw.push({ ...emptyInput(), ...o }); };
    push({ mx: 0.5, mz: -0.25, aimX: 3.75, aimY: 1.5, aimZ: -2.25, basicPress: true, basic: true });
    push({ mx: 0.75, mz: 0.5, aimX: 3.75, aimY: 1.5, aimZ: -2.25, basic: true, dash: true, q: true });
    push({ jump: true, jumpHeld: true, down: true });
    push({ jumpHeld: true });
    push({ jumpHeld: true });
    push({ jumpHeld: true });
    push({ guard: true, jumpHeld: true });
    push({ guard: true, jumpHeld: true });
    push({ quickFall: true, basicPress: true, q: true, jumpHeld: true, aimX: 2.25, aimY: 1.75, aimZ: 1.5 });
    push({ jumpHeld: true, e: true, down: true });
    push({ jumpHeld: true, r: true, overdrive: true, down: true });
    push({ jumpHeld: true, dash: true, down: true });
    push({ jumpHeld: true });
    push({ jumpHeld: true });
    push({ jump: true, jumpHeld: true, interact: true });
    push({ jumpHeld: true, lockTarget: true, mx: -0.5, mz: 0.25 });
    push({ jumpHeld: true, lockTarget: true });
    push({ jumpHeld: true });
    push({ down: true, jump: true, jumpHeld: true });
    push({ jumpHeld: true });
    push({});
    push({ overdrive: true, interact: true });
    push({});
    push({});
    expect(raw).toHaveLength(24);

    const ctxFor = (i: number): MapContext => ({ grounded: i < 8 || i >= 18, state: i === 10 ? 'attack' : undefined });
    const run = (viaPack: boolean): SerializedInputQueue => {
      const q = new InputQueue();
      let t = 0;
      for (let i = 0; i < raw.length; i++) {
        const inp = viaPack ? unpackInput(packInput(raw[i])) : raw[i];
        mapInputStateToQueue(q, inp, ctxFor(i), t);
        q.tick(stepMs);
        t += stepMs;
      }
      return q.serialize();
    };
    const direct = run(false);
    const replay = run(true);
    expect(replay).toEqual(direct);
    expect(JSON.stringify(replay)).toBe(JSON.stringify(direct));
    expect(direct.history.length).toBeGreaterThan(4);
    expect(direct.history.some(h => h.outcome === 'expired')).toBe(true);
    expect(direct.history.some(
      h => h.outcome === 'rejected' && h.reason === 'conflict' && h.intent.hold && h.intent.compound === 'dropThrough',
    )).toBe(true);
    expect(direct.history.some(
      h => h.outcome === 'expired' && !h.intent.hold && h.intent.compound === 'dropThrough',
    )).toBe(true);
  });
});
