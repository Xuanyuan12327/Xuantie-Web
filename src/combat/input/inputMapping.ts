import type { InputState } from '../../input';
import type { CompoundTag, InputAction, InputContext, InputFrame } from './inputTypes';
import type { InputQueue } from './InputQueue';

export interface InputButtons {
  basic: boolean;
  basicPress: boolean;
  guard: boolean;
  dash: boolean;
  q: boolean;
  e: boolean;
  r: boolean;
  jump: boolean;
  jumpHeld: boolean;
  down: boolean;
  quickFall: boolean;
  interact: boolean;
  overdrive: boolean;
  lockTarget: boolean;
}

export interface MapContext {
  grounded: boolean;
  state?: string;
  guarding?: boolean;
  combo?: number;
  airJumpCount?: number;
}

const GUARD_STATES: ReadonlySet<string> = new Set(['guard', 'parry', 'block']);
const COMBO_STATES: ReadonlySet<string> = new Set(['attack', 'skill', 'hurt', 'hitstun', 'combo', 'juggle', 'juggled']);

export function classifyContext(ctx: MapContext): InputContext {
  const st = (ctx.state ?? '').toLowerCase();
  if (ctx.guarding === true || GUARD_STATES.has(st)) return 'guard';
  if (COMBO_STATES.has(st) || (ctx.combo ?? 0) > 0) return 'combo';
  if (!ctx.grounded) return 'air';
  if (st === 'hold') return 'hold';
  return 'ground';
}

export interface DerivedFlags {
  dropThrough: boolean;
  fastFall: boolean;
  airAttack: boolean;
  airSkill: boolean;
}

type DerivedFlagSource = Pick<InputState, 'down' | 'quickFall' | 'jump' | 'basic' | 'basicPress' | 'q' | 'e' | 'r'> & {
  grounded: boolean;
};

export function derivedFlags(inp: DerivedFlagSource): DerivedFlags {
  const airborne = !inp.grounded;
  return {
    dropThrough: inp.grounded && inp.down && inp.jump,
    fastFall: inp.quickFall || (airborne && inp.down),
    airAttack: airborne && (inp.basicPress || inp.basic),
    airSkill: airborne && (inp.q || inp.e || inp.r),
  };
}

export interface MappedPress {
  action: InputAction;
  hold: boolean;
  isNewPress: boolean;
  tag?: CompoundTag;
}

export interface MappedInput {
  frame: InputFrame;
  presses: MappedPress[];
}

export interface MapOptions {
  bufferMs?: number;
  prev?: { guard?: boolean; jumpHeld?: boolean; down?: boolean };
  holdThresholdMs?: number;
}

interface HoldTracker {
  jumpStart: number | null;
  jumpUpgraded: boolean;
  jumpTag?: CompoundTag;
}

interface PrevInternal {
  guard?: boolean;
  jumpHeld?: boolean;
  down?: boolean;
  tracker?: HoldTracker;
}

type RawInput = InputButtons & { mx?: number; mz?: number; aimX?: number; aimY?: number; aimZ?: number };

const DEFAULT_HOLD_THRESHOLD_MS = 180;
const fallbackTracker: HoldTracker = { jumpStart: null, jumpUpgraded: false };
const queueTrackers = new WeakMap<InputQueue, HoldTracker>();

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function freshTracker(): HoldTracker {
  return { jumpStart: null, jumpUpgraded: false };
}

export function mapInputState(
  inp: InputButtons & { mx?: number; mz?: number },
  ctx: MapContext,
  nowMs: number,
  opts: MapOptions = {},
): MappedInput {
  const src = inp as RawInput;
  const now = num(nowMs);
  const prev = (opts.prev ?? {}) as PrevInternal;
  const tracker = opts.prev ? (prev.tracker ?? fallbackTracker) : freshTracker();
  const holdThreshold = Math.max(0, num(opts.holdThresholdMs, DEFAULT_HOLD_THRESHOLD_MS));
  const flags = derivedFlags({ ...inp, grounded: ctx.grounded });

  const baseContext = classifyContext(ctx);
  const context: InputContext = baseContext === 'ground' && (inp.jumpHeld || inp.down) ? 'hold' : baseContext;
  const holds: Partial<Record<InputAction, boolean>> = {
    attack: inp.basic,
    guard: inp.guard,
    jump: inp.jumpHeld || inp.jump,
    down: inp.down,
    lock: inp.lockTarget,
  };

  const frame: InputFrame = {
    moveX: num(src.mx),
    moveZ: num(src.mz),
    aimX: num(src.aimX),
    aimZ: num(src.aimZ),
    holds,
    context,
  };
  if (typeof src.aimY === 'number' && Number.isFinite(src.aimY)) frame.aimY = src.aimY;

  const presses: MappedPress[] = [];
  const push = (action: InputAction, hold: boolean, isNewPress: boolean, tag?: CompoundTag): void => {
    const p: MappedPress = { action, hold, isNewPress };
    if (tag) p.tag = tag;
    presses.push(p);
  };

  if (inp.overdrive) push('overdrive', false, true);
  if (inp.guard && prev.guard !== true) push('guard', false, true);
  if (inp.dash) push('dash', false, true);

  const jumpTag: CompoundTag | undefined = flags.dropThrough
    ? 'dropThrough'
    : !ctx.grounded && flags.fastFall
      ? 'fastFall'
      : undefined;

  if (inp.jump) {
    const alreadyHeld = prev.jumpHeld === true;
    push('jump', alreadyHeld, true, jumpTag);
    tracker.jumpStart = now;
    tracker.jumpUpgraded = alreadyHeld;
    tracker.jumpTag = jumpTag;
  } else if (inp.jumpHeld) {
    if (tracker.jumpStart === null) {
      tracker.jumpStart = now;
      tracker.jumpUpgraded = false;
      tracker.jumpTag = jumpTag;
    }
    if (!tracker.jumpUpgraded && now - tracker.jumpStart >= holdThreshold) {
      tracker.jumpUpgraded = true;
      push('jump', true, false, tracker.jumpTag ?? jumpTag);
    }
  } else {
    tracker.jumpStart = null;
    tracker.jumpUpgraded = false;
    tracker.jumpTag = undefined;
  }

  if (inp.quickFall) push('down', false, true, flags.fastFall ? 'fastFall' : undefined);
  if (inp.basicPress) push('attack', false, true);
  if (inp.q) push('skillQ', false, true);
  if (inp.e) push('skillE', false, true);
  if (inp.r) push('skillR', false, true);
  if (inp.interact) push('grab', false, true);

  return { frame, presses };
}

function trackerFor(queue: InputQueue): HoldTracker {
  let tracker = queueTrackers.get(queue);
  if (!tracker) {
    tracker = freshTracker();
    queueTrackers.set(queue, tracker);
  }
  return tracker;
}

export function mapInputStateToQueue(
  queue: InputQueue,
  inp: InputButtons & { mx?: number; mz?: number },
  ctx: MapContext,
  nowMs: number,
  opts?: MapOptions,
): InputFrame {
  const holds = queue.latest.holds;
  const prevBase = opts?.prev ?? {
    guard: holds.guard === true,
    jumpHeld: holds.jump === true,
    down: holds.down === true,
  };
  const prev: PrevInternal = { ...prevBase, tracker: trackerFor(queue) };
  const mapped = mapInputState(inp, ctx, nowMs, { ...opts, prev });
  queue.ingest(mapped, nowMs);
  return mapped.frame;
}
