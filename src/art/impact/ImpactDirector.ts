/**
 * ImpactDirector：动作手游式"打击感"屏幕层（纯表现层，不影响模拟/联机确定性）。
 *
 * 一个后处理 Pass 统一承载：
 *  - 径向冲击模糊（zoom blur）：以命中点为中心向外拉伸，重击"砸进屏幕"的感觉
 *  - 方向色散（RGB split）：沿径向分离，冲击瞬间的镜头抖裂感
 *  - 集中线（speed lines）：漫画式放射线，重击 / 大招 / 终结
 *  - 冲击帧（impact frame）：1–3 帧黑白反相 + 描边墨线，动画分镜式定格
 *  - 去饱和 / 闪白：大招释放与 KO 的时间凝滞感
 *
 * 所有包络使用真实时间（不随顿帧/慢动作缩放），每帧 update(dt) → apply()。
 */
import * as THREE from 'three';

export const ImpactShader = {
  uniforms: {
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
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec2 uCenter;
    uniform float uAspect, uZoom, uSplit, uLines, uInk, uNeg, uFlash, uDesat, uTime;
    uniform vec3 uLineCol, uInkCol, uFlashCol;
    uniform vec2 uTexel;
    varying vec2 vUv;

    float hash11(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    void main() {
      vec2 uv = vUv;
      vec2 d = uv - uCenter;
      vec2 da = vec2(d.x * uAspect, d.y);
      float dist = length(da);
      vec3 col;
      if (uZoom > 0.0005 || uSplit > 0.0003) {
        // radial zoom blur toward the impact point + radial chroma split (keeps central aim clear)
        vec2 nd = d / max(1e-4, length(d));
        float fall = smoothstep(0.20, 0.70, dist);
        vec3 acc = vec3(0.0);
        float tot = 0.0;
        for (int i = 0; i < 9; i++) {
          float t = float(i) / 8.0;
          vec2 p = uCenter + d * (1.0 - uZoom * t * fall);
          vec2 off = nd * uSplit * (0.35 + t * 0.65) * fall;
          vec3 c = vec3(texture2D(tDiffuse, p + off).r, texture2D(tDiffuse, p).g, texture2D(tDiffuse, p - off).b);
          float w = 1.0 - t * 0.55;
          acc += c * w;
          tot += w;
        }
        col = acc / tot;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }

      col = mix(col, vec3(luma(col)) * vec3(1.02, 0.98, 1.06), uDesat);

      // manga speed lines (集中线): angular slices, re-rolled every ~40ms
      float lineMask = 0.0;
      if (uLines > 0.001) {
        float ang = atan(da.y, da.x) / 6.28318530718 + 0.5;
        float seg = 220.0;
        float id = floor(ang * seg);
        float fr = fract(ang * seg);
        float tick = floor(uTime * 26.0);
        float rnd = hash11(id + tick * 17.31);
        float on = step(0.52, rnd);
        float w = 0.12 + 0.5 * hash11(id * 3.7 + tick);
        float l = on * (1.0 - smoothstep(w * 0.5 - 0.08, w * 0.5, abs(fr - 0.5)));
        float inner = 0.38 + 0.22 * hash11(id * 9.1 + tick * 1.3);
        float m = smoothstep(inner, inner + 0.22, dist);
        lineMask = l * m * uLines;
        col = mix(col, uLineCol, lineMask * 0.46);
      }

      // impact frame: two-tone ink + edge lines (positive) / inverted silhouette (negative)
      if (uInk > 0.001) {
        float l0 = luma(col);
        float lx = luma(texture2D(tDiffuse, uv + vec2(uTexel.x * 1.5, 0.0)).rgb) - luma(texture2D(tDiffuse, uv - vec2(uTexel.x * 1.5, 0.0)).rgb);
        float ly = luma(texture2D(tDiffuse, uv + vec2(0.0, uTexel.y * 1.5)).rgb) - luma(texture2D(tDiffuse, uv - vec2(0.0, uTexel.y * 1.5)).rgb);
        float edge = smoothstep(0.06, 0.2, length(vec2(lx, ly)));
        float th = smoothstep(0.16, 0.26, l0);
        vec3 paper = mix(vec3(1.0, 0.98, 0.95), uInkCol, 0.18);
        vec3 inkc = vec3(0.025, 0.018, 0.03);
        vec3 pos = mix(inkc, paper, th);
        pos = mix(pos, inkc, edge * 0.9);
        vec3 neg = mix(paper, mix(inkc, uInkCol * 0.85, 0.55), th);
        neg = mix(neg, vec3(1.0), edge * 0.85);
        vec3 ink = mix(pos, neg, uNeg);
        ink = mix(ink, uNeg > 0.5 ? inkc : vec3(1.0), lineMask);
        col = mix(col, ink, uInk * 0.65);
      }

      col += uFlashCol * (uFlash * 0.5);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export interface ImpactHitOpts {
  /** 0..~2 overall strength */
  power: number;
  heavy?: boolean;
  crit?: boolean;
  blocked?: boolean;
  ult?: boolean;
  /** attacker accent color (hex) for the ink tint / line tint */
  color?: number;
}

type Uniforms = typeof ImpactShader.uniforms;

const _c = new THREE.Color();

export class ImpactDirector {
  /** Gate for photosensitive content (ink frames, white flashes). */
  allowFlash = true;
  /** Gate for camera-motion-like effects (zoom blur). */
  allowMotion = true;

  private time = 0;
  private cx = 0.5;
  private cy = 0.5;
  private tcx = 0.5;
  private tcy = 0.5;
  private zoom = 0;
  private split = 0;
  private lines = 0;
  private linesHold = 0;
  private flash = 0;
  private desat = 0;
  private desatHold = 0;
  /** ink-frame sequence: remaining time + pattern */
  private inkT = 0;
  private inkDur = 0;
  private inkPattern: 'pn' | 'n' | 'p' = 'pn';
  private lastInkAt = -10;
  private readonly lineCol = new THREE.Vector3(1, 1, 1);
  private readonly inkCol = new THREE.Vector3(1, 0.3, 0.2);
  private readonly flashCol = new THREE.Vector3(1, 1, 1);
  private aspect = 1.7;

  reset(): void {
    this.zoom = 0; this.split = 0; this.lines = 0; this.linesHold = 0;
    this.flash = 0; this.desat = 0; this.desatHold = 0; this.inkT = 0;
    this.cx = this.tcx = 0.5; this.cy = this.tcy = 0.5;
  }

  setAspect(a: number): void { this.aspect = a; }

  /** Is anything currently on screen? (lets the caller skip the pass entirely) */
  get active(): boolean {
    return this.zoom > 0.0005 || this.split > 0.0003 || this.lines > 0.001 || this.inkT > 0 || this.flash > 0.002 || this.desat > 0.002;
  }

  /** Screen-space center in 0..1 (x right, y up as in UV). */
  private focus(u: number, v: number, snap: boolean): void {
    this.tcx = THREE.MathUtils.clamp(u, 0.05, 0.95);
    this.tcy = THREE.MathUtils.clamp(v, 0.05, 0.95);
    if (snap || !this.active) { this.cx = this.tcx; this.cy = this.tcy; }
  }

  private setTint(hex: number | undefined, target: THREE.Vector3, fallback: number, mixWhite: number): void {
    _c.setHex(hex ?? fallback);
    target.set(
      _c.r + (1 - _c.r) * mixWhite,
      _c.g + (1 - _c.g) * mixWhite,
      _c.b + (1 - _c.b) * mixWhite,
    );
  }

  private startInk(dur: number, pattern: 'pn' | 'n' | 'p', minGap: number): boolean {
    if (!this.allowFlash) return false;
    if (this.time - this.lastInkAt < minGap) return false;
    this.lastInkAt = this.time;
    this.inkT = dur;
    this.inkDur = dur;
    this.inkPattern = pattern;
    return true;
  }

  /** Regular hit landing at screen uv (u, v). */
  hit(u: number, v: number, o: ImpactHitOpts): void {
    const p = Math.max(0, Math.min(2, o.power));
    if (o.blocked) {
      this.focus(u, v, false);
      if (this.allowMotion) this.zoom = Math.max(this.zoom, 0.012 + p * 0.008);
      this.split = Math.max(this.split, 0.002 + p * 0.002);
      return;
    }
    const big = !!(o.heavy || o.crit || o.ult);
    this.focus(u, v, big);
    if (this.allowMotion) this.zoom = Math.max(this.zoom, (big ? 0.05 : 0.018) + p * (big ? 0.035 : 0.012));
    this.split = Math.max(this.split, (big ? 0.006 : 0.0025) + p * 0.003);
    if (big) {
      this.setTint(o.color, this.lineCol, 0xffffff, 0.75);
      this.lines = Math.max(this.lines, o.crit || o.ult ? 0.85 : 0.6);
      this.linesHold = Math.max(this.linesHold, o.crit || o.ult ? 0.12 : 0.06);
      if (this.allowFlash) this.flash = Math.max(this.flash, o.crit ? 0.14 : 0.07);
      this.flashCol.set(1, 0.96, 0.9);
    }
    // 暴击 / 大招命中：单帧冲击帧（限频，避免频闪）
    if ((o.crit && p >= 0.9) || (o.ult && p >= 0.8)) {
      this.setTint(o.color, this.inkCol, 0xff5a3a, 0.1);
      this.startInk(0.06, 'n', 0.45);
    }
  }

  /** Perfect parry: hard negative flash + short lines. */
  parry(u: number, v: number): void {
    this.focus(u, v, true);
    if (this.allowMotion) this.zoom = Math.max(this.zoom, 0.07);
    this.split = Math.max(this.split, 0.012);
    this.lineCol.set(0.75, 0.97, 1);
    this.lines = Math.max(this.lines, 0.9);
    this.linesHold = Math.max(this.linesHold, 0.1);
    this.inkCol.set(0.55, 0.95, 1);
    this.startInk(0.075, 'n', 0.25);
    if (this.allowFlash) { this.flash = Math.max(this.flash, 0.18); this.flashCol.set(0.8, 0.97, 1); }
  }

  /** Ultimate activation: lines + desaturation hold while the cut-in plays. */
  ultimate(u: number, v: number, color: number): void {
    this.focus(u, v, true);
    this.setTint(color, this.lineCol, 0xffffff, 0.55);
    this.lines = Math.max(this.lines, 1);
    this.linesHold = Math.max(this.linesHold, 0.55);
    this.desat = Math.max(this.desat, 0.55);
    this.desatHold = Math.max(this.desatHold, 0.42);
    if (this.allowMotion) this.zoom = Math.max(this.zoom, 0.09);
    this.split = Math.max(this.split, 0.008);
    if (this.allowFlash) { this.flash = Math.max(this.flash, 0.12); this.setTint(color, this.flashCol, 0xffffff, 0.5); }
  }

  /** Overdrive / burst: a lighter version of the ultimate beat. */
  surge(u: number, v: number, color: number): void {
    this.focus(u, v, true);
    this.setTint(color, this.lineCol, 0xffffff, 0.6);
    this.lines = Math.max(this.lines, 0.8);
    this.linesHold = Math.max(this.linesHold, 0.2);
    if (this.allowMotion) this.zoom = Math.max(this.zoom, 0.06);
    this.split = Math.max(this.split, 0.007);
    if (this.allowFlash) { this.flash = Math.max(this.flash, 0.1); this.setTint(color, this.flashCol, 0xffffff, 0.5); }
  }

  /** KO: full impact-frame sequence (negative → positive ink), heavy zoom, lines, desat tail. */
  ko(u: number, v: number, color: number): void {
    this.focus(u, v, true);
    this.setTint(color, this.inkCol, 0xff4a3a, 0.05);
    this.lineCol.set(1, 1, 1);
    this.lines = 1;
    this.linesHold = Math.max(this.linesHold, 0.4);
    if (this.allowMotion) this.zoom = Math.max(this.zoom, 0.14);
    this.split = Math.max(this.split, 0.016);
    this.desat = Math.max(this.desat, 0.65);
    this.desatHold = Math.max(this.desatHold, 0.6);
    this.lastInkAt = -10;
    this.startInk(0.2, 'pn', 0);
    if (this.allowFlash) { this.flash = Math.max(this.flash, 0.22); this.flashCol.set(1, 0.95, 0.88); }
  }

  update(dt: number): void {
    this.time += dt;
    const k = Math.min(1, dt * 60);
    this.cx += (this.tcx - this.cx) * Math.min(1, k * 0.5);
    this.cy += (this.tcy - this.cy) * Math.min(1, k * 0.5);
    this.zoom *= Math.exp(-dt * 11);
    this.split *= Math.exp(-dt * 9);
    this.flash *= Math.exp(-dt * 14);
    if (this.linesHold > 0) this.linesHold -= dt;
    else this.lines = Math.max(0, this.lines - dt * 4.2);
    if (this.desatHold > 0) this.desatHold -= dt;
    else this.desat = Math.max(0, this.desat - dt * 1.8);
    if (this.inkT > 0) this.inkT = Math.max(0, this.inkT - dt);
    if (this.zoom < 0.0005) this.zoom = 0;
    if (this.split < 0.0003) this.split = 0;
    if (this.flash < 0.002) this.flash = 0;
  }

  /** Ink-frame mix + negative flag for the current sequence point. */
  private inkState(): [number, number] {
    if (this.inkT <= 0 || this.inkDur <= 0) return [0, 0];
    const t = 1 - this.inkT / this.inkDur; // 0 → 1
    if (this.inkPattern === 'n') return [t < 0.75 ? 1 : (1 - t) / 0.25, 1];
    if (this.inkPattern === 'p') return [t < 0.75 ? 1 : (1 - t) / 0.25, 0];
    // 'pn': negative first ~35%, positive ink next, then a fast fade back
    if (t < 0.35) return [1, 1];
    if (t < 0.7) return [1, 0];
    return [Math.max(0, (1 - t) / 0.3), 0];
  }

  apply(u: Uniforms, width: number, height: number): void {
    u.uTime.value = this.time;
    u.uAspect.value = this.aspect;
    u.uCenter.value.set(this.cx, this.cy);
    u.uZoom.value = this.zoom;
    u.uSplit.value = this.split;
    u.uLines.value = this.lines;
    u.uLineCol.value.copy(this.lineCol);
    const [ink, neg] = this.inkState();
    u.uInk.value = ink;
    u.uNeg.value = neg;
    u.uInkCol.value.copy(this.inkCol);
    u.uFlash.value = this.flash;
    u.uFlashCol.value.copy(this.flashCol);
    u.uDesat.value = this.desat;
    u.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  /** Snapshot for DOM fallback (low quality, no composer). */
  get fallbackLines(): number { return this.lines; }
  get fallbackInk(): number { return this.inkState()[0]; }
}
