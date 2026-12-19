/** Localised ambient motion behind the turntable. Decorative props live in the hangar plate. */
import * as THREE from 'three';
import { EmberSystem } from '../../art/particles/EmberSystem';
import { BubbleSystem } from '../../art/particles/BubbleSystem';
import { DataMoteSystem } from '../../art/particles/DataMoteSystem';
import { PetalSystem } from '../../art/particles/PetalSystem';
import type { GpuAmbientField } from '../../art/particles/GpuAmbientField';
import type { AmbientKind } from '../../art/types';
import type { Quality } from '../../ui';
import type { AmbientTheme } from './titleContent';

const H = 2.6; // 与 TitleStageDirector 的机甲基准高度一致（世界单位）

// ------------------------------------------------------------------
// 轻量尘埃场（GPU 顶点动画，缓慢漂浮 + 闪烁）
// ------------------------------------------------------------------
const DUST_VERT = /* glsl */`
  uniform float uTime;
  uniform float uScale;
  uniform float uSize;
  uniform float uOpacity;
  uniform vec3 uWind;
  attribute vec4 aSeed;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float ph = aSeed.x * 6.2831;
    float sp = 0.35 + aSeed.y * 0.65;
    p.x += sin(uTime * 0.11 * sp + ph) * 0.62 + uWind.x * sin(uTime * 0.09 + ph * 1.3) * 0.45;
    p.y += sin(uTime * 0.15 * sp + ph * 1.7) * 0.38;
    p.z += cos(uTime * 0.09 * sp + ph * 0.8) * 0.48 + uWind.z * cos(uTime * 0.07 + ph) * 0.36;
    float tw = 0.55 + 0.45 * sin(uTime * (0.35 + aSeed.y * 0.5) + ph * 2.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float sz = uSize * (0.6 + aSeed.z * 0.8);
    vAlpha = uOpacity * (0.35 + 0.65 * tw) * (0.5 + 0.5 * aSeed.w);
    gl_PointSize = vAlpha > 0.002 ? sz * uScale / max(0.1, -mv.z) : 0.0;
  }
`;

