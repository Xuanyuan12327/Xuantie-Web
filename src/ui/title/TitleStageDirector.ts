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
const FOV_DESKTOP = 42;
const FOV_COMPACT = 42;
const BG_COLOR = 0x050811;
const RIM_BASE = 0x3de8ff;
// 电影级战争机器布光：侧前主光 + 柔和轮廓光，消除头顶死白反光
const KEY_INTENSITY = 1.65;
const RIM_INTENSITY = 1.75;
const FILL_INTENSITY = 0.45;
const ACCENT_INTENSITY = 4.2;
const UNDER_INTENSITY = 2.6;
const STAGE_ENV_INTENSITY = 0.24;
const STAGE_ENV_INTENSITY_LOW = 0.18;
// 收敛 Fresnel 轮廓光强度，保留金属锐利边缘但不泛塑料油光
const STAGE_RIM_SCALE = 0.78;
// 展示场景把偏白的热发光色往主发光色回拉（疾影羽刃等发光条不再死白）
const STAGE_HOT_GLOW_BLEND = 0.75;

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
  private underLight!: THREE.PointLight;

  private stripsMat!: THREE.MeshBasicMaterial;
  private seamMat!: THREE.MeshBasicMaterial;
  private pulseMat!: THREE.MeshBasicMaterial;
  private pulseRing!: THREE.Mesh;
  private beamMatOuter!: THREE.MeshBasicMaterial;
  private beamMatInner!: THREE.MeshBasicMaterial;
  private beamGroup!: THREE.Group;
  private runeRingOuter!: THREE.Mesh;
  private runeRingOuterMat!: THREE.MeshBasicMaterial;
  private runeRingInner!: THREE.Mesh;
  private runeRingInnerMat!: THREE.MeshBasicMaterial;
  private haloGroup!: THREE.Group;
  private haloOuter!: THREE.Mesh;
  private haloOuterMat!: THREE.MeshBasicMaterial;
  private haloInner!: THREE.Mesh;
  private haloInnerMat!: THREE.MeshBasicMaterial;
  private haloEmblem!: THREE.Mesh;
  private haloEmblemMat!: THREE.MeshBasicMaterial;
  private armillaryOuter!: THREE.Group;
  private armillaryInner!: THREE.Group;
  private godRaysGroup!: THREE.Group;
  private readonly emblemTexCache = new Map<string, THREE.CanvasTexture | null>();

  private details = new THREE.Group();
  private disposables: { dispose(): void }[] = [];

  private w: number;
  private h: number;
  private quality: Quality = 'high';
  private t = 0;
  private pulse = 0;
  private userYaw = 0;
  private userYawVel = 0;
  private dragging = false;
  private resettingOrbit = false;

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
    s.environmentIntensity = STAGE_ENV_INTENSITY;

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

  dragStart(): void {
    this.dragging = true;
    this.resettingOrbit = false;
    this.userYawVel = 0;
  }

  dragMove(deltaPx: number): void {
    if (!this.dragging) return;
    const d = deltaPx * 0.0085;
    this.userYaw += d;
    this.userYawVel = THREE.MathUtils.clamp(d * 48, -10, 10);
  }

  dragEnd(): void {
    this.dragging = false;
  }

  resetOrbit(): void {
    this.dragging = false;
    this.userYawVel = 0;
    this.resettingOrbit = true;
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
    if (this.beamGroup) this.beamGroup.visible = shadowOn;
    if (this.haloOuter) this.haloOuter.visible = shadowOn;
    if (this.haloInner) this.haloInner.visible = shadowOn;
    if (this.haloEmblem) this.haloEmblem.visible = shadowOn;
    if (this.godRaysGroup) this.godRaysGroup.visible = shadowOn;
    this.scene.environmentIntensity = q === 'low' ? STAGE_ENV_INTENSITY_LOW : STAGE_ENV_INTENSITY;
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

    if (!this.dragging) {
      if (this.resettingOrbit) {
        const kReset = 1 - Math.exp(-dt * 9);
        this.userYaw += (0 - this.userYaw) * kReset;
        if (Math.abs(this.userYaw) < 0.002) {
          this.userYaw = 0;
          this.resettingOrbit = false;
        }
      } else if (Math.abs(this.userYawVel) > 0.002) {
        this.userYaw += this.userYawVel * dt;
        this.userYawVel *= Math.exp(-dt * 6);
      } else {
        this.userYawVel = 0;
      }
    }

    if (rig) {
      rig.update(dt, IDLE_CLIP());
      rig.group.rotation.y = -THREE.MathUtils.degToRad(content.pose.yawDeg) + this.userYaw;
      const breathe = 0.5 + 0.5 * Math.sin(this.t * 1.45);
      rig.setEnergyBoost(Math.min(1, content.pose.energy + 0.06 * breathe + 0.26 * p));
    }

    // 轮廓光 / 语义色点光 / 地面能量缝 / 体积光束 / 星轨符阵：切换时增亮，随后回落
    const k = 1 - Math.exp(-dt * 7);
    this.rim.color.lerp(this.rimTarget, k);
    this.accent.color.lerp(this.accentTarget, k);
    this.underLight.color.lerp(this.accentTarget, k);
    this.seamMat.color.lerp(this.accentTarget, k);
    this.pulseMat.color.lerp(this.accentTarget, k);
    this.beamMatInner.color.lerp(this.accentTarget, k);
    this.haloInnerMat.color.lerp(this.accentTarget, k);
    this.haloEmblemMat.color.lerp(this.accentTarget, k);
    this.rim.intensity = RIM_INTENSITY * (1 + 0.7 * p) * (1 + 0.04 * Math.sin(this.t * 0.9));
    this.accent.intensity = ACCENT_INTENSITY * (1 + 0.85 * p) * (0.92 + 0.08 * Math.sin(this.t * 1.3));
    this.underLight.intensity = UNDER_INTENSITY * (1 + 0.75 * p) * (0.9 + 0.1 * Math.sin(this.t * 1.6));
    this.stripsMat.opacity = 0.5 + 0.08 * Math.sin(this.t * 0.85) + 0.24 * p;
    this.seamMat.opacity = 0.3 + 0.08 * Math.sin(this.t * 1.4) + 0.32 * p;
    this.pulseMat.opacity = 0.45 * p;
    this.pulseRing.scale.setScalar(1 + 0.08 * (1 - p));
    this.fill.intensity = FILL_INTENSITY * (0.94 + 0.06 * Math.sin(this.t * 0.7));
    this.beamMatOuter.opacity = 0.055 + 0.01 * Math.sin(this.t * 0.8) + 0.035 * p;
    this.beamMatInner.opacity = 0.065 + 0.012 * Math.sin(this.t * 1.1) + 0.045 * p;
    if (!reduced) {
      this.runeRingOuter.rotation.z += dt * (0.14 + 0.55 * p);
      this.runeRingInner.rotation.z -= dt * (0.22 + 0.8 * p);
      this.haloOuter.rotation.z += dt * (0.09 + 0.35 * p);
      this.haloInner.rotation.z -= dt * (0.15 + 0.5 * p);
      if (this.armillaryOuter) {
        this.armillaryOuter.rotation.z += dt * (0.045 + 0.22 * p);
        this.armillaryOuter.rotation.y = -0.24 + Math.sin(this.t * 0.25) * 0.04;
      }
      if (this.armillaryInner) {
        this.armillaryInner.rotation.z -= dt * (0.075 + 0.34 * p);
        this.armillaryInner.rotation.y = 0.35 + Math.cos(this.t * 0.31) * 0.05;
      }
    }
    this.runeRingOuterMat.opacity = 0.38 + 0.08 * Math.sin(this.t * 1.2) + 0.32 * p;
    this.runeRingInnerMat.opacity = 0.42 + 0.08 * Math.cos(this.t * 1.5) + 0.34 * p;
    this.haloOuterMat.opacity = 0.26 + 0.05 * Math.sin(this.t * 1.1) + 0.22 * p;
    this.haloInnerMat.opacity = 0.22 + 0.05 * Math.cos(this.t * 1.4) + 0.24 * p;
    this.haloEmblemMat.opacity = 0.28 + 0.06 * Math.sin(this.t * 1.4) + 0.32 * p;
    this.haloEmblem.scale.setScalar(1 + 0.025 * Math.sin(this.t * 1.4) + 0.1 * p);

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
    this.userYaw = 0;
    this.userYawVel = 0;
    this.dragging = false;
    this.resettingOrbit = false;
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
    this.rimTarget.copy(this.rimBase).lerp(this.accentTarget, 0.42);
    const tex = this.getEmblemTexture(c.id);
    if (this.haloEmblemMat && this.haloEmblemMat.map !== tex) {
      this.haloEmblemMat.map = tex;
      this.haloEmblemMat.needsUpdate = true;
    }
    if (instant) {
      this.rim.color.copy(this.rimTarget);
      this.accent.color.copy(this.accentTarget);
      this.underLight.color.copy(this.accentTarget);
      this.seamMat.color.copy(this.accentTarget);
      this.pulseMat.color.copy(this.accentTarget);
      this.beamMatInner.color.copy(this.accentTarget);
      this.haloInnerMat.color.copy(this.accentTarget);
      this.haloEmblemMat.color.copy(this.accentTarget);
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
      // lookAt 点位于机甲腰高（0.5H）并投影在 targetY；让机甲中心略低于舞台中心（保持原构图）
      targetY = yc + 0.16 * f;
    } else {
      // 桌面：英雄仰拍比例 69–74vh，兼顾巨物压迫感与重装头盔完整露出
      const sm = THREE.MathUtils.smoothstep(aspect, 1.25, 1.72);
      f = 0.69 + 0.05 * sm;
      const yc = 0.89 - f * 0.5;
      targetX = aspect < 1.5 ? 0.66 : 0.67;
      targetY = yc;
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
      camY: compact ? H * 0.42 : H * 0.34,
      lookY: H * 0.53,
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
    // 压暗环境底光：把暗部留给金属切面反差
    this.hemi = new THREE.HemisphereLight(0x7c98cc, 0x101420, 0.26);
    s.add(this.hemi);

    // 主光：移至侧前方低角度，避免头顶正上方形成廉价塑料高光
    const key = new THREE.DirectionalLight(0xf0f6ff, KEY_INTENSITY);
    key.position.set(-7.2, 5.2, 6.0);
    key.target.position.set(0, 1.35, 0);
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

    // 轮廓光：右后上方刀刻强逆光，随机甲语义色偏移
    const rim = new THREE.DirectionalLight(RIM_BASE, RIM_INTENSITY);
    rim.position.set(5.4, 5.2, -6.2);
    rim.target.position.set(0, 1.45, 0);
    s.add(rim, rim.target);
    this.rim = rim;

    // 鎏金暖补光：左前下方勾勒下甲厚度
    const fill = new THREE.DirectionalLight(0xeab554, FILL_INTENSITY);
    fill.position.set(-5.0, 0.75, 4.8);
    fill.target.position.set(0, 1.1, 0);
    s.add(fill, fill.target);
    this.fill = fill;

    // 机甲语义色侧点光
    const accent = new THREE.PointLight(0xff9ade, ACCENT_INTENSITY, 10, 2);
    accent.position.set(2.0, 1.25, 1.6);
    s.add(accent);
    this.accent = accent;

    // 地台前方仰打补光：照亮重甲下颌、胸甲底面与巨足，放大压迫感
    const under = new THREE.PointLight(0x3de8ff, UNDER_INTENSITY, 7.5, 2);
    under.position.set(0, 0.35, 1.6);
    s.add(under);
    this.underLight = under;

    // 左侧机库建筑氛围补光：让左半边背景透过半透明面板呈现冷青建筑纵深，告别死黑
    const leftHangarLight = new THREE.PointLight(0x1f6b8a, 1.8, 12, 2);
    leftHangarLight.position.set(-3.8, 2.6, -1.8);
    s.add(leftHangarLight);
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
    const aoMat = this.reg(new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, opacity: 0.78, depthWrite: false }));
    const ao = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(H * 1.5, H * 1.22)), aoMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = TOP_Y + 0.004;
    ao.renderOrder = 1;
    g.add(ao);

    // 赛博神话旋转星轨符阵双环（鎏金外环 + 太虚青内环）
    const runeOuterTex = this.makeRuneRingTexture(false);
    const runeInnerTex = this.makeRuneRingTexture(true);
    if (runeOuterTex) this.reg(runeOuterTex);
    if (runeInnerTex) this.reg(runeInnerTex);
    this.runeRingOuterMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0xeab554, map: runeOuterTex, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.runeRingOuter = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(PLAT_R * 2.08, PLAT_R * 2.08)), this.runeRingOuterMat);
    this.runeRingOuter.rotation.x = -Math.PI / 2;
    this.runeRingOuter.position.y = TOP_Y + 0.008;
    this.runeRingOuter.renderOrder = 3;
    g.add(this.runeRingOuter);

    this.runeRingInnerMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0x3de8ff, map: runeInnerTex, transparent: true, opacity: 0.46,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.runeRingInner = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(PLAT_R * 1.66, PLAT_R * 1.66)), this.runeRingInnerMat);
    this.runeRingInner.rotation.x = -Math.PI / 2;
    this.runeRingInner.position.y = TOP_Y + 0.009;
    this.runeRingInner.renderOrder = 3;
    g.add(this.runeRingInner);

    // 双层高空体积聚光锥（置于机甲后方远端作大气背光，避免头顶罩出白斑）
    const beamTex = this.makeBeamTexture();
    if (beamTex) this.reg(beamTex);
    this.beamGroup = new THREE.Group();
    this.beamMatOuter = this.reg(new THREE.MeshBasicMaterial({
      color: 0x3de8ff, map: beamTex, transparent: true, opacity: 0.055,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.beamMatInner = this.reg(new THREE.MeshBasicMaterial({
      color: 0xeab554, map: beamTex, transparent: true, opacity: 0.065,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const beamH = H * 3.1;
    const outerCone = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(PLAT_R * 0.36, PLAT_R * 0.92, beamH, 24, 1, true)), this.beamMatOuter);
    outerCone.position.y = TOP_Y + beamH * 0.5;
    outerCone.renderOrder = 4;
    const innerCone = new THREE.Mesh(this.reg(new THREE.CylinderGeometry(PLAT_R * 0.2, PLAT_R * 0.58, beamH * 0.95, 24, 1, true)), this.beamMatInner);
    innerCone.position.y = TOP_Y + beamH * 0.475;
    innerCone.renderOrder = 4;
    this.beamGroup.add(outerCone, innerCone);
    this.beamGroup.position.set(0, 0, -3.4);
    this.beamGroup.rotation.x = 0.14;
    this.beamGroup.visible = this.quality !== 'low';
    g.add(this.beamGroup);

    // 机甲背后大型「天枢玄铁神环」构图锚点（玄铁厚重金属圆环 + 反向旋转星轨光环）
    this.haloGroup = new THREE.Group();
    this.haloGroup.position.set(0, TOP_Y + H * 0.58, -2.55);
    const haloFrameMat = this.reg(new THREE.MeshStandardMaterial({
      color: 0x141a26, metalness: 0.88, roughness: 0.38,
    }));
    const haloFrame = new THREE.Mesh(this.reg(new THREE.TorusGeometry(H * 0.86, 0.065, 10, 48)), haloFrameMat);
    this.haloOuterMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0xeab554, map: runeOuterTex, transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.haloOuter = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(H * 1.62, H * 1.62)), this.haloOuterMat);
    this.haloOuter.position.z = 0.04;
    this.haloOuter.renderOrder = 2;
    this.haloInnerMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0x3de8ff, map: runeInnerTex, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.haloInner = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(H * 1.32, H * 1.32)), this.haloInnerMat);
    this.haloInner.position.z = 0.06;
    this.haloInner.renderOrder = 2;
    this.haloEmblemMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0xeab554, map: this.getEmblemTexture(titleMechAt(0).id), transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.haloEmblem = new THREE.Mesh(this.reg(new THREE.PlaneGeometry(H * 0.96, H * 0.96)), this.haloEmblemMat);
    this.haloEmblem.position.z = 0.08;
    this.haloEmblem.renderOrder = 2;
    this.haloOuter.visible = this.quality !== 'low';
    this.haloInner.visible = this.quality !== 'low';
    this.haloEmblem.visible = this.quality !== 'low';
    this.haloGroup.add(haloFrame, this.haloOuter, this.haloInner, this.haloEmblem);
    g.add(this.haloGroup);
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
    // 左翼纵深建筑光带（冷青与鎏金竖柱灯，让主页左半边透出机库景深）
    this.boxMesh(detail, 0.09 * H, 4.4 * H, 0.06 * H, cyanGlow, -3.4 * H, 2.2 * H, -8.8 * H);
    this.boxMesh(detail, 0.08 * H, 3.8 * H, 0.06 * H, amberGlow, -5.0 * H, 1.9 * H, -7.2 * H);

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

    // ===== 天枢巨构：双轴旋转星穹浑仪巨环 =====
    const armillaryHub = new THREE.Group();
    armillaryHub.position.set(0.2 * H, 1.85 * H, -5.8 * H);
    far.add(armillaryHub);

    const bronzeRimMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x6f5327, metalness: 0.86, roughness: 0.34 }));
    const darkTitaniumMat = this.reg(new THREE.MeshStandardMaterial({ color: 0x161f2e, metalness: 0.88, roughness: 0.36 }));

    this.armillaryOuter = new THREE.Group();
    this.armillaryOuter.rotation.set(0.32, -0.24, 0);
    const outerBand = new THREE.Mesh(this.reg(new THREE.TorusGeometry(3.4 * H, 0.085 * H, 10, 64)), darkTitaniumMat);
    const outerGoldTrim = new THREE.Mesh(this.reg(new THREE.TorusGeometry(3.22 * H, 0.024 * H, 8, 64)), bronzeRimMat);
    this.armillaryOuter.add(outerBand, outerGoldTrim);
    const nodeGeo = this.reg(new THREE.BoxGeometry(0.11 * H, 0.24 * H, 0.14 * H));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const beacon = new THREE.Mesh(nodeGeo, i % 2 === 0 ? cyanGlow : amberGlow);
      beacon.position.set(Math.cos(a) * 3.4 * H, Math.sin(a) * 3.4 * H, 0);
      beacon.rotation.z = a;
      this.armillaryOuter.add(beacon);
    }
    armillaryHub.add(this.armillaryOuter);

    this.armillaryInner = new THREE.Group();
    this.armillaryInner.rotation.set(-0.48, 0.35, 0);
    const innerBand = new THREE.Mesh(this.reg(new THREE.TorusGeometry(2.55 * H, 0.055 * H, 8, 56)), bronzeRimMat);
    this.armillaryInner.add(innerBand);
    const spireGeo = this.reg(new THREE.ConeGeometry(0.06 * H, 0.42 * H, 4));
    const beadGeo = this.reg(new THREE.OctahedronGeometry(0.075 * H, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const spire = new THREE.Mesh(spireGeo, bronzeRimMat);
      spire.position.set(Math.cos(a) * 2.34 * H, Math.sin(a) * 2.34 * H, 0);
      spire.rotation.z = a + Math.PI / 2;
      const bead = new THREE.Mesh(beadGeo, cyanGlow);
      bead.position.set(Math.cos(a) * 2.55 * H, Math.sin(a) * 2.55 * H, 0.06 * H);
      this.armillaryInner.add(spire, bead);
    }
    armillaryHub.add(this.armillaryInner);

    // ===== 机库穹顶桁架拱肋（3 跨纵深大尺度空间架构） =====
    for (const az of [-3.8 * H, -6.4 * H, -9.0 * H]) {
      // 左右斜撑重型钢柱
      const colL = this.boxMesh(far, 0.38 * H, 6.4 * H, 0.42 * H, frameMat, -5.8 * H, 2.7 * H, az);
      colL.rotation.z = -0.14;
      const colR = this.boxMesh(far, 0.38 * H, 6.4 * H, 0.42 * H, frameMat, 6.2 * H, 2.7 * H, az);
      colR.rotation.z = 0.14;
      // 顶部横跨主桁架梁 + 青金轮廓指示条
      this.boxMesh(far, 11.4 * H, 0.36 * H, 0.48 * H, steelMat, 0.2 * H, 5.0 * H, az);
      this.boxMesh(detail, 8.8 * H, 0.04 * H, 0.05 * H, cyanGlow, 0.2 * H, 4.78 * H, az + 0.24 * H);
      this.boxMesh(detail, 0.05 * H, 3.2 * H, 0.05 * H, amberGlow, -5.42 * H, 2.8 * H, az + 0.22 * H);
      this.boxMesh(detail, 0.05 * H, 3.2 * H, 0.05 * H, amberGlow, 5.82 * H, 2.8 * H, az + 0.22 * H);
    }

    // ===== 整备台双侧重型液压固定龙门柱（置于转盘后方安全边距，绝不挡旋转） =====
    for (const side of [-1, 1]) {
      const gx = side * 1.68 * H;
      const gz = -1.65 * H;
      this.boxMesh(far, 0.26 * H, 2.9 * H, 0.32 * H, steelMat, gx, 1.15 * H, gz);
      const arm = this.boxMesh(far, 0.46 * H, 0.16 * H, 0.2 * H, darkTitaniumMat, gx - side * 0.22 * H, 2.0 * H, gz + 0.12 * H);
      arm.rotation.z = side * 0.36;
      this.boxMesh(detail, 0.06 * H, 0.14 * H, 0.06 * H, amberGlow, gx - side * 0.12 * H, 2.55 * H, gz + 0.16 * H);
      this.boxMesh(detail, 0.04 * H, 1.5 * H, 0.04 * H, cyanGlow, gx - side * 0.12 * H, 1.1 * H, gz + 0.17 * H);
    }

    // ===== 高空斜射天窗体积光柱（左侧背景大纵深丁达尔光束） =====
    this.godRaysGroup = new THREE.Group();
    const rayTex = this.makeBeamTexture();
    if (rayTex) this.reg(rayTex);
    const rayCyanMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0x3de8ff, map: rayTex, transparent: true, opacity: 0.045,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const rayAmberMat = this.reg(new THREE.MeshBasicMaterial({
      color: 0xeab554, map: rayTex, transparent: true, opacity: 0.036,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const rayGeo = this.reg(new THREE.PlaneGeometry(2.4 * H, 7.6 * H));
    const ray1 = new THREE.Mesh(rayGeo, rayCyanMat);
    ray1.position.set(-2.8 * H, 2.8 * H, -5.2 * H);
    ray1.rotation.z = -0.34;
    const ray2 = new THREE.Mesh(rayGeo, rayAmberMat);
    ray2.position.set(-0.9 * H, 2.9 * H, -5.6 * H);
    ray2.rotation.z = -0.34;
    this.godRaysGroup.add(ray1, ray2);
    this.godRaysGroup.visible = this.quality !== 'low';
    far.add(this.godRaysGroup);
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

  private makeBeamTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 16, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeRuneRingTexture(inner: boolean): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const sz = 512;
    const cx = sz / 2;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    if (!inner) {
      // 12 节度星轨外环 + 刻度短齿 + 四向菱形阵标
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cx, 232, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cx, 212, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r0 = i % 4 === 0 ? 202 : 220;
        const r1 = 232;
        ctx.lineWidth = i % 4 === 0 ? 3.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1);
        ctx.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 222, cx + Math.sin(a) * 222);
        ctx.rotate(a + Math.PI / 4);
        ctx.fillRect(-7, -7, 14, 14);
        ctx.restore();
      }
    } else {
      // 八卦八段断续光环 + 内切八角星轨
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2 + 0.08;
        const a1 = ((i + 1) / 8) * Math.PI * 2 - 0.08;
        ctx.beginPath(); ctx.arc(cx, cx, 224, a0, a1); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cx, 198, a0 + 0.05, a1 - 0.05); ctx.stroke();
      }
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const px = cx + Math.cos(a) * 210;
        const py = cx + Math.sin(a) * 210;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private getEmblemTexture(mechId: string): THREE.CanvasTexture | null {
    if (this.emblemTexCache.has(mechId)) return this.emblemTexCache.get(mechId) ?? null;
    const tex = this.makeMechEmblemTexture(mechId);
    if (tex) this.reg(tex);
    this.emblemTexCache.set(mechId, tex);
    return tex;
  }

  private makeMechEmblemTexture(mechId: string): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const sz = 512;
    const cx = sz / 2;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawPoly = (pts: [number, number][], close = true, fill = false) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      if (close) ctx.closePath();
      if (fill) ctx.fill(); else ctx.stroke();
    };

    switch (mechId) {
      case 'blade': {
        // 赤刃：双交叉斩月弧刃 + 中心剑脊与菱形火印
        ctx.lineWidth = 10;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + s * 135, cx - 140);
          ctx.quadraticCurveTo(cx + s * 18, cx - 10, cx - s * 125, cx + 145);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx + s * 135, cx - 140);
          ctx.quadraticCurveTo(cx + s * 62, cx - 22, cx - s * 88, cx + 120);
          ctx.stroke();
        }
        ctx.lineWidth = 7;
        drawPoly([[cx, cx - 170], [cx + 22, cx - 50], [cx, cx + 170], [cx - 22, cx - 50]]);
        drawPoly([[cx, cx - 32], [cx + 28, cx], [cx, cx + 32], [cx - 28, cx]], true, true);
        break;
      }
      case 'cannon': {
        // 雷炮：六边形电磁聚能核心 + 三向雷电锯齿 + 瞄准外弧
        ctx.lineWidth = 8;
        const hex: [number, number][] = [];
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 - Math.PI / 6;
          hex.push([cx + Math.cos(a) * 116, cx + Math.sin(a) * 116]);
        }
        drawPoly(hex);
        ctx.lineWidth = 5;
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
          ctx.save();
          ctx.translate(cx, cx);
          ctx.rotate(a);
          drawPoly([[0, -42], [18, -88], [-12, -104], [14, -158]], false);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(cx, cx, 162, a - 0.36, a + 0.36);
          ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(cx, cx, 32, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'tank': {
        // 铁壁：八角重盾徽章 + 回字城垣壁垒纹
        ctx.lineWidth = 10;
        drawPoly([
          [cx - 118, cx - 132], [cx + 118, cx - 132],
          [cx + 148, cx - 64], [cx + 132, cx + 68],
          [cx, cx + 170], [cx - 132, cx + 68], [cx - 148, cx - 64],
        ]);
        ctx.lineWidth = 6;
        drawPoly([
          [cx - 78, cx - 92], [cx + 78, cx - 92],
          [cx + 96, cx - 44], [cx + 84, cx + 44],
          [cx, cx + 116], [cx - 84, cx + 44], [cx - 96, cx - 44],
        ]);
        ctx.strokeRect(cx - 38, cx - 46, 76, 76);
        ctx.fillRect(cx - 14, cx - 22, 28, 28);
        break;
      }
      case 'dash': {
        // 疾影：三段对称疾风羽翼 + 中央破空闪电棱
        ctx.lineWidth = 8;
        for (const s of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            const y = cx - 80 + i * 54;
            const len = 158 - i * 26;
            drawPoly([[cx + s * 28, y + 18], [cx + s * len, y - 46], [cx + s * (len - 34), y + 4]]);
          }
        }
        drawPoly([[cx + 18, cx - 155], [cx - 32, cx - 8], [cx + 12, cx - 8], [cx - 22, cx + 155], [cx + 36, cx + 8], [cx - 8, cx + 8]], true, true);
        break;
      }
      case 'falcon': {
        // 猎隼：展翅锐角猎鹰双翼 + 中心精密十字鹰眼准星
        ctx.lineWidth = 8;
        for (const s of [-1, 1]) {
          drawPoly([[cx + s * 26, cx + 14], [cx + s * 172, cx - 108], [cx + s * 126, cx + 18], [cx + s * 150, cx + 68], [cx + s * 54, cx + 42]]);
        }
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(cx, cx, 78, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cx, 26, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * 38, cx + Math.sin(a) * 38);
          ctx.lineTo(cx + Math.cos(a) * 120, cx + Math.sin(a) * 120);
          ctx.stroke();
        }
        break;
      }
      case 'anvil': {
        // 炽砧：战锤交叉铁砧剪影 + 底部放射烈焰纹
        ctx.lineWidth = 9;
        drawPoly([[cx - 110, cx - 122], [cx + 110, cx - 122], [cx + 126, cx - 58], [cx - 126, cx - 58]], true, true);
        ctx.fillRect(cx - 18, cx - 58, 36, 150);
        drawPoly([[cx - 134, cx + 40], [cx + 134, cx + 40], [cx + 92, cx + 112], [cx - 92, cx + 112]]);
        ctx.lineWidth = 6;
        for (let i = -2; i <= 2; i++) {
          drawPoly([[cx + i * 38, cx + 132], [cx + i * 48, cx + 168]], false);
        }
        break;
      }
      case 'wolf':
      default: {
        // 荒狼：弯月狩猎环 + 三道斜切利爪裂痕
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(cx - 10, cx, 140, 0.45, Math.PI * 1.55);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 22, cx, 114, 0.55, Math.PI * 1.45);
        ctx.stroke();
        for (let i = -1; i <= 1; i++) {
          const ox = i * 46;
          const oy = i * 24;
          drawPoly([
            [cx - 110 + ox, cx - 120 + oy],
            [cx + 118 + ox, cx + 102 + oy],
            [cx + 100 + ox, cx + 118 + oy],
            [cx - 128 + ox, cx - 102 + oy],
          ], true, true);
        }
        break;
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ---------------- 机甲：四台只保留一台可见，按包围盒高度归一化并落位展台 ----------------
  private buildSingleRig(i: number): MechRig {
    const c = this.contents[i];
    const rig = new MechRig(MECHS[c.id], true);
    rig.setTeam(0);
    // 标题页展示不画阵营描边（白青色粗边），同时压低 Fresnel 轮廓光避免白甲过曝
    rig.setOutlineVisible(false);
    rig.setRimScale(STAGE_RIM_SCALE);
    rig.setHotGlowBlend(STAGE_HOT_GLOW_BLEND);
    rig.setEnergyBoost(c.pose.energy);
    rig.group.updateMatrixWorld(true);
    const hull = rig.group.getObjectByName('mech') ?? rig.group;
    const box = new THREE.Box3().setFromObject(hull);
    const rawH = Math.max(0.4, box.max.y - box.min.y);
    const sc = H / rawH;
    rig.group.scale.setScalar(sc);
    rig.group.position.set(0, TOP_Y - box.min.y * sc, 0);
    rig.group.rotation.y = -THREE.MathUtils.degToRad(c.pose.yawDeg); // 朝左侧文案微转 8–18°
    rig.group.visible = i === this.displayIdx;
    this.scene.add(rig.group);
    return rig;
  }

  /** Upgrade a procedural placeholder rig in-place once its GLB finishes lazy-loading. */
  refreshMechRig(id: string): void {
    const idx = this.contents.findIndex((c) => c.id === id);
    if (idx < 0 || idx >= this.rigs.length) return;
    const old = this.rigs[idx];
    old.dispose();
    old.group.removeFromParent();
    this.rigs[idx] = this.buildSingleRig(idx);
  }

  private buildRigs(): void {
    this.displayIdx = 0;
    for (let i = 0; i < this.contents.length; i++) {
      this.rigs.push(this.buildSingleRig(i));
    }
  }
}
