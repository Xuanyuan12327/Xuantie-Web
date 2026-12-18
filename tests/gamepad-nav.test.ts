import { describe, expect, it, vi } from 'vitest';
import { GamepadNav, pickSpatialCandidate } from '../src/ui/core/GamepadNav';
import { detectGamepadFamily, type GamepadLike } from '../src/input/GamepadAdapter';
import { DEFAULT_KEYMAP } from '../src/input';
import { glyphForAction } from '../src/ui/components/KeyCap';
import { BossBrain } from '../src/pve/boss/BossBrain';
import { ACT1_BOSS_DEFS } from '../src/pve/boss/BossDefs';
import { Rng } from '../src/sim/Rng';
import { resolveTelegraphStyle } from '../src/pve/boss/BossTelegraph';

function makePad(buttonsPressed: number[] = [], axes: [number, number] = [0, 0], id = 'Xbox 360 Controller'): GamepadLike {
  const buttons = Array.from({ length: 16 }, (_, i) => ({
    pressed: buttonsPressed.includes(i),
    value: buttonsPressed.includes(i) ? 1 : 0,
  }));
  return { id, connected: true, axes: [axes[0], axes[1], 0, 0], buttons };
}

describe('M4-03 GamepadNav, Steam Deck Glyphs & Colorblind Live Sync', () => {
  it('picks closest directional candidate across all 4 spatial half-planes', () => {
    const cur = { left: 100, top: 100, right: 200, bottom: 140, width: 100, height: 40 };
    const candidates = [
      { item: 'up', rect: { left: 100, top: 20, right: 200, bottom: 60, width: 100, height: 40 } },
      { item: 'down', rect: { left: 100, top: 180, right: 200, bottom: 220, width: 100, height: 40 } },
      { item: 'left', rect: { left: 10, top: 100, right: 80, bottom: 140, width: 70, height: 40 } },
      { item: 'right', rect: { left: 230, top: 100, right: 320, bottom: 140, width: 90, height: 40 } },
    ];
    expect(pickSpatialCandidate(cur, candidates, 'up')?.item).toBe('up');
    expect(pickSpatialCandidate(cur, candidates, 'down')?.item).toBe('down');
    expect(pickSpatialCandidate(cur, candidates, 'left')?.item).toBe('left');
    expect(pickSpatialCandidate(cur, candidates, 'right')?.item).toBe('right');
  });

  it('detects Steam Deck controller IDs and maps Deck glyphs accurately', () => {
    expect(detectGamepadFamily('Steam Virtual Gamepad (Vendor: 28de Product: 11ff)')).toBe('deck');
    expect(detectGamepadFamily('DualSense Wireless Controller (054c)')).toBe('ps');
    expect(detectGamepadFamily('Xbox Series X Controller')).toBe('xbox');

    expect(glyphForAction('skillQ', DEFAULT_KEYMAP, 'deck')).toBe('L1');
    expect(glyphForAction('skillE', DEFAULT_KEYMAP, 'deck')).toBe('R1');
    expect(glyphForAction('jump', DEFAULT_KEYMAP, 'deck')).toBe('A');
    expect(glyphForAction('overdrive', DEFAULT_KEYMAP, 'deck')).toBe('View');
  });

  it('drives D-Pad focus, A confirm with 160ms combat debounce, B back, and LB/RB tab cycle', () => {
    const nav = new GamepadNav();
    const clicks: string[] = [];

    const mkBtn = (label: string, rect: { left: number; top: number; width: number; height: number }, role?: string) => {
      const classes = new Set<string>(role === 'tab' ? ['tab'] : []);
      const el = {
        tagName: 'BUTTON',
        disabled: false,
        classList: {
          add: (c: string) => classes.add(c),
          remove: (c: string) => classes.delete(c),
          contains: (c: string) => classes.has(c),
        },
        getAttribute: (a: string) => (a === 'aria-disabled' ? null : null),
        closest: () => null,
        getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height }),
        click: () => {
          clicks.push(label);
          if (role === 'tab') {
            for (const tb of [tab1, tab2]) tb.classList.remove('active');
            el.classList.add('active');
          }
        },
        focus: () => {},
        scrollIntoView: () => {},
        ownerDocument: null as unknown as Document,
      } as unknown as HTMLElement;
      return el;
    };

    const tab1 = mkBtn('tab1', { left: 20, top: 10, width: 80, height: 30 }, 'tab');
    tab1.classList.add('active');
    const tab2 = mkBtn('tab2', { left: 110, top: 10, width: 80, height: 30 }, 'tab');
    const btn1 = mkBtn('btn1', { left: 20, top: 80, width: 120, height: 40 });
    const btn2 = mkBtn('btn2', { left: 20, top: 150, width: 120, height: 40 });
    const controls = [tab1, tab2, btn1, btn2];

    const fakeContainer = {
      dataset: { screenId: 'heat-pact-modal' },
      querySelectorAll: (sel: string) => (sel === '[role="tab"]' ? [tab1, tab2] : controls),
    } as unknown as HTMLElement;

    const fakeDoc = {
      defaultView: null,
      getElementById: () => fakeContainer,
      querySelector: () => null,
      querySelectorAll: (sel: string) => {
        if (sel.includes('.modal')) return [fakeContainer];
        if (sel.includes('.sa-gp-focus')) return controls.filter((c) => c.classList.contains('sa-gp-focus'));
        return [];
      },
    } as unknown as Document;
    for (const c of controls) (c as unknown as { ownerDocument: Document }).ownerDocument = fakeDoc;

    const onBack = vi.fn();
    const onInspect = vi.fn();
    const ctx = { uiActive: true, onBack, onToggleBuildInspect: onInspect, doc: fakeDoc };

    // D-Pad Down moves focus onto first control, D-Pad Down twice reaches btn1 -> btn2
    nav.poll(makePad([13]), 100, ctx);
    expect(tab1.classList.contains('sa-gp-focus')).toBe(true);
    nav.poll(makePad([]), 120, ctx);
    nav.poll(makePad([13]), 140, ctx); // tab1 -> btn1 (btn1 is directly below tab1)
    expect(btn1.classList.contains('sa-gp-focus')).toBe(true);
    nav.poll(makePad([]), 160, ctx);
    nav.poll(makePad([13]), 180, ctx); // btn1 -> btn2
    expect(btn2.classList.contains('sa-gp-focus')).toBe(true);

    // Confirm (A = 0) clicks btn2 and opens 160ms combat action debounce
    nav.poll(makePad([]), 200, ctx);
    nav.poll(makePad([0]), 220, ctx);
    expect(clicks).toContain('btn2');
    expect(nav.shouldSuppressCombatAction(250)).toBe(true);
    expect(nav.shouldSuppressCombatAction(400)).toBe(false);

    // RB (5) cycles tab1 -> tab2
    nav.poll(makePad([]), 420, ctx);
    nav.poll(makePad([5]), 440, ctx);
    expect(clicks).toContain('tab2');

    // View (8) toggles build inspect; B (1) triggers onBack
    nav.poll(makePad([]), 460, ctx);
    nav.poll(makePad([8]), 480, ctx);
    expect(onInspect).toHaveBeenCalledTimes(1);

    nav.poll(makePad([]), 500, ctx);
    nav.poll(makePad([1]), 520, ctx);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('updates BossBrain telegraph color scheme immediately when colorblind preset changes', () => {
    const brain = new BossBrain(ACT1_BOSS_DEFS.zhenyue_remnant, new Rng(4301));
    brain.step(0.7, 1.0); // enter windup
    const std = brain.step(0.05, 1.0).telegraph;
    brain.setColorblindPreset('deuteranopia');
    const deut = brain.step(0.05, 1.0).telegraph;

    expect(std).not.toBeNull();
    expect(deut).not.toBeNull();
    expect(deut!.colorHex).toBe(resolveTelegraphStyle(deut!.kind, 'deuteranopia').colorHex);
    expect(deut!.colorHex).not.toBe(std!.colorHex);
  });
});
