/**
 * Training input history (COMBAT §8.4): every press recorded with whether it was buffered, its buffer
 * duration, and which action consumed it / whether it expired / why it was rejected.
 */

export type InputHistoryOutcome = 'pending' | 'buffered' | 'consumed' | 'expired' | 'rejected';

export type InputRejectReason =
  | 'tooEarly'
  | 'bufferTooShort'
  | 'stateNotAllowed'
  | 'resourceShortage'
  | 'stunned'
  | 'guardLocked';

export interface InputHistoryEntry {
  seq: number;
  tMs: number;
  frame: number;
  action: string;
  buffered: boolean;
  bufferMs: number;
  expiresAtMs: number;
  outcome: InputHistoryOutcome;
  consumedBy?: string;
  reason?: InputRejectReason;
  context?: string;
}

export const INPUT_REJECT_LABEL: Record<InputRejectReason, string> = {
  tooEarly: '按太早',
  bufferTooShort: '缓冲太短',
  stateNotAllowed: '状态不允许',
  resourceShortage: '资源不足',
  stunned: '受击僵直',
  guardLocked: '防御锁定',
};

export const INPUT_REJECT_REASONS: readonly InputRejectReason[] = [
  'tooEarly', 'bufferTooShort', 'stateNotAllowed', 'resourceShortage', 'stunned', 'guardLocked',
];

/** Default buffer duration when the caller does not pass an explicit window. */
export const DEFAULT_INPUT_HISTORY_BUFFER_MS = 150;

const ACTION_LABEL: Record<string, string> = {
  basic: '普攻', skillQ: '技能Q', skillE: '技能E', skillR: '技能R', q: '技能Q', e: '技能E', r: '技能R',
  dash: '冲刺', jump: '跳跃', grab: '抓取', interact: '抓取', dive: '下砸', fastFall: '快落',
  down: '下', overdrive: '超载', tech: '受身', od: '超载',
};

export type InputClassifyInput = {
  stunned?: boolean;
  canAct?: boolean;
  energyShort?: boolean;
  propulsionShort?: boolean;
  cooldownActive?: boolean;
  windowOpen?: boolean;
};

/**
 * Priority: stunned → stateNotAllowed (cannot act); then resource shortage / cooldown → resourceShortage;
 * then a closed cancel window → stateNotAllowed; otherwise no reject reason.
 */
export function classifyRejectReason(input: InputClassifyInput): InputRejectReason | null {
  if (input.stunned) return 'stunned';
  if (input.canAct === false) return 'stateNotAllowed';
  if (input.energyShort || input.propulsionShort || input.cooldownActive) return 'resourceShortage';
  if (input.windowOpen === false) return 'stateNotAllowed';
  return null;
}

export interface InputPressOpts {
  bufferMs?: number;
  context?: string;
  accepted?: boolean;
  reason?: InputRejectReason;
}

export interface InputHistorySummary {
  total: number;
  consumed: number;
  expired: number;
  rejected: number;
  pending: number;
  byReason: Record<InputRejectReason, number>;
}

export class InputHistory {
  private readonly list: InputHistoryEntry[] = [];
  private readonly max: number;
  private nextSeq = 0;

