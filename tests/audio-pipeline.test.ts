import { describe, expect, it } from 'vitest';
import { AudioEngine, BGM_TRACKS, CORE_SAMPLE_SFX, VOICE_CUES } from '../src/audio';

describe('S35 Commercial Audio Pipeline, 12 BGMs, Spatial Panner & Ducking', () => {
  it('registers 12 BGM tracks and 6 voice announcer/callout cues', () => {
    expect(BGM_TRACKS).toHaveLength(12);
    expect(new Set(BGM_TRACKS.map((t) => t.id)).size).toBe(12);
    expect(VOICE_CUES).toHaveLength(6);
    expect(CORE_SAMPLE_SFX).toHaveLength(7);

    const eng = new AudioEngine();
    expect(eng.setBgmTrack('boss_primordial')).toBe('boss_primordial');
    expect(eng.getBgmTrack()).toBe('boss_primordial');
    expect(eng.setBgmTrack('nonexistent')).toBe('hangar');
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
