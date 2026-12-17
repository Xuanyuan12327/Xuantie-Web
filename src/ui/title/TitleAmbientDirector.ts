/**
 * TitleAmbientDirector — 标题页 3D 机库舞台的环境粒子导演。
 *
 * 只做氛围层：低密度、避开机甲面部与左侧文案区（屏幕左侧 40%），
 * 每个主题的粒子都来自可见来源（展台边缘余烬口 / 通风格栅气泡 / 天线桅杆数据流 / 樱花枝），
 * 并按画质档位降级（数量、尺寸、透明度）。
 *
 * 复用 src/art 的 GPU 粒子场（EmberSystem / BubbleSystem / DataMoteSystem / PetalSystem），
 * 尘埃用一份极轻量的 THREE.Points + 顶点动画 shader 实现；樱花落地堆积使用 InstancedMesh 静态落瓣。
 * 七台机甲对应七套主题：lava / deepsea / cyber / dojo + 新三台专属 gale（高空猎风）/ forge（熔铸锻炉）/ moor（荒月磷火）。
 */
import * as THREE from 'three';
import { EmberSystem } from '../../art/particles/EmberSystem';
import { BubbleSystem } from '../../art/particles/BubbleSystem';
import { DataMoteSystem } from '../../art/particles/DataMoteSystem';
import { PetalSystem } from '../../art/particles/PetalSystem';
import type { GpuAmbientField } from '../../art/particles/GpuAmbientField';
import type { AmbientKind } from '../../art/types';
import type { Quality } from '../../ui';
import { SAKURA_PETAL_COLORS, type AmbientTheme } from './titleContent';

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
  /** 每帧附加动画（呼吸灯光 / 樱花堆积） */
  extra?: (dt: number, time: number) => void;
  disposers: (() => void)[];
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
    set.extra?.(dt, time);
  }

  dispose(): void {
    for (const key of Object.keys(this.sets) as AmbientTheme[]) {
      const s = this.sets[key];
      if (!s) continue;
      for (const e of s.emitters) e.sys.dispose();
      s.dust?.dispose();
      for (const d of s.disposers) d();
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
    const set: ThemeSet = { root: new THREE.Group(), emitters: [], dust: null, disposers: [] };
    if (theme === 'lava') this.buildLava(set);
    else if (theme === 'deepsea') this.buildDeepsea(set);
    else if (theme === 'cyber') this.buildCyber(set);
    else if (theme === 'gale') this.buildGale(set);
    else if (theme === 'forge') this.buildForge(set);
    else if (theme === 'moor') this.buildMoor(set);
    else this.buildDojo(set);
    return set;
  }

  /** 展台边缘余烬口小辉光（可见来源标记） */
  private addVentGlow(set: ThemeSet, x: number, z: number, y: number, color: number, radius: number, base: number): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: base,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const geo = new THREE.CircleGeometry(radius, 12);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = 2;
    set.root.add(m);
    set.disposers.push(() => {
      geo.dispose();
      mat.dispose();
    });
    return mat;
  }

  // ---------------- 熔火：展台边缘余烬 + 尘埃（默认） ----------------
  private buildLava(set: ThemeSet): void {
    const vents: { x: number; z: number; tier: 0 | 1 | 2; count: number; seed: number; marker: boolean }[] = [
      { x: -2.0, z: -2.8, tier: 0, count: 16, seed: 11, marker: true },
      { x: 0.45, z: -3.25, tier: 0, count: 16, seed: 13, marker: true },
      { x: 1.95, z: -2.75, tier: 1, count: 14, seed: 17, marker: true },
      { x: 1.65, z: 1.45, tier: 2, count: 12, seed: 19, marker: true },
    ];
    const mats: THREE.MeshBasicMaterial[] = [];
    for (const v of vents) {
      this.addEmitter(set, {
        kind: 'ember',
        x: v.x,
        y: -0.02,
        z: v.z,
        count: v.count,
        size: 0.042,
        hw: 0.52,
        hd: 0.42,
        height: 3.0,
        opacity: 0.78,
        color: 0xffb45a,
        seed: v.seed,
        tier: v.tier,
        windMul: 1,
      });
      if (v.marker) mats.push(this.addVentGlow(set, v.x, v.z, 0.022, 0xff9a45, 0.24, 0.32));
    }
    const dust = new DustField(48, 5, 0.03, 0xffd2a0);
    set.root.add(dust.points);
    set.dust = dust;
    set.extra = (_dt, time) => {
      const k = 0.85 + 0.15 * Math.sin(time * 1.3);
      for (const m of mats) m.opacity = 0.32 * k;
    };
  }

  // ---------------- 深海：通风格栅气泡 + 后场管道出口 ----------------
  private buildDeepsea(set: ThemeSet): void {
    const vents: { x: number; z: number; tier: 0 | 1 | 2; count: number; seed: number }[] = [
      { x: -2.1, z: -2.6, tier: 0, count: 14, seed: 21 },
      { x: 1.9, z: -2.65, tier: 0, count: 14, seed: 23 },
      { x: 1.55, z: 0.95, tier: 1, count: 12, seed: 27 },
    ];
    const mats: THREE.MeshBasicMaterial[] = [];
    for (const v of vents) {
      this.addEmitter(set, {
        kind: 'bubble',
        x: v.x,
        y: -0.02,
        z: v.z,
        count: v.count,
        size: 0.075,
        hw: 0.46,
        hd: 0.4,
        height: 3.2,
        opacity: 0.68,
        color: 0xaef0ff,
        seed: v.seed,
        tier: v.tier,
        windMul: 1,
      });
      mats.push(this.addVentGlow(set, v.x, v.z, 0.024, 0x5fd8ff, 0.26, 0.2));
      // 深色通风格栅盘（可见来源）
      const grate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.34, 0.05, 12),
        new THREE.MeshStandardMaterial({ color: 0x0c1622, roughness: 0.7, metalness: 0.55 }),
      );
      grate.position.set(v.x, -0.01, v.z);
      set.root.add(grate);
      const gg = grate.geometry;
      const gm = grate.material as THREE.Material;
      set.disposers.push(() => {
        gg.dispose();
        gm.dispose();
      });
    }
    // 后场水平管道 + 出口：气泡从管口冒出
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x111b29, roughness: 0.65, metalness: 0.5 });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.5, 10), pipeMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(2.05, 1.0, -5.2);
    set.root.add(pipe);
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.22, 10), pipeMat);
    elbow.rotation.z = Math.PI / 2;
    elbow.position.set(0.78, 1.0, -5.2);
    set.root.add(elbow);
    set.disposers.push(() => {
      pipe.geometry.dispose();
      elbow.geometry.dispose();
      pipeMat.dispose();
    });
    this.addEmitter(set, {
      kind: 'bubble',
      x: 0.72,
      y: 0.92,
      z: -5.2,
      count: 14,
      size: 0.09,
      hw: 0.3,
      hd: 0.26,
      height: 2.6,
      opacity: 0.58,
      color: 0x9fe8ff,
      seed: 29,
      tier: 2,
      windMul: 1,
    });
    set.extra = (_dt, time) => {
      const k = 0.8 + 0.2 * Math.sin(time * 1.1);
      for (const m of mats) m.opacity = 0.2 * k;
    };
  }

  // ---------------- 赛博：天线桅杆数据微粒 ----------------
  private buildCyber(set: ThemeSet): void {
    const masts: { x: number; z: number; h: number; color: number; tier: 0 | 1 | 2; count: number; seed: number }[] = [
      { x: -1.35, z: -2.3, h: 3.56, color: 0x7fe6ff, tier: 0, count: 18, seed: 31 },
      { x: 1.95, z: -1.75, h: 3.56, color: 0xc79bff, tier: 1, count: 16, seed: 37 },
      { x: 0.7, z: -4.2, h: 3.9, color: 0x7fe6ff, tier: 2, count: 14, seed: 41 },
    ];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x131d2c, roughness: 0.6, metalness: 0.65 });
    const glows: THREE.MeshBasicMaterial[] = [];
    for (const m of masts) {
      const baseY = m.z < -3.5 ? -0.36 : 0; // 平台外桅杆立在机库地坪上
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.07, m.h, 0.07), poleMat);
      pole.position.set(m.x, baseY + m.h / 2, m.z);
      set.root.add(pole);
      const barMat = new THREE.MeshBasicMaterial({ color: m.color, transparent: true, opacity: 0.85 });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.08), barMat);
      bar.position.set(m.x, baseY + m.h, m.z);
      set.root.add(bar);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.26), poleMat);
      foot.position.set(m.x, baseY + 0.04, m.z);
      set.root.add(foot);
      glows.push(barMat);
      set.disposers.push(() => {
        pole.geometry.dispose();
        bar.geometry.dispose();
        foot.geometry.dispose();
        barMat.dispose();
      });
      this.addEmitter(set, {
        kind: 'data',
        x: m.x,
        y: baseY + 0.02,
        z: m.z,
        count: m.count,
        size: 0.05,
        hw: 0.56,
        hd: 0.46,
        height: m.h - 0.15,
        opacity: 0.78,
        color: m.color,
        seed: m.seed,
        tier: m.tier,
        windMul: 1,
      });
    }
    set.disposers.push(() => poleMat.dispose());
    set.extra = (_dt, time) => {
      const k = 0.7 + 0.3 * Math.sin(time * 3.1);
      for (const g of glows) g.opacity = 0.62 + 0.24 * k;
    };
  }

  // ---------------- 武道场：樱花枝 + 近中远三层花瓣 + 落瓣堆积 ----------------
  private buildDojo(set: ThemeSet): void {
    const root = set.root;
    const disposers = set.disposers;

    // ---- 可见花枝：从舞台右后方机库地坪长出的树干 + 伸向机甲右上的主枝 ----
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x2b2026, roughness: 0.9, metalness: 0.04 });
    // 花簇使用偏暗的樱花粉，避免被冷白主光打成一片惨白（过曝像白色石块）
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xd49ab4,
      roughness: 0.9,
      metalness: 0,
      emissive: 0x3a1a29,
      emissiveIntensity: 0.24,
      flatShading: true,
    });
    const branchPts: [number, number, number][][] = [
      [[3.5, -0.37, -1.6], [3.42, 1.05, -1.45]],
      [[3.42, 1.05, -1.45], [3.05, 2.15, -1.15]],
      [[3.05, 2.15, -1.15], [2.55, 2.72, -0.85]],
      [[2.55, 2.72, -0.85], [1.7, 3.02, -0.35]],
      [[2.95, 2.3, -1.1], [3.55, 2.85, -0.55]],
      [[2.55, 2.72, -0.85], [2.35, 3.25, -1.15]],
      [[1.7, 3.02, -0.35], [1.15, 2.86, 0.05]],
      [[3.55, 2.85, -0.55], [3.85, 2.6, -0.08]],
    ];
    const radii: [number, number][] = [
      [0.16, 0.14], [0.14, 0.115], [0.115, 0.09], [0.09, 0.055],
      [0.08, 0.048], [0.075, 0.04], [0.052, 0.03], [0.048, 0.028],
    ];
    const up = new THREE.Vector3(0, 1, 0);
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const branchGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < branchPts.length; i++) {
      const [a, b] = branchPts[i];
      va.set(a[0], a[1], a[2]);
      vb.set(b[0], b[1], b[2]);
      dir.subVectors(vb, va);
      const len = dir.length();
      if (len < 0.001) continue;
      const [r0, r1] = radii[i];
      const geo = new THREE.CylinderGeometry(r1, r0, len, 6, 1);
      branchGeos.push(geo);
      const seg = new THREE.Mesh(geo, barkMat);
      seg.position.copy(va).addScaledVector(dir, 0.5);
      seg.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      root.add(seg);
    }
    disposers.push(() => {
      for (const g of branchGeos) g.dispose();
      barkMat.dispose();
    });

    // ---- 花簇：沿枝梢分布的实例化像素花朵 ----
    const anchors: [number, number, number][] = [
      [1.6, 3.02, -0.32], [1.35, 2.95, -0.12], [1.15, 2.86, 0.05], [1.95, 3.04, -0.52],
      [2.25, 3.18, -0.92], [2.35, 3.25, -1.15], [2.6, 3.0, -1.0], [2.9, 2.86, -0.74],
      [3.25, 2.9, -0.62], [3.55, 2.85, -0.55], [3.8, 2.68, -0.2], [3.85, 2.6, -0.08],
      [3.05, 2.3, -0.62], [2.45, 2.82, -0.42],
    ];
    const blossomCount = anchors.length * 4;
    const ico = new THREE.IcosahedronGeometry(0.5, 0);
    const blossoms = new THREE.InstancedMesh(ico, blossomMat, blossomCount);
    const dummy = new THREE.Object3D();
    let bi = 0;
    for (let a = 0; a < anchors.length; a++) {
      const [ax, ay, az] = anchors[a];
      for (let k = 0; k < 4; k++) {
        const j = a * 4 + k;
        dummy.position.set(
          ax + (hash(j * 1.7 + 0.3) - 0.5) * 0.4,
          ay + (hash(j * 2.9 + 1.1) - 0.5) * 0.32,
          az + (hash(j * 4.3 + 2.7) - 0.5) * 0.36,
        );
        const s = 0.15 + hash(j * 6.1 + 0.7) * 0.13;
        dummy.scale.set(s * (0.85 + hash(j * 7.7) * 0.35), s, s * (0.85 + hash(j * 8.3) * 0.35));
        dummy.rotation.set(hash(j * 3.7) * 3.1, hash(j * 5.1) * 3.1, hash(j * 9.3) * 3.1);
        dummy.updateMatrix();
        blossoms.setMatrixAt(bi++, dummy.matrix);
      }
    }
    blossoms.instanceMatrix.needsUpdate = true;
    blossoms.frustumCulled = false;
    root.add(blossoms);
    disposers.push(() => {
      ico.dispose();
      blossomMat.dispose();
    });

    // ---- 近 / 中 / 远三层花瓣（低饱和粉白，禁止暖橙 0xffbe8a） ----
    const petals: { x: number; y: number; z: number; hw: number; hd: number; height: number; count: number; size: number; opacity: number; color: number; seed: number; tier: 0 | 1 | 2 }[] = [
      { x: 1.95, y: 0, z: -0.35, hw: 1.0, hd: 0.72, height: 2.95, count: 14, size: 0.125, opacity: 0.82, color: SAKURA_PETAL_COLORS[0], seed: 43, tier: 0 },
      { x: 0.85, y: 0, z: -1.55, hw: 1.95, hd: 1.05, height: 3.25, count: 18, size: 0.1, opacity: 0.72, color: SAKURA_PETAL_COLORS[1], seed: 47, tier: 1 },
      { x: 1.65, y: -0.35, z: -3.35, hw: 3.0, hd: 1.7, height: 4.15, count: 20, size: 0.085, opacity: 0.55, color: SAKURA_PETAL_COLORS[2], seed: 53, tier: 2 },
    ];
    for (const p of petals) {
      this.addEmitter(set, {
        kind: 'petal',
        x: p.x,
        y: p.y,
        z: p.z,
        count: p.count,
        size: p.size,
        hw: p.hw,
        hd: p.hd,
        height: p.height,
        opacity: p.opacity,
        color: p.color,
        seed: p.seed,
        tier: p.tier,
        windMul: 2.2,
      });
    }

    // ---- 落地堆积：实例化静态落瓣，按时间逐片显现（可落地堆积） ----
    const litterMax = 36;
    const litterGeo = new THREE.PlaneGeometry(0.085, 0.052);
    const litterMat = new THREE.MeshBasicMaterial({
      color: 0xd9a4bc,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const litter = new THREE.InstancedMesh(litterGeo, litterMat, litterMax);
    const ld = new THREE.Object3D();
    for (let i = 0; i < litterMax; i++) {
      const onDeck = i >= 26;
      let px: number;
      let pz: number;
      if (onDeck) {
        // 机库地坪近树干根部：半径 ≥ 3.66 确保落在展台之外可见
        const ang = -1.0 + hash(i * 1.9 + 0.6) * 1.15;
        const rr = 3.66 + hash(i * 4.7 + 0.2) * 0.95;
        px = Math.cos(ang) * rr;
        pz = Math.sin(ang) * rr;
      } else {
        const ang = -1.2 + hash(i * 1.9 + 0.6) * 3.0; // 平台右前扇区为主
        const rr = 1.05 + hash(i * 4.7 + 0.2) * 2.05;
        px = Math.cos(ang) * rr;
        pz = Math.sin(ang) * rr;
      }
      const py = onDeck ? -0.35 + 0.008 : 0.016 + 0.004 + hash(i * 5.3) * 0.002;
      ld.position.set(px, py, pz);
      ld.rotation.set(-Math.PI / 2, 0, hash(i * 6.7) * Math.PI * 2);
      const s = 0.8 + hash(i * 7.9) * 0.7;
      ld.scale.set(s, s * (0.8 + hash(i * 8.7) * 0.5), 1);
      ld.updateMatrix();
      litter.setMatrixAt(i, ld.matrix);
    }
    litter.instanceMatrix.needsUpdate = true;
    litter.count = 0;
    litter.frustumCulled = false;
    litter.renderOrder = 2;
    root.add(litter);
    disposers.push(() => {
      litterGeo.dispose();
      litterMat.dispose();
    });
    let litterT = 0;
    set.extra = (dt) => {
      if (litterT >= litterMax / 0.7) return;
      litterT += dt;
      const n = Math.min(litterMax, Math.floor(litterT * 0.7));
      if (n !== litter.count) litter.count = n;
    };
  }

  // ---------------- 猎隼 · 高空猎风：战术瞄准环 + 测距标塔 + 横向风痕 ----------------
  private buildGale(set: ThemeSet): void {
    const root = set.root;
    const disposers = set.disposers;
    const teal = 0x5fe0c4;
    const amber = 0xffb24a;

    // ---- 大型战术瞄准环（右后上方缓慢旋转，内层准星反向旋转） ----
    const reticle = new THREE.Group();
    reticle.position.set(2.4, 2.32, -2.75);
    reticle.rotation.set(0, -0.3, 0);
    reticle.scale.setScalar(0.95);
    const outer = new THREE.Group();
    const inner = new THREE.Group();
    reticle.add(outer, inner);
    root.add(reticle);

    const ringMats: { mat: THREE.MeshBasicMaterial; base: number; phase: number }[] = [];
    const addDisc = (
      parent: THREE.Group,
      geo: THREE.BufferGeometry,
      color: number,
      base: number,
      phase: number,
      x = 0,
      y = 0,
    ): THREE.Mesh => {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: base,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, 0);
      parent.add(mesh);
      ringMats.push({ mat, base, phase });
      disposers.push(() => {
        geo.dispose();
        mat.dispose();
      });
      return mesh;
    };
    addDisc(outer, new THREE.RingGeometry(0.78, 0.815, 56), teal, 0.46, 0);
    addDisc(outer, new THREE.RingGeometry(0.9, 0.918, 56, 1, 0.35, 4.4), teal, 0.34, 1.1);
    addDisc(inner, new THREE.RingGeometry(0.37, 0.388, 40), teal, 0.36, 2.2);
    addDisc(inner, new THREE.RingGeometry(0.05, 0.078, 20), amber, 0.72, 0.6);
    // 十字准星 + 四向刻度
    addDisc(inner, new THREE.PlaneGeometry(0.52, 0.012), amber, 0.48, 0.9);
    addDisc(inner, new THREE.PlaneGeometry(0.012, 0.52), amber, 0.48, 1.2);
    addDisc(inner, new THREE.PlaneGeometry(0.1, 0.026), amber, 0.62, 1.5, 0.45, 0);
    addDisc(inner, new THREE.PlaneGeometry(0.1, 0.026), amber, 0.62, 1.8, -0.45, 0);
    addDisc(inner, new THREE.PlaneGeometry(0.026, 0.1), amber, 0.62, 2.1, 0, 0.45);
    addDisc(inner, new THREE.PlaneGeometry(0.026, 0.1), amber, 0.62, 2.4, 0, -0.45);

    // ---- 测距标塔（平台右后，顶部橙色信标 + 塔身能量槽） ----
    const pylon = new THREE.Group();
    pylon.position.set(2.35, 0, -1.75);
    root.add(pylon);
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x172526, roughness: 0.68, metalness: 0.6 });
    const geos: THREE.BufferGeometry[] = [];
    const part = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, pylonMat);
      m.position.set(x, y, z);
      pylon.add(m);
      geos.push(geo);
    };
    part(new THREE.CylinderGeometry(0.18, 0.25, 0.14, 8), 0, 0.07, 0);
    part(new THREE.BoxGeometry(0.075, 1.5, 0.075), 0, 0.84, 0);
    part(new THREE.BoxGeometry(0.28, 0.17, 0.2), 0, 1.66, 0);

    const beaconMat = new THREE.MeshBasicMaterial({
      color: amber, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const beaconGeo = new THREE.CircleGeometry(0.062, 14);
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(0, 1.66, 0.105);
    pylon.add(beacon);
    const stripMat = new THREE.MeshBasicMaterial({ color: teal, transparent: true, opacity: 0.62, depthWrite: false });
    const stripGeo = new THREE.BoxGeometry(0.022, 1.08, 0.022);
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, 0.86, 0.045);
    pylon.add(strip);
    disposers.push(() => {
      for (const g of geos) g.dispose();
      pylonMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      stripGeo.dispose();
      stripMat.dispose();
    });

    // 标塔顶部与基座的测距微粒
    this.addEmitter(set, {
      kind: 'data', x: 2.35, y: 1.68, z: -1.75, count: 16, size: 0.045, hw: 0.52, hd: 0.46,
      height: 1.65, opacity: 0.72, color: 0x8ff2de, seed: 61, tier: 0, windMul: 1.5,
    });
    this.addEmitter(set, {
      kind: 'data', x: 2.35, y: 1.7, z: -1.75, count: 9, size: 0.038, hw: 0.4, hd: 0.38,
      height: 1.35, opacity: 0.66, color: 0xffbe6a, seed: 63, tier: 1, windMul: 1.25,
    });
    this.addEmitter(set, {
      kind: 'data', x: 2.35, y: 0.02, z: -1.75, count: 8, size: 0.032, hw: 0.45, hd: 0.4,
      height: 1.2, opacity: 0.52, color: 0x7fe0cc, seed: 67, tier: 2, windMul: 1.8,
    });

    // ---- 横向风痕：12 条细长光带掠过机甲右后方（不使用纯白，避免过曝） ----
    const streakCount = 12;
    const streakGeo = new THREE.PlaneGeometry(1, 0.022);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0x8ef2de, transparent: true, opacity: 0.36, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const streaks = new THREE.InstancedMesh(streakGeo, streakMat, streakCount);
    streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    streaks.frustumCulled = false;
    streaks.renderOrder = 3;
    root.add(streaks);
    const streakSeeds = Array.from({ length: streakCount }, (_, i) => ({
      y: 0.7 + hash(i * 3.7 + 0.4) * 2.35,
      z: -3.7 + hash(i * 5.3 + 1.2) * 3.0,
      len: 0.5 + hash(i * 7.1 + 2.3) * 0.85,
      speed: 1.7 + hash(i * 9.7 + 0.8) * 2.1,
      phase: hash(i * 11.3 + 0.5),
    }));
    const streakDummy = new THREE.Object3D();
    disposers.push(() => {
      streakGeo.dispose();
      streakMat.dispose();
    });

    const dust = new DustField(38, 61, 0.026, 0xaaf0e2);
    root.add(dust.points);
    set.dust = dust;

    set.extra = (_dt, time) => {
      reticle.rotation.z = time * 0.14;
      inner.rotation.z = -time * 0.3;
      for (const r of ringMats) {
        r.mat.opacity = r.base * (0.8 + 0.2 * Math.sin(time * 1.5 + r.phase));
      }
      beaconMat.opacity = 0.56 + 0.32 * (0.5 + 0.5 * Math.sin(time * 4.2));
      stripMat.opacity = 0.5 + 0.16 * Math.sin(time * 2.1);
      for (let i = 0; i < streakCount; i++) {
        const s = streakSeeds[i];
        const span = 4.6;
        const x = -0.1 + ((time * s.speed + s.phase * span) % span);
        streakDummy.position.set(x + s.len * 0.5, s.y + Math.sin(time * 1.2 + i * 1.7) * 0.05, s.z);
        streakDummy.rotation.set(0, 0, 0.045);
        streakDummy.scale.set(s.len * (0.78 + 0.22 * Math.sin(time * 2.3 + i * 1.1)), 1, 1);
        streakDummy.updateMatrix();
        streaks.setMatrixAt(i, streakDummy.matrix);
      }
      streaks.instanceMatrix.needsUpdate = true;
    };
  }

  // ---------------- 炽砧 · 熔铸锻炉：铁砧金锭 + 集中火花喷泉 + 锻打冲击环 ----------------
  private buildForge(set: ThemeSet): void {
    const root = set.root;
    const disposers = set.disposers;

    // ---- 铁砧（平台右后近边缘，斜朝机甲） ----
    const anvil = new THREE.Group();
    anvil.position.set(-1.48, 0.01, -1.86);
    anvil.rotation.y = 0.36;
    anvil.scale.setScalar(1.34);
    root.add(anvil);

    const ironMat = new THREE.MeshStandardMaterial({ color: 0x343c4a, roughness: 0.44, metalness: 0.78 });
    const geos: THREE.BufferGeometry[] = [];
    const part = (geo: THREE.BufferGeometry, x: number, y: number, z = 0) => {
      const m = new THREE.Mesh(geo, ironMat);
      m.position.set(x, y, z);
      anvil.add(m);
      geos.push(geo);
    };
    part(new THREE.BoxGeometry(0.78, 0.14, 0.46), 0, 0.07);
    part(new THREE.BoxGeometry(0.34, 0.36, 0.28), 0, 0.32);
    part(new THREE.BoxGeometry(0.86, 0.2, 0.5), 0, 0.59);
    const hornGeo = new THREE.CylinderGeometry(0.03, 0.16, 0.44, 6);
    const horn = new THREE.Mesh(hornGeo, ironMat);
    horn.rotation.z = -Math.PI / 2;
    horn.position.set(0.64, 0.61, 0);
    anvil.add(horn);
    geos.push(hornGeo);

    // 铁砧砧面受热边：暖橙亮边勾出砧面轮廓，避免暗色铁砧融进深色背景
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff8a36, transparent: true, opacity: 0.72, depthWrite: false });
    const edgeGeo = new THREE.BoxGeometry(0.84, 0.024, 0.026);
    const edge = new THREE.Mesh(edgeGeo, edgeMat);
    edge.position.set(0, 0.596, 0.252);
    anvil.add(edge);
    const edge2 = new THREE.Mesh(edgeGeo, edgeMat);
    edge2.position.set(0.44, 0.61, 0);
    edge2.rotation.y = Math.PI / 2;
    anvil.add(edge2);

    // 金锭（橙金色自发光，锻打时呼吸变亮）
    const ingotMat = new THREE.MeshStandardMaterial({
      color: 0x4a220c, emissive: 0xff7a24, emissiveIntensity: 1.5, roughness: 0.45, metalness: 0.35,
    });
    const ingotGeo = new THREE.BoxGeometry(0.4, 0.09, 0.2);
    const ingot = new THREE.Mesh(ingotGeo, ingotMat);
    ingot.position.set(-0.04, 0.735, 0.02);
    anvil.add(ingot);
    const ingotGeo2 = new THREE.BoxGeometry(0.22, 0.07, 0.15);
    const ingot2 = new THREE.Mesh(ingotGeo2, ingotMat);
    ingot2.position.set(0.22, 0.725, -0.14);
    ingot2.rotation.y = 0.5;
    anvil.add(ingot2);
    disposers.push(() => {
      for (const g of geos) g.dispose();
      ironMat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      ingotGeo.dispose();
      ingotGeo2.dispose();
      ingotMat.dispose();
    });

    // 铁砧底部炉光与熔渣辉光
    this.addVentGlow(set, -1.48, -1.86, 0.026, 0xff8a36, 0.52, 0.28);
    this.addVentGlow(set, -1.3, -1.55, 0.024, 0xffc04a, 0.19, 0.34);

    // 集中火花喷泉（从金锭向上喷发） + 低位溅射火星
    this.addEmitter(set, {
      kind: 'ember', x: -1.48, y: 1.05, z: -1.86, count: 26, size: 0.046, hw: 0.28, hd: 0.22,
      height: 2.4, opacity: 0.88, color: 0xffb24e, seed: 71, tier: 0, windMul: 0.55,
    });
    this.addEmitter(set, {
      kind: 'ember', x: -1.34, y: 0.05, z: -1.55, count: 12, size: 0.036, hw: 0.36, hd: 0.26,
      height: 1.2, opacity: 0.72, color: 0xff7a36, seed: 73, tier: 1, windMul: 0.7,
    });

    // 锻打冲击环：两枚错相位的扁平光环从铁砧向外扩散
    const ringGeo = new THREE.RingGeometry(0.34, 0.4, 44);
    const rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }[] = [];
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd24a, transparent: true, opacity: 0, depthWrite: false,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(-1.48, 0.035, -1.85);
      mesh.renderOrder = 2;
      root.add(mesh);
      rings.push({ mesh, mat, phase: i * 0.5 });
    }
    disposers.push(() => {
      ringGeo.dispose();
      for (const r of rings) r.mat.dispose();
    });

    const dust = new DustField(36, 67, 0.028, 0xffc88c);
    root.add(dust.points);
    set.dust = dust;

    set.extra = (_dt, time) => {
      for (const r of rings) {
        const k = ((time / 2.1) + r.phase) % 1;
        const sc = 0.45 + k * 2.25;
        r.mesh.scale.set(sc, sc, 1);
        r.mat.opacity = Math.pow(1 - k, 1.9) * 0.62;
      }
      const beat = 0.5 + 0.5 * Math.sin(time * 2.98);
      ingotMat.emissiveIntensity = 1.3 + 0.45 * beat;
      edgeMat.opacity = 0.58 + 0.2 * beat;
    };
  }

  // ---------------- 荒狼 · 荒月磷火：裂石磷火 + 冷月弧光 + 低伏地雾 ----------------
  private buildMoor(set: ThemeSet): void {
    const root = set.root;
    const disposers = set.disposers;
    const lime = 0x9fe04a;
    const amber = 0xd98a4a;

    // ---- 冷月弧光（右后高空） ----
    const moon = new THREE.Group();
    moon.position.set(2.9, 2.75, -5.0);
    moon.rotation.set(0, -0.22, 0);
    moon.scale.setScalar(0.86);
    root.add(moon);
    const moonDiscMat = new THREE.MeshBasicMaterial({
      color: 0xa8cc9c, transparent: true, opacity: 0.09, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const moonDiscGeo = new THREE.CircleGeometry(0.56, 40);
    const moonDisc = new THREE.Mesh(moonDiscGeo, moonDiscMat);
    moon.add(moonDisc);
    const moonArcMat = new THREE.MeshBasicMaterial({
      color: 0xaad89a, transparent: true, opacity: 0.36, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const moonArcGeo = new THREE.RingGeometry(0.52, 0.6, 44, 1, 0.5, 4.35);
    const moonArc = new THREE.Mesh(moonArcGeo, moonArcMat);
    moonArc.position.z = 0.004;
    moon.add(moonArc);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x7cc480, transparent: true, opacity: 0.045, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const haloGeo = new THREE.RingGeometry(0.66, 1.15, 44);
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.z = -0.002;
    moon.add(halo);
    disposers.push(() => {
      moonDiscGeo.dispose();
      moonDiscMat.dispose();
      moonArcGeo.dispose();
      moonArcMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
    });

    // ---- 荒原裂石（平台右后地标，磷火从裂缝冒出） ----
    const stone = new THREE.Group();
    stone.position.set(-1.4, 0.02, -1.9);
    stone.rotation.set(0, 0.3, -0.08);
    root.add(stone);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x222a20, roughness: 0.94, metalness: 0.06, flatShading: true });
    const stoneGeo = new THREE.BoxGeometry(0.5, 1.65, 0.3);
    const stoneMesh = new THREE.Mesh(stoneGeo, stoneMat);
    stoneMesh.position.y = 0.82;
    stone.add(stoneMesh);
    const capGeo = new THREE.ConeGeometry(0.28, 0.34, 4);
    const cap = new THREE.Mesh(capGeo, stoneMat);
    cap.position.y = 1.78;
    cap.rotation.y = 0.7;
    stone.add(cap);
    const crackMat = new THREE.MeshBasicMaterial({
      color: lime, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const crackGeos: THREE.BufferGeometry[] = [];
    const crackSpecs: [number, number, number, number][] = [
      [-0.08, 1.05, 0.03, 0.95],
      [0.11, 0.72, 0.024, 0.58],
      [-0.02, 0.42, 0.02, 0.36],
    ];
    for (const [x, y, w, h] of crackSpecs) {
      const g = new THREE.BoxGeometry(w, h, 0.02);
      const m = new THREE.Mesh(g, crackMat);
      m.position.set(x, y, 0.158);
      m.rotation.z = x * 0.5;
      stone.add(m);
      crackGeos.push(g);
    }
    disposers.push(() => {
      stoneGeo.dispose();
      capGeo.dispose();
      stoneMat.dispose();
      for (const g of crackGeos) g.dispose();
      crackMat.dispose();
    });

    // ---- 低伏地雾：三片缓慢漂移的柔和雾片 ----
    const fogGeo = new THREE.PlaneGeometry(1, 1);
    const fogSpecs: { x: number; z: number; sx: number; sz: number; rot: number; op: number; ph: number; color: number; y: number }[] = [
      { x: -1.05, z: -1.5, sx: 3.4, sz: 1.6, rot: 0.3, op: 0.15, ph: 0.4, color: 0x77d184, y: 0.07 },
      { x: 0.65, z: -2.75, sx: 4.1, sz: 1.8, rot: -0.45, op: 0.11, ph: 1.9, color: 0x82cf92, y: 0.05 },
      { x: 2.6, z: -3.1, sx: 2.8, sz: 1.3, rot: 0.95, op: 0.12, ph: 3.1, color: 0x6cc47e, y: 0.06 },
    ];
    const fogs: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; spec: typeof fogSpecs[number] }[] = [];
    for (const f of fogSpecs) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(f.color) }, uOpacity: { value: f.op } },
        vertexShader: MIST_VERT,
        fragmentShader: MIST_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(fogGeo, mat);
      mesh.position.set(f.x, f.y, f.z);
      mesh.rotation.set(-Math.PI / 2, 0, f.rot);
      mesh.scale.set(f.sx, f.sz, 1);
      mesh.renderOrder = 1;
      root.add(mesh);
      fogs.push({ mesh, mat, spec: f });
    }
    disposers.push(() => {
      fogGeo.dispose();
      for (const f of fogs) f.mat.dispose();
    });

    // ---- 磷火 / 荒原微粒：均从裂石及其周边冒出 ----
    this.addEmitter(set, {
      kind: 'ember', x: -1.35, y: 0.06, z: -1.87, count: 18, size: 0.04, hw: 0.5, hd: 0.34,
      height: 2.75, opacity: 0.78, color: 0xb8ff4a, seed: 81, tier: 0, windMul: 1.9,
    });
    this.addEmitter(set, {
      kind: 'data', x: 1.0, y: -0.34, z: -3.4, count: 14, size: 0.042, hw: 2.0, hd: 1.0,
      height: 3.4, opacity: 0.55, color: 0xd8ff9a, seed: 83, tier: 1, windMul: 1.7,
    });
    this.addEmitter(set, {
      kind: 'ember', x: -1.24, y: 0.04, z: -1.66, count: 8, size: 0.032, hw: 0.36, hd: 0.3,
      height: 1.5, opacity: 0.62, color: amber, seed: 87, tier: 2, windMul: 1.3,
    });

    const dust = new DustField(40, 71, 0.026, 0xc0ee9c);
    root.add(dust.points);
    set.dust = dust;

    set.extra = (_dt, time) => {
      const k = 0.78 + 0.22 * Math.sin(time * 0.9);
      moonArcMat.opacity = 0.24 + 0.08 * k;
      moonDiscMat.opacity = 0.025 + 0.012 * k;
      haloMat.opacity = 0.012 + 0.008 * k;
      crackMat.opacity = 0.58 + 0.2 * Math.sin(time * 3.6) + 0.06 * Math.sin(time * 8.7);
      for (let i = 0; i < fogs.length; i++) {
        const f = fogs[i];
        const s = f.spec;
        f.mesh.position.x = s.x + Math.sin(time * 0.17 + s.ph) * 0.34;
        f.mesh.position.z = s.z + Math.cos(time * 0.14 + s.ph) * 0.2;
        f.mesh.rotation.z = s.rot + Math.sin(time * 0.1 + s.ph) * 0.14;
        f.mat.uniforms.uOpacity.value = s.op * (0.78 + 0.22 * Math.sin(time * 0.55 + s.ph));
      }
    };
  }
}

export const TITLE_AMBIENT_BOUNDS = { H } as const;
