import * as THREE from 'three';
import { pixelTexture } from '../materials/Assets';
import type { AmbientKind } from '../types';

export interface FieldConfig {
  kind: AmbientKind;
  textureUrl: string;
  count: number;
  size: number;
  color?: number;
  area: { hw: number; hd: number; height: number };
  additive?: boolean;
  opacity?: number;
  /** world-space radius of the thinned-out centre lane; defaults to 0.72 × min(hw, hd) */
  centerClear?: number;
  seed?: number;
  burstCapacity?: number;
}

const VERT = /* glsl */`
  uniform float uTime;
  uniform float uSize;
  uniform float uScale;
  uniform float uHeight;
  uniform vec3 uWind;
  uniform float uDensity;
  uniform float uOpacity;
  uniform float uCenterClear;
  uniform int uMode;
  attribute vec4 aSeed;
  varying float vAlpha;
  varying float vRot;

  void main() {
    vec3 p = position;
    float rot = 0.0;
    float alpha = 1.0;
    if (uMode == 0) {
      // petal: falls top -> ground, sways, tumbles; wind drifts with height
      float fall = 0.55 + aSeed.y * 0.6;
      float cyc = fract(aSeed.x + uTime * fall * 0.14);
      float y = uHeight * (1.0 - cyc);
      float swayA = sin(uTime * (0.9 + aSeed.y * 0.8) + aSeed.x * 6.2831) * 0.9;
      float swayB = cos(uTime * 0.6 + aSeed.x * 12.566) * 0.55;
      float drift = (1.0 - cyc);
      p.x += swayA + uWind.x * drift * 1.5;
      p.z += swayB + uWind.z * drift * 1.3;
      p.y = max(y, 0.04);
      rot = uTime * (1.1 + aSeed.y * 2.0) + aSeed.x * 6.2831;
      alpha = smoothstep(0.0, 0.06, cyc) * (1.0 - smoothstep(0.9, 1.0, cyc));
      alpha *= step(aSeed.w, uDensity);
    } else if (uMode == 1) {
      // ember: rises with flicker and gust wobble
      float cyc = fract(aSeed.x + uTime * (0.055 + aSeed.y * 0.07));
      p.y = cyc * uHeight + 0.12;
      float wob = sin(uTime * (1.4 + aSeed.y * 1.8) + aSeed.x * 9.0);
      p.x += wob * 0.38 + uWind.x * cyc * 2.4;
      p.z += cos(uTime * 1.1 + aSeed.x * 7.0) * 0.34 + uWind.z * cyc * 2.4;
      float flick = 0.7 + 0.3 * sin(uTime * (7.0 + aSeed.y * 9.0) + aSeed.x * 40.0);
      alpha = smoothstep(0.0, 0.08, cyc) * (1.0 - smoothstep(0.72, 1.0, cyc)) * flick;
      rot = uTime * 0.8 + aSeed.x * 6.0;
    } else if (uMode == 2) {
      // bubble: slow rise + wobble + additive pulse
      float cyc = fract(aSeed.x + uTime * (0.045 + aSeed.y * 0.05));
      p.y = cyc * uHeight + 0.2;
      p.x += sin(uTime * (0.8 + aSeed.y) + aSeed.x * 6.2831) * 0.55 + uWind.x * cyc * 1.2;
      p.z += cos(uTime * (0.7 + aSeed.y) + aSeed.x * 5.0) * 0.55 + uWind.z * cyc * 1.2;
      alpha = smoothstep(0.0, 0.07, cyc) * (1.0 - smoothstep(0.86, 1.0, cyc)) * (0.75 + 0.25 * sin(uTime * 4.0 + aSeed.x * 20.0));
      rot = 0.0;
    } else {
      // data mote: fast falling glitch shard with horizontal jitter
      float cyc = fract(aSeed.x + uTime * (0.16 + aSeed.y * 0.2));
      p.y = uHeight * (1.0 - cyc) + 0.3;
      float tick = floor(uTime * (5.0 + aSeed.y * 6.0) + aSeed.x * 13.0);
      float gl = step(0.82, fract(sin(tick * 12.9898 + aSeed.x * 78.233) * 43758.5453));
      p.x += uWind.x * (1.0 - cyc) * 2.2 + gl * (fract(sin(tick) * 437.5) - 0.5) * 0.9;
      p.z += uWind.z * (1.0 - cyc) * 2.0 + gl * 0.3;
      alpha = smoothstep(0.0, 0.05, cyc) * (1.0 - smoothstep(0.88, 1.0, cyc)) * (0.72 + 0.28 * gl);
      rot = 0.0;
    }
    // 中央交战区减淡：环境粒子密度边缘高于中心，避免遮挡弹道与小型投射物
    alpha *= mix(0.32, 1.0, smoothstep(uCenterClear * 0.25, uCenterClear, length(p.xz)));
    vRot = rot;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // S16 近相机透明裁切：靠近镜头 1.2m-3.2m 内淡出，杜绝贴脸糊视线
    alpha *= smoothstep(1.2, 3.2, -mv.z);
    vAlpha = alpha;
    gl_Position = projectionMatrix * mv;
    float sz = uSize * (0.7 + aSeed.z * 0.65);
    gl_PointSize = alpha > 0.001 ? sz * uScale / max(0.1, -mv.z) : 0.0;
  }
`;

