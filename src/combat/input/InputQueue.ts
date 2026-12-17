import {
  DEFAULT_BUFFER_MS,
  INPUT_PRIORITY,
  priorityOf,
  type CompoundTag,
  type InputAction,
  type InputFrame,
  type InputIntent,
  type IntentResolution,
  type RejectReason,
  type SerializedInputQueue,
} from './inputTypes';
import type { MappedInput } from './inputMapping';

const MIN_BUFFER_MS = 40;
const MAX_BUFFER_MS = 500;
const HISTORY_LIMIT = 128;
/** High-priority buffers that survive hitstun / knockdown / parry (see CombatTuning). */
const SURVIVES_STUN: ReadonlySet<InputAction> = new Set<InputAction>(['overdrive', 'guard', 'dash', 'jump']);
const COMPOUND_TAGS: ReadonlySet<string> = new Set(['dropThrough', 'fastFall']);
const CONTEXTS: ReadonlySet<string> = new Set(['ground', 'air', 'hold', 'combo', 'guard']);

export type EnqueueValues = Partial<
  Pick<InputIntent, 'moveX' | 'moveZ' | 'aimX' | 'aimY' | 'aimZ' | 'hold' | 'context' | 'compound'>
> & { nowMs?: number; bufferMs?: number; hold?: boolean };

