import './style.css';
import './art/ui/pixel-theme.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MECHS, MAPS, DIFFS, MECH_ORDER, MAP_ORDER, type MechId, type MapId, type Difficulty } from './config';
import { Battle, type BattleHooks, type BattleMode, type BattleResult, type RoundInfo, type RoundStartInfo } from './battle';
import { MechRig, type RigAnim } from './models';
import { InputManager, emptyInput, type InputState } from './input';
import { audio } from './audio';
import { UI, type AppSettings, type Quality, type ResultRow } from './ui';
import { BattleCameraRig } from './camera/BattleCameraRig';
import { BODY_CENTER, MECH_MOBILITY } from './physics/VerticalMovement';
import { NetSession, type NetRole, SIGNALS, signalLabel } from './net';
import { Menus, esc as escHtml } from './Menus';
import { meta, MetaStore, TITLES, PLATES, type MatchRewards } from './meta/Store';
import { saveReplay, getReplayEntry, validateReplayData } from './meta/Replays';
import { PerfMonitor } from './perf/PerfMonitor';
import { storage } from './io/Storage';
import { focusTrap } from './ui/core/FocusTrap';
import { trackAnalytic, trackMatchResult } from './sim/Analytics';
import { DEFAULT_RULE, normalizeRule, isDefaultRule, ruleLabel, encodeRuleCode, decodeRuleCode, type BattleRule } from './sim/Rules';
import { PVE_RISKS } from './pve/Pve';
import { TRIALS } from './training/Training';
import type { ShareCardData } from './meta/ShareCard';
import type { CustomMapData } from './editor/CustomMap';
import type { ReplayData } from './meta/Replays';
import { artDirector, setArtQuality } from './art/ArtDirector';
import { getBiomePost, type BiomePostConfig } from './art/post/GradePresets';
import { applyBiomeLighting, fitShadowToBounds } from './art/lighting/BiomeLighting';
import { createBiomeEnvTexture, BIOME_ENV_INTENSITY } from './art/lighting/BiomeEnv';
import { PetalSystem } from './art/particles/PetalSystem';
import type { GradePreset } from './art/types';
import { bootDone, bootFont, bootPaint, bootReveal } from './boot';

// ============================================================
// DOM
// ============================================================
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const fontReady = bootFont();

// ============================================================
// Renderer
// ============================================================
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// image-based reflections for stylized PBR metal armor / wet floors / energy materials
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();
bootDone('renderer');
await bootPaint();

// ============================================================
// Post-processing
// ============================================================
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
      // per-biome grade: saturation, contrast, split toning (shadow/highlight tint)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      col = mix(col, col * uShadow, (1.0 - smoothstep(0.0, 0.5, luma)) * 0.65);
      col = mix(col, col * uHighlight, smoothstep(0.5, 1.0, luma) * 0.6);
      float vig = smoothstep(1.02, 0.24, r2 * 1.85);
      col *= mix(1.0, vig, uVig * 1.15);
      // pixel scan layer + grain apply to the 3D canvas only (HUD is DOM, unaffected)
      float scan = 0.5 + 0.5 * sin(gl_FragCoord.y * 1.5708);
      col *= 1.0 - uScan * scan;
      float g = fract(sin(dot(uv * vec2(12.9898, 78.233) + uTime * 0.7, vec2(1.0, 0.0))) * 43758.5453);
      col += (g - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

const MENU_GRADE: GradePreset = {
  saturation: 1.07, contrast: 1.0,
  shadowTint: [0.97, 0.985, 1.03], highlightTint: [1.03, 1.0, 0.97],
  vignette: 0.34, grain: 0.02, scanline: 0.022, aberration: 0.0042,
  bloomStrength: 0.42, bloomRadius: 0.5, bloomThreshold: 0.85, exposure: 1.0,
};
const MENU_POST: BiomePostConfig = {
  exposure: 1.0,
  bloom: { threshold: 0.85, strength: 0.42, radius: 0.5 },
  grade: MENU_GRADE,
};
let curGrade: GradePreset = MENU_GRADE;
let curPost: BiomePostConfig = MENU_POST;

function refreshPostParams(): void {
  if (bloomPass) {
    bloomPass.strength = curPost.bloom.strength;
    bloomPass.radius = curPost.bloom.radius;
    bloomPass.threshold = curPost.bloom.threshold;
  }
  if (gradePass) {
    const u = gradePass.uniforms;
    u.uSat.value = curGrade.saturation;
    u.uContrast.value = curGrade.contrast;
    u.uShadow.value.set(curGrade.shadowTint[0], curGrade.shadowTint[1], curGrade.shadowTint[2]);
    u.uHighlight.value.set(curGrade.highlightTint[0], curGrade.highlightTint[1], curGrade.highlightTint[2]);
    u.uVig.value = curGrade.vignette;
    u.uGrain.value = curGrade.grain;
    u.uScan.value = curGrade.scanline;
    u.uAberr.value = curGrade.aberration + aberrPulse;
  }
  renderer.toneMappingExposure = curPost.exposure;
}

function setBiomePost(mapId: MapId | null): void {
  aberrPulse = 0;
  curPost = mapId ? getBiomePost(mapId, quality) : MENU_POST;
  curGrade = curPost.grade;
  refreshPostParams();
}

let quality: Quality = 'high';
let composer: EffectComposer | null = null;
let renderPass: RenderPass | null = null;
let bloomPass: UnrealBloomPass | null = null;
let gradePass: ShaderPass | null = null;
let activeScene: THREE.Scene;
let activeCamera: THREE.Camera;

function qualityDpr(q: Quality): number {
  const dpr = window.devicePixelRatio || 1;
  return q === 'low' ? Math.min(dpr, 1) : q === 'mid' ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
}

let battleKey: THREE.DirectionalLight | null = null;

function buildPost(q: Quality): void {
  quality = q;
  const dpr = qualityDpr(q);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = q !== 'low';
  setArtQuality(q);
  menu?.setQuality(q);
  battle?.setFxQuality(q);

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

  if (composer) { composer.dispose(); composer = null; }
  renderPass = null; bloomPass = null; gradePass = null;
  if (q === 'low') { refreshPostParams(); return; }
  const w = window.innerWidth, h = window.innerHeight;
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  renderPass = new RenderPass(activeScene ?? new THREE.Scene(), activeCamera ?? new THREE.PerspectiveCamera());
  composer.addPass(renderPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), q === 'high' ? 0.42 : 0.3, q === 'high' ? 0.5 : 0.45, 0.85);
  composer.addPass(bloomPass);
  gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);
  composer.addPass(new OutputPass());
  refreshPostParams();
}

// ============================================================
// Menu 3D backdrop
// ============================================================
class MenuBackdrop {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  private rigs: MechRig[] = [];
  private t = 0;
  private sel = -1;
  private dust: THREE.Points;
  private petals: PetalSystem | null = null;
  private halo: THREE.Mesh | null = null;
  private camPos = new THREE.Vector3(0, 4.2, 17.1);
  private camLook = new THREE.Vector3(0, 1.55, -0.3);
  private focusK = 0;

  constructor(aspect: number) {
    const s = this.scene;
    s.background = new THREE.Color(0x05070c);
    s.fog = new THREE.FogExp2(0x05070c, 0.03);
    s.environment = envTex;
    s.environmentIntensity = 0.55;
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 140);
    this.camera.position.set(0, 4.3, 15.5);

    s.add(new THREE.HemisphereLight(0x8fa6ff, 0x1a0d0a, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(5, 10, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -6;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 32;
    key.shadow.bias = -0.0006;
    s.add(key);
    const amber = new THREE.PointLight(0xff7a2a, 110, 30, 1.6);
    amber.position.set(-7, 3.4, 5);
    s.add(amber);
    const cyan = new THREE.PointLight(0x3fb8ff, 110, 30, 1.6);
    cyan.position.set(7, 3.4, 5);
    s.add(cyan);

    const plat = new THREE.Mesh(
      new THREE.CylinderGeometry(6.6, 7.2, 0.5, 64),
      new THREE.MeshStandardMaterial({ color: 0x141a26, metalness: 0.85, roughness: 0.36 }),
    );
    plat.position.y = -0.25;
    plat.receiveShadow = true;
    s.add(plat);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.82, 0.05, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xff8a3d }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.03;
    s.add(ring);
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(5.1, 0.032, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x49c8ff }),
    );
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.03;
    s.add(ring2);
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.6, 0.24, 40),
      new THREE.MeshStandardMaterial({ color: 0x1b2333, metalness: 0.8, roughness: 0.4 }),
    );
    pedestal.position.y = 0.02;
    pedestal.receiveShadow = true;
    s.add(pedestal);

    const grid = new THREE.GridHelper(90, 45, 0x28406a, 0x0f1a2c);
    grid.position.y = -0.5;
    const gm = grid.material as THREE.Material;
    gm.transparent = true;
    gm.opacity = 0.55;
    s.add(grid);

    for (let i = 0; i < MECH_ORDER.length; i++) {
      const def = MECHS[MECH_ORDER[i]];
      const rig = new MechRig(def, i < 2);
      const x = (i - 1.5) * 2.75;
      rig.group.position.set(x, 0, -0.3 - Math.abs(i - 1.5) * 0.42);
      rig.group.rotation.y = -x * 0.05;
      rig.setTeam(0);
      rig.setEnergyBoost(0.25);
      s.add(rig.group);
      this.rigs.push(rig);
    }

    // drifting dust particles
    const count = 260;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 7 + Math.random() * 26;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 14;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0x8fb4ff, size: 0.09, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    s.add(this.dust);

    // GPU pixel petals drifting through the hangar + selection halo under the focused mech
    const petals = new PetalSystem({ type: 'petal', count: 70, size: 0.27, area: { hw: 13, hd: 9, height: 9.5 } }, { color: 0xffbe8a, seed: 7 });
    petals.setOpacity(0.85);
    s.add(petals.group);
    this.petals = petals;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(1.28, 1.46, 40),
      new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.05;
    halo.visible = false;
    s.add(halo);
    this.halo = halo;
  }

  setSelected(i: number): void {
    this.sel = i;
  }

  setQuality(q: Quality): void {
    for (const rig of this.rigs) rig.setDetail(q);
  }

  update(dt: number): void {
    this.t += dt;
    const orbit = Math.sin(this.t * 0.12) * 0.34;
    const focused = this.sel >= 0 && this.sel < this.rigs.length;
    const fk = Math.min(1, dt * 3.2);
    this.focusK += ((focused ? 1 : 0) - this.focusK) * fk;
    const k = this.focusK;
    // title: wide orbit framing all four mechs; select: push in on the focused showcase mech
    const rig = focused ? this.rigs[this.sel] : null;
    const fx = rig ? rig.group.position.x * 0.82 : 0;
    const fz = rig ? rig.group.position.z - 0.25 : -0.3;
    const rad = 15.6 + (9.6 - 15.6) * k;
    const tx = Math.sin(orbit) * rad + fx * k;
    const tz = Math.cos(orbit) * rad + 1.5 + (3.4 - 1.5) * k;
    const ty = 4.2 + Math.sin(this.t * 0.23) * 0.3 + (2.35 - 4.2) * k;
    this.camPos.x += (tx - this.camPos.x) * Math.min(1, dt * 4.5);
    this.camPos.y += (ty - this.camPos.y) * Math.min(1, dt * 4.5);
    this.camPos.z += (tz - this.camPos.z) * Math.min(1, dt * 4.5);
    this.camera.position.copy(this.camPos);
    const lx = 0 + (fx * 0.96 - 0) * k;
    const lz = -0.3 + (fz + 0.3) * k;
    const ly = 1.55 + (1.32 - 1.55) * k;
    this.camLook.x += (lx - this.camLook.x) * Math.min(1, dt * 4.5);
    this.camLook.y += (ly - this.camLook.y) * Math.min(1, dt * 4.5);
    this.camLook.z += (lz - this.camLook.z) * Math.min(1, dt * 4.5);
    this.camera.lookAt(this.camLook);
    this.dust.rotation.y += dt * 0.02;
    if (this.petals) {
      const wx = Math.sin(this.t * 0.35) * 0.55 + 0.25;
      const wz = Math.cos(this.t * 0.27) * 0.3;
      this.petals.tick(this.t, dt, renderer.domElement.height, this.camera.fov, wx, wz);
    }
    if (this.halo) {
      const hi = this.sel >= 0 && this.sel < this.rigs.length ? this.sel : -1;
      if (hi >= 0) {
        const rig = this.rigs[hi];
        this.halo.visible = true;
        const k = Math.min(1, dt * 10);
        this.halo.position.x += (rig.group.position.x - this.halo.position.x) * k;
        this.halo.position.z += (rig.group.position.z - this.halo.position.z) * k;
        const hm = this.halo.material as THREE.MeshBasicMaterial;
        hm.opacity = 0.42 + 0.18 * Math.sin(this.t * 4.2);
        this.halo.scale.setScalar(1 + 0.04 * Math.sin(this.t * 3.1));
      } else {
        this.halo.visible = false;
      }
    }
    for (let i = 0; i < this.rigs.length; i++) {
      const rig = this.rigs[i];
      const sel = i === this.sel;
      const targetScale = sel ? 1.16 : 1.0;
      const s = rig.group.scale.x + (targetScale - rig.group.scale.x) * Math.min(1, dt * 8);
      rig.group.scale.setScalar(s);
      const anim: RigAnim = { clip: 'idle', stateT: 0, moveAmt: 0, speed: 0 };
      rig.update(dt, anim);
      if (sel) {
        rig.setFlash(0.1 + 0.05 * Math.sin(this.t * 5));
        rig.setEnergyBoost(0.45 + 0.2 * Math.sin(this.t * 4.2));
      } else {
        rig.setEnergyBoost(0.22);
      }
      rig.group.position.y = sel ? 0.04 + Math.sin(this.t * 2.2) * 0.05 : 0;
    }
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}