const FRAG = /* glsl */`
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  varying float vRot;
  void main() {
    vec2 pc = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    pc = mat2(c, -s, s, c) * pc + 0.5;
    if (pc.x < 0.0 || pc.x > 1.0 || pc.y < 0.0 || pc.y > 1.0) discard;
    vec4 tex = texture2D(uMap, pc);
    if (tex.a < 0.04) discard;
    gl_FragColor = vec4(tex.rgb * uColor, tex.a * vAlpha * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const BURST_VERT = /* glsl */`
  uniform float uTime;
  uniform float uSize;
  uniform float uScale;
  uniform float uGravity;
  uniform vec3 uWind;
  uniform int uMode;
  attribute vec3 aVel;
  attribute vec4 aSeed; // birth, life, size, spin
  varying float vAlpha;
  varying float vRot;
  void main() {
    float age = uTime - aSeed.x;
    float k = age / max(0.001, aSeed.y);
    if (age < 0.0 || k >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vRot = 0.0;
      return;
    }
    float drag = uMode == 0 ? 0.9 : 0.35;
    vec3 p = position + aVel * (age - drag * age * age * 0.5) + vec3(0.0, uGravity, 0.0) * age * age;
    p.x += uWind.x * age * age * 0.55 + sin(age * (3.0 + aSeed.w) + aSeed.x * 9.0) * (uMode == 0 ? 0.35 : 0.08);
    p.z += uWind.z * age * age * 0.55 + cos(age * 2.1 + aSeed.x * 7.0) * (uMode == 0 ? 0.3 : 0.06);
    p.y = max(p.y, 0.03);
    vAlpha = smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.62, 1.0, k));
    vRot = aSeed.w * age * 6.2831 + aSeed.x;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vAlpha *= smoothstep(1.2, 3.2, -mv.z);
    gl_Position = projectionMatrix * mv;
    float sz = uSize * aSeed.z * (1.0 - k * 0.25);
    gl_PointSize = sz * uScale / max(0.1, -mv.z);
  }
