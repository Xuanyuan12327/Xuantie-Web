/**
 * Combo challenge evaluation (§8.1.5) and player combo recording stats (§8.1.4).
 * Pure logic: walks trial input events chronologically, matches the target sequence,
 * tracks the mistake frame / completion time / damage and grades the attempt.
 */

export interface TrialStep {
  action: string;
  requiresHit?: boolean;
  /** Upper bound for the gap between this step's press and the next step's press, in ms. */
  maxGapMs?: number;
}

export interface TrialDef {
  id: string;
  name: string;
  mech?: string;
  steps: TrialStep[];
  timeLimitMs: number;
  minDamage?: number;
}

export interface TrialInputEvent {
  tMs: number;
  frame?: number;
  action?: string;
  kind: 'press' | 'hit' | 'cancel' | 'end';
  damage?: number;
  label?: string;
}

export type TrialGrade = 'S' | 'A' | 'B' | 'C' | 'fail';

export interface TrialResult {
  success: boolean;
  completedSteps: number;
  totalSteps: number;
  failStep: number | null;
  failFrame: number | null;
  completedAtMs: number | null;
  score: TrialGrade;
  scoreValue: number;
  damage: number;
}

const FRAMES_PER_MS = 60 / 1000;
const SCORE_S_RATIO = 0.7;
const SCORE_A_RATIO = 0.85;

function trialFrameOf(tMs: number): number {
  return Math.max(0, Math.floor(tMs * FRAMES_PER_MS + 1e-6));
}

function matchesStep(ev: TrialInputEvent, step: TrialStep): boolean {
  if (ev.kind !== 'press' && ev.kind !== 'cancel') return false;
  if (ev.action !== undefined && ev.action === step.action) return true;
  return ev.label !== undefined && ev.label.includes(step.action);
}

function failResult(totalSteps: number, completedSteps: number, failStep: number | null, failFrame: number | null, damage: number): TrialResult {
  return {
    success: false, completedSteps, totalSteps, failStep, failFrame, completedAtMs: null,
    score: 'fail', scoreValue: 0, damage,
  };
}

export function evaluateComboTrial(trial: TrialDef, events: TrialInputEvent[]): TrialResult {
  const steps = trial.steps;
  const totalSteps = steps.length;
  const timeLimitMs = Math.max(0, Number.isFinite(trial.timeLimitMs) ? trial.timeLimitMs : 0);
  const deadlineFrame = trialFrameOf(timeLimitMs);

  if (totalSteps === 0) {
    let dmg = 0;
    for (const e of events) if (e.kind === 'hit') dmg += Math.max(0, e.damage ?? 0);
    return failResult(0, 0, null, null, dmg);
  }

  const sorted = [...events].sort((a, b) => a.tMs - b.tMs);
  let stepIdx = 0;
  let completedCount = 0;
  let pendingHit = false;
  let lastMatchT: number | null = null;
  let lastMatchFrame: number | null = null;
  let damage = 0;
  let completedAtMs: number | null = null;
  let failStep: number | null = null;
  let failFrame: number | null = null;
  let failed = false;

  for (const ev of sorted) {
    if (failed) break;
    if (ev.kind === 'hit') {
      // hits keep counting after the last press so the final move's damage is included
      damage += Math.max(0, ev.damage ?? 0);
      if (pendingHit) {
        pendingHit = false;
        if (stepIdx >= totalSteps) {
          if (ev.tMs > timeLimitMs) {
            failed = true;
            failStep = totalSteps - 1;
            failFrame = ev.frame ?? deadlineFrame;
            break;
          }
          completedCount++;
          completedAtMs = ev.tMs;
        } else {
          completedCount++;
        }
      }
      continue;
    }
    if (ev.kind === 'end') {
      if (completedAtMs === null) {
        failed = true;
        failStep = pendingHit ? totalSteps - 1 : Math.min(stepIdx, totalSteps - 1);
        failFrame = ev.frame ?? deadlineFrame;
      }
      break;
    }
    // press | cancel
    if (completedAtMs !== null) break; // ignore presses after the sequence is complete
    if (pendingHit && stepIdx < totalSteps) {
      // next step pressed before the previous step's required hit landed
      failed = true;
      failStep = stepIdx - 1;
      failFrame = ev.frame ?? deadlineFrame;
      break;
    }
    if (stepIdx >= totalSteps) continue; // awaiting the final required hit; ignore extra presses
    const step = steps[stepIdx];
    if (!matchesStep(ev, step) || ev.tMs > timeLimitMs) {
      failed = true;
      failStep = stepIdx;
      failFrame = ev.frame ?? deadlineFrame;
      break;
    }
    if (stepIdx > 0 && lastMatchT !== null) {
      const gapLimit = steps[stepIdx - 1].maxGapMs;
      if (gapLimit !== undefined && ev.tMs - lastMatchT > gapLimit) {
        failed = true;
        failStep = stepIdx;
        failFrame = ev.frame ?? deadlineFrame;
        break;
      }
    }
    lastMatchT = ev.tMs;
    lastMatchFrame = ev.frame ?? trialFrameOf(ev.tMs);
    stepIdx++;
    pendingHit = !!step.requiresHit;
    if (!pendingHit) {
      completedCount++;
      if (stepIdx >= totalSteps) completedAtMs = ev.tMs;
    }
  }

  if (!failed && completedAtMs === null) {
    failed = true;
    failStep = pendingHit ? totalSteps - 1 : Math.min(stepIdx, totalSteps - 1);
    failFrame = deadlineFrame;
  }

  if (!failed && completedAtMs !== null && trial.minDamage !== undefined && damage < trial.minDamage) {
    failed = true;
    failStep = totalSteps - 1;
    failFrame = lastMatchFrame ?? deadlineFrame;
  }

  if (failed || completedAtMs === null) {
    return failResult(totalSteps, completedCount, failStep, failFrame, damage);
  }

  const ratio = timeLimitMs > 0 ? Math.max(0, Math.min(1, completedAtMs / timeLimitMs)) : 0;
  const score: TrialGrade = ratio <= SCORE_S_RATIO ? 'S' : ratio <= SCORE_A_RATIO ? 'A' : 'B';
  const scoreValue = Math.round(100 * (1 - ratio) * 0.5 + 50 * (completedCount / totalSteps));
  return {
    success: true, completedSteps: completedCount, totalSteps, failStep: null, failFrame: null, completedAtMs,
    score, scoreValue, damage,
  };
}

