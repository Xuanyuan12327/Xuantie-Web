/**
 * RenderPipeline：WebGL 渲染后处理管线、分辨率缩放与帧率节流器（M4-02 + M4-04）。
 * 从 main.ts 拆分出来，集中管理 Bloom / GradeShader / ImpactShader、DPR 封顶及 30/60/120/不限 FPS 节奏。
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { MapId } from '../config';
import type { Quality } from '../ui';
import { setArtQuality } from '../art/ArtDirector';
import { ImpactDirector, ImpactShader } from '../art/impact/ImpactDirector';
import { getBiomePost, type BiomePostConfig } from '../art/post/GradePresets';
import type { GradePreset } from '../art/types';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uSat: { value: 1.07 },
    uContrast: { value: 1.0 },
    uShadow: { value: new THREE.Vector3(0.97, 0.985, 1.03) },
    uHighlight: { value: new THREE.Vector3(1.03, 1.0, 0.97) },
    uVig: { value: 0.34 },
    uGrain: { value: 0.02 },
    uScan: { value: 0.022 },
    uAberr: { value: 0.0042 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSat, uContrast, uVig, uGrain, uScan, uAberr;
    uniform vec3 uShadow, uHighlight;
    varying vec2 vUv;
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      float edge = smoothstep(0.1, 0.46, r2);
      vec2 off = c * edge * uAberr;
      float cr = texture2D(tDiffuse, uv + off).r;
      float cg = texture2D(tDiffuse, uv).g;
      float cb = texture2D(tDiffuse, uv - off).b;
      vec3 col = vec3(cr, cg, cb);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, uSat);
      // Keep energy above 1.0 for the ACES output pass and pivot around linear 18% grey.
      col = max(col, vec3(0.0)) * pow(max(0.001, luma) / 0.18, uContrast - 1.0);
      col = mix(col, col * uShadow, (1.0 - smoothstep(0.0, 0.34, luma)) * 0.30);
      col = mix(col, col * uHighlight, smoothstep(0.5, 1.0, luma) * 0.6);
      float vig = 1.0 - smoothstep(0.24, 1.02, r2 * 1.85);
      col *= mix(1.0, vig, uVig * 1.15);
      float scan = 0.5 + 0.5 * sin(gl_FragCoord.y * 1.5708);
      col *= 1.0 - uScan * scan;
      float g = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)) + floor(uTime * 24.0) * .031));
      col += (g - 0.5) * uGrain * min(luma * 1.8, .33);
      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }`,
};

const MENU_GRADE: GradePreset = {
  saturation: 0.97, contrast: 1.045,
  shadowTint: [0.97, 0.985, 1.03], highlightTint: [1.02, 1.0, 0.98],
  vignette: 0.24, grain: 0.009, scanline: 0, aberration: 0,
  bloomStrength: 0.26, bloomRadius: 0.42, bloomThreshold: 0.92, exposure: 0.96,
};

const MENU_POST: BiomePostConfig = {
  exposure: 0.96,
  bloom: { threshold: 0.92, strength: 0.26, radius: 0.42 },
  grade: MENU_GRADE,
};

export interface RenderPipelineHooks {
  onQualityApplied?: (q: Quality) => void;
  getBattleKeyLight?: () => THREE.DirectionalLight | null;
}

export class RenderPipeline {
  quality: Quality = 'high';
  renderScale: 0.65 | 0.85 | 1 = 1;
  fpsCap: 0 | 30 | 60 | 120 = 60;
  composer: EffectComposer | null = null;
  renderPass: RenderPass | null = null;
  bloomPass: UnrealBloomPass | null = null;
  gradePass: ShaderPass | null = null;
  impactPass: ShaderPass | null = null;
  aberrPulse = 0;

  private curGrade: GradePreset = MENU_GRADE;
  private curPost: BiomePostConfig = MENU_POST;
  private lastStepMs = 0;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly impactDir: ImpactDirector,
    private readonly hooks: RenderPipelineHooks = {},
  ) {}

  qualityDpr(q: Quality): number {
    const raw = window.devicePixelRatio || 1;
    const cap = q === 'low' ? Math.min(raw, 1) : q === 'mid' ? Math.min(raw, 1.5) : Math.min(raw, 2);
    return Math.max(0.5, cap * this.renderScale);
  }

  /** Renderer-side rAF frame pacer for Steam Deck / battery efficiency (0 = uncapped). */
  shouldStepFrame(nowMs: number): boolean {
    if (this.fpsCap <= 0) {
      this.lastStepMs = nowMs;
      return true;
    }
    const minIntervalMs = 1000 / this.fpsCap;
    if (this.lastStepMs > 0 && nowMs - this.lastStepMs < minIntervalMs - 1.5) {
      return false;
    }
    this.lastStepMs = nowMs;
    return true;
  }

  pulseAberration(magnitude: number): void {
    if (magnitude >= 0.45) {
      this.aberrPulse = Math.min(0.012, Math.max(this.aberrPulse, (magnitude - 0.3) * 0.016));
    }
  }

  decayAberration(dt: number): void {
    if (this.aberrPulse > 0.00005) this.aberrPulse = Math.max(0, this.aberrPulse - dt * 0.03);
    else this.aberrPulse = 0;
  }

  refreshPostParams(): void {
    if (this.bloomPass) {
      this.bloomPass.strength = this.curPost.bloom.strength;
      this.bloomPass.radius = this.curPost.bloom.radius;
      this.bloomPass.threshold = this.curPost.bloom.threshold;
    }
    if (this.gradePass) {
      const u = this.gradePass.uniforms;
      u.uSat.value = this.curGrade.saturation;
      u.uContrast.value = this.curGrade.contrast;
      u.uShadow.value.set(this.curGrade.shadowTint[0], this.curGrade.shadowTint[1], this.curGrade.shadowTint[2]);
      u.uHighlight.value.set(this.curGrade.highlightTint[0], this.curGrade.highlightTint[1], this.curGrade.highlightTint[2]);
      u.uVig.value = this.curGrade.vignette;
      u.uGrain.value = this.curGrade.grain;
      u.uScan.value = this.curGrade.scanline;
      u.uAberr.value = this.curGrade.aberration + this.aberrPulse;
    }
    this.renderer.toneMappingExposure = this.curPost.exposure;
  }

  setBiomePost(mapId: MapId | null): void {
    this.aberrPulse = 0;
    this.curPost = mapId ? getBiomePost(mapId, this.quality) : MENU_POST;
    this.curGrade = this.curPost.grade;
    this.refreshPostParams();
  }

  buildPost(q: Quality, activeScene: THREE.Scene, activeCamera: THREE.Camera): void {
    this.quality = q;
    const dpr = this.qualityDpr(q);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = q !== 'low';
    setArtQuality(q);
    this.hooks.onQualityApplied?.(q);

    const battleKey = this.hooks.getBattleKeyLight?.() ?? null;
    if (battleKey) {
      const size = q === 'low' ? 512 : q === 'mid' ? 1024 : 2048;
      if (battleKey.shadow.mapSize.x !== size) {
        battleKey.shadow.mapSize.set(size, size);
        if (battleKey.shadow.map) {
          battleKey.shadow.map.dispose();
          (battleKey.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
        }
      }
      battleKey.castShadow = q !== 'low';
    }

    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
      this.composer = null;
    }
    this.renderPass = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.impactPass = null;
    if (q === 'low') {
      this.refreshPostParams();
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(this.renderer);
    // Default canvas antialiasing does not apply to offscreen HDR targets.
    // Prefer MSAA at native scale, use morphological AA at very high resolutions
    // or on implementations without multisampled RGBA16F renderbuffers.
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const supported = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null;
    const samples = q === 'high' && w*h*dpr*dpr <= 2800000 && supported?.includes(4) ? 4 : 0;
    this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = samples;
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.renderPass = new RenderPass(activeScene ?? new THREE.Scene(), activeCamera ?? new THREE.PerspectiveCamera());
    this.composer.addPass(this.renderPass);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      q === 'high' ? 0.42 : 0.3,
      q === 'high' ? 0.5 : 0.45,
      0.85,
    );
    this.composer.addPass(this.bloomPass);
    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);
    this.impactPass = new ShaderPass(ImpactShader);
    this.impactPass.enabled = false;
    this.composer.addPass(this.impactPass);
    if (!samples) this.composer.addPass(new SMAAPass(w*dpr,h*dpr));
    this.composer.addPass(new OutputPass());
    this.refreshPostParams();
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(w, h);
      if (this.bloomPass) this.bloomPass.resolution.set(w, h);
    }
  }

  renderActive(activeScene: THREE.Scene, activeCamera: THREE.Camera, battleScene: THREE.Scene, clockTime: number): void {
    if (this.quality === 'low' || !this.composer || !this.renderPass) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(activeScene, activeCamera);
      return;
    }
    this.renderPass.scene = activeScene;
    this.renderPass.camera = activeCamera;
    if (this.gradePass) {
      this.gradePass.uniforms.uTime.value = clockTime;
      this.gradePass.uniforms.uAberr.value = this.curGrade.aberration + this.aberrPulse;
    }
    if (this.impactPass) {
      const on = activeScene === battleScene && this.impactDir.active;
      this.impactPass.enabled = on;
      if (on) {
        this.impactDir.apply(
          this.impactPass.uniforms as typeof ImpactShader.uniforms,
          this.renderer.domElement.width,
          this.renderer.domElement.height,
        );
      }
    }
    this.composer.render();
  }
}
