export type InputAction =
  | 'attack'
  | 'skillQ'
  | 'skillE'
  | 'skillR'
  | 'jump'
  | 'dash'
  | 'guard'
  | 'grab'
  | 'overdrive'
  | 'down'
  | 'lock'
  | 'switchTarget';

export type InputContext = 'ground' | 'air' | 'hold' | 'combo' | 'guard';

export type CompoundTag = 'dropThrough' | 'fastFall';

export interface InputIntent {
  id: number;
  action: InputAction;
  pressedAt: number;
  expiresAt: number;
  sequence: number;
  moveX: number;
  moveZ: number;
  aimX: number;
  aimY?: number;
  aimZ: number;
  hold: boolean;
  context: InputContext;
  compound?: CompoundTag;
}

export const DEFAULT_BUFFER_MS = 120;

/** Lower index wins when several actions become ready on the same step. */
export const INPUT_PRIORITY: readonly InputAction[] = [
  'overdrive',
  'guard',
  'dash',
  'jump',
  'down',
  'attack',
  'skillQ',
  'skillE',
  'skillR',
  'grab',
  'lock',
  'switchTarget',
];

export function priorityOf(action: InputAction): number {
  const i = INPUT_PRIORITY.indexOf(action);
  return i < 0 ? INPUT_PRIORITY.length : i;
}

export type IntentOutcome = 'consumed' | 'expired' | 'rejected';

export type RejectReason =
  | 'tooEarly'
  | 'bufferTooShort'
  | 'stateNotAllowed'
  | 'resourceShortage'
  | 'stunned'
  | 'conflict';

export interface IntentResolution {
  intent: InputIntent;
  outcome: IntentOutcome;
  by?: string;
  reason?: RejectReason | string;
  atMs: number;
}

export interface InputFrame {
  moveX: number;
  moveZ: number;
  aimX: number;
  aimY?: number;
  aimZ: number;
  holds: Partial<Record<InputAction, boolean>>;
  context: InputContext;
}

export interface SerializedInputQueue {
  v: 1;
  now: number;
  nextId: number;
  sequence: number;
  bufferMs: number;
  latest: InputFrame;
  pending: InputIntent[];
  history: IntentResolution[];
}
