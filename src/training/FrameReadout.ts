/**
 * Frame-data readout for the training lab (§8.1.1): current move, phase, startup / active / recovery
 * frames and cancel-window state at 60Hz. Structural move input avoids coupling to combat move tables.
 */

export interface MoveFrameLike {
  id?: string;
  action?: string;
  startup: number;
  /** Active spans in absolute move frames, `[a, b)` relative to move start. */
  active: Array<[number, number]>;
  recovery: number;
  cancelWindows?: Array<{ window: string; toAction: string; requiresHit?: boolean; requiresBlock?: boolean }>;
}

export type FramePhase = 'idle' | 'startup' | 'active' | 'recovery' | 'ended';
export type FrameOutcome = 'none' | 'hit' | 'blocked';

export interface FrameReadout {
  label: string;
  phase: FramePhase;
  frame: number;
  totalFrames: number;
  startupFrames: number;
  activeTotalFrames: number;
  recoveryStartFrame: number;
  phaseFrame: number;
  phaseRemainingFrames: number;
  activeRemainingFrames: number;
  cancelOpen: Array<{ window: string; toAction: string; open: boolean }>;
  /** Normalized active spans (absolute frames, `[a, b)`). */
  activeSpans: Array<[number, number]>;
}

export const FRAME_PHASE_LABEL: Record<FramePhase, string> = {
  idle: '待机',
  startup: '前摇',
  active: '活跃',
  recovery: '恢复',
  ended: '结束',
};

const CANCEL_WINDOW_LABEL: Record<string, string> = {
  onHit: '命中',
  onBlock: '格挡',
  onActive: '活跃',
  lateRecovery: '后摇末段',
};

const HZ = 60;

interface NormalizedMove {
  startup: number;
  spans: Array<[number, number]>;
  activeTotal: number;
  lastActiveEnd: number;
  recoveryStart: number;
  recovery: number;
  totalFrames: number;
}

function toFrames(n: number): number {
  return Math.max(0, Math.round(Number.isFinite(n) ? n : 0));
}

function normalizeMove(move: MoveFrameLike): NormalizedMove {
  const startup = toFrames(move.startup);
  const spans: Array<[number, number]> = [];
  let activeTotal = 0;
  let lastActiveEnd = startup;
  for (const raw of move.active ?? []) {
    const a = toFrames(raw[0]);
    const b = toFrames(raw[1]);
    if (b <= a) continue;
    spans.push([a, b]);
    activeTotal += b - a;
    if (b > lastActiveEnd) lastActiveEnd = b;
  }
  const recovery = toFrames(move.recovery);
  const recoveryStart = lastActiveEnd;
  return { startup, spans, activeTotal, lastActiveEnd, recoveryStart, recovery, totalFrames: recoveryStart + recovery };
}

export function frameAt(elapsedSec: number): number {
  return Math.max(0, Math.floor(elapsedSec * HZ + 1e-6));
}

function windowOpen(
  w: { window: string; requiresHit?: boolean; requiresBlock?: boolean },
  move: NormalizedMove,
  frame: number,
  outcome: FrameOutcome,
): boolean {
  let open: boolean;
  switch (w.window) {
    case 'onHit': open = outcome === 'hit'; break;
    case 'onBlock': open = outcome === 'blocked'; break;
    case 'onActive': open = frame >= move.lastActiveEnd; break;
    case 'lateRecovery': open = frame >= move.recoveryStart + Math.ceil(move.recovery * 0.65); break;
    default: open = false;
  }
  if (open && frame >= move.totalFrames) open = false;
  if (w.requiresHit && outcome !== 'hit') open = false;
  if (w.requiresBlock && outcome !== 'blocked') open = false;
  return open;
}

export function cancelOpenStates(
  move: MoveFrameLike,
  frame: number,
  outcome: FrameOutcome,
): Array<{ window: string; toAction: string; open: boolean }> {
  const n = normalizeMove(move);
  return (move.cancelWindows ?? []).map(w => ({ window: w.window, toAction: w.toAction, open: windowOpen(w, n, frame, outcome) }));
}

export function computeFrameReadout(move: MoveFrameLike | null, elapsedSec: number, outcome: FrameOutcome = 'none'): FrameReadout {
  const frame = frameAt(elapsedSec);
  if (!move) {
    return {
      label: 'idle', phase: 'idle', frame, totalFrames: 0, startupFrames: 0, activeTotalFrames: 0, recoveryStartFrame: 0,
      phaseFrame: 0, phaseRemainingFrames: 0, activeRemainingFrames: 0, cancelOpen: [], activeSpans: [],
    };
  }
  const n = normalizeMove(move);
  let phase: FramePhase;
  let phaseFrame: number;
  let phaseRemainingFrames: number;
  if (frame < n.startup) {
    phase = 'startup';
    phaseFrame = frame;
    phaseRemainingFrames = n.startup - frame;
  } else {
    const span = n.spans.find(([a, b]) => frame >= a && frame < b);
    if (span) {
      phase = 'active';
      phaseFrame = frame - span[0];
      phaseRemainingFrames = span[1] - frame;
    } else if (frame < n.totalFrames) {
      phase = 'recovery';
      phaseFrame = Math.max(0, frame - n.recoveryStart);
      phaseRemainingFrames = n.totalFrames - frame;
    } else {
      phase = 'ended';
      phaseFrame = frame - n.totalFrames;
      phaseRemainingFrames = 0;
    }
  }
  let activeRemainingFrames = 0;
  for (const [a, b] of n.spans) activeRemainingFrames += Math.max(0, b - Math.max(a, frame));
  return {
    label: move.id ?? move.action ?? 'move',
    phase,
    frame,
    totalFrames: n.totalFrames,
    startupFrames: n.startup,
    activeTotalFrames: n.activeTotal,
    recoveryStartFrame: n.recoveryStart,
    phaseFrame,
    phaseRemainingFrames,
    activeRemainingFrames,
    cancelOpen: (move.cancelWindows ?? []).map(w => ({ window: w.window, toAction: w.toAction, open: windowOpen(w, n, frame, outcome) })),
    activeSpans: n.spans.map(([a, b]) => [a, b] as [number, number]),
  };
}

function formatActiveSpans(spans: Array<[number, number]>): string {
  if (!spans.length) return '0F';
  let done = 0;
  const parts: string[] = [];
  for (const [a, b] of spans) {
    const len = b - a;
    parts.push(`${done + 1}-${done + len}F`);
    done += len;
  }
  return parts.join(' / ');
}

/** Chinese panel lines: 动作 / 阶段 / 前摇 / 活跃 / 恢复 / 取消窗口. */
export function describeFrameReadout(r: FrameReadout): string[] {
  const lines: string[] = [
    `动作: ${r.label}`,
    `阶段: ${FRAME_PHASE_LABEL[r.phase]}（第 ${r.phaseFrame}F，剩余 ${r.phaseRemainingFrames}F）`,
    `前摇 ${r.startupFrames}F`,
    `活跃 ${formatActiveSpans(r.activeSpans)}`,
    `恢复 ${Math.max(0, r.totalFrames - r.recoveryStartFrame)}F`,
  ];
  if (!r.cancelOpen.length) {
    lines.push('取消: 无');
  } else {
    for (const c of r.cancelOpen) {
      const w = CANCEL_WINDOW_LABEL[c.window] ?? c.window;
      lines.push(`取消: ${w}→${c.toAction} ${c.open ? '开放' : '关闭'}`);
    }
  }
  return lines;
}
