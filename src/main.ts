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
import { Battle, type BattleHooks, type BattleMode, type BattleResult, type ImpactEvent, type RoundInfo, type RoundStartInfo } from './battle';
import { InputManager, emptyInput, type InputState } from './input';
import { audio } from './audio';
import { UI, type AppSettings, type Quality, type ResultRow } from './ui';
import { BattleCameraRig } from './camera/BattleCameraRig';
import { FirstPersonController } from './camera/FirstPersonController';
import { ThirdPersonActionController } from './camera/ThirdPersonActionController';
import { BODY_CENTER, MECH_MOBILITY } from './physics/VerticalMovement';
import { NetSession, type NetRole, SIGNALS, signalLabel } from './net';
import {
  closeRoom, createRoom, getRoom, getSignalUrlOverride, isAbortError, isCloudSignalBase, isSignalError,
  normalizeRoomCode, normalizeSignalBaseUrl, pingSignalServer, ROOM_CODE_LENGTH,
  setSignalUrlOverride, signalBaseUrl, submitAnswer, waitAnswer,
} from './netcode/signalChannel';
import { Menus, esc as escHtml } from './Menus';
import { TitleStageDirector } from './ui/title/TitleStageDirector';
import { TitleRosterController } from './ui/title/TitleRosterController';
import { preloadMechAssets, prefetchRemainingMechs } from './art/mechs/GlbMech';
import { meta, MetaStore, TITLES, PLATES, type MatchRewards } from './meta/Store';
import { saveReplay, getReplayEntry, validateReplayData } from './meta/Replays';
import { PerfMonitor } from './perf/PerfMonitor';
import { storage } from './io/Storage';
import { focusTrap } from './ui/core/FocusTrap';
import { warmHudPaint } from './ui/hud/HudWarmup';
import { trackAnalytic, trackMatchResult, getTelemetryConsent } from './sim/Analytics';
import { DEFAULT_RULE, normalizeRule, isDefaultRule, ruleLabel, encodeRuleCode, decodeRuleCode, type BattleRule } from './sim/Rules';
import { normalizeCoreId, pickAiCore, type CoreId } from './sim/TacticalCores';
import { PVE_RISKS } from './pve/Pve';
import { TRIALS } from './training/Training';
import { InputHistory, INPUT_REJECT_LABEL, type InputRejectReason } from './training/InputHistory';
import { computeResultGrade } from './ui/resultGrade';
import type { ShareCardData } from './meta/ShareCard';
import type { CustomMapData } from './editor/CustomMap';
import type { ReplayData } from './meta/Replays';
import { artDirector, setArtQuality } from './art/ArtDirector';
import { ImpactDirector, ImpactShader } from './art/impact/ImpactDirector';
import { HitSparkFx } from './art/impact/HitSparkFx';
import { ImpactHud } from './ui/hud/ImpactHud';
import { getBiomePost, type BiomePostConfig } from './art/post/GradePresets';
import { applyBiomeLighting, fitShadowToBounds } from './art/lighting/BiomeLighting';
import { createBiomeEnvTexture, BIOME_ENV_INTENSITY } from './art/lighting/BiomeEnv';
import type { GradePreset } from './art/types';
import { bootDone, bootFont, bootPaint, bootReveal } from './boot';
import { CampaignController, type LaunchCampaignBattleSpec } from './pve/CampaignController';
import { ensureUiRoot, mountDynamicScreen, type MountedScreenHandle } from './ui/core/MountRoot';
import { mountArmoryModal } from './ui/pve/ArmoryModal';
import { mountTelemetryConsentModal } from './ui/pve/TelemetryConsentModal';
import { createDemoGate } from './platform/DemoConfig';
import { SteamworksClient, type DesktopSteamApi } from './platform/SteamworksClient';
import { createBiomeSkyDome, type SkyDomeBuild } from './art/env/SkyDome';
import { ALL_BOSS_DEFS } from './pve/boss/BossDefs';
import { MECH_SKIN_PRESETS } from './art/mechs/SkinPresets';
import { publicUrl } from './assetUrl';
import { getAvailableLocales, getLocale, setLocale, t as tr } from './i18n';

// ============================================================
// DOM
// ============================================================
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
ensureUiRoot();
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

// 标题页后处理：收紧 Bloom 阈值并降低曝光，只让能量槽/灯带轻微泛光，白甲与花簇不再过曝
const MENU_GRADE: GradePreset = {
  saturation: 1.07, contrast: 1.0,
  shadowTint: [0.97, 0.985, 1.03], highlightTint: [1.02, 1.0, 0.98],
  vignette: 0.34, grain: 0.02, scanline: 0.022, aberration: 0.0042,
  bloomStrength: 0.26, bloomRadius: 0.42, bloomThreshold: 0.92, exposure: 0.96,
};
const MENU_POST: BiomePostConfig = {
  exposure: 0.96,
  bloom: { threshold: 0.92, strength: 0.26, radius: 0.42 },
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
let impactPass: ShaderPass | null = null;
const impactDir = new ImpactDirector();
const hitSparks = new HitSparkFx();
const impactHud = new ImpactHud();
impactDir.setAspect(window.innerWidth / Math.max(1, window.innerHeight));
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
  hitSparks.setQuality(q);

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
  renderPass = null; bloomPass = null; gradePass = null; impactPass = null;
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
  impactPass = new ShaderPass(ImpactShader);
  impactPass.enabled = false;
  composer.addPass(impactPass);
  composer.addPass(new OutputPass());
  refreshPostParams();
}

// ============================================================
// Title 3D hangar stage（M1 首页：TitleStageDirector 替代旧 MenuBackdrop）
// ============================================================
// 首屏仅阻塞加载主展示机甲 GLB（~1MB），其余 6 机在后台异步预取，失败时自动回退程序化模型。
await preloadMechAssets('blade');
const menu = new TitleStageDirector({
  aspect: window.innerWidth / window.innerHeight,
  width: window.innerWidth,
  height: window.innerHeight,
  env: envTex,
  renderer,
});
bootDone('menu');
void prefetchRemainingMechs('blade', (id) => menu.refreshMechRig(id));

// ============================================================
// Battle scene
// ============================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070c);
const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 240);
camera.position.set(0, 14, 12);
camera.lookAt(0, 0.5, 0);
scene.add(hitSparks.group);
hitSparks.setCamera(camera);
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

let skyDome: SkyDomeBuild | null = null;

function disposeSkyDome(): void {
  if (!skyDome) return;
  skyDome.group.removeFromParent();
  skyDome.dispose();
  skyDome = null;
}

