import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, CORE_SAMPLE_SFX } from '../src/audio';
import { GpuAmbientField } from '../src/art/particles/GpuAmbientField';
import { getCombatReadableBloom } from '../src/art/post/GradePresets';

describe('S16 Core Sampled Audio & Near-Camera Particle Culling', () => {
  it('registers all 7 core slice SFX cues and supports AudioBuffer sample registration', () => {
    expect(CORE_SAMPLE_SFX).toHaveLength(7);
    const eng = new AudioEngine();
    expect(eng.hasSample('parryCue')).toBe(false);
    eng.registerSampleBuffer('parryCue', {} as AudioBuffer);
    expect(eng.hasSample('parryCue')).toBe(true);
  });

  it('injects near-camera fade smoothstep(1.2, 3.2, -mv.z) into GpuAmbientField shaders', () => {
    const field = new GpuAmbientField({
      kind: 'petal',
      textureUrl: '/art/particles/petal.png',
      count: 16,
      size: 0.2,
      area: { hw: 10, hd: 10, height: 6 },
    });
    const mat = (field as unknown as { mat: THREE.ShaderMaterial; burstMat: THREE.ShaderMaterial }).mat;
    const burstMat = (field as unknown as { burstMat: THREE.ShaderMaterial }).burstMat;
    expect(mat.vertexShader).toContain('smoothstep(1.2, 3.2, -mv.z)');
    expect(burstMat.vertexShader).toContain('smoothstep(1.2, 3.2, -mv.z)');
    field.dispose();
  });

  it('clamps combat bloom threshold >= 0.94 and strength <= 0.22 across all maps', () => {
    for (const m of ['dojo', 'deepsea', 'cyber', 'lava'] as const) {
      const b = getCombatReadableBloom(m, 'high');
      expect(b.threshold).toBeGreaterThanOrEqual(0.94);
      expect(b.strength).toBeLessThanOrEqual(0.22);
    }
  });
});
