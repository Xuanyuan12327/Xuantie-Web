import { describe, expect, it } from 'vitest';
import {
  createBossDrillState,
  listDrillMovesForBoss,
  stepBossDrill,
} from '../src/training/Training';
import {
  decodeCustomMap,
  defaultDraft,
  encodeCustomMap,
  sanitizeCustomMap,
} from '../src/editor/CustomMap';

describe('S30 Training Boss Move Drill & CustomMap Heat Pact Codes', () => {
  it('practices single parryable and unblockable boss moves in Training Drill', () => {
    const moves = listDrillMovesForBoss('zhenyue_remnant');
    expect(moves.length).toBeGreaterThanOrEqual(4);

    // Parryable move drill
    const parryDrill = createBossDrillState('zhenyue_remnant', 'zen_twin_slash');
    expect(parryDrill.move.kind).toBe('parryable');
    const pOut = stepBossDrill(parryDrill, 0.2, {
      guardPressed: true,
      parriedTimingOk: true,
      dodgedOutOfRange: false,
    });
    expect(pOut.outcome).toBe('parried');
    expect(parryDrill.parrySuccesses).toBe(1);

    // Unblockable move drill (evade during active window)
    const hazDrill = createBossDrillState('zhenyue_remnant', 'zen_crimson_iai');
    expect(hazDrill.move.kind).toBe('unblockable');
    stepBossDrill(hazDrill, hazDrill.move.windup + 0.01, {
      guardPressed: false,
      parriedTimingOk: false,
      dodgedOutOfRange: true,
    });
    const evOut = stepBossDrill(hazDrill, hazDrill.move.active + 0.01, {
      guardPressed: false,
      parriedTimingOk: false,
      dodgedOutOfRange: true,
    });
    expect(evOut.outcome).toBe('evaded');
    expect(hazDrill.evadeSuccesses).toBe(1);
  });

  it('encodes and decodes Heat Pact modifiers and challenge seed in VCM1 share codes', () => {
    const map = sanitizeCustomMap({
      ...defaultDraft(),
      name: '天劫试炼场',
      base: 'dojo',
      heatModifiers: ['hp_hazard_accel', 'hp_twin_elite'],
      challengeSeed: 778899,
    });
    const code = encodeCustomMap(map);
    const decoded = decodeCustomMap(code);
    expect(decoded).not.toBeNull();
    expect(decoded!.heatModifiers).toEqual(['hp_hazard_accel', 'hp_twin_elite']);
    expect(decoded!.challengeSeed).toBe(778899);
  });
});