function clampBuffer(ms: number): number {
  const v = Number.isFinite(ms) ? ms : DEFAULT_BUFFER_MS;
  return Math.max(MIN_BUFFER_MS, Math.min(MAX_BUFFER_MS, v));
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function defaultFrame(): InputFrame {
  return { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, holds: {}, context: 'ground' };
}

function cloneFrame(f: InputFrame): InputFrame {
  const out: InputFrame = {
    moveX: finiteOr(f.moveX, 0),
    moveZ: finiteOr(f.moveZ, 0),
    aimX: finiteOr(f.aimX, 0),
    aimZ: finiteOr(f.aimZ, 0),
    holds: { ...(f.holds ?? {}) },
    context: CONTEXTS.has(f.context) ? f.context : 'ground',
  };
  if (typeof f.aimY === 'number' && Number.isFinite(f.aimY)) out.aimY = f.aimY;
  return out;
}

function cloneIntent(i: InputIntent): InputIntent {
  const out: InputIntent = {
    id: i.id,
    action: i.action,
    pressedAt: i.pressedAt,
    expiresAt: i.expiresAt,
    sequence: i.sequence,
    moveX: i.moveX,
    moveZ: i.moveZ,
    aimX: i.aimX,
    aimZ: i.aimZ,
    hold: i.hold === true,
    context: CONTEXTS.has(i.context) ? i.context : 'ground',
  };
  if (typeof i.aimY === 'number' && Number.isFinite(i.aimY)) out.aimY = i.aimY;
  if (i.compound && COMPOUND_TAGS.has(i.compound)) out.compound = i.compound as CompoundTag;
  return out;
}

function cloneResolution(r: IntentResolution): IntentResolution {
  const out: IntentResolution = {
    intent: cloneIntent(r.intent),
    outcome: r.outcome,
    atMs: r.atMs,
  };
  if (r.by !== undefined) out.by = r.by;
  if (r.reason !== undefined) out.reason = r.reason;
  return out;
}

/**
 * Fixed-step input-intent queue: the render loop captures edges into `InputFrame` +
 * presses, while battle logic consumes per-action buffered intents in priority order.
 * Pure deterministic state (no timers, no DOM) so it serializes into replays.
 */
export class InputQueue {
  bufferMs: number;
  now = 0;
  latest: InputFrame = defaultFrame();
  nextId = 1;
  sequence = 0;
  private items: InputIntent[] = [];
  private log: IntentResolution[] = [];

  constructor(bufferMs: number = DEFAULT_BUFFER_MS) {
    this.bufferMs = clampBuffer(bufferMs);
  }

  get pending(): readonly InputIntent[] {
    return this.items;
  }

  get history(): readonly IntentResolution[] {
    return this.log;
  }

  /** Clamped to 40–500ms; applies to intents created afterwards. */
  setBufferMs(ms: number): void {
    this.bufferMs = clampBuffer(ms);
  }

  /** Enqueues a press; a newer press of the same action supersedes the pending one. */
  enqueue(action: InputAction, values: EnqueueValues = {}): InputIntent {
    const pressedAt = finiteOr(values.nowMs, this.now);
    const buffer = values.bufferMs === undefined ? this.bufferMs : clampBuffer(values.bufferMs);
    const latest = this.latest;
    const intent: InputIntent = {
      id: this.nextId++,
      action,
      pressedAt,
      expiresAt: pressedAt + buffer,
      sequence: this.sequence++,
      moveX: finiteOr(values.moveX, latest.moveX),
      moveZ: finiteOr(values.moveZ, latest.moveZ),
      aimX: finiteOr(values.aimX, latest.aimX),
      aimZ: finiteOr(values.aimZ, latest.aimZ),
      hold: values.hold === true,
      context: values.context ?? latest.context,
    };
    const aimY = values.aimY !== undefined ? values.aimY : latest.aimY;
    if (typeof aimY === 'number' && Number.isFinite(aimY)) intent.aimY = aimY;
    if (values.compound && COMPOUND_TAGS.has(values.compound)) intent.compound = values.compound;

    const kept: InputIntent[] = [];
    for (const old of this.items) {
      if (old.action !== action) {
        kept.push(old);
        continue;
      }
      if (old.expiresAt <= pressedAt) {
        this.record({ intent: old, outcome: 'expired', reason: 'bufferTooShort', atMs: old.expiresAt });
      } else {
        this.record({ intent: old, outcome: 'rejected', reason: 'conflict', atMs: pressedAt });
      }
    }
    kept.push(intent);
    this.items = kept;
    return intent;
  }

  /** Applies a mapper frame: refreshes `latest` and enqueues every press. */
  ingest(mapped: MappedInput, nowMs?: number): void {
    const at = finiteOr(nowMs, this.now);
    if (at > this.now) this.now = at;
    this.latest = cloneFrame(mapped.frame);
    const frame = this.latest;
    for (const press of mapped.presses) {
      this.enqueue(press.action, {
        nowMs: at,
        moveX: frame.moveX,
        moveZ: frame.moveZ,
        aimX: frame.aimX,
        aimY: frame.aimY,
        aimZ: frame.aimZ,
        hold: press.hold,
        context: frame.context,
        compound: press.tag,
      });
    }
  }

  /** Advances `now` and expires all intents whose buffer has run out. */
  tick(dtMs: number): IntentResolution[] {
    this.now += Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    const expired: IntentResolution[] = [];
    const kept: InputIntent[] = [];
    for (const intent of this.items) {
      if (intent.expiresAt <= this.now) {
        const res: IntentResolution = { intent, outcome: 'expired', reason: 'bufferTooShort', atMs: this.now };
        this.record(res);
        expired.push(res);
      } else {
        kept.push(intent);
      }
    }
    this.items = kept;
    return expired;
  }

  has(action: InputAction): boolean {
    return this.items.some(i => i.action === action);
  }

  peek(action: InputAction): InputIntent | undefined {
    return this.items.find(i => i.action === action);
  }

  consume(action: InputAction, by?: string, atMs?: number): InputIntent | null {
    const idx = this.items.findIndex(i => i.action === action);
    if (idx < 0) return null;
    const [intent] = this.items.splice(idx, 1);
    const res: IntentResolution = { intent, outcome: 'consumed', atMs: finiteOr(atMs, this.now) };
    if (by !== undefined) res.by = by;
    this.record(res);
    return intent;
  }

  reject(action: InputAction, reason: RejectReason, by?: string, atMs?: number): boolean {
    const idx = this.items.findIndex(i => i.action === action);
    if (idx < 0) return false;
    const [intent] = this.items.splice(idx, 1);
    const res: IntentResolution = { intent, outcome: 'rejected', reason, atMs: finiteOr(atMs, this.now) };
    if (by !== undefined) res.by = by;
    this.record(res);
    return true;
  }

  /** Rejects every low-priority pending intent; overdrive / guard / dash / jump survive stun. */
  rejectAll(reason: RejectReason, by?: string): void {
    const at = this.now;
    const kept: InputIntent[] = [];
    for (const intent of this.items) {
      if (SURVIVES_STUN.has(intent.action)) {
        kept.push(intent);
        continue;
      }
      const res: IntentResolution = { intent, outcome: 'rejected', reason, atMs: at };
      if (by !== undefined) res.by = by;
      this.record(res);
    }
    this.items = kept;
  }

  /** Consumes all pending intents whose action is flagged ready, highest priority first. */
  resolve(
    ready: Partial<Record<InputAction, boolean>>,
    opts: { by?: string; atMs?: number } = {},
  ): Array<{ action: InputAction; intent: InputIntent }> {
    const out: Array<{ action: InputAction; intent: InputIntent }> = [];
    for (const action of INPUT_PRIORITY) {
      if (ready[action] !== true || !this.has(action)) continue;
      const intent = this.consume(action, opts.by, opts.atMs);
      if (intent) out.push({ action, intent });
    }
    return out;
  }

  /** Consumes a pending `jump` intent tagged `dropThrough` (S + Space on a one-way platform). */
  contextualDropThrough(nowMs?: number): InputIntent | null {
    const intent = this.peek('jump');
    if (!intent || intent.compound !== 'dropThrough') return null;
    return this.consume('jump', 'dropThrough', nowMs);
  }

  /**
   * Consumes the higher-priority fast-fall request: a `jump` intent tagged `fastFall`
   * or a pending `down` intent. The other stays pending; air attack/skill are untouched.
   */
  contextualFastFall(nowMs?: number): InputIntent | null {
    const jump = this.peek('jump');
    const down = this.peek('down');
    const fastJump = jump && jump.compound === 'fastFall' ? jump : undefined;
    let pick: InputIntent | undefined;
    if (fastJump && down) {
      pick = priorityOf(fastJump.action) <= priorityOf(down.action) ? fastJump : down;
    } else {
      pick = fastJump ?? down;
    }
    if (!pick) return null;
    return this.consume(pick.action, 'fastFall', nowMs);
  }

  serialize(): SerializedInputQueue {
    return {
      v: 1,
      now: this.now,
      nextId: this.nextId,
      sequence: this.sequence,
      bufferMs: this.bufferMs,
      latest: cloneFrame(this.latest),
      pending: this.items.map(cloneIntent),
      history: this.log.map(cloneResolution),
    };
  }

  static deserialize(s: SerializedInputQueue): InputQueue {
    const q = new InputQueue(clampBuffer(s.bufferMs));
    q.now = finiteOr(s.now, 0);
    q.nextId = Math.max(1, Math.floor(finiteOr(s.nextId, 1)));
    q.sequence = Math.max(0, Math.floor(finiteOr(s.sequence, 0)));
    q.latest = cloneFrame(s.latest ?? defaultFrame());
    const pending = Array.isArray(s.pending) ? s.pending.map(cloneIntent) : [];
    pending.sort((a, b) => a.sequence - b.sequence);
    q.items = pending;
    q.log = Array.isArray(s.history) ? s.history.slice(-HISTORY_LIMIT).map(cloneResolution) : [];
    return q;
  }

  private record(res: IntentResolution): void {
    this.log.push(res);
    if (this.log.length > HISTORY_LIMIT) this.log.splice(0, this.log.length - HISTORY_LIMIT);
  }
}
