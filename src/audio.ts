import { publicUrl } from './assetUrl';

export type SfxName =
  | 'uiMove' | 'uiClick' | 'slash' | 'hit' | 'heavyHit' | 'block' | 'shoot' | 'rail'
  | 'explosion' | 'dash' | 'cast' | 'break' | 'guardBreak' | 'countdown' | 'go'
  | 'ko' | 'win' | 'lose' | 'hazard' | 'heal' | 'teleport' | 'shieldUp' | 'charge'
  | 'jump' | 'airJump' | 'land' | 'landHeavy' | 'launch' | 'slam'
  | 'parry' | 'crit' | 'overdrive' | 'burst' | 'grab' | 'tech'
  | 'parryCue' | 'hazardCue' | 'staggerBreak' | 'heavySlash' | 'gunfire' | 'impactHit';

export const CORE_SAMPLE_SFX: readonly SfxName[] = [
  'parryCue', 'hazardCue', 'parry', 'staggerBreak', 'heavySlash', 'gunfire', 'impactHit',
];

export const ALL_SAMPLE_SFX: readonly SfxName[] = [
  'uiMove', 'uiClick', 'slash', 'hit', 'heavyHit', 'block', 'shoot', 'rail',
  'explosion', 'dash', 'cast', 'break', 'guardBreak', 'countdown', 'go',
  'ko', 'win', 'lose', 'hazard', 'heal', 'teleport', 'shieldUp', 'charge',
  'jump', 'airJump', 'land', 'landHeavy', 'launch', 'slam',
  'parry', 'crit', 'overdrive', 'burst', 'grab', 'tech',
  'parryCue', 'hazardCue', 'staggerBreak', 'heavySlash', 'gunfire', 'impactHit',
];

export type BgmIntensity = 'calm' | 'combat' | 'boss_p2';

export interface BgmTrackDef {
  id: string;
  title: string;
  bpm: number;
  biome: string;
}

export const BGM_TRACKS: readonly BgmTrackDef[] = [
  { id: 'hangar', title: '天枢整备库 · 静默弦', bpm: 92, biome: 'menu' },
  { id: 'act1_dojo', title: '山门试剑 · 玄钟', bpm: 122, biome: 'dojo' },
  { id: 'act2_deepsea', title: '渊海潜坞 · 声呐', bpm: 126, biome: 'deepsea' },
  { id: 'act3_cyber', title: '灵枢不夜 · 霓虹', bpm: 136, biome: 'cyber' },
  { id: 'act4_lava', title: '太虚熔炉 · 铸火', bpm: 138, biome: 'lava' },
  { id: 'boss_zhenyue', title: '镇岳残剑 · 试锋', bpm: 144, biome: 'dojo' },
  { id: 'boss_yuantong', title: '渊瞳重潜 · 深潜', bpm: 142, biome: 'deepsea' },
  { id: 'boss_lingshu', title: '灵枢幻影 · 折跃', bpm: 152, biome: 'cyber' },
  { id: 'boss_taixu', title: '太虚巨像 · 熔核', bpm: 146, biome: 'lava' },
  { id: 'boss_primordial', title: '原初玄铁 · 星穹终焉', bpm: 160, biome: 'armillary' },
  { id: 'boss_rush', title: '试炼九关 · 连战', bpm: 150, biome: 'rush' },
  { id: 'ending_dawn', title: '星穹破晓 · 凯旋', bpm: 88, biome: 'ending' },
];

export const VOICE_CUES = [
  'boss_entrance',
  'parry_break',
  'overdrive_burst',
  'act_clear',
  'ally_down',
  'ally_revived',
] as const;
export type VoiceCueId = typeof VOICE_CUES[number];