const DUST_FRAG = /* glsl */`
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.06, d) * vAlpha;
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 贴地雾片：径向柔和衰减，供荒原主题的低伏地雾使用
const MIST_VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MIST_FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float d = length(p * vec2(1.0, 1.38));
    float a = smoothstep(0.5, 0.05, d) * uOpacity;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

class DustField {
  readonly points: THREE.Points;
  readonly maxCount: number;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor(count: number, seed: number, size: number, color: number) {
    const pos = new Float32Array(count * 3);
    const sd = new Float32Array(count * 4);
    const rnd = (n: number) => {
      const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 80) {
      guard++;
      const k = placed * 13 + guard * 0.37;
      const x = -1.9 + rnd(k * 3.1) * 5.4; // -1.9 .. 3.5
      const y = 0.25 + rnd(k * 5.7 + 0.11) * 3.15; // 0.25 .. 3.4
      const z = -3.9 + rnd(k * 7.3 + 0.23) * 5.2; // -3.9 .. 1.3
      // 避开屏幕左侧文案区（世界 -x / 前侧）
      if (x < -0.55 && z > -0.95) continue;
      // 避开机甲面部正面
      if (Math.abs(x) < 0.75 && z > 0.05 && y > 0.85 && y < 2.55) continue;
      // 中心降密度：机甲周围更稀疏
      const r = Math.hypot(x, z);
      if (r < 1.5 && rnd(k * 11.3 + guard * 2.17) < 0.74) continue;
      pos[placed * 3] = x;
      pos[placed * 3 + 1] = y;
      pos[placed * 3 + 2] = z;
      sd[placed * 4] = rnd(k * 2.3 + guard * 0.61);
      sd[placed * 4 + 1] = rnd(k * 4.1 + guard * 0.77);
      sd[placed * 4 + 2] = rnd(k * 6.7 + guard * 0.53);
      sd[placed * 4 + 3] = rnd(k * 8.9 + guard * 0.29);
      placed++;
    }
    this.maxCount = Math.max(1, placed);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 1.7, -1.3), 9);
    this.geo.setDrawRange(0, this.maxCount);
    this.uniforms = {
      uTime: { value: 0 },
      uScale: { value: 800 },
      uSize: { value: size },
      uOpacity: { value: 0.55 },
      uColor: { value: new THREE.Color(color) },
      uWind: { value: new THREE.Vector3(0, 0, 0) },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  setQuality(q: Quality): void {
    const n = q === 'low' ? 14 : q === 'mid' ? 30 : this.maxCount;
    this.geo.setDrawRange(0, Math.min(this.maxCount, n));
    this.uniforms.uOpacity.value = q === 'low' ? 0.34 : q === 'mid' ? 0.46 : 0.56;
  }

  tick(time: number, viewH: number, fovDeg: number, windX: number, windZ: number): void {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uScale.value = viewH / (2 * Math.tan((fovDeg * Math.PI) / 360));
    (u.uWind.value as THREE.Vector3).set(windX, 0, windZ);
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ------------------------------------------------------------------
// 主题集合
// ------------------------------------------------------------------
interface EmitterRef {
  sys: GpuAmbientField;
  kind: AmbientKind;
  /** 0 = 始终显示；1 = mid/high；2 = 仅 high */
  tier: 0 | 1 | 2;
  opacity: number;
  windMul: number;
}

interface ThemeSet {
  root: THREE.Group;
  emitters: EmitterRef[];
  dust: DustField | null;
}

interface EmitterSpec {
  kind: AmbientKind;
  x: number;
  y?: number;
  z: number;
  count: number;
  size: number;
  hw: number;
  hd: number;
  height: number;
  opacity: number;
  color: number;
  seed: number;
  tier: 0 | 1 | 2;
  windMul?: number;
}

function makeEmitter(spec: EmitterSpec): GpuAmbientField {
  const cfg = {
    type: spec.kind,
    count: spec.count,
    size: spec.size,
    area: { hw: spec.hw, hd: spec.hd, height: spec.height },
    opacity: spec.opacity,
    centerClear: 0.04,
  };
  const opts = { color: spec.color, seed: spec.seed };
  if (spec.kind === 'ember') return new EmberSystem(cfg, opts);
  if (spec.kind === 'bubble') return new BubbleSystem(cfg, opts);
  if (spec.kind === 'data') return new DataMoteSystem(cfg, opts);
  return new PetalSystem(cfg, opts);
}

function hash(n: number): number {
  const x = Math.sin(n * 91.7 + 13.3) * 43758.5453;
  return x - Math.floor(x);
}

export class TitleAmbientDirector {
  /** 挂在舞台根节点下（由 TitleStageDirector 负责 add） */
  readonly group = new THREE.Group();
  private readonly sets: Partial<Record<AmbientTheme, ThemeSet>> = {};
  private theme: AmbientTheme | null = null;
  private quality: Quality = 'high';

  setTheme(theme: AmbientTheme): void {
    if (theme === this.theme) {
      this.applyQuality(this.ensure(theme));
      return;
    }
    this.theme = theme;
    const set = this.ensure(theme);
    for (const key of Object.keys(this.sets) as AmbientTheme[]) {
      const s = this.sets[key];
      if (s) s.root.visible = key === theme;
    }
    this.applyQuality(set);
  }

  get activeTheme(): AmbientTheme | null {
    return this.theme;
  }

  setQuality(q: Quality): void {
    this.quality = q;
    for (const key of Object.keys(this.sets) as AmbientTheme[]) {
      const s = this.sets[key];
      if (s) this.applyQuality(s);
    }
  }

  /** 每帧更新（仅在标题页可见时由 TitleStageDirector 调用） */
  update(dt: number, time: number, viewH: number, fovDeg: number): void {
    const key = this.theme;
    if (!key) return;
    const set = this.sets[key];
    if (!set || !set.root.visible) return;
    const wx = Math.sin(time * 0.21) * 0.24 + 0.1;
    const wz = Math.cos(time * 0.17) * 0.18;
    for (const e of set.emitters) {
      if (!e.sys.group.visible) continue;
      e.sys.tick(time, dt, viewH, fovDeg, wx * e.windMul, wz * e.windMul);
    }
    if (set.dust) set.dust.tick(time, viewH, fovDeg, wx, wz);
  }

  dispose(): void {
    for (const key of Object.keys(this.sets) as AmbientTheme[]) {
      const s = this.sets[key];
      if (!s) continue;
      for (const e of s.emitters) e.sys.dispose();
      s.dust?.dispose();
      s.root.removeFromParent();
      delete this.sets[key];
    }
    this.theme = null;
  }

  // ----------------------------------------------------------------
  // internals
  // ----------------------------------------------------------------
  private ensure(theme: AmbientTheme): ThemeSet {
    let set = this.sets[theme];
    if (!set) {
      set = this.build(theme);
      this.sets[theme] = set;
      set.root.visible = false;
      this.group.add(set.root);
    }
    return set;
  }

  private applyQuality(set: ThemeSet): void {
    const q = this.quality;
    const maxTier = q === 'low' ? 0 : q === 'mid' ? 1 : 2;
    const mul = q === 'low' ? 0.62 : q === 'mid' ? 0.82 : 1;
    for (const e of set.emitters) {
      e.sys.group.visible = e.tier <= maxTier;
      e.sys.setOpacity(e.opacity * mul);
      if (e.kind === 'petal') {
        const dens = q === 'low' ? 0.5 : q === 'mid' ? 0.72 : 1;
        e.sys.setDensity(dens, 0.45);
      }
    }
    set.dust?.setQuality(q);
  }

  private addEmitter(set: ThemeSet, spec: EmitterSpec): void {
    const sys = makeEmitter(spec);
    sys.group.position.set(spec.x, spec.y ?? 0, spec.z);
    set.root.add(sys.group);
    set.emitters.push({ sys, kind: spec.kind, tier: spec.tier, opacity: spec.opacity, windMul: spec.windMul ?? 1 });
  }

  private build(theme: AmbientTheme): ThemeSet {
    const settings: Record<AmbientTheme, [AmbientKind, number, number]> = {
      lava: ['ember', 0xffb769, 0.037],
      deepsea: ['bubble', 0x9de7ff, 0.05],
      cyber: ['data', 0x6cc9ee, 0.034],
      dojo: ['petal', 0xffb4ce, 0.057],
      gale: ['data', 0x98e2ca, 0.028],
      forge: ['ember', 0xff933b, 0.046],
      moor: ['ember', 0xffc265, 0.031],
    };
    const [kind, color, size] = settings[theme];
    const dust = new DustField(42, 13, 0.024, color);
    const set: ThemeSet = { root: new THREE.Group(), emitters: [], dust };
    set.root.add(dust.points);
    for (const sign of [-1, 1]) {
      this.addEmitter(set, {
        kind, color, x: sign * 1.75, y: 0.03, z: -1.8,
        count: kind === 'ember' ? 28 : 14, hw: 1.25, hd: 1.2, height: 4.1,
        size, seed: 81 + sign * 35, tier: 0, windMul: 0.8, opacity: 0.55,
      });
    }
    return set;
  }
}