const menu = new MenuBackdrop(window.innerWidth / window.innerHeight);
bootDone('menu');

// ============================================================
// Battle scene
// ============================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070c);
const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 240);
camera.position.set(0, 14, 12);
camera.lookAt(0, 0.5, 0);
activeScene = menu.scene;
activeCamera = menu.camera;
await bootPaint();
const camRig = new BattleCameraRig(camera);

let battleLights: THREE.Object3D[] = [];
const biomeEnvs = new Map<MapId, THREE.Texture>();

function getBiomeEnv(mapId: MapId): THREE.Texture {
  let t = biomeEnvs.get(mapId);
  if (!t) {
    t = createBiomeEnvTexture(renderer, mapId);
    biomeEnvs.set(mapId, t);
  }
  return t;
}

function setupBattleEnv(mapId: MapId): void {
  for (const l of battleLights) l.removeFromParent();
  battleLights = [];
  const rig = applyBiomeLighting(scene, mapId, quality, getBiomeEnv(mapId), BIOME_ENV_INTENSITY[mapId] ?? 0.6);
  battleKey = rig.key;
  battleLights = rig.lights;
  setBiomePost(mapId);
}

function refitBattleShadow(): void {
  if (battle && battleKey) fitShadowToBounds(battleKey, battle.arena.bounds);
}

// ============================================================
// App state
// ============================================================
type AppState = 'title' | 'select' | 'map' | 'vs' | 'battle' | 'paused' | 'result' | 'records' | 'career' | 'editor';
let state: AppState = 'title';

interface BattleCfg {
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  mode: BattleMode;
  difficulty: Difficulty;
  /** best-of length: 3 standard, 5 for friend rooms */
  bestOf: number;
  rule?: BattleRule;
  hpMul?: number;
  seed?: number;
  record?: boolean;
  replay?: ReplayData;
  pveRisk?: number;
  guide?: boolean;
}
let battleCfg: BattleCfg | null = null;
let battle: Battle | null = null;
let selectMode: BattleMode = 'single';
let selStep = 0;
let selP1: MechId = 'blade';
let selP2: MechId = 'cannon';
let selDiff: Difficulty = 1;
let selMap: MapId = 'lava';
let hoverMech: MechId = 'blade';
/** Custom rule (workshop) being launched through the select flow. */
let pendingUgc: CustomMapData | null = null;
/** Share card payload of the last finished match. */
let lastShare: ShareCardData | null = null;
let trainPaused = false;
let trainPanelAcc = 0;
let replayClean = false;
let replayEndHandled = false;
let replayShotPending = false;
let replayUiAcc = 0;
let lastHintText = '';
let lastHintAt = -1e9;

/** Room rule selected by the host in the online modal. */
let netRule: BattleRule = { ...DEFAULT_RULE };
const NET_RULE_PRESETS: Record<string, BattleRule> = {
  default: { ...DEFAULT_RULE },
  casual: { dmgMul: 1.4, cdMul: 0.75, energyMul: 1.25, noHazard: false },
  hardcore: { dmgMul: 1.6, cdMul: 1, energyMul: 0.75, noHazard: false },
  arena: { dmgMul: 1, cdMul: 1, energyMul: 1, noHazard: true },
};