function setupBattleEnv(mapId: MapId, finale = false): void {
  for (const l of battleLights) l.removeFromParent();
  battleLights = [];
  const rig = applyBiomeLighting(scene, mapId, quality, getBiomeEnv(mapId), BIOME_ENV_INTENSITY[mapId] ?? 0.6);
  battleKey = rig.key;
  battleLights = rig.lights;
  setBiomePost(mapId);
  // v3.0 procedural sky dome per biome (Risk 6 true finale swaps in the armillary star-dome)
  disposeSkyDome();
  skyDome = createBiomeSkyDome(finale ? 'armillary_finale' : mapId);
  scene.add(skyDome.group);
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
  p1Core?: CoreId;
  p2Core?: CoreId;
  /** v3.0 campaign battles: Heat risk level + true finale flag (drives sky dome / announcer / HUD). */
  campaignRisk?: number;
  campaignFinale?: boolean;
}
let battleCfg: BattleCfg | null = null;
let battle: Battle | null = null;
let selectMode: BattleMode = 'single';
let selStep = 0;
let selP1: MechId = 'blade';
let selP2: MechId = 'cannon';
let selDiff: Difficulty = 1;
let selMap: MapId = 'lava';
const CORE_STORE_KEY = 'xuantie_core_v1';
const savedCore = normalizeCoreId(storage.readRaw(CORE_STORE_KEY));
let selCore: Exclude<CoreId, 'none'> = savedCore === 'none' ? 'striker' : savedCore;
let hoverMech: MechId = 'blade';
/** Custom rule (workshop) being launched through the select flow. */
let pendingUgc: CustomMapData | null = null;
/** Share card payload of the last finished match. */
let lastShare: ShareCardData | null = null;
let trainPaused = false;
let trainPanelAcc = 0;
/** v2.3.0: live input history for the training lab (fed by battle buffer analytics in training mode). */
const trainInputHistory = new InputHistory(24);
const TRAIN_ACTION_LABEL: Record<string, string> = {
  basic: '普攻', skillQ: '技能Q', skillE: '技能E', skillR: '技能R', dash: '冲刺',
  jump: '跳跃', grab: '抓取', down: '快落', dive: '下砸', overdrive: '超载',
};
const TRAIN_REASON_FALLBACK: Record<string, string> = {
  grounded: '已落地', dive_used: '下砸已用', guard_break: '破防僵直', parried: '被弹反', hitstun: '受击僵直',
};
function trainBufferReasonLabel(reason: string): string {
  return (INPUT_REJECT_LABEL as Record<string, string>)[reason] ?? TRAIN_REASON_FALLBACK[reason] ?? reason;
}
function noteTrainingBufferEvent(type: string, data?: Record<string, number | string>): void {
  if (!battle) return;
  const action = String(data?.action ?? 'input');
  const frame = Math.max(0, Math.round(battle.time * 60));
  const tMs = Math.max(0, Math.round(battle.time * 1000));
  if (type === 'buffer_consumed') {
    trainInputHistory.press(action, tMs, frame, { bufferMs: 0 });
    trainInputHistory.consume(action, '动作衔接');
  } else if (type === 'buffer_expired') {
    trainInputHistory.press(action, tMs, frame, { bufferMs: 0 });
    trainInputHistory.expire(tMs);
  } else if (type === 'buffer_rejected') {
    const reason = String(data?.reason ?? 'stateNotAllowed') as InputRejectReason;
    trainInputHistory.press(action, tMs, frame, { accepted: false, reason });
  }
}
function trainingHistoryRows(): { outcome: 'pending' | 'buffered' | 'consumed' | 'expired' | 'rejected'; text: string }[] {
  return trainInputHistory.recent(6).map((e) => {
    const act = TRAIN_ACTION_LABEL[e.action] ?? e.action;
    let res: string;
    if (e.outcome === 'consumed') res = '已消费 · 动作衔接';
    else if (e.outcome === 'expired') res = '过期 · 缓冲超时';
    else if (e.outcome === 'rejected') res = `拒绝 · ${trainBufferReasonLabel(e.reason ?? 'stateNotAllowed')}`;
    else if (e.outcome === 'buffered') res = `已缓冲 ${e.bufferMs}ms`;
    else res = '等待';
    return { outcome: e.outcome, text: `${e.frame}F ${act} → ${res}` };
  });
}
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
  if (mode === 'campaign') return '敌';
  if (mode === 'guest') return 'P2 你';
  return 'P2';
}

// ============================================================
// Input helpers
// ============================================================
const input = new InputManager(canvas);
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

// ============================================================
// First-person combat controller (?fp=1, or press V during battle)
// ============================================================
const tpsCtrl = new ThirdPersonActionController({
  canvas,
  camera,
  input,
  isActive: () => tpsActive(),
  isBattleState: () => state === 'battle',
  onPointerUnlockInBattle: () => {
    if (!battleCfg || !battle || battle.frozen) return;
    if (battleCfg.mode === 'single' || battleCfg.mode === 'pve' || battleCfg.mode === 'ugc' || battleCfg.mode === 'campaign') {
      pauseBattle();
    }
  },
  onToast: (msg) => ui.toast(msg),
});
function tpsEligible(): boolean {
  return tpsCtrl.enabled && !!battle && !!battleCfg && battleCfg.mode !== 'guest' && battleCfg.mode !== 'replay';
}
function tpsActive(): boolean {
  return (state === 'battle' || state === 'paused') && tpsEligible();
}
function fpEligible(): boolean {
  return fpCtrl.enabled && !!battle && !!battleCfg && battleCfg.mode !== 'guest' && battleCfg.mode !== 'replay';
}
function fpActive(): boolean {
  return (state === 'battle' || state === 'paused') && fpEligible();
}
function cycleBattleCameraMode(): void {
  if (!battle || !battleCfg) return;
  const own = battle.fighters[0];
  const foe = battle.primaryTargetOf(own) ?? battle.fighters[1];
  if (tpsCtrl.enabled) {
    tpsCtrl.enabled = false;
    tpsCtrl.exitLock();
    fpCtrl.enabled = true;
    fpCtrl.faceTarget(own, foe);
    fpCtrl.resetKicks();
    fpCtrl.requestLock();
    ui.toast('第一人称视角（FP）：V 切换俯视视角');
  } else if (fpCtrl.enabled) {
    fpCtrl.enabled = false;
    fpCtrl.exitLock();
    ui.toast('战术俯视视角（Arena）：V 切换越肩视角');
  } else {
    tpsCtrl.enabled = true;
    tpsCtrl.faceTarget(own, foe);
    tpsCtrl.requestLock();
    ui.toast('越肩动作视角（TPS）：V 切换第一人称 / 俯视');
  }
}
const fpCtrl = new FirstPersonController({
  canvas,
  scene,
  camera,
  input,
  getQuality: () => quality,
  isActive: () => fpActive(),
  isBattleState: () => state === 'battle',
  onPointerUnlockInBattle: () => {
    if (!battleCfg || !battle || battle.frozen) return;
    if (battleCfg.mode === 'single' || battleCfg.mode === 'pve' || battleCfg.mode === 'ugc' || battleCfg.mode === 'campaign') {
      pauseBattle();
    }
  },
  onToast: (msg) => ui.toast(msg),
});

