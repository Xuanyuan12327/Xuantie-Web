/**
 * TitleStageDirector — 标题页 3D 机库舞台（替代旧 MenuBackdrop 的全景四机甲展示）。
 *
 * 构图（§3）：默认只展示当前选中机甲，位于画面右侧主舞台（横向约 62–72%），
 * 包围盒高度约 58–70vh、脚底距底 8–14%，朝左侧文案偏转 8–18°；左侧 0.86fr 文案 / 右侧 1.14fr 舞台。
 * 场景分层（按机甲高度 H 归一化）：
 *  - 远层 6H–12H：机库后墙 / 门洞冷光 / 门框 / 立柱 / 管线 / 行车吊钩 / 远景机甲剪影（雾衰减）；
 *  - 中层 1.5H–4H：机修龙门、货箱、动力塔与指示灯；
 *  - 主体：切角 12 边金属展台（半径 1.35H、厚约 0.135H）+ 接触阴影 / AO + 能量缝呼吸。
 * 光照：左前上方冷白主光（2048 阴影）、右后冷青轮廓光、左下暖补光、蓝灰阴影环境光 + 机甲语义色点光。
 * 交互：setSelected(i) 供选机页聚焦（-1 回到名册预选）；setRosterSelection(i) 供首页切换；
 *       切换以 ~360ms 收束（轮廓光增亮 / 地面脉冲 / 能量辉光 / 轻微镜头收束），无全屏闪白；
 *       prefers-reduced-motion 下只保留透明度/明暗过渡。
 */
import * as THREE from 'three';
import { MECHS } from '../../config';
import { MechRig, type RigAnim } from '../../models';
import { shadowTex } from '../../art/mechs/MechTextures';
import type { Quality } from '../../ui';
import { TitleAmbientDirector } from './TitleAmbientDirector';
import { TITLE_MECHS, titleMechAt, type TitleMechContent } from './titleContent';

const H = 2.6; // 归一化机甲高度
const PLAT_R = H * 1.35; // 展台半径 1.25H–1.45H
const PLAT_H = H * 0.135; // 展台厚度 0.1H–0.16H
const TOP_Y = H * 0.006; // 展台内盘台面
const TRANSITION = 0.36; // 切换收束时长（260–420ms）
const IDLE_PERIOD = 6.4; // 待机呼吸循环（4–8s）
const FOV_DESKTOP = 34;
const FOV_COMPACT = 36;
const BG_COLOR = 0x060a14;
const RIM_BASE = 0x67e8f9;

export interface TitleStageOptions {
  aspect: number;
  width?: number;
  height?: number;
  env?: THREE.Texture | null;
  renderer?: THREE.WebGLRenderer | null;
}

interface StageLayout {
  compact: boolean;
  f: number;
  targetX: number;
  targetY: number;
  fov: number;
  camDist: number;
  camY: number;
  lookY: number;
  fog: number;
}

const IDLE_CLIP = (): RigAnim => ({ clip: 'idle', stateT: 0, moveAmt: 0, speed: 0 });

export class TitleStageDirector {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly contents: TitleMechContent[] = TITLE_MECHS;
  private readonly rigs: MechRig[] = [];
  private readonly ambient = new TitleAmbientDirector();

  private hemi!: THREE.HemisphereLight;
  private key!: THREE.DirectionalLight;
  private rim!: THREE.DirectionalLight;
  private fill!: THREE.DirectionalLight;
  private accent!: THREE.PointLight;

  private stripsMat!: THREE.MeshBasicMaterial;
  private seamMat!: THREE.MeshBasicMaterial;
  private pulseMat!: THREE.MeshBasicMaterial;
  private pulseRing!: THREE.Mesh;

  private details = new THREE.Group();
  private disposables: { dispose(): void }[] = [];

  private w: number;
  private h: number;
  private quality: Quality = 'high';
  private t = 0;
  private pulse = 0;

  private displayIdx = 0;
  private rosterIdx = 0;
  private focusIdx = -1;

  private readonly rimBase = new THREE.Color(RIM_BASE);
  private readonly rimTarget = new THREE.Color(RIM_BASE);
  private readonly accentTarget = new THREE.Color(0x9fd8ff);

  private layout: StageLayout = {
    compact: false, f: 0.66, targetX: 0.67, targetY: 0.6, fov: FOV_DESKTOP, camDist: 6.44, camY: 1.2, lookY: 1.51, fog: 0.026,
  };