function newSeed(): number {
  return (((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
}

function selectSteps(): ('p1' | 'p2' | 'diff')[] {
  if (selectMode === 'single') return ['p1', 'p2', 'diff'];
  if (selectMode === 'training' || selectMode === 'pve' || selectMode === 'ugc') return ['p1'];
  return ['p1', 'p2'];
}
function stepTotal(): number {
  return selectSteps().length + 1;
}

/** BO format label for the select / map headers. */
function formatHint(): string {
  if (selectMode === 'guest') return '赛制由房主设定';
  if (selectMode === 'training') return '训练实验室 · 无对局压力 · 可随时退出';
  if (selectMode === 'pve') return '破阵试炼 · 无尽波次 · 清波三选一强化';
  if (selectMode === 'ugc') return pendingUgc ? `自定义规则 · ${pendingUgc.name} · BO${pendingUgc.bestOf}` : '自定义规则';
  const bo = selectMode === 'host' ? netBestOf : 3;
  return `BO${bo} · ${bo === 5 ? '五局三胜' : '三局两胜'} · 先取 ${(bo + 1) >> 1} 胜`;
}

let vsT = 0;
let prewarmSeq = 0;
let pendingEnterBattle = false;
let arenaLoadingEl: HTMLDivElement | null = null;

/** Full-screen veil shown while the arena's shader programs link in the background. */
function showArenaLoading(on: boolean, label = '正在载入竞技场…'): void {
  if (!arenaLoadingEl) {
    arenaLoadingEl = document.createElement('div');
    arenaLoadingEl.id = 'arena-loading';
    arenaLoadingEl.innerHTML = '<div class="al-spinner"></div><div class="al-label"></div>';
    document.body.appendChild(arenaLoadingEl);
  }
  if (on) {
    const l = arenaLoadingEl.querySelector('.al-label');
    if (l) l.textContent = label;
    arenaLoadingEl.classList.add('show');
  } else {
    arenaLoadingEl.classList.remove('show');
  }
}

/**
 * Link every material program of the battle scene in parallel (KHR_parallel_shader_compile).
 * Rendering the scene cold blocks the main thread for seconds while ANGLE compiles each
 * MeshStandardMaterial variant one by one; prewarming makes that wait non-blocking.
 */
function prewarmBattleScene(): Promise<void> {
  let p: Promise<unknown>;
  // Program cache keys embed the output color space and tone mapping, which depend on
  // whether a render target is bound. The battle renders through the composer's target
  // (linear, no tone mapping), so compile under the same target or the warm-up programs
  // are dead weight and the first real frame still compiles everything synchronously.
  const prevTarget = renderer.getRenderTarget();
  try {
    if (quality !== 'low' && composer) renderer.setRenderTarget(composer.renderTarget1);
    p = renderer.compileAsync(scene, camera);
  } catch {
    p = Promise.resolve();
  } finally {
    renderer.setRenderTarget(prevTarget);
  }
  const timeout = new Promise<void>((res) => { window.setTimeout(res, 8000); });
  return Promise.race([p.then(() => undefined, () => undefined), timeout]);
}
let countdown = 0;
let lastAnn = 0;
let clockTime = 0;
let aberrPulse = 0;
const empty = emptyInput();

function p2TagFor(mode: BattleMode): string {
  if (mode === 'single' || mode === 'ugc') return 'AI';
  if (mode === 'training') return '木桩';
  if (mode === 'pve') return '守阵';
  if (mode === 'guest') return 'P2 你';
  return 'P2';
}

// ============================================================
// Input helpers
// ============================================================
const input = new InputManager(canvas);
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function aimPlanePoint(ndcX: number, ndcY: number, planeY: number): [number, number] | null {
  ndc.set(ndcX, ndcY);
  raycaster.setFromCamera(ndc, camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  if (Math.abs(d.y) < 0.0001) return null;
  const t = (planeY - o.y) / d.y;
  if (t <= 0) return null;
  return [o.x + d.x * t, o.z + d.z * t];
}

function buildMouseInput(idx: number): InputState {
  const inp = emptyInput();
  const mv = input.p1Move();
  inp.mx = mv.x; inp.mz = mv.z;
  const b = input.p1Buttons();
  inp.basic = b.basic; inp.basicPress = b.basicPress; inp.guard = b.guard;
  inp.dash = b.dash; inp.q = b.q; inp.e = b.e; inp.r = b.r;
  inp.jump = b.jump; inp.jumpHeld = b.jumpHeld; inp.down = b.down;
  inp.quickFall = b.quickFall; inp.interact = b.interact; inp.overdrive = b.overdrive; inp.lockTarget = b.lockTarget;
  const f = battle?.fighters[idx];
  if (!f) return inp;
  const foe = battle?.fighters[1 - idx];
  const planeY = f.y + BODY_CENTER;
  let got = false;
  if (foe && foe.alive) {
    // soft lock: crosshair near the target's projected chest, or explicit lock toggle
    const [sx, sy] = projectToScreen(foe.x, foe.y + BODY_CENTER, foe.z);
    const cx = (sx / window.innerWidth) * 2 - 1;
    const cy = -((sy / window.innerHeight) * 2 - 1);
    const near = Math.hypot(cx - input.mouseNdcX, cy - input.mouseNdcY) < 0.34;
    if (b.lockTarget || near) {
      const lead = f.mech === 'cannon' ? 0.16 : 0.06;
      inp.aimX = foe.x + foe.vx * lead;
      inp.aimZ = foe.z + foe.vz * lead;
      inp.aimY = foe.y + BODY_CENTER;
      got = true;
    }
  }
  if (!got) {
    const ap = aimPlanePoint(input.mouseNdcX, input.mouseNdcY, planeY);
    if (ap) { inp.aimX = ap[0]; inp.aimZ = ap[1]; got = true; }
    inp.aimY = planeY;
  }
  if (!got) {
    inp.aimX = f.x + Math.sin(f.yaw) * 6;
    inp.aimZ = f.z + Math.cos(f.yaw) * 6;
  }
  return inp;
}

// ============================================================
// Battle camera
// ============================================================
function updateBattleCamera(dt: number): void {
  if (!battle) return;
  const a = battle.fighters[0], b = battle.fighters[1];
  camRig.update(dt, a, b, battle.arena.platforms);
}

const projV = new THREE.Vector3();
function projectToScreen(x: number, y: number, z: number): [number, number] {
  projV.set(x, y, z).project(camera);
  return [(projV.x * 0.5 + 0.5) * window.innerWidth, (-projV.y * 0.5 + 0.5) * window.innerHeight];
}

// ============================================================
// Networking
// ============================================================
let net: NetSession | null = null;
let netClosing = false;
/** Series length chosen by the host in the online modal (3 or 5). */
let netBestOf: 3 | 5 = 3;

function ensureNet(): NetSession {
  if (net) return net;
  net = new NetSession({
    onInput: (inp) => { battle?.pushGuestInput(inp); },
    onSnapshot: (snap) => { battle?.applySnapshot(snap); },
    onStatus: (text, kind) => ui.setOnlineStatus(text, kind),
    onPing: (ms, extra) => ui.setPing(ms, extra),
    onOpen: (role: NetRole) => {
      audio.play('uiClick');
      if (role === 'host') {
        ui.setOnlineStatus('连接成功！正在进入选择界面…', 'ok');
        ui.showModal(null);
        startSelect('host');
      } else {
        ui.setOnlineStatus('连接成功！等待房主选择机甲与地图…', 'ok');
        ui.showModal(null);
        ui.toast('已连接房主，等待对方开始对战…');
      }
    },
    onClose: () => {
      if (netClosing) return;
      if (battle && battleCfg && (battleCfg.mode === 'host' || battleCfg.mode === 'guest')) {
        ui.toast('对方已断开连接');
        goTitle();
      } else {
        ui.setOnlineStatus('对方已断开连接', 'err');
      }
    },
    onControl: (msg) => {
      if (msg.t === 'start') {
        const rule = msg.rule ? normalizeRule(msg.rule as Partial<BattleRule>) : undefined;
        startBattle({
          p1: msg.p1 as MechId, p2: msg.p2 as MechId, mapId: msg.mapId as MapId,
          mode: 'guest', difficulty: 1,
          bestOf: Number(msg.bestOf) === 5 ? 5 : 3,
          rule,
        });
      } else if (msg.t === 'again') {
        if (battleCfg && net && net.connected) {
          net.sendControl({ t: 'start', p1: battleCfg.p1, p2: battleCfg.p2, mapId: battleCfg.mapId, bestOf: battleCfg.bestOf, rule: battleCfg.rule });
          startBattle({ ...battleCfg });
        }
      } else if (msg.t === 'signal') {
        const id = String(msg.id ?? '');
        if (id) {
          audio.play('uiMove');
          ui.toast(`队友信号：${signalLabel(id)}`);
        }
      }
    },
  });
  return net;
}

function closeNet(): void {
  if (net) {
    netClosing = true;
    net.close();
    net = null;
    netClosing = false;
  }
}

// ============================================================
// UI wiring
// ============================================================
const ui = new UI({
  onAction: (action) => {
    audio.play('uiClick');
    if (action === 'single' || action === 'training' || action === 'pve') {
      startSelect(action);
    } else if (action === 'online') {
      openOnlineModal();
    } else if (action === 'settings') {
      ui.showModal('settings');
    } else if (action === 'help') {
      ui.showModal('help');
    } else if (action === 'records' || action === 'career' || action === 'editor') {
      openSubScreen(action);
    }
  },
  onSelectCard: (idx) => {
    const m = MECH_ORDER[idx];
    const key = selectSteps()[selStep];
    if (key === 'p1') selP1 = m;
    else if (key === 'p2') selP2 = m;
    hoverMech = m;
    audio.play('uiClick');
    renderSelect();
  },
  onSelectHover: (idx) => {
    const m = MECH_ORDER[idx];
    if (hoverMech === m) return;
    hoverMech = m;
    audio.play('uiMove');
    renderSelect();
  },
  onSelectConfirm: () => selectConfirm(),
  onSelectBack: () => selectBack(),
  onDiffCard: (idx) => {
    selDiff = idx as Difficulty;
    audio.play('uiClick');
    renderSelect();
  },
  onMapCard: (idx) => {
    selMap = MAP_ORDER[idx];
    audio.play('uiClick');
    ui.renderMaps(idx, { cur: stepTotal(), total: stepTotal(), title: '', sub: '' });
  },
  onMapConfirm: () => mapConfirm(),
  onMapBack: () => mapBack(),
  onPauseResume: () => resumeBattle(),
  onPauseRestart: () => restartBattle(),
  onPauseSelect: () => {
    if (battleCfg && (battleCfg.mode === 'host' || battleCfg.mode === 'guest')) {
      ui.toast('联机对战不能重新选择机甲');
      return;
    }
    const mode = battleCfg?.mode ?? 'single';
    audio.play('uiClick');
    ui.showModal(null);
    destroyBattle();
    if (mode === 'single' || mode === 'training' || mode === 'pve' || mode === 'ugc') startSelect(mode);
    else goTitle();
  },
  onPauseTitle: () => {
    if (battleCfg && (battleCfg.mode === 'host' || battleCfg.mode === 'guest')) closeNet();
    else if (battleCfg && battle && !battle.matchOver) trackAnalytic('match_abandon', { mode: battleCfg.mode });
    goTitle();
  },
  onResultAgain: () => {
    audio.play('uiClick');
    if (!battleCfg) return;
    if (battleCfg.mode === 'guest') {
      net?.sendControl({ t: 'again' });
      ui.toast('已请求再来一局，等待房主开始…');
      return;
    }
    const next = againCfg();
    if (next.mode === 'host') {
      if (!net || !net.connected) { ui.toast('对方已断开连接'); return; }
      net.sendControl({ t: 'start', p1: next.p1, p2: next.p2, mapId: next.mapId, bestOf: next.bestOf, rule: next.rule });
    }
    startBattle(next);
  },
  onResultSelect: () => {
    audio.play('uiClick');
    if (!battleCfg) return;
    if (battleCfg.mode === 'guest') { ui.toast('请等待房主重新选择'); return; }
    const mode = battleCfg.mode;
    destroyBattle();
    if (mode === 'single' || mode === 'host' || mode === 'training' || mode === 'pve' || mode === 'ugc') startSelect(mode);
    else goTitle();
  },
  onResultTitle: () => {
    audio.play('uiClick');
    closeNet();
    goTitle();
  },
  onSettingsChange: (s) => applySettings(s),
  onSettingsClose: () => { audio.play('uiClick'); ui.showModal(null); },
  onHelpClose: () => { audio.play('uiClick'); ui.showModal(null); },
  onOnlineClose: () => { audio.play('uiClick'); closeNet(); ui.showModal(null); ui.resetOnlineFields(); ui.setOnlineButtonsDisabled(false); },
  onNetTab: (tab) => { audio.play('uiMove'); ui.setNetTab(tab); },
  onNetBestOf: (bo) => { audio.play('uiClick'); netBestOf = bo; ui.setNetBestOf(bo); ui.setFormatHint(formatHint()); },
  onNetGenOffer: () => { void onNetGenOffer(); },
  onNetAcceptAnswer: () => { void onNetAcceptAnswer(); },
  onNetGenAnswer: () => { void onNetGenAnswer(); },
  onFullscreenToggle: (on) => {
    if (on) {
      document.documentElement.requestFullscreen?.().catch(() => { ui.setFullscreenUi(false); });
    } else if (document.fullscreenElement) {
      void document.exitFullscreen();
    }
  },
});

const menus = new Menus({
  onBackToTitle: () => { audio.play('uiClick'); goTitle(); },
  onOnboardStart: () => startOnboarding(),
  onOnboardSkip: () => {
    audio.play('uiClick');
    meta.setTutorialDone(true);
    menus.showOnboardCard(false);
    menus.renderTitleProfile();
    ui.toast('已跳过新兵引导，可随时从单人挑战重新开始');
  },
  onTrainingDummy: (mode) => { if (!trainingActive() || !battle) return; battle.setDummyMode(mode); refreshTrainingPanel(true); },
  onTrainingInfHp: (v) => { if (!battle) return; battle.setTrainingInfinite(v); refreshTrainingPanel(true); },
  onTrainingInfRes: (v) => { if (!battle) return; battle.setTrainingInfiniteRes(v); refreshTrainingPanel(true); },
  onTrainingHitbox: (v) => { if (!battle) return; battle.trainingSetHitboxes(v); refreshTrainingPanel(true); },
  onTrainingSpeed: (v) => { if (!trainingActive() || !battle) return; battle.trainingSpeed = v; refreshTrainingPanel(true); },
  onTrainingPauseToggle: () => toggleTrainingPause(),
  onTrainingStep: () => trainingStepOnce(),
  onTrainingReset: () => {
    if (!trainingActive() || !battle) return;
    battle.trainingReset();
    updateHud();
    refreshTrainingPanel(true);
  },
  onTrainingSave: () => {
    if (!trainingActive() || !battle) return;
    const ok = battle.trainingSaveState();
    refreshTrainingPanel(true);
    ui.toast(ok ? '已保存当前状态' : '保存失败：仅训练实验室可用');
  },
  onTrainingLoad: () => {
    if (!trainingActive() || !battle) return;
    const ok = battle.trainingLoadState();
    updateHud();
    refreshTrainingPanel(true);
    ui.toast(ok ? '已读取保存的状态' : '还没有保存过状态');
  },
  onTrainingRecordToggle: () => {
    if (!trainingActive() || !battle) return;
    if (battle.isTrainingRecording) {
      battle.trainingStopRecord();
      ui.toast('录制完成：将木桩模式切换为「回放」即可复现你的连段');
    } else {
      if (battle.trainingRecording) battle.trainingRecording = null;
      battle.trainingStartRecord();
      ui.toast('开始录制你的操作，再次点击结束录制');
    }
    refreshTrainingPanel(true);
  },
  onTrainingExit: () => { audio.play('uiClick'); goTitle(); },
  onReplayPlay: (id) => playReplay(id),
  onPveRiskStart: (risk) => startPveFromMap(risk),
  onPveRiskBack: () => { audio.play('uiClick'); },
  onPveUpgradePick: (id) => pickPveUpgrade(id),
  onEditorPlay: (data) => { pendingUgc = data; startSelect('ugc'); },
  onReplayBar: (action, value) => onReplayBarAction(action, value),
  onSignalPick: (id) => sendSignal(id),
  onSignalClose: () => {},
  onGuideSkip: () => finishGuide(true),
  onNetRulePreset: (id) => {
    const r = NET_RULE_PRESETS[id];
    if (!r) return;
    netRule = { ...r };
    syncNetRuleUi();
    audio.play('uiClick');
    ui.toast(`房间规则已设为：${ruleLabel(netRule)}`);
  },
  onNetRuleLoad: () => loadNetRuleFromInput(),
  onNetRuleCopy: () => {
    audio.play('uiClick');
    ui.setOnlineStatus('规则码已复制，可随邀请码一起发送给好友', 'ok');
  },
});
document.getElementById('result-share')?.addEventListener('click', () => {
  audio.play('uiClick');
  if (lastShare) menus.openShare(lastShare);
  else ui.toast('暂无可分享的战绩');
});

function applySettings(s: AppSettings): void {
  audio.setVolumes(s.master, s.music, s.sfx);
  input.setKeymap(s.keymap);
  camRig.setRoll(s.camRot);
  document.body.classList.toggle('cb-friendly', s.colorblind);
  document.body.classList.remove('dmg-sm', 'dmg-md', 'dmg-lg');
  document.body.classList.add(`dmg-${s.dmgSize}`);
  if (battle) {
    battle.setInputBuffer(s.extendBuffer ? 0.45 : 0.3);
    battle.reduceSlowmo = !s.slowmo;
  }
  if (s.quality !== quality) {
    buildPost(s.quality);
    if (battleCfg) {
      setupBattleEnv(battleCfg.mapId);
      refitBattleShadow();
    }
  }
}

// ============================================================
// Online modal actions
// ============================================================
function matchNetPreset(r: BattleRule): string | null {
  for (const id of Object.keys(NET_RULE_PRESETS)) {
    const p = NET_RULE_PRESETS[id];
    if (p.dmgMul === r.dmgMul && p.cdMul === r.cdMul && p.energyMul === r.energyMul && p.noHazard === r.noHazard) return id;
  }
  return null;
}

function syncNetRuleUi(): void {
  menus.setNetRule(encodeRuleCode(netRule), matchNetPreset(netRule));
}

function loadNetRuleFromInput(): void {
  const el = document.getElementById('net-rule-in') as HTMLInputElement | null;
  const code = (el?.value ?? '').trim();
  if (!code) { ui.setOnlineStatus('请先粘贴对方发来的规则码', 'err'); return; }
  const r = decodeRuleCode(code);
  if (!r) { ui.setOnlineStatus('规则码无效或已损坏', 'err'); return; }
  netRule = normalizeRule(r);
  syncNetRuleUi();
  if (el) el.value = '';
  audio.play('uiClick');
  ui.setOnlineStatus(`已应用房间规则：${ruleLabel(netRule)}`, 'ok');
}

function openOnlineModal(): void {
  closeNet();
  ui.resetOnlineFields();
  ui.setNetTab('host');
  ui.setNetBestOf(netBestOf);
  ui.setOnlineButtonsDisabled(false);
  syncNetRuleUi();
  ui.showModal('online');
}

async function onNetGenOffer(): Promise<void> {
  const s = ensureNet();
  ui.setOnlineButtonsDisabled(true);
  try {
    const offer = await s.createOffer();
    ui.setNetValue('net-offer', offer);
  } catch (e) {
    ui.setOnlineStatus('生成失败：' + ((e as Error).message || String(e)), 'err');
  }
  ui.setOnlineButtonsDisabled(false);
}

async function onNetAcceptAnswer(): Promise<void> {
  const code = ui.getNetValue('net-answer-in');
  if (!code) { ui.setOnlineStatus('请先粘贴对方的应答码', 'err'); return; }
  try {
    await ensureNet().acceptAnswer(code);
  } catch (e) {
    ui.setOnlineStatus((e as Error).message || '连接失败', 'err');
  }
}

async function onNetGenAnswer(): Promise<void> {
  const code = ui.getNetValue('net-offer-in');
  if (!code) { ui.setOnlineStatus('请先粘贴房主的邀请码', 'err'); return; }
  ui.setOnlineButtonsDisabled(true);
  try {
    const ans = await ensureNet().createAnswer(code);
    ui.setNetValue('net-answer-out', ans);
  } catch (e) {
    ui.setOnlineStatus((e as Error).message || '生成失败', 'err');
  }
  ui.setOnlineButtonsDisabled(false);
}

// ============================================================
// Flow: title / select / map
// ============================================================
function goTitle(): void {
  pendingUgc = null;
  replayClean = false;
  menus.closeSignalWheel();
  menus.closeShare();
  menus.closePveRisk();
  menus.closePveUpgrade();
  destroyBattle();
  setBiomePost(null);
  state = 'title';
  ui.showScreen('title');
  ui.showHud(false);
  ui.showModal(null);
  ui.hideVs();
  ui.setPing(null);
  ui.setVignetteLow(false);
  menu.setSelected(-1);
  audio.startAmbient('menu');
  menus.renderTitleProfile();
  menus.showOnboardCard(!meta.p.tutorial);
}

function openSubScreen(name: 'records' | 'career' | 'editor'): void {
  audio.play('uiClick');
  pendingUgc = null;
  replayClean = false;
  destroyBattle();
  setBiomePost(null);
  state = name;
  ui.showModal(null);
  ui.showHud(false);
  ui.hideVs();
  ui.setPing(null);
  ui.setVignetteLow(false);
  ui.showScreen(name);
  menu.setSelected(-1);
  audio.startAmbient('menu');
  if (name === 'records') menus.renderRecords('history');
  else if (name === 'career') menus.renderCareer();
  else menus.openEditor();
}

function startSelect(mode: BattleMode): void {
  destroyBattle();
  selectMode = mode;
  selStep = 0;
  selP1 = mode === 'guest' ? 'dash' : 'blade';
  selP2 = 'cannon';
  hoverMech = selP1;
  selMap = 'lava';
  state = 'select';
  ui.showModal(null);
  ui.showHud(false);
  ui.hideVs();
  ui.setVignetteLow(false);
  ui.showScreen('select');
  ui.setFormatHint(formatHint());
  renderSelect();
  audio.startAmbient('menu');
}

function renderSelect(): void {
  const steps = selectSteps();
  const key = steps[selStep];
  const total = stepTotal();
  const p2Label = selectMode === 'single' ? '对手' : 'P2';
  if (key === 'p1') {
    const idx = MECH_ORDER.indexOf(selP1);
    let title = '选择 P1 机甲';
    let sub = 'P1 · 赤刃 / 雷炮 / 铁壁 / 疾影';
    if (selectMode === 'training') {
      title = '选择训练机甲';
      sub = '训练实验室 · 赤刃 / 雷炮 / 铁壁 / 疾影';
    } else if (selectMode === 'pve') {
      title = '选择试炼机甲';
      sub = '破阵试炼 · 赤刃 / 雷炮 / 铁壁 / 疾影';
    } else if (selectMode === 'ugc') {
      title = '选择出战机甲';
      sub = pendingUgc ? `自定义规则「${pendingUgc.name}」· 地图 ${MAPS[pendingUgc.base].name}` : '自定义规则';
    }
    ui.renderSelectHeader({ cur: selStep + 1, total, title, sub });
    ui.renderMechSelect(idx, hoverMech, true);
    menu.setSelected(MECH_ORDER.indexOf(hoverMech));
  } else if (key === 'p2') {
    const idx = MECH_ORDER.indexOf(selP2);
    ui.renderSelectHeader({ cur: selStep + 1, total, title: `选择${p2Label}机甲`, sub: `${selectMode === 'single' ? 'AI 对手' : 'P2'} · 赤刃 / 雷炮 / 铁壁 / 疾影` });
    ui.renderMechSelect(idx, hoverMech, true);
    menu.setSelected(MECH_ORDER.indexOf(hoverMech));
  } else {
    ui.renderSelectHeader({ cur: selStep + 1, total, title: '选择对手强度', sub: DIFFS[selDiff].name + ' · ' + DIFFS[selDiff].desc });
    ui.renderDifficulty(selDiff);
    menu.setSelected(-1);
  }
}

function moveSelect(dir: number): void {
  const key = selectSteps()[selStep];
  audio.play('uiMove');
  if (key === 'p1' || key === 'p2') {
    const cur = MECH_ORDER.indexOf(key === 'p1' ? selP1 : selP2);
    const next = (cur + dir + MECH_ORDER.length) % MECH_ORDER.length;
    if (key === 'p1') selP1 = MECH_ORDER[next]; else selP2 = MECH_ORDER[next];
    hoverMech = MECH_ORDER[next];
  } else {
    selDiff = ((selDiff + dir + DIFFS.length) % DIFFS.length) as Difficulty;
  }
  renderSelect();
}

function selectConfirm(): void {
  audio.play('uiClick');
  const steps = selectSteps();
  if (selStep < steps.length - 1) {
    selStep++;
    const key = steps[selStep];
    hoverMech = key === 'p1' ? selP1 : selP2;
    renderSelect();
  } else if (selectMode === 'ugc') {
    startUgcBattle();
  } else {
    goMapScreen();
  }
}

function startUgcBattle(): void {
  if (!pendingUgc) { goTitle(); return; }
  const d = pendingUgc;
  startBattle({
    p1: selP1, p2: selP2, mapId: d.base, mode: 'ugc', difficulty: 1,
    bestOf: d.bestOf, rule: { ...d.rule }, hpMul: d.hpMul, seed: d.seed, record: true,
  });
}

function selectBack(): void {
  audio.play('uiClick');
  if (pendingEnterBattle) destroyBattle();
  if (selStep <= 0) { goTitle(); return; }
  selStep--;
  const key = selectSteps()[selStep];
  hoverMech = key === 'p1' ? selP1 : selP2;
  renderSelect();
}

function goMapScreen(): void {
  state = 'map';
  ui.showScreen('map');
  const total = stepTotal();
  ui.renderMaps(MAP_ORDER.indexOf(selMap), { cur: total, total, title: '', sub: '' });
  menu.setSelected(-1);
}

function moveMap(dir: number): void {
  if (pendingEnterBattle) return;
  audio.play('uiMove');
  const cur = MAP_ORDER.indexOf(selMap);
  selMap = MAP_ORDER[(cur + dir + MAP_ORDER.length) % MAP_ORDER.length];
  ui.renderMaps(MAP_ORDER.indexOf(selMap), { cur: stepTotal(), total: stepTotal(), title: '', sub: '' });
}

function mapBack(): void {
  audio.play('uiClick');
  if (pendingEnterBattle) destroyBattle();
  state = 'select';
  selStep = selectSteps().length - 1;
  ui.showScreen('select');
  const key = selectSteps()[selStep];
  hoverMech = key === 'p1' ? selP1 : selP2;
  renderSelect();
}

function mapConfirm(): void {
  if (pendingEnterBattle) return;
  audio.play('uiClick');
  const isSolo = selectMode === 'training' || selectMode === 'pve';
  const cfg: BattleCfg = {
    p1: selP1, p2: selP2, mapId: selMap, mode: selectMode, difficulty: selDiff,
    bestOf: selectMode === 'host' ? netBestOf : isSolo ? 1 : 3,
  };
  if (cfg.mode === 'training') {
    startBattle({ ...cfg, bestOf: 1, record: false });
    return;
  }
  if (cfg.mode === 'pve') {
    menus.openPveRisk(0);
    return;
  }
  if (cfg.mode === 'host' || cfg.mode === 'guest') {
    if (!net || !net.connected) {
      ui.toast('联机尚未连接，请重新创建/加入房间');
      return;
    }
  }
  if (cfg.mode === 'host') {
    cfg.rule = { ...netRule };
    net?.sendControl({ t: 'start', p1: cfg.p1, p2: cfg.p2, mapId: cfg.mapId, bestOf: cfg.bestOf, rule: cfg.rule });
  }
  startBattle(cfg);
}

// ============================================================
// Flow: battle
// ============================================================
const ROUND_INTRO_T = 1.1;
const ROUND_INTRO_HOLD = 1100;
const ROUND_END_HOLD = 1400;

function roundSideName(idx: number): string {
  const mech = battleCfg ? (idx === 0 ? battleCfg.p1 : battleCfg.p2) : (idx === 0 ? 'blade' : 'cannon');
  return `P${idx + 1} ${MECHS[mech].name}`;
}

/** Round opening banner ("ROUND n" + stakes sub-line) followed by the 3-2-1 countdown. */
function startRoundIntro(info: RoundStartInfo): void {
  countdown = 3.0 + ROUND_INTRO_T;
  lastAnn = 0;
  input.clearTransient();
  const need = (info.bestOf + 1) >> 1;
  let sub: string;
  if (info.replay) sub = '平局重赛 · 重新开始';
  else if (info.matchPoint) sub = `赛点之战 · 大比分 ${info.wins[0]} : ${info.wins[1]}`;
  else if (info.round === 1) sub = info.bestOf > 1 ? `BO${info.bestOf} · 先取 ${need} 胜` : '一击定胜负';
  else sub = `大比分 ${info.wins[0]} : ${info.wins[1]}`;
  ui.announcer(`ROUND ${info.round}`, 'round', sub, ROUND_INTRO_HOLD);
}

/** Round result banner shown during the break between rounds (match point call-out included). */
function announceRoundEnd(info: RoundInfo): void {
  if (info.draw) {
    ui.announcer('平局', 'round', `第 ${info.round} 回合重赛`, ROUND_END_HOLD);
    return;
  }
  const wName = roundSideName(info.winner);
  if (info.matchPoint) {
    ui.announcer('赛点！', 'mp', `${wName} 拿下第 ${info.round} 回合 · 再胜一回合夺冠`, ROUND_END_HOLD);
  } else {
    ui.announcer(`第 ${info.round} 回合`, 'round', `${wName} 获胜 · 大比分 ${info.wins[0]} : ${info.wins[1]}`, ROUND_END_HOLD);
  }
}

const hooks: BattleHooks = {
  sound: (n) => audio.play(n as Parameters<typeof audio.play>[0]),
  shake: (m) => {
    if (!ui.getSettings().shake) return;
    if (m >= 0.45) aberrPulse = Math.min(0.012, Math.max(aberrPulse, (m - 0.3) * 0.016));
    camRig.addShake(m);
    if (m >= 0.2) camRig.recoil(Math.min(1, m * 2.2), 0.16);
  },
  damageNumber: (x, y, z, text, kind, dirX, dirZ) => {
    const [px, py] = projectToScreen(x, y, z);
    let dx = 0, dy = -10;
    if (dirX !== undefined && dirZ !== undefined) {
      const [qx, qy] = projectToScreen(x + dirX * 1.2, y, z + dirZ * 1.2);
      const l = Math.hypot(qx - px, qy - py) || 1;
      const mag = kind === 'crit' ? 42 : kind === 'block' ? 20 : 30;
      dx = ((qx - px) / l) * mag;
      dy = ((qy - py) / l) * mag * 0.4;
    }
    ui.damageNumber(px, py, text, kind, dx, dy);
  },
  hitDir: (targetIdx, dirX, dirZ, blocked, heavy) => {
    if (!battle || !battleCfg) return;
    const mode = battleCfg.mode;
    const ownIdx = mode === 'guest' ? 1 : 0;
    if (targetIdx !== ownIdx) return;
    const tg = battle.fighters[targetIdx];
    if (!tg) return;
    const [sx, sy] = projectToScreen(tg.x, tg.y + 1.0, tg.z);
    const [ax, ay] = projectToScreen(tg.x - dirX * 2, tg.y + 1.0, tg.z - dirZ * 2);
    const ang = Math.atan2(ay - sy, ax - sx);
    if (Math.hypot(ax - sx, ay - sy) < 1) return;
    ui.hitDir(ang, blocked, heavy);
  },
  flash: (c, a, d) => { if (ui.getSettings().flash) ui.flash(c, a, d); },
  cam: (kind, x, z, power) => {
    if (kind === 'parry') camRig.punchIn(Math.min(0.12, 0.09 * power), 0.34);
    else if (kind === 'slam') { camRig.pushDown(Math.min(1, 0.55 * power), 0.4); camRig.punchIn(0.05 * power, 0.3); }
    else if (kind === 'finisher') camRig.punchIn(Math.min(0.13, 0.065 * power), 0.34);
    else if (kind === 'ko') { camRig.punchIn(0.12, 0.5); camRig.biasFocus(x, z, 0.8, 1.2); }
    else if (kind === 'explode') { camRig.punchIn(Math.min(0.09, 0.045 * power), 0.3); if (power > 0.9) camRig.pushDown(0.35 * power, 0.32); }
  },
  onEnd: (r) => onBattleEnd(r),
  onRoundDecided: ({ reason }) => {
    if (reason === 'ko') ui.announcer('K.O.', 'ko', undefined, 1300);
    else ui.announcer('TIME UP', 'timeup', undefined, 1300);
  },
  onRoundEnd: (info) => announceRoundEnd(info),
  onRoundStart: (info) => startRoundIntro(info),
  onTrainingHit: () => { checkTrainingTrials(); },
  onPveWave: (info) => {
    if (!battle) return;
    battle.setPaused(true);
    audio.play('uiClick');
    menus.openPveUpgrade(info);
  },
  onPveWaveStart: (info) => {
    ui.announcer(info.boss ? '首领波次' : info.elite ? '精英波次' : `第 ${info.wave} 波`, 'round', `${info.title} · ${info.affix}`, 1200);
  },
  onObjective: (kind, owner) => {
    if (kind === 'spawn') ui.toast('中立核心已刷新 · 占领可获得增益');
    else ui.toast(owner === 0 ? 'P1 占领了中立核心' : owner === 1 ? 'P2 占领了中立核心' : '中立核心已解除占领');
  },
  onConsole: (by) => {
    ui.toast(`${by === 0 ? 'P1' : 'P2'} 过载了控制台 · 机关爆发`);
  },
  onSuddenDeath: () => {
    ui.announcer('SUDDEN DEATH', 'timeup', '缩圈开始 · 决出胜负', 1500);
  },
  onAnalytic: (type, data) => {
    const mode = battleCfg?.mode;
    if (!mode || mode === 'replay') return;
    trackAnalytic(type, data);
    if (mode === 'training') return;
    const ownIdx = mode === 'guest' ? 1 : 0;
    const who = Number(type === 'objective_capture' ? data?.owner : data?.by);
    if ((type === 'objective_capture' || type === 'console_break') && who === ownIdx) {
      meta.taskEvent('objective', 1);
      menus.renderTitleProfile();
    }
  },
  hint: (text, kind) => {
    const now = performance.now();
    if (text === lastHintText && now - lastHintAt < 1200) return;
    lastHintText = text;
    lastHintAt = now;
    ui.setHint(text, kind);
  },
};

/** Replay playback: silent-ish hooks so replays don't spam overlays / analytics / progression. */
const replayHooks: BattleHooks = {
  sound: (n) => audio.play(n as Parameters<typeof audio.play>[0]),
  shake: () => {},
  damageNumber: () => {},
  flash: () => {},
  cam: () => {},
};

function destroyBattle(): void {
  prewarmSeq++;
  pendingEnterBattle = false;
  showArenaLoading(false);
  document.body.classList.remove('training-mode', 'replay-mode', 'replay-clean');
  replayEndHandled = false;
  replayShotPending = false;
  replayUiAcc = 0;
  trainPaused = false;
  guide = null;
  lastShare = null;
  menus.showTrainPanel(false);
  menus.setReplayBar({ visible: false, playing: true, speed: 1, info: '', clean: false });
  menus.hideGuide();
  menus.closeSignalWheel();
  menus.closePveUpgrade();
  menus.closeShare();
  ui.updateFieldHud(null, null, null);
  ui.setHint(null);
  if (battle) {
    artDirector.detachEnvironment();
    battle.dispose();
    battle = null;
  }
}

function startBattle(cfg: BattleCfg): void {
  const isReplay = cfg.mode === 'replay';
  const sameReplay = isReplay && !!battleCfg && battleCfg.mode === 'replay' && battleCfg.replay?.id === cfg.replay?.id;
  destroyBattle();
  if (!sameReplay) replayClean = false;
  battleCfg = cfg;
  countdown = 0;
  lastAnn = 0;
  camRig.reset();

  const tag = p2TagFor(cfg.mode);
  ui.showModal(null);
  ui.showScreen(null);
  ui.showHud(false);
  ui.setHudMechs(cfg.p1, cfg.p2, tag);
  ui.setMapName(MAPS[cfg.mapId].name, MAPS[cfg.mapId].en);
  ui.setVignetteLow(false);
  if (cfg.mode === 'host' || cfg.mode === 'guest') ui.setPing(null);

  const settings = ui.getSettings();
  const record = !isReplay && (cfg.record ?? (cfg.mode === 'single' || cfg.mode === 'host' || cfg.mode === 'ugc'));
  const pveSeed = cfg.seed ?? newSeed();

  const enter = (): void => {
    if (isReplay) {
      battle!.frozen = false;
      state = 'battle';
      replayEndHandled = false;
      replayUiAcc = 0;
      document.body.classList.add('replay-mode');
      if (replayClean) document.body.classList.add('replay-clean');
      ui.showHud(false);
      audio.startAmbient(cfg.mapId);
      updateReplayBar();
      return;
    }
    if (cfg.mode === 'training') {
      state = 'battle';
      trainPaused = false;
      battle!.frozen = false;
      battle!.trainingInfinite = true;
      battle!.setDummyMode('stand');
      document.body.classList.add('training-mode');
      menus.showTrainPanel(true);
      ui.showHud(true);
      audio.startAmbient(cfg.mapId);
      updateHud();
      refreshTrainingPanel(true);
      return;
    }
    if (cfg.mode === 'pve') {
      state = 'battle';
      battle!.frozen = false;
      ui.showHud(true);
      audio.startAmbient(cfg.mapId);
      const pi = battle!.getPveInfo();
      const rk = PVE_RISKS.find(x => x.lv === (pi?.risk ?? 0)) ?? PVE_RISKS[0];
      ui.announcer('破阵试炼', 'round', `${pi?.waveDef?.title ?? '第 1 波'} · ${rk.name}试炼`, ROUND_INTRO_HOLD);
      input.clearTransient();
      return;
    }
    if (cfg.guide) {
      state = 'battle';
      battle!.frozen = false;
      ui.showHud(true);
      audio.startAmbient(cfg.mapId);
      startGuide();
      return;
    }
    state = 'vs';
    vsT = 1.6;
    audio.startAmbient(cfg.mapId);
    ui.showVs(cfg.p1, cfg.p2, cfg.mapId, tag, cfg.bestOf);
  };

  // Hold the arena behind a veil while it is built and its shader programs link in the
  // background: the env probe + scene build run after the veil has painted, and the first
  // draw happens behind it, so neither VS nor the battle opener freeze on a cold scene.
  const seq = ++prewarmSeq;
  pendingEnterBattle = true;
  showArenaLoading(true, isReplay ? '正在载入回放…' : '正在载入竞技场…');

  const build = (): void => {
    if (seq !== prewarmSeq) return;
    setupBattleEnv(cfg.mapId);
    battle = new Battle(scene, {
      p1: cfg.p1, p2: cfg.p2, mapId: cfg.mapId,
      mode: cfg.mode, difficulty: cfg.difficulty, bestOf: cfg.bestOf,
      hooks: isReplay ? replayHooks : hooks,
      rule: cfg.rule,
      seed: cfg.mode === 'pve' ? pveSeed : cfg.seed,
      record,
      replay: cfg.replay,
      pve: cfg.mode === 'pve' ? { risk: cfg.pveRisk ?? 0, seed: pveSeed } : undefined,
      hpMul: cfg.hpMul,
      net: {
        sendInput: (inp) => net?.sendInput(inp),
        sendSnapshot: (snap) => net?.sendSnapshot(snap),
      },
    });
    battle.frozen = true;
    battle.setFxQuality(quality);
    battle.setInputBuffer(settings.extendBuffer ? 0.45 : 0.3);
    battle.reduceSlowmo = !settings.slowmo;
    const bnd = battle.arena.bounds;
    camRig.setMap(bnd.type === 'circle' ? bnd.r : Math.max(bnd.hw, bnd.hd));
    refitBattleShadow();
    input.setLockOn(false);
    input.clearTransient();
    artDirector.attachEnvironment(battle.arena.environment, cfg.mapId);
    audio.play('uiClick');
    void prewarmBattleScene().then(() => {
      if (seq !== prewarmSeq) return;
      // Warm draw behind the veil: uploads geometry/textures and fills the shadow map so the
      // first VS / battle frames have no first-use GPU stalls.
      updateBattleCamera(1 / 60);
      activeScene = scene;
      activeCamera = camera;
      renderActive();
      pendingEnterBattle = false;
      showArenaLoading(false);
      enter();
    });
  };
  requestAnimationFrame(() => requestAnimationFrame(build));
}

/** Skip the VS splash (timer end or player input) and roll into the round intro. */
function skipVs(): void {
  if (state !== 'vs' || !battle || !battleCfg) return;
  ui.hideVs();
  ui.showHud(true);
  state = 'battle';
  startRoundIntro({ round: battle.round, bestOf: battle.bestOf, wins: battle.wins, matchPoint: 0, replay: false });
}

function pauseBattle(): void {
  if (state !== 'battle' || !battle) return;
  state = 'paused';
  battle.setPaused(true);
  const boName = battle.bestOf === 5 ? '五局三胜' : '三局两胜';
  ui.setPauseMeta(`第 ${battle.round} 回合 · BO${battle.bestOf} ${boName} · 大比分 ${battle.wins[0]} : ${battle.wins[1]}`);
  ui.showModal('pause');
  audio.play('uiClick');
}

function resumeBattle(): void {
  if (state !== 'paused' || !battle) return;
  state = 'battle';
  battle.setPaused(false);
  ui.showModal(null);
  audio.play('uiClick');
  input.clearTransient();
}

function againCfg(): BattleCfg {
  if (!battleCfg) return { p1: selP1, p2: selP2, mapId: selMap, mode: 'single', difficulty: 1, bestOf: 3 };
  if (battleCfg.mode === 'pve') return { ...battleCfg, seed: newSeed() };
  return { ...battleCfg };
}

function restartBattle(): void {
  if (!battleCfg || pendingEnterBattle) return;
  audio.play('uiClick');
  if (battleCfg.mode === 'guest') {
    net?.sendControl({ t: 'again' });
    ui.toast('已请求重开，等待房主开始…');
    return;
  }
  const next = againCfg();
  if (next.mode === 'host') {
    if (!net || !net.connected) { ui.toast('对方已断开连接'); return; }
    net.sendControl({ t: 'start', p1: next.p1, p2: next.p2, mapId: next.mapId, bestOf: next.bestOf, rule: next.rule });
  }
  startBattle(next);
}

function buildRewardLines(mr: MatchRewards, titlesBefore: number, pve = false): string[] {
  const lines: string[] = [];
  lines.push(`结算奖励  +${mr.xp} XP · +${mr.coins} 合金币 · +${mr.season} 赛季经验`);
  if (mr.levelAfter > mr.levelBefore) lines.push(`等级提升  LV.${mr.levelBefore} → LV.${mr.levelAfter}`);
  if (mr.seasonAfter > mr.seasonBefore) lines.push(`赛季等级提升  T${mr.seasonBefore} → T${mr.seasonAfter}`);
  for (const c of mr.completed) {
    lines.push(`${pve ? '试炼任务' : '任务完成'}  ${c.kind === 'daily' ? '日常' : '周常'} · ${c.def.name}（可领取 ${c.def.reward.xp} XP）`);
  }
  const newTitles = meta.p.titles.slice(titlesBefore).map(id => TITLES.find(t => t.id === id)?.name ?? id);
  if (newTitles.length) lines.push(`新称号解锁  ${newTitles.join('、')}`);
  return lines.map(l => escHtml(l));
}

function onBattleEnd(r: BattleResult): void {
  if (!battleCfg) return;
  if (state !== 'battle' && state !== 'paused') return;
  const mode = battleCfg.mode;
  if (mode === 'training' || mode === 'replay') return;
  if (guide) finishGuide();
  state = 'result';
  ui.showHud(false);
  ui.setVignetteLow(false);
  const p1 = MECHS[r.p1.mech], p2 = MECHS[r.p2.mech];
  let title = '', sub = '', kicker = 'ROUND OVER', lose = false;
  const how = r.reason === 'ko' ? '击毁了对手' : '血量领先获胜';
  if (r.winner === -1) {
    title = '平局'; sub = '时间耗尽，双方势均力敌'; lose = true; kicker = 'DRAW';
  } else if (mode === 'single' || mode === 'ugc') {
    const win = r.winner === 0;
    title = win ? '胜利' : '战败';
    lose = !win;
    kicker = win ? 'VICTORY' : 'DEFEAT';
    sub = win ? `你（${p1.name}）${how}` : `AI（${p2.name}）${how}`;
  } else if (mode === 'host' || mode === 'guest') {
    const iAmP2 = mode === 'guest';
    const win = (r.winner === 1) === iAmP2;
    title = win ? '胜利' : '战败';
    lose = !win;
    kicker = win ? 'VICTORY' : 'DEFEAT';
    const wm = win ? (iAmP2 ? p2 : p1) : (iAmP2 ? p1 : p2);
    sub = win
      ? `你（${wm.name}）${how}`
      : `对手（${wm.name}）${r.reason === 'ko' ? '击毁了你' : '血量领先获胜'}`;
  }
  if (mode !== 'pve') {
    if (mode === 'single' || mode === 'ugc' || mode === 'host' || mode === 'guest') audio.play(lose ? 'lose' : 'win');
    else audio.play('win');
  }
  const pct = (hp: number, max: number) => `${Math.max(0, Math.round((hp / max) * 100))}%`;
  const scoreOf = (f: BattleResult['p1'], win: boolean): number => Math.round(
    f.dealt + f.maxCombo * 18 + f.parries * 22 + f.guardBreaks * 16 + f.airHits * 6 + f.envKills * 30 + (f.hp / f.maxHp) * 40 + (win ? 100 : 0),
  );
  const s1 = scoreOf(r.p1, r.winner === 0), s2 = scoreOf(r.p2, r.winner === 1);
  const row = (label: string, a: number, b: number): ResultRow => ({ label, p1: String(a), p2: String(b), p1Hi: a > b, p2Hi: b > a });
  const h1 = r.p1.hp / r.p1.maxHp, h2 = r.p2.hp / r.p2.maxHp;
  const rows: ResultRow[] = [
    row('综合评分', s1, s2),
    row('造成伤害', r.p1.dealt, r.p2.dealt),
    row('最大连击', r.p1.maxCombo, r.p2.maxCombo),
    row('精准弹反', r.p1.parries, r.p2.parries),
    row('破防次数', r.p1.guardBreaks, r.p2.guardBreaks),
    row('空中命中', r.p1.airHits, r.p2.airHits),
    row('地形击杀', r.p1.envKills, r.p2.envKills),
    { label: '剩余生命', p1: pct(r.p1.hp, r.p1.maxHp), p2: pct(r.p2.hp, r.p2.maxHp), p1Hi: h1 > h2, p2Hi: h2 > h1 },
  ];
  const maxRounds = r.bestOf > 1 ? r.bestOf : 1;

  // ---- PvE wave trials: own outcome shape ----
  if (mode === 'pve') {
    const info = battle?.getPveInfo();
    const risk = info?.risk ?? battleCfg.pveRisk ?? 0;
    const cleared = Math.max(0, info?.kills ?? 0);
    const rk = PVE_RISKS.find(x => x.lv === risk) ?? PVE_RISKS[0];
    const titlesBefore = meta.p.titles.length;
    const mr = meta.applyPveRun(cleared, risk, cleared);
    meta.addHistory({
      ...mr.record,
      p1: battleCfg.p1, p2: r.p2.mech, mapId: battleCfg.mapId, wins: [0, cleared],
      duration: r.duration, dealt: r.p1.dealt, taken: r.p1.taken, parries: r.p1.parries, blocks: r.p1.blocks,
      maxCombo: r.p1.maxCombo, envKills: r.p1.envKills, airHits: r.p1.airHits, guardBreaks: r.p1.guardBreaks,
    });
    meta.refreshTitles();
    trackMatchResult(battleCfg.p1, cleared > 0);
    trackAnalytic('match_end', { mode, winner: r.winner, reason: r.reason, wave: cleared, risk });
    for (const rr of r.rounds) trackAnalytic('round_end', { dur: Math.round(rr.duration) });
    audio.play(cleared > 0 ? 'win' : 'lose');
    const rewardLines = buildRewardLines(mr, titlesBefore, true);
    ui.showResult({
      kicker: `WAVE TRIALS · ${rk.en} · 清空 ${cleared} 波`,
      title: cleared > 0 ? '试炼终结' : '折戟沉沙',
      sub: `在「${rk.name}」试炼中清空 ${cleared} 波 · 生涯最佳 ${meta.p.pve.bestWave} 波`,
      lose: cleared === 0,
      p1Name: `${p1.name} · ${p1.en}`, p2Name: `${p2.name} · ${p2.en}`,
      p1Color: p1.ui, p2Color: p2.ui,
      rows, curve: r.curve, rewardLines,
    });
    menus.renderTitleProfile();
    return;
  }

  // ---- regular matches: history + career progression ----
  const iAmP2 = mode === 'guest';
  const playerWon = r.winner === 0 || (iAmP2 && r.winner === 1);
  const titlesBefore = meta.p.titles.length;
  const mr = meta.applyMatch({
    mode, p1: battleCfg.p1, p2: battleCfg.p2, mapId: battleCfg.mapId,
    winner: r.winner, wins: [r.wins[0], r.wins[1]], reason: r.reason, duration: r.duration,
    dealt: r.p1.dealt, taken: r.p1.taken, parries: r.p1.parries, blocks: r.p1.blocks,
    maxCombo: r.p1.maxCombo, envKills: r.p1.envKills, airHits: r.p1.airHits, guardBreaks: r.p1.guardBreaks,
  });
  meta.refreshTitles();
  trackMatchResult(iAmP2 ? battleCfg.p2 : battleCfg.p1, playerWon);
  trackAnalytic('match_end', { mode, winner: r.winner, reason: r.reason });
  for (const rr of r.rounds) trackAnalytic('round_end', { dur: Math.round(rr.duration) });

  // ---- replay capture (fixed-step logical inputs) ----
  const rep = battle?.getReplayData({
    p1: r.p1.mech, p2: r.p2.mech, mapId: battleCfg.mapId, mode, difficulty: battleCfg.difficulty,
    bestOf: r.bestOf,
    rule: (() => { const rl = normalizeRule(battleCfg.rule ?? DEFAULT_RULE); return { dmgMul: rl.dmgMul, cdMul: rl.cdMul, energyMul: rl.energyMul, noHazard: rl.noHazard }; })(),
    hpMul: battleCfg.hpMul,
    winner: r.winner, wins: [r.wins[0], r.wins[1]], duration: r.duration,
  });
  if (rep && saveReplay(rep)) trackAnalytic('replay_save', { mode });

  // ---- share card data ----
  const me = iAmP2 ? r.p2 : r.p1;
  const tags: string[] = [];
  if (me.parries >= 3) tags.push('弹反大师');
  if (me.maxCombo >= 5) tags.push('连段压制');
  if (me.airHits >= 3) tags.push('制空权');
  if (me.envKills > 0) tags.push('机关猎手');
  if (r.reason === 'time' && r.winner !== -1) tags.push('极限耐力');
  if (r.bestOf > 1 && r.rounds.length >= r.bestOf) tags.push(`BO${r.bestOf} 鏖战`);
  if (!tags.length) tags.push('初出茅庐');
  lastShare = {
    kicker: `${kicker} · ${MetaStore.modeLabel(mode)}`,
    title, sub,
    p1: { mech: battleCfg.p1, name: p1.name, color: p1.ui },
    p2: { mech: battleCfg.p2, name: p2.name, color: p2.ui },
    score: [r.wins[0], r.wins[1]],
    mapName: MAPS[battleCfg.mapId].name,
    modeLabel: MetaStore.modeLabel(mode),
    duration: Math.round(r.duration),
    rows: rows.slice(0, 6).map(rw => ({ label: rw.label, value: `${rw.p1} : ${rw.p2}` })),
    tags: tags.slice(0, 6),
    actor: {
      name: meta.p.name, level: meta.level.level,
      title: TITLES.find(t => t.id === meta.p.equip.title)?.name ?? '角斗士',
      plateColor: PLATES.find(x => x.id === meta.p.equip.plate)?.color ?? '#9fb3da',
    },
    date: new Date().toLocaleDateString('zh-CN'),
    grade: playerWon ? (me.dealt >= 220 || me.maxCombo >= 6 ? 'S' : me.dealt >= 120 ? 'A' : 'B') : (me.dealt >= 180 ? 'B' : 'C'),
    total: Math.round(r.duration),
  };

  const rewardLines = buildRewardLines(mr, titlesBefore);
  ui.showResult({
    kicker: `${kicker} · BO${r.bestOf} · ${Math.round(r.duration)}s`,
    title, sub, lose,
    p1Name: `${p1.name} · ${p1.en}`, p2Name: `${p2.name} · ${p2.en}`,
    p1Color: p1.ui, p2Color: p2.ui,
    rows,
    curve: r.curve,
    rewardLines,
    score: {
      p1: r.wins[0], p2: r.wins[1], need: (maxRounds + 1) >> 1, bestOf: r.bestOf,
      rounds: r.rounds.map(rr => ({ who: rr.winner, tag: rr.reason === 'ko' ? 'KO' : 'TIME' })),
    },
  });
  menus.renderTitleProfile();
}

// ============================================================
// Training lab / replay / PvE / online signals / onboarding
// ============================================================
function trainingActive(): boolean {
  return !!battle && !!battleCfg && battleCfg.mode === 'training' && state === 'battle';
}

function refreshTrainingPanel(force = false): void {
  if (!battle || !battleCfg || battleCfg.mode !== 'training') return;
  if (!force && trainPanelAcc < 0.15) return;
  if (!force) trainPanelAcc = 0;
  const b = battle;
  const st = b.getTrainingStats();
  const cut = b.time - 5;
  let dmg = 0;
  for (const e of st.dpsWindow) if (e.t >= cut) dmg += e.dmg;
  const span = Math.max(0.5, Math.min(5, b.time));
  const dps = Math.round(dmg / span);
  menus.renderTraining({
    dummy: b.dummyMode,
    infHp: b.trainingInfinite,
    infRes: b.trainingInfRes,
    hitbox: b.hitboxesOn,
    speed: b.trainingSpeed,
    paused: trainPaused,
    recording: b.isTrainingRecording,
    hasRecording: !!b.trainingRecording,
    playing: b.trainingPlaying,
    mech: b.fighters[0].mech,
    stats: {
      dps,
      dealt: Math.round(st.totalDealt),
      hits: st.hits,
      maxCombo: st.maxCombo,
      airHits: st.airHits,
      parries: st.parries,
      guardBreaks: st.guardBreaks,
      basic: st.basicHits,
      skills: [st.skillHits[0], st.skillHits[1], st.skillHits[2]],
      slams: st.slams,
      dashHits: st.dashHits,
    },
  });
  if (force) trainPanelAcc = 0;
}

function checkTrainingTrials(): void {
  if (!battle || !battleCfg || battleCfg.mode !== 'training') return;
  const view = battle.getTrainingView();
  const mech = battleCfg.p1;
  let changed = false;
  for (const tr of TRIALS) {
    if (tr.mech !== mech) continue;
    if (meta.p.trials.includes(tr.id)) continue;
    if (!tr.check(view)) continue;
    const completed = meta.completeTrial(tr.id);
    trackAnalytic('training_trial', { id: tr.id });
    changed = true;
    audio.play('win');
    ui.toast(`连招试炼达成：${tr.name}${completed.length ? ' · 任务进度已更新' : ''}`);
  }
  if (changed) {
    if (meta.p.trials.length >= TRIALS.length) ui.toast('全部连招试炼已达成 · 任务与称号进度已更新');
    meta.refreshTitles();
    menus.renderTitleProfile();
    refreshTrainingPanel(true);
  }
}

function toggleTrainingPause(): void {
  if (!trainingActive() || !battle) return;
  trainPaused = !trainPaused;
  battle.setPaused(trainPaused);
  audio.play('uiClick');
  refreshTrainingPanel(true);
}

function trainingStepOnce(): void {
  if (!trainingActive() || !battle) return;
  if (!trainPaused) {
    trainPaused = true;
    battle.setPaused(true);
  }
  battle.trainingStepOnce();
  audio.play('uiMove');
  updateHud();
  refreshTrainingPanel(true);
}

function playReplay(id: string): void {
  const entry = getReplayEntry(id);
  if (!entry) { ui.toast('回放不存在或已损坏'); return; }
  if (!entry.compatible) { ui.toast(entry.reason ?? '回放与当前版本不兼容，无法播放'); return; }
  const data = entry.data;
  if (!validateReplayData(data)) { ui.toast('回放数据校验失败，已拒绝播放'); return; }
  audio.play('uiClick');
  startBattle({
    p1: data.p1, p2: data.p2, mapId: data.mapId, mode: 'replay',
    difficulty: Math.max(0, Math.min(DIFFS.length - 1, data.difficulty | 0)) as Difficulty,
    bestOf: data.bestOf, rule: data.rule ? { ...data.rule } : undefined, hpMul: data.hpMul, replay: data,
  });
}

function updateReplayBar(): void {
  if (!battle || !battleCfg || battleCfg.mode !== 'replay' || state !== 'battle') return;
  if (battle.replayFinished && !replayEndHandled) {
    replayEndHandled = true;
    if (battle.replayDesynced) {
      ui.toast(`回放校验不一致（${battle.replayMismatches} 处），版本可能已变化`);
    } else {
      ui.toast('回放播放结束 · 校验一致');
    }
  }
  const rp = battleCfg.replay;
  const status = battle.replayFinished ? '回放结束' : battle.paused ? '已暂停' : '回放中';
  const info = `${status} · ${MECHS[battleCfg.p1].name} vs ${MECHS[battleCfg.p2].name} · ${Math.round(rp?.duration ?? 0)}s · ${rp?.stepCount ?? 0} 步`;
  menus.setReplayBar({ visible: true, playing: !battle.paused, speed: battle.replaySpeed, info, clean: replayClean });
}

function onReplayBarAction(action: 'play' | 'restart' | 'speed' | 'clean' | 'shot' | 'exit', value?: number): void {
  if (!battle || !battleCfg || battleCfg.mode !== 'replay') return;
  audio.play('uiClick');
  if (action === 'play') {
    if (battle.replayFinished) { startBattle(battleCfg); return; }
    battle.setPaused(!battle.paused);
    updateReplayBar();
  } else if (action === 'restart') {
    startBattle(battleCfg);
  } else if (action === 'speed') {
    battle.replaySpeed = value === 0.5 || value === 2 ? value : 1;
    updateReplayBar();
  } else if (action === 'clean') {
    replayClean = !replayClean;
    document.body.classList.toggle('replay-clean', replayClean);
    if (replayClean) ui.toast('已进入净画面模式 · 按 C 或 Esc 退出');
    updateReplayBar();
  } else if (action === 'shot') {
    replayShotPending = true;
  } else if (action === 'exit') {
    exitReplay();
  }
}

function exitReplay(): void {
  replayClean = false;
  destroyBattle();
  setBiomePost(null);
  state = 'records';
  ui.showModal(null);
  ui.showHud(false);
  ui.hideVs();
  ui.setPing(null);
  ui.setVignetteLow(false);
  ui.showScreen('records');
  menu.setSelected(-1);
  audio.startAmbient('menu');
  menus.renderRecords('replays');
}

/** Grab the current WebGL frame (called right after renderActive in the same task). */
function saveReplayShot(): void {
  replayShotPending = false;
  try {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `vanta_replay_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    ui.toast('回放截图已保存');
  } catch {
    ui.toast('截图失败：浏览器阻止了画布导出');
  }
}

function startPveFromMap(risk: number): void {
  menus.closePveRisk();
  audio.play('uiClick');
  startBattle({
    p1: selP1, p2: 'tank', mapId: selMap, mode: 'pve', difficulty: 1, bestOf: 1,
    pveRisk: Math.max(0, Math.min(PVE_RISKS.length - 1, Math.round(risk))), seed: newSeed(),
  });
}

function pickPveUpgrade(id: string): void {
  if (!battle || !battleCfg || battleCfg.mode !== 'pve') return;
  audio.play('uiClick');
  menus.closePveUpgrade();
  battle.applyPveUpgrade(id);
  battle.nextPveWave();
  battle.setPaused(false);
  input.clearTransient();
  updateHud();
}

function sendSignal(id: string): void {
  const ok = !!net && net.connected && !!battle && !!battleCfg && (battleCfg.mode === 'host' || battleCfg.mode === 'guest');
  if (!ok) { ui.toast('信号仅用于联机对战'); return; }
  net!.sendControl({ t: 'signal', id });
  audio.play('uiClick');
  ui.toast(`已发送信号：${signalLabel(id)}`);
  trackAnalytic('signal', { id });
}

// ---- onboarding (first-run tutorial inside a single match) ----
interface GuideState {
  step: number;
  waited: boolean;
  doneT: number;
  lastX: number;
  lastZ: number;
  moved: number;
  prevDash: number;
  prevSkills: [number, number, number];
  baseDealt: number;
  guardT: number;
}
let guide: GuideState | null = null;
const GUIDE_STEPS = [
  '移动：按 W / A / S / D 在场地中走动',
  '跳跃：按 空格 起跳，可再次按空格二段跳',
  '冲刺：按 Shift 快速位移，冲刺可以取消攻击后摇',
  '普攻：按 鼠标左键 挥击，连续点击打出连段',
  '技能：按 Q / E / R 释放机甲技能',
  '防御：按住 鼠标右键 举盾，把握时机可触发精准弹反',
  '终结演练：击毁训练对手，完成新兵引导',
];
const GUIDE_STEP_DELAY = 0.85;

function startGuide(): void {
  if (!battle || !battleCfg) return;
  const f = battle.fighters[0];
  guide = {
    step: 0, waited: false, doneT: 0,
    lastX: f.x, lastZ: f.z, moved: 0,
    prevDash: f.dashCd,
    prevSkills: [f.skills[0] ?? 0, f.skills[1] ?? 0, f.skills[2] ?? 0],
    baseDealt: f.dealt, guardT: 0,
  };
  menus.showGuide(1, GUIDE_STEPS.length, GUIDE_STEPS[0]);
}

function resetGuideBaselines(g: GuideState): void {
  if (!battle) return;
  const f = battle.fighters[0];
  g.waited = false;
  g.doneT = 0;
  g.lastX = f.x; g.lastZ = f.z; g.moved = 0;
  g.prevDash = f.dashCd;
  g.prevSkills = [f.skills[0] ?? 0, f.skills[1] ?? 0, f.skills[2] ?? 0];
  g.baseDealt = f.dealt;
  g.guardT = 0;
}

function advanceGuide(): void {
  const g = guide;
  if (!g) return;
  if (g.step >= GUIDE_STEPS.length - 1) { g.waited = false; return; }
  g.step++;
  resetGuideBaselines(g);
  menus.showGuide(g.step + 1, GUIDE_STEPS.length, GUIDE_STEPS[g.step]);
  audio.play('uiMove');
}

function finishGuide(skipped = false): void {
  if (!guide) return;
  guide = null;
  menus.hideGuide();
  meta.setTutorialDone(true);
  menus.renderTitleProfile();
  if (skipped) {
    menus.showOnboardCard(false);
    ui.toast('已跳过新兵引导');
  }
}

function updateGuide(dt: number): void {
  if (!guide || !battle || !battleCfg || !battleCfg.guide || battleCfg.mode !== 'single') return;
  const g = guide;
  if (battle.frozen) return;
  if (g.waited) {
    g.doneT -= dt;
    if (g.doneT <= 0) {
      if (g.step >= GUIDE_STEPS.length - 1) { g.waited = false; return; }
      advanceGuide();
    }
    return;
  }
  if (g.step >= GUIDE_STEPS.length - 1) return;
  const f = battle.fighters[0];
  let done = false;
  if (g.step === 0) {
    const d = Math.hypot(f.x - g.lastX, f.z - g.lastZ);
    if (d < 1.5) g.moved += d;
    g.lastX = f.x; g.lastZ = f.z;
    done = g.moved >= 4;
  } else if (g.step === 1) {
    done = !f.grounded || f.y > 0.35;
  } else if (g.step === 2) {
    done = f.state === 'dash' || f.dashCd > g.prevDash + 0.2;
    g.prevDash = f.dashCd;
  } else if (g.step === 3) {
    done = f.dealt > g.baseDealt + 0.5;
  } else if (g.step === 4) {
    done = f.castSkill >= 0 && f.castT > 0;
    for (let i = 0; i < 3; i++) if (g.prevSkills[i] - (f.skills[i] ?? 0) > 0.2) done = true;
  } else if (g.step === 5) {
    if (f.guard) g.guardT += dt;
    done = g.guardT >= 0.35;
  }
  if (done) {
    g.waited = true;
    g.doneT = GUIDE_STEP_DELAY;
    audio.play('uiMove');
  }
}

function startOnboarding(): void {
  audio.play('uiClick');
  meta.setTutorialDone(true);
  menus.showOnboardCard(false);
  menus.renderTitleProfile();
  startBattle({ p1: 'blade', p2: 'cannon', mapId: 'lava', mode: 'single', difficulty: 0, bestOf: 1, record: false, guide: true });
}

function updateHud(): void {
  if (!battle || !battleCfg) return;
  const ownIdx = battleCfg.mode === 'guest' ? 1 : 0;
  const a = battle.fighters[0], b = battle.fighters[1];
  const own = battle.fighters[ownIdx];
  const foe = battle.fighters[1 - ownIdx];
  const mob = MECH_MOBILITY[own.mech];
  ui.updateHud({
    p1Hp: a.hp, p1MaxHp: a.maxHp, p1En: a.energy,
    p2Hp: b.hp, p2MaxHp: b.maxHp, p2En: b.energy,
    p1Prop: a.prop, p1MaxProp: a.maxProp,
    p2Prop: b.prop, p2MaxProp: b.maxProp,
    timeLeft: battle.timeLeft,
    round: battle.round, bestOf: battle.bestOf, wins: battle.wins,
    p1Skills: own.skills, p2Skills: foe.skills,
    p1DashCd: own.dashCd,
    p1Mech: own.mech,
    p1AirDash: own.airDashCount,
    p1AirDashMax: mob.airDashes,
    p1Alt: own.y,
    airCombo: foe.comboTakenT > 0 ? foe.comboHits : 0,
    lockOn: input.lockOn,
    p1Od: a.od, p2Od: b.od,
    p1OdT: a.odT, p2OdT: b.odT,
    p1OdUsed: a.odUsed, p2OdUsed: b.odUsed,
    p1Guard: a.guard, p2Guard: b.guard,
    p1Parry: a.guard && a.parryT > 0, p2Parry: b.guard && b.parryT > 0,
    p1Broken: a.guardBreakT > 0, p2Broken: b.guardBreakT > 0,
    ownOd: own.od, ownOdT: own.odT, ownOdUsed: own.odUsed, ownBroken: own.guardBreakT > 0,
  });
  ui.setVignetteLow(own.alive && own.hp / own.maxHp < 0.3);
  if (battleCfg.mode !== 'replay') {
    if (battleCfg.mode === 'pve') {
      const pi = battle.getPveInfo();
      ui.updateFieldHud(null, pi ? { wave: pi.wave, kills: pi.kills, risk: pi.risk } : null, null);
    } else if (battleCfg.mode === 'training') {
      ui.updateFieldHud(null, null, null);
    } else {
      const rt = isDefaultRule(battle.rule) ? null : ruleLabel(battle.rule);
      ui.updateFieldHud(battle.getFieldInfo(), null, rt);
    }
  }
}

// ============================================================
// Global keyboard
// ============================================================
function closeTopModal(): boolean {
  if (menus.closeTop()) return true;
  const online = document.getElementById('modal-online');
  const settings = document.getElementById('modal-settings');
  const help = document.getElementById('modal-help');
  if (online && !online.classList.contains('hidden')) {
    closeNet(); ui.showModal(null); ui.resetOnlineFields(); ui.setOnlineButtonsDisabled(false);
    return true;
  }
  if (settings && !settings.classList.contains('hidden')) { ui.showModal(null); return true; }
  if (help && !help.classList.contains('hidden')) { ui.showModal(null); return true; }
  return false;
}

window.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) return;
  if (e.repeat) return;
  if (state === 'vs' && !['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) {
    skipVs();
    return;
  }
  // signal wheel is modal: digits pick a callout, Esc / G closes
  if (menus.signalOpen) {
    if (e.code === 'Escape' || e.code === 'KeyG') { menus.closeSignalWheel(); return; }
    const digit = e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Numpad') ? e.code.slice(6) : '';
    const sig = SIGNALS.find(s => s.key === digit);
    if (sig) { menus.closeSignalWheel(); sendSignal(sig.id); return; }
    return;
  }
  if (e.code === 'Escape') {
    if (state === 'vs') { skipVs(); return; }
    if (state === 'paused') { resumeBattle(); return; }
    if (closeTopModal()) return;
    if (state === 'battle') {
      if (battleCfg?.mode === 'replay') {
        if (replayClean) {
          replayClean = false;
          document.body.classList.remove('replay-clean');
          updateReplayBar();
          ui.toast('已退出净画面模式');
        } else exitReplay();
        return;
      }
      if (battleCfg?.mode === 'training') { goTitle(); return; }
      pauseBattle();
      return;
    }
    if (state === 'records' || state === 'career' || state === 'editor') { audio.play('uiClick'); goTitle(); return; }
    if (state === 'select') { selectBack(); return; }
    if (state === 'map') { mapBack(); return; }
    return;
  }
  if (menus.anyOpen() || ui.anyModalOpen()) return;
  if (state === 'battle') {
    if (battleCfg?.mode === 'replay' && e.code === 'KeyC') { onReplayBarAction('clean'); return; }
    if (battleCfg && (battleCfg.mode === 'host' || battleCfg.mode === 'guest') && e.code === 'KeyG') {
      audio.play('uiMove');
      menus.openSignalWheel();
      return;
    }
    return;
  }
  if (state === 'select') {
    if (e.code === 'ArrowRight' || e.code === 'KeyD') moveSelect(1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') moveSelect(-1);
    else if (e.code === 'Enter') selectConfirm();
  } else if (state === 'map') {
    if (e.code === 'ArrowRight' || e.code === 'KeyD') moveMap(1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') moveMap(-1);
    else if (e.code === 'Enter') mapConfirm();
  }
});

window.addEventListener('pointerdown', () => { if (state === 'vs') skipVs(); });
document.addEventListener('fullscreenchange', () => ui.setFullscreenUi(!!document.fullscreenElement));

// ============================================================
// Resize
// ============================================================
function onResize(): void {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  camRig.setAspect(w / h);
  menu.resize(w / h);
  renderer.setSize(w, h, false);
  if (composer) {
    composer.setSize(w, h);
    if (bloomPass) bloomPass.resolution.set(w, h);
  }
}
window.addEventListener('resize', onResize);

// ============================================================
// Render loop
// ============================================================
function renderActive(): void {
  if (quality === 'low' || !composer || !renderPass) {
    renderer.setRenderTarget(null);
    renderer.render(activeScene, activeCamera);
    return;
  }
  renderPass.scene = activeScene;
  renderPass.camera = activeCamera;
  if (gradePass) {
    gradePass.uniforms.uTime.value = clockTime;
    gradePass.uniforms.uAberr.value = curGrade.aberration + aberrPulse;
  }
  composer.render();
}

const initSettings = ui.getSettings();
audio.setVolumes(initSettings.master, initSettings.music, initSettings.sfx);
input.setKeymap(initSettings.keymap);
camRig.setRoll(initSettings.camRot);
document.body.classList.toggle('cb-friendly', initSettings.colorblind);
document.body.classList.add(`dmg-${initSettings.dmgSize}`);
activeScene = menu.scene;
activeCamera = menu.camera;
buildPost(initSettings.quality);
goTitle();
bootDone('systems');

// Debug handle for automated smoke tests — development builds only; stripped from production.
if (import.meta.env.DEV) {
  (window as unknown as { __vanta: unknown }).__vanta = {
    getState: () => state,
    getBattle: () => battle,
    getBattleCfg: () => battleCfg,
    getUi: () => ui,
    getInput: () => input,
    getCamRig: () => camRig,
    getMenus: () => menus,
    getMeta: () => meta,
    getAudio: () => audio,
    getPerf: () => perf,
    getFieldInfo: () => battle?.getFieldInfo() ?? null,
    getPveInfo: () => battle?.getPveInfo() ?? null,
    getTrainingStats: () => battle?.getTrainingStats() ?? null,
    getArt: () => ({
      biome: artDirector.biome.id,
      quality: artDirector.quality,
      cueCount: artDirector.cueCount,
      env: battle?.arena?.environment?.stats ? battle.arena.environment.stats() : null,
      gpu: () => ({
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        lines: renderer.info.render.lines,
        points: renderer.info.render.points,
      }),
    }),
    createTestBattle: (p1: MechId, p2: MechId, mapId: MapId) => {
      destroyBattle();
      setupBattleEnv(mapId);
      const noop = () => {};
      battle = new Battle(scene, {
        p1, p2, mapId, mode: 'sandbox', difficulty: 1,
        hooks: { sound: noop, shake: noop, damageNumber: noop, flash: noop },
        net: {},
      });
      battle.setFxQuality(quality);
      const bnd = battle.arena.bounds;
      camRig.setMap(bnd.type === 'circle' ? bnd.r : Math.max(bnd.hw, bnd.hd));
      refitBattleShadow();
      return battle;
    },
    /** Dev-only leak probe: cycle arena create/destroy and report GPU resource deltas. */
    leakProbe: (cycles = 10, mapId: MapId = MAP_ORDER[0]) => {
      const snap = () => ({ g: renderer.info.memory.geometries, t: renderer.info.memory.textures, p: renderer.info.programs?.length ?? 0 });
      destroyBattle();
      const before = snap();
      const samples: { g: number; t: number; p: number }[] = [];
      for (let i = 0; i < cycles; i++) {
        (window as unknown as { __vanta: { createTestBattle: (a: MechId, b: MechId, m: MapId) => unknown } }).__vanta.createTestBattle('blade', 'cannon', mapId);
        destroyBattle();
        const s = snap();
        samples.push({ g: s.g - before.g, t: s.t - before.t, p: s.p - before.p });
      }
      return { before, samples };
    },
  };
}

const perf = new PerfMonitor();
focusTrap.install();
perf.attachGpu(() => ({
  calls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  lines: renderer.info.render.lines,
  points: renderer.info.render.points,
  geometries: renderer.info.memory.geometries,
  textures: renderer.info.memory.textures,
  programs: renderer.info.programs?.length ?? 0,
}));
let storageToastAt = 0;
storage.onError((f) => {
  const now = performance.now();
  if (now - storageToastAt < 4000) return;
  storageToastAt = now;
  ui.toast(`存档写入失败（${f.op}）：可能已超出浏览器存储限制`);
});
let last = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  perf.tick(now);
  focusTrap.sync();
  const modalBlocking = ui.anyModalOpen() || menus.anyOpen() || !!focusTrap.current;
  input.setCapture(state === 'battle' && !!battleCfg && battleCfg.mode !== 'replay' && !modalBlocking);
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
  last = now;
  clockTime += dt;
  if (aberrPulse > 0.00005) aberrPulse = Math.max(0, aberrPulse - dt * 0.03);
  else aberrPulse = 0;
  const camP = activeCamera as THREE.PerspectiveCamera;
  if (camP && camP.isPerspectiveCamera) {
    artDirector.setView(renderer.domElement.height, camP.fov);
  }
  artDirector.update(dt);

  if (pendingEnterBattle) {
    menu.update(dt);
    activeScene = menu.scene;
    activeCamera = menu.camera;
  } else if (state === 'title' || state === 'select' || state === 'map' || state === 'records' || state === 'career' || state === 'editor') {
    menu.update(dt);
    activeScene = menu.scene;
    activeCamera = menu.camera;
  } else if (state === 'vs' && battle && battleCfg) {
    battle.update(dt, empty, empty);
    updateBattleCamera(dt);
    activeScene = scene;
    activeCamera = camera;
    vsT -= dt;
    if (vsT <= 0) skipVs();
  } else if (state === 'battle' && battle && battleCfg) {
    if (battleCfg.mode === 'replay') {
      battle.update(dt, empty, empty);
      replayUiAcc += dt;
      if (replayUiAcc >= 0.2) { replayUiAcc = 0; updateReplayBar(); }
      updateBattleCamera(dt);
      activeScene = scene;
      activeCamera = camera;
    } else if (battleCfg.mode === 'training') {
      if (!trainPaused) {
        const spd = Math.max(0.25, Math.min(2, battle.trainingSpeed));
        battle.update(dt * spd, buildMouseInput(0), empty);
        input.endFrame();
        updateHud();
      }
      updateBattleCamera(dt);
      trainPanelAcc += dt;
      refreshTrainingPanel();
      activeScene = scene;
      activeCamera = camera;
    } else {
      if (countdown > 3.0) {
        // round intro banner is on screen; hold the numerals until it clears
        countdown -= dt;
        if (countdown <= 3.0) lastAnn = 0;
      } else if (countdown > 0) {
        const num = Math.ceil(countdown);
        if (num !== lastAnn) {
          lastAnn = num;
          ui.announcer(String(num), 'count');
          audio.play('countdown');
        }
        countdown -= dt;
        if (countdown <= 0) {
          battle.frozen = false;
          ui.announcer('GO!', 'go');
          audio.play('go');
          input.clearTransient();
        }
      }
      if (!battle.frozen) {
        let p1: InputState = empty, p2: InputState = empty;
        if (battleCfg.mode === 'guest') {
          p2 = buildMouseInput(1);
        } else {
          p1 = buildMouseInput(0);
        }
        battle.update(dt, p1, p2);
        input.endFrame();
      } else {
        battle.update(dt, empty, empty);
      }
      if (battleCfg.guide) updateGuide(dt);
      updateBattleCamera(dt);
      updateHud();
      activeScene = scene;
      activeCamera = camera;
    }
  } else if (state === 'paused' && battle) {
    updateBattleCamera(dt);
    activeScene = scene;
    activeCamera = camera;
  } else if (state === 'result' && battle) {
    battle.update(dt, empty, empty);
    updateBattleCamera(dt);
    activeScene = scene;
    activeCamera = camera;
  } else {
    menu.update(dt);
    activeScene = menu.scene;
    activeCamera = menu.camera;
  }
  renderActive();
  if (replayShotPending && battle && battleCfg?.mode === 'replay') saveReplayShot();
}
requestAnimationFrame(frame);
void bootReveal(fontReady);
