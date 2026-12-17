import { describe, it, expect } from 'vitest';
import { createScriptedBattle, placeFighters } from './combat-harness';

/**
 * v2.3.0 (COMBAT checklist #6 / #21): training-mode input buffering emits analytics
 * events that feed the InputHistory log and the training diagnostics panel.
 */
describe('training buffer diagnostics (v2.3.0)', () => {
  it('buffered basic during recovery emits buffer_consumed and bumps the counter', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 2.0);
    const script = (f: number): Record<string, unknown> | undefined => {
      if (f === 0) return { basic: true, basicPress: true };
      if (f === 8) return { basic: true, basicPress: true };
      return undefined;
    };
    for (let f = 0; f < 60; f++) h.step(1, script(f) as Parameters<typeof h.step>[1]);
    const consumed = h.analytics.filter((r) => r.type === 'buffer_consumed');
    expect(consumed.length).toBeGreaterThan(0);
    expect(consumed.some((r) => r.data?.action === 'basic')).toBe(true);
    expect(h.battle.getTrainingStats().bufferConsumed).toBeGreaterThan(0);
  });

  it('a buffer running out emits buffer_expired with the action id', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 2.0);
    const d = h.battle.fighters[1];
    const f = h.battle.fighters[0];
    // Keep the attacker busy in a long, non-cancellable swing so the buffer cannot be consumed and must expire.
    f.state = 'attack';
    f.attackT = 0;
    f.attackDur = 2;
    f.attackMove = 0;
    f.attackHitDone = true;
    d.x = f.x + 9; d.z = f.z + 9;
    f.bufBasic = 0.04;
    const before = h.battle.getTrainingStats().bufferExpired;
    h.step(8);
    expect(h.battle.getTrainingStats().bufferExpired).toBe(before + 1);
    const expired = h.analytics.filter((r) => r.type === 'buffer_expired');
    expect(expired.length).toBe(1);
    expect(expired[0].data).toMatchObject({ action: 'basic' });
  });

  it('pressing while stunned emits buffer_rejected with action + reason', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 2.0);
    const f = h.battle.fighters[0];
    f.state = 'hurt';
    f.stateT = 1.0;
    h.step(1, { basicPress: true, basic: true } as Parameters<typeof h.step>[1]);
    const rejected = h.analytics.filter((r) => r.type === 'buffer_rejected');
    expect(rejected.length).toBeGreaterThan(0);
    expect(rejected[0].data).toMatchObject({ action: 'basic', reason: 'stunned' });
    expect(h.battle.getTrainingStats().bufferRejected).toBeGreaterThanOrEqual(1);
  });

  it('non-training matches do not emit buffer diagnostics', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'single' });
    placeFighters(h.battle, 2.0);
    for (let f = 0; f < 40; f++) {
      h.step(1, (f === 0 || f === 8 ? { basic: true, basicPress: true } : undefined) as Parameters<typeof h.step>[1]);
    }
    expect(h.analytics.some((r) => r.type.startsWith('buffer_'))).toBe(false);
  });
});
