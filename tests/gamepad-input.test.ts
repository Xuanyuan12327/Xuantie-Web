import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYMAP,
  GamepadAdapter,
  InputManager,
  STICK_DEADZONE,
  applyRadialDeadzone,
  detectGamepadFamily,
  type GamepadLike,
} from '../src/input';
import { glyphForAction } from '../src/ui/components/KeyCap';

function makeFakeCanvas(): HTMLCanvasElement {
  return {
    addEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
  } as unknown as HTMLCanvasElement;
}

describe('S10 KeyS fix, GamepadAdapter & KeyCap glyphs', () => {
  it('KeyS no longer triggers down or quickFall; only fastFall key does', () => {
    const origWin = (globalThis as { window?: unknown }).window;
    const listeners = new Map<string, ((e: unknown) => void)[]>();
    (globalThis as { window?: unknown }).window = {
      addEventListener(ev: string, fn: (e: unknown) => void) {
        const arr = listeners.get(ev) ?? [];
        arr.push(fn);
        listeners.set(ev, arr);
      },
    };
    try {
      const im = new InputManager(makeFakeCanvas());
      im.setCapture(true);
      const onKeyDown = listeners.get('keydown')![0];
      onKeyDown({ code: 'KeyS', repeat: false, target: null, preventDefault() {} });
      const mv = im.p1Move();
      const btns = im.p1Buttons();
      expect(mv.z).toBe(1);
      expect(btns.down).toBe(false);
      expect(btns.quickFall).toBe(false);

      onKeyDown({ code: DEFAULT_KEYMAP.fastFall, repeat: false, target: null, preventDefault() {} });
      const btns2 = im.p1Buttons();
      expect(btns2.down).toBe(true);
      expect(btns2.quickFall).toBe(true);
    } finally {
      (globalThis as { window?: unknown }).window = origWin;
    }
  });

  it('applies radial deadzone cleanly to analog sticks', () => {
    expect(applyRadialDeadzone(0.1, 0.1)).toEqual({ x: 0, y: 0 });
    expect(applyRadialDeadzone(STICK_DEADZONE * 0.9, 0)).toEqual({ x: 0, y: 0 });
    const outer = applyRadialDeadzone(1, 0);
    expect(outer.x).toBeCloseTo(1, 4);
    expect(outer.y).toBe(0);
  });

  it('detects Xbox vs PlayStation controllers and maps buttons cleanly', () => {
    expect(detectGamepadFamily('DualSense Wireless Controller (Vendor: 054c)')).toBe('ps');
    expect(detectGamepadFamily('Xbox Wireless Controller')).toBe('xbox');

    const adapter = new GamepadAdapter();
    const btns = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    btns[0] = { pressed: true, value: 1 }; // A -> jump
    btns[4] = { pressed: true, value: 1 }; // LB -> skillQ
    btns[7] = { pressed: true, value: 1 }; // RT -> basic
    btns[11] = { pressed: true, value: 1 }; // R3 -> lock cycle
    const pad: GamepadLike = {
      id: 'DualSense Wireless Controller',
      connected: true,
      axes: [0.5, 0, 0.8, -0.4],
      buttons: btns,
    };
    const s = adapter.sample(pad, false);
    expect(s.device).toBe('ps');
    expect(s.input.jump).toBe(true);
    expect(s.input.q).toBe(true);
    expect(s.input.basic).toBe(true);
    expect(s.input.basicPress).toBe(true);
    expect(s.cycleLock).toBe(true);
    expect(s.lookX).toBeGreaterThan(0.5);
  });

  it('switches KeyCap glyphs between KBM, Xbox and PlayStation', () => {
    expect(glyphForAction('jump', DEFAULT_KEYMAP, 'kbm')).toBe('空格');
    expect(glyphForAction('jump', DEFAULT_KEYMAP, 'xbox')).toBe('A');
    expect(glyphForAction('jump', DEFAULT_KEYMAP, 'ps')).toBe('✕');
    expect(glyphForAction('skillQ', DEFAULT_KEYMAP, 'xbox')).toBe('LB');
    expect(glyphForAction('skillQ', DEFAULT_KEYMAP, 'ps')).toBe('L1');
  });
});