const BGM_STEM_FILES: Record<string, { base: string; combat?: string }> = {
  hangar: { base: 'bgm_hangar_base' },
  act1_dojo: { base: 'bgm_act1_dojo_base', combat: 'bgm_act1_dojo_combat' },
  act2_deepsea: { base: 'bgm_act2_deepsea_base', combat: 'bgm_act2_deepsea_combat' },
  act3_cyber: { base: 'bgm_act3_cyber_base', combat: 'bgm_act3_cyber_combat' },
  act4_lava: { base: 'bgm_act4_lava_base', combat: 'bgm_act4_lava_combat' },
  boss_zhenyue: { base: 'bgm_boss_base', combat: 'bgm_boss_combat' },
  boss_yuantong: { base: 'bgm_boss_base', combat: 'bgm_boss_combat' },
  boss_lingshu: { base: 'bgm_boss_base', combat: 'bgm_boss_combat' },
  boss_taixu: { base: 'bgm_boss_base', combat: 'bgm_boss_combat' },
  boss_primordial: { base: 'bgm_boss_primordial_base', combat: 'bgm_boss_primordial_combat' },
  boss_rush: { base: 'bgm_boss_base', combat: 'bgm_boss_combat' },
  ending_dawn: { base: 'bgm_ending_base' },
};

const AMBIENCE_STEM_FILES: Record<string, string> = {
  dojo: 'amb_dojo',
  deepsea: 'amb_deepsea',
  cyber: 'amb_cyber',
  lava: 'amb_lava',
};

