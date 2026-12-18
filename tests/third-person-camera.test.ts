import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  TPS_ARM_LENGTH,
  TPS_MIN_ARM,
  TPS_PITCH_MAX,
  TPS_PITCH_MIN,
  clampTpsPitch,
  computeShoulderPose,
  computeTpsMoveVector,
  resolveSpringArmDistance,
} from '../src/camera/ThirdPersonActionController';
import type { Collider3D } from '../src/maps/shared/ArenaTypes';

function makeBoxCollider(x: number, y: number, z: number, hw: number, height: number, hd: number): Collider3D {
  return {
    id: 1,
    type: 'box',
    material: 'metal',
    x, y, z, hw, hd, height,
    walkableTop: true,
    blocksProjectiles: true,
    curX: x, curY: y, curZ: z,
    prevX: x, prevY: y, prevZ: z,
    dx: 0, dy: 0, dz: 0,
    mesh: new THREE.Object3D(),
  };
}

describe('ThirdPersonActionController math & spring-arm', () => {
  it('clamps pitch within safe over-the-shoulder bounds', () => {
    expect(clampTpsPitch(2.5)).toBe(TPS_PITCH_MAX);
    expect(clampTpsPitch(-2.5)).toBe(TPS_PITCH_MIN);
    expect(clampTpsPitch(Number.NaN)).toBe(0);
    expect(clampTpsPitch(0.25)).toBe(0.25);
  });

  it('computes right-shoulder offset pose behind facing yaw', () => {
    const pose = computeShoulderPose({ x: 0, y: 0, z: 0 }, 0, 0);
    expect(pose.armLength).toBeCloseTo(TPS_ARM_LENGTH, 3);
    expect(pose.eye.z).toBeLessThan(0);
    expect(pose.lookAt.z).toBeGreaterThan(0);
    expect(pose.eye.x).toBeLessThan(0); // right vector at yaw=0 is (-1, 0)
  });

  it('pulls spring arm inward when solid collider blocks behind player', () => {
    const wall = makeBoxCollider(0, 6, -2.5, 4, 6, 0.5);
    const pivot = { x: 0, y: 1.65, z: 0 };
    const desiredEye = { x: 0, y: 1.9, z: -TPS_ARM_LENGTH };
    const d = resolveSpringArmDistance(pivot, desiredEye, [wall]);
    expect(d).toBeLessThan(TPS_ARM_LENGTH);
    expect(d).toBeGreaterThanOrEqual(TPS_MIN_ARM);
  });

  it('ignores one-way platforms for spring-arm occlusion', () => {
    const oneWay = makeBoxCollider(0, 2, -2.5, 3, 0.4, 1);
    oneWay.type = 'one_way';
    const pivot = { x: 0, y: 1.65, z: 0 };
    const desiredEye = { x: 0, y: 1.65, z: -TPS_ARM_LENGTH };
    const d = resolveSpringArmDistance(pivot, desiredEye, [oneWay]);
    expect(d).toBeCloseTo(TPS_ARM_LENGTH, 3);
  });

  it('computes camera-relative move vectors matching FP forward axis', () => {
    const fwd = computeTpsMoveVector(0, 0, -1);
    expect(fwd.x).toBeCloseTo(0, 5);
    expect(fwd.z).toBeCloseTo(1, 5);
    const right = computeTpsMoveVector(0, 1, 0);
    expect(right.x).toBeCloseTo(-1, 5);
    expect(right.z).toBeCloseTo(0, 5);
  });
});
