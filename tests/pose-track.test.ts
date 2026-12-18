import { describe, expect, it } from 'vitest';
import { evaluatePoseTrack, findM2PoseTrack, getMechPoseTrack } from '../src/art/mechs/PoseTrack';
import { MECH_ORDER } from '../src/config';

describe('S15 & S23 PoseTrack Keyframe Engine', () => {
  it('provides M2 & M3 keyframe tracks for all 7 mechs and zhenyue', () => {
    for (const mech of MECH_ORDER) {
      expect(getMechPoseTrack(mech, 'attack')).not.toBeNull();
      expect(getMechPoseTrack(mech, 'skill_q')).not.toBeNull();
    }
    expect(getMechPoseTrack('dash', 'skill_e')).not.toBeNull();
    expect(getMechPoseTrack('falcon', 'skill_r')).not.toBeNull();
    expect(getMechPoseTrack('anvil', 'staggered')).not.toBeNull();
    expect(getMechPoseTrack('wolf', 'parry')).not.toBeNull();
    expect(findM2PoseTrack('zhenyue', 'parry')).not.toBeNull();
    expect(findM2PoseTrack('zhenyue', 'staggered')).not.toBeNull();
  });

  it('evaluates anticipation -> burst -> impact hold -> rebound smoothly with finite values for all 7 mechs', () => {
    const track = findM2PoseTrack('blade', 'attack')!;
    const antic = evaluatePoseTrack(track, 0.09);
    const burst = evaluatePoseTrack(track, 0.16);
    const rebound = evaluatePoseTrack(track, 0.34);

    expect(antic.armRX).toBeLessThan(-2.0);
    expect(burst.armRX).toBeGreaterThan(0.5);
    expect(rebound.armRX).toBeCloseTo(-0.7, 2);

    for (const mech of MECH_ORDER) {
      for (const clip of ['attack', 'skill_q'] as const) {
        const t = getMechPoseTrack(mech, clip)!;
        for (const u of [0, 0.25, 0.5, 0.75, 1]) {
          const sample = evaluatePoseTrack(t, t.duration * u);
          for (const v of Object.values(sample)) {
            expect(Number.isFinite(v)).toBe(true);
          }
        }
      }
    }
  });
});
