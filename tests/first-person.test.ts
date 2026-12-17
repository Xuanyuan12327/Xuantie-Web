import { describe, it, expect } from 'vitest';
import {
  wrapAngle,
  clampFpSens,
  fpMoveVector,
  fpRelativeBearing,
  fpScreenEdgeAngle,
  fpAimTargetAngle,
  FP_SENS_DEFAULT,
  FP_SENS_MIN,
  FP_SENS_MAX,
  FP_PITCH_LIMIT,
} from '../src/camera/FirstPersonController';

describe('FirstPersonController math', () => {
  it('wraps angles into [-PI, PI]', () => {
    expect(wrapAngle(0)).toBeCloseTo(0, 6);
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 6);
    expect(wrapAngle(-Math.PI * 1.5)).toBeCloseTo(Math.PI * 0.5, 6);
  });

  it('clamps mouse sensitivity to safe bounds', () => {
    expect(clampFpSens(Number.NaN)).toBe(FP_SENS_DEFAULT);
    expect(clampFpSens(0.0001)).toBe(FP_SENS_MIN);
    expect(clampFpSens(0.5)).toBe(FP_SENS_MAX);
    expect(clampFpSens(0.003)).toBe(0.003);
  });

  it('converts camera-relative WASD to world XZ movement', () => {
    // Facing +Z (yaw = 0): W (mz=-1) moves +Z, D (mx=+1) moves -X (right of +Z in right-handed Y-up)
    const fwd = fpMoveVector(0, 0, -1);
    expect(fwd.x).toBeCloseTo(0, 5);
    expect(fwd.z).toBeCloseTo(1, 5);

    const right = fpMoveVector(0, 1, 0);
    expect(right.x).toBeCloseTo(-1, 5);
    expect(right.z).toBeCloseTo(0, 5);

    // Facing +X (yaw = PI/2): W moves +X, D moves +Z
    const fwdE = fpMoveVector(Math.PI / 2, 0, -1);
    expect(fwdE.x).toBeCloseTo(1, 5);
    expect(fwdE.z).toBeCloseTo(0, 5);

    const rightE = fpMoveVector(Math.PI / 2, 1, 0);
    expect(rightE.x).toBeCloseTo(0, 5);
    expect(rightE.z).toBeCloseTo(1, 5);
  });

  it('computes relative bearing and screen-edge hit angles without behind-camera flip', () => {
    // Facing +Z (yaw = 0)
    expect(fpRelativeBearing(0, 0, 5)).toBeCloseTo(0, 5); // ahead
    expect(fpRelativeBearing(0, -5, 0)).toBeCloseTo(Math.PI / 2, 5); // right
    expect(fpRelativeBearing(0, 5, 0)).toBeCloseTo(-Math.PI / 2, 5); // left
    expect(Math.abs(fpRelativeBearing(0, 0, -5))).toBeCloseTo(Math.PI, 5); // behind

    // Screen-edge angle: ahead -> top (-PI/2), right -> 0, behind -> bottom (+PI/2), left -> ±PI
    expect(fpScreenEdgeAngle(0, 0, 5)).toBeCloseTo(-Math.PI / 2, 5);
    expect(fpScreenEdgeAngle(0, -5, 0)).toBeCloseTo(0, 5);
    expect(fpScreenEdgeAngle(0, 0, -5)).toBeCloseTo(Math.PI / 2, 5);
    expect(Math.abs(fpScreenEdgeAngle(0, 5, 0))).toBeCloseTo(Math.PI, 5);
  });

  it('computes target yaw/pitch and clamps pitch to FP_PITCH_LIMIT', () => {
    const level = fpAimTargetAngle(0, 1.5, 0, 0, 1.5, 10);
    expect(level.yaw).toBeCloseTo(0, 5);
    expect(level.pitch).toBeCloseTo(0, 5);
    expect(level.dist).toBeCloseTo(10, 5);

    const steepUp = fpAimTargetAngle(0, 0, 0, 0, 100, 1);
    expect(steepUp.pitch).toBe(FP_PITCH_LIMIT);

    const steepDown = fpAimTargetAngle(0, 100, 0, 0, 0, 1);
    expect(steepDown.pitch).toBe(-FP_PITCH_LIMIT);
  });
});