export interface AudioStats {
  unlocked: boolean;
  state: string;
  played: number;
  dropped: number;
  ambient: string | null;
  ambientNodes: number;
  hidden: boolean;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noiseBuf: AudioBuffer | null = null;
  private sampleBuffers = new Map<SfxName, AudioBuffer>();
  private stemBuffers = new Map<string, AudioBuffer>();
  private voiceBuffers = new Map<VoiceCueId, AudioBuffer>();
  private preloadAllStarted = false;
  private bgmDuckTimer: number | null = null;
  private currentBgmId: string | null = null;
  private activeBgmId: string | null = null;
  private bgmIntensity: BgmIntensity = 'calm';
  private pendingBgmId: string | null = null;
  private bgmLoadToken = 0;
  private bgmSources: AudioBufferSourceNode[] = [];
  private bgmBaseGain: GainNode | null = null;
  private bgmCombatGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];
  private ambientToken = 0;
  private mapId: string | null = null;
  private pendingAmbient: string | null = null;
  private volMaster = 0.8;
  private volMusic = 0.6;
  private volSfx = 0.85;
  private unlocked = false;
  private played = 0;
  private dropped = 0;
  private readonly onGesture = (): void => { this.unlock(); };
  private readonly onVisibility = (): void => { this.handleVisibility(); };

  constructor() {
    if (typeof window === 'undefined') return;
    // No AudioContext is created until a trusted user gesture (pointerdown / keydown).
    window.addEventListener('pointerdown', this.onGesture, true);
    window.addEventListener('keydown', this.onGesture, true);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** True once a trusted gesture unlocked audio; until then all playback requests are dropped. */
  get armed(): boolean { return this.unlocked; }

  private unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onGesture, true);
      window.removeEventListener('keydown', this.onGesture, true);
    }
    this.createContext();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    if (typeof fetch === 'function') {
      void this.preloadAllSamples();
      void this.preloadVoiceCues();
    }
    if (this.pendingAmbient) {
      const m = this.pendingAmbient;
      this.pendingAmbient = null;
      this.startAmbient(m);
    }
    if (this.pendingBgmId) {
      const track = this.pendingBgmId;
      this.pendingBgmId = null;
      this.setBgmTrack(track, this.bgmIntensity);
    }
  }

  private createContext(): void {
    if (this.ctx) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
      return;
    }
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.connect(this.master);
    const len = Math.floor(this.ctx.sampleRate * 1.5);
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
  }

  /** Only resumes an already-unlocked context; never creates one before a user gesture. */
  ensure(): void {
    if (!this.unlocked) return;
    this.createContext();
    if (this.ctx && this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
  }

  private handleVisibility(): void {
    if (!this.ctx) return;
    if (document.hidden) {
      if (this.ctx.state === 'running') void this.ctx.suspend();
    } else if (this.unlocked && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  stats(): AudioStats {
    return {
      unlocked: this.unlocked,
      state: this.ctx ? this.ctx.state : 'none',
      played: this.played,
      dropped: this.dropped,
      ambient: this.mapId,
      ambientNodes: this.ambientNodes.length,
      hidden: typeof document !== 'undefined' ? document.hidden : false,
    };
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.volMaster = master / 100;
    this.volMusic = music / 100;
    this.volSfx = sfx / 100;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    this.master.gain.value = this.volMaster * this.volMaster * 0.9;
    this.musicBus.gain.value = this.volMusic * 0.55;
    this.sfxBus.gain.value = this.volSfx * 0.85;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0, bus?: GainNode): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, filterFreq: number, q = 1, type: BiquadFilterType = 'bandpass', delay = 0, slideTo?: number): void {
    if (!this.ctx || !this.noiseBuf) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(filterFreq, t);
    if (slideTo !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t, Math.random() * 0.6, dur + 0.03);
  }

  /** Register a decoded AudioBuffer sample for a given SfxName (used by S16/M4 audio loader & tests). */
  registerSampleBuffer(name: SfxName, buf: AudioBuffer): void {
    this.sampleBuffers.set(name, buf);
  }

  hasSample(name: SfxName): boolean {
    return this.sampleBuffers.has(name);
  }

  private async fetchAndDecode(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx || typeof fetch !== 'function' || typeof this.ctx.decodeAudioData !== 'function') return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await this.ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  async loadSample(name: SfxName, url: string): Promise<boolean> {
    if (this.sampleBuffers.has(name)) return true;
    const buf = await this.fetchAndDecode(url);
    if (!buf) return false;
    this.sampleBuffers.set(name, buf);
    return true;
  }

  async preloadCoreSamples(baseUrl?: string): Promise<number> {
    let loaded = 0;
    await Promise.all(CORE_SAMPLE_SFX.map(async (name) => {
      const url = baseUrl ? `${baseUrl}/${name}.wav` : publicUrl(`/art/audio/sfx/${name}.wav`);
      if (await this.loadSample(name, url)) loaded++;
    }));
    return loaded;
  }

  async preloadAllSamples(baseUrl?: string): Promise<number> {
    if (this.preloadAllStarted && !baseUrl) return this.sampleBuffers.size;
    this.preloadAllStarted = true;
    let loaded = 0;
    await Promise.all(ALL_SAMPLE_SFX.map(async (name) => {
      const url = baseUrl ? `${baseUrl}/${name}.wav` : publicUrl(`/art/audio/sfx/${name}.wav`);
      if (await this.loadSample(name, url)) loaded++;
    }));
    return loaded;
  }

  private async preloadVoiceCues(): Promise<void> {
    await Promise.all(VOICE_CUES.map(async (cue) => {
      if (this.voiceBuffers.has(cue)) return;
      const buf = await this.fetchAndDecode(publicUrl(`/art/audio/voice/${cue}.wav`));
      if (buf) this.voiceBuffers.set(cue, buf);
    }));
  }

  private async loadStem(cacheKey: string, url: string): Promise<AudioBuffer | null> {
    const cached = this.stemBuffers.get(cacheKey);
    if (cached) return cached;
    const buf = await this.fetchAndDecode(url);
    if (buf) this.stemBuffers.set(cacheKey, buf);
    return buf;
  }

  loadedAudioCounts(): { sfx: number; bgm: number; voice: number } {
    return {
      sfx: this.sampleBuffers.size,
      bgm: this.stemBuffers.size,
      voice: this.voiceBuffers.size,
    };
  }

  private playBufferSample(name: SfxName, pitchJitter = 0.06, outNode?: AudioNode): boolean {
    const buf = this.sampleBuffers.get(name);
    if (!buf || !this.ctx || !this.sfxBus) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
    const g = this.ctx.createGain();
    g.gain.value = 0.92;
    const target = outNode ?? this.sfxBus;
    if (typeof this.ctx.createBiquadFilter === 'function') {
      const toneFilter = this.ctx.createBiquadFilter();
      toneFilter.type = 'peaking';
      toneFilter.frequency.value = 2600;
      toneFilter.gain.value = (Math.random() * 2 - 1) * 2.2;
      src.connect(toneFilter);
      toneFilter.connect(g);
    } else {
      src.connect(g);
    }
    g.connect(target);
    src.start();
    return true;
  }

  /** Duck BGM musicBus briefly on parry / hazard / stagger climax cues (S35). */
  duckMusic(gainMul = 0.35, durSec = 0.45): void {
    if (!this.ctx || !this.musicBus) return;
    const baseGain = this.volMusic * 0.55;
    const t = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues?.(t);
    this.musicBus.gain.setValueAtTime(Math.max(0.01, baseGain * gainMul), t);
    this.musicBus.gain.linearRampToValueAtTime?.(baseGain, t + durSec);
    if (this.bgmDuckTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.bgmDuckTimer);
    }
    if (typeof window !== 'undefined') {
      this.bgmDuckTimer = window.setTimeout(() => {
        if (this.musicBus) this.musicBus.gain.value = this.volMusic * 0.55;
        this.bgmDuckTimer = null;
      }, Math.round(durSec * 1000));
    }
  }

  private intensityMix(intensity: BgmIntensity): { base: number; combat: number; rate: number } {
    if (intensity === 'boss_p2') return { base: 0.78, combat: 1.0, rate: 1.04 };
    if (intensity === 'combat') return { base: 0.72, combat: 0.8, rate: 1.0 };
    return { base: 0.85, combat: 0.0, rate: 1.0 };
  }

  setBgmIntensity(intensity: BgmIntensity): void {
    this.bgmIntensity = intensity;
    if (!this.ctx) return;
    const mix = this.intensityMix(intensity);
    const t = this.ctx.currentTime;
    if (this.bgmBaseGain) {
      this.bgmBaseGain.gain.cancelScheduledValues?.(t);
      this.bgmBaseGain.gain.setValueAtTime(this.bgmBaseGain.gain.value, t);
      this.bgmBaseGain.gain.linearRampToValueAtTime?.(mix.base, t + 0.55);
    }
    if (this.bgmCombatGain) {
      this.bgmCombatGain.gain.cancelScheduledValues?.(t);
      this.bgmCombatGain.gain.setValueAtTime(this.bgmCombatGain.gain.value, t);
      this.bgmCombatGain.gain.linearRampToValueAtTime?.(mix.combat, t + 0.55);
    }
    for (const src of this.bgmSources) {
      src.playbackRate?.setValueAtTime?.(mix.rate, t);
    }
  }

  getBgmIntensity(): BgmIntensity {
    return this.bgmIntensity;
  }

  stopBgm(): void {
    this.bgmLoadToken++;
    this.activeBgmId = null;
    for (const src of this.bgmSources) {
      try {
        src.stop();
        src.disconnect();
      } catch { /* ignore */ }
    }
    this.bgmSources = [];
    try { this.bgmBaseGain?.disconnect(); } catch { /* ignore */ }
    try { this.bgmCombatGain?.disconnect(); } catch { /* ignore */ }
    this.bgmBaseGain = null;
    this.bgmCombatGain = null;
  }

  setBgmTrack(trackId: string, intensity?: BgmIntensity): string {
    const found = BGM_TRACKS.find((t) => t.id === trackId);
    const resolved = found ? found.id : 'hangar';
    this.currentBgmId = resolved;
    if (intensity) this.bgmIntensity = intensity;
    if (!this.unlocked) {
      this.pendingBgmId = resolved;
      return resolved;
    }
    this.createContext();
    if (!this.ctx || !this.musicBus) return resolved;

    if (this.activeBgmId === resolved && this.bgmSources.length > 0) {
      if (intensity) this.setBgmIntensity(intensity);
      return resolved;
    }

    const stems = BGM_STEM_FILES[resolved] ?? BGM_STEM_FILES.hangar;
    const token = ++this.bgmLoadToken;
    void (async () => {
      const [baseBuf, combatBuf] = await Promise.all([
        this.loadStem(`bgm:${stems.base}`, publicUrl(`/art/audio/bgm/${stems.base}.wav`)),
        stems.combat
          ? this.loadStem(`bgm:${stems.combat}`, publicUrl(`/art/audio/bgm/${stems.combat}.wav`))
          : Promise.resolve(null),
      ]);
      if (token !== this.bgmLoadToken || !this.ctx || !this.musicBus || !baseBuf) return;
      this.stopBgm();
      this.activeBgmId = resolved;

      const mix = this.intensityMix(this.bgmIntensity);
      const t0 = this.ctx.currentTime + 0.04;
      const baseGain = this.ctx.createGain();
      baseGain.gain.setValueAtTime(0.001, t0);
      baseGain.gain.linearRampToValueAtTime(mix.base, t0 + 0.45);
      baseGain.connect(this.musicBus);
      const baseSrc = this.ctx.createBufferSource();
      baseSrc.buffer = baseBuf;
      baseSrc.loop = true;
      baseSrc.playbackRate.setValueAtTime(mix.rate, t0);
      baseSrc.connect(baseGain);
      baseSrc.start(t0);
      this.bgmBaseGain = baseGain;
      this.bgmSources.push(baseSrc);

      if (combatBuf) {
        const combatGain = this.ctx.createGain();
        combatGain.gain.setValueAtTime(mix.combat, t0);
        combatGain.connect(this.musicBus);
        const combatSrc = this.ctx.createBufferSource();
        combatSrc.buffer = combatBuf;
        combatSrc.loop = true;
        combatSrc.playbackRate.setValueAtTime(mix.rate, t0);
        combatSrc.connect(combatGain);
        combatSrc.start(t0);
        this.bgmCombatGain = combatGain;
        this.bgmSources.push(combatSrc);
      }
    })();

    return resolved;
  }

  getBgmTrack(): string | null {
    return this.currentBgmId;
  }

  playVoiceCue(cue: VoiceCueId): void {
    if (!this.unlocked || !VOICE_CUES.includes(cue)) return;
    this.duckMusic(0.42, 0.75);
    const playCueBuf = (buf: AudioBuffer | null): boolean => {
      if (!buf || !this.ctx || !this.sfxBus) return false;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 0.95;
      src.connect(g);
      g.connect(this.sfxBus);
      src.start();
      this.played++;
      return true;
    };
    const cached = this.voiceBuffers.get(cue) ?? null;
    if (playCueBuf(cached)) return;
    if (typeof fetch === 'function') {
      void this.fetchAndDecode(publicUrl(`/art/audio/voice/${cue}.wav`)).then((buf) => {
        if (buf) {
          this.voiceBuffers.set(cue, buf);
          playCueBuf(buf);
        } else {
          this.play('go');
        }
      });
    } else {
      this.play('go');
    }
  }

  /** Play 3D spatialized SFX using PannerNode distance attenuation (falls back to stereo play). */
  playSpatialSfx(
    name: SfxName,
    x: number,
    y: number,
    z: number,
    listenerPos: { x: number; y: number; z: number } = { x: 0, y: 1.5, z: 0 },
  ): void {
    if (!this.unlocked) { this.dropped++; return; }
    this.createContext();
    if (!this.ctx) { this.dropped++; return; }
    const dist = Math.hypot(x - listenerPos.x, y - listenerPos.y, z - listenerPos.z);
    if (dist > 45) return;
    if (typeof this.ctx.createPanner === 'function') {
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 4;
      panner.maxDistance = 45;
      panner.rolloffFactor = 1.2;
      panner.positionX.value = x - listenerPos.x;
      panner.positionY.value = y - listenerPos.y;
      panner.positionZ.value = z - listenerPos.z;
      panner.connect(this.sfxBus);
      if (this.playBufferSample(name, 0.08, panner)) {
        this.played++;
        return;
      }
    }
    this.play(name);
  }

  play(name: SfxName): void {
    if (!this.unlocked) { this.dropped++; return; }
    this.createContext();
    if (!this.ctx) { this.dropped++; return; }
    this.played++;
    if (this.playBufferSample(name)) return;
    switch (name) {
      case 'uiMove': this.tone(620, 0.06, 'square', 0.05, 760); break;
      case 'uiClick': this.tone(420, 0.09, 'triangle', 0.12, 880); this.tone(880, 0.12, 'sine', 0.08, 1320, 0.04); break;
      case 'slash': this.noise(0.16, 0.35, 2400, 1.2, 'bandpass', 0, 700); this.tone(420, 0.12, 'sawtooth', 0.06, 160); break;
      case 'hit': this.tone(140, 0.12, 'square', 0.22, 60); this.noise(0.08, 0.3, 1800, 1, 'highpass'); break;
      case 'heavyHit': this.tone(95, 0.24, 'sawtooth', 0.34, 38); this.noise(0.18, 0.42, 900, 0.8, 'lowpass'); break;
      case 'block': this.tone(980, 0.12, 'triangle', 0.16, 620); this.tone(1480, 0.1, 'sine', 0.1, 980, 0.02); break;
      case 'shoot': this.tone(920, 0.14, 'sawtooth', 0.16, 240); this.noise(0.05, 0.12, 3000, 1, 'highpass'); break;
      case 'rail': this.tone(1600, 0.45, 'sawtooth', 0.2, 120); this.noise(0.42, 0.3, 4000, 0.8, 'highpass', 0, 1200); break;
      case 'charge': this.tone(180, 0.35, 'sine', 0.12, 720); break;
      case 'jump': this.tone(300, 0.14, 'triangle', 0.14, 620); this.noise(0.08, 0.12, 1400, 1, 'bandpass'); break;
      case 'airJump': this.tone(480, 0.12, 'sine', 0.12, 880); this.noise(0.07, 0.1, 2200, 1, 'highpass'); break;
      case 'land': this.tone(110, 0.12, 'sine', 0.2, 55); this.noise(0.1, 0.16, 800, 0.8, 'lowpass'); break;
      case 'landHeavy': this.tone(80, 0.26, 'sawtooth', 0.34, 32); this.noise(0.22, 0.36, 600, 0.7, 'lowpass', 0, 80); break;
      case 'launch': this.tone(240, 0.18, 'sawtooth', 0.16, 760); this.noise(0.12, 0.2, 1800, 1.1, 'bandpass'); break;
      case 'slam': this.noise(0.4, 0.5, 500, 0.7, 'lowpass', 0, 70); this.tone(70, 0.38, 'sine', 0.4, 28); break;
      case 'explosion': this.noise(0.55, 0.55, 700, 0.7, 'lowpass', 0, 90); this.tone(85, 0.5, 'sine', 0.42, 32); break;
      case 'dash': this.noise(0.2, 0.28, 900, 1.4, 'bandpass', 0, 2600); break;
      case 'cast': this.tone(330, 0.25, 'triangle', 0.15, 990); this.tone(495, 0.3, 'sine', 0.1, 1480, 0.05); break;
      case 'teleport': this.tone(1200, 0.14, 'sine', 0.12, 300); this.tone(600, 0.12, 'triangle', 0.08, 1800, 0.04); break;
      case 'break': this.noise(0.3, 0.4, 500, 0.7, 'lowpass'); this.tone(220, 0.2, 'square', 0.14, 70); break;
      case 'guardBreak': this.tone(300, 0.35, 'sawtooth', 0.24, 70); this.noise(0.3, 0.3, 2000, 1, 'highpass'); break;
      case 'shieldUp': this.tone(260, 0.3, 'sine', 0.16, 520); this.tone(520, 0.25, 'triangle', 0.1, 780, 0.08); break;
      case 'heal': this.tone(520, 0.18, 'sine', 0.1, 880); break;
      case 'hazard': this.noise(0.25, 0.16, 300, 0.8, 'lowpass'); break;
      case 'countdown': this.tone(520, 0.16, 'square', 0.16, 520); break;
      case 'go': this.tone(780, 0.4, 'square', 0.18, 780); this.tone(1170, 0.4, 'triangle', 0.12, 1170, 0.02); break;
      case 'ko': this.tone(120, 0.9, 'sawtooth', 0.35, 38); this.noise(0.9, 0.5, 600, 0.6, 'lowpass', 0, 70); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.16, undefined, i * 0.12)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, 'sawtooth', 0.1, undefined, i * 0.15)); break;
      case 'parry': this.tone(2400, 0.18, 'sine', 0.14, 1800); this.tone(3600, 0.12, 'triangle', 0.1, 3100, 0.01); this.noise(0.08, 0.16, 5200, 2.2, 'bandpass'); this.tone(180, 0.16, 'square', 0.1, 90, 0.02); break;
      case 'crit': this.tone(120, 0.22, 'sawtooth', 0.32, 45); this.noise(0.14, 0.4, 1600, 1.1, 'bandpass', 0, 500); this.tone(1900, 0.2, 'triangle', 0.12, 1300, 0.01); break;
      case 'overdrive': this.tone(160, 0.55, 'sawtooth', 0.2, 880); this.tone(240, 0.55, 'square', 0.1, 1320, 0.04); this.noise(0.5, 0.2, 600, 1.2, 'bandpass', 0, 4200); break;
      case 'burst': this.noise(0.35, 0.45, 1400, 0.9, 'bandpass', 0, 5000); this.tone(90, 0.32, 'sine', 0.32, 40); this.tone(520, 0.3, 'triangle', 0.14, 1560, 0.02); break;
      case 'grab': this.tone(180, 0.2, 'square', 0.2, 90); this.noise(0.12, 0.2, 500, 1, 'lowpass'); break;
      case 'tech': this.tone(660, 0.12, 'triangle', 0.12, 990); this.noise(0.1, 0.14, 2600, 1.4, 'bandpass'); break;
      case 'parryCue': this.tone(2640, 0.11, 'sine', 0.2, 3520); this.tone(3960, 0.08, 'triangle', 0.14, 4400, 0.015); break;
      case 'hazardCue': this.tone(140, 0.24, 'sawtooth', 0.28, 72); this.tone(196, 0.2, 'square', 0.14, 98, 0.03); break;
      case 'staggerBreak': this.tone(90, 0.45, 'sawtooth', 0.36, 36); this.noise(0.32, 0.42, 750, 0.9, 'lowpass', 0, 120); break;
      case 'heavySlash': this.noise(0.22, 0.42, 1900, 1.1, 'bandpass', 0, 480); this.tone(260, 0.16, 'sawtooth', 0.18, 95); break;
      case 'gunfire': this.tone(760, 0.12, 'sawtooth', 0.2, 190); this.noise(0.07, 0.22, 2800, 1, 'highpass'); break;
      case 'impactHit': this.tone(110, 0.15, 'square', 0.28, 48); this.noise(0.1, 0.34, 1500, 1, 'bandpass'); break;
    }
  }

  startAmbient(mapId: string): void {
    if (!this.unlocked) { this.pendingAmbient = mapId; return; }
    this.createContext();
    if (!this.ctx) return;
    if (this.mapId === mapId) return;
    this.stopAmbient();
    this.mapId = mapId;
    const stem = AMBIENCE_STEM_FILES[mapId];
    if (!stem) return;
    const token = ++this.ambientToken;
    void this.loadStem(`amb:${stem}`, publicUrl(`/art/audio/ambience/${stem}.wav`)).then((buf) => {
      if (token !== this.ambientToken || this.mapId !== mapId || !this.ctx || !this.musicBus || !buf) return;
      const t0 = this.ctx.currentTime + 0.02;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.24, t0 + 0.9);
      g.connect(this.musicBus);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g);
      src.start(t0);
      this.ambientNodes.push(src, g);
    });
  }

  stopAmbient(): void {
    this.pendingAmbient = null;
    this.ambientToken++;
    for (const n of this.ambientNodes) {
      try {
        if ('stop' in n && typeof (n as AudioScheduledSourceNode).stop === 'function') {
          (n as AudioScheduledSourceNode).stop();
        }
        n.disconnect();
      } catch { /* ignore */ }
    }
    this.ambientNodes = [];
    this.mapId = null;
  }
}

export const audio = new AudioEngine();
