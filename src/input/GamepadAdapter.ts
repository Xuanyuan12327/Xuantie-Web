/**
 * GamepadAdapter：标准手柄输入适配器（S10）。
 * 支持摇杆径向死区（0.18）、右摇杆视角控制、R3 锁定/切锁、震动反馈（vibrationActuator）与 Xbox/PS 图标自动识别。
 */
import { emptyInput, type InputState } from '../input';

export type InputDeviceMode = 'kbm' | 'xbox' | 'ps' | 'deck';

export interface GamepadSample {
  input: InputState;
  lookX: number;
  lookY: number;
  cycleLock: boolean;
  connected: boolean;
  device: InputDeviceMode;
}

export interface GamepadLike {
  id?: string;
  connected?: boolean;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value?: number }[];
  vibrationActuator?: {
    playEffect?: (type: string, params: {
      duration: number;
      strongMagnitude: number;
      weakMagnitude: number;
      startDelay?: number;
    }) => Promise<unknown> | unknown;
  };
}

export const STICK_DEADZONE = 0.18;

export function applyRadialDeadzone(x: number, y: number, deadzone = STICK_DEADZONE): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return { x: 0, y: 0 };
  const norm = Math.min(1, (mag - deadzone) / (1 - deadzone));
  return { x: (x / mag) * norm, y: (y / mag) * norm };
}

export function detectGamepadFamily(id: string | undefined): InputDeviceMode {
  if (!id) return 'kbm';
  const low = id.toLowerCase();
  if (low.includes('steam') || low.includes('valve') || low.includes('deck') || low.includes('28de')) {
    return 'deck';
  }
  if (low.includes('dualsense') || low.includes('dualshock') || low.includes('playstation') || low.includes('054c')) {
    return 'ps';
  }
  return 'xbox';
}

export class GamepadAdapter {
  private prevBtns: boolean[] = [];
  lastDevice: InputDeviceMode = 'kbm';

  private btnPressed(pad: GamepadLike, idx: number, threshold = 0.4): boolean {
    const b = pad.buttons[idx];
    if (!b) return false;
    return b.pressed || (b.value ?? 0) > threshold;
  }

  private btnJust(pad: GamepadLike, idx: number, threshold = 0.4): boolean {
    const cur = this.btnPressed(pad, idx, threshold);
    const prev = this.prevBtns[idx] ?? false;
    return cur && !prev;
  }

  /** Sample a Gamepad (or injected mock pad for unit tests). */
  sample(pad: GamepadLike | null | undefined, lockOn: boolean): GamepadSample {
    const inp = emptyInput();
    if (!pad || pad.connected === false) {
      this.prevBtns = [];
      return { input: inp, lookX: 0, lookY: 0, cycleLock: false, connected: false, device: this.lastDevice };
    }

    const device = detectGamepadFamily(pad.id);
    this.lastDevice = device;

    const ls = applyRadialDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const rs = applyRadialDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    inp.mx = ls.x;
    inp.mz = ls.y;

    // Standard Gamepad button mapping:
    // 0:A(jump), 1:B(dash), 2:X(interact/grab), 3:Y(skillR),
    // 4:LB(skillQ), 5:RB(skillE), 6:LT(guard), 7:RT(basic),
    // 8:Select/Back(overdrive), 10:L3(fastFall), 11:R3(lock/cycle), 13:D-pad Down(fastFall)
    const rt = this.btnPressed(pad, 7, 0.3);
    const rtJust = this.btnJust(pad, 7, 0.3);
    const lt = this.btnPressed(pad, 6, 0.3);
    const fastDown = this.btnPressed(pad, 13) || this.btnPressed(pad, 10);
    const fastDownJust = this.btnJust(pad, 13) || this.btnJust(pad, 10);
    const r3Just = this.btnJust(pad, 11);

    inp.basic = rt;
    inp.basicPress = rtJust;
    inp.guard = lt;
    inp.jump = this.btnJust(pad, 0);
    inp.jumpHeld = this.btnPressed(pad, 0);
    inp.dash = this.btnJust(pad, 1);
    inp.interact = this.btnJust(pad, 2);
    inp.r = this.btnJust(pad, 3);
    inp.q = this.btnJust(pad, 4);
    inp.e = this.btnJust(pad, 5);
    inp.overdrive = this.btnJust(pad, 8);
    inp.down = fastDown;
    inp.quickFall = fastDownJust;
    inp.lockTarget = r3Just ? !lockOn : lockOn;

    this.prevBtns = pad.buttons.map((_, i) => this.btnPressed(pad, i, 0.3));
    return {
      input: inp,
      lookX: rs.x,
      lookY: rs.y,
      cycleLock: r3Just,
      connected: true,
      device,
    };
  }

  poll(lockOn: boolean): GamepadSample {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return this.sample(null, lockOn);
    }
    const pads = navigator.getGamepads();
    const active = Array.from(pads ?? []).find((p) => p && p.connected) ?? null;
    return this.sample(active as GamepadLike | null, lockOn);
  }

  rumble(strongMagnitude: number, weakMagnitude: number, duration = 120): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    const active = Array.from(pads ?? []).find((p) => p && p.connected) as GamepadLike | undefined;
    const vib = active?.vibrationActuator;
    if (!vib || typeof vib.playEffect !== 'function') return;
    try {
      const p = vib.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.max(20, Math.min(800, duration)),
        strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
        weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
      });
      if (p && typeof (p as Promise<unknown>).catch === 'function') {
        (p as Promise<unknown>).catch(() => { /* ignore */ });
      }
    } catch { /* ignore */ }
  }
}