function synthesizeFreeformTrial(events: TrialInputEvent[]): TrialDef {
  const steps: TrialStep[] = [];
  let lastT = 0;
  for (const e of events) {
    if (e.tMs > lastT) lastT = e.tMs;
    if (e.kind === 'press' || e.kind === 'cancel') steps.push({ action: e.action ?? e.label ?? '' });
  }
  return { id: 'freeform', name: '自由连招', steps, timeLimitMs: Math.max(1, lastT) };
}

export class ComboTracker {
  private readonly trialDef?: TrialDef;
  private attemptsCount = 0;
  private bestDmg = 0;
  private successCount = 0;
  private last: TrialResult | null = null;
  private pending: TrialInputEvent[] = [];
  private pendingFramesCount = 0;

  constructor(trial?: TrialDef) {
    this.trialDef = trial;
  }

  get attempts(): number { return this.attemptsCount; }
  get bestDamage(): number { return this.bestDmg; }
  get lastResult(): TrialResult | null { return this.last; }
  get successRate(): number { return this.attemptsCount > 0 ? this.successCount / this.attemptsCount : 0; }
  get pendingEvents(): readonly TrialInputEvent[] { return this.pending; }
  get pendingFrames(): number { return this.pendingFramesCount; }

  /** Records one completed attempt and updates best damage / success rate. */
  step(events: TrialInputEvent[]): TrialResult {
    const all = this.pending.length ? [...this.pending, ...events] : events;
    this.pending = [];
    this.pendingFramesCount = 0;
    const result = evaluateComboTrial(this.trialDef ?? synthesizeFreeformTrial(all), all);
    this.attemptsCount++;
    if (result.damage > this.bestDmg) this.bestDmg = result.damage;
    if (result.success) this.successCount++;
    this.last = result;
    return result;
  }

  /** Frame-by-frame stepping buffer: accumulates events without scoring. */
  recordFrameStep(events: TrialInputEvent[], frames = 1): void {
    for (const e of events) this.pending.push({ ...e });
    this.pendingFramesCount += Math.max(0, frames);
  }

  reset(): void {
    this.attemptsCount = 0;
    this.bestDmg = 0;
    this.successCount = 0;
    this.last = null;
    this.pending = [];
    this.pendingFramesCount = 0;
  }
}