  private reducedMq: MediaQueryList | null = null;

  constructor(opts: TitleStageOptions) {
    this.w = Math.max(1, opts.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280));
    this.h = Math.max(1, opts.height ?? (typeof window !== 'undefined' ? window.innerHeight : 720));
    this.renderer = opts.renderer ?? null;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    }

    const s = this.scene;
    s.background = new THREE.Color(BG_COLOR);
    s.fog = new THREE.FogExp2(BG_COLOR, 0.026);
    s.environment = opts.env ?? null;
    s.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(FOV_DESKTOP, opts.aspect || this.w / this.h, 0.1, 240);
    this.camera.position.set(0, H * 0.46, 6.44);

    this.buildLights();
    this.buildPlatform();
    this.buildHangar();
    this.buildRigs();

    s.add(this.details);
    s.add(this.ambient.group);

    this.ambient.setQuality(this.quality);
    this.ambient.setTheme(titleMechAt(0).ambiance);
    this.applyAccent(0, true);
    this.computeLayout();
  }

  // ================================================================
  // Public API（与旧 MenuBackdrop 调用点兼容）
  // ================================================================

  /** 选机页聚焦指定机甲；-1 表示回到首页名册预选 */
  setSelected(i: number): void {
    const next = i >= 0 && i < this.rigs.length ? i : -1;
    if (next === this.focusIdx) return;
    this.focusIdx = next;
    this.syncDisplay();
  }

  /** 首页机甲切换器选择的预选机甲 */
  setRosterSelection(i: number): void {
    if (i < 0 || i >= this.rigs.length) return;
    this.rosterIdx = i;
    if (this.focusIdx < 0) this.syncDisplay();
  }

  /** 当前实际展示的机甲下标（选机聚焦优先，否则为名册预选） */
  get shownIndex(): number {
    return this.focusIdx >= 0 ? this.focusIdx : this.rosterIdx;
  }

  get shownMechId(): string {
    return titleMechAt(this.shownIndex).id;
  }

  setQuality(q: Quality): void {
    this.quality = q;
    for (const rig of this.rigs) rig.setDetail(q);
    const size = q === 'low' ? 512 : q === 'mid' ? 1024 : 2048;
    const shadowOn = q !== 'low';
    const shadowChanged = this.key.castShadow !== shadowOn;
    if (this.key.shadow.mapSize.x !== size) {
      this.key.shadow.mapSize.set(size, size);
      if (this.key.shadow.map) {
        this.key.shadow.map.dispose();
        (this.key.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
      }
    }
    this.key.castShadow = shadowOn;
    this.fill.visible = shadowOn;
    this.details.visible = shadowOn;
    this.scene.environmentIntensity = q === 'low' ? 0.38 : 0.55;
    this.ambient.setQuality(q);
    if (shadowChanged) {
      // 运行时切换 renderer.shadowMap.enabled 后需要重新编译材质才能生效
      this.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (!mat) return;
        if (Array.isArray(mat)) mat.forEach((m) => { m.needsUpdate = true; });
        else mat.needsUpdate = true;
      });
    }
  }

  resize(aspect: number, width?: number, height?: number): void {
    if (width != null && height != null && width > 0 && height > 0) {
      this.w = Math.max(1, width);
      this.h = Math.max(1, height);
    } else if (aspect > 0) {
      this.w = Math.max(1, Math.round(this.h * aspect));
    }
    this.computeLayout();
  }

  update(dt: number): void {
    this.t += dt;
    const reduced = this.prefersReduced();
    if (this.pulse > 0) this.pulse = reduced ? 0 : Math.max(0, this.pulse - dt / TRANSITION);
    const p = this.pulse;
    const content = titleMechAt(this.displayIdx);
    const rig = this.rigs[this.displayIdx];

    if (rig) {
      rig.update(dt, IDLE_CLIP());
      const breathe = 0.5 + 0.5 * Math.sin(this.t * 1.45);
      rig.setEnergyBoost(Math.min(1, content.pose.energy + 0.06 * breathe + 0.26 * p));
    }

    // 轮廓光 / 语义色点光 / 地面能量缝：切换时增亮，随后回落；平时低频呼吸
    const k = 1 - Math.exp(-dt * 7);
    this.rim.color.lerp(this.rimTarget, k);
    this.accent.color.lerp(this.accentTarget, k);
    this.seamMat.color.lerp(this.accentTarget, k);
    this.pulseMat.color.lerp(this.accentTarget, k);
    this.rim.intensity = 2.2 * (1 + 0.85 * p) * (1 + 0.04 * Math.sin(this.t * 0.9));
    this.accent.intensity = (9 + 9 * p) * (0.92 + 0.08 * Math.sin(this.t * 1.3));
    this.stripsMat.opacity = 0.46 + 0.07 * Math.sin(this.t * 0.85) + 0.22 * p;
    this.seamMat.opacity = 0.26 + 0.07 * Math.sin(this.t * 1.4) + 0.3 * p;
    this.pulseMat.opacity = 0.4 * p;
    this.pulseRing.scale.setScalar(1 + 0.08 * (1 - p));
    this.fill.intensity = 0.5 * (0.94 + 0.06 * Math.sin(this.t * 0.7));

    // 镜头：4–8s 呼吸式微推拉 + 切换时的轻微收束（不进行大幅运镜）
    const L = this.layout;
    const drift = reduced ? 0 : 1;
    const distScale = L.compact ? L.camDist / 6.44 : 1;
    const ph = (this.t / IDLE_PERIOD) * Math.PI * 2;
    const dx = Math.sin(ph) * 0.085 * drift * distScale;
    const dy = Math.sin(ph * 0.5 + 0.7) * 0.03 * drift * distScale;
    const dz = Math.sin(ph * 0.5 + 0.2) * 0.11 * drift * distScale;
    const d = L.camDist * (1 - 0.024 * p) + dz;
    this.camera.position.set(dx, L.camY + dy, d);
    this.camera.lookAt(dx * 0.3, L.lookY, 0);

    // 环境粒子（低密度，按画质降级）
    const viewH = this.renderer ? this.renderer.domElement.height : this.h;
    this.ambient.update(dt, this.t, viewH, this.camera.fov);
  }

  dispose(): void {
    for (const rig of this.rigs) rig.dispose();
    this.rigs.length = 0;
    this.ambient.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }

  // ================================================================
  // Internals
  // ================================================================

  private reg<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  private prefersReduced(): boolean {
    return !!this.reducedMq?.matches;
  }

  private syncDisplay(): void {
    const idx = this.shownIndex;
    if (idx === this.displayIdx) return;
    const prev = this.rigs[this.displayIdx];
    const next = this.rigs[idx];
    if (prev) prev.group.visible = false;
    if (next) next.group.visible = true;
    this.displayIdx = idx;
    const content = titleMechAt(idx);
    const reduced = this.prefersReduced();
    this.pulse = reduced ? 0 : 1;
    if (next) {
      next.setEnergyBoost(Math.min(1, content.pose.energy + (reduced ? 0 : 0.2)));
      if (!reduced) next.setFlash(0.16); // 仅能量槽位微亮（< 0.36 不触发受击白闪）
    }
    this.applyAccent(idx, reduced);
    this.ambient.setTheme(content.ambiance);
  }

  private applyAccent(idx: number, instant: boolean): void {
    const c = titleMechAt(idx);
    this.accentTarget.setHex(c.accentHex);
    this.rimTarget.copy(this.rimBase).lerp(this.accentTarget, 0.32);
    if (instant) {
      this.rim.color.copy(this.rimTarget);
      this.accent.color.copy(this.accentTarget);
      this.seamMat.color.copy(this.accentTarget);
      this.pulseMat.color.copy(this.accentTarget);
    }
  }

  private computeLayout(): void {
    const w = this.w;
    const h = this.h;
    const aspect = w / h;
    const compact = w <= 900 || h <= 640;
    const barH = h <= 460 ? 44 : Math.min(72, Math.max(56, 0.07 * h)); // 与 screens.css 的 --title-bar-h 对齐
    const fov = compact ? FOV_COMPACT : FOV_DESKTOP;
    let f: number;
    let targetX: number;
    let targetY: number;
    if (compact) {
      // 窄屏 / 矮屏：舞台退居顶部 20–24vh 氛围区，避免与下方 DOM 文案重叠
      const stageH = h <= 460 ? h * 0.2 : Math.min(280, Math.max(140, h * 0.23));
      const mechPx = Math.min(stageH * 0.84, h * 0.24);
      f = mechPx / h;
      const yc = (barH + stageH * 0.5) / h;
      targetX = 0.63;
      targetY = yc + 0.08 * f;
    } else {
      // 桌面：左 0.86fr 文案 / 右 1.14fr 舞台；机甲高度 60–66vh，脚底距底约 11.5%
      const sm = THREE.MathUtils.smoothstep(aspect, 1.25, 1.72);
      f = 0.6 + 0.06 * sm;
      const yc = 0.885 - f * 0.5;
      targetX = aspect < 1.5 ? 0.66 : 0.67;
      targetY = yc + 0.08 * f;
    }
    const dist = H / (2 * f * Math.tan(THREE.MathUtils.degToRad(fov) * 0.5));
    // 雾只衰减远景机库，同时限制主体在窄屏远机位下的雾化比例
    const fog = Math.min(0.957 / (dist + 29.9), 0.26 / dist);
    this.layout = {
      compact,
      f,
      targetX,
      targetY,
      fov,
      camDist: dist,
      camY: H * 0.46,
      lookY: H * 0.58,
      fog,
    };
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.setViewOffset(w, h, (0.5 - targetX) * w, (0.5 - targetY) * h, w, h);
    this.camera.updateProjectionMatrix();
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = fog;
  }

  // ---------------- 光照 ----------------
  private buildLights(): void {
    const s = this.scene;
    // 蓝灰天空 / 地面半球光：阴影不死黑、不偏橙
    this.hemi = new THREE.HemisphereLight(0x93a9d6, 0x161b26, 0.55);
    s.add(this.hemi);

    // 主光：左前上方冷白（≈5600K），投射阴影（≥2048，按画质降级）
    const key = new THREE.DirectionalLight(0xeaf1ff, 2.6);
    key.position.set(-5.5, 8.6, 7.2);
    key.target.position.set(0, 1.25, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -3.4;
    sc.right = 3.4;
    sc.top = 3.6;
    sc.bottom = -3.4;
    sc.near = 3;
    sc.far = 24;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    s.add(key, key.target);
    this.key = key;

    // 轮廓光：右后上方冷青（#67E8F9–#38BDF8），随机甲语义色轻微偏移
    const rim = new THREE.DirectionalLight(RIM_BASE, 2.2);
    rim.position.set(5.8, 4.8, -6.4);
    rim.target.position.set(0, 1.4, 0);
    s.add(rim, rim.target);
    this.rim = rim;

    // 暖补光：左前下方低强度（#F59E0B–#FB923C）
    const fill = new THREE.DirectionalLight(0xf59e0b, 0.5);
    fill.position.set(-5.2, 0.9, 4.6);
    fill.target.position.set(0, 1.0, 0);
    s.add(fill, fill.target);
    this.fill = fill;

    // 机甲语义色点光：轻勾展台右下与腿甲
    const accent = new THREE.PointLight(0xff9ade, 9, 9, 2);
    accent.position.set(1.9, 1.15, 1.5);
    s.add(accent);
    this.accent = accent;
  }

  // ---------------- 展台（切角金属圆台 + 边界灯 + 能量缝 + 接触阴影） ----------------
  private buildPlatform(): void {
    const g = new THREE.Group();
    this.scene.add(g);

    // 机库地坪
    const floorMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x0a1019, roughness: 0.78, metalness: 0.48 }));
    const floor = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(72, 72)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -PLAT_H * 1.04;
    floor.receiveShadow = true;
    g.add(floor);

    // 12 边切角圆台：上窄下宽（斜面切角），总厚约 1.04 × PLAT_H
    const deckMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x1a2434, roughness: 0.38, metalness: 0.84, flatShading: true }));
    const skirtMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x0d141f, roughness: 0.55, metalness: 0.8, flatShading: true }));
    const plateMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x202b3e, roughness: 0.34, metalness: 0.82, flatShading: true }));

    const deckBody = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(PLAT_R * 0.9, PLAT_R * 0.965, PLAT_H * 0.62, 12)), deckMat);
    deckBody.position.y = -PLAT_H * 0.31;
    deckBody.receiveShadow = true;
    g.add(deckBody);

    const skirt = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(PLAT_R * 0.965, PLAT_R * 1.0, PLAT_H * 0.42, 12)), skirtMat);
    skirt.position.y = -PLAT_H * 0.83;
    skirt.receiveShadow = true;
    g.add(skirt);

    const plate = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(PLAT_R * 0.58, PLAT_R * 0.615, PLAT_H * 0.12, 12)), plateMat);
    plate.position.y = TOP_Y - PLAT_H * 0.06;
    plate.receiveShadow = true;
    g.add(plate);

    // 同心导流槽
    const grooveMat = this.reg(new THREE.MeshBasicMaterial({ color: 0x060a12, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    const grooves: [number, number][] = [[0.615, 0.632], [0.745, 0.758], [0.855, 0.865]];
    for (const [r0, r1] of grooves) {
      const ring = new THREE.Mesh(this.reg(new THREE.RingGeometry(PLAT_R * r0, PLAT_R * r1, 12)), grooveMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.006;
      g.add(ring);
    }
    // 台面径向拼缝
    for (let i = 0; i < 4; i++) {
      const a = 0.26 + i * (Math.PI / 2);
      const seam = new THREE.Mesh(this.reg(new THREE.BoxGeometry(PLAT_R * 0.24, 0.008, 0.04)), grooveMat);
      seam.position.set(Math.cos(a) * PLAT_R * 0.768, 0.006, Math.sin(a) * PLAT_R * 0.768);
      seam.rotation.y = -a;
      g.add(seam);
    }
    // 内盘交叉拼缝
    for (const a of [0.5, 2.1]) {
      const seam = new THREE.Mesh(this.reg(new THREE.BoxGeometry(PLAT_R * 0.5, 0.006, 0.03)), grooveMat);
      seam.position.set(0, TOP_Y + 0.003, 0);
      seam.rotation.y = -a;
      seam.renderOrder = 2;
      g.add(seam);
    }

    // 边界灯：12 段低亮度冷青灯带（沿切角斜面）
    this.stripsMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0x9fe8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const stripGeo = this.reg(new THREE.BoxGeometry(PLAT_R * 0.24, 0.028, 0.05));
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) * (Math.PI / 6);
      const r = PLAT_R * 0.918;
      const strip = new THREE.Mesh(stripGeo, this.stripsMat);
      strip.position.set(Math.cos(a) * r, -0.055, Math.sin(a) * r);
      strip.rotation.y = -(a + Math.PI / 2);
      g.add(strip);
    }

    // 能量缝：低亮度呼吸辉光（颜色随机甲语义色）
    this.seamMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0xff9ade, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const energySeamGeo = this.reg(new THREE.BoxGeometry(PLAT_R * 0.34, 0.006, 0.036));
    for (const a of [0.42, 2.52, 4.62]) {
      const seam = new THREE.Mesh(energySeamGeo, this.seamMat);
      seam.position.set(Math.cos(a) * PLAT_R * 0.39, TOP_Y + 0.003, Math.sin(a) * PLAT_R * 0.39);
      seam.rotation.y = -a;
      seam.renderOrder = 2;
      g.add(seam);
    }
    const innerRing = new THREE.Mesh(this.reg(new THREE.RingGeometry(PLAT_R * 0.2, PLAT_R * 0.216, 24)), this.seamMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = TOP_Y + 0.003;
    innerRing.renderOrder = 2;
    g.add(innerRing);

    // 切换时的地面脉冲环
    this.pulseMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0xff9ade, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.pulseRing = new THREE.Mesh(this.reg(new THREE.RingGeometry(PLAT_R * 0.66, PLAT_R * 0.985, 48)), this.pulseMat);
    this.pulseRing.rotation.x = -Math.PI / 2;
    this.pulseRing.position.y = 0.02;
    this.pulseRing.renderOrder = 2;
    g.add(this.pulseRing);

    // 接触阴影 / AO 贴花：让脚底与台面贴合不漂浮
    const aoMat = this.reg(new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, opacity: 0.72, depthWrite: false }));
    const ao = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(H * 1.5, H * 1.22)), aoMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = TOP_Y + 0.004;
    ao.renderOrder = 1;
    g.add(ao);
  }

  // ---------------- 机库场景（远层 6H–12H + 中层 1.5H–4H） ----------------
  private boxMesh(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh {
    const m = new THREE.Mesh(this.reg(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    parent.add(m);
    return m;
  }

  private buildHangar(): void {
    const far = new THREE.Group();
    const detail = this.details;
    this.scene.add(far);

    const wallMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x0c1320, roughness: 0.92, metalness: 0.12 }));
    const frameMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x18232f, roughness: 0.8, metalness: 0.4 }));
    const darkMat = this.reg(new THREE.MeshBasicMaterial({ color: 0x0a111c }));
    const silMat = this.reg(new THREE.MeshBasicMaterial({ color: 0x0c1420 }));
    const midMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x121b2a, roughness: 0.85, metalness: 0.3 }));
    const steelMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x1b2637, roughness: 0.6, metalness: 0.62 }));
    const cyanGlow = this.reg(new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.72 }));
    const amberGlow = this.reg(new THREE.MeshBasicMaterial({ color: 0xffb44d, transparent: true, opacity: 0.82 }));
    const slitMat = this.reg(new THREE.MeshBasicMaterial({ color: 0x2c4d6b }));
    const warmLamp = this.reg(new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));

    // ===== 远层：后墙 + 门洞 + 门框 =====
    const wall = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(26 * H, 13 * H)), wallMat);
    wall.position.set(2 * H, 3.6 * H, -11.5 * H);
    far.add(wall);

    const doorTex = this.makeDoorGlowTexture();
    const doorMat = this.reg(new THREE.MeshBasicMaterial({ color: doorTex ? 0xffffff : 0x1c334a, map: doorTex, fog: true }));
    if (doorTex) this.reg(doorTex);
    const door = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(5.8 * H, 5.4 * H)), doorMat);
    door.position.set(0.6 * H, 2.3 * H, -11.2 * H);
    far.add(door);

    // 门框（左右立柱 + 横梁）
    this.boxMesh(far, 0.9 * H, 6.6 * H, 1.2 * H, frameMat, -2.75 * H, 2.4 * H, -11.0 * H);
    this.boxMesh(far, 0.9 * H, 6.6 * H, 1.2 * H, frameMat, 3.95 * H, 2.4 * H, -11.0 * H);
    this.boxMesh(far, 7.6 * H, 0.9 * H, 1.2 * H, frameMat, 0.6 * H, 5.3 * H, -11.0 * H);
    // 门框内侧冷光灯带
    this.boxMesh(far, 0.06 * H, 3.4 * H, 0.06 * H, cyanGlow, -2.22 * H, 1.9 * H, -10.36 * H);
    this.boxMesh(far, 0.06 * H, 3.4 * H, 0.06 * H, cyanGlow, 3.42 * H, 1.9 * H, -10.36 * H);

    // 后墙侧柱（左区为暗部结构，右区被门框占据）
    for (const px of [-7.4 * H, -6.2 * H, -4.8 * H]) {
      this.boxMesh(far, 0.55 * H, 8.2 * H, 0.7 * H, frameMat, px, 3.4 * H, -10.9 * H);
    }
    // 竖向灯缝
    this.boxMesh(detail, 0.07 * H, 2.6 * H, 0.04 * H, slitMat, -5.5 * H, 2.4 * H, -10.52 * H);
    this.boxMesh(detail, 0.07 * H, 2.6 * H, 0.04 * H, slitMat, -6.8 * H, 2.4 * H, -10.52 * H);

    // 后墙横向管线 + 垂直落管
    const pipeMat = darkMat;
    const pipe1 = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(0.085 * H, 0.085 * H, 22 * H, 8)), pipeMat);
    pipe1.rotation.z = Math.PI / 2;
    pipe1.position.set(-0.5 * H, 4.62 * H, -11.0 * H);
    far.add(pipe1);
    const pipe2 = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(0.05 * H, 0.05 * H, 22 * H, 8)), frameMat);
    pipe2.rotation.z = Math.PI / 2;
    pipe2.position.set(-0.5 * H, 4.38 * H, -10.95 * H);
    far.add(pipe2);
    const dropA = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(0.07 * H, 0.07 * H, 3.9 * H, 8)), pipeMat);
    dropA.position.set(-4.0 * H, 2.6 * H, -10.9 * H);
    far.add(dropA);
    const dropB = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(0.05 * H, 0.05 * H, 2.8 * H, 8)), pipeMat);
    dropB.position.set(-3.35 * H, 3.0 * H, -10.86 * H);
    detail.add(dropB);

    // 背景指示灯（少量，冷青 / 琥珀）
    this.boxMesh(detail, 0.16 * H, 0.05 * H, 0.04 * H, cyanGlow, -6.8 * H, 3.5 * H, -10.5 * H);
    this.boxMesh(detail, 0.12 * H, 0.05 * H, 0.04 * H, amberGlow, -5.5 * H, 4.1 * H, -10.5 * H);

    // ===== 远层：横跨机库的二层走道 =====
    this.boxMesh(far, 16 * H, 0.14 * H, 0.8 * H, silMat, 1.2 * H, 2.85 * H, -9.9 * H);
    this.boxMesh(far, 16 * H, 0.06 * H, 0.06 * H, darkMat, 1.2 * H, 3.36 * H, -9.55 * H);
    for (let i = 0; i < 12; i++) {
      const px = (-6.6 + i * 1.4) * H;
      if (i % 3 === 1) continue;
      this.boxMesh(detail, 0.06 * H, 0.55 * H, 0.06 * H, darkMat, px, 3.05 * H, -9.55 * H);
    }
    // 走道护栏上的指示灯
    this.boxMesh(detail, 0.14 * H, 0.06 * H, 0.04 * H, cyanGlow, -0.9 * H, 3.2 * H, -9.5 * H);
    this.boxMesh(detail, 0.14 * H, 0.06 * H, 0.04 * H, amberGlow, 2.4 * H, 3.2 * H, -9.5 * H);

    // ===== 远层：行车 / 吊钩（右上） =====
    this.boxMesh(detail, 11.5 * H, 0.2 * H, 0.3 * H, steelMat, 2.75 * H, 3.9 * H, -8.2 * H);
    this.boxMesh(detail, 1.0 * H, 0.42 * H, 0.7 * H, steelMat, 2.9 * H, 3.7 * H, -8.2 * H);
    this.boxMesh(detail, 0.035 * H, 1.25 * H, 0.035 * H, darkMat, 2.9 * H, 3.0 * H, -8.2 * H);
    this.boxMesh(detail, 0.34 * H, 0.24 * H, 0.24 * H, steelMat, 2.9 * H, 2.36 * H, -8.2 * H);
    this.boxMesh(detail, 0.1 * H, 0.1 * H, 0.1 * H, amberGlow, 2.9 * H, 2.2 * H, -8.02 * H);

    // ===== 远层：两台待机机甲剪影（吊装台） =====
    this.buildSilhouette(far, -3.2 * H, -8.6 * H, 1.0, silMat, cyanGlow, detail);
    this.buildSilhouette(far, 3.4 * H, -8.5 * H, 0.82, silMat, cyanGlow, detail);

    // ===== 中层（1.5H–4H）：左侧货箱、右侧动力塔 / 机修臂 =====
    // 左侧货箱堆（大部分位于文案暗部之后，提供纵深剪影）
    this.boxMesh(far, 1.7 * H, 1.2 * H, 1.6 * H, midMat, -2.75 * H, 0.2 * H, -2.1 * H, 0.08);
    this.boxMesh(far, 1.2 * H, 0.9 * H, 1.2 * H, midMat, -2.7 * H, 1.25 * H, -2.15 * H, -0.12);
    this.boxMesh(far, 1.4 * H, 1.0 * H, 1.3 * H, midMat, -2.05 * H, 0.1 * H, -2.9 * H, 0.22);
    this.boxMesh(detail, 0.14 * H, 0.06 * H, 0.03 * H, amberGlow, -2.1 * H, 0.62 * H, -1.29 * H);

    // 右侧动力塔（平台右后侧，画面右缘机械层次）
    this.boxMesh(far, 1.25 * H, 1.0 * H, 1.05 * H, midMat, 1.28 * H, 0.02 * H, -2.5 * H);
    this.boxMesh(far, 0.9 * H, 1.15 * H, 0.8 * H, steelMat, 1.3 * H, 1.05 * H, -2.52 * H);
    const towerPipe = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(0.1 * H, 0.1 * H, 2.4 * H, 8)), steelMat);
    towerPipe.position.set(1.05 * H, 1.2 * H, -2.28 * H);
    far.add(towerPipe);
    this.boxMesh(detail, 0.06 * H, 0.52 * H, 0.03 * H, cyanGlow, 1.3 * H, 1.15 * H, -2.11 * H);
    this.boxMesh(detail, 0.07 * H, 0.07 * H, 0.03 * H, amberGlow, 1.5 * H, 0.74 * H, -2.11 * H);
    this.boxMesh(detail, 0.07 * H, 0.07 * H, 0.03 * H, amberGlow, 1.38 * H, 0.74 * H, -2.11 * H);

    // 右后机修龙门 + 悬臂工作灯
    this.boxMesh(far, 0.34 * H, 4.2 * H, 0.34 * H, steelMat, 1.88 * H, 1.75 * H, -4.0 * H);
    this.boxMesh(far, 0.22 * H, 0.2 * H, 2.2 * H, steelMat, 1.65 * H, 3.42 * H, -3.6 * H, 0);
    this.boxMesh(detail, 0.3 * H, 0.12 * H, 0.2 * H, steelMat, 1.32 * H, 3.32 * H, -3.72 * H);
    this.boxMesh(detail, 0.22 * H, 0.04 * H, 0.14 * H, warmLamp, 1.32 * H, 3.25 * H, -3.72 * H);
    // 龙门爬梯
    this.boxMesh(detail, 0.04 * H, 2.6 * H, 0.04 * H, darkMat, 1.68 * H, 1.4 * H, -3.82 * H);
    this.boxMesh(detail, 0.04 * H, 2.6 * H, 0.04 * H, darkMat, 1.84 * H, 1.4 * H, -3.82 * H);
  }

  private buildSilhouette(parent: THREE.Object3D, x: number, z: number, scale: number, mat: THREE.Material, eyeMat: THREE.Material, detail: THREE.Object3D): void {
    const u = scale;
    // 吊装底座 + 简化机甲剪影（统一深色，只靠轮廓与一盏状态灯读数）
    this.boxMesh(parent, 1.5 * u, 0.14 * u, 1.1 * u, mat, x, -0.38 + 0.07 * u, z);
    this.boxMesh(parent, 0.42 * u, 0.95 * u, 0.36 * u, mat, x - 0.26 * u, -0.3 + 0.5 * u, z);
    this.boxMesh(parent, 0.42 * u, 0.95 * u, 0.36 * u, mat, x + 0.26 * u, -0.3 + 0.5 * u, z);
    this.boxMesh(parent, 0.95 * u, 0.85 * u, 0.6 * u, mat, x, -0.3 + 1.35 * u, z);
    this.boxMesh(parent, 1.34 * u, 0.3 * u, 0.52 * u, mat, x, -0.3 + 1.82 * u, z);
    this.boxMesh(parent, 0.26 * u, 0.78 * u, 0.28 * u, mat, x - 0.76 * u, -0.3 + 1.34 * u, z);
    this.boxMesh(parent, 0.26 * u, 0.78 * u, 0.28 * u, mat, x + 0.76 * u, -0.3 + 1.34 * u, z);
    this.boxMesh(parent, 0.4 * u, 0.34 * u, 0.4 * u, mat, x, -0.3 + 2.16 * u, z);
    this.boxMesh(detail, 0.2 * u, 0.045 * u, 0.03 * u, eyeMat, x, -0.3 + 2.2 * u, z + 0.21 * u);
  }

  private makeDoorGlowTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#081120');
    g.addColorStop(0.42, '#132639');
    g.addColorStop(0.72, '#1f3b55');
    g.addColorStop(0.9, '#2d5273');
    g.addColorStop(1, '#182c40');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ---------------- 机甲：四台只保留一台可见，按包围盒高度归一化并落位展台 ----------------
  private buildRigs(): void {
    for (let i = 0; i < this.contents.length; i++) {
      const c = this.contents[i];
      const rig = new MechRig(MECHS[c.id], true);
      rig.setTeam(0);
      rig.setEnergyBoost(c.pose.energy);
      rig.group.updateMatrixWorld(true);
      const hull = rig.group.getObjectByName('mech') ?? rig.group;
      const box = new THREE.Box3().setFromObject(hull);
      const rawH = Math.max(0.4, box.max.y - box.min.y);
      const sc = H / rawH;
      rig.group.scale.setScalar(sc);
      rig.group.position.set(0, TOP_Y - box.min.y * sc, 0);
      rig.group.rotation.y = -THREE.MathUtils.degToRad(c.pose.yawDeg); // 朝左侧文案微转 8–18°
      rig.group.visible = i === 0;
      this.scene.add(rig.group);
      this.rigs.push(rig);
    }
    this.displayIdx = 0;
  }
}