`;

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * GPU ambient particle field. All per-particle motion is analytic in the vertex shader:
 * per-frame CPU work is limited to a handful of uniforms (no position re-upload).
 */
export class GpuAmbientField {
  readonly group = new THREE.Group();
  readonly kind: AmbientKind;
  readonly count: number;
  protected cfg: FieldConfig;
  protected mat: THREE.ShaderMaterial;
  protected burstMat: THREE.ShaderMaterial;
  protected points: THREE.Points;
  protected burstPoints: THREE.Points;
  private burstCap: number;
  private burstCursor = 0;
  private burstPos: Float32Array;
  private burstVel: Float32Array;
  private burstSeed: Float32Array;
  private burstDirty = false;
  protected density = 1;
  private densityTarget = 1;
  private densityRate = 0.4;
  private tex: THREE.Texture;
  private uniforms: Record<string, THREE.IUniform>;
  private burstUniforms: Record<string, THREE.IUniform>;
  private mode: number;

  constructor(cfg: FieldConfig) {
    this.cfg = cfg;
    this.kind = cfg.kind;
    this.count = cfg.count;
    this.mode = cfg.kind === 'petal' ? 0 : cfg.kind === 'ember' ? 1 : cfg.kind === 'bubble' ? 2 : 3;
    this.tex = pixelTexture(cfg.textureUrl);
    const rnd = (n: number) => hash1(n + (cfg.seed ?? 0) * 17.31);

    const pos = new Float32Array(cfg.count * 3);
    const seed = new Float32Array(cfg.count * 4);
    for (let i = 0; i < cfg.count; i++) {
      pos[i * 3] = (rnd(i * 4.1) * 2 - 1) * cfg.area.hw;
      pos[i * 3 + 2] = (rnd(i * 7.3 + 1) * 2 - 1) * cfg.area.hd;
      pos[i * 3 + 1] = cfg.kind === 'petal' ? cfg.area.height * rnd(i * 3.3 + 2) : 0;
      seed[i * 4] = rnd(i * 1.7 + 3);
      seed[i * 4 + 1] = rnd(i * 2.9 + 4);
      seed[i * 4 + 2] = rnd(i * 5.1 + 5);
      seed[i * 4 + 3] = i / cfg.count; // density rank for greedy growBack / thinning
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);

    this.uniforms = {
      uTime: { value: 0 },
      uSize: { value: cfg.size },
      uScale: { value: 800 },
      uHeight: { value: cfg.area.height },
      uWind: { value: new THREE.Vector3(0, 0, 0) },
      uDensity: { value: 1 },
      uOpacity: { value: cfg.opacity ?? 1 },
      uCenterClear: { value: cfg.centerClear ?? Math.min(cfg.area.hw, cfg.area.hd) * 0.72 },
      uMode: { value: this.mode },
      uMap: { value: this.tex },
      uColor: { value: new THREE.Color(cfg.color ?? 0xffffff) },
    };
    const additive = cfg.additive ?? (cfg.kind === 'ember' || cfg.kind === 'bubble' || cfg.kind === 'data');
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: true,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.group.add(this.points);

    // burst buffer
    this.burstCap = cfg.burstCapacity ?? 160;
    this.burstPos = new Float32Array(this.burstCap * 3);
    this.burstVel = new Float32Array(this.burstCap * 3);
    this.burstSeed = new Float32Array(this.burstCap * 4);
    for (let i = 0; i < this.burstCap; i++) this.burstSeed[i * 4] = -1000;
    const bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.BufferAttribute(this.burstPos, 3));
    bgeo.setAttribute('aVel', new THREE.BufferAttribute(this.burstVel, 3));
    bgeo.setAttribute('aSeed', new THREE.BufferAttribute(this.burstSeed, 4));
    bgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    this.burstUniforms = {
      uTime: { value: 0 },
      uSize: { value: cfg.size * 1.15 },
      uScale: { value: 800 },
      uGravity: { value: cfg.kind === 'petal' ? -1.4 : cfg.kind === 'ember' ? 0.6 : -0.4 },
      uWind: { value: new THREE.Vector3(0, 0, 0) },
      uMode: { value: this.mode },
      uMap: { value: this.tex },
      uColor: { value: new THREE.Color(cfg.color ?? 0xffffff) },
      uOpacity: { value: 1 },
    };
    this.burstMat = new THREE.ShaderMaterial({
      uniforms: this.burstUniforms,
      vertexShader: BURST_VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: true,
    });
    this.burstPoints = new THREE.Points(bgeo, this.burstMat);
    this.burstPoints.frustumCulled = false;
    this.burstPoints.renderOrder = 5;
    this.group.add(this.burstPoints);
  }

  get pointsObject(): THREE.Points {
    return this.points;
  }

  /** Spawn a burst of particles (ring buffer, vertex-shader animated). */
  burst(x: number, y: number, z: number, count: number, impulse = 3, opts?: { lifetime?: number; up?: number; spread?: number; color?: number; sizeMul?: number }): void {
    const n = Math.min(count, this.burstCap);
    const life = opts?.lifetime ?? 2.2;
    const up = opts?.up ?? impulse * 0.7;
    const spread = opts?.spread ?? 0.3;
    for (let i = 0; i < n; i++) {
      const idx = this.burstCursor;
      this.burstCursor = (this.burstCursor + 1) % this.burstCap;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      this.burstPos[idx * 3] = x + Math.cos(a) * r;
      this.burstPos[idx * 3 + 1] = y + (Math.random() - 0.3) * r * 0.6;
      this.burstPos[idx * 3 + 2] = z + Math.sin(a) * r;
      const sp = impulse * (0.45 + Math.random() * 0.75);
      this.burstVel[idx * 3] = Math.cos(a) * sp;
      this.burstVel[idx * 3 + 1] = up * (0.4 + Math.random() * 0.9);
      this.burstVel[idx * 3 + 2] = Math.sin(a) * sp;
      this.burstSeed[idx * 4] = this.burstUniforms.uTime.value;
      this.burstSeed[idx * 4 + 1] = life * (0.65 + Math.random() * 0.6);
      this.burstSeed[idx * 4 + 2] = (opts?.sizeMul ?? 1) * (0.7 + Math.random() * 0.6);
      this.burstSeed[idx * 4 + 3] = (Math.random() * 2 - 1) * 1.8;
    }
    this.burstDirty = true;
  }

  /** Animated density restore: 0 hides particles, 1 shows all (recycled, never pop-in). */
  setDensity(target: number, seconds = 2.4): void {
    this.densityTarget = Math.max(0, Math.min(1, target));
    this.densityRate = 1 / Math.max(0.05, seconds);
  }

  get densityNow(): number {
    return this.density;
  }

  /** Update uniforms only — no attribute uploads. */
  tick(time: number, dt: number, viewH: number, fovDeg: number, windX: number, windZ: number, localX = 0, localZ = 0): void {
    const scale = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5));
    if (Math.abs(this.density - this.densityTarget) > 0.0005) {
      const d = this.densityTarget - this.density;
      this.density += Math.sign(d) * Math.min(Math.abs(d), dt * this.densityRate);
      this.uniforms.uDensity.value = this.density;
    }
    const u = this.uniforms;
    u.uTime.value = time;
    u.uScale.value = scale;
    (u.uWind.value as THREE.Vector3).set(windX + localX, 0, windZ + localZ);
    this.burstUniforms.uTime.value = time;
    this.burstUniforms.uScale.value = scale;
    (this.burstUniforms.uWind.value as THREE.Vector3).set(windX, 0, windZ);
    if (this.burstDirty) {
      const g = this.burstPoints.geometry;
      (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (g.getAttribute('aVel') as THREE.BufferAttribute).needsUpdate = true;
      (g.getAttribute('aSeed') as THREE.BufferAttribute).needsUpdate = true;
      this.burstDirty = false;
    }
  }

  /** CPU-side logical state for tests/debug (actual motion is GPU). */
  stats(): Record<string, number> {
    return {
      count: this.count,
      density: +this.density.toFixed(3),
      densityTarget: this.densityTarget,
      burstCapacity: this.burstCap,
    };
  }

  setOpacity(v: number): void {
    this.uniforms.uOpacity.value = v;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.points.geometry.dispose();
    this.burstPoints.geometry.dispose();
    this.mat.dispose();
    this.burstMat.dispose();
    if (!this.tex.userData.persistent) this.tex.dispose();
  }
}