  constructor(limit = 64) {
    this.max = Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 64));
  }

  get entries(): readonly InputHistoryEntry[] {
    return this.list;
  }

  get limit(): number {
    return this.max;
  }

  press(action: string, tMs: number, frame: number, opts: InputPressOpts = {}): InputHistoryEntry {
    const accepted = opts.accepted !== false;
    const bufferMs = accepted ? Math.max(0, opts.bufferMs ?? DEFAULT_INPUT_HISTORY_BUFFER_MS) : 0;
    const entry: InputHistoryEntry = {
      seq: ++this.nextSeq,
      tMs,
      frame,
      action,
      buffered: accepted,
      bufferMs,
      expiresAtMs: accepted ? tMs + bufferMs : tMs,
      outcome: accepted ? 'buffered' : 'rejected',
    };
    const reason = opts.reason ?? (accepted ? undefined : 'stateNotAllowed');
    if (reason !== undefined) entry.reason = reason;
    if (opts.context !== undefined) entry.context = opts.context;
    this.list.push(entry);
    if (this.list.length > this.max) this.list.splice(0, this.list.length - this.max);
    return entry;
  }

  consume(action: string, by: string, tMs?: number): InputHistoryEntry | null {
    if (tMs !== undefined) this.expire(tMs);
    for (const e of this.list) {
      if (e.action !== action) continue;
      if (e.outcome !== 'pending' && e.outcome !== 'buffered') continue;
      e.outcome = 'consumed';
      e.consumedBy = by;
      return e;
    }
    return null;
  }

  expire(tMs: number): InputHistoryEntry[] {
    const out: InputHistoryEntry[] = [];
    for (const e of this.list) {
      if (e.outcome !== 'buffered' || e.expiresAtMs > tMs) continue;
      e.outcome = 'expired';
      if (!e.reason) e.reason = 'bufferTooShort';
      out.push(e);
    }
    return out;
  }

  reject(action: string, reason: InputRejectReason, by?: string): boolean {
    for (const e of this.list) {
      if (e.action !== action) continue;
      if (e.outcome !== 'pending' && e.outcome !== 'buffered') continue;
      e.outcome = 'rejected';
      e.reason = reason;
      if (by !== undefined) e.consumedBy = by;
      return true;
    }
    return false;
  }

  clear(): void {
    this.list.length = 0;
    this.nextSeq = 0;
  }

  recent(n = 8): InputHistoryEntry[] {
    if (!(n > 0)) return [];
    return this.list.slice(-Math.floor(n));
  }

  summary(): InputHistorySummary {
    const byReason = {} as Record<InputRejectReason, number>;
    for (const r of INPUT_REJECT_REASONS) byReason[r] = 0;
    const s: InputHistorySummary = { total: this.list.length, consumed: 0, expired: 0, rejected: 0, pending: 0, byReason };
    for (const e of this.list) {
      if (e.outcome === 'consumed') s.consumed++;
      else if (e.outcome === 'expired') s.expired++;
      else if (e.outcome === 'rejected') s.rejected++;
      else if (e.outcome === 'pending') s.pending++;
      if (e.reason) byReason[e.reason]++;
    }
    return s;
  }

  serialize(): InputHistoryEntry[] {
    return this.list.map(e => ({ ...e }));
  }

  static deserialize(entries: InputHistoryEntry[], limit = 64): InputHistory {
    const h = new InputHistory(limit);
    const kept = entries.slice(-h.max);
    for (const e of kept) h.list.push({ ...e });
    h.nextSeq = kept.reduce((m, e) => Math.max(m, e.seq), 0);
    return h;
  }
}

export function describeInputEntry(e: InputHistoryEntry): string {
  const action = ACTION_LABEL[e.action] ?? e.action;
  let detail: string;
  switch (e.outcome) {
    case 'buffered':
      detail = `已缓冲(${e.bufferMs}ms)`;
      break;
    case 'consumed':
      detail = `命中确认(consumed by ${e.consumedBy ?? '?'})`;
      break;
    case 'expired':
      detail = `过期(${INPUT_REJECT_LABEL[e.reason ?? 'bufferTooShort']})`;
      break;
    case 'rejected': {
      const label = INPUT_REJECT_LABEL[e.reason ?? 'stateNotAllowed'];
      detail = e.consumedBy ? `拒绝(${label} by ${e.consumedBy})` : `拒绝(${label})`;
      break;
    }
    default:
      detail = '等待';
  }
  const ctx = e.context ? ` [${e.context}]` : '';
  return `${e.frame}F ${action} → ${detail}${ctx}`;
}
