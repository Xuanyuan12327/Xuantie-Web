export interface InputState {
  mx: number; // -1..1
  mz: number; // -1..1 (world z; W = -z)
  aimX: number; // world aim point x
  aimZ: number; // world aim point z
  aimY: number; // world aim height (target chest or aim plane)
  basic: boolean; // held
  basicPress: boolean; // edge (for network)
  guard: boolean; // held
  dash: boolean; // edge
  q: boolean; // edge
  e: boolean; // edge
  r: boolean; // edge
  jump: boolean; // edge
  jumpHeld: boolean; // held (high jump / hover / drop-through)
  down: boolean; // held (move down / drop through one-way)
  quickFall: boolean; // edge (fast fall)
  interact: boolean; // edge (grab / guard crush)
  overdrive: boolean; // edge (overdrive / combo burst)
  lockTarget: boolean; // soft lock toggle state
}

export function emptyInput(): InputState {
  return {
    mx: 0, mz: 0, aimX: 0, aimZ: 0, aimY: 0,
    basic: false, basicPress: false, guard: false, dash: false, q: false, e: false, r: false,
    jump: false, jumpHeld: false, down: false, quickFall: false, interact: false, overdrive: false, lockTarget: false,
  };
}

export type KeyAction = 'jump' | 'dash' | 'fastFall' | 'skillQ' | 'skillE' | 'skillR' | 'interact' | 'overdrive' | 'lock';
export type KeyMap = Record<KeyAction, string>;

export const DEFAULT_KEYMAP: KeyMap = {
  jump: 'Space',
  dash: 'ShiftLeft',
  fastFall: 'ControlLeft',
  skillQ: 'KeyQ',
  skillE: 'KeyE',
  skillR: 'KeyR',
  interact: 'KeyF',
  overdrive: 'KeyX',
  lock: 'KeyT',
};

export const KEY_ACTION_ORDER: KeyAction[] = ['jump', 'dash', 'fastFall', 'skillQ', 'skillE', 'skillR', 'interact', 'overdrive', 'lock'];

export const KEY_ACTION_LABEL: Record<KeyAction, string> = {
  jump: '跳跃（长按高跳 / 悬停）',
  dash: '冲刺（空中冲刺）',
  fastFall: '快速下落',
  skillQ: '技能 Q',
  skillE: '技能 E',
  skillR: '技能 R',
  interact: '抓取 / 破防',
  overdrive: '超载 / 连招爆发',
  lock: '锁定目标（也可按鼠标中键）',
};

export const KEY_ACTION_SHORT: Record<KeyAction, string> = {
  jump: '跳跃',
  dash: '冲刺',
  fastFall: '快落',
  skillQ: 'Q',
  skillE: 'E',
  skillR: 'R',
  interact: '抓取',
  overdrive: '超载',
  lock: '锁定',
};

const RESERVED_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Escape', 'Tab', 'Enter']);
const RESERVED_LABEL: Record<string, string> = {
  KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', Escape: 'Esc', Tab: 'Tab', Enter: 'Enter',
};

/** Human-readable key name for HUD/tooltips. */
export function keyLabel(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `小键盘 ${code.slice(6)}`;
  const map: Record<string, string> = {
    Space: '空格', ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl',
    AltLeft: '左Alt', AltRight: '右Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
    Backquote: '`', Backslash: '\\', Minus: '-', Equal: '=', Backspace: '退格', CapsLock: 'Caps',
  };
  return map[code] ?? code;
}

/**
 * Returns the conflicting action (or reserved-purpose name) when assigning `code`
 * to `action`, or null when the binding is free.
 */
export function keyConflict(map: KeyMap, action: KeyAction, code: string): string | null {
  if (!code) return null;
  if (RESERVED_CODES.has(code)) return `移动/系统保留键 ${RESERVED_LABEL[code] ?? code}`;
  for (const a of KEY_ACTION_ORDER) {
    if (a !== action && map[a] === code) return `与「${KEY_ACTION_SHORT[a]}」重复`;
  }
  return null;
}

