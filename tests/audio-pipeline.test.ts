import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_SAMPLE_SFX, AudioEngine, BGM_TRACKS, CORE_SAMPLE_SFX, VOICE_CUES } from '../src/audio';

const PUBLIC_AUDIO = path.resolve(process.cwd(), 'public/art/audio');

describe('S35 & M2-04/05 Commercial Audio Pipeline, 41 SFX, Vertical Remixing & Stingers', () => {
  it('registers 12 BGM tracks, 6 voice stingers, 7 core SFX & 41 full SFX', () => {
    expect(BGM_TRACKS).toHaveLength(12);
    expect(new Set(BGM_TRACKS.map((t) => t.id)).size).toBe(12);
    expect(VOICE_CUES).toHaveLength(6);
    expect(CORE_SAMPLE_SFX).toHaveLength(7);
    expect(ALL_SAMPLE_SFX).toHaveLength(41);

    const eng = new AudioEngine();
    expect(eng.setBgmTrack('boss_primordial', 'combat')).toBe('boss_primordial');
    expect(eng.getBgmTrack()).toBe('boss_primordial');
    expect(eng.getBgmIntensity()).toBe('combat');
    eng.setBgmIntensity('boss_p2');
    expect(eng.getBgmIntensity()).toBe('boss_p2');
    expect(eng.setBgmTrack('nonexistent')).toBe('hangar');
  });

  it('ships all 41 SFX WAVs, 14 BGM stems, 4 ambience beds & 6 voice cues on disk', () => {
    for (const sfx of ALL_SAMPLE_SFX) {
      const p = path.join(PUBLIC_AUDIO, 'sfx', `${sfx}.wav`);
      expect(fs.existsSync(p), `Missing SFX WAV: ${sfx}.wav`).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(4096);
    }
    const bgmFiles = fs.readdirSync(path.join(PUBLIC_AUDIO, 'bgm')).filter((f) => f.endsWith('.wav'));
    expect(bgmFiles).toHaveLength(14);
    for (const biome of ['dojo', 'deepsea', 'cyber', 'lava']) {
      const p = path.join(PUBLIC_AUDIO, 'ambience', `amb_${biome}.wav`);
      expect(fs.existsSync(p)).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(64 * 1024);
    }
    for (const cue of VOICE_CUES) {
      const p = path.join(PUBLIC_AUDIO, 'voice', `${cue}.wav`);
      expect(fs.existsSync(p)).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(16 * 1024);
    }
  });

  it('supports spatial PannerNode playback and BGM ducking cleanly', () => {
    const eng = new AudioEngine();
    let pannerConnected = false;
    const fakeGainParam = {
      value: 0.4,
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      cancelScheduledValues: () => {},
    };
    const fakeCtx = {
      currentTime: 0,
      sampleRate: 16000,
      state: 'running',
      destination: {},
      createGain: () => ({ gain: fakeGainParam, connect: () => {}, disconnect: () => {} }),
      createPanner: () => ({
        panningModel: 'HRTF',
        distanceModel: 'inverse',
        refDistance: 4,
        maxDistance: 45,
        rolloffFactor: 1,
        positionX: { value: 0 },
        positionY: { value: 0 },
        positionZ: { value: 0 },
        connect: () => { pannerConnected = true; },
      }),
      createBufferSource: () => ({
        buffer: null,
        playbackRate: { value: 1 },
        connect: () => {},
        start: () => {},
      }),
    };

    const internal = eng as unknown as {
      unlocked: boolean;
      ctx: unknown;
      sfxBus: unknown;
      musicBus: { gain: typeof fakeGainParam };
      sampleBuffers: Map<string, AudioBuffer>;
    };
    internal.unlocked = true;
    internal.ctx = fakeCtx;
    internal.sfxBus = {};
    internal.musicBus = { gain: fakeGainParam };
    internal.sampleBuffers.set('parry', {} as AudioBuffer);

    eng.duckMusic(0.3, 0.4);
    eng.playSpatialSfx('parry', 5, 2, -4, { x: 0, y: 1.5, z: 0 });
    expect(pannerConnected).toBe(true);
    expect(eng.stats().played).toBeGreaterThanOrEqual(1);
  });
});
