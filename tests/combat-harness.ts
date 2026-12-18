import * as THREE from 'three';
import { Battle, type BattleOptions, type GameEvent } from '../src/battle';
import { emptyInput, type InputState } from '../src/input';
import { BODY_CENTER } from '../src/physics/VerticalMovement';

export const FRAME = 1 / 60;

export interface AnalyticRecord {
  type: string;
  data?: Record<string, number | string>;
}

export interface ScriptedBattle {
  battle: Battle;
  events: GameEvent[];
  analytics: AnalyticRecord[];
  /** Advance `frames` fixed steps; the callback receives the global frame counter. */
  step(frames: number, input?: Partial<InputState> | ((frame: number) => Partial<InputState>)): void;
  /** Input aimed at the foe's chest plus the given overrides. */
  aimed(overrides?: Partial<InputState>): InputState;
  frame: number;
}

export interface HarnessOptions extends Partial<Omit<BattleOptions, 'hooks'>> {
  training?: boolean;
}

export function createScriptedBattle(opts: HarnessOptions = {}): ScriptedBattle {
  const events: GameEvent[] = [];
  const analytics: AnalyticRecord[] = [];
  const { training = true, ...rest } = opts;
  const mode = rest.mode ?? (training ? 'training' : 'single');
  const battle = new Battle(new THREE.Scene(), {
    p1: rest.p1 ?? 'blade',
    p2: rest.p2 ?? 'tank',
    mapId: rest.mapId ?? 'lava',
    mode,
    seed: rest.seed ?? 12345,
    difficulty: rest.difficulty ?? 1,
    bestOf: rest.bestOf ?? 1,
    rule: rest.rule,
    record: rest.record,
    p1AI: rest.p1AI,
    p1Core: rest.p1Core,
    p2Core: rest.p2Core,
    hooks: {
      sound: (n) => events.push({ k: 'sound', n }),
      shake: (m) => events.push({ k: 'shake', m }),
      damageNumber: (x, y, z, t, kind) => events.push({ k: 'dmg', x, y, z, t, kind }),
      flash: (c, a, d) => events.push({ k: 'flash', c, a, d }),
      onAnalytic: (type, data) => analytics.push({ type, data }),
    },
  });
  if (mode === 'training') battle.setDummyMode('stand');
  const harness: ScriptedBattle = {
    battle, events, analytics,
    frame: 0,
    step(frames, input) {
      const p2 = emptyInput();
      for (let i = 0; i < frames; i++) {
        const raw = typeof input === 'function' ? input(harness.frame) : input;
        const p1 = emptyInput();
        const f2 = battle.fighters[1];
        p1.aimX = f2.x; p1.aimZ = f2.z; p1.aimY = f2.y + BODY_CENTER;
        if (raw) Object.assign(p1, raw);
        battle.update(FRAME, p1, p2);
        harness.frame++;
      }
    },
    aimed(overrides = {}) {
      const f2 = battle.fighters[1];
      return Object.assign(emptyInput(), { aimX: f2.x, aimZ: f2.z, aimY: f2.y + BODY_CENTER }, overrides);
    },
  };
  return harness;
}

/** Place both fighters on the main floor around the origin with facing toward each other. */
export function placeFighters(b: Battle, gap = 2.2, cx = 0, cz = 0): void {
  const [f1, f2] = b.fighters;
  f1.x = cx - gap / 2; f1.z = cz; f1.y = 0; f1.vx = 0; f1.vz = 0; f1.vy = 0; f1.grounded = true; f1.groundId = -1; f1.yaw = Math.PI / 2;
  f2.x = cx + gap / 2; f2.z = cz; f2.y = 0; f2.vx = 0; f2.vz = 0; f2.vy = 0; f2.grounded = true; f2.groundId = -1; f2.yaw = -Math.PI / 2;
  f1.aimX = f2.x; f1.aimZ = f2.z; f1.aimY = BODY_CENTER;
  f2.aimX = f1.x; f2.aimZ = f1.z; f2.aimY = BODY_CENTER;
  f1.hp = f1.maxHp; f2.hp = f2.maxHp;
}