export class InputManager {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private mouseButtons = new Set<number>();
  private mousePressed = new Set<number>();
  mouseNdcX = 0;
  mouseNdcY = 0;
  mouseScreenX = 0;
  mouseScreenY = 0;
  lockKeyboardForP1 = true; // false during guest rendering only
  keymap: KeyMap = { ...DEFAULT_KEYMAP };
  lockOn = false;
  private lockHandled = false;
  /**
   * When true (battle, no modal open) gameplay keys are captured and browser-default
   * actions for Space / Arrows / Tab are suppressed. Outside battle nothing is intercepted
   * so keyboard focus navigation and page scrolling work normally.
   */
  captureMode = false;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.captureMode) return;
      if (e.repeat) return;
      // don't capture typing in inputs / textareas / contenteditable
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
    });
    window.addEventListener('mousemove', (e) => this.updateMouse(e));
    canvas.addEventListener('mousedown', (e) => {
      this.updateMouse(e);
      if (!this.captureMode) return;
      this.mouseButtons.add(e.button);
      this.mousePressed.add(e.button);
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Enable/disable gameplay key capture (only active during battle without modals). */
  setCapture(on: boolean): void {
    if (this.captureMode === on) return;
    this.captureMode = on;
    if (!on) {
      this.keys.clear();
      this.pressed.clear();
      this.mouseButtons.clear();
      this.mousePressed.clear();
      this.lockHandled = false;
    }
  }

  setKeymap(map: Partial<KeyMap>): void {
    this.keymap = { ...DEFAULT_KEYMAP, ...map };
  }

  setLockOn(v: boolean): void {
    this.lockOn = v;
    this.lockHandled = false;
  }

  private updateMouse(e: MouseEvent): void {
    const r = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX;
    this.mouseScreenY = e.clientY;
    this.mouseNdcX = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.mouseNdcY = -(((e.clientY - r.top) / r.height) * 2 - 1);
  }

  held(code: string): boolean { return this.keys.has(code); }
  just(code: string): boolean { return this.pressed.has(code); }
  mouseHeld(btn: number): boolean { return this.mouseButtons.has(btn); }
  mouseJust(btn: number): boolean { return this.mousePressed.has(btn); }

  endFrame(): void {
    this.pressed.clear();
    this.mousePressed.clear();
    this.lockHandled = false;
  }

  clearTransient(): void {
    this.pressed.clear();
    this.mousePressed.clear();
    this.lockHandled = false;
  }

  p1Move(): { x: number; z: number } {
    let x = 0, z = 0;
    if (this.held('KeyA')) x -= 1;
    if (this.held('KeyD')) x += 1;
    if (this.held('KeyW')) z -= 1;
    if (this.held('KeyS')) z += 1;
    const l = Math.hypot(x, z);
    if (l > 1) { x /= l; z /= l; }
    return { x, z };
  }

  private pollLockToggle(): boolean {
    if (this.lockHandled) return this.lockOn;
    // F key (rebindable) or Mouse3 (middle button) toggles target lock
    if (this.just(this.keymap.lock) || this.mouseJust(1)) {
      this.lockOn = !this.lockOn;
      this.lockHandled = true;
    }
    return this.lockOn;
  }

  p1Buttons(): Pick<InputState, 'basic' | 'basicPress' | 'guard' | 'dash' | 'q' | 'e' | 'r' | 'jump' | 'jumpHeld' | 'down' | 'quickFall' | 'interact' | 'overdrive' | 'lockTarget'> {
    const km = this.keymap;
    return {
      basic: this.mouseHeld(0),
      basicPress: this.mouseJust(0),
      guard: this.mouseHeld(2),
      dash: this.just(km.dash),
      q: this.just(km.skillQ),
      e: this.just(km.skillE),
      r: this.just(km.skillR),
      jump: this.just(km.jump),
      jumpHeld: this.held(km.jump),
      down: this.held('KeyS') || this.held(km.fastFall),
      quickFall: this.just('KeyS') || this.just(km.fastFall),
      interact: this.just(km.interact),
      overdrive: this.just(km.overdrive),
      lockTarget: this.pollLockToggle(),
    };
  }
}