function buildFpInput(idx: number): InputState {
  const f = battle?.fighters[idx];
  if (!f) return emptyInput();
  const foe = (idx === 0 ? battle?.primaryTargetOf(f) : undefined) ?? battle?.fighters[1 - idx];
  return fpCtrl.buildInput(f, foe);
}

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
  if (idx === 0 && fpActive()) return buildFpInput(idx);
  if (idx === 0 && tpsActive()) {
    const f = battle?.fighters[idx];
    if (!f) return emptyInput();
    const foe = battle?.primaryTargetOf(f) ?? battle?.fighters[1];
    return tpsCtrl.buildInput(f, foe);
  }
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
  const foe = (idx === 0 ? battle?.primaryTargetOf(f) : undefined) ?? battle?.fighters[1 - idx];
  const planeY = f.y + BODY_CENTER;
  let got = false;
  if (foe && foe.alive) {
    // soft lock: crosshair near the target's projected chest, or explicit lock toggle
    const [sx, sy] = projectToScreen(foe.x, foe.y + BODY_CENTER, foe.z);
    const cx = (sx / window.innerWidth) * 2 - 1;
    const cy = -((sy / window.innerHeight) * 2 - 1);
    const near = Math.hypot(cx - input.mouseNdcX, cy - input.mouseNdcY) < 0.34;
    if (b.lockTarget || near) {
      const lead = (f.mech === 'cannon' || f.mech === 'falcon') ? 0.16 : 0.06;
      inp.aimX = foe.x + foe.vx * lead;
      inp.aimZ = foe.z + foe.vz * lead;
      inp.aimY = foe.y + BODY_CENTER;
      got = true;
    }
  }
  if (!got) {
    const ap = aimPlanePoint(input.mouseNdcX, input.mouseNdcY, planeY);
    ndc.set(input.mouseNdcX, input.mouseNdcY);
    raycaster.setFromCamera(ndc, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    const hd = Math.hypot(d.x, d.z);
    const neutral = Math.atan2(planeY - o.y, Math.max(0.5, Math.hypot(f.x - o.x, f.z - o.z)));
    const elev = Math.atan2(d.y, Math.max(0.0001, hd));
    const pitch = Math.max(-0.7, Math.min(0.7, elev - neutral));
    const reach = ap ? Math.max(1.5, Math.min(12, Math.hypot(ap[0] - f.x, ap[1] - f.z))) : 6;
    if (ap) { inp.aimX = ap[0]; inp.aimZ = ap[1]; got = true; }
    else if (hd > 0.001) { inp.aimX = f.x + (d.x / hd) * reach; inp.aimZ = f.z + (d.z / hd) * reach; got = true; }
    inp.aimY = Math.max(planeY - 8, Math.min(planeY + 8, planeY + Math.tan(pitch) * reach));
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
  const own = battle.fighters[0];
  const target = battle.primaryTargetOf(own) ?? battle.fighters[1];
  if (fpActive()) {
    camRig.trauma = fpCtrl.updateCamera(dt, clockTime, own, target, camRig.trauma);
    return;
  }
  if (tpsActive()) {
    camRig.trauma = tpsCtrl.updateCamera(
      dt,
      clockTime,
      own,
      target,
      battle.arena.platforms,
      camRig.trauma,
    );
    return;
  }
  camRig.update(dt, own, target, battle.arena.platforms);
}

function syncFpView(): void {
  const own = battle?.fighters[0];
  const target = own && battle ? (battle.primaryTargetOf(own) ?? battle.fighters[1]) : battle?.fighters[1];
  fpCtrl.syncView(own, target);
  if (battle) battle.fx.setFpCull(fpActive() ? camera.position : null);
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
/** 房间码信令流程的取消控制器：弹窗关闭 / 重新生成房间码时中止轮询。 */
let signalAbort: AbortController | null = null;
/** 当前房主房间码（用于关闭释放，避免占位到 TTL）。 */
let hostRoomCode: string | null = null;

function abortSignalFlow(): void {
  if (signalAbort) {
    signalAbort.abort();
    signalAbort = null;
  }
}

function ensureNet(): NetSession {
  if (net) return net;
  net = new NetSession({
    onInput: (inp) => { battle?.pushGuestInput(inp); },
    onSnapshot: (snap) => { battle?.applySnapshot(snap); },
    onStatus: (text, kind) => {
      ui.setOnlineStatus(text, kind);
      // 直连失败（NAT 穿透失败等）时自动展开手动信令码兜底，不阻断使用
      if (kind === 'err' && text.includes('连接失败')) ui.expandNetManual();
    },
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
        const hostCore = msg.p1Core !== undefined ? normalizeCoreId(msg.p1Core) : undefined;
        startBattle({
          p1: msg.p1 as MechId, p2: msg.p2 as MechId, mapId: msg.mapId as MapId,
          mode: 'guest', difficulty: 1,
          bestOf: Number(msg.bestOf) === 5 ? 5 : 3,
          rule,
          p1Core: hostCore,
          p2Core: selCore,
        });
      } else if (msg.t === 'again') {
        if (battleCfg && net && net.connected) {
          net.sendControl({ t: 'start', p1: battleCfg.p1, p2: battleCfg.p2, mapId: battleCfg.mapId, bestOf: battleCfg.bestOf, rule: battleCfg.rule, p1Core: battleCfg.p1Core });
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
  abortSignalFlow();
  hostRoomCode = null;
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
    if (action === 'pve') {
      // v3.0: 破阵试炼统一走 CampaignController 肉鸽主流程（天劫仪 → 分支图 → 实机战斗 → 选牌/事件 → 整备站 → 结局）
      campaign.startCampaignFlow(titleRoster.selectedId, 'campaign', coreIdForSelCore(), newSeed());
      return;
    }
    if (action === 'single' || action === 'training') {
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
  onSelectCore: (core) => {
    selCore = core;
    storage.writeRaw(CORE_STORE_KEY, core);
    audio.play('uiClick');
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
  onNetCreateRoom: () => { void onNetCreateRoom(); },
  onNetJoinRoom: () => { void onNetJoinRoom(); },
  onNetSignalSave: (url) => { onNetSignalSave(url); },
  onNetSignalTest: (url) => { void onNetSignalTest(url); },
  onNetSignalReset: () => { onNetSignalReset(); },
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

// 首页机甲切换器（预选同步 3D 舞台；selectedId 作为开始对战时的默认出战机体）
const titleRoster = new TitleRosterController({
  stage: menu,
  onSelect: () => { audio.play('uiMove'); },
});

// ============================================================
// v3.0 Campaign / platform wiring (DemoGate · Steamworks · Armory · Title bar)
// ============================================================
const demoGate = createDemoGate(
  import.meta.env.VITE_DEMO_BUILD === 'true' || new URLSearchParams(window.location.search).get('demo') === '1',
);
const desktopBridge = (window as unknown as { xuantieDesktop?: { steam?: DesktopSteamApi } }).xuantieDesktop;
const steam = new SteamworksClient(desktopBridge?.steam);
steam.attachStorageCloudMirror(storage);

const SKIN_STORE_KEY = 'xuantie_skin_v1';
let equippedSkinId = storage.readRaw(SKIN_STORE_KEY) || 'skin_blade_obsidian';
if (!MECH_SKIN_PRESETS.some((p) => p.id === equippedSkinId)) equippedSkinId = 'skin_blade_obsidian';

function coreIdForSelCore(): string {
  return `core_${selCore}`;
}

const campaign = new CampaignController({
  launchCampaignBattle: (spec) => startCampaignBattle(spec),
  setBattlePaused: (paused) => { if (battle) battle.setPaused(paused); },
  toast: (msg) => ui.toast(msg),
  onReturnToTitle: () => goTitle(),
  onProfileChanged: () => { menus.renderTitleProfile(); },
}, demoGate, steam);
campaign.equippedSkinId = equippedSkinId;

let armoryHandle: MountedScreenHandle | null = null;
let telemetryHandle: MountedScreenHandle | null = null;
let titleBarHandle: MountedScreenHandle | null = null;
let titleBarShown: boolean | null = null;

function syncTitleBarChrome(): void {
  const host = document.querySelector<HTMLElement>('#ui-root [data-screen-id="title-bar"]');
  if (!host) return;
  const show = state === 'title' && !campaign.isInRun() && !armoryHandle;
  if (titleBarShown === show) return;
  titleBarShown = show;
  host.style.display = show ? '' : 'none';
}

function closeArmoryModal(): void {
  armoryHandle?.unmount();
  armoryHandle = null;
}

function openArmoryModal(): void {
  if (armoryHandle) { closeArmoryModal(); return; }
  audio.play('uiClick');
  armoryHandle = mountArmoryModal({
    selectedMech: titleRoster.selectedId,
    equippedSkinId,
    onEquipSkin: (skinId) => {
      equippedSkinId = skinId;
      campaign.equippedSkinId = skinId;
      storage.writeRaw(SKIN_STORE_KEY, skinId);
      const found = MECH_SKIN_PRESETS.find((p) => p.id === skinId);
      ui.toast(`已装备涂装：${found?.name ?? skinId}`);
    },
    onHangarChange: (theme) => {
      audio.play('uiClick');
      ui.toast(`已切换机库主题：${theme}`);
    },
    onClose: () => closeArmoryModal(),
  });
}

function cycleLocale(): void {
  const locales = getAvailableLocales();
  const idx = locales.indexOf(getLocale());
  const next = locales[(idx + 1) % locales.length];
  setLocale(next);
  document.documentElement.lang = next === 'zh' ? 'zh-CN' : next;
  if (state === 'select') ui.setFormatHint(formatHint());
  audio.play('uiMove');
}

function ensureTitleBar(): void {
  if (titleBarHandle) return;
  titleBarHandle = mountDynamicScreen('title-bar', (container) => {
    const doc = container.ownerDocument;
    container.replaceChildren();
    container.className = 'sa-title-bar';
    if (demoGate.isDemo) {
      const pill = doc.createElement('span');
      pill.className = 'sa-demo-pill';
      pill.dataset.role = 'demo-badge';
      pill.textContent = tr('demo.badge');
      container.appendChild(pill);
    }
    const mk = (key: string, label: string, handler: () => void): HTMLButtonElement => {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.dataset.tb = key;
      btn.textContent = label;
      btn.addEventListener('click', handler);
      return btn;
    };
    container.append(
      mk('campaign', tr('titleBar.campaign'), () => {
        audio.play('uiClick');
        campaign.startCampaignFlow(titleRoster.selectedId, 'campaign', coreIdForSelCore(), newSeed());
      }),
      mk('bossRush', tr('titleBar.bossRush'), () => {
        audio.play('uiClick');
        campaign.startCampaignFlow(titleRoster.selectedId, 'boss_rush', coreIdForSelCore(), newSeed());
      }),
      mk('daily', tr('titleBar.daily'), () => {
        audio.play('uiClick');
        campaign.startCampaignFlow(titleRoster.selectedId, 'daily', coreIdForSelCore(), newSeed());
      }),
      mk('armory', tr('titleBar.armory'), () => openArmoryModal()),
      mk('lang', tr('titleBar.lang'), () => cycleLocale()),
    );
  });
}

function maybeMountTelemetryConsent(): void {
  if (telemetryHandle || getTelemetryConsent() !== 'undecided') return;
  telemetryHandle = mountTelemetryConsentModal({
    onDecision: () => {
      telemetryHandle?.unmount();
      telemetryHandle = null;
    },
  });
}

// Preload the S16 core SFX samples on the first real user gesture (same gesture that unlocks AudioContext)
let coreSamplesPreloaded = false;
function preloadAudioOnFirstGesture(): void {
  if (coreSamplesPreloaded) return;
  coreSamplesPreloaded = true;
  void audio.preloadCoreSamples(publicUrl('art/audio/sfx'));
}
window.addEventListener('pointerdown', preloadAudioOnFirstGesture, { capture: true, once: true });
window.addEventListener('keydown', preloadAudioOnFirstGesture, { capture: true, once: true });

function applySettings(s: AppSettings): void {
  audio.setVolumes(s.master, s.music, s.sfx);
  input.setKeymap(s.keymap);
  camRig.setRoll(s.camRot);
  impactDir.allowFlash = s.flash;
  impactDir.allowMotion = s.shake;
  document.body.classList.toggle('cb-friendly', s.colorblind);
  document.body.classList.remove('dmg-sm', 'dmg-md', 'dmg-lg');
  document.body.classList.add(`dmg-${s.dmgSize}`);
  document.body.classList.toggle('hud-no-dmg', !s.showDmg);
  document.body.classList.toggle('hud-debug', s.hudDebug);
  document.body.style.setProperty('--hud-scale', String(s.hudScale));
  document.body.style.setProperty('--hud-alpha', String(s.hudAlpha));
  if (battle) {
    battle.setInputBuffer(s.extendBuffer ? 0.45 : 0.3);
    battle.reduceSlowmo = !s.slowmo;
  }
  if (s.quality !== quality) {
    buildPost(s.quality);
    if (battleCfg) {
      setupBattleEnv(battleCfg.mapId, battleCfg.mode === 'campaign' && !!(battleCfg.campaignFinale || campaign.isFinaleActive()));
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

function signalLabelFor(base: string): string {
  return isCloudSignalBase(base) ? '云端公共信令（免部署 · 开箱即用）' : base;
}

function openOnlineModal(): void {
  closeNet();
  abortSignalFlow();
  ui.resetOnlineFields();
  const qsSignal = normalizeSignalBaseUrl(new URLSearchParams(window.location.search).get('signal') ?? '');
  if (qsSignal) setSignalUrlOverride(qsSignal);
  ui.setSignalConfigUrl(getSignalUrlOverride());
  ui.setSignalConfigHint(`当前信令服务：${signalLabelFor(signalBaseUrl())}`, null);
  // 房间链接 `?join=CODE`（或 `?room=CODE`）：直接切到加入页并填好码
  const qs = new URLSearchParams(window.location.search);
  const joinCode = normalizeRoomCode(qs.get('join') ?? qs.get('room') ?? '');
  if (joinCode.length === ROOM_CODE_LENGTH) {
    ui.setNetTab('join');
    ui.setNetRoomCodeInput(joinCode);
    ui.setNetRoomHint('join', `已从链接填入房间码 ${joinCode}，点击「加入房间」开始连接`, 'ok');
    ui.setOnlineStatus(`待加入房间 ${joinCode}：点击「加入房间」…`, null);
  } else {
    ui.setNetTab('host');
  }
  ui.setNetBestOf(netBestOf);
  ui.setOnlineButtonsDisabled(false);
  syncNetRuleUi();
  ui.showModal('online');
}

/** 房间链接：当前页面 URL + `?join=CODE`（如已配置自定义公网信令则一并附带 `&signal=...`）。 */
function roomJoinUrl(code: string): string {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete('room');
    u.searchParams.set('join', code);
    const sig = getSignalUrlOverride();
    if (sig) u.searchParams.set('signal', sig);
    else u.searchParams.delete('signal');
    u.hash = '';
    return u.toString();
  } catch {
    return code;
  }
}

function onNetSignalSave(rawUrl: string): void {
  const clean = setSignalUrlOverride(rawUrl);
  ui.setSignalConfigUrl(clean);
  if (clean) {
    ui.setSignalConfigHint(`已保存自定义信令服务：${signalLabelFor(clean)}`, 'ok');
    ui.toast('已保存信令服务地址');
  } else {
    ui.setSignalConfigHint(`已恢复默认信令服务：${signalLabelFor(signalBaseUrl())}`, null);
    ui.toast('已恢复默认信令服务');
  }
}

async function onNetSignalTest(rawUrl: string): Promise<void> {
  const candidate = normalizeSignalBaseUrl(rawUrl) || signalBaseUrl();
  ui.setSignalConfigHint(`正在探测 ${signalLabelFor(candidate)} …`, null);
  const res = await pingSignalServer({ baseUrl: candidate });
  ui.setSignalConfigHint(res.message, res.ok ? 'ok' : 'err');
  ui.toast(res.ok ? `信令连接正常 (${res.latencyMs}ms)` : '信令服务不可达');
}

function onNetSignalReset(): void {
  setSignalUrlOverride('');
  ui.setSignalConfigUrl('');
  ui.setSignalConfigHint(`已重置为默认信令服务：${signalLabelFor(signalBaseUrl())}`, null);
  ui.toast('已重置为默认信令服务');
}

function signalFailureMessage(e: unknown): string {
  if (isSignalError(e)) return e.message;
  return (e as Error)?.message || String(e) || '房间码信令请求失败';
}

/** 房间码流程失败：可读提示 + toast + 自动展开手动信令码兜底（不阻断）。 */
function fallbackToManual(statusLine: string, toastText?: string): void {
  ui.setOnlineStatus(statusLine, 'err');
  ui.toast(toastText ?? statusLine);
  ui.expandNetManual();
}

/** 房主：生成 offer → 登记房间码 → 展示码/链接 → 轮询应答 → 完成连接。 */
async function onNetCreateRoom(): Promise<void> {
  abortSignalFlow();
  const ac = new AbortController();
  signalAbort = ac;
  const s = ensureNet();
  const prevCode = hostRoomCode;
  hostRoomCode = null;
  if (prevCode) void closeRoom(prevCode);
  ui.setNetRoomCode(null);
  ui.setOnlineButtonsDisabled(true);
  ui.setOnlineStatus('正在生成房间码…', null);
  ui.setNetRoomHint('host', '正在生成房间码…', null);
  let code = '';
  try {
    const offer = await s.createOffer();
    if (ac.signal.aborted) return;
    ui.setOnlineStatus('正在登记房间码…', null);
    ui.setNetRoomHint('host', '正在登记房间码…', null);
    const created = await createRoom(offer, { signal: ac.signal });
    if (ac.signal.aborted) {
      void closeRoom(created.code);
      return;
    }
    code = created.code;
    hostRoomCode = code;
    const ttlSec = Math.max(1, Math.round((created.expiresAt - Date.now()) / 1000));
    audio.play('uiClick');
    ui.setNetRoomCode(code, roomJoinUrl(code));
    ui.setNetRoomHint('host', `等待对方输入房间码 ${code}…`, null);
    ui.setOnlineStatus(`房间码已生成：${code}，等待对方输入…（约 ${ttlSec} 秒内有效）`, null);
    // 等待期间保持「生成房间码」可用：好友迟迟不来时房主可直接重新生成（会中止本次轮询）
    ui.setOnlineButtonsDisabled(false);
    const res = await waitAnswer(code, { signal: ac.signal, expiresAt: created.expiresAt });
    if (ac.signal.aborted) return;
    ui.setOnlineStatus('对方已加入，正在建立直连…', 'ok');
    ui.setNetRoomHint('host', '对方已加入，正在建立直连…', 'ok');
    await s.acceptAnswer(res.answer);
    audio.play('uiClick');
    void closeRoom(code);
    if (hostRoomCode === code) hostRoomCode = null;
  } catch (e) {
    const stale = signalAbort !== ac;
    if (code) {
      void closeRoom(code);
      if (hostRoomCode === code) hostRoomCode = null;
    }
    if (isAbortError(e)) return; // 弹窗关闭 / 重新生成：静默收尾
    if (stale) return;           // 已被新的流程接管，不覆盖新状态
    const msg = signalFailureMessage(e);
    ui.setNetRoomCode(null);
    ui.setNetRoomHint('host', `房间码流程失败：${msg}`, 'err');
    fallbackToManual(`房间码连接失败：${msg}`, msg);
  } finally {
    if (signalAbort === ac) {
      signalAbort = null;
      ui.setOnlineButtonsDisabled(false);
    }
  }
}

/** 客机：按房间码取 offer → 生成应答 → 提交应答（随后由 NetSession 完成直连）。 */
async function onNetJoinRoom(): Promise<void> {
  const code = ui.getNetRoomCode();
  if (code.length !== ROOM_CODE_LENGTH) {
    ui.setNetRoomHint('join', '请输入完整的 4 位房间码', 'err');
    ui.setOnlineStatus('请输入完整的 4 位房间码', 'err');
    return;
  }
  abortSignalFlow();
  const ac = new AbortController();
  signalAbort = ac;
  const s = ensureNet();
  ui.setOnlineButtonsDisabled(true);
  ui.setOnlineStatus(`正在查询房间 ${code}…`, null);
  ui.setNetRoomHint('join', '正在查询房间…', null);
  try {
    const room = await getRoom(code, { signal: ac.signal });
    if (ac.signal.aborted) return;
    if (!room.offer) throw new Error('房间内未找到邀请码，请让房主重新生成房间码');
    ui.setOnlineStatus('已找到房间，正在生成应答…', null);
    ui.setNetRoomHint('join', '已找到房间，正在生成应答…', null);
    const answer = await s.createAnswer(room.offer);
    if (ac.signal.aborted) return;
    ui.setOnlineStatus('正在提交应答，建立直连…', null);
    ui.setNetRoomHint('join', '正在提交应答，建立直连…', null);
    await submitAnswer(code, answer, { signal: ac.signal });
    if (ac.signal.aborted) return;
    audio.play('uiClick');
    ui.setNetRoomHint('join', '应答已提交，正在建立直连…', 'ok');
    ui.setOnlineStatus('应答已提交，正在建立直连…', null);
  } catch (e) {
    if (isAbortError(e)) return;
    if (signalAbort !== ac) return;
    const msg = signalFailureMessage(e);
    ui.setNetRoomHint('join', `加入房间失败：${msg}`, 'err');
    fallbackToManual(`加入房间失败：${msg}`, msg);
  } finally {
    if (signalAbort === ac) {
      signalAbort = null;
      ui.setOnlineButtonsDisabled(false);
    }
  }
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
  if (campaign.isInRun() || campaign.hasBlockingOverlay()) campaign.abortToIdle();
  closeArmoryModal();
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
  titleRoster.refresh();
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
  selP1 = mode === 'guest' ? 'dash' : titleRoster.selectedId;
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
    ui.renderMechSelect(idx, hoverMech, true, selCore);
    menu.setSelected(MECH_ORDER.indexOf(hoverMech));
  } else if (key === 'p2') {
    const idx = MECH_ORDER.indexOf(selP2);
    ui.renderSelectHeader({ cur: selStep + 1, total, title: `选择${p2Label}机甲`, sub: `${selectMode === 'single' ? 'AI 对手' : 'P2'} · 赤刃 / 雷炮 / 铁壁 / 疾影` });
    ui.renderMechSelect(idx, hoverMech, true, selCore);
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
    p1Core: selCore, p2Core: pickAiCore(selP2),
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
    p1Core: selCore,
    p2Core: (selectMode === 'single' || selectMode === 'pve') ? pickAiCore(selP2) : undefined,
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
    net?.sendControl({ t: 'start', p1: cfg.p1, p2: cfg.p2, mapId: cfg.mapId, bestOf: cfg.bestOf, rule: cfg.rule, p1Core: cfg.p1Core });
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
  impactDir.reset();
  hitSparks.reset();
  impactHud.resetCombo();
  if (tpsActive() && battle) {
    tpsCtrl.faceTarget(battle.fighters[0], battle.fighters[1]);
  }
  if (fpActive() && battle) {
    fpCtrl.faceTarget(battle.fighters[0], battle.fighters[1]);
    fpCtrl.resetKicks();
  }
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

function handleImpact(ev: ImpactEvent, isReplay: boolean): void {
  const vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
  const [px, py] = projectToScreen(ev.x, ev.y, ev.z);
  const u = px / vw, v = 1 - py / vh;
  const ownIdx = battleCfg?.mode === 'guest' ? 1 : 0;
  const isSelfVictim = !!battleCfg && ev.targetIdx === ownIdx;
  const inFp = fpActive();
  let screenAngle = 0;
  if (ev.dirX !== 0 || ev.dirZ !== 0) {
    const [qx, qy] = projectToScreen(ev.x + ev.dirX, ev.y, ev.z + ev.dirZ);
    screenAngle = Math.atan2(py - qy, qx - px);
  }
  if (ev.kind === 'ko') {
    if (!(inFp && isSelfVictim)) hitSparks.burst(ev.x, ev.y, ev.z, ev.accent, 1.0);
    impactDir.ko(u, v, ev.color);
  } else if (ev.kind === 'ult') {
    if (!(inFp && ev.attackerIdx === ownIdx)) hitSparks.burst(ev.x, ev.y, ev.z, ev.color, 0.72);
    impactDir.ultimate(u, v, ev.color);
    if (battle && ev.skill && (!isReplay || !replayClean)) {
      const f = battle.fighters[ev.attackerIdx];
      if (f) impactHud.cutIn(ev.attackerIdx === 0 ? 0 : 1, f.mech, f.def.name, ev.skill, ev.color, ev.accent);
    }
  } else if (ev.kind === 'surge') {
    if (!(inFp && ev.attackerIdx === ownIdx)) hitSparks.burst(ev.x, ev.y, ev.z, ev.accent, 0.6);
    impactDir.surge(u, v, ev.accent);
  } else if (ev.kind === 'parry') {
    if (!inFp) {
      hitSparks.hit(ev.x, ev.y, ev.z, {
        color: 0x9ff4ff, power: 1.0, heavy: true, crit: false, blocked: false,
        screenAngle, edged: false, dirX: -ev.dirX, dirZ: -ev.dirZ,
      });
    }
    impactDir.parry(u, v);
  } else if (inFp && isSelfVictim) {
    // 第一人称自身受击：跳过糊脸的 3D 火花贴图与强全屏闪烁，改用干净的屏幕边缘方向指示与轻度后处理脉冲
    impactDir.hit(u, v, {
      power: Math.min(0.55, ev.power * 0.4), heavy: false, crit: false,
      blocked: ev.kind === 'block', ult: false, color: ev.accent,
    });
  } else {
    const pScale = inFp ? 0.72 : 0.85;
    hitSparks.hit(ev.x, ev.y, ev.z, {
      color: ev.accent, power: ev.power * pScale, heavy: ev.heavy, crit: ev.crit,
      blocked: ev.kind === 'block', screenAngle, edged: ev.edged, dirX: ev.dirX, dirZ: ev.dirZ,
    });
    impactDir.hit(u, v, {
      power: ev.power, heavy: ev.heavy, crit: ev.crit,
      blocked: ev.kind === 'block', ult: ev.ult, color: ev.accent,
    });
    if (!isReplay && ev.kind === 'hit' && battleCfg) {
      if (ev.attackerIdx === ownIdx) impactHud.comboHit(ev.combo, ev.dmg, ev.accent);
    }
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
    if (fpActive() && ownIdx === 0) {
      fpCtrl.triggerHurt(dirX, dirZ, blocked, heavy);
      ui.hitDir(fpCtrl.hitEdgeAngle(dirX, dirZ), blocked, heavy);
      return;
    }
    const [sx, sy] = projectToScreen(tg.x, tg.y + 1.0, tg.z);
    const [ax, ay] = projectToScreen(tg.x - dirX * 2, tg.y + 1.0, tg.z - dirZ * 2);
    const ang = Math.atan2(ay - sy, ax - sx);
    if (Math.hypot(ax - sx, ay - sy) < 1) return;
    ui.hitDir(ang, blocked, heavy);
  },
  flash: (c, a, d) => { if (ui.getSettings().flash) ui.flash(c, Math.min(0.12, a * (fpActive() ? 0.35 : 0.6)), d); },
  cam: (kind, x, z, power) => {
    if (kind === 'parry') camRig.punchIn(Math.min(0.12, 0.09 * power), 0.34);
    else if (kind === 'slam') { camRig.pushDown(Math.min(1, 0.55 * power), 0.4); camRig.punchIn(0.05 * power, 0.3); }
    else if (kind === 'finisher') camRig.punchIn(Math.min(0.13, 0.065 * power), 0.34);
    else if (kind === 'ko') { camRig.punchIn(0.12, 0.5); camRig.biasFocus(x, z, 0.8, 1.2); }
    else if (kind === 'explode') { camRig.punchIn(Math.min(0.09, 0.045 * power), 0.3); if (power > 0.9) camRig.pushDown(0.35 * power, 0.32); }
  },
  impact: (ev) => handleImpact(ev, false),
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
  onSupply: (kind, podKind, by) => {
    const label = podKind === 'heal' ? '灵枢修复舱' : podKind === 'charge' ? '太虚聚能舱' : '炽炎超频舱';
    if (kind === 'spawn') ui.toast(`空投补给已降落：${label}`);
    else ui.toast(`${by === 0 ? 'P1' : 'P2'} 夺取了 ${label}`);
  },
  onSuddenDeath: () => {
    ui.announcer('SUDDEN DEATH', 'timeup', '缩圈开始 · 决出胜负', 1500);
  },
  onAnalytic: (type, data) => {
    const mode = battleCfg?.mode;
    if (!mode || mode === 'replay') return;
    // FP feedback: own hits / blocked hits / perfect parries flash the crosshair hit-marker + camera kick
    if (fpActive() && (type === 'hit' || type === 'block' || type === 'perfect_block') && Number(data?.by) === 0) {
      if (type === 'hit') fpCtrl.triggerHit('hit', Number(data?.dmg ?? 0));
      else if (type === 'block') fpCtrl.triggerHit('block', Number(data?.dmg ?? 0));
      else fpCtrl.triggerHit('parry', 0);
    }
    if (mode === 'training') {
      if (type === 'buffer_consumed' || type === 'buffer_expired' || type === 'buffer_rejected') {
        noteTrainingBufferEvent(type, data);
        refreshTrainingPanel();
        return;
      }
      trackAnalytic(type, data);
      return;
    }
    trackAnalytic(type, data);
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
  impact: (ev) => handleImpact(ev, true),
};

function destroyBattle(): void {
  prewarmSeq++;
  pendingEnterBattle = false;
  fpCtrl.exitLock();
  tpsCtrl.exitLock();
  fpCtrl.disposeViewmodel();
  fpCtrl.resetKicks();
  document.body.classList.remove('fp-mode');
  showArenaLoading(false);
  document.body.classList.remove('training-mode', 'replay-mode', 'replay-clean');
  replayEndHandled = false;
  replayShotPending = false;
  replayUiAcc = 0;
  trainPaused = false;
  trainPanelAcc = 0;
  trainInputHistory.clear();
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
  impactDir.reset();
  hitSparks.reset();
  impactHud.setVisible(false);
  if (battle) {
    artDirector.detachEnvironment();
    battle.dispose();
    battle = null;
  }
}

/** v3.0 Campaign: launch a real-player 3D battle for the encounter picked on the run map / boss rush. */
function startCampaignBattle(spec: LaunchCampaignBattleSpec): void {
  const bossId = campaign.activeBossId;
  const foeMech: MechId = bossId ? ALL_BOSS_DEFS[bossId].baseMech : 'tank';
  startBattle({
    p1: spec.mech,
    p2: foeMech,
    mapId: spec.mapId,
    mode: 'campaign',
    difficulty: 1,
    bestOf: 1,
    seed: spec.seed,
    record: false,
    p1Core: selCore,
    p2Core: pickAiCore(foeMech),
    campaignRisk: spec.risk,
    campaignFinale: spec.isFinale,
  });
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
    if (cfg.mode === 'campaign') {
      state = 'battle';
      battle!.frozen = false;
      ui.showHud(true);
      audio.startAmbient(cfg.mapId);
      const boss = campaign.activeBossHandle;
      const risk = cfg.campaignRisk ?? campaign.heat.riskLevel;
      if (boss) {
        ui.announcer(boss.brain.def.name, 'round', `${boss.brain.def.title} · Risk ${risk}`, ROUND_INTRO_HOLD);
      } else {
        const kind = campaign.activeNode?.kind;
        ui.announcer(kind === 'elite' ? '残影精英' : '遭遇战', 'round', `第 ${campaign.graph.currentAct} 幕 · Risk ${risk}`, ROUND_INTRO_HOLD);
      }
      input.clearTransient();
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
  if (cfg.mode === 'training') {
    // 训练调试层 / 实验室面板的首次绘制也放到遮罩后面，避免进训练场第一帧集中出管线
    document.body.classList.add('training-mode');
    menus.showTrainPanel(true);
  }

  const build = (): void => {
    if (seq !== prewarmSeq) return;
    setupBattleEnv(cfg.mapId, cfg.mode === 'campaign' && cfg.campaignFinale === true);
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
      p1Core: cfg.p1Core,
      p2Core: cfg.p2Core,
      net: {
        sendInput: (inp) => net?.sendInput(inp),
        sendSnapshot: (snap) => net?.sendSnapshot(snap),
      },
    });
    battle.frozen = true;
    battle.setFxQuality(quality);
    // v3.0 Campaign: equip rule core/cards/relics, carry HP over, apply skin preset and spawn
    // the encounter's minion pack or campaign boss on the freshly built arena (before warm-up draw).
    if (cfg.mode === 'campaign') campaign.onBattleCreated(battle);
    battle.setInputBuffer(settings.extendBuffer ? 0.45 : 0.3);
    battle.reduceSlowmo = !settings.slowmo;
    const bnd = battle.arena.bounds;
    camRig.setMap(bnd.type === 'circle' ? bnd.r : Math.max(bnd.hw, bnd.hd));
    refitBattleShadow();
    input.setLockOn(false);
    input.clearTransient();
    artDirector.attachEnvironment(battle.arena.environment, cfg.mapId);
    audio.play('uiClick');
    const warm = battle;
    // HUD paint warm-up runs while the WebGL programs link: show the HUD behind the veil,
    // cycle every transient skin once, then hide it again before the veil lifts.
    const warmHud = isReplay ? Promise.resolve() : (async (): Promise<void> => {
      ui.showHud(true);
      try { await warmHudPaint(); } finally { ui.showHud(false); }
    })();
    void Promise.all([prewarmBattleScene(), warmHud]).then(() => {
      if (seq !== prewarmSeq) return;
      // Warm draw behind the veil: uploads geometry/textures and fills the shadow map so the
      // first VS / battle frames have no first-use GPU stalls. Hidden pools are revealed for
      // this one draw so their pipelines are created now instead of during the first cast.
      updateBattleCamera(1 / 60);
      activeScene = scene;
      activeCamera = camera;
      const restoreHidden = warm.revealHiddenForWarmup();
      renderActive();
      restoreHidden();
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
  const isCampaign = battleCfg?.mode === 'campaign';
  // Campaign runs can't restart a single encounter or re-pick a mech mid-run: only Resume / Abandon to title.
  document.getElementById('pause-restart')?.classList.toggle('hidden', isCampaign);
  document.getElementById('pause-select')?.classList.toggle('hidden', isCampaign);
  if (isCampaign) {
    const kindLabel = campaign.activeBossId
      ? (campaign.activeBossHandle?.brain.def.name ?? '首领战')
      : '遭遇战';
    ui.setPauseMeta(`战役第 ${campaign.graph.currentAct} 幕 · Risk ${campaign.heat.riskLevel} · ${kindLabel}`);
  } else {
    const boName = battle.bestOf === 5 ? '五局三胜' : '三局两胜';
    ui.setPauseMeta(`第 ${battle.round} 回合 · BO${battle.bestOf} ${boName} · 大比分 ${battle.wins[0]} : ${battle.wins[1]}`);
  }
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
  if (fpActive()) fpCtrl.requestLock();
  else if (tpsActive()) tpsCtrl.requestLock();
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
  if (mode === 'campaign') return; // Campaign encounters are resolved by CampaignController.stepActiveBattle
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
    const pveGrade = computeResultGrade({ won: cleared > 0, dealt: r.p1.dealt, maxCombo: r.p1.maxCombo, clearedWaves: cleared });
    ui.showResult({
      grade: pveGrade,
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
  const grade = computeResultGrade({ won: playerWon, dealt: me.dealt, maxCombo: me.maxCombo });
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
    grade,
    total: Math.round(r.duration),
  };

  const rewardLines = buildRewardLines(mr, titlesBefore);
  ui.showResult({
    grade,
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
  let topReason = '';
  let topCount = 0;
  for (const [k, v] of Object.entries(st.bufferRejectReasons)) {
    if (v > topCount) { topCount = v; topReason = k; }
  }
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
      slamAttempts: st.slamAttempts,
      slamDiveHits: st.slamDiveHits,
      slamLandHits: st.slamLandHits,
      slamWhiffs: st.slamWhiffs,
      slamFollowups: st.slamFollowups,
      slamPunished: st.slamPunished,
      bufferConsumed: st.bufferConsumed,
      bufferExpired: st.bufferExpired,
      bufferRejected: st.bufferRejected,
      bufferTopReason: topReason ? `${trainBufferReasonLabel(topReason)} ×${topCount}` : '',
    },
    history: trainingHistoryRows(),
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
    p1Core: selCore, p2Core: pickAiCore('tank'),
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
  const a = battle.fighters[0];
  const own = battle.fighters[ownIdx];
  const foe = battleCfg.mode === 'campaign' ? battle.primaryTargetOf(own) : battle.fighters[1 - ownIdx];
  // Campaign multi-enemy encounters mirror the current primary target into the P2 HUD slots.
  const b = battleCfg.mode === 'campaign' ? foe : battle.fighters[1];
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
    p1Ammo: own.ammo, p1MaxAmmo: own.maxAmmo, p1Overheat: own.overheatT, p1OverheatMax: own.overheatMax, p1FuryT: own.furyT,
  });
  ui.setVignetteLow(own.alive && own.hp / own.maxHp < 0.3);
  if (battleCfg.mode !== 'replay') {
    if (battleCfg.mode === 'pve') {
      const pi = battle.getPveInfo();
      ui.updateFieldHud(null, pi ? { wave: pi.wave, kills: pi.kills, risk: pi.risk } : null, null);
    } else if (battleCfg.mode === 'campaign') {
      const left = battle.enemiesOf(own).length;
      ui.updateFieldHud(null, null, `战役 · 第 ${campaign.graph.currentAct}/4 幕 · Risk ${campaign.heat.riskLevel} · 剩余目标 ${left}`);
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

// 离开页面（关闭 / 刷新 / 跳转）时中止房间码轮询，不留悬挂请求
window.addEventListener('pagehide', () => { abortSignalFlow(); });

// 后台标签页的定时器会被浏览器节流：提示房主保持本页在前台（不中止轮询，方便切去聊天软件发房间码）
document.addEventListener('visibilitychange', () => {
  if (!hostRoomCode) return;
  const online = document.getElementById('modal-online');
  if (!online || online.classList.contains('hidden')) return;
  if (document.hidden) {
    ui.setNetRoomHint('host', '页面在后台时轮询会变慢，请保持本页在前台', null);
  } else {
    ui.setNetRoomHint('host', `等待对方输入房间码 ${hostRoomCode}…`, null);
  }
});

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
    if (telemetryHandle) return; // privacy consent requires an explicit choice
    if (armoryHandle) { closeArmoryModal(); return; }
    if (campaign.hasBlockingOverlay()) {
      // Esc only backs out of pre-battle staging overlays (Heat Pact / first map before any fight);
      // mid-run overlays must be resolved through their own buttons (or abandon from the pause menu).
      if (campaign.phase === 'heat_pact' || (campaign.phase === 'map' && state === 'title')) {
        audio.play('uiClick');
        goTitle();
      }
      return;
    }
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
  if (menus.anyOpen() || ui.anyModalOpen() || campaign.hasBlockingOverlay() || armoryHandle || telemetryHandle) return;
  if (state === 'battle') {
    if (battleCfg?.mode === 'replay' && e.code === 'KeyC') { onReplayBarAction('clean'); return; }
    if (battleCfg && (battleCfg.mode === 'host' || battleCfg.mode === 'guest') && e.code === 'KeyG') {
      audio.play('uiMove');
      menus.openSignalWheel();
      return;
    }
    if (e.code === 'KeyV' && battleCfg && battleCfg.mode !== 'guest' && battleCfg.mode !== 'replay') {
      cycleBattleCameraMode();
      return;
    }
    if (e.code === 'Tab' && battle) {
      const nextId = battle.cycleLockTarget(0, 1);
      tpsCtrl.lockedTargetId = nextId;
      if (nextId >= 0) input.setLockOn(true);
      return;
    }
    if (fpActive() && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {
      fpCtrl.adjustSens(e.code === 'BracketRight' ? 1 : -1);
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

let stageDragId: number | null = null;
let stageDragX = 0;
function isStageInteractiveTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return !!el.closest('button, a, input, select, textarea, .title-left, .mech-cards, .diff-cards, .mech-detail, .panel-head, .panel-foot, .modal-card, .modal-box, .title-topbar, .title-onboard, #ui-root');
}
window.addEventListener('pointerdown', (e) => {
  if (state === 'vs') { skipVs(); return; }
  if ((state !== 'title' && state !== 'select') || e.button !== 0) return;
  if (menus.anyOpen() || ui.anyModalOpen() || isStageInteractiveTarget(e.target)) return;
  stageDragId = e.pointerId;
  stageDragX = e.clientX;
  menu.dragStart();
  document.body.classList.add('stage-dragging');
});
window.addEventListener('pointermove', (e) => {
  if (stageDragId === null || e.pointerId !== stageDragId) return;
  const dx = e.clientX - stageDragX;
  stageDragX = e.clientX;
  menu.dragMove(dx);
});
function endStageDrag(e: PointerEvent): void {
  if (stageDragId === null || e.pointerId !== stageDragId) return;
  stageDragId = null;
  menu.dragEnd();
  document.body.classList.remove('stage-dragging');
}
window.addEventListener('pointerup', endStageDrag);
window.addEventListener('pointercancel', endStageDrag);
window.addEventListener('dblclick', (e) => {
  if (state !== 'title' && state !== 'select') return;
  if (menus.anyOpen() || ui.anyModalOpen() || isStageInteractiveTarget(e.target)) return;
  menu.resetOrbit();
});
document.addEventListener('fullscreenchange', () => ui.setFullscreenUi(!!document.fullscreenElement));

// ============================================================
// Resize
// ============================================================
function onResize(): void {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  camRig.setAspect(w / h);
  impactDir.setAspect(w / h);
  menu.resize(w / h, w, h);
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
  if (impactPass) {
    const on = activeScene === scene && impactDir.active;
    impactPass.enabled = on;
    if (on) impactDir.apply(impactPass.uniforms as typeof ImpactShader.uniforms, renderer.domElement.width, renderer.domElement.height);
  }
  composer.render();
}

const initSettings = ui.getSettings();
audio.setVolumes(initSettings.master, initSettings.music, initSettings.sfx);
input.setKeymap(initSettings.keymap);
camRig.setRoll(initSettings.camRot);
impactDir.allowFlash = initSettings.flash;
impactDir.allowMotion = initSettings.shake;
document.body.classList.toggle('cb-friendly', initSettings.colorblind);
document.body.classList.add(`dmg-${initSettings.dmgSize}`);
document.body.classList.toggle('hud-no-dmg', !initSettings.showDmg);
document.body.classList.toggle('hud-debug', initSettings.hudDebug);
document.body.style.setProperty('--hud-scale', String(initSettings.hudScale));
document.body.style.setProperty('--hud-alpha', String(initSettings.hudAlpha));
activeScene = menu.scene;
activeCamera = menu.camera;
buildPost(initSettings.quality);
goTitle();
ensureTitleBar();
maybeMountTelemetryConsent();
bootDone('systems');

// Debug handle for automated smoke tests — development builds only; stripped from production.
if (import.meta.env.DEV) {
  (window as unknown as { __vanta: unknown }).__vanta = {
    getState: () => state,
    getBattle: () => battle,
    getBattleCfg: () => battleCfg,
    getCampaign: () => campaign,
    getDemoGate: () => demoGate,
    getSteam: () => steam,
    getSkyDome: () => (skyDome ? { biome: skyDome.biome, tris: skyDome.tris } : null),
    getUi: () => ui,
    getInput: () => input,
    getCamRig: () => camRig,
    getFp: () => fpCtrl.getDebugState(),
    fpHit: (kind: 'hit' | 'crit' | 'block' | 'parry', dmg = 10) => fpCtrl.triggerHit(kind, dmg),
    getMenus: () => menus,
    getMeta: () => meta,
    getAudio: () => audio,
    getPerf: () => perf,
    getRenderer: () => renderer,
    getScene: () => scene,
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
  const modalBlocking = ui.anyModalOpen() || menus.anyOpen() || !!focusTrap.current
    || campaign.hasBlockingOverlay() || armoryHandle !== null || telemetryHandle !== null;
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
  impactDir.update(dt);
  hitSparks.update(dt);
  impactHud.setVisible(state === 'battle' || state === 'result');
  impactHud.update(impactDir.fallbackLines, impactDir.fallbackInk, quality === 'low' || !composer);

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
    if (battleCfg.mode === 'campaign') {
      // v3.0 Campaign: player-driven real 3D battle; CampaignController steps boss brain / affixes
      // and resolves victory into CardReward / Intermission / Ending overlays (freezing the sim while an overlay is up).
      const camBattle = battle;
      const overlayOpen = campaign.hasBlockingOverlay();
      if (!overlayOpen && campaign.isInCombat() && !camBattle.frozen) {
        camBattle.update(dt, buildMouseInput(0), empty);
        campaign.stepActiveBattle(dt, camBattle);
        input.endFrame();
      }
      if (state === 'battle' && battle === camBattle) {
        updateHud();
        ui.showHud(!campaign.hasBlockingOverlay());
        updateBattleCamera(dt);
        activeScene = scene;
        activeCamera = camera;
      } else {
        // Defeat returned to title or the next encounter is being prepared: show the stage this frame.
        menu.update(dt);
        activeScene = menu.scene;
        activeCamera = menu.camera;
      }
    } else if (battleCfg.mode === 'replay') {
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
  syncTitleBarChrome();
  syncFpView();
  renderActive();
  if (replayShotPending && battle && battleCfg?.mode === 'replay') saveReplayShot();
}
requestAnimationFrame(frame);
void bootReveal(fontReady).then(() => {
  const qs = new URLSearchParams(window.location.search);
  const joinCode = normalizeRoomCode(qs.get('join') ?? qs.get('room') ?? '');
  if (joinCode.length === ROOM_CODE_LENGTH) openOnlineModal();
});
