/**
 * TitleAmbientDirector — 标题页 3D 机库舞台的环境粒子导演。
 *
 * 只做氛围层：低密度、避开机甲面部与左侧文案区（屏幕左侧 40%），
 * 每个主题的粒子都来自可见来源（展台边缘余烬口 / 通风格栅气泡 / 天线桅杆数据流 / 樱花枝），
 * 并按画质档位降级（数量、尺寸、透明度）。
 *
 * 复用 src/art 的 GPU 粒子场（EmberSystem / BubbleSystem / DataMoteSystem / PetalSystem），
 * 尘埃用一份极轻量的 THREE.Points + 顶点动画 shader 实现；樱花落地堆积使用 InstancedMesh 静态落瓣。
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
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xf3d7e3,
      roughness: 0.86,
      metalness: 0,
      emissive: 0x3a2630,
      emissiveIntensity: 0.32,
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
          ax + (hash(j * 1.7 + 0.3) - 0.5) * 0.52,
          ay + (hash(j * 2.9 + 1.1) - 0.5) * 0.4,
          az + (hash(j * 4.3 + 2.7) - 0.5) * 0.46,
        );
        const s = 0.24 + hash(j * 6.1 + 0.7) * 0.2;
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
      color: 0xe9cfdb,
      transparent: true,
      opacity: 0.78,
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
}

export const TITLE_AMBIENT_BOUNDS = { H } as const;
