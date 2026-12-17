import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ImpactDirector, ImpactShader } from '../src/art/impact/ImpactDirector';

function cloneUniforms() {
  return {
    tDiffuse: { value: null as THREE.Texture | null },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1.7 },
    uZoom: { value: 0 },
    uSplit: { value: 0 },
    uLines: { value: 0 },
    uLineCol: { value: new THREE.Vector3(1, 1, 1) },
    uInk: { value: 0 },
    uNeg: { value: 0 },
    uInkCol: { value: new THREE.Vector3(1, 0.3, 0.2) },
    uFlash: { value: 0 },
    uFlashCol: { value: new THREE.Vector3(1, 1, 1) },
    uDesat: { value: 0 },
    uTime: { value: 0 },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
  } satisfies typeof ImpactShader.uniforms;
}

describe('ImpactDirector', () => {
  it('stays inactive at rest and decays back to inactive after a heavy crit', () => {
    const dir = new ImpactDirector();
    expect(dir.active).toBe(false);

    dir.hit(0.6, 0.4, { power: 1.4, heavy: true, crit: true, color: 0xff5a3a });
    expect(dir.active).toBe(true);

    const u = cloneUniforms();
    dir.apply(u, 1280, 720);
    expect(u.uZoom.value).toBeGreaterThan(0.05);
    expect(u.uSplit.value).toBeGreaterThan(0.005);
    expect(u.uLines.value).toBeGreaterThan(0.5);
    expect(u.uInk.value).toBeGreaterThan(0.5);
    expect(u.uCenter.value.x).toBeCloseTo(0.6, 3);
    expect(u.uCenter.value.y).toBeCloseTo(0.4, 3);

    for (let i = 0; i < 120; i++) dir.update(1 / 60);
    expect(dir.active).toBe(false);
  });

  it('respects allowFlash and allowMotion accessibility toggles', () => {
    const dir = new ImpactDirector();
    dir.allowFlash = false;
    dir.allowMotion = false;
    dir.ko(0.5, 0.5, 0xff3344);
    const u = cloneUniforms();
    dir.apply(u, 1280, 720);
    expect(u.uZoom.value).toBe(0);
    expect(u.uInk.value).toBe(0);
    expect(u.uFlash.value).toBe(0);
    // Speed lines & desat still work as non-flashing feedback
    expect(u.uLines.value).toBeGreaterThan(0.5);
    expect(u.uDesat.value).toBeGreaterThan(0.5);
  });

  it('plays negative then positive ink sequence on KO', () => {
    const dir = new ImpactDirector();
    dir.ko(0.5, 0.5, 0x37aee0);
    const u = cloneUniforms();
    dir.apply(u, 1280, 720);
    expect(u.uInk.value).toBe(1);
    expect(u.uNeg.value).toBe(1);

    // Advance past 35% of 0.2s (= 0.07s) into positive ink phase
    dir.update(0.09);
    dir.apply(u, 1280, 720);
    expect(u.uInk.value).toBe(1);
    expect(u.uNeg.value).toBe(0);
  });
});
