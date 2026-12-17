import * as THREE from 'three';
import { MECHS, DIFFS, BATTLE_TIME, type MechId, type MapId, type Difficulty, type MechDef, type DiffDef } from './config';
import { createArena, hazardCycle, type ArenaRuntime, type HazardDef, type Obstacle, type JumpPadDef } from './arena';
import { MechRig, type RigAnim, type RigClip } from './models';
import { FxSystem } from './fx';
import { emptyInput, type InputState } from './input';
import { createAI, updateAI, type AIController } from './ai';
import { artCueBus } from './art/ArtCueBus';
import type { ArtCueType } from './art/types';
import {
  MECH_MOBILITY, integrateVertical, BODY_HEIGHT, BODY_CENTER, MAX_PROPULSION,
  PROP_REGEN_DELAY, LANDING_RECOVERY_FAST, type AirMobility, type VerticalStepResult,
} from './physics/VerticalMovement';
import { supportBelow, currentGround, landingSurface, ceilingBlock, pushOutOfSolids, updraftAt } from './physics/GroundQuery';
import { isOneWay, isSolid, updateMovingPlatforms, initPlatforms } from './physics/Collider3D';
import { meleeHits, blastHits, groundAoeHits, downwardMeleeHits } from './combat/HitQuery3D';
import {
  SLAM_TUNING, type SlamMech, type SlamTuning,
  AIM_ASSIST, pickAimAssistTarget, aimAssistTurn, slamTrackAdjust,
  bufferWindow, canCancel, attackKindFor, hitstopFor, hitstopTimeFor, hitstunDecay,
  shouldForceSlam, mergeShake, hitSoundFor, shakeFor,
  type AttackKind, type AttackOutcome,
} from './combat/CombatTuning';
import { LandingDecal } from './art/vertical/LandingDecal';
import { ThrusterFX } from './art/vertical/ThrusterFX';
import { AerialTrail } from './art/vertical/AerialTrail';
import { CombatTrails } from './art/vfx/CombatTrails';
import { Rng } from './sim/Rng';
import { applyVfxPreset } from './art/VfxPresets';
import { normalizeRule, type BattleRule } from './sim/Rules';
import { REPLAY_CHECKPOINT_INTERVAL, StateHasher } from './sim/Version';
import { ReplayRecorder, ReplayCursor, packInput, unpackInput, type PackedInput, type ReplayData } from './meta/Replays';
import { PVE_RISKS, pveWaveDef, rollPveUpgrades, type PveWaveDef } from './pve/Pve';
import {
  createDummyState, createTrainingStats,
  type DummyMode, type DummyState, type TrainingStats, type TrainingEvent, type TrainingEventView, type DummyRecording,
} from './training/Training';

export type FighterState = 'idle' | 'attack' | 'skill' | 'dash' | 'hurt' | 'dead';
const STATE_LIST: FighterState[] = ['idle', 'attack', 'skill', 'dash', 'hurt', 'dead'];

export type DmgKind = 'normal' | 'crit' | 'block' | 'dot' | 'heal' | 'info';

/** Outcome of a single applyDamage() call. */
export type DamageResult = 'hit' | 'blocked' | 'parried' | 'miss';

export type GameEvent =
  | { k: 'dmg'; x: number; y: number; z: number; t: string; kind: DmgKind; dx?: number; dz?: number }
  | { k: 'burst'; x: number; y: number; z: number; c: number; n: number; sp: number; life?: number; sz?: number; g?: number }
  | { k: 'sparks'; x: number; y: number; z: number; c: number; n: number; sp: number; dx: number; dy: number; dz: number; cone?: number; life?: number; sz?: number; g?: number }
  | { k: 'ring'; x: number; z: number; c: number; r0: number; r1: number; life: number; y?: number }
  | { k: 'slash'; x: number; z: number; yaw: number; c: number; range: number; arc: number; life?: number; y?: number; pitch?: number }
  | { k: 'flashfx'; x: number; y: number; z: number; c: number; size: number; life?: number; core?: number }
  | { k: 'lightfx'; x: number; y: number; z: number; c: number; i: number; d?: number }
  | { k: 'sound'; n: string }
  | { k: 'shake'; m: number }
  | { k: 'flash'; c: string; a: number; d: number }
  | { k: 'explode'; x: number; z: number; r: number; c: number; y?: number }
  | { k: 'obj'; n: 'spawn' | 'captured'; o: number; x: number; z: number }
  | { k: 'ctrl'; b: number; x: number; z: number };

export type CamCue = 'parry' | 'slam' | 'finisher' | 'ko' | 'explode';

/** Presentation-only impact beat (hit spark / post FX / combo meter / cut-in). Never feeds back into the sim. */
export interface ImpactEvent {
  kind: 'hit' | 'block' | 'parry' | 'ko' | 'ult' | 'surge';
  x: number; y: number; z: number;
  dirX: number; dirZ: number;
  /** 0..2 */
  power: number;
  attackerIdx: number;
  targetIdx: number;
  heavy: boolean;
  crit: boolean;
  /** hit dealt by an ultimate (R) */
  ult: boolean;
  combo: number;
  dmg: number;
  color: number;
  accent: number;
  /** melee attacker → blade streaks */
  edged: boolean;
  /** ultimate cast: skill display name */
  skill?: string;
}

/** Fighter input-buffer slots; used by training analytics + input history (v2.3.0). */
export type BufferField =
  | 'bufBasic' | 'bufDash' | 'bufQ' | 'bufE' | 'bufR' | 'bufJump' | 'bufDown' | 'bufGrab' | 'bufOd' | 'diveBuf';

/** Buffer slot → InputHistory action id (see src/training/InputHistory ACTION_LABEL). */
export const BUFFER_EVENT_ACTION: Record<BufferField, string> = {
  bufBasic: 'basic', bufDash: 'dash', bufQ: 'skillQ', bufE: 'skillE', bufR: 'skillR',
  bufJump: 'jump', bufDown: 'down', bufGrab: 'grab', bufOd: 'overdrive', diveBuf: 'dive',
};

export interface PveWaveInfo {
  wave: number;
  risk: number;
  hp: number;
  maxHp: number;
  /** upgrade ids offered for this clear */
  pool: string[];
}

export interface PveWaveStartInfo {
  wave: number;
  risk: number;
  title: string;
  sub: string;
  affix: string;
  elite: boolean;
  boss: boolean;
  mech: MechId;
}

export interface BattleHooks {
  sound(n: string): void;
  shake(m: number): void;
  damageNumber(x: number, y: number, z: number, text: string, kind: DmgKind, dirX?: number, dirZ?: number): void;
  flash(color: string, alpha: number, dur: number): void;
  cam?(kind: CamCue, x: number, z: number, power: number): void;
  /** Presentation-only impact beat for hit sparks / post FX / combo HUD / ultimate cut-in. */
  impact?(ev: ImpactEvent): void;
  /** Attacker → target direction of a hit for the HUD edge indicator. */
  hitDir?(targetIdx: number, dirX: number, dirZ: number, blocked: boolean, heavy: boolean): void;
  onEnd?(r: BattleResult): void;
  /** A single round just ended (KO or timeout); match may continue. */
  onRoundDecided?(info: { round: number; winner: number; reason: 'ko' | 'time' }): void;
  /** Round scored; fires after the KO beat when the match is not over yet. */
  onRoundEnd?(info: RoundInfo): void;
  /** Next round is about to start after the break (countdown begins). */
  onRoundStart?(info: RoundStartInfo): void;
  /** Training lab: the player landed a hit on the dummy. */
  onTrainingHit?(ev: TrainingEvent): void;
  /** PvE: a wave was cleared, the upgrade choice modal should open. */
  onPveWave?(info: PveWaveInfo): void;
  /** PvE: a new wave started. */
  onPveWaveStart?(info: PveWaveStartInfo): void;
  /** Neutral objective (capture core) events. */
  onObjective?(kind: 'spawn' | 'captured', owner: number): void;
  /** Control console overloaded: hazards surged (or bonus granted when the map has no timed hazards). */
  onConsole?(by: number): void;
  /** Timer ran out with a close health gap → sudden death started. */
  onSuddenDeath?(): void;
  /** Lightweight gameplay analytics tap. */
  onAnalytic?(type: string, data?: Record<string, number | string>): void;
  /** Contextual coaching toast (blocked input, cooldown still running, …). */
  hint?(text: string, kind: 'cooldown' | 'resource' | 'guard' | 'info'): void;
}

export interface FighterResult {
  mech: MechId; dealt: number; taken: number; hp: number; maxHp: number;
  maxCombo: number; parries: number; blocks: number; guardBreaks: number; airHits: number;
  /** KOs finished off by arena hazards shortly after this fighter's last hit. */
  envKills: number;
}

export interface RoundResult {
  round: number;
  winner: number; // 0 p1, 1 p2, -1 draw
  reason: 'ko' | 'time';
  duration: number;
  p1Hp: number;
  p2Hp: number;
}

export interface RoundInfo {
  round: number;
  winner: number;
  reason: 'ko' | 'time';
  wins: [number, number];
  bestOf: number;
  /** bitmask of players at match point: 1 = p1, 2 = p2, 3 = both */
  matchPoint: number;
  draw: boolean;
}

export interface RoundStartInfo {
  round: number;
  bestOf: number;
  wins: [number, number];
  matchPoint: number;
  replay: boolean;
}

export interface BattleResult {
  winner: number; // 0 p1, 1 p2, -1 draw
  reason: 'ko' | 'time';
  p1: FighterResult;
  p2: FighterResult;
  duration: number;
  /** cumulative damage dealt per second of battle */
  curve: [number[], number[]];
  bestOf: number;
  wins: [number, number];
  rounds: RoundResult[];
}

export type BattleMode = 'single' | 'sandbox' | 'host' | 'guest' | 'training' | 'pve' | 'replay' | 'ugc';

export interface BattleOptions {
  p1: MechId;
  p2: MechId;
  mapId: MapId;
  mode: BattleMode;
  difficulty?: Difficulty;
  /** Match length: best of 3 by default; 5 for finals / friend rooms. Odd, 1–9. */
  bestOf?: number;
  hooks: BattleHooks;
  net?: {
    sendInput?(inp: InputState): void;
    sendSnapshot?(snap: Snapshot): void;
  };
  /** Optional custom rule multipliers (online rooms / UGC). */
  rule?: Partial<BattleRule>;
  /** Deterministic seed; generated when omitted. */
  seed?: number;
  /** Record fixed-step logical inputs for replay. */
  record?: boolean;
  /** Replay mode: data to play back. */
  replay?: ReplayData;
  /** PvE options (mode === 'pve'). */
  pve?: { risk: number; seed: number };
  /** Custom health multiplier (UGC rules). */
  hpMul?: number;
  /** Headless balance / demo: drive P1 with its own seeded AI controller (single/ugc modes). */
  p1AI?: boolean;
}

export interface Fighter {
  idx: number;
  mech: MechId;
  def: MechDef;
  radius: number;
  x: number; z: number; yaw: number;
  vx: number; vz: number; // knock velocity
  // vertical movement body (structurally a VerticalBody so integrateVertical accepts it)
  y: number; vy: number; grounded: boolean; groundId: number;
  jumpCount: number; airDashCount: number;
  jumpHoldT: number; coyoteT: number; landingT: number;
  fastFall: boolean; airHitstun: number; launchT: number; hovering: boolean;
  prop: number; maxProp: number; propDelay: number;
  fallSpeedScale: number; dropThroughT: number;
  airDash: boolean;
  // combat vertical extras
  comboHits: number; comboTakenT: number; knockdown: boolean; airTechCd: number; jumpPadCd: number;
  hp: number; maxHp: number;
  energy: number; maxEnergy: number;
  state: FighterState; stateT: number;
  attackT: number; attackHitDone: boolean; attackDur: number;
  comboStep: number; comboTimer: number; basicCd: number;
  bufBasic: number; bufDash: number; bufQ: number; bufE: number; bufR: number; bufJump: number; bufDown: number; bufGrab: number; bufOd: number;
  prevGuard: boolean;
  /** 0 basic, 1 grab / guard-crush, 2 air slam */
  attackMove: number;
  /** true once this action connected (drives the after-hit cancel ladder) */
  actionHit: boolean;
  /** true when this action was blocked (drives the after-block cancel policy) */
  actionBlocked: boolean;
  /** air-slam per-airtime state */
  diveUsed: boolean; diveHit: boolean; diveStartT: number; diveTargetId: number; diveBuf: number;
  /** short early armor granted during slam startup (tank) */
  slamArmor: number;
  /** assisted aim point captured at melee startup (first-frame aim assist) */
  atkAimX: number; atkAimZ: number; atkAssist: boolean;
  /** perfect-parry window remaining on a fresh guard press / post-parry counter bonus */
  parryT: number; parryCounterT: number;
  /** overdrive gauge (0..100), active time, per-round usage flags, ready-pulse timer */
  od: number; odT: number; odUsed: boolean; burstUsed: boolean; odReadyT: number;
  grabCd: number;
  bestCombo: number; parries: number; blocks: number; guardBreaks: number; airHits: number; envKills: number;
  /** last non-DOT attacker + timestamp, so hazard finishes can be credited (envKills) */
  lastHitByIdx: number; lastHitByT: number;
  skills: number[];
  dashCd: number; invuln: number;
  slowT: number; slowMul: number;
  hitFlash: number;
  castSkill: number; castT: number; castStage: number;
  castDirX: number; castDirZ: number;
  castAimX: number; castAimZ: number; castAimY: number;
  guard: boolean; guardBreakT: number; regenDelay: number;
  drT: number; drVal: number;
  speedT: number;
  fortT: number; fortPulse: number;
  /** falcon 羽披折跃 fire-rate buff timer */
  hasteT: number;
  /** wolf 月下围猎 buff timer */
  huntT: number;
  /** anvil 熔炉加压 heat 0..100 (140 with a_heat_cap) + time since last hit */
  heat: number; heatDecayT: number;
  /** falcon 隼眼标记 stored on the marked target (markBy = falcon idx) */
  markSt: number; markBy: number; markT: number; markDecay: number;
  /** wolf 猎杀印记 stored on the marked target (huntBy = wolf idx) */
  huntSt: number; huntBy: number;
  dashDirX: number; dashDirZ: number;
  aimX: number; aimY: number; aimZ: number;
  spinActive: boolean;
  alive: boolean; deadT: number;
  dealt: number; taken: number;
  dotTick: number; padCd: number;
  /** pve / custom-rule multipliers (default 1) */
  dmgMul: number; speedMul: number;
  /** neutral objective buff timer (faster skills + slight speed for 12s) */
  objBuffT: number;
  elite: boolean; boss: boolean;
  sdTick: number;
  moveAmt: number; speed: number; lastX: number; lastZ: number;
  // net interpolation targets (guest)
  netX: number; netY: number; netZ: number; netYaw: number;
  rig: MechRig;
}

interface Projectile {
  id: number; owner: number; kind: 'bolt' | 'rail' | 'bomb';
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  gravity: number;
  speed: number; damage: number; knock: number; radius: number;
  launch: number; airStun: number;
  pierce: boolean; life: number; color: number; mesh: THREE.Object3D;
  /** falcon rail: damage multiplier applied after each pierce; stop on heavy targets when set */
  pierceDecay: number; pierceHeavyStop: boolean;
  trailT: number; hitSet: number[];
  // bomb / lobbed arc
  sx: number; sz: number; tx: number; tz: number; y0: number; ty: number; t: number; dur: number;
}

interface Aoe {
  id: number; owner: number; x: number; z: number; r: number;
  delay: number; t: number; damage: number; knock: number;
  color: number; slow: number; slowDur: number; launch: number; airStun: number;
  mesh: THREE.Group; fill: THREE.Mesh; matFill: THREE.MeshBasicMaterial; matRing: THREE.MeshBasicMaterial;
}

/** anvil 定音落锤 ground burn zone: periodic DOT while fighters stand inside. */
interface BurnZone {
  id: number; owner: number; x: number; z: number; r: number;
  dur: number; t: number; acc: number; tick: number; damage: number; color: number;
  mesh: THREE.Object3D; fill: THREE.Mesh; matFill: THREE.MeshBasicMaterial; matRing: THREE.MeshBasicMaterial;
}

interface FighterSnap {
  x: number; z: number; yaw: number; hp: number; en: number;
  st: number; stT: number; aT: number; cs: number; cT: number; cst: number;
  sk: number[]; dcd: number; inv: number; sT: number; sM: number; fl: number;
  dr: number; sp: number; ft: number; al: number; dt: number; g: number; gb: number; dl: number; tk: number;
  // vertical state
  y: number; vy: number; gr: number; gi: number; jc: number; adc: number; lt: number; ah: number;
  pr: number; ff: number; ad: number; hov: number; cm: number;
  // M1 combat state
  od: number; odt: number; odu: number; bu: number; pt: number; pc: number; gcd: number; am: number;
  bc: number; pa: number; bl: number; gbk: number; aih: number; ek: number;
  // air-slam state (optional for older/partial snapshots)
  dvU?: number; dvH?: number; dvT?: number; dvG?: number; dvB?: number; sa?: number; ab?: number;
  aax?: number; aaz?: number; aas?: number;
  // new mech kit state (optional for older/partial snapshots)
  hst?: number; hun?: number; ht?: number; mst?: number; mby?: number; hstk?: number;
}

interface ProjSnap {
  id: number; o: number; kind: 'bolt' | 'rail' | 'bomb';
  x: number; y: number; z: number; vx: number; vy: number; vz: number; gv: number; c: number; r: number;
  t: number; dur: number; sx: number; sz: number; tx: number; tz: number; y0: number; ty: number;
}

interface AoeSnap { id: number; o: number; x: number; z: number; r: number; delay: number; t: number; c: number }

export interface Snapshot {
  tm: number; tl: number; over: number; winner: number; reason: string;
  fs: FighterSnap[];
  ps: ProjSnap[];
  as: AoeSnap[];
  ob: number[];
  ev: GameEvent[];
  // match / round state
  rd: number; ws: [number, number]; mo: number; bo: number; re: number;
  /** sudden death seconds remaining (0 = inactive) */
  sd?: number;
  /** objective [stateIndex, progress*100, owner, t*10, slot] */
  oc?: number[];
  /** control console hp (0 = down) */
  cc?: number;
  res?: BattleResult;
}

const FIXED = 1 / 60;
/** Beat after the round-deciding KO / timeout before the round is scored. */
const ROUND_END_DELAY = 1.9;
/** Total pause on the round result before the next round intro starts. */
const ROUND_BREAK_DELAY = 3.3;
const INPUT_BUFFER = 0.3;
const PARRY_WINDOW = 0.15;
const GRAB_WINDUP = 0.2;
const GRAB_RECOVERY = 0.42;
const AIR_SLAM_MAX_T = 0.7;
const OD_MAX = 100;
const OD_DUR = 6;
const OD_BURST_COST = 50;
const SUDDEN_DUR = 20;
const SUDDEN_DMG = 8;
const OBJ_R = 2.8;
const OBJ_WARN = 2.0;
const OBJ_BUFF = 12;
const OBJ_CAPTURE_RATE = 1 / 3.4;
const CTRL_HP = 80;
const CTRL_RESPAWN = 28;
const TRAIN_RECORD_STEPS = 240;
const OBJ_STATES: ObjectiveState['state'][] = ['idle', 'warn', 'active', 'captured'];

type ObjectiveState = { state: 'idle' | 'warn' | 'active' | 'captured'; t: number; x: number; z: number; r: number; prog: number; owner: number; slot: number };
type CtrlState = { x: number; z: number; hp: number; maxHp: number; alive: boolean; respawnT: number; r: number; hitT: number };
type SuddenState = { total: number; t: number; r0: number; r1: number };
type PveState = { risk: number; seed: number; wave: number; upgrades: string[]; clearing: boolean; clearT: number; notified: boolean; kills: number; waveDef: PveWaveDef | null };

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach(m => m.dispose());
    else if (mat) mat.dispose();
  });
}

function angleDiff(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const colorCache = new Map<number, THREE.Color>();
function C(hex: number): THREE.Color {
  let c = colorCache.get(hex);
  if (!c) { c = new THREE.Color(hex); colorCache.set(hex, c); }
  return c;
}

/** States that can be interrupted into a jump / re-launch reaction. */
function isNeutralOrActing(state: FighterState): boolean {
  return state === 'idle' || state === 'attack' || state === 'skill' || state === 'dash';
}

interface ProjPoolSlot {
  mesh: THREE.Group;
  haloMat: THREE.MeshBasicMaterial;
  inUse: boolean;
}

interface AoePoolSlot {
  group: THREE.Group;
  fill: THREE.Mesh;
  ring: THREE.Mesh;
  matFill: THREE.MeshBasicMaterial;
  matRing: THREE.MeshBasicMaterial;
  inUse: boolean;
}

const PROJ_POOL_SIZE: Record<'bolt' | 'rail' | 'bomb', number> = { bolt: 8, rail: 3, bomb: 6 };
const AOE_POOL_SIZE = 8;

function createProjMesh(kind: 'bolt' | 'rail' | 'bomb'): { mesh: THREE.Group; haloMat: THREE.MeshBasicMaterial } {
  const g = new THREE.Group();
  let haloMat: THREE.MeshBasicMaterial;
  if (kind === 'rail') {
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 3.0), haloMat);
    g.add(core, halo);
  } else {
    const s = kind === 'bomb' ? 1.7 : 1;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16 * s, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.36 * s, 12, 10), haloMat);
    g.add(core, halo);
  }
  return { mesh: g, haloMat };
}

function createAoeSlot(): AoePoolSlot {
  const group = new THREE.Group();
  const matFill = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 40), matFill);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.045;
  const matRing = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 56), matRing);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  group.add(fill, ring);
  return { group, fill, ring, matFill, matRing, inUse: false };
}

// ---- breakable obstacle damage stages ----

let crackTexCache: THREE.CanvasTexture | null = null;
let warnTexCache: THREE.CanvasTexture | null = null;

function crackTexture(): THREE.CanvasTexture {
  if (crackTexCache) return crackTexCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  const crack = (x: number, y: number, len: number, ang: number, depth: number): void => {
    let px = x, py = y;
    for (let i = 0; i < len; i++) {
      const step = 5 + Math.random() * 9;
      ang += (Math.random() - 0.5) * 0.9;
      const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
      ctx.strokeStyle = 'rgba(6,4,4,0.92)';
      ctx.lineWidth = Math.max(1, 4.2 - depth * 1.2);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,220,0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px + 1, py + 1); ctx.lineTo(nx + 1, ny + 1); ctx.stroke();
      px = nx; py = ny;
      if (depth < 2 && Math.random() < 0.32) crack(px, py, Math.max(2, len * 0.45), ang + (Math.random() < 0.5 ? 0.8 : -0.8), depth + 1);
    }
  };
  crack(14, 126, 6, -0.9, 0);
  crack(126, 42, 5, 2.4, 0);
  crack(40, 2, 4, 1.2, 1);
  crack(96, 126, 4, -1.7, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.persistent = true;
  crackTexCache = t;
  return t;
}

function warnTexture(): THREE.CanvasTexture {
  if (warnTexCache) return warnTexCache;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.translate(32, 32);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = 'rgba(20,12,6,0.85)';
  ctx.fillRect(-19, -19, 38, 38);
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 4;
  ctx.strokeRect(-19, -19, 38, 38);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(-3.5, -15, 7, 18);
  ctx.fillRect(-3.5, 8, 7, 7);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.persistent = true;
  warnTexCache = t;
  return t;
}

/** Attached damage-state visuals (crack overlays + warning badge) for maps that do not ship their own. */
function ensureObstacleFx(o: Obstacle): NonNullable<Obstacle['dmgFx']> {
  const fx = o.dmgFx ?? (o.dmgFx = { sideMats: [], stage: -1 });
  if (fx.sideMats.length > 0) return fx;
  const h = o.height ?? 2.2;
  const tex = crackTexture();
  const mk = (pw: number, px: number, pz: number, rotY: number): void => {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, h * 0.96), mat);
    m.position.set(px, h * 0.5, pz);
    m.rotation.y = rotY;
    o.mesh.add(m);
    fx.sideMats.push(mat);
  };
  mk(o.hw * 1.92, 0, o.hd + 0.02, 0);
  mk(o.hw * 1.92, 0, -o.hd - 0.02, Math.PI);
  mk(o.hd * 1.92, o.hw + 0.02, 0, Math.PI / 2);
  mk(o.hd * 1.92, -o.hw - 0.02, 0, -Math.PI / 2);
  const sm = new THREE.SpriteMaterial({ map: warnTexture(), transparent: true, opacity: 0, depthWrite: false, depthTest: false });
  const sp = new THREE.Sprite(sm);
  sp.position.set(0, h + 0.62, 0);
  sp.scale.setScalar(0.6);
  sp.visible = false;
  sp.renderOrder = 9;
  o.mesh.add(sp);
  fx.warn = sp; fx.warnMat = sm;
  return fx;
}

/** 4 visual stages for breakables: 完整 ≥75%, 裂纹 ≥50%, 严重破损 ≥25%, 破碎 at 0. */
function applyObstacleStage(o: Obstacle): void {
  if (!o.breakable || !o.alive) return;
  const ratio = o.hp / o.maxHp;
  const stage = ratio > 0.75 ? 0 : ratio > 0.5 ? 1 : ratio > 0.25 ? 2 : 3;
  const fx = ensureObstacleFx(o);
  if (stage === fx.stage) return;
  fx.stage = stage;
  const op = [0, 0.62, 0.86, 1][stage];
  for (const m of fx.sideMats) m.opacity = op;
  if (fx.warn) fx.warn.visible = stage >= 2;
  o.mesh.rotation.z = stage === 0 ? 0 : stage === 1 ? 0.028 : stage === 2 ? 0.055 : 0.085;
  o.mesh.scale.y = 1 - stage * 0.035;
}

export class Battle {
  root = new THREE.Group();
  arena: ArenaRuntime;
  fx = new FxSystem();
  fighters: [Fighter, Fighter];
  time = 0;
  timeLeft = BATTLE_TIME;
  over = false;
  winner = -1;
  reason: 'ko' | 'time' = 'ko';
  overT = 0;
  endSent = false;
  paused = false;
  frozen = false;

  private opts: BattleOptions;
  private projGroup = new THREE.Group();
  private aoeGroup = new THREE.Group();
  private decals = new LandingDecal(8);
  private thrusters = new ThrusterFX();
  private trails = new AerialTrail();
  private combatTrails = new CombatTrails();
  private projectiles: Projectile[] = [];
  private aoes: Aoe[] = [];
  private projPools: Record<'bolt' | 'rail' | 'bomb', ProjPoolSlot[]> = { bolt: [], rail: [], bomb: [] };
  private aoePool: AoePoolSlot[] = [];
  private nextId = 1;
  private acc = 0;
  private inputs: [InputState, InputState] = [emptyInput(), emptyInput()];
  private ai!: AIController;
  private ai1: AIController | null = null;
  private diff: DiffDef;
  private hitstopT = 0;
  private slowmoT = 0;
  private pendingEvents: GameEvent[] = [];
  private netInput: InputState = emptyInput();
  private netPending = { basicPress: false, dash: false, q: false, e: false, r: false, jump: false, quickFall: false, interact: false, overdrive: false };
  private outInput: InputState = emptyInput();
  private sendAcc = 0;
  private snapAcc = 0;
  private result: BattleResult | null = null;
  private curveT = 0;
  private lastSnapTm = 0;
  private dmgCurve: [number[], number[]] = [[0], [0]];

  // ---- rules / determinism / replay ----
  readonly rule: BattleRule;
  readonly seed: number;
  private rng: Rng;
  private recorder: ReplayRecorder | null = null;
  private replayCursor: ReplayCursor | null = null;
  private replayDoneFlag = false;
  /** replay verification counters (v2 checkpoints + final hash) */
  private replayMismatchCount = 0;
  private replayHashChecked = 0;
  private replayFinalChecked = false;
  private replayFinalOk = true;
  /** playback speed multiplier for replay mode (0.5 / 1 / 2) */
  replaySpeed = 1;
  /** input buffer window in seconds (extended by accessibility settings) */
  private bufferT = INPUT_BUFFER;
  // ---- per-step merged camera shake accumulator (§7.2) ----
  private shakeAcc = 0;
  private shakeSum = 0;
  private shakeCount = 0;
  private inStep = false;

  // ---- training lab ----
  dummyMode: DummyMode = 'stand';
  trainingInfinite = true;
  /** Training lab: keep the player's energy / propulsion / dash filled. */
  trainingInfRes = false;
  trainingSpeed = 1;
  private dummyState: DummyState = createDummyState();
  private trainingStats: TrainingStats = createTrainingStats();
  private trainingView: TrainingEventView = {
    basic: 0, skills: [0, 0, 0], slams: 0, dashHits: 0, totalDealt: 0, maxCombo: 0,
    airHits: 0, parries: 0, guardBreaks: 0, blockedHits: 0,
  };
  private trainingRec: DummyRecording | null = null;
  trainingRecording: DummyRecording | null = null;
  trainingPlaying = false;
  private trainingPlayIdx = 0;
  private trainingPlayStep = 0;
  private trainingSaved: { p1: Record<string, number>; p2: Record<string, number> } | null = null;
  // training slam diagnostics (player 0): whiff-punish and follow-up tracking
  private lastSlamWasWhiff = false;
  private lastSlamWhiffT = -100;
  private lastSlamPendingFollowup = false;
  private lastSlamFollowupDone = false;
  private lastSlamHitT = -100;
  hitboxesOn = false;
  private debugGroup: THREE.Group | null = null;
  private debugFoeRing: THREE.Mesh | null = null;
  private debugPlayerRing: THREE.Mesh | null = null;
  private debugArc: THREE.Mesh | null = null;
  private debugArcPivot: THREE.Object3D | null = null;
  private debugArcKey = '';
  private debugAimLine: THREE.Line | null = null;
  private lastHitDebug: { x: number; z: number; yaw: number; range: number; arc: number; until: number; y: number } | null = null;

  // ---- pve ----
  private pve: PveState | null = null;

  // ---- anvil R forge burn zones ----
  private burnZones: BurnZone[] = [];

  // ---- objective / control console / sudden death ----
  private obj: ObjectiveState | null = null;
  private objGroup: THREE.Group | null = null;
  private objCore: THREE.Mesh | null = null;
  private objRing: THREE.Mesh | null = null;
  private objBeam: THREE.Mesh | null = null;
  private objRingMat: THREE.MeshBasicMaterial | null = null;
  private objCoreMat: THREE.MeshBasicMaterial | null = null;
  private ctrl: CtrlState | null = null;
  private ctrlGroup: THREE.Group | null = null;
  private ctrlMat: THREE.MeshBasicMaterial | null = null;
  private sudden: SuddenState | null = null;
  private suddenGuestT = 0;
  private suddenRing: THREE.Mesh | null = null;
  private suddenWall: THREE.Mesh | null = null;
  private hintCd = 0;

  // ---- match / round state (BO3 by default) ----
  readonly bestOf: number;
  readonly winsNeeded: number;
  round = 1;
  wins: [number, number] = [0, 0];
  matchOver = false;
  private roundEndSent = false;
  private roundHist: RoundResult[] = [];
  private totalDur = 0;

  constructor(scene: THREE.Scene, opts: BattleOptions) {
    this.opts = opts;
    this.diff = DIFFS[opts.difficulty ?? 1];
    this.rule = normalizeRule(opts.rule);
    const seed = opts.replay?.seed ?? opts.seed ?? (((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
    this.seed = (seed || 1) >>> 0;
    this.rng = new Rng(this.seed);
    this.ai = createAI(this.rng);
    if (opts.p1AI) this.ai1 = createAI(new Rng(((this.seed ^ 0x85ebca6b) || 1) >>> 0));
    let bo = Math.max(1, Math.min(9, Math.round(opts.bestOf ?? 3)));
    if (bo > 1 && bo % 2 === 0) bo += 1;
    if (opts.mode === 'pve' || opts.mode === 'training') bo = 1;
    this.bestOf = bo;
    this.winsNeeded = (bo + 1) >> 1;
    this.arena = createArena(opts.mapId);
    this.root.add(this.arena.group);
    this.root.add(this.fx.group);
    this.root.add(this.projGroup);
    this.root.add(this.aoeGroup);
    this.root.add(this.decals.group);
    this.root.add(this.thrusters.group);
    this.root.add(this.trails.group);
    this.root.add(this.combatTrails.group);
    scene.add(this.root);
    this.fighters = [this.makeFighter(0, opts.p1), this.makeFighter(1, opts.p2)];
    this.fx.reset();
    this.decals.reset();
    this.thrusters.reset();
    this.trails.reset();
    this.combatTrails.reset();
    if (opts.mode === 'replay' && opts.replay) {
      this.replayCursor = new ReplayCursor(opts.replay);
      this.frozen = false;
    }
    if (opts.record) this.recorder = new ReplayRecorder();
    if (opts.mode === 'training') this.trainingInfinite = true;
    if (opts.mode === 'pve') {
      const risk = Math.max(0, Math.min(PVE_RISKS.length - 1, Math.round(opts.pve?.risk ?? 0)));
      const pseed = (opts.pve?.seed ?? this.seed) >>> 0;
      this.pve = { risk, seed: pseed, wave: 0, upgrades: [], clearing: false, clearT: 0, notified: false, kills: 0, waveDef: null };
      this.setupPveWave(1);
      this.frozen = false;
    }
    if (this.usesFieldKit()) {
      this.initObjective();
      this.initCtrl();
    }
    this.prepareRenderWarmup();
  }

  /**
   * Pre-create every lazily spawned render object (projectile + AoE pools, breakable crack overlays /
   * warning badges, sudden-death ring + wall, training debug group) so compileAsync and the warm-up
   * draw behind the loading veil cover them; no cast allocates geometry/material at runtime.
   */
  private prepareRenderWarmup(): void {
    for (const kind of ['bolt', 'rail', 'bomb'] as const) {
      const pool = this.projPools[kind];
      for (let i = 0; i < PROJ_POOL_SIZE[kind]; i++) {
        const { mesh, haloMat } = createProjMesh(kind);
        mesh.visible = false;
        this.projGroup.add(mesh);
        pool.push({ mesh, haloMat, inUse: false });
      }
    }
    for (let i = 0; i < AOE_POOL_SIZE; i++) {
      const slot = createAoeSlot();
      slot.group.visible = false;
      this.aoeGroup.add(slot.group);
      this.aoePool.push(slot);
    }
    for (const o of this.arena.obstacles) {
      if (o.breakable) ensureObstacleFx(o);
    }
    this.ensureSuddenVisuals();
    if (this.opts.mode === 'training') this.buildDebugGroup();
  }

  /**
   * Temporarily reveal every hidden non-light object under the battle root so one warm-up draw
   * creates its GPU pipelines, VAOs and uploads its textures behind the loading veil.
   * Returns a restore callback.
   */
  revealHiddenForWarmup(): () => void {
    const hidden: THREE.Object3D[] = [];
    this.root.traverse((o) => {
      if ((o as { isLight?: boolean }).isLight) return;
      if (!o.visible) {
        o.visible = true;
        hidden.push(o);
      }
    });
    return () => { for (const o of hidden) o.visible = false; };
  }

  private usesFieldKit(): boolean {
    const m = this.opts.mode;
    return m === 'single' || m === 'host' || m === 'guest' || m === 'ugc' || m === 'replay';
  }

  /** Scale pooled vertical FX for the low/mid/high quality tiers. */
  private fxQuality: 'low' | 'mid' | 'high' = 'high';
  setFxQuality(q: 'low' | 'mid' | 'high'): void {
    const d = q === 'low' ? 0.4 : q === 'mid' ? 0.72 : 1;
    this.fxQuality = q;
    this.thrusters.density = d;
    this.trails.density = d;
    this.combatTrails.setQuality(q);
    this.fx.setQuality(q);
    for (const f of this.fighters) f.rig.setDetail(q);
  }

  private makeFighter(idx: number, mech: MechId): Fighter {
    const def = MECHS[mech];
    const sp = this.arena.spawns[idx];
    const rig = new MechRig(def, idx === 0);
    rig.setTeam(idx === 0 ? 0 : 1);
    // 反壳描边在 GLB 薄片/武器上会穿模成大块青/红色（被误认为武器过曝）；
    // 对战改用脚下阵营光环 + Fresnel 轮廓色区分队伍，不再绘制描边壳。
    rig.setOutlineVisible(false);
    // 对战观感：热发光往主色回拉 + 压低发光槽位峰值，武器/核心在攻击瞬间不再死白
    rig.setHotGlowBlend(0.55);
    rig.setEnergyGlowScale(0.72);
    rig.setDetail(this.fxQuality);
    this.root.add(rig.group);
    const yaw = idx === 0 ? Math.PI / 2 : -Math.PI / 2;
    const hpMul = Math.max(0.5, Math.min(3, this.opts.hpMul ?? 1));
    const maxHp = Math.round(def.hp * hpMul);
    const f: Fighter = {
      idx, mech, def, radius: def.radius,
      x: sp.x, z: sp.z, yaw,
      vx: 0, vz: 0,
      y: 0, vy: 0, grounded: true, groundId: -1,
      jumpCount: 0, airDashCount: 0,
      jumpHoldT: 0, coyoteT: 0, landingT: 0,
      fastFall: false, airHitstun: 0, launchT: 0, hovering: false,
      prop: MAX_PROPULSION, maxProp: MAX_PROPULSION, propDelay: 0,
      fallSpeedScale: 1, dropThroughT: 0,
      airDash: false,
      comboHits: 0, comboTakenT: 0, knockdown: false, airTechCd: 0, jumpPadCd: 0,
      hp: maxHp, maxHp,
      energy: 45, maxEnergy: 100,
      state: 'idle', stateT: 0,
      attackT: 0, attackHitDone: false, attackDur: 0,
      comboStep: 0, comboTimer: 0, basicCd: 0,
      bufBasic: 0, bufDash: 0, bufQ: 0, bufE: 0, bufR: 0, bufJump: 0, bufDown: 0, bufGrab: 0, bufOd: 0,
      prevGuard: false,
      attackMove: 0, actionHit: false, actionBlocked: false,
      diveUsed: false, diveHit: false, diveStartT: 0, diveTargetId: -1, diveBuf: 0,
      slamArmor: 0,
      atkAimX: idx === 0 ? sp.x + 5 : sp.x - 5, atkAimZ: sp.z, atkAssist: false,
      parryT: 0, parryCounterT: 0,
      od: 0, odT: 0, odUsed: false, burstUsed: false, odReadyT: 0,
      grabCd: 0,
      bestCombo: 0, parries: 0, blocks: 0, guardBreaks: 0, airHits: 0, envKills: 0, lastHitByIdx: -1, lastHitByT: -100,
      skills: [0, 0, 0],
      dashCd: 0, invuln: 0,
      slowT: 0, slowMul: 1,
      hitFlash: 0,
      castSkill: -1, castT: 0, castStage: 0,
      castDirX: 0, castDirZ: 0, castAimX: sp.x, castAimZ: sp.z, castAimY: BODY_CENTER,
      guard: false, guardBreakT: 0, regenDelay: 0,
      drT: 0, drVal: 0,
      speedT: 0,
      fortT: 0, fortPulse: 0,
      hasteT: 0, huntT: 0, heat: 0, heatDecayT: 0,
      markSt: 0, markBy: -1, markT: 0, markDecay: 0,
      huntSt: 0, huntBy: -1,
      dashDirX: 0, dashDirZ: 0,
      aimX: idx === 0 ? sp.x + 5 : sp.x - 5, aimY: BODY_CENTER, aimZ: sp.z,
      spinActive: false,
      alive: true, deadT: 0,
      dealt: 0, taken: 0,
      dotTick: 0, padCd: 0,
      dmgMul: 1, speedMul: 1, objBuffT: 0, elite: false, boss: false, sdTick: 0,
      moveAmt: 0, speed: 0, lastX: sp.x, lastZ: sp.z,
      netX: sp.x, netY: 0, netZ: sp.z, netYaw: yaw,
      rig,
    };
    return f;
  }

  // ================= public API =================

  pushGuestInput(inp: InputState): void {
    this.netInput = inp;
    const p = this.netPending;
    if (inp.basicPress) p.basicPress = true;
    if (inp.dash) p.dash = true;
    if (inp.q) p.q = true;
    if (inp.e) p.e = true;
    if (inp.r) p.r = true;
    if (inp.jump) p.jump = true;
    if (inp.quickFall) p.quickFall = true;
    if (inp.interact) p.interact = true;
    if (inp.overdrive) p.overdrive = true;
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  /** Accessibility: widen (or restore) the input buffer window in seconds. */
  setInputBuffer(sec: number): void {
    this.bufferT = Math.max(0.15, Math.min(0.7, Number.isFinite(sec) ? sec : INPUT_BUFFER));
  }

  /** Accessibility / UGC: disable hitstop & slow-motion step scaling. */
  reduceSlowmo = false;

  update(dt: number, p1Inp: InputState, p2Inp: InputState): void {
    dt = Math.min(dt, 0.1);
    if (this.paused) return;
    this.sendAcc += dt;
    this.snapAcc += dt;
    if (this.hintCd > 0) this.hintCd = Math.max(0, this.hintCd - dt);

    if (this.opts.mode === 'guest') {
      this.guestSendInput(dt, p2Inp);
      this.updateVisuals(dt);
      if (this.over) this.overT += dt;
      this.maybeFinishEnd();
      return;
    }

    if (this.opts.mode === 'replay') {
      this.replayUpdate(dt);
      return;
    }

    // gather inputs
    if (this.frozen) {
      this.inputs[0] = emptyInput();
      this.inputs[1] = emptyInput();
      this.clearEdges();
      for (const f of this.fighters) {
        f.bufBasic = 0; f.bufDash = 0; f.bufQ = 0; f.bufE = 0; f.bufR = 0; f.bufJump = 0; f.bufDown = 0; f.bufGrab = 0; f.bufOd = 0; f.diveBuf = 0;
      }
    } else {
      this.inputs[0] = p1Inp;
      const mode = this.opts.mode;
      if (mode === 'single' || mode === 'ugc' || mode === 'pve') {
        const f1 = this.fighters[0], f2 = this.fighters[1];
        if (this.ai1 && f1.alive) this.inputs[0] = updateAI(f1, f2, this.arena.hazards, this.arena, this.diff, this.ai1, this.time, dt, this.aoes);
        this.inputs[1] = mode === 'pve' && !f2.alive ? emptyInput() : updateAI(f2, f1, this.arena.hazards, this.arena, this.diff, this.ai, this.time, dt, this.aoes);
      } else if (mode === 'training') {
        this.inputs[1] = this.dummyInput(dt);
      } else {
        // host / sandbox: fighter 1 is driven by remote inputs pushed through pushGuestInput()
        const ni = this.netInput;
        const p = this.netPending;
        ni.basicPress = p.basicPress; ni.dash = p.dash; ni.q = p.q; ni.e = p.e; ni.r = p.r;
        ni.jump = p.jump; ni.quickFall = p.quickFall; ni.interact = p.interact; ni.overdrive = p.overdrive;
        p.basicPress = false; p.dash = false; p.q = false; p.e = false; p.r = false; p.jump = false; p.quickFall = false; p.interact = false; p.overdrive = false;
        this.inputs[1] = ni;
      }
      this.captureEdges();
    }

    // timers for feel
    if (this.hitstopT > 0) this.hitstopT = Math.max(0, this.hitstopT - dt);
    if (this.slowmoT > 0) this.slowmoT = Math.max(0, this.slowmoT - dt);

    // while frozen (VS card / countdown) only visuals run; the fight clock must not tick
    if (!this.frozen) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= FIXED && steps < 5) {
        this.acc -= FIXED;
        steps++;
        const scale = this.reduceSlowmo ? 1 : this.slowmoT > 0 ? 0.3 : this.hitstopT > 0 ? 0.12 : 1;
        this.tickStep(scale);
      }
      if (steps >= 5) this.acc = 0;
    }

    this.updateVisuals(dt);

    // host snapshot broadcast
    if (this.opts.mode === 'host' && this.opts.net?.sendSnapshot && this.snapAcc >= 1 / 25) {
      this.snapAcc = 0;
      const snap = this.makeSnapshot();
      this.pendingEvents = [];
      this.opts.net.sendSnapshot(snap);
    }

    this.maybeFinishEnd();
  }

  private tickStep(scale: number): void {
    if (this.recorder) {
      // Quantise the live inputs to exactly what the replay will feed back, so the
      // recorded run and its playback are bit-for-bit identical.
      const pa = packInput(this.inputs[0]);
      const pb = packInput(this.inputs[1]);
      this.recorder.pushPacked(pa, pb, scale);
      this.inputs[0] = unpackInput(pa);
      this.inputs[1] = unpackInput(pb);
    }
    if (this.trainingRec) this.recordTrainingStep();
    this.step(FIXED * scale);
    if (this.recorder && this.recorder.stepCount % REPLAY_CHECKPOINT_INTERVAL === 0) {
      this.recorder.addCheckpoint(this.recorder.stepCount, this.stateHash());
    }
  }

  private replayUpdate(dt: number): void {
    if (this.hitstopT > 0) this.hitstopT = Math.max(0, this.hitstopT - dt);
    if (this.slowmoT > 0) this.slowmoT = Math.max(0, this.slowmoT - dt);
    if (this.replayCursor && !this.replayDoneFlag) {
      this.acc += dt * Math.max(0.1, this.replaySpeed);
      let steps = 0;
      while (this.acc >= FIXED && steps < 5) {
        this.acc -= FIXED;
        steps++;
        const fr = this.replayCursor.next();
        if (!fr) { this.replayDoneFlag = true; break; }
        this.inputs[0] = fr.a;
        this.inputs[1] = fr.b;
        this.captureEdges();
        this.step(FIXED * fr.s);
        const expect = this.replayCursor.checkpointFor(this.replayCursor.index);
        if (expect !== null) {
          this.replayHashChecked++;
          if (this.stateHash() !== expect) this.replayMismatchCount++;
        }
      }
      if (steps >= 5) this.acc = 0;
      if (this.replayDoneFlag || this.replayCursor.done) {
        if (!this.replayFinalChecked) {
          this.replayFinalChecked = true;
          const ok = this.replayCursor.finalHash !== 0 && this.stateHash() === this.replayCursor.finalHash;
          this.replayFinalOk = ok;
          if (!ok) this.replayMismatchCount++;
        }
      }
    }
    this.updateVisuals(dt);
    this.maybeFinishEnd();
  }

  /** Replay mode: all recorded steps consumed. */
  get replayFinished(): boolean {
    return this.replayDoneFlag;
  }

  /** Replay verification: number of checkpoint / final hash mismatches (0 = deterministic match). */
  get replayMismatches(): number {
    return this.replayMismatchCount;
  }
  get replayHashesChecked(): number {
    return this.replayHashChecked;
  }
  get replayDesynced(): boolean {
    return this.replayMismatchCount > 0;
  }

  private static readonly HASH_FIGHTER_NUMS = [
    'x', 'z', 'y', 'yaw', 'vx', 'vz', 'vy', 'groundId', 'jumpCount', 'airDashCount',
    'jumpHoldT', 'coyoteT', 'landingT', 'airHitstun', 'launchT', 'prop', 'propDelay',
    'fallSpeedScale', 'dropThroughT', 'comboHits', 'comboTakenT', 'airTechCd', 'jumpPadCd',
    'hp', 'energy', 'stateT', 'attackT', 'attackDur', 'comboStep', 'comboTimer', 'basicCd',
    'bufBasic', 'bufDash', 'bufQ', 'bufE', 'bufR', 'bufJump', 'bufDown', 'bufGrab', 'bufOd', 'diveBuf',
    'attackMove', 'parryT', 'parryCounterT', 'od', 'odT', 'odReadyT', 'grabCd',
    'dashCd', 'invuln', 'slowT', 'slowMul', 'hitFlash', 'castSkill', 'castT', 'castStage',
    'castDirX', 'castDirZ', 'castAimX', 'castAimZ', 'castAimY', 'guardBreakT', 'regenDelay',
    'drT', 'drVal', 'speedT', 'fortT', 'fortPulse', 'dashDirX', 'dashDirZ',
    'aimX', 'aimY', 'aimZ', 'deadT', 'dealt', 'taken', 'dotTick', 'padCd',
    'dmgMul', 'speedMul', 'objBuffT', 'sdTick', 'lastHitByIdx', 'lastHitByT',
    'diveStartT', 'diveTargetId', 'slamArmor', 'atkAimX', 'atkAimZ',
    'hasteT', 'huntT', 'heat', 'heatDecayT', 'markSt', 'markBy', 'markT', 'markDecay', 'huntSt', 'huntBy',
  ] as const;

  /** Deterministic hash of simulation-relevant state (visuals / presentation FX excluded). */
  stateHash(): number {
    const h = new StateHasher();
    h.num(this.time, 1e4).num(this.timeLeft, 1e4).int(this.round).int(this.wins[0]).int(this.wins[1])
      .bool(this.over).int(this.winner).bool(this.matchOver).int(this.rng.state | 0);
    for (const f of this.fighters) {
      h.str(f.mech).str(f.state);
      h.bool(f.grounded).bool(f.fastFall).bool(f.hovering).bool(f.airDash).bool(f.knockdown)
        .bool(f.attackHitDone).bool(f.actionHit).bool(f.actionBlocked).bool(f.diveUsed).bool(f.diveHit)
        .bool(f.atkAssist).bool(f.odUsed).bool(f.burstUsed)
        .bool(f.guard).bool(f.prevGuard).bool(f.spinActive).bool(f.alive).bool(f.elite).bool(f.boss);
      const rec = f as unknown as Record<string, unknown>;
      for (const k of Battle.HASH_FIGHTER_NUMS) {
        const v = rec[k];
        h.num(typeof v === 'number' ? v : 0, 100);
      }
      for (const s of f.skills) h.num(s, 1000);
    }
    for (const p of this.projectiles) {
      h.int(p.id).int(p.owner).str(p.kind).num(p.x, 100).num(p.y, 100).num(p.z, 100)
        .num(p.vx, 100).num(p.vy, 100).num(p.vz, 100).num(p.life, 1000).bool(p.pierce)
        .num(p.damage, 100).num(p.radius, 100).num(p.pierceDecay, 100).bool(p.pierceHeavyStop).int(p.hitSet.length);
      for (const hs of p.hitSet) h.int(hs);
    }
    for (const z of this.burnZones) {
      h.int(z.id).int(z.owner).num(z.x, 100).num(z.z, 100).num(z.r, 100).num(z.dur, 100)
        .num(z.t, 1000).num(z.acc, 1000).int(z.tick).num(z.damage, 100);
    }
    for (const a of this.aoes) {
      h.int(a.id).int(a.owner).num(a.x, 100).num(a.z, 100).num(a.r, 100).num(a.t, 1000).num(a.delay, 1000)
        .num(a.damage, 100).num(a.slow, 100).num(a.slowDur, 100);
    }
    for (const o of this.arena.obstacles) h.int(o.id).bool(o.alive).num(o.hp, 100);
    for (const pl of this.arena.platforms) h.int(pl.id).num(pl.curX, 100).num(pl.curZ, 100);
    if (this.obj) h.str(this.obj.state).num(this.obj.t, 1000).num(this.obj.prog, 1e4).int(this.obj.owner).int(this.obj.slot);
    if (this.ctrl) h.bool(this.ctrl.alive).num(this.ctrl.hp, 100).num(this.ctrl.respawnT, 1000);
    if (this.sudden) h.num(this.sudden.t, 1000).num(this.sudden.total, 1000);
    return h.value;
  }

  /** Live replay data (only when the battle was created with record: true). */
  getReplayData(meta: Omit<ReplayData, 'v' | 'id' | 'ts' | 'seed' | 'versions' | 'stepCount' | 'frames' | 'checkpoints' | 'finalHash'>): ReplayData | null {
    if (!this.recorder) return null;
    this.recorder.setFinalHash(this.stateHash());
    return this.recorder.finish({ ...meta, seed: this.seed });
  }

  private fighterResult(f: Fighter): FighterResult {
    return {
      mech: f.mech, dealt: Math.round(f.dealt), taken: Math.round(f.taken), hp: Math.max(0, Math.round(f.hp)), maxHp: f.maxHp,
      maxCombo: f.bestCombo, parries: f.parries, blocks: f.blocks, guardBreaks: f.guardBreaks, airHits: f.airHits, envKills: f.envKills,
    };
  }

  /** bitmask of players at match point: 1 = p1, 2 = p2, 3 = both (decider round). */
  private matchPointMask(): number {
    if (this.bestOf <= 1) return 0;
    const need = this.winsNeeded;
    let m = 0;
    if (this.wins[0] === need - 1) m |= 1;
    if (this.wins[1] === need - 1) m |= 2;
    return m;
  }

  /** A single round has been decided (KO or timeout). Ends round simulation. */
  private decideRound(winner: number, reason: 'ko' | 'time'): void {
    if (this.over) return;
    this.over = true;
    this.winner = winner;
    this.reason = reason;
    this.overT = 0;
    this.opts.hooks.onRoundDecided?.({ round: this.round, winner, reason });
  }

  /** Score the finished round once the KO beat has played; ends the match or invites the next round. */
  private resolveRound(): void {
    const f1 = this.fighters[0], f2 = this.fighters[1];
    const dur = BATTLE_TIME - Math.max(0, this.timeLeft);
    this.totalDur += dur;
    this.roundHist.push({
      round: this.round, winner: this.winner, reason: this.reason, duration: dur,
      p1Hp: Math.max(0, Math.round(f1.hp)), p2Hp: Math.max(0, Math.round(f2.hp)),
    });
    if (this.winner >= 0) this.wins[this.winner]++;
    const decided = this.winner >= 0 ? this.wins[this.winner] >= this.winsNeeded : this.bestOf <= 1;
    if (decided) {
      this.matchOver = true;
      this.endSent = true;
      this.dmgCurve[0].push(Math.round(f1.dealt));
      this.dmgCurve[1].push(Math.round(f2.dealt));
      this.result = {
        winner: this.winner, reason: this.reason,
        p1: this.fighterResult(f1),
        p2: this.fighterResult(f2),
        duration: this.totalDur,
        bestOf: this.bestOf, wins: [this.wins[0], this.wins[1]], rounds: this.roundHist.slice(),
        curve: [this.dmgCurve[0].slice(), this.dmgCurve[1].slice()],
      };
      this.opts.hooks.onEnd?.(this.result);
    } else {
      this.roundEndSent = true;
      this.opts.hooks.onRoundEnd?.({
        round: this.round, winner: this.winner, reason: this.reason,
        wins: [this.wins[0], this.wins[1]], bestOf: this.bestOf,
        matchPoint: this.matchPointMask(), draw: this.winner === -1,
      });
    }
  }

  private maybeFinishEnd(): void {
    if (!this.over || this.overT < ROUND_END_DELAY) return;
    if (this.opts.mode === 'guest') {
      // guest: the host decides when the match / round ends; result arrives via snapshot
      if (this.result && !this.endSent) {
        this.endSent = true;
        this.opts.hooks.onEnd?.(this.result);
      }
      return;
    }
    if (this.matchOver) return;
    if (!this.roundEndSent) {
      this.resolveRound();
      return;
    }
    if (this.overT >= ROUND_BREAK_DELAY) this.beginNextRound();
  }

  /** Reset per-round fighter state; match-long stats (dealt/taken/…) persist. */
  private resetFighter(f: Fighter): void {
    const sp = this.arena.spawns[f.idx];
    const yaw = f.idx === 0 ? Math.PI / 2 : -Math.PI / 2;
    f.x = sp.x; f.z = sp.z; f.yaw = yaw;
    f.vx = 0; f.vz = 0;
    f.y = 0; f.vy = 0; f.grounded = true; f.groundId = -1;
    f.jumpCount = 0; f.airDashCount = 0;
    f.jumpHoldT = 0; f.coyoteT = 0; f.landingT = 0;
    f.fastFall = false; f.airHitstun = 0; f.launchT = 0; f.hovering = false;
    f.prop = MAX_PROPULSION; f.propDelay = 0;
    f.fallSpeedScale = 1; f.dropThroughT = 0;
    f.airDash = false;
    f.comboHits = 0; f.comboTakenT = 0; f.knockdown = false; f.airTechCd = 0; f.jumpPadCd = 0;
    f.hp = f.maxHp;
    f.energy = 45;
    f.state = 'idle'; f.stateT = 0;
    f.attackT = 0; f.attackHitDone = false; f.attackDur = 0;
    f.comboStep = 0; f.comboTimer = 0; f.basicCd = 0;
    f.bufBasic = 0; f.bufDash = 0; f.bufQ = 0; f.bufE = 0; f.bufR = 0; f.bufJump = 0; f.bufDown = 0; f.bufGrab = 0; f.bufOd = 0; f.diveBuf = 0;
    f.prevGuard = false;
    f.attackMove = 0; f.actionHit = false; f.actionBlocked = false;
    f.diveUsed = false; f.diveHit = false; f.diveStartT = 0; f.diveTargetId = -1; f.slamArmor = 0;
    f.atkAssist = false; f.atkAimX = f.idx === 0 ? sp.x + 5 : sp.x - 5; f.atkAimZ = sp.z;
    f.parryT = 0; f.parryCounterT = 0;
    f.od = 0; f.odT = 0; f.odUsed = false; f.burstUsed = false; f.odReadyT = 0;
    f.grabCd = 0;
    f.skills[0] = 0; f.skills[1] = 0; f.skills[2] = 0;
    f.dashCd = 0; f.invuln = 0;
    f.slowT = 0; f.slowMul = 1;
    f.hitFlash = 0;
    f.castSkill = -1; f.castT = 0; f.castStage = 0;
    f.castDirX = 0; f.castDirZ = 0; f.castAimX = sp.x; f.castAimZ = sp.z; f.castAimY = BODY_CENTER;
    f.guard = false; f.guardBreakT = 0; f.regenDelay = 0;
    f.drT = 0; f.drVal = 0;
    f.objBuffT = 0; f.sdTick = 0;
    f.speedT = 0;
    f.fortT = 0; f.fortPulse = 0;
    f.hasteT = 0; f.huntT = 0; f.heat = 0; f.heatDecayT = 0;
    f.markSt = 0; f.markBy = -1; f.markT = 0; f.markDecay = 0;
    f.huntSt = 0; f.huntBy = -1;
    f.dashDirX = 0; f.dashDirZ = 0;
    f.aimX = f.idx === 0 ? sp.x + 5 : sp.x - 5; f.aimY = BODY_CENTER; f.aimZ = sp.z;
    f.spinActive = false;
    f.alive = true; f.deadT = 0;
    f.dotTick = 0; f.padCd = 0;
    f.moveAmt = 0; f.speed = 0; f.lastX = sp.x; f.lastZ = sp.z;
    f.lastHitByIdx = -1; f.lastHitByT = -100;
    f.netX = sp.x; f.netY = 0; f.netZ = sp.z; f.netYaw = yaw;
  }

  /** Host/single/local: reset arena, hazards, platforms, breakables and fighters for the next round. */
  private beginNextRound(): void {
    const replay = this.winner === -1;
    this.clearProjectiles();
    this.clearAoes();
    this.nextId = 1;
    this.fx.reset();
    this.decals.reset();
    this.thrusters.reset();
    this.trails.reset();
    this.combatTrails.reset();
    this.time = 0;
    this.timeLeft = BATTLE_TIME;
    this.acc = 0;
    this.curveT = 0;
    this.hitstopT = 0;
    this.slowmoT = 0;
    this.shakeAcc = 0; this.shakeSum = 0; this.shakeCount = 0; this.inStep = false;
    this.lastSlamWasWhiff = false; this.lastSlamPendingFollowup = false;
    this.resetFieldKit();
    initPlatforms(this.arena.platforms, 0);
    for (const o of this.arena.obstacles) {
      if (!o.breakable) continue;
      o.alive = true;
      o.hp = o.maxHp;
      o.mesh.visible = true;
      const fx = o.dmgFx;
      if (fx) {
        fx.stage = -1;
        if (fx.warn) fx.warn.visible = false;
        for (const m of fx.sideMats) m.opacity = 0;
      }
      applyObstacleStage(o);
    }
    if (!replay) this.round++;
    this.over = false;
    this.overT = 0;
    this.winner = -1;
    this.reason = 'ko';
    this.roundEndSent = false;
    this.pendingEvents = [];
    this.netPending = { basicPress: false, dash: false, q: false, e: false, r: false, jump: false, quickFall: false, interact: false, overdrive: false };
    this.outInput = emptyInput();
    this.sendAcc = 0;
    this.snapAcc = 0;
    this.ai = createAI(this.rng);
    this.frozen = this.opts.mode !== 'replay';
    for (const f of this.fighters) this.resetFighter(f);
    this.opts.hooks.onRoundStart?.({
      round: this.round, bestOf: this.bestOf, wins: [this.wins[0], this.wins[1]],
      matchPoint: this.matchPointMask(), replay,
    });
  }

  dispose(): void {
    this.projectiles = [];
    this.aoes = [];
    this.burnZones = [];
    for (const kind of ['bolt', 'rail', 'bomb'] as const) {
      for (const s of this.projPools[kind]) disposeObject3D(s.mesh);
    }
    for (const s of this.aoePool) disposeObject3D(s.group);
    this.projPools = { bolt: [], rail: [], bomb: [] };
    this.aoePool = [];
    for (const f of this.fighters) f.rig.dispose();
    for (const g of [this.debugGroup, this.objGroup, this.ctrlGroup]) {
      if (g) { disposeObject3D(g); g.removeFromParent(); }
    }
    for (const m of [this.suddenRing, this.suddenWall]) {
      if (m) { disposeObject3D(m); m.removeFromParent(); }
    }
    this.debugGroup = null; this.objGroup = null; this.ctrlGroup = null;
    this.suddenRing = null; this.suddenWall = null;
    this.fx.dispose();
    this.decals.dispose();
    this.thrusters.dispose();
    this.trails.dispose();
    this.combatTrails.dispose();
    this.arena.dispose();
    this.root.removeFromParent();
  }

  // ================= events =================

  private emit(ev: GameEvent): void {
    // same-step shakes are merged into a single impulse emitted once per simulation step
    if (ev.k === 'shake' && this.inStep) {
      this.applyShake(ev.m);
      return;
    }
    this.consumeEvent(ev);
    if (this.opts.mode === 'host') {
      if (this.pendingEvents.length < 120) this.pendingEvents.push(ev);
    }
  }

  private accumulateShake(m: number): void {
    if (!(m > 0)) return;
    this.shakeAcc = Math.max(this.shakeAcc, m);
    this.shakeSum += m;
    this.shakeCount++;
  }

  private applyShake(m: number): void {
    if (this.inStep) {
      this.accumulateShake(m);
      return;
    }
    this.opts.hooks.shake(m);
  }

  private flushShake(): void {
    if (this.shakeCount <= 0) {
      this.shakeAcc = 0; this.shakeSum = 0;
      return;
    }
    const m = mergeShake(this.shakeAcc, this.shakeSum, this.shakeCount);
    this.shakeAcc = 0; this.shakeSum = 0; this.shakeCount = 0;
    if (m > 0) {
      this.opts.hooks.shake(m);
      if (this.opts.mode === 'host' && this.pendingEvents.length < 120) this.pendingEvents.push({ k: 'shake', m });
    }
  }

  /** Visual-only art cue (drives environment FX / decals / vegetation impulses). */
  private cue(type: ArtCueType, x: number, z: number, extra?: { y?: number; color?: number; power?: number; dirX?: number; dirZ?: number }): void {
    const dir = extra && extra.dirX !== undefined ? new THREE.Vector3(extra.dirX, 0, extra.dirZ ?? 0) : undefined;
    artCueBus.emit({ type, position: new THREE.Vector3(x, extra?.y ?? 1.0, z), direction: dir, color: extra?.color, power: extra?.power ?? 1 });
  }

  private consumeEvent(ev: GameEvent): void {
    switch (ev.k) {
      case 'dmg': this.opts.hooks.damageNumber(ev.x, ev.y, ev.z, ev.t, ev.kind, ev.dx, ev.dz); break;
      case 'burst': this.fx.burst(ev.x, ev.y, ev.z, ev.c, ev.n, ev.sp, ev.life ?? 0.5, ev.sz ?? 0.16, ev.g ?? 9); break;
      case 'sparks': this.fx.burstDir(ev.x, ev.y, ev.z, ev.c, ev.n, ev.sp, ev.dx, ev.dy, ev.dz, ev.cone ?? 0.55, ev.life ?? 0.32, ev.sz ?? 0.14, ev.g ?? 7); break;
      case 'ring': this.fx.ring(ev.x, ev.z, ev.c, ev.r0, ev.r1, ev.life, ev.y ?? 0.06); break;
      case 'slash': this.fx.slash(ev.x, ev.z, ev.yaw, ev.c, ev.range, ev.arc, ev.life ?? 0.22, ev.y ?? 1.0, ev.pitch ?? 0); break;
      case 'flashfx': this.fx.flash(ev.x, ev.y, ev.z, ev.c, ev.size, ev.life ?? 0.13, ev.core ?? 0); break;
      case 'lightfx': this.fx.lightFlash(ev.x, ev.y, ev.z, ev.c, ev.i, ev.d ?? 20); break;
      case 'sound': this.opts.hooks.sound(ev.n); break;
      case 'shake': this.applyShake(ev.m); break;
      case 'flash': this.opts.hooks.flash(ev.c, ev.a, ev.d); break;
      case 'explode': {
        const ey = ev.y ?? 0;
        const pw = Math.min(1.6, ev.r / 2.8);
        applyVfxPreset(this.fx, ev.r >= 2.3 ? 'hit_cannon_explosion_large' : 'hit_cannon_explosion_small', {
          x: ev.x, y: ey, z: ev.z, r: ev.r, power: pw, color: ev.c,
        });
        this.opts.hooks.sound('explosion');
        this.applyShake(0.45 + pw * 0.25);
        this.opts.hooks.flash('#ffffff', 0.06 + 0.04 * pw, 0.12);
        this.opts.hooks.cam?.('explode', ev.x, ev.z, pw);
        this.cue('explosion', ev.x, ev.z, { y: ey + 0.8, color: ev.c, power: pw });
        break;
      }
      case 'obj': this.opts.hooks.onObjective?.(ev.n, ev.o); break;
      case 'ctrl': this.opts.hooks.onConsole?.(ev.b); break;
    }
  }

  // ================= simulation =================

  private step(dt: number): void {
    this.inStep = true;
    if (this.over) {
      this.overT += dt;
      for (const f of this.fighters) {
        if (!f.alive) f.deadT += dt;
        f.vx *= Math.exp(-6 * dt); f.vz *= Math.exp(-6 * dt);
        this.moveStep(f, f.vx * dt, f.vz * dt);
        if (f.alive) this.moveVertical(f, MECH_MOBILITY[f.mech], dt, { hovered: false, cut: false, justFastFell: false });
      }
      this.flushShake();
      this.inStep = false;
      return;
    }
    this.time += dt;
    const timed = this.opts.mode !== 'training' && this.opts.mode !== 'pve';
    if (timed) this.timeLeft -= dt;
    this.curveT += dt;
    if (this.curveT >= 1) {
      this.curveT -= 1;
      this.dmgCurve[0].push(Math.round(this.fighters[0].dealt));
      this.dmgCurve[1].push(Math.round(this.fighters[1].dealt));
    }
    updateMovingPlatforms(this.arena.platforms, this.time);

    for (const f of this.fighters) this.updateFighter(f, dt);
    if (this.opts.mode === 'training' && this.trainingInfRes) {
      const p = this.fighters[0];
      if (p.alive) {
        p.energy = p.maxEnergy;
        p.prop = p.maxProp;
        p.dashCd = 0;
        if (!p.odUsed && p.odT <= 0) p.od = OD_MAX;
      }
    }
    this.separateFighters();
    this.updateHazards(dt);
    this.updateProjectiles(dt);
    this.updateAoes(dt);
    this.updateBurnZones(dt);
    if (this.usesFieldKit() && this.opts.mode !== 'guest') {
      this.updateObjective(dt);
      this.updateCtrl(dt);
    }
    if (this.sudden) this.updateSudden(dt);
    if (this.pve) this.updatePve(dt);

    if (timed && this.timeLeft <= 0 && !this.over) this.onTimeUp();
    this.flushShake();
    this.inStep = false;
  }

  private onTimeUp(): void {
    const f1 = this.fighters[0], f2 = this.fighters[1];
    const r1 = f1.hp / f1.maxHp, r2 = f2.hp / f2.maxHp;
    // close health gap → sudden death shrink ring instead of an instant decision
    if (!this.sudden && Math.abs(r1 - r2) < 0.12) {
      const b = this.arena.bounds;
      const maxR = b.type === 'circle' ? b.r : Math.min(b.hw, b.hd);
      this.sudden = { total: SUDDEN_DUR, t: 0, r0: maxR * 0.9, r1: maxR * 0.34 };
      this.timeLeft = SUDDEN_DUR;
      this.emit({ k: 'sound', n: 'hazard' });
      this.emit({ k: 'flash', c: '#ff6a4a', a: 0.2, d: 0.35 });
      this.opts.hooks.onSuddenDeath?.();
      this.opts.hooks.onAnalytic?.('sudden_death');
      return;
    }
    this.sudden = null;
    this.slowmoT = 0.6;
    this.emit({ k: 'sound', n: 'ko' });
    this.emit({ k: 'flash', c: '#ffffff', a: 0.25, d: 0.3 });
    this.opts.hooks.onAnalytic?.('time_up');
    this.decideRound(Math.abs(r1 - r2) < 0.005 ? -1 : r1 > r2 ? 0 : 1, 'time');
  }

  private clearEdges(): void {
    for (const inp of this.inputs) {
      inp.basicPress = false; inp.dash = false; inp.q = false; inp.e = false; inp.r = false;
      inp.jump = false; inp.quickFall = false; inp.interact = false; inp.overdrive = false;
    }
  }

  // latch edge presses once per rendered frame so taps are never lost to fixed-step
  // quantization, hitstop, or recovery frames; they fire as soon as the fighter can act
  private captureEdges(): void {
    const bt = this.bufferT;
    for (let i = 0; i < 2; i++) {
      const inp = this.inputs[i];
      const f = this.fighters[i];
      const stunned = f.state === 'hurt' || f.knockdown || !f.alive;
      if (inp.basicPress) {
        if (stunned) this.noteBufferRejected(f, 'stunned', 'basic');
        else f.bufBasic = bufferWindow('basic', bt);
      }
      if (inp.dash) f.bufDash = bufferWindow('dash', bt);
      if (inp.q) {
        if (stunned) this.noteBufferRejected(f, 'stunned', 'skillQ');
        else f.bufQ = bufferWindow('skill', bt);
      }
      if (inp.e) {
        if (stunned) this.noteBufferRejected(f, 'stunned', 'skillE');
        else f.bufE = bufferWindow('skill', bt);
      }
      if (inp.r) {
        if (stunned) this.noteBufferRejected(f, 'stunned', 'skillR');
        else f.bufR = bufferWindow('skill', bt);
      }
      if (inp.jump) f.bufJump = bufferWindow('jump', bt);
      if (inp.quickFall) f.bufDown = bufferWindow('dive', bt);
      if (inp.interact) {
        if (stunned) this.noteBufferRejected(f, 'stunned', 'grab');
        else f.bufGrab = bufferWindow('skill', bt);
      }
      if (inp.overdrive) f.bufOd = bufferWindow('tech', bt);
      // dedicated short dive buffer: down + basic (or down edge + basic) while airborne
      if (f.def.basic.type === 'melee' && !f.grounded && !f.diveUsed && inp.basicPress && (inp.down || inp.quickFall)) {
        f.diveBuf = bufferWindow('dive', bt);
      }
    }
  }

  private noteBufferRejected(f: Fighter, reason: string, action = 'input'): void {
    if (this.opts.mode !== 'training' || f.idx !== 0) return;
    const st = this.trainingStats;
    st.bufferRejected++;
    st.bufferRejectReasons[reason] = (st.bufferRejectReasons[reason] ?? 0) + 1;
    this.opts.hooks.onAnalytic?.('buffer_rejected', { action, reason });
  }

  private noteBufferExpired(f: Fighter): void {
    if (this.opts.mode === 'training' && f.idx === 0) this.trainingStats.bufferExpired++;
  }

  private tickBuffer(f: Fighter, field: BufferField, cur: number, dt: number): number {
    if (cur <= 0) return 0;
    const next = Math.max(0, cur - dt);
    if (next === 0) {
      this.noteBufferExpired(f);
      if (this.opts.mode === 'training' && f.idx === 0) {
        this.opts.hooks.onAnalytic?.('buffer_expired', { action: BUFFER_EVENT_ACTION[field] ?? field });
      }
    }
    return next;
  }

  private useBuffer(
    f: Fighter,
    field: 'bufBasic' | 'bufDash' | 'bufQ' | 'bufE' | 'bufR' | 'bufJump' | 'bufDown' | 'bufGrab' | 'bufOd' | 'diveBuf',
  ): void {
    if (f[field] > 0 && this.opts.mode === 'training' && f.idx === 0) {
      this.trainingStats.bufferConsumed++;
      this.opts.hooks.onAnalytic?.('buffer_consumed', { action: BUFFER_EVENT_ACTION[field] ?? field });
    }
    f[field] = 0;
  }

  /** Clear basic/skill/dive buffers on hitstun, knockdown or parry (tech/burst/dash/air-tech buffers survive). */
  private clearLowPriorityBuffers(f: Fighter, reason: string): void {
    let cleared = false;
    let firstCleared: BufferField | null = null;
    const keys: BufferField[] = [
      'bufBasic', 'bufQ', 'bufE', 'bufR', 'bufDown', 'bufGrab', 'diveBuf',
    ];
    for (const k of keys) {
      if (f[k] > 0) {
        if (!firstCleared) firstCleared = k;
        f[k] = 0;
        cleared = true;
      }
    }
    if (cleared) this.noteBufferRejected(f, reason, firstCleared ? BUFFER_EVENT_ACTION[firstCleared] : 'input');
  }

  private clearActionState(f: Fighter): void {
    f.state = 'idle';
    f.stateT = 0;
    f.attackT = 0;
    f.attackDur = 0;
    f.attackMove = 0;
    f.attackHitDone = false;
    f.actionHit = false;
    f.actionBlocked = false;
    f.diveHit = false;
    f.diveStartT = 0;
    f.slamArmor = 0;
    f.spinActive = false;
    f.atkAssist = false;
  }

  /** Aim pitch from the 3D aim direction: >0 looking up, <0 looking down. */
  private aimPitch(f: Fighter): number {
    const [, ady] = this.aimDir3(f);
    return Math.max(-1, Math.min(1, Math.asin(Math.max(-1, Math.min(1, ady)))));
  }

  private aimDir(f: Fighter): [number, number] {
    const dx = f.aimX - f.x, dz = f.aimZ - f.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.25) return [Math.sin(f.yaw), Math.cos(f.yaw)];
    return [dx / l, dz / l];
  }

  /** Direction from the fighter's weapon height (f.y + 1.35) to the world aim point. */
  private aimDir3(f: Fighter): [number, number, number] {
    const oy = f.y + 1.35;
    const dx = f.aimX - f.x, dy = f.aimY - oy, dz = f.aimZ - f.z;
    const l = Math.hypot(dx, dy, dz);
    if (l < 0.25) return [Math.sin(f.yaw), 0, Math.cos(f.yaw)];
    return [dx / l, dy / l, dz / l];
  }

  private gainProp(f: Fighter, amount: number): void {
    if (!f.alive) return;
    f.prop = Math.min(f.maxProp, f.prop + amount);
  }

  private updateFighter(f: Fighter, dt: number): void {
    const inp = this.inputs[f.idx];
    const mob = MECH_MOBILITY[f.mech];
    if (!f.alive) {
      f.deadT += dt;
      f.vx *= Math.exp(-6 * dt); f.vz *= Math.exp(-6 * dt);
      this.moveStep(f, f.vx * dt, f.vz * dt);
      // training lab: respawn after a short beat so sessions never dead-end
      if (this.opts.mode === 'training' && f.deadT >= 1.2) {
        this.resetFighter(f);
        f.skills[0] = 0; f.skills[1] = 0; f.skills[2] = 0;
      }
      return;
    }
    f.aimX = inp.aimX; f.aimZ = inp.aimZ;
    f.aimY = Number.isFinite(inp.aimY) ? inp.aimY : f.y + BODY_CENTER;

    // ---- statuses / cooldowns ----
    for (let i = 0; i < 3; i++) f.skills[i] = Math.max(0, f.skills[i] - dt);
    f.dashCd = Math.max(0, f.dashCd - dt);
    f.basicCd = Math.max(0, f.basicCd - dt);
    f.invuln = Math.max(0, f.invuln - dt);
    f.guardBreakT = Math.max(0, f.guardBreakT - dt);
    f.comboTimer = Math.max(0, f.comboTimer - dt);
    // all buffers decay every step (including during attack/whiff recovery) so stale presses expire
    f.bufBasic = this.tickBuffer(f, 'bufBasic', f.bufBasic, dt);
    f.bufDash = this.tickBuffer(f, 'bufDash', f.bufDash, dt);
    f.bufQ = this.tickBuffer(f, 'bufQ', f.bufQ, dt);
    f.bufE = this.tickBuffer(f, 'bufE', f.bufE, dt);
    f.bufR = this.tickBuffer(f, 'bufR', f.bufR, dt);
    f.bufJump = this.tickBuffer(f, 'bufJump', f.bufJump, dt);
    f.bufDown = this.tickBuffer(f, 'bufDown', f.bufDown, dt);
    f.bufGrab = this.tickBuffer(f, 'bufGrab', f.bufGrab, dt);
    f.bufOd = this.tickBuffer(f, 'bufOd', f.bufOd, dt);
    f.diveBuf = this.tickBuffer(f, 'diveBuf', f.diveBuf, dt);
    if (f.slamArmor > 0) f.slamArmor = Math.max(0, f.slamArmor - dt);
    if (f.grabCd > 0) f.grabCd = Math.max(0, f.grabCd - dt);
    if (f.parryT > 0) f.parryT = Math.max(0, f.parryT - dt);
    if (f.parryCounterT > 0) f.parryCounterT = Math.max(0, f.parryCounterT - dt);
    if (f.odT > 0) f.odT = Math.max(0, f.odT - dt);
    if (f.od >= OD_MAX && !f.odUsed && f.odT <= 0 && f.odReadyT <= 0) {
      f.odReadyT = 999;
      const col = f.def.accent;
      this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: col, r0: 0.4, r1: 2.4, life: 0.32 });
      this.emit({ k: 'flashfx', x: f.x, y: f.y + 1.2, z: f.z, c: 0xffe6c4, size: 1.5, life: 0.12, core: 0.5 });
      this.emit({ k: 'lightfx', x: f.x, y: f.y + 1.2, z: f.z, c: col, i: 20 });
      this.emit({ k: 'sound', n: 'charge' });
      this.emit({ k: 'dmg', x: f.x, y: f.y + 2.35, z: f.z, t: '超载就绪', kind: 'crit' });
    }
    if (f.landingT > 0) f.landingT = Math.max(0, f.landingT - dt);
    if (f.airTechCd > 0) f.airTechCd = Math.max(0, f.airTechCd - dt);
    if (f.jumpPadCd > 0) f.jumpPadCd = Math.max(0, f.jumpPadCd - dt);
    if (f.dropThroughT > 0) f.dropThroughT = Math.max(0, f.dropThroughT - dt);
    if (f.comboTakenT > 0) { f.comboTakenT -= dt; if (f.comboTakenT <= 0) f.comboHits = 0; }
    if (f.slowT > 0) { f.slowT -= dt; if (f.slowT <= 0) f.slowMul = 1; }
    if (f.speedT > 0) f.speedT -= dt;
    if (f.drT > 0) { f.drT -= dt; if (f.drT <= 0) f.drVal = 0; }
    if (f.regenDelay > 0) f.regenDelay -= dt;
    if (f.objBuffT > 0) f.objBuffT = Math.max(0, f.objBuffT - dt);
    if (f.sdTick > 0) f.sdTick = Math.max(0, f.sdTick - dt);
    if (f.hasteT > 0) f.hasteT = Math.max(0, f.hasteT - dt);
    if (f.huntT > 0) f.huntT = Math.max(0, f.huntT - dt);
    // anvil 熔炉加压: heat cools down after a few seconds without landing hits
    if (f.mech === 'anvil' && f.heat > 0) {
      if (f.heatDecayT > 0) f.heatDecayT = Math.max(0, f.heatDecayT - dt);
      else f.heat = Math.max(0, f.heat - 10 * dt);
    }
    // falcon 隼眼标记: holding the aim on the same target exposes weak points stack by stack
    if (f.mech === 'falcon') {
      const foe = this.fighters[1 - f.idx];
      if (foe.alive) {
        if (foe.markBy !== f.idx) { foe.markBy = f.idx; foe.markSt = 0; foe.markT = 0; foe.markDecay = 0; }
        const [ax, az] = this.aimDir(f);
        const vx = foe.x - f.x, vz = foe.z - f.z;
        const d = Math.hypot(vx, vz);
        const locked = this.inputs[f.idx].lockTarget === true;
        const dot = d > 0.01 ? (ax * vx + az * vz) / d : 1;
        const aiming = d < 30 && (dot > 0.9 || (locked && dot > 0.4));
        const maxSt = this.pveHas(f, 'f_scope') ? 4 : 3;
        if (aiming) {
          foe.markDecay = 0;
          if (foe.markSt < maxSt) {
            foe.markT += dt;
            if (foe.markT >= 0.55) {
              foe.markT -= 0.55;
              foe.markSt++;
              this.emit({ k: 'ring', x: foe.x, z: foe.z, y: foe.y + 1.5, c: f.def.accent, r0: 0.3, r1: 1.15, life: 0.2 });
              this.emit({ k: 'dmg', x: foe.x, y: foe.y + 2.45, z: foe.z, t: `隼眼 ${foe.markSt}`, kind: 'info' });
            }
          } else {
            foe.markT = 0;
          }
        } else {
          foe.markDecay += dt;
          if (foe.markDecay >= 1.1) { foe.markSt = 0; foe.markT = 0; foe.markDecay = 0; }
        }
      }
    }
    if (this.pve && f.idx === 0 && this.pveHas(f, 'g_overclock') && f.od < OD_MAX) {
      f.od = Math.min(OD_MAX, f.od + 5 * dt);
    }

    // tank fortress pulses
    if (f.fortT > 0) {
      f.fortT -= dt;
      f.fortPulse -= dt;
      if (f.fortPulse <= 0) {
        f.fortPulse += 0.8;
        this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: 0x3aa7ff, r0: 0.6, r1: 3.0, life: 0.35 });
        this.emit({ k: 'sound', n: 'heavyHit' });
        this.emit({ k: 'shake', m: 0.25 });
        this.instantBlast(f, f.x, f.z, 3.0, 9, 3, { slow: 0.35, slowDur: 0.8, color: 0x3aa7ff, slash: false, groundLevel: true });
        if (this.pveHas(f, 't_pulse_heal') && f.hp < f.maxHp) {
          f.hp = Math.min(f.maxHp, f.hp + 5);
          this.emit({ k: 'dmg', x: f.x, y: f.y + 2.35, z: f.z, t: '+5', kind: 'heal' });
        }
      }
      if (f.fortT <= 0) {
        this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: 0x3aa7ff, r0: 3.0, r1: 0.4, life: 0.3 });
      }
    }

    // ---- overdrive / combo burst (once per round each) ----
    if (inp.overdrive || f.bufOd > 0) {
      if ((f.state === 'hurt' || f.airHitstun > 0) && !f.burstUsed && f.od >= OD_BURST_COST) {
        this.useBuffer(f, 'bufOd');
        this.comboBurst(f);
      } else if (f.od >= OD_MAX && f.odT <= 0 && !f.odUsed) {
        this.useBuffer(f, 'bufOd');
        this.activateOverdrive(f);
      }
    }

    // ---- jump pads ----
    this.updateJumpPads(f);

    // ---- jump / drop-through / air jump / air tech ----
    const wantJump = inp.jump || f.bufJump > 0;
    const downHeld = inp.down || f.bufDown > 0;
    if (wantJump) {
      if (f.state === 'idle' && f.landingT <= 0 && (f.grounded || f.coyoteT > 0) && f.jumpCount === 0) {
        const g = f.groundId >= 0 ? currentGround(this.arena.platforms, f.x, f.z, f.radius, f.groundId) : null;
        if (f.grounded && g && isOneWay(g) && downHeld) {
          // drop through a one-way platform
          f.grounded = false;
          f.y -= 0.08;
          f.vy = -2.6;
          f.jumpCount = 1;
          f.coyoteT = 0;
          f.dropThroughT = 0.28;
          f.jumpHoldT = 0;
          this.useBuffer(f, 'bufJump'); this.useBuffer(f, 'bufDown');
          this.emit({ k: 'sound', n: 'land' });
        } else {
          this.useBuffer(f, 'bufJump');
          this.doJump(f, mob);
        }
      } else if (f.state === 'idle' && f.landingT <= 0 && !f.grounded && f.jumpCount >= 1 && f.jumpCount <= mob.airJumps && f.prop >= mob.airJumpCost) {
        this.useBuffer(f, 'bufJump');
        this.doAirJump(f, mob);
      } else if (!f.grounded && f.state === 'hurt' && f.airTechCd <= 0 && f.prop >= 8) {
        // air tech: break out of hitstun with a small hop (also clears the per-airtime slam lock)
        f.state = 'idle'; f.stateT = 0;
        f.airHitstun = 0; f.launchT = 0; f.knockdown = false;
        f.diveUsed = false; f.diveHit = false; f.diveStartT = 0; f.diveTargetId = -1; f.slamArmor = 0;
        f.vy = Math.max(f.vy, 3.6);
        f.vx *= 0.4; f.vz *= 0.4;
        f.invuln = Math.max(f.invuln, 0.24);
        f.airTechCd = 0.9;
        f.prop = Math.max(0, f.prop - 8);
        f.propDelay = PROP_REGEN_DELAY;
        f.jumpHoldT = 0; f.fastFall = false; f.hovering = false;
        if (f.jumpCount === 0) f.jumpCount = 1;
        this.useBuffer(f, 'bufJump');
        this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: 0xffffff, r0: 0.3, r1: 1.6, life: 0.22 });
        this.emit({ k: 'burst', x: f.x, y: f.y + 1.0, z: f.z, c: f.def.accent, n: 8, sp: 3, life: 0.3, sz: 0.14, g: 0 });
        this.emit({ k: 'sound', n: 'airJump' });
        this.thrusters.puff(f.x, f.y + 0.9, f.z, 0xffffff, 6, 2.6, 0.2);
      }
    }

    // ---- vertical motion: gravity, hold-cut, hover, fast-fall ----
    let vres: VerticalStepResult;
    const quickFall = inp.quickFall || f.bufDown > 0;
    if (f.airDash && f.state === 'dash') {
      f.vy = 0;
      if (f.propDelay > 0) f.propDelay = Math.max(0, f.propDelay - dt);
      vres = { hovered: false, cut: false, justFastFell: false };
    } else {
      vres = integrateVertical(f, mob, { jumpHeld: inp.jumpHeld, quickFall }, dt);
    }
    if (vres.justFastFell) {
      this.useBuffer(f, 'bufDown');
      this.thrusters.puff(f.x, f.y + 0.5, f.z, f.def.accent, 4, 2.2, 0);
      this.emit({ k: 'sound', n: 'dash' });
    }
    if (vres.cut && Math.random() < 0.5) {
      this.trails.emit(f.x, f.y + 0.6, f.z, f.yaw, C(f.def.accent), 0.05, 0.7, 0.05, 0.2);
    }
    // updraft columns lift anyone standing inside them
    const up = updraftAt(this.arena.updrafts, f.x, f.z, f.y + 0.1);
    if (up && f.y < up.height - 0.8 && f.state !== 'hurt' && f.airHitstun <= 0) {
      if (f.grounded) {
        f.grounded = false; f.groundId = -1; f.coyoteT = 0;
        if (f.jumpCount === 0) f.jumpCount = 1;
      }
      f.vy = Math.min(up.maxRise, f.vy + up.forceY * dt);
      f.fastFall = false;
    }

    // knock velocity (slam dive keeps its launch momentum for controllable travel)
    const airKnock = !f.grounded && (f.airHitstun > 0 || f.launchT > 0);
    const slamFlight = f.state === 'attack' && f.attackMove === 2;
    const damp = slamFlight ? 2 : airKnock ? 1.8 : 7;
    f.vx *= Math.exp(-damp * dt); f.vz *= Math.exp(-damp * dt);
    this.moveStep(f, f.vx * dt, f.vz * dt);

    // ---- vertical position + landing (after horizontal motion so ledges use new x/z) ----
    this.moveVertical(f, mob, dt, vres);

    // ---- guard evaluation (ground only; guarding cancels landing recovery) ----
    const guardPressed = inp.guard && !f.prevGuard;
    f.prevGuard = inp.guard;
    if (f.state === 'idle' && f.grounded && inp.guard && f.energy > 0 && f.guardBreakT <= 0) {
      if (guardPressed) f.parryT = PARRY_WINDOW;
      f.guard = true;
      if (f.landingT > 0) f.landingT = 0;
      f.energy -= 18 * dt;
      f.regenDelay = 0.9;
      if (f.energy <= 0) this.breakGuard(f);
    } else {
      f.guard = false;
    }
    if (!f.guard && f.regenDelay <= 0 && f.energy < f.maxEnergy) {
      const eMul = this.rule.energyMul * (this.pveHas(f, 'g_overclock') ? 1.4 : 1);
      f.energy = Math.min(f.maxEnergy, f.energy + 14 * dt * eMul);
    }
    f.energy = Math.max(0, Math.min(f.maxEnergy, f.energy));

    // ---- movement in allowed states ----
    let moveScale = 0;
    if (f.state === 'idle') moveScale = f.guard ? (f.mech === 'tank' ? 0.55 : 0.42) : 1;
    else if (f.state === 'attack') moveScale = f.attackMove === 2 ? 0 : 0.3;
    else if (f.state === 'skill' && f.mech === 'blade' && f.castSkill === 2) moveScale = 0.65;
    if (moveScale > 0) {
      const ml = Math.hypot(inp.mx, inp.mz);
      if (ml > 0.05) {
        const mnx = inp.mx / Math.max(1, ml), mnz = inp.mz / Math.max(1, ml);
        let spd = f.def.speed * moveScale;
        if (!f.grounded) {
          spd *= mob.airControl;
          if (f.hovering) spd *= 0.85;
        }
        if (f.landingT > 0) spd *= 0.55;
        if (f.slowT > 0) spd *= f.slowMul;
        if (f.speedT > 0) spd *= 1.3;
        if (f.odT > 0) spd *= 1.12;
        if (f.fortT > 0) spd *= 0.7;
        if (f.huntT > 0) spd *= 1.45;
        spd *= f.speedMul;
        if (f.objBuffT > 0) spd *= 1.08;
        this.moveStep(f, mnx * spd * dt, mnz * spd * dt);
      }
    }

    // ---- state machine ----
    if (f.state === 'hurt') {
      f.stateT -= dt;
      f.guard = false;
      if (f.stateT <= 0 && (f.grounded || f.airHitstun <= 0)) { f.state = 'idle'; f.stateT = 0; }
    } else if (f.state === 'dash') {
      f.stateT += dt;
      f.guard = false;
      if (f.airDash) {
        this.moveStep(f, f.dashDirX * mob.airDashSpeed * dt, f.dashDirZ * mob.airDashSpeed * dt);
        this.emitTrail(f, f.def.accent, 0.25);
        if (f.stateT >= mob.airDashTime) {
          f.state = 'idle'; f.stateT = 0; f.airDash = false; f.vy = 0;
          if (f.mech === 'dash') f.speedT = Math.max(f.speedT, 0.9);
        }
      } else {
        this.moveStep(f, f.dashDirX * 22 * dt, f.dashDirZ * 22 * dt);
        this.emitTrail(f, 0xffffff, 0.25);
        if (f.stateT >= 0.18) {
          f.state = 'idle'; f.stateT = 0;
          if (f.mech === 'dash') f.speedT = Math.max(f.speedT, 0.9);
        }
      }
    } else if (f.state === 'attack') {
      f.guard = false;
      this.updateAttack(f, dt);
      if (f.state === 'attack' && f.attackMove === 2) {
        // dash mech: cancel slam recovery with a dash for escape / repositioning
        const t = SLAM_TUNING[f.mech as SlamMech];
        const since = f.diveHit && f.diveStartT >= 0 ? f.attackT - f.diveStartT : 0;
        const wantDash = inp.dash || f.bufDash > 0;
        if (t && t.airDashCancel && f.diveHit && since >= 0.02 && wantDash && f.dashCd <= 0 && this.canDash(f, mob)) {
          this.useBuffer(f, 'bufDash');
          this.clearActionState(f);
          if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('dash_cancel', { idx: f.idx, mech: f.mech });
          this.startDash(f, inp, mob);
        }
      } else if (f.state === 'attack' && f.attackMove === 0 && f.def.basic.type === 'melee') {
        // shared cancel matrix: dash > skill > dive > jump > next basic (hit / block / whiff windows)
        const kind: AttackKind = attackKindFor(f.mech, f.mech === 'blade' && f.comboStep === 2);
        const outcome: AttackOutcome = f.actionHit ? 'hit' : f.actionBlocked ? 'block' : 'whiff';
        const wantDash = inp.dash || f.bufDash > 0;
        const wantQ = inp.q || f.bufQ > 0;
        const wantE = inp.e || f.bufE > 0;
        const wantR = inp.r || f.bufR > 0;
        const skillIdx = wantR && f.skills[2] <= 0 ? 2 : wantE && f.skills[1] <= 0 ? 1 : wantQ && f.skills[0] <= 0 ? 0 : -1;
        const diveHeld = inp.down || inp.quickFall || f.diveBuf > 0 || f.bufDown > 0;
        const divePressed = f.diveBuf > 0 || (outcome === 'hit' && (inp.basicPress || f.bufBasic > 0));
        const wantDive = !f.grounded && !f.diveUsed && diveHeld && divePressed;
        const wantJump = inp.jump || f.bufJump > 0;
        const canGroundJump = f.grounded && f.jumpCount === 0;
        const canAirJump = !f.grounded && f.jumpCount >= 1 && f.jumpCount <= mob.airJumps && f.prop >= mob.airJumpCost;
        if (wantDash && canCancel(kind, outcome, 'dash', f.attackT) && f.dashCd <= 0 && this.canDash(f, mob)) {
          this.useBuffer(f, 'bufDash');
          f.comboTimer = 0.95;
          if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('dash_cancel', { idx: f.idx, mech: f.mech });
          this.startDash(f, inp, mob);
        } else if (skillIdx >= 0 && canCancel(kind, outcome, 'skill', f.attackT)) {
          if (skillIdx === 0) this.useBuffer(f, 'bufQ'); else if (skillIdx === 1) this.useBuffer(f, 'bufE'); else this.useBuffer(f, 'bufR');
          this.clearActionState(f);
          if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('skill_cancel', { idx: f.idx, skill: skillIdx });
          this.startSkill(f, skillIdx);
        } else if (wantDive && canCancel(kind, outcome, 'dive', f.attackT)) {
          this.useBuffer(f, 'diveBuf');
          this.useBuffer(f, 'bufBasic');
          this.clearActionState(f);
          this.startSlam(f);
        } else if (wantJump && canCancel(kind, outcome, 'jump', f.attackT) && (canGroundJump || canAirJump)) {
          // jump cancel clears every residual attack flag before takeoff
          if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('jump_cancel', { idx: f.idx, mech: f.mech });
          this.useBuffer(f, 'bufJump');
          if (canGroundJump) {
            f.comboTimer = 0.95;
            this.clearActionState(f);
            this.doJump(f, mob);
          } else {
            this.clearActionState(f);
            this.doAirJump(f, mob);
          }
        } else if ((inp.basicPress || f.bufBasic > 0) && canCancel(kind, outcome, 'next', f.attackT)) {
          this.useBuffer(f, 'bufBasic');
          f.basicCd = 0;
          this.startAttack(f);
        }
      }
    } else if (f.state === 'skill') {
      f.guard = false;
      this.updateSkill(f, dt);
      if (f.state === 'skill' && f.castSkill !== 2) {
        // non-ultimate skill cancels: hit allows one dash/jump follow-up; block/whiff only dash
        const outcome: AttackOutcome = f.actionHit ? 'hit' : f.actionBlocked ? 'block' : 'whiff';
        const wantDash = inp.dash || f.bufDash > 0;
        if (wantDash && canCancel('skill', outcome, 'dash', f.castT) && f.dashCd <= 0 && this.canDash(f, mob)) {
          this.useBuffer(f, 'bufDash');
          this.endSkill(f);
          if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('dash_cancel', { idx: f.idx, mech: f.mech });
          this.startDash(f, inp, mob);
        } else if (outcome === 'hit' && canCancel('skill', 'hit', 'jump', f.castT) && (inp.jump || f.bufJump > 0)) {
          if (f.grounded && f.jumpCount === 0) {
            if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('jump_cancel', { idx: f.idx, mech: f.mech });
            this.useBuffer(f, 'bufJump');
            this.endSkill(f);
            this.clearActionState(f);
            this.doJump(f, mob);
          } else if (!f.grounded && f.jumpCount >= 1 && f.jumpCount <= mob.airJumps && f.prop >= mob.airJumpCost) {
            if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('jump_cancel', { idx: f.idx, mech: f.mech });
            this.useBuffer(f, 'bufJump');
            this.endSkill(f);
            this.clearActionState(f);
            this.doAirJump(f, mob);
          }
        }
      }
    } else {
      // idle actions: dash > skills > grab > air slam / basic
      const wantDash = inp.dash || f.bufDash > 0;
      const wantQ = inp.q || f.bufQ > 0;
      const wantE = inp.e || f.bufE > 0;
      const wantR = inp.r || f.bufR > 0;
      const wantGrab = inp.interact || f.bufGrab > 0;
      if (wantDash && f.dashCd <= 0 && this.canDash(f, mob)) {
        this.useBuffer(f, 'bufDash');
        this.startDash(f, inp, mob);
      } else if (this.tryStartSkill(f, wantQ, wantE, wantR)) {
        // skill started (buffers consumed inside tryStartSkill)
      } else if (wantGrab && f.grounded && f.landingT <= 0 && f.grabCd <= 0) {
        this.useBuffer(f, 'bufGrab');
        this.startGrab(f);
      } else if (f.landingT <= 0 && f.basicCd <= 0 && (inp.basic || inp.basicPress || f.bufBasic > 0 || f.diveBuf > 0)) {
        const melee = f.def.basic.type === 'melee';
        const diveHeld = inp.down || inp.quickFall || f.diveBuf > 0 || f.bufDown > 0;
        const triggeredByBasic = inp.basic || inp.basicPress || f.bufBasic > 0;
        if (!f.grounded && melee && diveHeld && !f.diveUsed) {
          // air slam: derived directly from down+basic or from a buffered dive press
          this.useBuffer(f, 'diveBuf');
          this.useBuffer(f, 'bufBasic');
          this.startSlam(f);
        } else {
          if (f.diveBuf > 0) {
            // explicit outcome for buffered dive input that can no longer slam (grounded / already spent)
            this.noteBufferRejected(f, f.grounded ? 'grounded' : 'dive_used', 'dive');
          }
          this.useBuffer(f, 'diveBuf');
          this.useBuffer(f, 'bufBasic');
          if (triggeredByBasic) this.startAttack(f);
        }
      }
      if (f.idx === 0 && this.hintCd <= 0 && f.state === 'idle' && this.opts.mode !== 'replay' && this.opts.mode !== 'training') {
        const hint = this.rejectedHint(f, inp, wantDash, wantQ, wantE, wantR);
        if (hint) { this.hintCd = 0.55; this.opts.hooks.hint?.(hint.text, hint.kind); }
      }
    }

    // ---- facing ----
    if (f.state !== 'dash') {
      let [dx, dz] = this.aimDir(f);
      if (f.state === 'attack' && f.attackMove === 0 && f.atkAssist) {
        const ax = f.atkAimX - f.x, az = f.atkAimZ - f.z;
        const al = Math.hypot(ax, az);
        if (al > 0.05) { dx = ax / al; dz = az / al; }
      }
      const target = Math.atan2(dx, dz);
      f.yaw += angleDiff(target - f.yaw) * Math.min(1, dt * 18);
    } else {
      const target = Math.atan2(f.dashDirX, f.dashDirZ);
      f.yaw += angleDiff(target - f.yaw) * Math.min(1, dt * 22);
    }
  }

  private tryStartSkill(f: Fighter, wantQ: boolean, wantE: boolean, wantR: boolean): boolean {
    const idx = wantR && f.skills[2] <= 0 ? 2 : wantE && f.skills[1] <= 0 ? 1 : wantQ && f.skills[0] <= 0 ? 0 : -1;
    if (idx < 0) return false;
    if (idx === 0) this.useBuffer(f, 'bufQ'); else if (idx === 1) this.useBuffer(f, 'bufE'); else this.useBuffer(f, 'bufR');
    this.startSkill(f, idx);
    return true;
  }

  /** First-frame melee aim assist (§6.3): clamped turn toward best candidate + non-overlapping lunge. */
  private applyAimAssist(f: Fighter, range: number, arcDeg: number): void {
    f.atkAssist = false;
    f.atkAimX = f.aimX;
    f.atkAimZ = f.aimZ;
    const def = AIM_ASSIST[f.mech];
    if (!def || def.maxTurn <= 0) return;
    const foe = this.fighters[1 - f.idx];
    if (!foe.alive || foe.invuln > 0) return;
    const locked = this.inputs[f.idx].lockTarget === true;
    const picked = pickAimAssistTarget({
      ax: f.x, az: f.z, yaw: f.yaw, aimX: f.aimX, aimZ: f.aimZ,
      range, arcDeg, mech: f.mech,
      candidates: [{ id: foe.idx, x: foe.x, z: foe.z, radius: foe.radius, locked }],
    });
    if (!picked) return;
    const res = aimAssistTurn({
      ax: f.x, az: f.z, yaw: f.yaw, tx: picked.x, tz: picked.z,
      radiusA: f.radius, radiusT: foe.radius, maxTurn: def.maxTurn, lunge: def.lunge,
    });
    f.yaw = res.yaw;
    if (res.lunge > 0) this.moveStep(f, res.x - f.x, res.z - f.z);
    f.atkAimX = picked.x;
    f.atkAimZ = picked.z;
    f.atkAssist = true;
  }

  private rejectedHint(
    f: Fighter, inp: InputState, wantDash: boolean, wantQ: boolean, wantE: boolean, wantR: boolean,
  ): { text: string; kind: 'cooldown' | 'resource' | 'guard' | 'info' } | null {
    const names = f.def.skills.map(s => s.name);
    if (wantDash) {
      if (f.dashCd > 0) return { text: `冲刺冷却 ${f.dashCd.toFixed(1)}s`, kind: 'cooldown' };
      if (!f.grounded) {
        if (f.airDash || f.airDashCount >= MECH_MOBILITY[f.mech].airDashes) return { text: '空中冲刺已用完', kind: 'resource' };
        if (f.prop < MECH_MOBILITY[f.mech].airDashCost) return { text: '推进值不足', kind: 'resource' };
      }
      return null;
    }
    if (f.guardBreakT > 0 && inp.guard) return { text: '破防恢复中', kind: 'guard' };
    if (inp.guard && f.energy <= 0) return { text: '防御能量不足', kind: 'resource' };
    if (wantQ && f.skills[0] > 0) return { text: `${names[0]} 冷却 ${f.skills[0].toFixed(1)}s`, kind: 'cooldown' };
    if (wantE && f.skills[1] > 0) return { text: `${names[1]} 冷却 ${f.skills[1].toFixed(1)}s`, kind: 'cooldown' };
    if (wantR && f.skills[2] > 0) return { text: `${names[2]} 冷却 ${f.skills[2].toFixed(1)}s`, kind: 'cooldown' };
    if ((inp.overdrive || f.bufOd > 0) && f.odT <= 0) {
      if (f.odUsed) return { text: '超载已使用', kind: 'info' };
      if (f.od < OD_MAX) return { text: `超载 ${Math.round(f.od)}%`, kind: 'resource' };
    }
    return null;
  }

  // ================= training lab =================

  private dummyInput(dt: number): InputState {
    const inp = emptyInput();
    const foe = this.fighters[0];
    const d = this.fighters[1];
    const st = this.dummyState;
    st.t += dt;
    const mode = this.dummyMode;
    if (mode === 'replay') {
      const rec = this.trainingRecording;
      if (rec && rec.frames.length) {
        let f = rec.frames[this.trainingPlayIdx % rec.frames.length];
        this.trainingPlayStep++;
        if (this.trainingPlayStep >= Math.max(1, f.n)) {
          this.trainingPlayStep = 0;
          this.trainingPlayIdx = (this.trainingPlayIdx + 1) % rec.frames.length;
          f = rec.frames[this.trainingPlayIdx];
        }
        return unpackInput(f.i as unknown as PackedInput);
      }
    }
    inp.aimX = foe.x; inp.aimZ = foe.z; inp.aimY = BODY_CENTER;
    const dx = foe.x - d.x, dz = foe.z - d.z;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist, nz = dz / dist;
    const toward = (v: number): void => { inp.mx = nx * v; inp.mz = nz * v; };
    if (mode === 'move') {
      if (st.t - st.aimT > 2.2) { st.aimT = st.t; st.dir = -st.dir || 1; }
      if (dist > 5.2) toward(1);
      else if (dist < 2.4) toward(-1);
      else { inp.mx = -nz * st.dir; inp.mz = nx * st.dir; }
    } else if (mode === 'guard') {
      inp.guard = (st.t % 2.2) < 1.2;
    } else if (mode === 'block') {
      inp.guard = true;
      if (dist > 4.6) toward(0.8);
    } else if (mode === 'attack') {
      const reach = d.def.basic.type === 'ranged' ? 11 : foe.radius + d.radius + 1.6;
      if (dist > reach) toward(1);
      st.attackCd -= dt;
      if (dist <= reach + 0.8 && st.attackCd <= 0) {
        st.attackCd = d.mech === 'tank' ? 1.15 : d.mech === 'cannon' ? 0.8 : 0.52;
        st.attackHold = 0.34;
      }
      if (st.attackHold > 0) {
        if (st.attackHold > 0.3) inp.basicPress = true;
        st.attackHold -= dt;
        inp.basic = true;
      }
    } else if (mode === 'jump') {
      st.jumpCd -= dt;
      if (st.jumpCd <= 0 && d.grounded) { st.jumpCd = 1.05; inp.jump = true; }
      if (!d.grounded && d.vy > 0 && d.jumpHoldT > 0) inp.jumpHeld = true;
    } else if (mode === 'airmove') {
      if (d.grounded) {
        st.jumpCd -= dt;
        if (st.jumpCd <= 0) { st.jumpCd = 0.9; inp.jump = true; }
      } else {
        if (st.t - st.aimT > 1.7) { st.aimT = st.t; st.dir = -st.dir || 1; }
        inp.mx = -nz * st.dir; inp.mz = nx * st.dir;
        st.dashCd -= dt;
        if (st.dashCd <= 0 && d.prop >= 20) { st.dashCd = 1.5; inp.dash = true; }
        if (d.vy > 0 && d.jumpHoldT > 0) inp.jumpHeld = true;
      }
    } else if (mode === 'tech') {
      if (!d.grounded && d.state === 'hurt' && d.airTechCd <= 0) inp.jump = true;
    } else if (mode === 'dodge') {
      st.dashCd = Math.max(0, st.dashCd - dt);
      const adist = Math.hypot(dx, dz);
      // threat: the player is winding up / swinging / casting while facing the dummy in range
      const facing = adist > 0.05 ? -(Math.sin(foe.yaw) * dx + Math.cos(foe.yaw) * dz) / adist : 1;
      const reach = foe.state === 'attack' ? 4.4 : foe.state === 'skill' ? 6.0 : 0;
      const threat = foe.alive && reach > 0 && dist <= reach && facing > 0.2;
      if (
        threat && st.dashCd <= 0 && d.alive && d.state === 'idle' && d.guardBreakT <= 0 &&
        d.dashCd <= 0 && this.canDash(d, MECH_MOBILITY[d.mech])
      ) {
        // dash away from the attacker; near an arena edge, slide along the boundary instead of into it
        let ex = adist > 0.05 ? -dx / adist : -Math.sin(foe.yaw);
        let ez = adist > 0.05 ? -dz / adist : -Math.cos(foe.yaw);
        const b = this.arena.bounds;
        const margin = d.radius + 0.4;
        const inside = (px: number, pz: number): boolean => b.type === 'circle'
          ? Math.hypot(px, pz) <= b.r - margin
          : Math.abs(px) <= b.hw - margin && Math.abs(pz) <= b.hd - margin;
        const span = 4.2;
        if (!inside(d.x + ex * span, d.z + ez * span)) {
          for (const turn of [0.55, -0.55, 1.1, -1.1, 1.65, -1.65]) {
            const c = Math.cos(turn), s = Math.sin(turn);
            const rx = ex * c - ez * s, rz = ex * s + ez * c;
            if (inside(d.x + rx * span, d.z + rz * span)) { ex = rx; ez = rz; break; }
          }
        }
        inp.mx = ex; inp.mz = ez;
        inp.dash = true;
        st.dashCd = 0.75;
      }
    }
    return inp;
  }

  setDummyMode(mode: DummyMode): void {
    this.dummyMode = mode;
    this.dummyState = createDummyState();
    // dodge is ready from the first threat; every later dash is gated by the engine dash cooldown
    if (mode === 'dodge') this.dummyState.dashCd = 0;
    if (mode === 'replay') {
      this.trainingPlaying = true;
      this.trainingPlayIdx = 0;
      this.trainingPlayStep = 0;
    } else {
      this.trainingPlaying = false;
    }
  }

  setTrainingInfinite(v: boolean): void {
    this.trainingInfinite = v;
  }

  setTrainingInfiniteRes(v: boolean): void {
    this.trainingInfRes = v;
  }

  get isTrainingRecording(): boolean {
    return !!this.trainingRec;
  }

  trainingStartRecord(): void {
    if (this.opts.mode !== 'training') return;
    this.trainingRec = { frames: [], steps: 0 };
  }

  trainingStopRecord(): void {
    const rec = this.trainingRec;
    if (!rec) return;
    this.trainingRec = null;
    if (rec.frames.length) {
      this.trainingRecording = rec;
      this.trainingPlayIdx = 0;
      this.trainingPlayStep = 0;
    }
  }

  private recordTrainingStep(): void {
    const rec = this.trainingRec;
    if (!rec) return;
    const p = packInput(this.inputs[0]);
    const last = rec.frames[rec.frames.length - 1];
    if (last && last.i.every((v, i) => v === p[i])) last.n++;
    else rec.frames.push({ n: 1, i: p });
    rec.steps++;
    if (rec.steps >= TRAIN_RECORD_STEPS) this.trainingStopRecord();
  }

  getTrainingStats(): TrainingStats {
    const st = this.trainingStats;
    // the by-move counters live on the trial view (what challenges read); mirror them for the lab panel
    const tv = this.trainingView;
    st.basicHits = tv.basic - tv.slams;
    st.skillHits[0] = tv.skills[0]; st.skillHits[1] = tv.skills[1]; st.skillHits[2] = tv.skills[2];
    st.slams = tv.slams;
    st.dashHits = tv.dashHits;
    st.parries = this.fighters[0].parries;
    // prune the rolling 5s DPS window lazily
    const cut = this.time - 5;
    while (st.dpsWindow.length && st.dpsWindow[0].t < cut) st.dpsWindow.shift();
    while (st.dpsWindow.length > 200) st.dpsWindow.shift();
    return st;
  }

  getTrainingView(): TrainingEventView {
    const st = this.trainingStats;
    const v = this.trainingView;
    v.totalDealt = Math.round(st.totalDealt);
    v.maxCombo = st.maxCombo;
    v.airHits = st.airHits;
    v.parries = this.fighters[0].parries;
    v.guardBreaks = st.guardBreaks;
    v.blockedHits = st.blockedHits;
    return v;
  }

  trainingReset(): void {
    if (this.opts.mode !== 'training') return;
    this.clearProjectiles();
    this.clearAoes();
    this.fx.reset(); this.decals.reset(); this.thrusters.reset(); this.trails.reset(); this.combatTrails.reset();
    this.time = 0; this.timeLeft = BATTLE_TIME; this.acc = 0; this.hitstopT = 0; this.slowmoT = 0;
    this.resetFighter(this.fighters[0]);
    this.resetFighter(this.fighters[1]);
    this.dummyState = createDummyState();
    this.trainingStats = createTrainingStats();
    this.trainingView = {
      basic: 0, skills: [0, 0, 0], slams: 0, dashHits: 0, totalDealt: 0, maxCombo: 0,
      airHits: 0, parries: 0, guardBreaks: 0, blockedHits: 0,
    };
    this.over = false; this.overT = 0; this.winner = -1;
    this.lastHitDebug = null;
    this.lastSlamWasWhiff = false; this.lastSlamWhiffT = -100;
    this.lastSlamPendingFollowup = false; this.lastSlamFollowupDone = false; this.lastSlamHitT = -100;
  }

  /** Advance exactly one fixed simulation step (frame-by-frame training). */
  trainingStepOnce(): void {
    if (this.opts.mode !== 'training') return;
    this.acc = 0;
    this.inputs[1] = this.dummyInput(FIXED);
    this.captureEdges();
    this.step(FIXED);
    this.updateVisuals(0);
  }

  private serializeTrainFighter(f: Fighter): Record<string, number> {
    return {
      x: f.x, z: f.z, yaw: f.yaw, y: f.y, vy: f.vy, vx: f.vx, vz: f.vz,
      hp: f.hp, maxHp: f.maxHp, energy: f.energy, od: f.od, prop: f.prop,
      grounded: f.grounded ? 1 : 0, jumpCount: f.jumpCount, airDashCount: f.airDashCount,
      s0: f.skills[0], s1: f.skills[1], s2: f.skills[2], dashCd: f.dashCd, basicCd: f.basicCd,
    };
  }

  private applyTrainFighter(f: Fighter, d: Record<string, number>): void {
    this.resetFighter(f);
    f.x = d.x; f.z = d.z; f.yaw = d.yaw; f.y = d.y; f.vy = d.vy; f.vx = d.vx; f.vz = d.vz;
    f.maxHp = d.maxHp; f.hp = Math.max(1, Math.min(d.maxHp, d.hp));
    f.energy = d.energy; f.od = d.od; f.prop = d.prop;
    f.grounded = d.grounded === 1; f.jumpCount = d.jumpCount; f.airDashCount = d.airDashCount;
    f.skills[0] = d.s0; f.skills[1] = d.s1; f.skills[2] = d.s2;
    f.dashCd = d.dashCd; f.basicCd = d.basicCd;
    f.lastX = f.x; f.lastZ = f.z;
  }

  trainingSaveState(): boolean {
    if (this.opts.mode !== 'training') return false;
    this.trainingSaved = { p1: this.serializeTrainFighter(this.fighters[0]), p2: this.serializeTrainFighter(this.fighters[1]) };
    return true;
  }

  trainingLoadState(): boolean {
    const s = this.trainingSaved;
    if (!s || this.opts.mode !== 'training') return false;
    this.clearProjectiles();
    this.clearAoes();
    this.applyTrainFighter(this.fighters[0], s.p1);
    this.applyTrainFighter(this.fighters[1], s.p2);
    this.over = false; this.overT = 0; this.hitstopT = 0; this.slowmoT = 0; this.acc = 0;
    return true;
  }

  trainingSetHitboxes(on: boolean): void {
    this.hitboxesOn = on;
    if (on) this.buildDebugGroup();
    if (this.debugGroup) this.debugGroup.visible = on;
  }

  private buildDebugGroup(): void {
    if (this.debugGroup) return;
    const g = new THREE.Group();
    const mkRing = (color: number): THREE.Mesh => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.93, 1.0, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      g.add(m);
      return m;
    };
    this.debugFoeRing = mkRing(0xff5a5a);
    this.debugPlayerRing = mkRing(0x6aff9a);
    const pivot = new THREE.Object3D();
    const arcMat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const arc = new THREE.Mesh(new THREE.CircleGeometry(1, 24, Math.PI / 2 - 0.5, 1), arcMat);
    arc.rotation.x = Math.PI / 2;
    arc.visible = false;
    pivot.add(arc);
    g.add(pivot);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0.75 }));
    line.frustumCulled = false;
    g.add(line);
    g.visible = this.hitboxesOn;
    this.debugGroup = g;
    this.debugArcPivot = pivot;
    this.debugArc = arc;
    this.debugAimLine = line;
    this.root.add(g);
  }

  private updateTrainingVisuals(): void {
    if (!this.hitboxesOn) {
      if (this.debugGroup) this.debugGroup.visible = false;
      return;
    }
    if (!this.debugGroup) this.buildDebugGroup();
    const g = this.debugGroup!;
    g.visible = true;
    const p = this.fighters[0], d = this.fighters[1];
    if (this.debugFoeRing) {
      this.debugFoeRing.visible = d.alive;
      this.debugFoeRing.position.set(d.x, d.y + 0.09, d.z);
      this.debugFoeRing.scale.setScalar(d.radius + 0.03);
    }
    if (this.debugPlayerRing) {
      this.debugPlayerRing.visible = p.alive;
      this.debugPlayerRing.position.set(p.x, p.y + 0.09, p.z);
      this.debugPlayerRing.scale.setScalar(p.radius + 0.03);
      const m = this.debugPlayerRing.material as THREE.MeshBasicMaterial;
      m.color.setHex(p.invuln > 0 ? 0x4fd8ff : 0x6aff9a);
    }
    const hd = this.lastHitDebug;
    if (hd && this.time <= hd.until && this.debugArc && this.debugArcPivot) {
      const key = `${hd.range.toFixed(2)}|${hd.arc.toFixed(0)}`;
      if (key !== this.debugArcKey) {
        this.debugArcKey = key;
        this.debugArc.geometry.dispose();
        const arc = Math.min(2 * Math.PI, (hd.arc * Math.PI) / 180);
        this.debugArc.geometry = new THREE.CircleGeometry(1, 28, Math.PI / 2 - arc / 2, arc);
      }
      this.debugArcPivot.position.set(hd.x, hd.y, hd.z);
      this.debugArcPivot.rotation.y = hd.yaw;
      this.debugArc.scale.setScalar(hd.range);
      this.debugArc.visible = true;
    } else if (this.debugArc) {
      this.debugArc.visible = false;
    }
    if (this.debugAimLine) {
      const pos = this.debugAimLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setXYZ(0, p.x, p.y + 1.0, p.z);
      pos.setXYZ(1, p.aimX, p.aimY, p.aimZ);
      pos.needsUpdate = true;
    }
  }

  // ================= pve =================

  getPveInfo(): { wave: number; risk: number; kills: number; upgrades: string[]; clearing: boolean; ready: boolean; waveDef: PveWaveDef | null } | null {
    const pve = this.pve;
    if (!pve) return null;
    return {
      wave: pve.wave, risk: pve.risk, kills: pve.kills, upgrades: pve.upgrades.slice(),
      clearing: pve.clearing, ready: pve.clearing && pve.notified, waveDef: pve.waveDef,
    };
  }

  private pveHas(f: Fighter, id: string): boolean {
    return !!this.pve && f.idx === 0 && this.pve.upgrades.includes(id);
  }

  private setupPveWave(wave: number): void {
    const pve = this.pve;
    if (!pve) return;
    const wd = pveWaveDef(wave, pve.risk, pve.seed);
    pve.wave = wave;
    pve.waveDef = wd;
    pve.clearing = false;
    pve.clearT = 0;
    pve.notified = false;
    const foe = this.fighters[1];
    const def = MECHS[wd.mech];
    foe.rig.dispose();
    foe.rig.group.removeFromParent();
    foe.rig = new MechRig(def, false);
    foe.rig.setTeam(1);
    foe.rig.setOutlineVisible(false);
    foe.rig.setHotGlowBlend(0.55);
    foe.rig.setEnergyGlowScale(0.72);
    foe.rig.setDetail(this.fxQuality);
    this.root.add(foe.rig.group);
    foe.mech = wd.mech;
    foe.def = def;
    const big = wd.boss ? 1.36 : wd.elite ? 1.14 : 1;
    foe.rig.group.scale.setScalar(big);
    this.resetFighter(foe);
    foe.radius = def.radius * (wd.boss ? 1.25 : wd.elite ? 1.08 : 1);
    foe.maxHp = Math.max(20, Math.round(def.hp * wd.hpMul));
    foe.hp = foe.maxHp;
    foe.dmgMul = wd.dmgMul;
    foe.speedMul = Math.min(1.5, wd.speedMul);
    foe.elite = wd.elite;
    foe.boss = wd.boss;
    foe.energy = 60;
    this.diff = DIFFS[wd.diff] ?? DIFFS[1];
    this.ai = createAI(this.rng);
    this.round = wave;
    this.over = false;
    this.overT = 0;
    this.winner = -1;
    this.reason = 'ko';
    this.timeLeft = BATTLE_TIME;
    this.emit({ k: 'ring', x: foe.x, z: foe.z, y: 0.08, c: def.color, r0: 0.5, r1: wd.boss ? 4.0 : 2.6, life: 0.45 });
    this.emit({ k: 'flashfx', x: foe.x, y: 1.2, z: foe.z, c: 0xffe6c4, size: wd.boss ? 2.8 : 1.8, life: 0.16, core: 0.5 });
  }

  applyPveUpgrade(id: string): void {
    const pve = this.pve;
    if (!pve || pve.upgrades.includes(id)) return;
    pve.upgrades.push(id);
    const p = this.fighters[0];
    if (id === 'g_vitality') {
      p.maxHp += 35;
      p.hp = Math.min(p.maxHp, p.hp + 35);
    } else if (id === 'g_mobility') {
      p.speedMul *= 1.08;
    }
  }

  nextPveWave(): PveWaveStartInfo | null {
    const pve = this.pve;
    if (!pve) return null;
    this.clearProjectiles();
    this.clearAoes();
    this.hitstopT = 0; this.slowmoT = 0; this.acc = 0;
    this.setupPveWave(pve.wave + 1);
    const wd = pve.waveDef!;
    const info: PveWaveStartInfo = {
      wave: pve.wave, risk: pve.risk, title: wd.title, sub: wd.sub, affix: wd.affix,
      elite: wd.elite, boss: wd.boss, mech: wd.mech,
    };
    this.frozen = false;
    this.opts.hooks.onPveWaveStart?.(info);
    return info;
  }

  /** Upgrade ids offered after the current wave was cleared. */
  getPveChoices(): string[] {
    const pve = this.pve;
    if (!pve) return [];
    const p = this.fighters[0];
    return rollPveUpgrades(p.mech, pve.upgrades, pve.seed, pve.wave).map(u => u.id);
  }

  private pveOnEnemyDown(): void {
    const pve = this.pve;
    if (!pve || pve.clearing) return;
    pve.clearing = true;
    pve.clearT = 0;
    pve.notified = false;
    pve.kills++;
    this.clearProjectiles();
    this.clearAoes();
    const p = this.fighters[0];
    if (pve.upgrades.includes('b_kill_haste')) { p.skills[0] = 0; p.dashCd = 0; p.energy = Math.min(p.maxEnergy, p.energy + 20); }
    if (pve.upgrades.includes('c_blast_haste')) { p.skills[1] = Math.max(0, p.skills[1] - 3); p.energy = Math.min(p.maxEnergy, p.energy + 25); }
    if (pve.upgrades.includes('d_kill_haste')) { p.skills[0] = 0; p.skills[1] = 0; p.energy = Math.min(p.maxEnergy, p.energy + 20); }
    if (pve.upgrades.includes('w_kill_dash')) { p.skills[0] = Math.max(0, p.skills[0] - 1.5); p.skills[1] = Math.max(0, p.skills[1] - 1.5); p.skills[2] = Math.max(0, p.skills[2] - 1.5); p.energy = Math.min(p.maxEnergy, p.energy + 15); }
    this.opts.hooks.onAnalytic?.('pve_kill', { wave: pve.wave });
  }

  private updatePve(dt: number): void {
    const pve = this.pve;
    if (!pve || !pve.clearing || pve.notified) return;
    pve.clearT += dt;
    if (pve.clearT >= 1.0) {
      pve.notified = true;
      const p = this.fighters[0];
      this.opts.hooks.onPveWave?.({
        wave: pve.wave, risk: pve.risk, hp: Math.max(0, Math.round(p.hp)), maxHp: p.maxHp, pool: this.getPveChoices(),
      });
    }
  }

  // ================= neutral objective & control console =================

  private objCandidates(): { x: number; z: number }[] {
    const b = this.arena.bounds;
    const off = (b.type === 'circle' ? b.r : b.hw) * 0.42;
    return [{ x: 0, z: 0 }, { x: -off, z: 0 }, { x: off, z: 0 }];
  }

  private initObjective(): void {
    const c = this.objCandidates()[0];
    this.obj = { state: 'idle', t: 0, x: c.x, z: c.z, r: OBJ_R, prog: 0, owner: -1, slot: 0 };
    const g = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
    core.position.y = 1.5;
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 56), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    ring.scale.setScalar(OBJ_R);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.9, 7, 20, 1, true), beamMat);
    beam.position.y = 3.5;
    g.add(core, ring, beam);
    g.position.set(c.x, 0, c.z);
    g.visible = false;
    this.root.add(g);
    this.objGroup = g;
    this.objCore = core;
    this.objRing = ring;
    this.objBeam = beam;
    this.objCoreMat = coreMat;
    this.objRingMat = ringMat;
  }

  private initCtrl(): void {
    const b = this.arena.bounds;
    const x = 0;
    const z = b.type === 'circle' ? -b.r * 0.5 : b.hd * 0.5;
    this.ctrl = { x, z, hp: CTRL_HP, maxHp: CTRL_HP, alive: true, respawnT: 0, r: 1.2, hitT: 0 };
    const g = new THREE.Group();
    const baseMat = new THREE.MeshBasicMaterial({ color: 0x2b3442 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 0.35, 10), baseMat);
    base.position.y = 0.175;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 1.15, 8), baseMat);
    col.position.y = 0.92;
    const mat = new THREE.MeshBasicMaterial({ color: 0x7df3ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), mat);
    orb.position.y = 1.78;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.0, 28),
      new THREE.MeshBasicMaterial({ color: 0xffc25a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.06;
    g.add(base, col, orb, halo);
    g.position.set(x, 0, z);
    this.root.add(g);
    this.ctrlGroup = g;
    this.ctrlMat = mat;
  }

  private resetFieldKit(): void {
    this.sudden = null;
    this.suddenGuestT = 0;
    if (this.obj) {
      const c = this.objCandidates()[0];
      this.obj.state = 'idle'; this.obj.t = 0; this.obj.x = c.x; this.obj.z = c.z;
      this.obj.prog = 0; this.obj.owner = -1; this.obj.slot = 0;
    }
    if (this.ctrl) {
      this.ctrl.alive = true; this.ctrl.hp = this.ctrl.maxHp; this.ctrl.respawnT = 0; this.ctrl.hitT = 0;
    }
  }

  private updateObjective(dt: number): void {
    const o = this.obj;
    if (!o) return;
    if (this.opts.mode === 'guest') return;
    o.t += dt;
    if (o.state === 'idle') {
      if (o.t >= 10) {
        const c = this.objCandidates();
        o.slot = (o.slot + 1) % c.length;
        o.x = c[o.slot].x; o.z = c[o.slot].z;
        o.state = 'warn'; o.t = 0; o.prog = 0; o.owner = -1;
        this.emit({ k: 'obj', n: 'spawn', o: -1, x: o.x, z: o.z });
      }
      return;
    }
    if (o.state === 'warn') {
      if (o.t >= OBJ_WARN) { o.state = 'active'; o.t = 0; }
      return;
    }
    if (o.state === 'active') {
      const f1 = this.fighters[0], f2 = this.fighters[1];
      const in1 = f1.alive && f1.y <= 1.8 && Math.hypot(f1.x - o.x, f1.z - o.z) <= o.r + 0.3;
      const in2 = f2.alive && f2.y <= 1.8 && Math.hypot(f2.x - o.x, f2.z - o.z) <= o.r + 0.3;
      if (in1 && !in2) {
        const r1 = f1.hp / f1.maxHp, r2 = f2.hp / f2.maxHp;
        const adv = r1 > r2 + 0.15 ? 0.8 : r1 < r2 - 0.15 ? 1.22 : 1;
        o.prog = Math.min(1, o.prog + OBJ_CAPTURE_RATE * adv * dt);
      } else if (in2 && !in1) {
        const r1 = f1.hp / f1.maxHp, r2 = f2.hp / f2.maxHp;
        const adv = r2 > r1 + 0.15 ? 0.8 : r2 < r1 - 0.15 ? 1.22 : 1;
        o.prog = Math.max(-1, o.prog - OBJ_CAPTURE_RATE * adv * dt);
      } else if (!in1 && !in2) {
        const s = Math.sign(o.prog);
        if (s !== 0) o.prog -= s * Math.min(Math.abs(o.prog), 0.14 * dt);
      }
      if (Math.abs(o.prog) >= 1) {
        const owner = o.prog > 0 ? 0 : 1;
        o.state = 'captured'; o.t = 0; o.owner = owner; o.prog = 0;
        const w = this.fighters[owner];
        if (w.alive) {
          w.energy = w.maxEnergy;
          w.od = Math.min(OD_MAX, w.od + 30);
          w.objBuffT = OBJ_BUFF;
          for (let i = 0; i < 3; i++) w.skills[i] *= 0.5;
        }
        this.emit({ k: 'obj', n: 'captured', o: owner, x: o.x, z: o.z });
        this.emit({ k: 'ring', x: o.x, z: o.z, y: 0.08, c: w.def.accent, r0: 0.5, r1: o.r + 1.4, life: 0.5 });
        this.emit({ k: 'flashfx', x: o.x, y: 1.5, z: o.z, c: 0xffe6c4, size: 2.4, life: 0.18, core: 0.5 });
        this.emit({ k: 'sound', n: 'charge' });
        this.opts.hooks.onAnalytic?.('objective_capture', { owner });
      }
      return;
    }
    if (o.state === 'captured' && o.t >= 8) {
      o.state = 'idle'; o.t = 0; o.owner = -1;
    }
  }

  private updateCtrl(dt: number): void {
    const c = this.ctrl;
    if (!c || this.opts.mode === 'guest') return;
    if (c.hitT > 0) c.hitT = Math.max(0, c.hitT - dt);
    if (!c.alive) {
      c.respawnT -= dt;
      if (c.respawnT <= 0) {
        c.alive = true; c.hp = c.maxHp; c.hitT = 0.4;
        this.emit({ k: 'ring', x: c.x, z: c.z, y: 0.06, c: 0x7df3ff, r0: 0.3, r1: 1.8, life: 0.3 });
        this.emit({ k: 'sound', n: 'shieldUp' });
      }
    }
  }

  private damageCtrl(byIdx: number, dmg: number): void {
    const c = this.ctrl;
    if (!c || !c.alive || this.opts.mode === 'guest') return;
    c.hp -= dmg;
    c.hitT = 0.25;
    this.emit({ k: 'burst', x: c.x, y: 1.7, z: c.z, c: 0x7df3ff, n: 5, sp: 3, life: 0.22, sz: 0.12, g: 4 });
    if (c.hp > 0) return;
    c.hp = 0; c.alive = false; c.respawnT = CTRL_RESPAWN;
    this.emit({ k: 'explode', x: c.x, z: c.z, r: 2.0, c: 0x7df3ff });
    this.emit({ k: 'sound', n: 'break' });
    let surged = 0;
    for (const h of this.arena.hazards) {
      if (h.kind !== 'vent' && h.kind !== 'laser') continue;
      const warn = h.kind === 'vent' ? 1.2 : 0.7;
      const period = Math.max(0.5, h.period);
      h.offset = ((warn - this.time) % period + period) % period;
      surged++;
    }
    if (surged === 0 && byIdx >= 0) {
      const f = this.fighters[byIdx];
      if (f) { f.energy = Math.min(f.maxEnergy, f.energy + 25); f.od = Math.min(OD_MAX, f.od + 15); }
    }
    this.emit({ k: 'ctrl', b: byIdx, x: c.x, z: c.z });
    this.opts.hooks.onAnalytic?.('console_break', { by: byIdx });
  }

  // ================= sudden death =================

  get suddenActive(): boolean {
    return !!this.sudden || this.suddenGuestT > 0;
  }

  /** Read-only field kit state for the HUD (objective core, control console, sudden death). */
  getFieldInfo(): {
    sudden: number;
    obj: { state: ObjectiveState['state']; prog: number; owner: number; t: number; x: number; z: number } | null;
    ctrl: { alive: boolean; hp: number; maxHp: number; respawnT: number } | null;
  } {
    const o = this.obj;
    const c = this.ctrl;
    return {
      sudden: this.sudden ? Math.max(0, this.sudden.total - this.sudden.t) : this.suddenGuestT,
      obj: o ? { state: o.state, prog: o.prog, owner: o.owner, t: o.t, x: o.x, z: o.z } : null,
      ctrl: c ? { alive: c.alive, hp: Math.max(0, c.hp), maxHp: c.maxHp, respawnT: Math.max(0, c.respawnT) } : null,
    };
  }

  private suddenRadius(s: SuddenState): number {
    const k = Math.max(0, Math.min(1, s.t / s.total));
    return s.r0 + (s.r1 - s.r0) * k;
  }

  private inSuddenZone(f: Fighter, rad: number): boolean {
    const b = this.arena.bounds;
    if (b.type === 'circle') return Math.hypot(f.x, f.z) <= rad;
    const s = rad / Math.min(b.hw, b.hd);
    return Math.abs(f.x) <= b.hw * s && Math.abs(f.z) <= b.hd * s;
  }

  private updateSudden(dt: number): void {
    const s = this.sudden;
    if (!s || this.over) return;
    s.t += dt;
    const rad = this.suddenRadius(s);
    for (const f of this.fighters) {
      if (!f.alive) continue;
      if (!this.inSuddenZone(f, rad) && f.sdTick <= 0) {
        f.sdTick = 0.4;
        const dmg = Math.round(SUDDEN_DMG + 6 * (s.t / s.total));
        this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.08, c: 0xff6a4a, r0: 0.4, r1: 1.4, life: 0.25 });
        this.applyDamage(f, -1, dmg, 0, 0, 0, { ignoreGuard: true, kind: 'dot' });
      }
    }
  }

  private ensureSuddenVisuals(): void {
    if (this.suddenRing) return;
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.985, 1.0, 72), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    ring.visible = false;
    const wallMat = new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 4.2, 56, 1, true), wallMat);
    wall.position.y = 2.1;
    wall.visible = false;
    this.root.add(ring, wall);
    this.suddenRing = ring;
    this.suddenWall = wall;
  }

  private updateFieldVisuals(): void {
    const o = this.obj;
    if (o && this.objGroup && this.objCore && this.objRing && this.objBeam && this.objCoreMat && this.objRingMat) {
      const g = this.objGroup;
      const show = o.state !== 'idle';
      g.visible = show;
      if (show) {
        g.position.set(o.x, 0, o.z);
        let col = 0xffd27a;
        const lead = o.state === 'active' ? (o.prog > 0.02 ? 0 : o.prog < -0.02 ? 1 : -1) : o.owner;
        if (lead === 0) col = this.fighters[0].def.accent;
        else if (lead === 1) col = this.fighters[1].def.accent;
        this.objCoreMat.color.setHex(col);
        this.objRingMat.color.setHex(col);
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
        this.objCore.position.y = 1.5 + Math.sin(this.time * 2.4) * 0.15;
        this.objCore.rotation.y = this.time * 1.6;
        this.objCore.scale.setScalar(o.state === 'active' ? 1 + pulse * 0.12 : 0.8);
        this.objRingMat.opacity = o.state === 'warn' ? 0.35 + 0.45 * Math.abs(Math.sin(this.time * 9)) : 0.7;
        this.objRing.scale.setScalar(o.r * (o.state === 'warn' ? 1 + 0.05 * Math.sin(this.time * 9) : 1));
        this.objCoreMat.opacity = o.state === 'captured' ? Math.max(0.15, 1 - o.t / 8) : 0.95;
        const beamMat = this.objBeam.material as THREE.MeshBasicMaterial;
        beamMat.color.setHex(col);
        beamMat.opacity = o.state === 'active' ? 0.1 + 0.14 * Math.abs(o.prog) : 0.1;
      }
    }
    const c = this.ctrl;
    if (c && this.ctrlGroup && this.ctrlMat) {
      this.ctrlGroup.visible = c.alive;
      if (c.alive) {
        this.ctrlMat.opacity = 0.75 + 0.25 * Math.sin(this.time * 4);
        this.ctrlMat.color.setHex(c.hitT > 0 ? 0xffffff : 0x7df3ff);
      }
    }
    const sActive = !!this.sudden || this.suddenGuestT > 0;
    if (sActive) {
      this.ensureSuddenVisuals();
      const b = this.arena.bounds;
      const maxR = b.type === 'circle' ? b.r : Math.min(b.hw, b.hd);
      let rad: number;
      if (this.sudden) rad = this.suddenRadius(this.sudden);
      else {
        const p = 1 - this.suddenGuestT / SUDDEN_DUR;
        rad = maxR * (0.9 + (0.34 - 0.9) * Math.max(0, Math.min(1, p)));
      }
      const pulse = 0.65 + 0.35 * Math.sin(this.time * 8);
      if (this.suddenRing) {
        this.suddenRing.visible = true;
        this.suddenRing.scale.set(rad + 0.35, rad + 0.35, 1);
        (this.suddenRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * pulse;
      }
      if (this.suddenWall) {
        this.suddenWall.visible = true;
        this.suddenWall.scale.set(rad + 0.35, 1, rad + 0.35);
        (this.suddenWall.material as THREE.MeshBasicMaterial).opacity = 0.06 + 0.08 * pulse;
      }
    } else if (this.suddenRing) {
      this.suddenRing.visible = false;
      if (this.suddenWall) this.suddenWall.visible = false;
    }
  }

  private doJump(f: Fighter, mob: AirMobility): void {
    f.vy = mob.jumpSpeed;
    f.grounded = false;
    f.groundId = -1;
    f.coyoteT = 0;
    f.jumpCount = 1;
    f.jumpHoldT = mob.holdTime;
    f.launchT = 0; f.fastFall = false; f.hovering = false; f.dropThroughT = 0;
    f.bufJump = 0;
    f.landingT = 0;
    const col = f.def.accent;
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: col, r0: 0.3, r1: 1.1, life: 0.22 });
    this.emit({ k: 'burst', x: f.x, y: f.y + 0.25, z: f.z, c: col, n: 5, sp: 2.2, life: 0.28, sz: 0.12, g: 5 });
    this.emit({ k: 'sound', n: 'jump' });
    this.thrusters.puff(f.x, f.y + 0.12, f.z, col, 5, 1.8, 0.25);
  }

  private doAirJump(f: Fighter, mob: AirMobility): void {
    f.vy = mob.airJumpSpeed;
    f.jumpCount++;
    f.prop = Math.max(0, f.prop - mob.airJumpCost);
    f.propDelay = PROP_REGEN_DELAY;
    f.grounded = false; f.groundId = -1; f.coyoteT = 0;
    f.jumpHoldT = mob.holdTime * 0.65;
    f.launchT = 0; f.fastFall = false; f.hovering = false; f.airHitstun = 0;
    f.bufJump = 0;
    const col = f.def.accent;
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: col, r0: 0.3, r1: 1.3, life: 0.22 });
    this.emit({ k: 'burst', x: f.x, y: f.y + 0.2, z: f.z, c: col, n: 8, sp: 2.8, life: 0.3, sz: 0.13, g: 2 });
    this.emit({ k: 'sound', n: 'airJump' });
    this.thrusters.puff(f.x, f.y + 0.1, f.z, col, 7, 2.4, -0.2);
  }

  private canDash(f: Fighter, mob: AirMobility): boolean {
    if (f.grounded) return true;
    return !f.airDash && f.airDashCount < mob.airDashes && f.prop >= mob.airDashCost && f.airHitstun <= 0;
  }

  private updateJumpPads(f: Fighter): void {
    if (f.jumpPadCd > 0) return;
    for (const pad of this.arena.jumpPads) {
      const dx = f.x - pad.x, dz = f.z - pad.z;
      const rr = pad.r + f.radius * 0.25;
      if (dx * dx + dz * dz > rr * rr) continue;
      if (f.y > pad.y + 0.7 || f.y < pad.y - 0.4) continue;
      if (!f.grounded && f.vy > 2) continue;
      this.launchFromPad(f, pad);
      break;
    }
  }

  private launchFromPad(f: Fighter, pad: JumpPadDef): void {
    const l = Math.hypot(pad.dirX, pad.dirZ) || 1;
    const dx = pad.dirX / l, dz = pad.dirZ / l;
    f.jumpPadCd = Math.max(0.35, pad.cooldown);
    f.vy = Math.max(f.vy, pad.power);
    f.vx = f.vx * 0.3 + dx * pad.hspeed;
    f.vz = f.vz * 0.3 + dz * pad.hspeed;
    f.grounded = false; f.groundId = -1; f.coyoteT = 0;
    f.jumpCount = 1; f.airDashCount = 0;
    f.jumpHoldT = 0; f.fastFall = false; f.hovering = false; f.dropThroughT = 0;
    f.airHitstun = 0; f.launchT = 0.16; f.fallSpeedScale = 1; f.knockdown = false;
    if (f.state === 'hurt') { f.state = 'idle'; f.stateT = 0; }
    pad.kick = 1;
    this.emit({ k: 'ring', x: pad.x, z: pad.z, y: pad.y + 0.08, c: 0xffd27a, r0: 0.4, r1: 2.2, life: 0.3 });
    this.emit({ k: 'burst', x: pad.x, y: pad.y + 0.4, z: pad.z, c: 0xffd27a, n: 12, sp: 4, life: 0.35, sz: 0.15, g: 3 });
    this.emit({ k: 'sound', n: 'launch' });
    this.emit({ k: 'shake', m: 0.22 });
    this.cue('dash', pad.x, pad.z, { y: pad.y + 0.6, color: 0xffd27a, power: 1.2, dirX: dx, dirZ: dz });
    this.thrusters.puff(pad.x, pad.y + 0.2, pad.z, 0xffd27a, 10, 3, 0.6);
  }

  /** Vertical position resolution: platform riding, ceilings, landing and recovery. */
  private moveVertical(f: Fighter, mob: AirMobility, dt: number, _vres: VerticalStepResult): void {
    const pfs = this.arena.platforms;
    if (f.grounded) {
      if (f.groundId >= 0) {
        const g = currentGround(pfs, f.x, f.z, f.radius, f.groundId);
        if (g) {
          if (!isSolid(g)) { f.x += g.dx; f.z += g.dz; }
          f.y = g.curY;
          return;
        }
        // walked off the platform edge
        f.grounded = false;
        f.groundId = -1;
        f.vy = 0;
        f.coyoteT = mob.coyoteTime;
        if (f.jumpCount === 0) f.jumpCount = 1;
      } else {
        f.y = 0;
        return;
      }
    }
    const prevY = f.y;
    const nextY = f.y + f.vy * dt;
    if (f.vy > 0) {
      const ceil = ceilingBlock(pfs, f.x, f.z, prevY, nextY, BODY_HEIGHT, f.radius);
      if (ceil !== null) {
        f.y = ceil;
        f.vy = 0;
        f.jumpHoldT = 0;
      } else {
        f.y = nextY;
      }
      return;
    }
    const skipId = f.dropThroughT > 0 ? f.groundId : -99999;
    const hit = landingSurface(pfs, f.x, f.z, prevY, nextY, f.radius, skipId);
    if (nextY <= hit.y) {
      const impact = -f.vy;
      const wasAirDash = f.airDash;
      const wasKnockdown = f.knockdown;
      f.y = hit.y;
      f.vy = 0;
      f.grounded = true;
      f.groundId = hit.collider ? hit.collider.id : -1;
      f.jumpCount = 0; f.airDashCount = 0; f.airDash = false;
      f.fastFall = false; f.hovering = false; f.dropThroughT = 0; f.jumpHoldT = 0;
      f.airHitstun = 0; f.launchT = 0; f.fallSpeedScale = 1; f.knockdown = false; f.airTechCd = 0;
      f.diveUsed = false; f.diveTargetId = -1;
      if (f.diveBuf > 0) {
        // buffered dive press that reaches the ground converts into a ground basic press
        this.noteBufferRejected(f, 'grounded', 'dive');
        f.bufBasic = Math.max(f.bufBasic, bufferWindow('basic', this.bufferT));
        f.diveBuf = 0;
      }
      if (f.state === 'hurt' || (f.state === 'dash' && wasAirDash)) { f.state = 'idle'; f.stateT = 0; }
      const fast = impact > 15.5 || wasKnockdown;
      f.landingT = fast ? Math.max(LANDING_RECOVERY_FAST, wasKnockdown ? 0.28 : 0.1) : mob.landingRecovery;
      const accent = f.def.accent;
      const r = fast ? Math.min(2.9, 2.0 + Math.max(0, impact - 15.5) * 0.035) : 1.4;
      this.decals.impact(f.x, f.y, f.z, r, accent);
      this.thrusters.puff(f.x, f.y + 0.12, f.z, fast ? 0xffffff : accent, fast ? 12 : 5, fast ? 3.4 : 2.0, 0.3);
      this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: accent, r0: fast ? 0.5 : 0.3, r1: r, life: fast ? 0.3 : 0.22 });
      this.emit({ k: 'burst', x: f.x, y: f.y + 0.25, z: f.z, c: accent, n: fast ? 12 : 5, sp: fast ? 4.2 : 2.2, life: 0.3, sz: 0.13, g: 6 });
      if (fast) this.emit({ k: 'burst', x: f.x, y: f.y + 0.15, z: f.z, c: 0xcbbba6, n: 8, sp: 3.2, life: 0.4, sz: 0.18, g: 2 });
      this.emit({ k: 'sound', n: fast ? 'landHeavy' : 'land' });
      if (fast) {
        this.emit({ k: 'shake', m: wasKnockdown ? 0.45 : 0.3 });
        this.cue('dash', f.x, f.z, { y: f.y + 0.3, color: accent, power: 1.3 });
      }
    } else {
      f.y = nextY;
      if (f.dropThroughT <= 0) f.groundId = -1;
    }
  }

  private emitTrail(f: Fighter, color: number, life: number): void {
    if (Math.random() < 0.8) {
      this.emit({ k: 'burst', x: f.x, y: f.y + 0.9, z: f.z, c: color, n: 1, sp: 0.8, life, sz: 0.12, g: 0 });
    }
  }

  // ---- basic attack ----

  private startAttack(f: Fighter): void {
    const b = f.def.basic;
    if (f.comboTimer > 0 && f.def.id === 'blade') f.comboStep = (f.comboStep + 1) % 3;
    else f.comboStep = 0;
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('attack_use', { idx: f.idx, mech: f.mech, step: f.comboStep });
    f.comboTimer = 0.95;
    f.state = 'attack';
    f.attackT = 0;
    f.stateT = 0;
    f.attackHitDone = false;
    f.attackMove = 0;
    f.actionHit = false;
    f.actionBlocked = false;
    f.diveHit = false;
    f.diveStartT = 0;
    const rateMul = (f.hasteT > 0 ? 0.55 : 1) * (f.huntT > 0 ? 0.55 : 1);
    f.basicCd = b.cooldown * rateMul;
    const finisher = f.mech === 'blade' && f.comboStep === 2;
    f.attackDur = Math.max(b.cooldown * rateMul * (finisher ? 1.18 : 1), b.windup + 0.08);
    f.guard = false;
    f.atkAssist = false;
    if (b.type === 'melee') this.applyAimAssist(f, b.range, b.arc);
  }

  private startGrab(f: Fighter): void {
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('grab_use', { idx: f.idx, mech: f.mech });
    f.state = 'attack';
    f.attackT = 0;
    f.stateT = 0;
    f.attackHitDone = false;
    f.attackMove = 1;
    f.actionHit = false;
    f.actionBlocked = false;
    f.atkAssist = false;
    f.attackDur = GRAB_RECOVERY;
    f.grabCd = 1.1;
    f.guard = false;
    const [dx, dz] = this.aimDir(f);
    f.yaw = Math.atan2(dx, dz);
    this.emit({ k: 'sound', n: 'grab' });
    this.emit({ k: 'burst', x: f.x + dx * 1.0, y: f.y + 1.1, z: f.z + dz * 1.0, c: 0xffd28a, n: 5, sp: 2.4, life: 0.2, sz: 0.11, g: 2 });
  }

  /** Air-to-ground slam: launch, short startup, fast dive with weak tracking, dive hit + landing AOE (§4). */
  private startSlam(f: Fighter): void {
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('slam_use', { idx: f.idx, mech: f.mech });
    const tuning = SLAM_TUNING[f.mech as SlamMech] ?? SLAM_TUNING.blade;
    f.state = 'attack';
    f.attackT = 0;
    f.stateT = 0;
    f.attackHitDone = false;
    f.attackMove = 2;
    f.actionHit = false;
    f.actionBlocked = false;
    f.diveUsed = true;
    f.diveHit = false;
    f.diveStartT = -1;
    f.slamArmor = tuning.armorT;
    f.attackDur = AIR_SLAM_MAX_T;
    f.basicCd = 0.35;
    f.guard = false;
    f.landingT = 0;
    f.atkAssist = false;
    const foe = this.fighters[1 - f.idx];
    const locked = this.inputs[f.idx].lockTarget === true && foe.alive && foe.invuln <= 0;
    f.diveTargetId = locked ? foe.idx : -1;
    let dx = (locked ? foe.x : f.aimX) - f.x;
    let dz = (locked ? foe.z : f.aimZ) - f.z;
    const dl = Math.hypot(dx, dz);
    if (dl > 0.05) { dx /= dl; dz /= dl; } else { [dx, dz] = this.aimDir(f); }
    f.vx = dx * tuning.launchSpeed;
    f.vz = dz * tuning.launchSpeed;
    f.vy = Math.min(f.vy, 0.8);
    f.fastFall = false;
    f.hovering = false;
    f.jumpHoldT = 0;
    const col = f.def.accent;
    this.emit({ k: 'sound', n: 'cast' });
    if (f.mech === 'tank') this.emit({ k: 'sound', n: 'charge' });
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: col, r0: 0.4, r1: tuning.radius, life: 0.24 });
    this.emit({ k: 'burst', x: f.x, y: f.y + 0.9, z: f.z, c: col, n: 6, sp: 2.4, life: 0.24, sz: 0.12, g: 0 });
    this.cue('dash', f.x, f.z, { y: f.y + 0.9, color: col, power: 0.9, dirX: dx, dirZ: dz });
    if (this.opts.mode === 'training' && f.idx === 0) this.trainingStats.slamAttempts++;
  }

  private updateAttack(f: Fighter, dt: number): void {
    const b = f.def.basic;
    f.attackT += dt;
    f.stateT = f.attackT;
    if (f.attackMove === 1) {
      if (!f.attackHitDone && f.attackT >= GRAB_WINDUP) {
        f.attackHitDone = true;
        this.grabStrike(f);
      }
      if (f.attackT >= f.attackDur) this.clearActionState(f);
      return;
    }
    if (f.attackMove === 2) {
      const tuning = SLAM_TUNING[f.mech as SlamMech] ?? SLAM_TUNING.blade;
      if (f.diveStartT >= 0) {
        // recovering from dive hit or landing; no further hits
        if (f.attackT >= f.attackDur) this.clearActionState(f);
        return;
      }
      if (f.attackT >= AIR_SLAM_MAX_T) { this.clearActionState(f); return; }
      if (!f.grounded) {
        if (f.attackT >= tuning.startup) {
          // weak early-window tracking toward locked target or aim point
          const foe = this.fighters[1 - f.idx];
          const onLock = f.diveTargetId >= 0 && foe.alive && foe.idx === f.diveTargetId;
          const tx = onLock ? foe.x : f.aimX;
          const tz = onLock ? foe.z : f.aimZ;
          const adj = slamTrackAdjust({
            vx: f.vx, vz: f.vz, ax: f.x, az: f.z, aimX: tx, aimZ: tz,
            t: f.attackT, window: tuning.trackWindow, startup: tuning.startup,
            frac: tuning.trackFrac, fallSpeed: Math.max(0, -f.vy), dt,
          });
          f.vx = adj.vx; f.vz = adj.vz;
          f.vy = Math.min(f.vy, -tuning.diveSpeed);
          this.emitTrail(f, f.def.accent, 0.2);
          this.slamDiveStrike(f, tuning);
        }
      } else {
        // landing: single AOE blast + hit/whiff recovery split
        f.diveStartT = f.attackT;
        f.attackHitDone = true;
        const col = f.def.accent;
        const r = tuning.radius;
        this.emit({ k: 'explode', x: f.x, z: f.z, r, c: col, y: f.y });
        this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw, c: col, range: r + 0.1, arc: 360, life: 0.24, y: f.y + 0.3, pitch: 0 });
        this.emit({ k: 'flashfx', x: f.x, y: f.y + 0.8, z: f.z, c: 0xffe6c4, size: r * 0.8, life: 0.14, core: 0.5 });
        this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.08, c: 0xffffff, r0: 0.4, r1: r + 0.4, life: 0.3 });
        this.emit({ k: 'sound', n: 'slam' });
        this.emit({ k: 'shake', m: 0.45 });
        this.opts.hooks.cam?.('slam', f.x, f.z, f.mech === 'tank' ? 1 : 0.8);
        this.cue('hammer_slam', f.x, f.z, { y: f.y + 0.5, color: col, power: 1.2 });
        const heavySlam = f.mech === 'tank' || f.mech === 'anvil';
        const hits = this.instantBlast(f, f.x, f.z, r, tuning.damage, tuning.knock, {
          color: col, slash: false, groundLevel: true, launch: 0,
          slow: tuning.slow > 0 ? tuning.slow : undefined, slowDur: tuning.slowDur > 0 ? tuning.slowDur : undefined,
          airStun: 0.34, slam: true, fromSlam: true, parryable: tuning.parryable, heavy: heavySlam,
        });
        if (f.state !== 'attack') return; // parried on landing
        f.actionHit = hits > 0;
        f.landingT = Math.max(f.landingT, heavySlam ? 0.2 : 0.16);
        f.attackDur = f.attackT + (hits > 0 ? tuning.hitRecover : tuning.whiffRecover);
        if (this.opts.mode === 'training' && f.idx === 0) {
          if (hits > 0) this.trainingStats.slamLandHits++;
          else {
            this.trainingStats.slamWhiffs++;
            this.lastSlamWasWhiff = true;
            this.lastSlamWhiffT = this.time;
          }
        }
        if (hits > 0) this.lastSlamWasWhiff = false;
      }
      return;
    }
    if (!f.attackHitDone && f.attackT >= b.windup) {
      f.attackHitDone = true;
      if (b.type === 'melee') {
        let dmg = b.damage;
        let knock = b.knockback;
        let kind: DmgKind = 'normal';
        let comboFinisher = false;
        let launch = 0;
        let airStun = 0.3;
        let pitch = 0.12;
        const aimP = this.aimPitch(f);
        const airTarget = !f.grounded;
        if (f.mech === 'blade') {
          if (f.comboStep === 0) pitch = 0.16;
          else if (f.comboStep === 1) {
            // second slash doubles as an anti-air up-slash when the aim is raised
            pitch = aimP > 0.12 ? Math.max(0.34, Math.min(0.85, aimP)) : -0.14;
            if (pitch > 0) { launch = 3.4; airStun = 0.4; }
          } else {
            pitch = aimP > 0.12 ? Math.max(0.2, Math.min(0.85, aimP)) : -0.52;
          }
          if (f.comboStep === 2) { dmg *= 1.4; knock += 2; kind = 'crit'; comboFinisher = true; launch = 7.8; airStun = 0.5; }
        } else if (f.mech === 'tank') {
          // hammer: up-swing when aiming up or airborne, otherwise downward heavy swing
          if (aimP > 0.12 || airTarget) {
            pitch = aimP > 0.12 ? Math.max(0.35, Math.min(0.85, aimP)) : 0.35;
            launch = 4.2; airStun = 0.42;
          } else {
            pitch = -0.62;
            airStun = 0.3;
          }
        } else if (f.mech === 'dash' && aimP > 0.2) {
          // v2.3.0: dash's up-aimed slash doubles as an anti-air launcher (finisher launches higher)
          pitch = Math.max(0.1, Math.min(0.7, aimP));
          const finisher = f.comboStep === 2;
          launch = finisher ? 4.8 : 3.2;
          airStun = finisher ? 0.46 : 0.38;
        } else if (f.mech === 'anvil') {
          // furnace-heavy fists: rising uppercut when aiming up / airborne, otherwise downward smash
          if (aimP > 0.12 || airTarget) {
            pitch = aimP > 0.12 ? Math.max(0.35, Math.min(0.85, aimP)) : 0.35;
            launch = 4.2; airStun = 0.42;
          } else {
            pitch = -0.6;
            airStun = 0.3;
          }
        } else if (f.mech === 'wolf') {
          // direwolf claws: fast alternating rakes with a light anti-air
          if (aimP > 0.12 || airTarget) {
            pitch = aimP > 0.12 ? Math.max(0.25, Math.min(0.8, aimP)) : 0.26;
            launch = 3.4; airStun = 0.34;
          } else {
            pitch = f.comboStep % 2 ? -0.22 : 0.14;
            airStun = 0.26;
          }
        }
        const heavyMech = f.mech === 'tank' || f.mech === 'anvil';
        const color = f.def.accent;
        this.emit({ k: 'sound', n: heavyMech ? 'heavyHit' : 'slash' });
        if (heavyMech) this.emit({ k: 'shake', m: 0.2 });
        this.cue('melee_swing', f.x + Math.sin(f.yaw) * 0.9, f.z + Math.cos(f.yaw) * 0.9, { y: f.y + 1.1, color, power: heavyMech ? 1.2 : 0.9, dirX: Math.sin(f.yaw), dirZ: Math.cos(f.yaw) });
        this.meleeStrike(f, b.range, b.arc, dmg, knock, { kind, color, isDashHit: false, finisher: comboFinisher, launch, airStun, pitch });
        if (comboFinisher && this.pveHas(f, 'b_finisher_blast')) {
          const fx = f.x + Math.sin(f.yaw) * 1.5, fz = f.z + Math.cos(f.yaw) * 1.5;
          this.emit({ k: 'ring', x: fx, z: fz, y: f.y + 0.06, c: 0xff6a3a, r0: 0.4, r1: 2.4, life: 0.28 });
          this.emit({ k: 'flashfx', x: fx, y: f.y + 1.0, z: fz, c: 0xffb070, size: 1.9, life: 0.14, core: 0.45 });
          this.emit({ k: 'sound', n: 'explosion' });
          this.instantBlast(f, fx, fz, 2.4, 12, 3, { color: 0xff7a3a, slash: false, launch: 4, airStun: 0.3 });
        }
      } else {
        const [dx, dy, dz] = this.aimDir3(f);
        const mx = f.x + dx * 1.25, my = f.y + 1.35 + dy * 1.25, mz = f.z + dz * 1.25;
        const boltColor = f.mech === 'falcon' ? 0xffa630 : 0xffc233;
        this.spawnProjectile({
          owner: f.idx, kind: 'bolt',
          x: mx, y: my, z: mz,
          vx: dx * b.projectileSpeed, vy: dy * b.projectileSpeed, vz: dz * b.projectileSpeed,
          gravity: 0,
          speed: b.projectileSpeed, damage: b.damage, knock: b.knockback,
          radius: 0.32, pierce: false, life: b.range / Math.max(1, b.projectileSpeed), color: boltColor,
          airStun: 0.28,
        });
        if (this.pveHas(f, 'c_double_bolt')) {
          const a2 = 0.085;
          const dx2 = dx * Math.cos(a2) - dz * Math.sin(a2);
          const dz2 = dx * Math.sin(a2) + dz * Math.cos(a2);
          this.spawnProjectile({
            owner: f.idx, kind: 'bolt',
            x: f.x + dx2 * 1.25, y: my, z: f.z + dz2 * 1.25,
            vx: dx2 * b.projectileSpeed, vy: dy * b.projectileSpeed, vz: dz2 * b.projectileSpeed,
            gravity: 0,
            speed: b.projectileSpeed, damage: b.damage * 0.75, knock: b.knockback * 0.7,
            radius: 0.32, pierce: false, life: b.range / Math.max(1, b.projectileSpeed), color: 0xffc233,
            airStun: 0.28,
          });
        }
        this.emit({ k: 'sound', n: 'shoot' });
        this.emit({ k: 'flashfx', x: mx, y: my, z: mz, c: 0xffe08a, size: 0.95, life: 0.09, core: 0.5 });
        this.emit({ k: 'sparks', x: mx, y: my, z: mz, c: 0xffd76a, n: 6, sp: 7, dx, dy, dz, cone: 0.38, life: 0.2, sz: 0.11, g: 2 });
        this.emit({ k: 'lightfx', x: mx, y: my, z: mz, c: boltColor, i: 16 });
        this.emit({ k: 'burst', x: f.x + dx * 1.4, y: f.y + 1.35 + dy * 1.4, z: f.z + dz * 1.4, c: 0xffd76a, n: 5, sp: 3, life: 0.18, sz: 0.12, g: 0 });
        this.cue('projectile_fire', f.x + dx * 1.35, f.z + dz * 1.35, { y: f.y + 1.35, color: 0xffd76a, dirX: dx, dirZ: dz });
      }
    }
    if (f.attackT >= f.attackDur) {
      f.state = 'idle';
      f.stateT = 0;
      f.actionHit = false;
      f.actionBlocked = false;
      f.atkAssist = false;
    }
  }

  /** Dive-phase contact check: downward melee capsule hit, pogo bounce and recovery timer. */
  private slamDiveStrike(f: Fighter, tuning: SlamTuning): void {
    const foe = this.fighters[1 - f.idx];
    if (!foe.alive || foe.invuln > 0) return;
    if (!downwardMeleeHits(f.x, f.y, f.z, foe.x, foe.y, foe.z, foe.radius, tuning.reach, tuning.hitRadius)) return;
    const airTarget = !foe.grounded;
    const dx = foe.x - f.x, dz = foe.z - f.z;
    const d = Math.hypot(dx, dz);
    const nx = d > 0.05 ? dx / d : Math.sin(f.yaw), nz = d > 0.05 ? dz / d : Math.cos(f.yaw);
    const hy = Math.max(foe.y + 0.4, Math.min(foe.y + BODY_HEIGHT, f.y - 0.2));
    const result = this.applyDamage(foe, f.idx, tuning.diveDamage, tuning.knock * 0.65, nx, nz, {
      slam: !airTarget, airStun: airTarget ? 0.42 : 0, launch: 0,
      parryable: tuning.parryable, heavy: f.mech === 'tank' || f.mech === 'anvil', fromSlam: true,
      hitX: foe.x - nx * foe.radius * 0.5, hitY: hy, hitZ: foe.z - nz * foe.radius * 0.5,
    });
    if (result === 'parried') return;
    f.diveHit = true;
    f.attackHitDone = true;
    f.diveStartT = f.attackT;
    f.attackDur = f.attackT + tuning.diveHitRecover;
    f.actionHit = result !== 'miss';
    const col = f.def.accent;
    this.emit({ k: 'flashfx', x: foe.x, y: hy, z: foe.z, c: 0xffe6c4, size: 1.5, life: 0.12, core: 0.5 });
    this.emit({ k: 'ring', x: foe.x, z: foe.z, y: hy, c: col, r0: 0.3, r1: 1.8, life: 0.22 });
    this.opts.hooks.cam?.('slam', foe.x, foe.z, 0.65);
    // pogo bounce off the struck target
    f.vy = tuning.bounceVy;
    f.vx = -nx * 1.6;
    f.vz = -nz * 1.6;
    f.grounded = false;
    f.groundId = -1;
    f.launchT = 0;
    if (airTarget && result !== 'miss' && foe.alive) {
      // aerial dive hit spikes the target down toward the ground
      foe.vy = Math.min(foe.vy, -12);
      foe.fastFall = true;
      foe.knockdown = true;
    }
    if (this.opts.mode === 'training' && f.idx === 0) this.trainingStats.slamDiveHits++;
  }

  private grabStrike(f: Fighter): void {
    const [dx, dz] = this.aimDir(f);
    const yaw = Math.atan2(dx, dz);
    const px = f.x + dx * 1.05, pz = f.z + dz * 1.05;
    this.emit({ k: 'ring', x: px, z: pz, y: f.y + 0.06, c: 0xffd28a, r0: 0.3, r1: 1.5, life: 0.22 });
    this.emit({ k: 'burst', x: px, y: f.y + 1.1, z: pz, c: 0xffd28a, n: 8, sp: 3.2, life: 0.26, sz: 0.13, g: 3 });
    const foe = this.fighters[1 - f.idx];
    if (!foe.alive || foe.invuln > 0 || foe.fortT > 0) return;
    const vx = foe.x - f.x, vz = foe.z - f.z;
    const d = Math.hypot(vx, vz);
    const ang = Math.abs(angleDiff(Math.atan2(vx, vz) - yaw));
    if (d - foe.radius > 2.15 || ang > 0.95 || Math.abs(foe.y - f.y) > 1.8) return;
    const nx = d > 0.05 ? vx / d : dx, nz = d > 0.05 ? vz / d : dz;
    if (foe.guard && foe.guardBreakT <= 0 && foe.energy > 0) {
      // grab crushes sustained guard — beats both blocking and a held parry window
      if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('grab_break', { idx: f.idx, mech: f.mech });
      f.guardBreaks++;
      foe.parryT = 0;
      foe.parryCounterT = 0;
      this.breakGuard(foe);
      this.applyDamage(foe, f.idx, 10, 4, nx, nz, { ignoreGuard: true, parryable: false });
      this.opts.hooks.cam?.('slam', foe.x, foe.z, 0.6);
    } else {
      if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('grab_hit', { idx: f.idx, mech: f.mech });
      this.applyDamage(foe, f.idx, 14, 4.5, nx, nz, { ignoreGuard: true, parryable: false });
      if (foe.alive && foe.fortT <= 0 && (foe.state === 'idle' || foe.state === 'attack' || foe.state === 'skill' || foe.state === 'dash')) {
        foe.state = 'hurt';
        foe.stateT = Math.max(foe.stateT, 0.42);
        foe.attackT = 0; foe.airDash = false; foe.spinActive = false; foe.castSkill = -1; foe.actionHit = false;
      }
    }
  }

  // ---- skills ----

  private startSkill(f: Fighter, idx: number): void {
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('skill_use', { idx: f.idx, skill: idx, mech: f.mech });
    const sk = f.def.skills[idx];
    const [dx, dz] = this.aimDir(f);
    f.skills[idx] = sk.cooldown * this.rule.cdMul * (f.objBuffT > 0 ? 0.7 : 1);
    f.state = 'skill';
    f.castSkill = idx;
    f.castT = 0;
    f.castStage = 0;
    f.stateT = 0;
    f.spinActive = false;
    f.actionHit = false;
    f.actionBlocked = false;
    f.attackMove = 0;
    f.attackHitDone = false;
    f.diveHit = false;
    f.diveStartT = 0;
    f.atkAssist = false;
    f.castDirX = dx; f.castDirZ = dz;
    f.guard = false;
    f.landingT = 0;
    const aimLen = Math.min(14, Math.max(1.5, Math.hypot(f.aimX - f.x, f.aimZ - f.z)));
    f.castAimX = f.x + dx * aimLen;
    f.castAimZ = f.z + dz * aimLen;
    f.castAimY = f.aimY;
    this.emit({ k: 'sound', n: 'cast' });
    const col = f.def.color;
    const ry = f.y + 0.06;
    this.cue('skill_cast', f.x, f.z, { y: f.y + 1.2, color: col, power: 1, dirX: dx, dirZ: dz });
    if (idx === 2) {
      this.opts.hooks.impact?.({
        kind: 'ult', x: f.x, y: f.y + 1.3, z: f.z, dirX: dx, dirZ: dz, power: 1.6,
        attackerIdx: f.idx, targetIdx: 1 - f.idx,
        heavy: true, crit: false, ult: true, combo: 0, dmg: 0,
        color: f.def.color, accent: f.def.accent, edged: f.def.basic.type === 'melee', skill: sk.name,
      });
    }

    if (f.mech === 'blade') {
      if (idx === 0) {
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: col, r0: 0.5, r1: 2.2, life: 0.25 });
      } else if (idx === 1) {
        f.invuln = Math.max(f.invuln, 0.38);
        this.emit({ k: 'sound', n: 'dash' });
        this.emit({ k: 'burst', x: f.x, y: f.y + 0.9, z: f.z, c: col, n: 10, sp: 3, life: 0.3, sz: 0.16, g: 0 });
        this.cue('dash', f.x, f.z, { y: f.y + 0.9, color: col, power: 1.1, dirX: dx, dirZ: dz });
      } else {
        f.spinActive = true;
        this.emit({ k: 'sound', n: 'charge' });
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: col, r0: 0.6, r1: 3.8, life: 0.35 });
      }
    } else if (f.mech === 'cannon') {
      if (idx === 0) {
        this.emit({ k: 'sound', n: 'charge' });
        this.emit({ k: 'ring', x: f.x + dx * 1.4, z: f.z + dz * 1.4, y: ry, c: 0x66e8ff, r0: 0.2, r1: 1.0, life: 0.34 });
      } else if (idx === 1) {
        // lobbed bomb: lands at the aimed ground point
        const [px, pz] = [-dz, dx];
        const spots: [number, number, number][] = [[f.castAimX, f.castAimZ, 0]];
        if (this.pveHas(f, 'c_bomb_rain')) {
          spots.push([f.castAimX + px * 1.8, f.castAimZ + pz * 1.8, 0.1]);
          spots.push([f.castAimX - px * 1.8, f.castAimZ - pz * 1.8, 0.2]);
        }
        for (const [tx, tz, extra] of spots) {
          this.spawnAoe(f.idx, tx, tz, 3.4, 0.42 + extra, 30, 9, 0xff8a33, 0, 0, 6.2, 0.4);
          this.spawnProjectile({
            owner: f.idx, kind: 'bomb',
            x: f.x, y: f.y + 1.4, z: f.z, vx: 0, vy: 0, vz: 0, gravity: 0, speed: 0, damage: 0, knock: 0,
            radius: 0, pierce: false, life: 0.42 + extra, color: 0xff8a33,
            sx: f.x, sz: f.z, tx, tz, y0: f.y + 1.4, ty: 0.12, dur: 0.42 + extra,
          });
        }
        this.emit({ k: 'sound', n: 'shoot' });
        this.cue('projectile_fire', f.x, f.z, { y: f.y + 1.4, color: 0xff8a33, dirX: dx, dirZ: dz, power: 1.2 });
      } else {
        // orbital barrage: 3 strikes
        this.emit({ k: 'sound', n: 'charge' });
        this.emit({ k: 'shake', m: 0.25 });
        const px = -dz, pz = dx;
        this.spawnAoe(f.idx, f.castAimX, f.castAimZ, 4.5, 0.5, 24, 8, 0xffc233, 0, 0, 5.5, 0.4);
        this.spawnAoe(f.idx, f.castAimX + px * 1.7, f.castAimZ + pz * 1.7, 4.5, 0.8, 24, 8, 0xffc233, 0, 0, 5.5, 0.4);
        this.spawnAoe(f.idx, f.castAimX - px * 1.5, f.castAimZ - pz * 1.5, 4.5, 1.1, 24, 8, 0xffc233, 0, 0, 5.5, 0.4);
      }
    } else if (f.mech === 'tank') {
      if (idx === 0) {
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: col, r0: 0.4, r1: 1.8, life: 0.3 });
      } else if (idx === 1) {
        f.drT = Math.max(f.drT, 2.0);
        f.drVal = Math.max(f.drVal, 0.4);
        this.emit({ k: 'sound', n: 'shieldUp' });
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0x3aa7ff, r0: 0.5, r1: 2.4, life: 0.35 });
      } else {
        f.drT = Math.max(f.drT, 3.5);
        f.drVal = Math.max(f.drVal, 0.3);
        f.fortT = 3.5;
        f.fortPulse = 0.25;
        this.emit({ k: 'sound', n: 'shieldUp' });
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0x3aa7ff, r0: 0.6, r1: 3.2, life: 0.4 });
        this.emit({ k: 'shake', m: 0.3 });
      }
    } else if (f.mech === 'falcon') {
      if (idx === 0) {
        // 长轨钉射: charge the rail nail
        this.emit({ k: 'sound', n: 'charge' });
        this.emit({ k: 'ring', x: f.x + dx * 1.4, z: f.z + dz * 1.4, y: ry, c: 0xffa630, r0: 0.2, r1: 1.1, life: 0.34 });
      } else if (idx === 1) {
        // 羽披折跃: short feather dash + fire-rate buff
        f.invuln = Math.max(f.invuln, 0.22);
        this.emit({ k: 'sound', n: 'dash' });
        this.emit({ k: 'burst', x: f.x, y: f.y + 1.0, z: f.z, c: 0xffa630, n: 10, sp: 3.2, life: 0.3, sz: 0.15, g: 0 });
        this.cue('dash', f.x, f.z, { y: f.y + 0.9, color: 0xffa630, power: 1.1, dirX: dx, dirZ: dz });
      } else {
        // 天穹贯穿: lock the ray, brief delay before firing
        this.emit({ k: 'sound', n: 'charge' });
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0xffd27a, r0: 0.6, r1: 3.2, life: 0.35 });
        this.emit({ k: 'shake', m: 0.2 });
      }
    } else if (f.mech === 'anvil') {
      if (idx === 0) {
        // 八边崩击: fan-shaped guard-crushing punch
        this.emit({ k: 'ring', x: f.x + dx * 1.4, z: f.z + dz * 1.4, y: ry, c: 0xff7a2a, r0: 0.4, r1: 2.2, life: 0.28 });
      } else if (idx === 1) {
        // 液压突进: forward ram
        this.emit({ k: 'sound', n: 'dash' });
        this.emit({ k: 'burst', x: f.x, y: f.y + 0.8, z: f.z, c: 0xffb04a, n: 10, sp: 3.4, life: 0.3, sz: 0.15, g: 0 });
        this.cue('dash', f.x, f.z, { y: f.y + 0.8, color: 0xffb04a, power: 1.1, dirX: dx, dirZ: dz });
      } else {
        // 定音落锤: leap, then slam down with a forge burn zone
        f.grounded = false; f.groundId = -1;
        f.vy = 6.6; f.vx = dx * 4.2; f.vz = dz * 4.2;
        f.fastFall = false; f.hovering = false; f.jumpHoldT = 0;
        if (f.jumpCount === 0) f.jumpCount = 1;
        this.emit({ k: 'sound', n: 'charge' });
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0xff7a2a, r0: 0.6, r1: 4.2, life: 0.4 });
        this.emit({ k: 'shake', m: 0.3 });
      }
    } else if (f.mech === 'wolf') {
      if (idx === 0) {
        // 狼爪裂袭: three-stage claw rush
        this.emit({ k: 'ring', x: f.x + dx * 1.2, z: f.z + dz * 1.2, y: ry, c: 0xb8ff3a, r0: 0.3, r1: 1.6, life: 0.22 });
      } else if (idx === 1) {
        // 尾脊横扫: armored tail sweep behind & to the sides
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0xb8ff3a, r0: 0.5, r1: 2.8, life: 0.28 });
      } else {
        // 月下围猎: speed + attack speed burst, kills refresh movement
        f.huntT = this.pveHas(f, 'w_hunt_time') ? 9 : 6;
        this.emit({ k: 'sound', n: 'charge' });
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0xb8ff3a, r0: 0.5, r1: 3.4, life: 0.4 });
        this.emit({ k: 'burst', x: f.x, y: f.y + 1.0, z: f.z, c: 0xb8ff3a, n: 16, sp: 4, life: 0.35, sz: 0.16, g: 0 });
        this.emit({ k: 'flash', c: '#d8ff8a', a: 0.12, d: 0.2 });
        this.emit({ k: 'shake', m: 0.25 });
      }
    } else {
      // dash
      if (idx === 0) {
        f.invuln = Math.max(f.invuln, 0.34);
      } else if (idx === 1) {
        f.invuln = Math.max(f.invuln, 0.45);
        f.speedT = Math.max(f.speedT, 1.6);
        this.spawnAoe(f.idx, f.x, f.z, this.pveHas(f, 'd_e_big') ? 4.35 : 2.9, 0.65, this.pveHas(f, 'd_e_big') ? 33 : 22, 6, 0xa855ff, 0, 0, 4.5, 0.35);
        this.emit({ k: 'sound', n: 'teleport' });
        this.emit({ k: 'burst', x: f.x, y: f.y + 1, z: f.z, c: col, n: 12, sp: 3.5, life: 0.35, sz: 0.16, g: 0 });
      } else {
        f.invuln = Math.max(f.invuln, 0.75);
        this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: col, r0: 0.4, r1: 2.6, life: 0.3 });
      }
    }
  }

  private updateSkill(f: Fighter, dt: number): void {
    f.castT += dt;
    f.stateT = f.castT;
    const t = f.castT;
    const dirX = f.castDirX, dirZ = f.castDirZ;
    const foe = this.fighters[1 - f.idx];
    const col = f.def.color;
    const ry = f.y + 0.06;

    if (f.mech === 'blade') {
      if (f.castSkill === 0) {
        const qWide = this.pveHas(f, 'b_q_wide');
        if (t >= 0.04 && t <= 0.2) {
          this.moveStep(f, dirX * (qWide ? 24 : 21.5) * dt, dirZ * (qWide ? 24 : 21.5) * dt);
          this.emitTrail(f, col, 0.25);
        }
        if (t >= 0.16 && f.castStage === 0) {
          f.castStage = 1;
          this.emit({ k: 'sound', n: 'slash' });
          this.emit({ k: 'shake', m: 0.3 });
          this.emit({ k: 'flashfx', x: f.x + dirX * 2.2, y: f.y + 1.2, z: f.z + dirZ * 2.2, c: col, size: 1.6, life: 0.16, core: 0.5 });
          this.emit({ k: 'lightfx', x: f.x + dirX * 2.0, y: f.y + 1.3, z: f.z + dirZ * 2.0, c: col, i: 24 });
          this.meleeStrike(f, qWide ? 5.7 : 4.9, qWide ? 185 : 165, qWide ? 39 : 30, 8, { kind: 'crit', color: col, isDashHit: false, launch: 6.5, airStun: 0.45, pitch: 0.62 });
        }
        if (t >= 0.44) this.endSkill(f);
      } else if (f.castSkill === 1) {
        if (t <= 0.16) {
          this.moveStep(f, dirX * 26.5 * dt, dirZ * 26.5 * dt);
          this.emitTrail(f, col, 0.3);
        }
        if (t >= 0.14 && f.castStage === 0) {
          f.castStage = 1;
          this.emit({ k: 'sound', n: 'slash' });
          this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw, c: col, range: 2.6, arc: 360, life: 0.25, y: f.y + 1.0, pitch: 0.3 });
          this.emit({ k: 'flashfx', x: f.x, y: f.y + 1.1, z: f.z, c: 0xffe6c4, size: 1.5, life: 0.12, core: 0.5 });
          this.instantBlast(f, f.x, f.z, 2.5, 24, 4, { color: col, slash: false, isDashHit: true, launch: 5.5, airStun: 0.4 });
        }
        if (t >= 0.36) this.endSkill(f);
      } else {
        // blade storm
        const tickAt = 0.16 + f.castStage * 0.3;
        if (t >= tickAt && f.castStage < 4) {
          f.castStage++;
          this.emit({ k: 'sound', n: 'slash' });
          this.emit({ k: 'shake', m: 0.24 });
          this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: col, r0: 0.8, r1: 3.8, life: 0.28 });
          this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw + f.castStage * 1.57, c: col, range: 4.0, arc: 360, life: 0.22, y: f.y + 1.0, pitch: f.castStage % 2 ? 0.32 : -0.28 });
          this.meleeStrike(f, 4.1, 360, 17, 5, { kind: 'normal', color: col, isDashHit: false, slash: false, airStun: 0.3 });
        }
        if (t >= 1.42) {
          f.spinActive = false;
          this.endSkill(f);
        }
      }
    } else if (f.mech === 'cannon') {
      if (f.castSkill === 0) {
        if (t >= 0.34 && f.castStage === 0) {
          f.castStage = 1;
          const [ax, ay, az] = this.aimDir3(f);
          const railCore = this.pveHas(f, 'c_rail_core');
          this.spawnProjectile({
            owner: f.idx, kind: 'rail',
            x: f.x + ax * 1.4, y: f.y + 1.35 + ay * 1.4, z: f.z + az * 1.4,
            vx: ax * 44, vy: ay * 44, vz: az * 44, gravity: 0, speed: 44,
            damage: railCore ? 46 : 33, knock: railCore ? 11 : 9, launch: 6, airStun: 0.45, radius: railCore ? 0.8 : 0.6, pierce: true, life: 0.95, color: 0x66e8ff,
          });
          this.emit({ k: 'sound', n: 'rail' });
          this.emit({ k: 'shake', m: 0.5 });
          this.emit({ k: 'burst', x: f.x + ax * 1.5, y: f.y + 1.35 + ay * 1.5, z: f.z + az * 1.5, c: 0x66e8ff, n: 16, sp: 7, life: 0.3, sz: 0.18, g: 0 });
          this.emit({ k: 'sparks', x: f.x + ax * 1.6, y: f.y + 1.35 + ay * 1.6, z: f.z + az * 1.6, c: 0xaef4ff, n: 18, sp: 13, dx: ax, dy: ay, dz: az, cone: 0.32, life: 0.24, sz: 0.13, g: 1 });
          this.emit({ k: 'flashfx', x: f.x + ax * 1.7, y: f.y + 1.35 + ay * 1.7, z: f.z + az * 1.7, c: 0x66e8ff, size: 2.6, life: 0.15, core: 0.6 });
          this.emit({ k: 'lightfx', x: f.x + ax * 1.6, y: f.y + 1.4, z: f.z + az * 1.6, c: 0x66e8ff, i: 42, d: 26 });
          this.emit({ k: 'burst', x: f.x - ax * 0.5, y: f.y + 0.2, z: f.z - az * 0.5, c: 0xb9a48a, n: 8, sp: 2.6, life: 0.35, sz: 0.16, g: 3, });
          this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0x66e8ff, r0: 0.5, r1: 2.0, life: 0.25 });
        }
        if (t >= 0.62) this.endSkill(f);
      } else if (f.castSkill === 1) {
        if (t >= 0.45) this.endSkill(f);
      } else {
        if (t >= 1.65) this.endSkill(f);
      }
    } else if (f.mech === 'tank') {
      if (f.castSkill === 0) {
        if (t >= 0.3 && f.castStage === 0) {
          f.castStage = 1;
          const cx = f.x + dirX * 2.1, cz = f.z + dirZ * 2.1;
          const qBig = this.pveHas(f, 't_quake_big');
          const qr = qBig ? 4.2 : 3.3;
          this.emit({ k: 'sound', n: 'heavyHit' });
          this.emit({ k: 'shake', m: 0.7 });
          this.emit({ k: 'explode', x: cx, z: cz, r: qr, c: col, y: f.y });
          this.emit({ k: 'flashfx', x: cx, y: f.y + 0.7, z: cz, c: 0xffe6c4, size: 2.4, life: 0.14, core: 0.5 });
          this.opts.hooks.cam?.('slam', cx, cz, 1);
          this.cue('hammer_slam', cx, cz, { y: f.y + 0.6, color: col, power: 1.3 });
          this.instantBlast(f, cx, cz, qr, qBig ? 26.25 : 21, 11, { color: col, slash: false, slow: 0.5, slowDur: 1.0, groundLevel: true, airStun: 0.3 });
        }
        if (t >= 0.78) this.endSkill(f);
      } else if (f.castSkill === 1) {
        if (t >= 0.25) this.endSkill(f);
      } else {
        if (t >= 0.3) this.endSkill(f);
      }
    } else if (f.mech === 'falcon') {
      if (f.castSkill === 0) {
        // 长轨钉射: fires a rail nail that pierces light targets and stops on heavy armor
        if (t >= 0.30 && f.castStage === 0) {
          f.castStage = 1;
          const [ax, ay, az] = this.aimDir3(f);
          const pierceUp = this.pveHas(f, 'f_rail_pierce');
          const dmgQ = pierceUp ? 36 * 1.35 : 36;
          this.spawnProjectile({
            owner: f.idx, kind: 'rail',
            x: f.x + ax * 1.5, y: f.y + 1.35 + ay * 1.5, z: f.z + az * 1.5,
            vx: ax * 46, vy: ay * 46, vz: az * 46, gravity: 0, speed: 46,
            damage: dmgQ, knock: 8, launch: 5.5, airStun: 0.45, radius: 0.5, pierce: true, life: 1.1, color: 0xffa630,
            pierceDecay: pierceUp ? 1 : 0.75, pierceHeavyStop: true,
          });
          this.emit({ k: 'sound', n: 'rail' });
          this.emit({ k: 'shake', m: 0.35 });
          this.emit({ k: 'flashfx', x: f.x + ax * 1.6, y: f.y + 1.35 + ay * 1.6, z: f.z + az * 1.6, c: 0xffd27a, size: 2.0, life: 0.14, core: 0.6 });
          this.emit({ k: 'sparks', x: f.x + ax * 1.6, y: f.y + 1.35 + ay * 1.6, z: f.z + az * 1.6, c: 0xffe0a0, n: 14, sp: 11, dx: ax, dy: ay, dz: az, cone: 0.3, life: 0.22, sz: 0.13, g: 1 });
          this.emit({ k: 'lightfx', x: f.x + ax * 1.6, y: f.y + 1.4, z: f.z + az * 1.6, c: 0xffa630, i: 34, d: 20 });
          this.emit({ k: 'burst', x: f.x - ax * 0.4, y: f.y + 0.3, z: f.z - az * 0.4, c: 0xc7b79a, n: 6, sp: 2.4, life: 0.3, sz: 0.14, g: 3 });
        }
        if (t >= 0.58) this.endSkill(f);
      } else if (f.castSkill === 1) {
        // 羽披折跃: short blink + fire-rate buff window
        if (t <= 0.15) {
          this.moveStep(f, dirX * 24 * dt, dirZ * 24 * dt);
          this.emitTrail(f, 0xffa630, 0.3);
        }
        if (t >= 0.08 && f.castStage === 0) {
          f.castStage = 1;
          f.hasteT = Math.max(f.hasteT, this.pveHas(f, 'f_feather_cd') ? 3.4 : 2.4);
          this.emit({ k: 'burst', x: f.x, y: f.y + 1.0, z: f.z, c: 0xffc46b, n: 10, sp: 3.5, life: 0.3, sz: 0.14, g: 0 });
          this.emit({ k: 'sound', n: 'dash' });
          this.instantBlast(f, f.x, f.z, 1.4, 12, 3, { color: 0xffa630, slash: false, airStun: 0.25 });
        }
        if (t >= 0.32) this.endSkill(f);
      } else {
        // 天穹贯穿: delayed sky beam that sweeps everything along the locked line
        if (t >= 0.42 && f.castStage === 0) {
          f.castStage = 1;
          const [ax, ay, az] = this.aimDir3(f);
          const beamUp = this.pveHas(f, 'f_sky_beam');
          this.spawnProjectile({
            owner: f.idx, kind: 'rail',
            x: f.x + ax * 1.6, y: f.y + 1.4 + ay * 1.6, z: f.z + az * 1.6,
            vx: ax * 70, vy: ay * 70, vz: az * 70, gravity: 0, speed: 70,
            damage: beamUp ? 37.5 : 30, knock: 7, launch: 4, airStun: 0.4, radius: beamUp ? 1.15 : 0.9,
            pierce: true, life: 1.5, color: 0xffe08a, pierceDecay: 1, pierceHeavyStop: false,
          });
          this.emit({ k: 'sound', n: 'rail' });
          this.emit({ k: 'shake', m: 0.6 });
          this.emit({ k: 'flashfx', x: f.x + ax * 1.8, y: f.y + 1.4 + ay * 1.8, z: f.z + az * 1.8, c: 0xffe6c4, size: 3.2, life: 0.16, core: 0.55 });
          this.emit({ k: 'sparks', x: f.x + ax * 1.8, y: f.y + 1.4 + ay * 1.8, z: f.z + az * 1.8, c: 0xfff0c4, n: 22, sp: 16, dx: ax, dy: ay, dz: az, cone: 0.22, life: 0.26, sz: 0.15, g: 1 });
          this.emit({ k: 'lightfx', x: f.x + ax * 1.8, y: f.y + 1.5, z: f.z + az * 1.8, c: 0xffe08a, i: 48, d: 30 });
          this.cue('projectile_fire', f.x + ax * 1.5, f.z + az * 1.5, { y: f.y + 1.4, color: 0xffe08a, dirX: ax, dirZ: az, power: 1.4 });
        }
        if (t >= 1.25) this.endSkill(f);
      }
    } else if (f.mech === 'anvil') {
      if (f.castSkill === 0) {
        // 八边崩击: wide fan punch that shatters any guard in front
        if (t >= 0.18 && f.castStage === 0) {
          f.castStage = 1;
          const oct = this.pveHas(f, 'a_octagon');
          const r = oct ? 3.9 : 3.2;
          const dmgQ = oct ? 28 * 1.2 : 28;
          this.emit({ k: 'sound', n: 'heavyHit' });
          this.emit({ k: 'shake', m: 0.45 });
          this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw, c: 0xff7a2a, range: r, arc: 150, life: 0.26, y: f.y + 1.1, pitch: 0.1 });
          this.emit({ k: 'flashfx', x: f.x + dirX * 1.6, y: f.y + 1.1, z: f.z + dirZ * 1.6, c: 0xffd27a, size: 1.8, life: 0.13, core: 0.5 });
          this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0xffb04a, r0: 0.5, r1: r, life: 0.28 });
          this.meleeStrike(f, r, 150, dmgQ, 11, { kind: 'crit', color: 0xffb04a, launch: 5.5, airStun: 0.45, pitch: 0.1, guardCrush: true });
        }
        if (t >= 0.52) this.endSkill(f);
      } else if (f.castSkill === 1) {
        // 液压突进: ram forward; slamming the foe into a wall deals bonus damage
        if (t <= 0.20) {
          this.moveStep(f, dirX * 26 * dt, dirZ * 26 * dt);
          this.emitTrail(f, 0xffb04a, 0.28);
        }
        if (t >= 0.14 && f.castStage === 0) {
          f.castStage = 1;
          const ramUp = this.pveHas(f, 'a_ram_wall');
          this.emit({ k: 'sound', n: 'heavyHit' });
          this.emit({ k: 'shake', m: 0.4 });
          this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw, c: 0xffb04a, range: 2.6, arc: 100, life: 0.22, y: f.y + 1.0, pitch: 0.05 });
          const hit = this.meleeStrike(f, 2.6, 100, 21, 12, { kind: 'normal', color: 0xffb04a, launch: 3.5, airStun: 0.4, pitch: 0.05 });
          const foeRam = this.fighters[1 - f.idx];
          if (hit && foeRam.alive && this.nearWall(foeRam.x, foeRam.z, foeRam.radius + 1.0)) {
            const wallDmg = ramUp ? 21 : 14;
            this.emit({ k: 'sound', n: 'break' });
            this.emit({ k: 'shake', m: 0.5 });
            this.emit({ k: 'flashfx', x: foeRam.x, y: foeRam.y + 1.1, z: foeRam.z, c: 0xffe6c4, size: 2.0, life: 0.14, core: 0.5 });
            this.emit({ k: 'dmg', x: foeRam.x, y: foeRam.y + 2.5, z: foeRam.z, t: '撞墙', kind: 'crit' });
            this.applyDamage(foeRam, f.idx, wallDmg, 4, dirX, dirZ, { kind: 'crit', airStun: 0.4 });
          }
        }
        if (t >= 0.48) this.endSkill(f);
      } else {
        // 定音落锤: land from the leap → shockwave, brief stun, lingering forge burn zone
        if (f.castStage === 0 && f.grounded && t > 0.12) {
          f.castStage = 1;
          const colSlam = 0xff6a2a;
          const r = 4.2;
          this.emit({ k: 'sound', n: 'slam' });
          this.emit({ k: 'explode', x: f.x, z: f.z, r, c: colSlam, y: f.y });
          this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.08, c: 0xffd27a, r0: 0.5, r1: r + 0.4, life: 0.35 });
          this.emit({ k: 'flashfx', x: f.x, y: f.y + 0.8, z: f.z, c: 0xffe6c4, size: r * 0.7, life: 0.14, core: 0.5 });
          this.emit({ k: 'shake', m: 0.8 });
          this.opts.hooks.cam?.('slam', f.x, f.z, 1.2);
          this.cue('hammer_slam', f.x, f.z, { y: f.y + 0.5, color: colSlam, power: 1.4 });
          this.instantBlast(f, f.x, f.z, r, 34, 9, {
            color: colSlam, slash: false, groundLevel: true, launch: 0, airStun: 0.4,
            slam: true, fromSlam: true, parryable: false, heavy: true,
          });
          for (const tgt of this.fighters) {
            if (tgt.idx === f.idx || !tgt.alive) continue;
            const dd = Math.hypot(tgt.x - f.x, tgt.z - f.z);
            if (dd <= r + tgt.radius * 0.3 && tgt.fortT <= 0 && tgt.mech !== 'tank' && tgt.mech !== 'anvil' && tgt.grounded) {
              tgt.state = 'hurt';
              tgt.stateT = Math.max(tgt.stateT, 0.8);
            }
          }
          const zoneDur = this.pveHas(f, 'a_hammer_zone') ? 6.0 : 4.0;
          const zoneDmg = this.pveHas(f, 'a_hammer_zone') ? 8 : 6;
          this.spawnBurnZone(f.idx, f.x, f.z, 3.4, zoneDur, zoneDmg, colSlam);
          f.landingT = Math.max(f.landingT, 0.2);
        }
        if (t >= 1.0) this.endSkill(f);
      }
    } else if (f.mech === 'wolf') {
      if (f.castSkill === 0) {
        // 狼爪裂袭: three quick rakes, the third lunges forward
        const qEdge = this.pveHas(f, 'w_claw_edge');
        if (f.castStage === 0 && t >= 0.06) {
          f.castStage = 1;
          this.emit({ k: 'sound', n: 'slash' });
          this.meleeStrike(f, 2.1, 130, 10, 2.4, { color: 0xb8ff3a, pitch: 0.22, airStun: 0.28 });
        } else if (f.castStage === 1 && t >= 0.16) {
          f.castStage = 2;
          this.emit({ k: 'sound', n: 'slash' });
          this.meleeStrike(f, 2.1, 130, 10, 2.4, { color: 0xb8ff3a, pitch: -0.18, airStun: 0.28 });
        } else if (f.castStage === 2 && t >= 0.28) {
          f.castStage = 3;
          this.emit({ k: 'sound', n: 'slash' });
          this.emit({ k: 'shake', m: 0.22 });
          this.meleeStrike(f, 2.3, 140, qEdge ? 22.4 : 16, 6, { color: 0xffd27a, kind: 'crit', launch: 4.5, airStun: 0.4, pitch: 0 });
        }
        if (t >= 0.28 && t <= 0.40) {
          const lunge = qEdge ? 24 : 17;
          this.moveStep(f, dirX * lunge * dt, dirZ * lunge * dt);
          this.emitTrail(f, 0xb8ff3a, 0.28);
        }
        if (t >= 0.50) this.endSkill(f);
      } else if (f.castSkill === 1) {
        // 尾脊横扫: 360° armored tail sweep that slows
        if (t >= 0.18 && f.castStage === 0) {
          f.castStage = 1;
          const tailUp = this.pveHas(f, 'w_tail_slow');
          const r = tailUp ? 3.4 : 2.8;
          this.emit({ k: 'sound', n: 'slash' });
          this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw + Math.PI, c: 0xb8ff3a, range: r, arc: 360, life: 0.24, y: f.y + 0.95, pitch: -0.05 });
          this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0xb8ff3a, r0: 0.5, r1: r, life: 0.26 });
          this.instantBlast(f, f.x, f.z, r, 18, 5.5, {
            color: 0xb8ff3a, slash: false, groundLevel: true, slow: 0.35, slowDur: tailUp ? 2.0 : 1.2,
            launch: 3.5, airStun: 0.35,
          });
        }
        if (t >= 0.44) this.endSkill(f);
      } else {
        // 月下围猎: quick cast; the buff itself (huntT) stays active after recovery
        if (f.castStage === 0 && t >= 0.16) {
          f.castStage = 1;
          if (f.huntT <= 0) f.huntT = this.pveHas(f, 'w_hunt_time') ? 9 : 6;
          this.emit({ k: 'ring', x: f.x, z: f.z, y: ry, c: 0xb8ff3a, r0: 0.5, r1: 3.0, life: 0.32 });
          this.emit({ k: 'flash', c: '#d8ff8a', a: 0.1, d: 0.2 });
        }
        if (t >= 0.36) this.endSkill(f);
      }
    } else {
      // dash mech
      if (f.castSkill === 0) {
        if (t <= 0.15) {
          this.moveStep(f, dirX * 28.5 * dt, dirZ * 28.5 * dt);
          this.emitTrail(f, col, 0.3);
        }
        if (t >= 0.14 && f.castStage === 0) {
          f.castStage = 1;
          this.emit({ k: 'sound', n: 'slash' });
          this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw, c: col, range: 2.6, arc: 360, life: 0.25, y: f.y + 1.0, pitch: 0.25 });
          this.emit({ k: 'flashfx', x: f.x, y: f.y + 1.1, z: f.z, c: col, size: 1.3, life: 0.11, core: 0.5 });
          this.instantBlast(f, f.x, f.z, 2.4, this.pveHas(f, 'd_q_edge') ? 32.4 : 24, 3, { color: col, slash: false, isDashHit: true, launch: 4.5, airStun: 0.35 });
        }
        if (t >= 0.32) {
          if (f.mech === 'dash') f.speedT = Math.max(f.speedT, 0.9);
          this.endSkill(f);
        }
      } else if (f.castSkill === 1) {
        if (t >= 0.25) this.endSkill(f);
      } else {
        // thousand shadows: teleport around foe and slash
        const tickAt = 0.1 + f.castStage * 0.19;
        if (t >= tickAt && f.castStage < 7 && foe.alive) {
          f.castStage++;
          const a = this.rng.next() * Math.PI * 2;
          const nx = foe.x + Math.cos(a) * 2.4, nz = foe.z + Math.sin(a) * 2.4;
          const ox = f.x, oy = f.y, oz = f.z;
          f.x = nx; f.z = nz;
          f.y = foe.y; f.vy = 0;
          if (foe.grounded) {
            f.grounded = true; f.groundId = foe.groundId;
            f.coyoteT = MECH_MOBILITY[f.mech].coyoteTime;
            f.jumpCount = 0; f.airDashCount = 0; f.fastFall = false;
            f.airHitstun = 0; f.launchT = 0; f.dropThroughT = 0;
          } else {
            f.grounded = false; f.groundId = -1;
          }
          this.resolveCollisions(f);
          f.yaw = Math.atan2(foe.x - f.x, foe.z - f.z);
          this.emit({ k: 'burst', x: ox, y: oy + 1.1, z: oz, c: col, n: 8, sp: 3, life: 0.3, sz: 0.14, g: 0 });
          this.emit({ k: 'burst', x: f.x, y: f.y + 1.1, z: f.z, c: 0xe4c2ff, n: 8, sp: 3, life: 0.3, sz: 0.14, g: 0 });
          this.emit({ k: 'sound', n: 'teleport' });
          const dd = Math.hypot(foe.x - f.x, foe.z - f.z);
          if (dd < 3.8) {
            this.emit({ k: 'sound', n: 'slash' });
            this.emit({ k: 'slash', x: f.x, z: f.z, yaw: f.yaw, c: col, range: 2.8, arc: 200, life: 0.2, y: f.y + 1.0, pitch: f.castStage % 2 ? 0.55 : -0.45 });
            this.emit({ k: 'flashfx', x: f.x + (foe.x - f.x) * 0.4, y: f.y + 1.1, z: f.z + (foe.z - f.z) * 0.4, c: 0xe4c2ff, size: 1.3, life: 0.1, core: 0.45 });
            this.instantBlast(f, f.x + (foe.x - f.x) * 0.5, f.z + (foe.z - f.z) * 0.5, 2.4, 12, 2.5, { color: col, slash: false, isDashHit: true, singleTarget: foe.idx });
          }
        }
        if (t >= 1.55) this.endSkill(f);
      }
    }
  }

  private endSkill(f: Fighter): void {
    f.state = 'idle';
    f.stateT = 0;
    f.castSkill = -1;
    f.castT = 0;
    f.castStage = 0;
    f.spinActive = false;
    f.actionHit = false;
    f.actionBlocked = false;
    f.attackMove = 0;
    f.attackHitDone = false;
    f.atkAssist = false;
  }

  /** True when (x, z) is within margin of the arena boundary (anvil ram wall-bounce). */
  private nearWall(x: number, z: number, margin: number): boolean {
    const b = this.arena.bounds;
    if (b.type === 'circle') return Math.hypot(x, z) >= b.r - margin;
    return Math.abs(x) >= b.hw - margin || Math.abs(z) >= b.hd - margin;
  }

  private startDash(f: Fighter, inp: InputState, mob: AirMobility): void {
    const ml = Math.hypot(inp.mx, inp.mz);
    let dx: number, dz: number;
    if (ml > 0.2) { dx = inp.mx / ml; dz = inp.mz / ml; }
    else { const [ax, az] = this.aimDir(f); dx = ax; dz = az; }
    const air = !f.grounded;
    const dashMul = this.pveHas(f, 'd_dash_cd') ? 0.65 : 1;
    f.state = 'dash';
    f.stateT = 0;
    f.dashDirX = dx; f.dashDirZ = dz;
    f.guard = false;
    f.landingT = 0;
    f.actionHit = false;
    f.actionBlocked = false;
    f.attackMove = 0;
    f.attackHitDone = false;
    f.atkAssist = false;
    f.airDash = air;
    if (air) {
      f.airDashCount++;
      f.prop = Math.max(0, f.prop - mob.airDashCost);
      f.propDelay = PROP_REGEN_DELAY;
      f.vy = 0;
      f.fastFall = false;
      f.hovering = false;
      f.jumpHoldT = 0;
      f.dashCd = 0.55 * dashMul;
      f.invuln = Math.max(f.invuln, 0.16);
      this.emit({ k: 'sound', n: 'dash' });
      this.emit({ k: 'burst', x: f.x, y: f.y + 1.0, z: f.z, c: f.def.accent, n: 8, sp: 3.2, life: 0.28, sz: 0.13, g: 0 });
      this.trails.dash(f.x, f.y, f.z, Math.atan2(dx, dz), f.def.accent, 2.0);
      this.thrusters.puff(f.x, f.y + 0.55, f.z, f.def.accent, 10, 3.4, 0.1);
      this.combatTrails.afterimage(f.x, f.y + 0.05, f.z, f.yaw, f.def.accent, 0.3, 1, 1.1);
      this.combatTrails.dashBurst(f.x, f.y + 0.9, f.z, dx, dz, f.def.accent, 1.1, 6);
      this.cue('dash', f.x, f.z, { y: f.y + 1.0, color: f.def.accent, power: 1.1 });
    } else {
      f.dashCd = 1.7 * dashMul;
      f.invuln = Math.max(f.invuln, 0.3);
      this.emit({ k: 'sound', n: 'dash' });
      this.emit({ k: 'burst', x: f.x, y: f.y + 0.8, z: f.z, c: 0xffffff, n: 6, sp: 2.5, life: 0.25, sz: 0.12, g: 0 });
      this.combatTrails.afterimage(f.x, f.y + 0.05, f.z, f.yaw, f.def.accent, 0.26, 1, 0.9);
      this.combatTrails.dashBurst(f.x, f.y + 0.85, f.z, dx, dz, f.def.accent, 1, 5);
      this.cue('dash', f.x, f.z, { y: f.y + 0.8, color: f.def.accent, power: 1 });
    }
    if (this.pveHas(f, 'b_dash_slash')) {
      this.spawnAoe(f.idx, f.x, f.z, 2.6, 0.25, 14, 3, f.def.color, 0, 0, 4.5, 0.3);
    }
  }

  private breakGuard(f: Fighter): void {
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('guard_break', { idx: f.idx, mech: f.mech });
    f.guard = false;
    f.guardBreakT = 1.6;
    f.energy = 0;
    f.parryT = 0;
    if (f.state !== 'dead') {
      f.state = 'hurt';
      f.stateT = 0.26;
      f.attackT = 0;
      f.attackMove = 0;
      f.attackHitDone = false;
      f.actionHit = false;
      f.actionBlocked = false;
      f.castSkill = -1;
      f.spinActive = false;
      f.diveHit = false;
      f.diveStartT = 0;
      f.slamArmor = 0;
      f.atkAssist = false;
      this.clearLowPriorityBuffers(f, 'guard_break');
    }
    this.emit({ k: 'burst', x: f.x, y: f.y + 1.1, z: f.z, c: 0xaee6ff, n: 18, sp: 5, life: 0.4, sz: 0.16, g: 6 });
    this.emit({ k: 'sparks', x: f.x, y: f.y + 1.2, z: f.z, c: 0xd8f2ff, n: 24, sp: 9, dx: 0, dy: 0.6, dz: 0, cone: 1.25, life: 0.5, sz: 0.17, g: 12 });
    this.emit({ k: 'flashfx', x: f.x, y: f.y + 1.2, z: f.z, c: 0xaee6ff, size: 2.2, life: 0.16, core: 0.5 });
    this.emit({ k: 'lightfx', x: f.x, y: f.y + 1.2, z: f.z, c: 0xaee6ff, i: 30 });
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: 0xaee6ff, r0: 0.4, r1: 2.4, life: 0.3 });
    this.emit({ k: 'sound', n: 'guardBreak' });
    this.emit({ k: 'dmg', x: f.x, y: f.y + 2.2, z: f.z, t: '破防', kind: 'info' });
    this.emit({ k: 'shake', m: 0.38 });
    this.emit({ k: 'flash', c: '#aee6ff', a: 0.12, d: 0.15 });
    this.opts.hooks.cam?.('finisher', f.x, f.z, 0.7);
  }

  /** Perfect parry: negates the hit, stuns a melee attacker, empowers the next hit, refunds energy. */
  private doParry(target: Fighter, attacker: Fighter | null, dirX: number, dirZ: number): void {
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('perfect_block', { by: target.idx, mech: target.mech });
    target.parryT = 0;
    target.parryCounterT = 0.6;
    target.parries++;
    target.energy = Math.min(target.maxEnergy, target.energy + 12);
    target.od = Math.min(OD_MAX, target.od + 15);
    if (attacker && attacker.alive) {
      attacker.vx -= dirX * 6;
      attacker.vz -= dirZ * 6;
      const wasSlam = attacker.attackMove === 2 && attacker.state === 'attack';
      if (attacker.fortT <= 0) {
        attacker.state = 'hurt';
        attacker.stateT = Math.max(attacker.stateT, wasSlam ? 0.9 : 0.6);
        attacker.attackT = 0; attacker.attackMove = 0; attacker.attackHitDone = false;
        attacker.airDash = false; attacker.spinActive = false; attacker.castSkill = -1;
        attacker.actionHit = false; attacker.actionBlocked = false; attacker.atkAssist = false;
        attacker.diveHit = false; attacker.diveStartT = 0; attacker.slamArmor = 0;
        this.clearLowPriorityBuffers(attacker, 'parried');
      }
      attacker.parryT = 0;
      if (wasSlam && this.opts.mode === 'training' && attacker.idx === 0 && target.idx === 1) {
        this.trainingStats.slamPunished++;
        this.lastSlamWasWhiff = false;
      }
    }
    this.parryBurst(target.x - dirX * target.radius * 0.6, target.y + 1.25, target.z - dirZ * target.radius * 0.6, target, dirX, dirZ);
    if (attacker && attacker.alive && this.pveHas(target, 't_parry_wave')) {
      this.instantBlast(target, target.x, target.z, 3.2, 20, 4, {
        color: target.def.color, slash: false, launch: 4, airStun: 0.35, singleTarget: attacker.idx,
      });
    }
  }

  /** Shared parry/deflect feedback burst. `dirX/dirZ` is the incoming attack direction. */
  private parryBurst(x: number, y: number, z: number, target: Fighter, dirX: number, dirZ: number): void {
    this.emit({ k: 'ring', x: target.x, z: target.z, y: target.y + 0.06, c: 0x9ff4ff, r0: 0.4, r1: 2.8, life: 0.34 });
    this.emit({ k: 'ring', x: target.x, z: target.z, y: target.y + 0.08, c: 0xffffff, r0: 0.25, r1: 1.7, life: 0.24 });
    this.emit({ k: 'sparks', x, y, z, c: 0x9ff4ff, n: 20, sp: 10, dx: -dirX, dy: 0.5, dz: -dirZ, cone: 1.05, life: 0.45, sz: 0.15, g: 10 });
    this.emit({ k: 'sparks', x, y, z, c: 0xffffff, n: 8, sp: 12, dx: -dirX, dy: 0.4, dz: -dirZ, cone: 0.7, life: 0.26, sz: 0.11, g: 6 });
    this.emit({ k: 'flashfx', x, y, z, c: 0xffe6c4, size: 2.3, life: 0.16, core: 0.7 });
    this.emit({ k: 'lightfx', x, y, z, c: 0x9ff4ff, i: 40, d: 24 });
    this.emit({ k: 'dmg', x: target.x, y: target.y + 2.25, z: target.z, t: '弹反', kind: 'block' });
    this.emit({ k: 'sound', n: 'parry' });
    this.emit({ k: 'shake', m: 0.3 });
    this.emit({ k: 'flash', c: '#c8f6ff', a: 0.1, d: 0.12 });
    this.hitstopT = Math.max(this.hitstopT, hitstopFor('parry', 0.75));
    this.cue('block', target.x, target.z, { y: target.y + 1.2, color: 0x9ff4ff, power: 1.5, dirX, dirZ });
    this.opts.hooks.cam?.('parry', target.x, target.z, 1);
    this.opts.hooks.hitDir?.(target.idx, dirX, dirZ, true, true);
    target.rig.setFlash(0.8);
    this.opts.hooks.impact?.({
      kind: 'parry', x, y, z, dirX, dirZ, power: 1.4,
      attackerIdx: 1 - target.idx, targetIdx: target.idx,
      heavy: true, crit: false, ult: false, combo: 0, dmg: 0,
      color: 0x9ff4ff, accent: 0xffffff, edged: false,
    });
  }

  /** Overdrive activation (X at full gauge, once per round): 6s of +20% damage, +12% speed, faster skills. */
  private activateOverdrive(f: Fighter): void {
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('overdrive', { idx: f.idx, mech: f.mech });
    f.odUsed = true;
    f.od = 0;
    f.odT = OD_DUR;
    f.odReadyT = 0;
    f.invuln = Math.max(f.invuln, 0.4);
    f.energy = Math.min(f.maxEnergy, f.energy + 30);
    for (let i = 0; i < 3; i++) f.skills[i] *= 0.6;
    f.dashCd = 0;
    const col = f.def.accent;
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: col, r0: 0.5, r1: 4.8, life: 0.5 });
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.08, c: 0xffffff, r0: 0.3, r1: 2.8, life: 0.34 });
    this.emit({ k: 'burst', x: f.x, y: f.y + 1.0, z: f.z, c: col, n: 30, sp: 8.5, life: 0.5, sz: 0.16, g: 1.5 });
    this.emit({ k: 'sparks', x: f.x, y: f.y + 1.0, z: f.z, c: 0xfff0c0, n: 20, sp: 11, dx: 0, dy: 1, dz: 0, cone: 1.25, life: 0.5, sz: 0.14, g: 6 });
    this.emit({ k: 'flashfx', x: f.x, y: f.y + 1.1, z: f.z, c: 0xffe6c4, size: 3.0, life: 0.2, core: 0.6 });
    this.emit({ k: 'lightfx', x: f.x, y: f.y + 1.2, z: f.z, c: col, i: 52, d: 26 });
    this.emit({ k: 'sound', n: 'overdrive' });
    this.emit({ k: 'shake', m: 0.45 });
    this.emit({ k: 'flash', c: '#ffe9b8', a: 0.16, d: 0.2 });
    this.emit({ k: 'dmg', x: f.x, y: f.y + 2.35, z: f.z, t: '超载!', kind: 'crit' });
    this.cue('explosion', f.x, f.z, { y: f.y + 1.0, color: col, power: 1.2 });
    this.opts.hooks.cam?.('finisher', f.x, f.z, 1.1);
    this.opts.hooks.impact?.({
      kind: 'surge', x: f.x, y: f.y + 1.2, z: f.z, dirX: 0, dirZ: 0, power: 1.3,
      attackerIdx: f.idx, targetIdx: 1 - f.idx, heavy: true, crit: false, ult: false, combo: 0, dmg: 0,
      color: f.def.color, accent: col, edged: false,
    });
  }

  /** Combo burst (X while in hitstun with ≥50 gauge, once per round): breaks out and blasts the foe away. */
  private comboBurst(f: Fighter): void {
    if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('combo_burst', { idx: f.idx, mech: f.mech });
    f.burstUsed = true;
    f.od = Math.max(0, f.od - OD_BURST_COST);
    f.odReadyT = 0;
    f.state = 'idle'; f.stateT = 0;
    f.airHitstun = 0; f.launchT = 0; f.knockdown = false; f.fastFall = false; f.hovering = false; f.jumpHoldT = 0;
    f.airDash = false; f.castSkill = -1; f.spinActive = false; f.attackT = 0; f.attackMove = 0;
    f.attackHitDone = false; f.actionHit = false; f.actionBlocked = false; f.atkAssist = false;
    f.diveUsed = false; f.diveHit = false; f.diveStartT = 0; f.diveTargetId = -1; f.diveBuf = 0; f.slamArmor = 0;
    f.vx *= 0.15; f.vz *= 0.15;
    if (!f.grounded) f.vy = Math.max(f.vy, 2.6);
    f.invuln = Math.max(f.invuln, 0.75);
    f.airTechCd = Math.max(f.airTechCd, 0.7);
    if (f.jumpCount > 1) f.jumpCount = 1;
    const col = f.def.accent;
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.06, c: 0xffffff, r0: 0.4, r1: 4.2, life: 0.42 });
    this.emit({ k: 'ring', x: f.x, z: f.z, y: f.y + 0.08, c: col, r0: 0.3, r1: 3.0, life: 0.34 });
    this.emit({ k: 'burst', x: f.x, y: f.y + 1.0, z: f.z, c: col, n: 28, sp: 8, life: 0.45, sz: 0.16, g: 3 });
    this.emit({ k: 'sparks', x: f.x, y: f.y + 1.0, z: f.z, c: 0xfff0c0, n: 18, sp: 10, dx: 0, dy: 1, dz: 0, cone: 1.3, life: 0.45, sz: 0.13, g: 5 });
    this.emit({ k: 'flashfx', x: f.x, y: f.y + 1.1, z: f.z, c: 0xffe6c4, size: 2.8, life: 0.18, core: 0.6 });
    this.emit({ k: 'lightfx', x: f.x, y: f.y + 1.1, z: f.z, c: col, i: 46, d: 24 });
    this.emit({ k: 'dmg', x: f.x, y: f.y + 2.35, z: f.z, t: '爆发!', kind: 'crit' });
    this.emit({ k: 'sound', n: 'burst' });
    this.emit({ k: 'shake', m: 0.5 });
    this.emit({ k: 'flash', c: '#ffffff', a: 0.14, d: 0.16 });
    this.hitstopT = Math.max(this.hitstopT, hitstopFor('finisher', 0.1));
    this.slowmoT = Math.max(this.slowmoT, 0.16);
    this.cue('explosion', f.x, f.z, { y: f.y + 1.0, color: col, power: 1.1 });
    this.opts.hooks.cam?.('finisher', f.x, f.z, 1.0);
    this.opts.hooks.impact?.({
      kind: 'surge', x: f.x, y: f.y + 1.1, z: f.z, dirX: 0, dirZ: 0, power: 1.2,
      attackerIdx: f.idx, targetIdx: 1 - f.idx, heavy: true, crit: false, ult: false, combo: 0, dmg: 0,
      color: 0xffffff, accent: col, edged: false,
    });
    const foe = this.fighters[1 - f.idx];
    if (foe.alive) {
      const dx = foe.x - f.x, dz = foe.z - f.z;
      const d = Math.hypot(dx, dz);
      if (d <= 3.4 + foe.radius) {
        const nx = d > 0.05 ? dx / d : 1, nz = d > 0.05 ? dz / d : 0;
        this.applyDamage(foe, f.idx, 6, 11, nx, nz, { parryable: false });
      }
    }
  }

  // ---- hit helpers ----

  private meleeStrike(
    f: Fighter, range: number, arcDeg: number, dmg: number, knock: number,
    opts: { kind?: DmgKind; color?: number; isDashHit?: boolean; slow?: number; slowDur?: number; slash?: boolean; finisher?: boolean; launch?: number; airStun?: number; pitch?: number; guardCrush?: boolean },
  ): boolean {
    let [dx, dz] = this.aimDir(f);
    if (f.atkAssist && f.state === 'attack' && f.attackMove === 0) {
      const ax = f.atkAimX - f.x, az = f.atkAimZ - f.z;
      const al = Math.hypot(ax, az);
      if (al > 0.05) { dx = ax / al; dz = az / al; }
    }
    const yaw = Math.atan2(dx, dz);
    const color = opts.color ?? f.def.accent;
    const shapePitch = opts.pitch ?? 0;
    const aimP = this.aimPitch(f);
    const pitch = Math.abs(aimP) > 0.12 ? aimP : shapePitch;
    if (this.opts.mode === 'training') {
      this.lastHitDebug = { x: f.x, z: f.z, yaw, range, arc: arcDeg, until: this.time + 0.3, y: f.y + 0.09 };
    }
    if (opts.slash !== false) {
      const arcLife = opts.finisher ? 0.28 : 0.2;
      this.emit({ k: 'slash', x: f.x, z: f.z, yaw, c: color, range, arc: arcDeg, life: arcLife, y: f.y + 1.0, pitch });
      if (opts.finisher) this.emit({ k: 'slash', x: f.x, z: f.z, yaw: yaw + 0.5, c: 0xffffff, range: range * 1.1, arc: arcDeg * 0.7, life: 0.24, y: f.y + 1.0, pitch: -pitch * 0.5 });
    }
    let hit = false;
    const foe = this.fighters[1 - f.idx];
    if (foe.alive) {
      const vx = foe.x - f.x, vz = foe.z - f.z;
      const d = Math.hypot(vx, vz);
      const ang = Math.abs(angleDiff(Math.atan2(vx, vz) - yaw));
      const inArc = arcDeg >= 350 || ang <= (arcDeg * Math.PI) / 360 + 0.12;
      if (d - foe.radius <= range && inArc && meleeHits(f.x, f.y, f.z, dx, dz, range, arcDeg, foe.x, foe.y, foe.z, foe.radius, pitch)) {
        this.applyDamage(foe, f.idx, dmg, knock, dx, dz, {
          kind: opts.kind, isDashHit: opts.isDashHit, slow: opts.slow, slowDur: opts.slowDur,
          launch: opts.launch, airStun: opts.airStun,
          finisher: opts.finisher, heavy: f.mech === 'tank' || f.mech === 'anvil', guardCrush: opts.guardCrush,
        });
        hit = true;
      }
    }
    for (const o of this.arena.obstacles) {
      if (!o.alive || !o.breakable) continue;
      if (f.y > (o.height ?? 2.2) - 0.4) continue;
      const vx = o.x - f.x, vz = o.z - f.z;
      const d = Math.hypot(vx, vz) - Math.max(o.hw, o.hd) * 0.8;
      const ang = Math.abs(angleDiff(Math.atan2(vx, vz) - yaw));
      const inArc = arcDeg >= 350 || ang <= (arcDeg * Math.PI) / 360 + 0.2;
      if (d <= range && inArc) this.damageObstacle(o, dmg * 0.65);
    }
    const c = this.ctrl;
    if (c && c.alive && f.y <= 2.2) {
      const vx = c.x - f.x, vz = c.z - f.z;
      const d = Math.hypot(vx, vz) - c.r * 0.6;
      const ang = Math.abs(angleDiff(Math.atan2(vx, vz) - yaw));
      const inArc = arcDeg >= 350 || ang <= (arcDeg * Math.PI) / 360 + 0.2;
      if (d <= range && inArc) this.damageCtrl(f.idx, dmg * 0.6);
    }
    return hit;
  }

  private instantBlast(
    f: Fighter, cx: number, cz: number, r: number, dmg: number, knock: number,
    opts: { color?: number; slash?: boolean; slow?: number; slowDur?: number; isDashHit?: boolean; singleTarget?: number; groundLevel?: boolean; launch?: number; airStun?: number; cy?: number; slam?: boolean; parryable?: boolean; heavy?: boolean; fromSlam?: boolean },
  ): number {
    const color = opts.color ?? f.def.color;
    const cy = opts.cy ?? f.y + 0.9;
    if (this.opts.mode === 'training') {
      this.lastHitDebug = { x: cx, z: cz, yaw: 0, range: r, arc: 360, until: this.time + 0.3, y: f.y + 0.09 };
    }
    if (opts.slash !== false) {
      this.emit({ k: 'ring', x: cx, z: cz, y: f.y + 0.06, c: color, r0: 0.5, r1: r, life: 0.32 });
      this.emit({ k: 'burst', x: cx, y: cy, z: cz, c: color, n: 14, sp: 5, life: 0.4, sz: 0.16, g: 6 });
    }
    let hits = 0;
    for (const tgt of this.fighters) {
      if (tgt.idx === f.idx || !tgt.alive) continue;
      if (opts.singleTarget !== undefined && tgt.idx !== opts.singleTarget) continue;
      const dx = tgt.x - cx, dz = tgt.z - cz;
      const d = Math.hypot(dx, dz);
      const verticalOk = opts.groundLevel
        ? groundAoeHits(cx, cz, r, tgt.x, tgt.y, tgt.z, tgt.radius, f.y + 1.0)
        : blastHits(cx, cy, cz, r, tgt.x, tgt.y, tgt.z, tgt.radius);
      if (d <= r + tgt.radius * 0.35 && verticalOk) {
        const nx = d > 0.05 ? dx / d : 1, nz = d > 0.05 ? dz / d : 0;
        const res = this.applyDamage(tgt, f.idx, dmg, knock, nx, nz, {
          isDashHit: opts.isDashHit, slow: opts.slow, slowDur: opts.slowDur,
          launch: opts.launch, airStun: opts.airStun,
          slam: opts.slam, heavy: opts.heavy, fromSlam: opts.fromSlam,
          parryable: opts.parryable !== undefined ? opts.parryable : (opts.groundLevel ? false : undefined),
          hitY: opts.groundLevel ? cy : undefined,
        });
        if (res !== 'miss') hits++;
        if (res === 'parried' && f.state !== 'attack' && f.state !== 'skill') break;
      }
    }
    for (const o of this.arena.obstacles) {
      if (!o.alive || !o.breakable) continue;
      const dx = Math.max(0, Math.abs(o.x - cx) - o.hw), dz = Math.max(0, Math.abs(o.z - cz) - o.hd);
      if (Math.hypot(dx, dz) <= r) this.damageObstacle(o, dmg * 0.75);
    }
    const c = this.ctrl;
    if (c && c.alive) {
      const ddx = Math.max(0, Math.abs(c.x - cx) - c.r * 0.6);
      const ddz = Math.max(0, Math.abs(c.z - cz) - c.r * 0.6);
      if (Math.hypot(ddx, ddz) <= r) this.damageCtrl(f.idx, dmg * 0.7);
    }
    return hits;
  }

  private damageObstacle(o: Obstacle, dmg: number): void {
    if (!o.alive) return;
    o.hp -= dmg;
    const oy = (o.height ?? 2.2) * 0.55;
    this.emit({ k: 'burst', x: o.x, y: oy, z: o.z, c: 0xffd28a, n: 4, sp: 3, life: 0.25, sz: 0.12, g: 7 });
    this.emit({ k: 'flashfx', x: o.x, y: oy, z: o.z, c: 0xffe0a0, size: 0.75, life: 0.1 });
    if (o.hp <= 0) {
      o.alive = false;
      o.mesh.visible = false;
      const h = o.height ?? 2.2;
      this.emit({ k: 'burst', x: o.x, y: 0.9, z: o.z, c: 0xbbbbbb, n: 24, sp: 6.5, life: 0.55, sz: 0.2, g: 10 });
      this.emit({ k: 'burst', x: o.x, y: 0.7, z: o.z, c: 0xffaa55, n: 12, sp: 4.5, life: 0.4, sz: 0.16, g: 8 });
      this.emit({ k: 'burst', x: o.x, y: h * 0.7, z: o.z, c: 0x444444, n: 8, sp: 2.2, life: 0.6, sz: 0.22, g: -1.2 });
      this.emit({ k: 'sparks', x: o.x, y: oy, z: o.z, c: 0xffd28a, n: 14, sp: 8, dx: 0, dy: 1, dz: 0, cone: 1.2, life: 0.45, sz: 0.14, g: 12 });
      this.emit({ k: 'ring', x: o.x, z: o.z, c: 0xffcc88, r0: 0.3, r1: 2.2, life: 0.32 });
      this.emit({ k: 'flashfx', x: o.x, y: oy, z: o.z, c: 0xffe0a0, size: 1.8, life: 0.14, core: 0.4 });
      this.emit({ k: 'lightfx', x: o.x, y: oy + 0.4, z: o.z, c: 0xffb066, i: 22 });
      this.emit({ k: 'sound', n: 'break' });
      this.emit({ k: 'shake', m: 0.32 });
    } else {
      applyObstacleStage(o);
    }
  }

  private applyDamage(
    target: Fighter, attackerIdx: number, amount: number, knock: number, dirX: number, dirZ: number,
    opts: { kind?: DmgKind; ignoreGuard?: boolean; isDashHit?: boolean; slow?: number; slowDur?: number; launch?: number; airStun?: number; slam?: boolean; parryable?: boolean; finisher?: boolean; heavy?: boolean; fromSlam?: boolean; hitX?: number; hitY?: number; hitZ?: number; guardCrush?: boolean; noHuntMark?: boolean } = {},
  ): DamageResult {
    if (!target.alive || this.over) return 'miss';
    const isDot = opts.kind === 'dot';
    if (target.invuln > 0 && !isDot) {
      if (target.state === 'dash' && target.invuln > 0.08) {
        if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('dodge', { idx: target.idx });
        this.emit({ k: 'dmg', x: target.x, y: target.y + 2.2, z: target.z, t: '完美闪避', kind: 'info' });
      }
      this.emit({ k: 'burst', x: target.x, y: target.y + 1.2, z: target.z, c: 0xffffff, n: 4, sp: 2.5, life: 0.2, sz: 0.1, g: 0 });
      return 'miss';
    }
    let dmg = amount;
    let blocked = false;
    let broke = false;
    let forceCrit = false;
    let comboN = 0;
    let launch = opts.launch ?? 0;
    let airStun = opts.airStun ?? 0;
    let slam = opts.slam ?? false;
    const attacker = attackerIdx >= 0 ? this.fighters[attackerIdx] : null;
    if (attacker) {
      dmg *= attacker.dmgMul * this.rule.dmgMul;
      // 猎隼被动 隼眼标记: each exposed weak point raises follow-up damage on the marked target
      if (attacker.mech === 'falcon' && target.markBy === attacker.idx && target.markSt > 0) {
        const per = this.pveHas(attacker, 'f_scope') ? 0.08 : 0.06;
        dmg *= 1 + per * target.markSt;
      }
      // 炽砧被动 熔炉加压: heat makes anvil's strikes heavier
      if (attacker.mech === 'anvil') {
        const maxHeatA = this.pveHas(attacker, 'a_heat_cap') ? 140 : 100;
        dmg *= 1 + 0.30 * Math.min(1, attacker.heat / maxHeatA);
      }
    }
    // 炽砧 passive downside: a hot furnace leaves its own armor a bit more fragile
    if (target.mech === 'anvil' && target.heat > 0) {
      const maxHeatT = this.pveHas(target, 'a_heat_cap') ? 140 : 100;
      const frag = this.pveHas(target, 'a_heat_cap') ? 0.10 : 0.15;
      dmg *= 1 + frag * Math.min(1, target.heat / maxHeatT);
    }
    if (!opts.ignoreGuard && !isDot && target.guard && target.energy > 0 && target.guardBreakT <= 0 && target.state !== 'hurt') {
      if (opts.guardCrush) {
        // anvil 八边崩击: shatters the guard outright and still deals full damage
        target.parryT = 0;
        target.energy = 0;
        broke = true;
      } else {
        if (target.parryT > 0 && opts.parryable !== false) {
          this.doParry(target, attacker, dirX, dirZ);
          return 'parried';
        }
        blocked = true;
        dmg *= 0.15;
        knock *= 0.2;
        launch = 0; airStun = 0; slam = false;
        target.energy -= amount * 0.85;
        if (target.energy <= 0) {
          target.energy = 0;
          broke = true;
        }
        if (this.pveHas(target, 't_block_armor')) {
          target.drT = Math.max(target.drT, 0.8);
          target.drVal = Math.max(target.drVal, 0.35);
        }
      }
    }
    if (!isDot && !blocked && attackerIdx >= 0) {
      const n = (target.comboTakenT > 0 ? target.comboHits : 0) + 1;
      target.comboHits = n;
      comboN = n;
      target.comboTakenT = 1.15;
      if (n > 1) {
        dmg *= Math.max(0.4, 1 - 0.055 * (n - 1));
        launch *= Math.max(0.35, 1 - 0.08 * (n - 1));
        target.fallSpeedScale = 1 + 0.07 * Math.min(n - 1, 8);
      }
      if (shouldForceSlam(n, target.grounded, target.y)) {
        launch = 0;
        slam = true;
        airStun = Math.max(airStun, 0.3);
      }
      if (attacker) {
        if (attacker.parryCounterT > 0) {
          attacker.parryCounterT = 0;
          forceCrit = true;
          dmg *= 1.35;
          this.emit({ k: 'dmg', x: target.x, y: target.y + 2.2, z: target.z, t: '反击', kind: 'crit' });
        }
        if (attacker.odT > 0) dmg *= 1.2;
      }
    }
    if (target.drT > 0) dmg *= 1 - target.drVal;
    dmg = Math.max(1, Math.round(dmg));
    target.hp -= dmg;
    if (this.opts.mode === 'training' && this.trainingInfinite) target.hp = Math.max(1, target.hp);
    target.taken += dmg;
    if (attackerIdx >= 0) this.fighters[attackerIdx].dealt += dmg;
    if (!isDot && !blocked && attackerIdx >= 0 && attackerIdx !== target.idx) {
      target.lastHitByIdx = attackerIdx;
      target.lastHitByT = this.time;
    }
    target.hitFlash = 1;

    if (broke) {
      this.breakGuard(target);
      if (attacker && this.opts.mode === 'training') this.trainingStats.guardBreaks++;
    }

    if (!isDot) {
      if (attacker) {
        if (!blocked) {
          attacker.actionHit = true;
          attacker.actionBlocked = false;
          if (comboN > attacker.bestCombo) attacker.bestCombo = comboN;
          if (!target.grounded) attacker.airHits++;
        } else {
          attacker.actionBlocked = true;
          target.blocks++;
        }
        if (broke) attacker.guardBreaks++;
        if (!blocked) attacker.od = Math.min(OD_MAX, attacker.od + dmg * 0.55);
      }
      // 炽砧被动 熔炉加压: landing a hit builds heat (slam hits build more)
      if (attacker && attacker.mech === 'anvil' && !blocked) {
        const maxHeat = this.pveHas(attacker, 'a_heat_cap') ? 140 : 100;
        const before = attacker.heat;
        attacker.heat = Math.min(maxHeat, attacker.heat + (opts.fromSlam ? 14 : 8));
        attacker.heatDecayT = 3.5;
        if (before < 50 && attacker.heat >= 50) {
          this.emit({ k: 'ring', x: attacker.x, z: attacker.z, y: attacker.y + 1.2, c: 0xff7a2a, r0: 0.4, r1: 1.8, life: 0.25 });
          this.emit({ k: 'dmg', x: attacker.x, y: attacker.y + 2.45, z: attacker.z, t: '熔炉升温', kind: 'info' });
        }
      }
      target.od = Math.min(OD_MAX, target.od + (blocked ? amount * 0.2 : dmg * 0.5));
    }

    const kind: DmgKind = blocked ? 'block' : isDot ? 'dot' : forceCrit ? 'crit' : opts.kind ?? 'normal';
    if (this.opts.mode !== 'replay' && !isDot && attackerIdx >= 0) {
      if (blocked) this.opts.hooks.onAnalytic?.('block', { by: attackerIdx, target: target.idx, dmg });
      else {
        this.opts.hooks.onAnalytic?.('hit', { by: attackerIdx, target: target.idx, dmg });
        if (!target.grounded) this.opts.hooks.onAnalytic?.('air_hit', { by: attackerIdx, target: target.idx });
      }
    }
    if (this.opts.mode === 'training' && attackerIdx === 0 && target.idx === 1 && !isDot) {
      const st = this.trainingStats;
      const airHit = !target.grounded;
      const via: TrainingEvent['via'] = attacker
        ? attacker.state === 'skill'
          ? (`skill${Math.max(0, Math.min(2, attacker.castSkill))}` as TrainingEvent['via'])
          : attacker.state === 'attack'
            ? (attacker.attackMove === 2 ? 'slam' : attacker.attackMove === 1 ? 'grab' : 'basic')
            : opts.isDashHit ? 'dash' : 'other'
        : 'other';
      st.totalDealt += dmg;
      st.lastHit = dmg;
      st.hits++;
      st.lastVia = via;
      st.lastCrit = kind === 'crit';
      st.curCombo = comboN;
      if (st.curCombo > st.maxCombo) st.maxCombo = st.curCombo;
      if (blocked) {
        st.blockedHits++;
      } else {
        if (airHit) st.airHits++;
        const tv = this.trainingView;
        if (via === 'basic') tv.basic++;
        else if (via === 'dash') tv.dashHits++;
        else if (via === 'slam') { tv.slams++; tv.basic++; }
        else if (via === 'skill0') tv.skills[0]++;
        else if (via === 'skill1') tv.skills[1]++;
        else if (via === 'skill2') tv.skills[2]++;
      }
      st.dpsWindow.push({ t: this.time, dmg: blocked ? 0 : dmg });
      this.opts.hooks.onTrainingHit?.({ via, dmg, blocked, crit: kind === 'crit', airHit, combo: st.curCombo, t: this.time });
      // slam follow-up / punish telemetry (§8.3)
      const isSlamHit = opts.fromSlam === true;
      if (this.lastSlamPendingFollowup && this.time - this.lastSlamHitT > 1.2) this.lastSlamPendingFollowup = false;
      if (this.lastSlamPendingFollowup && !blocked && !isSlamHit && !this.lastSlamFollowupDone) {
        st.slamFollowups++;
        this.lastSlamFollowupDone = true;
      }
      if (!blocked && isSlamHit) {
        this.lastSlamPendingFollowup = true;
        this.lastSlamFollowupDone = false;
        this.lastSlamHitT = this.time;
      }
    }
    if (this.opts.mode === 'training' && target.idx === 0 && attackerIdx === 1 && !isDot && !blocked) {
      if (this.lastSlamWasWhiff && this.time - this.lastSlamWhiffT <= 1.0) {
        this.trainingStats.slamPunished++;
        this.lastSlamWasWhiff = false;
      }
    }
    const hitDirValid = !isDot && (dirX !== 0 || dirZ !== 0);
    this.emit({ k: 'dmg', x: target.x, y: target.y + 2.1, z: target.z, t: String(dmg), kind, dx: hitDirValid ? dirX : undefined, dz: hitDirValid ? dirZ : undefined });

    const armored = target.fortT > 0 || target.slamArmor > 0;
    if (!isDot) {
      const heavy = kind === 'crit' || dmg >= 26;
      const heavyFlag = opts.heavy === true || heavy;
      const fromSlam = opts.fromSlam === true;
      const hy = opts.hitY ?? target.y + 1.25;
      const accHex = attacker ? attacker.def.accent : 0xffffff;
      const hitX = opts.hitX ?? target.x - dirX * target.radius * 0.5;
      const hitZ = opts.hitZ ?? target.z - dirZ * target.radius * 0.5;
      this.emit({
        k: 'burst', x: target.x, y: hy, z: target.z,
        c: blocked ? 0xaee6ff : accHex,
        n: blocked ? 5 : 8 + Math.min(16, Math.round(dmg / 2)), sp: blocked ? 3 : 4.5 + dmg * 0.06,
        life: 0.32, sz: 0.14, g: 7,
      } as GameEvent);
      if (blocked) {
        // shield ripple + orange/blue sparks bouncing off the guard
        const sx = target.x - dirX * target.radius, sz = target.z - dirZ * target.radius;
        this.emit({ k: 'sparks', x: sx, y: hy, z: sz, c: 0xffd28a, n: 10 + Math.min(10, Math.round(dmg * 0.6)), sp: 6, dx: -dirX, dy: 0.5, dz: -dirZ, cone: 0.85, life: 0.34, sz: 0.13, g: 9 });
        this.emit({ k: 'sparks', x: sx, y: hy, z: sz, c: 0xaee6ff, n: 6, sp: 4.5, dx: -dirX, dy: 0.3, dz: -dirZ, cone: 0.7, life: 0.26, sz: 0.11, g: 6 });
        this.emit({ k: 'ring', x: target.x, z: target.z, y: target.y + 0.06, c: 0xaee6ff, r0: 0.4, r1: 1.5, life: 0.2 });
        this.emit({ k: 'flashfx', x: sx, y: hy, z: sz, c: 0xaee6ff, size: 0.85, life: 0.1, core: 0.4 });
        this.emit({ k: 'lightfx', x: target.x, y: hy, z: target.z, c: 0x9fdcff, i: 12 });
      } else {
        const spN = (heavy ? 16 : 9) + Math.min(14, Math.round(dmg * 0.45));
        this.emit({ k: 'sparks', x: hitX, y: hy, z: hitZ, c: accHex, n: spN, sp: 6.5 + dmg * 0.09, dx: dirX, dy: 0.35, dz: dirZ, cone: heavy ? 0.7 : 0.55, life: heavy ? 0.42 : 0.32, sz: heavy ? 0.16 : 0.13, g: 8 });
        this.emit({ k: 'sparks', x: hitX, y: hy, z: hitZ, c: 0xffffff, n: heavy ? 8 : 4, sp: 8 + dmg * 0.1, dx: dirX, dy: 0.4, dz: dirZ, cone: 0.42, life: 0.22, sz: 0.1, g: 5 });
        this.emit({ k: 'flashfx', x: target.x, y: hy, z: target.z, c: heavy ? 0xffffff : accHex, size: heavy ? 1.9 : 0.85, life: heavy ? 0.14 : 0.1, core: heavy ? 0.6 : 0.3 });
        if (heavy) {
          this.emit({ k: 'ring', x: target.x, z: target.z, y: hy, c: 0xffffff, r0: 0.25, r1: 1.7, life: 0.22 });
          this.emit({ k: 'lightfx', x: target.x, y: hy, z: target.z, c: accHex, i: 30 });
          this.opts.hooks.cam?.('finisher', target.x, target.z, Math.min(1.2, dmg / 34));
        } else {
          this.emit({ k: 'lightfx', x: target.x, y: hy, z: target.z, c: accHex, i: 12 });
        }
      }
      for (const sfx of hitSoundFor({ blocked, armored, crit: kind === 'crit', heavy: heavyFlag, slam: fromSlam })) {
        this.emit({ k: 'sound', n: sfx });
      }
      const shake = shakeFor({ dmg, blocked, slam: fromSlam, heavy: heavyFlag });
      this.emit({ k: 'shake', m: shake });
      this.hitstopT = Math.max(this.hitstopT, hitstopTimeFor({
        blocked, crit: kind === 'crit', finisher: opts.finisher === true, heavy: opts.heavy === true, slam: fromSlam, dmg,
      }));
      this.opts.hooks.hitDir?.(target.idx, dirX, dirZ, blocked, heavy);
      if (this.opts.hooks.impact) {
        const ult = !!attacker && attacker.state === 'skill' && attacker.castSkill === 2;
        this.opts.hooks.impact({
          kind: blocked ? 'block' : 'hit',
          x: hitX, y: hy, z: hitZ, dirX, dirZ,
          power: Math.min(2, 0.45 + dmg / 28 + (kind === 'crit' ? 0.4 : 0) + (fromSlam ? 0.3 : 0)),
          attackerIdx, targetIdx: target.idx,
          heavy: heavyFlag || fromSlam, crit: kind === 'crit', ult,
          combo: comboN, dmg,
          color: attacker ? attacker.def.color : 0xffffff,
          accent: accHex,
          edged: !!attacker && attacker.def.basic.type === 'melee',
        });
      }
      if (blocked) this.cue('block', target.x, target.z, { y: target.y + 1.2, color: 0x9fdcff, power: 1, dirX, dirZ });
      else this.cue('melee_hit', target.x, target.z, { y: hy, color: accHex, power: Math.min(2.4, 0.8 + dmg * 0.03), dirX, dirZ });
      if (blocked) { this.gainProp(target, 8); if (attacker) this.gainProp(attacker, 4); }
      else { this.gainProp(target, 4); if (attacker) this.gainProp(attacker, 6); }
    }
    const heavyTarget = target.mech === 'tank' || target.mech === 'anvil';
    if (opts.slow && opts.slowDur) {
      const sm = heavyTarget ? 1 - (1 - opts.slow) * 0.5 : opts.slow;
      target.slowMul = Math.min(target.slowMul, sm);
      target.slowT = Math.max(target.slowT, opts.slowDur * (heavyTarget ? 0.6 : 1));
    }
    if (knock > 0 && !isDot && !armored) {
      const k = knock * (heavyTarget ? 0.5 : 1) / target.def.mass;
      target.vx += dirX * k;
      target.vz += dirZ * k;
    }
    if (!isDot && !blocked) {
      const stunMul = hitstunDecay(comboN);
      const interrupt = (stun: number): void => {
        if (!isNeutralOrActing(target.state)) return;
        target.state = 'hurt';
        target.stateT = Math.max(target.stateT, stun);
        target.attackT = 0;
        target.attackMove = 0;
        target.attackHitDone = false;
        target.actionHit = false;
        target.actionBlocked = false;
        target.airDash = false;
        target.spinActive = false;
        target.castSkill = -1;
        target.diveHit = false;
        target.diveStartT = 0;
        target.slamArmor = 0;
        target.atkAssist = false;
        this.clearLowPriorityBuffers(target, 'hitstun');
      };
      if (slam && !armored) {
        target.grounded = false;
        target.groundId = -1;
        target.vy = Math.min(target.vy, -15);
        target.airHitstun = Math.max(target.airHitstun, 0.34 * stunMul);
        target.launchT = 0.2;
        target.fastFall = false;
        target.hovering = false;
        target.jumpHoldT = 0;
        target.knockdown = true;
        target.dropThroughT = 0;
        if (target.jumpCount === 0) target.jumpCount = 1;
        interrupt(Math.max(0.18, 0.34 * stunMul));
      } else if (launch > 0 && !armored) {
        target.vy = Math.max(target.vy, launch);
        target.grounded = false;
        target.groundId = -1;
        target.airHitstun = Math.max(target.airHitstun, (airStun > 0 ? airStun : 0.38) * stunMul);
        target.launchT = 0.3;
        target.fastFall = false;
        target.hovering = false;
        target.jumpHoldT = 0;
        target.dropThroughT = 0;
        if (target.jumpCount === 0) target.jumpCount = 1;
        interrupt(Math.max(target.airHitstun, 0.3 * stunMul));
      } else if (airStun > 0 && !armored && !target.grounded) {
        target.airHitstun = Math.max(target.airHitstun, airStun * stunMul);
        interrupt(Math.max(target.airHitstun, 0.25 * stunMul));
      } else if (knock >= 6 && target.mech !== 'tank' && target.mech !== 'anvil' && target.state === 'attack') {
        target.state = 'hurt';
        target.stateT = 0.26 * stunMul;
      }
      if (!slam) target.knockdown = false;
    }
    if (opts.isDashHit && attacker && attacker.mech === 'dash') {
      attacker.speedT = Math.max(attacker.speedT, 0.9);
    }
    // 荒狼被动 猎杀印记: hitting wounded targets (below 60% HP) stacks marks; 3 stacks trigger a bonus claw strike
    if (!isDot && !blocked && attacker && attacker.mech === 'wolf' && !opts.noHuntMark && target.hp > 0 && target.hp <= target.maxHp * 0.6) {
      if (target.huntBy !== attacker.idx) { target.huntBy = attacker.idx; target.huntSt = 0; }
      target.huntSt++;
      if (target.huntSt >= 3) {
        target.huntSt = 0;
        const claw = Math.max(1, Math.round(14 * attacker.dmgMul * (attacker.huntT > 0 ? 1.3 : 1)));
        target.hp -= claw; target.taken += claw; attacker.dealt += claw; target.hitFlash = 1;
        this.emit({ k: 'dmg', x: target.x, y: target.y + 2.45, z: target.z, t: '猎杀', kind: 'crit' });
        this.emit({ k: 'dmg', x: target.x, y: target.y + 2.1, z: target.z, t: String(claw), kind: 'crit', dx: dirX, dz: dirZ });
        this.emit({ k: 'slash', x: target.x, z: target.z, yaw: Math.atan2(dirX, dirZ), c: 0xd8ff6a, range: 1.9, arc: 170, life: 0.2, y: target.y + 1.15, pitch: 0.2 });
        this.emit({ k: 'burst', x: target.x, y: target.y + 1.2, z: target.z, c: 0xd8ff6a, n: 12, sp: 4.5, life: 0.3, sz: 0.14, g: 4 });
        this.emit({ k: 'sound', n: 'slash' });
        this.emit({ k: 'shake', m: 0.25 });
      } else {
        this.emit({ k: 'dmg', x: target.x, y: target.y + 2.45, z: target.z, t: `印记 ${target.huntSt}`, kind: 'info' });
      }
    }
    if (target.hp <= 0) {
      // hazard finish: credit the opponent if they damaged this fighter within the last 2.5s
      const by = target.lastHitByIdx;
      if (isDot && attackerIdx < 0 && by >= 0 && by !== target.idx && this.time - target.lastHitByT <= 2.5) {
        this.fighters[by].envKills++;
      }
      this.kill(target);
    }
    return blocked ? 'blocked' : 'hit';
  }

  private kill(target: Fighter): void {
    if (!target.alive && target.state === 'dead') return;
    target.hp = 0;
    target.alive = false;
    target.state = 'dead';
    target.stateT = 0;
    target.deadT = 0;
    target.guard = false;
    target.vx = 0; target.vz = 0;
    target.castSkill = -1;
    target.fortT = 0;
    target.drT = 0; target.drVal = 0;
    target.airDash = false;
    target.hovering = false;
    target.knockdown = false;
    target.jumpHoldT = 0;
    target.actionHit = false; target.actionBlocked = false; target.atkAssist = false;
    target.diveUsed = false; target.diveHit = false; target.diveStartT = 0; target.diveTargetId = -1; target.slamArmor = 0;
    this.emit({ k: 'explode', x: target.x, z: target.z, r: 3.4, c: target.def.color, y: target.y });
    this.emit({ k: 'explode', x: target.x + 0.5, z: target.z - 0.4, r: 2.4, c: 0xffaa55, y: target.y });
    this.emit({ k: 'flashfx', x: target.x, y: target.y + 1.2, z: target.z, c: 0xffe6c4, size: 3.6, life: 0.22, core: 0.55 });
    this.emit({ k: 'lightfx', x: target.x, y: target.y + 1.4, z: target.z, c: target.def.color, i: 60, d: 30 });
    this.emit({ k: 'sparks', x: target.x, y: target.y + 1.1, z: target.z, c: 0xffe6b0, n: 26, sp: 11, dx: 0, dy: 1, dz: 0, cone: 1.35, life: 0.7, sz: 0.17, g: 9 });
    this.emit({ k: 'ring', x: target.x, z: target.z, y: target.y + 0.06, c: 0xffffff, r0: 0.5, r1: 4.2, life: 0.5 });
    this.cue('death', target.x, target.z, { y: target.y + 1.0, color: target.def.color, power: 1.6 });
    this.emit({ k: 'sound', n: 'ko' });
    this.emit({ k: 'flash', c: '#ffffff', a: 0.35, d: 0.25 });
    this.emit({ k: 'shake', m: 1.4 });
    this.opts.hooks.cam?.('ko', target.x, target.z, 1);
    this.slowmoT = 0.75;
    {
      const kb = this.fighters[1 - target.idx];
      const kdx = target.x - kb.x, kdz = target.z - kb.z, kl = Math.hypot(kdx, kdz) || 1;
      this.opts.hooks.impact?.({
        kind: 'ko', x: target.x, y: target.y + 1.2, z: target.z, dirX: kdx / kl, dirZ: kdz / kl, power: 2,
        attackerIdx: kb.idx, targetIdx: target.idx,
        heavy: true, crit: true, ult: false, combo: target.comboHits, dmg: 0,
        color: kb.def.color, accent: kb.def.accent, edged: kb.def.basic.type === 'melee',
      });
    }
    // 荒狼 月下围猎: each kill refreshes part of the wolf's mobility (dash + part of Q/E cooldowns)
    const killer = this.fighters[1 - target.idx];
    if (killer.alive && killer.mech === 'wolf' && killer.huntT > 0) {
      killer.dashCd = 0;
      killer.skills[0] = Math.max(0, killer.skills[0] - 2);
      killer.skills[1] = Math.max(0, killer.skills[1] - 2);
      killer.energy = Math.min(killer.maxEnergy, killer.energy + 10);
      this.emit({ k: 'ring', x: killer.x, z: killer.z, y: killer.y + 1.0, c: 0xd8ff6a, r0: 0.4, r1: 2.4, life: 0.3 });
      this.emit({ k: 'dmg', x: killer.x, y: killer.y + 2.45, z: killer.z, t: '围猎刷新', kind: 'info' });
    }
    if (this.opts.mode === 'training') return;
    if (this.pve) {
      if (target.idx === 1) this.pveOnEnemyDown();
      else if (!this.over) this.decideRound(1, 'ko');
      return;
    }
    if (!this.over) this.decideRound(1 - target.idx, 'ko');
  }

  // ---- projectiles ----

  private acquireProjMesh(kind: Projectile['kind'], color: number): THREE.Group {
    const pool = this.projPools[kind];
    let slot = pool.find(s => !s.inUse);
    if (!slot) {
      const built = createProjMesh(kind);
      this.projGroup.add(built.mesh);
      slot = { mesh: built.mesh, haloMat: built.haloMat, inUse: false };
      pool.push(slot);
    }
    slot.inUse = true;
    slot.haloMat.color.setHex(color);
    slot.mesh.visible = true;
    return slot.mesh;
  }

  private releaseProjMesh(mesh: THREE.Object3D): void {
    for (const kind of ['bolt', 'rail', 'bomb'] as const) {
      const slot = this.projPools[kind].find(s => s.mesh === mesh);
      if (slot) {
        slot.inUse = false;
        slot.mesh.visible = false;
        return;
      }
    }
    disposeObject3D(mesh);
    mesh.removeFromParent();
  }

  private releaseAoeMesh(mesh: THREE.Object3D): void {
    const slot = this.aoePool.find(s => s.group === mesh);
    if (slot) {
      slot.inUse = false;
      slot.group.visible = false;
      return;
    }
    disposeObject3D(mesh);
    mesh.removeFromParent();
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) this.releaseProjMesh(p.mesh);
    this.projectiles = [];
  }

  private clearAoes(): void {
    for (const a of this.aoes) this.releaseAoeMesh(a.mesh);
    this.aoes = [];
    for (const z of this.burnZones) this.releaseAoeMesh(z.mesh);
    this.burnZones = [];
  }

  private spawnProjectile(p: {
    owner: number; kind: 'bolt' | 'rail' | 'bomb';
    x: number; y: number; z: number; vx: number; vy: number; vz: number;
    gravity: number; speed: number; damage: number; knock: number; radius: number;
    pierce: boolean; life: number; color: number;
    launch?: number; airStun?: number;
    pierceDecay?: number; pierceHeavyStop?: boolean;
    sx?: number; sz?: number; tx?: number; tz?: number; dur?: number; y0?: number; ty?: number;
  }): Projectile {
    const mesh = this.acquireProjMesh(p.kind, p.color);
    mesh.position.set(p.x, p.y, p.z);
    const proj: Projectile = {
      id: this.nextId++, owner: p.owner, kind: p.kind,
      x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz,
      gravity: p.gravity, speed: p.speed, damage: p.damage, knock: p.knock, radius: p.radius,
      pierce: p.pierce, life: p.life, launch: p.launch ?? 0, airStun: p.airStun ?? 0,
      pierceDecay: p.pierceDecay ?? 1, pierceHeavyStop: p.pierceHeavyStop ?? false,
      color: p.color, mesh, trailT: 0, hitSet: [],
      sx: p.sx ?? p.x, sz: p.sz ?? p.z, tx: p.tx ?? p.x, tz: p.tz ?? p.z, t: 0, dur: p.dur ?? 0,
      y0: p.y0 ?? p.y, ty: p.ty ?? 0,
    };
    this.projectiles.push(proj);
    return proj;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      let dead = false;
      if (p.kind === 'bomb') {
        p.t += dt;
        const k = Math.min(1, p.t / p.dur);
        p.x = p.sx + (p.tx - p.sx) * k;
        p.z = p.sz + (p.tz - p.sz) * k;
        p.y = p.y0 + (p.ty - p.y0) * k + Math.sin(k * Math.PI) * 3.2;
        if (p.t >= p.dur) dead = true;
      } else {
        p.life -= dt;
        if (p.life <= 0) dead = true;
        const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt;
        if (p.gravity > 0) p.vy -= p.gravity * dt;
        // fighters
        for (const f of this.fighters) {
          if (f.idx === p.owner || !f.alive) continue;
          if (p.hitSet.includes(f.idx)) continue;
          const d = Math.hypot(nx - f.x, nz - f.z);
          if (d <= f.radius + p.radius && ny >= f.y - p.radius && ny <= f.y + BODY_HEIGHT + p.radius) {
            const sp = Math.hypot(p.vx, p.vz) || 1;
            if (f.guard && f.energy > 0 && f.guardBreakT <= 0 && f.parryT > 0 && f.state !== 'hurt') {
              // perfect parry deflects the shot straight back at its owner
              if (this.opts.mode !== 'replay') this.opts.hooks.onAnalytic?.('perfect_block', { by: f.idx, mech: f.mech });
              f.parryT = 0; f.parryCounterT = 0.6; f.parries++;
              f.energy = Math.min(f.maxEnergy, f.energy + 12);
              f.od = Math.min(OD_MAX, f.od + 18);
              const inx = p.vx / sp, inz = p.vz / sp;
              p.vx = -p.vx; p.vy = -p.vy; p.vz = -p.vz;
              p.owner = f.idx; p.hitSet = []; p.life = Math.max(p.life, 0.7);
              this.parryBurst(nx, ny, nz, f, inx, inz);
              break;
            }
            this.applyDamage(f, p.owner, p.damage, p.knock, p.vx / sp, p.vz / sp, { launch: p.launch, airStun: p.airStun });
            if (p.kind === 'bolt') {
              const own = this.fighters[p.owner];
              if (own.mech === 'cannon' && own.alive) own.energy = Math.min(own.maxEnergy, own.energy + 5);
            }
            p.hitSet.push(f.idx);
            if (p.pierce) {
              this.emit({ k: 'ring', x: nx, z: nz, y: ny, c: p.color, r0: 0.3, r1: 1.6, life: 0.22 });
              if (p.pierceHeavyStop && (f.mech === 'tank' || f.mech === 'anvil')) dead = true;
              else if (p.pierceDecay < 1) p.damage *= p.pierceDecay;
            } else {
              dead = true;
            }
            break;
          }
        }
        // control console
        if (!dead && this.ctrl && this.ctrl.alive && ny <= 2.4) {
          const c = this.ctrl;
          if (Math.hypot(nx - c.x, nz - c.z) <= c.r * 0.75 + p.radius) {
            this.damageCtrl(p.owner, p.damage);
            this.emit({ k: 'burst', x: nx, y: ny, z: nz, c: p.color, n: 6, sp: 3, life: 0.25, sz: 0.13, g: 4 });
            if (!p.pierce) dead = true;
          }
        }
        // obstacles
        if (!dead) {
          for (const o of this.arena.obstacles) {
            if (!o.alive) continue;
            if (ny <= (o.height ?? 2.2) && Math.abs(nx - o.x) < o.hw + p.radius && Math.abs(nz - o.z) < o.hd + p.radius) {
              if (o.breakable) this.damageObstacle(o, p.damage * 0.8);
              this.emit({ k: 'burst', x: nx, y: ny, z: nz, c: p.color, n: 6, sp: 3, life: 0.25, sz: 0.13, g: 4 });
              dead = true;
              break;
            }
          }
        }
        // solid platforms
        if (!dead) {
          for (const c of this.arena.platforms) {
            if (c.type !== 'box' && c.type !== 'cylinder') continue;
            if (Math.abs(nx - c.curX) <= c.hw + p.radius && Math.abs(nz - c.curZ) <= c.hd + p.radius && ny <= c.curY && ny >= c.curY - c.height) {
              this.emit({ k: 'burst', x: nx, y: ny, z: nz, c: p.color, n: 6, sp: 3, life: 0.25, sz: 0.13, g: 4 });
              dead = true;
              break;
            }
          }
        }
        // floor
        if (!dead && ny <= 0.06) {
          this.emit({ k: 'burst', x: nx, y: Math.max(0.05, ny), z: nz, c: p.color, n: 6, sp: 3, life: 0.25, sz: 0.13, g: 4 });
          dead = true;
        }
        // bounds
        if (!dead) {
          let out = false;
          if (this.arena.bounds.type === 'circle') out = Math.hypot(nx, nz) > this.arena.bounds.r + 0.6;
          else out = Math.abs(nx) > this.arena.bounds.hw + 0.6 || Math.abs(nz) > this.arena.bounds.hd + 0.6;
          if (out || ny > 26) dead = true;
        }
        if (!dead) { p.x = nx; p.y = ny; p.z = nz; }
      }
      if (dead) {
        if (p.kind !== 'bomb') this.emit({ k: 'burst', x: p.x, y: p.y, z: p.z, c: p.color, n: 4, sp: 2.5, life: 0.2, sz: 0.12, g: 2 });
        this.releaseProjMesh(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  // ---- AoE telegraphs ----

  private spawnAoe(owner: number, x: number, z: number, r: number, delay: number, damage: number, knock: number, color: number, slow: number, slowDur: number, launch = 0, airStun = 0): void {
    let slot = this.aoePool.find(s => !s.inUse);
    if (!slot) {
      slot = createAoeSlot();
      this.aoeGroup.add(slot.group);
      this.aoePool.push(slot);
    }
    slot.inUse = true;
    slot.group.position.set(x, 0, z);
    slot.group.visible = true;
    slot.fill.scale.setScalar(r);
    slot.ring.scale.setScalar(r);
    slot.matFill.color.setHex(color);
    slot.matRing.color.setHex(color);
    slot.matFill.opacity = 0.1;
    slot.matRing.opacity = 0.8;
    this.aoes.push({ id: this.nextId++, owner, x, z, r, delay, t: 0, damage, knock, color, slow, slowDur, launch, airStun, mesh: slot.group, fill: slot.fill, matFill: slot.matFill, matRing: slot.matRing });
  }

  private updateAoes(dt: number): void {
    for (let i = this.aoes.length - 1; i >= 0; i--) {
      const a = this.aoes[i];
      a.t += dt;
      if (a.t >= a.delay) {
        this.explodeAoe(a);
        this.releaseAoeMesh(a.mesh);
        this.aoes.splice(i, 1);
      }
    }
  }

  private explodeAoe(a: Aoe): void {
    this.emit({ k: 'explode', x: a.x, z: a.z, r: a.r, c: a.color });
    for (const tgt of this.fighters) {
      if (tgt.idx === a.owner || !tgt.alive) continue;
      const dx = tgt.x - a.x, dz = tgt.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d <= a.r + tgt.radius * 0.3 && groundAoeHits(a.x, a.z, a.r, tgt.x, tgt.y, tgt.z, tgt.radius)) {
        const nx = d > 0.05 ? dx / d : 1, nz = d > 0.05 ? dz / d : 0;
        this.applyDamage(tgt, a.owner, a.damage, a.knock, nx, nz, { slow: a.slow, slowDur: a.slowDur, launch: a.launch, airStun: a.airStun, parryable: false });
      }
    }
    for (const o of this.arena.obstacles) {
      if (!o.alive || !o.breakable) continue;
      const dx = Math.max(0, Math.abs(o.x - a.x) - o.hw), dz = Math.max(0, Math.abs(o.z - a.z) - o.hd);
      if (Math.hypot(dx, dz) <= a.r) this.damageObstacle(o, a.damage * 0.8);
    }
    const c = this.ctrl;
    if (c && c.alive) {
      const ddx = Math.max(0, Math.abs(c.x - a.x) - c.r * 0.6);
      const ddz = Math.max(0, Math.abs(c.z - a.z) - c.r * 0.6);
      if (Math.hypot(ddx, ddz) <= a.r) this.damageCtrl(a.owner, a.damage * 0.6);
    }
  }

  // ---- anvil R: lingering forge burn zones ----

  private spawnBurnZone(owner: number, x: number, z: number, r: number, dur: number, damage: number, color: number): void {
    let slot = this.aoePool.find(s => !s.inUse);
    if (!slot) {
      slot = createAoeSlot();
      this.aoeGroup.add(slot.group);
      this.aoePool.push(slot);
    }
    slot.inUse = true;
    slot.group.position.set(x, 0, z);
    slot.group.visible = true;
    slot.fill.scale.setScalar(r);
    slot.ring.scale.setScalar(r);
    slot.matFill.color.setHex(color);
    slot.matRing.color.setHex(color);
    slot.matFill.opacity = 0.16;
    slot.matRing.opacity = 0.7;
    this.burnZones.push({
      id: this.nextId++, owner, x, z, r, dur, t: 0, acc: 0, tick: 0, damage, color,
      mesh: slot.group, fill: slot.fill, matFill: slot.matFill, matRing: slot.matRing,
    });
  }

  private updateBurnZones(dt: number): void {
    for (let i = this.burnZones.length - 1; i >= 0; i--) {
      const zn = this.burnZones[i];
      zn.t += dt;
      zn.acc += dt;
      if (zn.acc >= 0.5) {
        zn.acc -= 0.5;
        zn.tick++;
        for (const tgt of this.fighters) {
          if (tgt.idx === zn.owner || !tgt.alive) continue;
          const d = Math.hypot(tgt.x - zn.x, tgt.z - zn.z);
          if (d <= zn.r + tgt.radius * 0.25 && tgt.y <= 1.6) {
            this.applyDamage(tgt, zn.owner, zn.damage, 0, 0, 0, { kind: 'dot' });
          }
        }
        // deterministic ember flicker (no rng draw so replays stay in sync)
        const ex = zn.x + Math.sin(zn.id * 1.7 + zn.tick * 2.3) * zn.r * 0.55;
        const ez = zn.z + Math.cos(zn.id * 2.3 + zn.tick * 1.9) * zn.r * 0.55;
        this.emit({ k: 'burst', x: ex, y: 0.25, z: ez, c: zn.color, n: 4, sp: 1.5, life: 0.32, sz: 0.13, g: -1.6 });
        this.emit({ k: 'lightfx', x: zn.x, y: 0.8, z: zn.z, c: zn.color, i: 10 });
      }
      if (zn.t >= zn.dur) {
        this.releaseAoeMesh(zn.mesh);
        this.burnZones.splice(i, 1);
      }
    }
  }

  // ---- hazards ----

  private updateHazards(dt: number): void {
    if (this.rule.noHazard) return;
    const hzMul = this.pve ? PVE_RISKS[Math.max(0, Math.min(PVE_RISKS.length - 1, this.pve.risk))].hazardMul : 1;
    for (const f of this.fighters) {
      if (!f.alive) continue;
      f.dotTick -= dt;
      f.padCd -= dt;
      let dotDmg = 0;
      let pushX = 0, pushZ = 0;
      for (const h of this.arena.hazards) {
        if (h.kind === 'vent') {
          const c = hazardCycle(h, this.time);
          if (c.state === 'active' && f.y <= 1.1) {
            const d = Math.hypot(f.x - h.x, f.z - h.z);
            if (d < h.r + 0.1) {
              dotDmg = Math.max(dotDmg, 11);
              const nx = d > 0.05 ? (f.x - h.x) / d : 1, nz = d > 0.05 ? (f.z - h.z) / d : 0;
              pushX += nx * 7; pushZ += nz * 7;
            }
          }
        } else if (h.kind === 'lava') {
          if (f.y <= 1.1 && Math.abs(f.x - h.x) < h.hw + 0.15 && Math.abs(f.z - h.z) < h.hd + 0.15) dotDmg = Math.max(dotDmg, 7);
        } else if (h.kind === 'leak') {
          if (f.y <= 1.1 && Math.abs(f.x - h.x) < h.hw + 0.15 && Math.abs(f.z - h.z) < h.hd + 0.15) {
            dotDmg = Math.max(dotDmg, 5);
            f.slowMul = Math.min(f.slowMul, 0.7);
            f.slowT = Math.max(f.slowT, 0.25);
          }
        } else if (h.kind === 'laser') {
          const c = hazardCycle(h, this.time);
          if (c.state === 'active' && f.y <= 1.6 && Math.abs(f.z - h.z) <= h.hd + 0.22 && Math.abs(f.x - h.x) <= h.hw) {
            dotDmg = Math.max(dotDmg, 14);
          }
        } else if (h.kind === 'pad') {
          const d = Math.hypot(f.x - h.x, f.z - h.z);
          if (d <= h.r && f.padCd <= 0 && f.y <= 1.1) {
            f.padCd = 0.7;
            f.speedT = Math.max(f.speedT, 1.1);
            const dir = h as HazardDef & { dirX?: number; dirZ?: number };
            const dx = dir.dirX ?? 0, dz = dir.dirZ ?? 0;
            f.vx += dx * 12; f.vz += dz * 12;
            this.emit({ k: 'ring', x: h.x, z: h.z, c: 0x66ffd0, r0: 0.3, r1: h.r, life: 0.25 });
            this.emit({ k: 'burst', x: f.x, y: f.y + 0.6, z: f.z, c: 0x66ffd0, n: 8, sp: 3, life: 0.3, sz: 0.12, g: 0 });
            this.emit({ k: 'sound', n: 'dash' });
          }
        } else if (h.kind === 'node') {
          const d = Math.hypot(f.x - h.x, f.z - h.z);
          if (d <= h.r && f.y <= 1.6) {
            if (f.energy < f.maxEnergy) {
              f.energy = Math.min(f.maxEnergy, f.energy + 55 * dt);
            }
            f.prop = Math.min(f.maxProp, f.prop + 45 * dt);
          }
        }
      }
      if (dotDmg > 0 && f.dotTick <= 0) {
        f.dotTick = 0.4;
        const applied = hzMul !== 1 ? Math.round(dotDmg * hzMul) : dotDmg;
        this.applyDamage(f, -1, applied, 0, 0, 0, { ignoreGuard: true, kind: 'dot' });
        if ((pushX !== 0 || pushZ !== 0) && f.fortT <= 0) {
          f.vx += pushX; f.vz += pushZ;
        }
      }
      if (dotDmg === 0 && f.dotTick < 0) f.dotTick = 0;
    }
  }

  // ---- movement & collision ----

  private moveStep(f: Fighter, dx: number, dz: number): void {
    if (dx === 0 && dz === 0) return;
    f.x += dx; f.z += dz;
    this.resolveCollisions(f);
  }

  private resolveCollisions(f: Fighter): void {
    const b = this.arena.bounds;
    const clampBounds = (): void => {
      if (b.type === 'circle') {
        const lim = b.r - f.radius - 0.15;
        const d = Math.hypot(f.x, f.z);
        if (d > lim && d > 0.001) { f.x = (f.x / d) * lim; f.z = (f.z / d) * lim; }
      } else {
        const hw = b.hw - f.radius - 0.15, hd = b.hd - f.radius - 0.15;
        f.x = Math.max(-hw, Math.min(hw, f.x));
        f.z = Math.max(-hd, Math.min(hd, f.z));
      }
    };
    clampBounds();
    for (const o of this.arena.obstacles) {
      if (!o.alive) continue;
      if (f.y > (o.height ?? 2.2) - 0.15) continue;
      const cx = Math.max(o.x - o.hw, Math.min(o.x + o.hw, f.x));
      const cz = Math.max(o.z - o.hd, Math.min(o.z + o.hd, f.z));
      const ddx = f.x - cx, ddz = f.z - cz;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 < f.radius * f.radius) {
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = f.radius - d;
          f.x += (ddx / d) * push; f.z += (ddz / d) * push;
        } else {
          const penL = f.x - (o.x - o.hw), penR = (o.x + o.hw) - f.x;
          const penT = f.z - (o.z - o.hd), penB = (o.z + o.hd) - f.z;
          const m = Math.min(penL, penR, penT, penB);
          if (m === penL) f.x = o.x - o.hw - f.radius;
          else if (m === penR) f.x = o.x + o.hw + f.radius;
          else if (m === penT) f.z = o.z - o.hd - f.radius;
          else f.z = o.z + o.hd + f.radius;
        }
      }
    }
    const [px, pz] = pushOutOfSolids(this.arena.platforms, f.x, f.z, f.y, f.radius, BODY_HEIGHT);
    f.x = px; f.z = pz;
    clampBounds();
  }

  private separateFighters(): void {
    const [a, b] = this.fighters;
    if (!a.alive || !b.alive) return;
    if (Math.abs(a.y - b.y) > BODY_HEIGHT * 0.85) return;
    const dx = b.x - a.x, dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const min = a.radius + b.radius;
    if (d < min && d > 0.001) {
      const push = (min - d) * 0.5;
      const nx = dx / d, nz = dz / d;
      // tank is heavier
      const wa = a.mech === 'tank' ? 0.25 : b.mech === 'tank' ? 0.75 : 0.5;
      const wb = 1 - wa;
      a.x -= nx * push * 2 * wa; a.z -= nz * push * 2 * wa;
      b.x += nx * push * 2 * wb; b.z += nz * push * 2 * wb;
      this.resolveCollisions(a); this.resolveCollisions(b);
    }
  }

  // ================= visuals =================

  private updateVisuals(dt: number): void {
    this.arena.update(this.time, dt);
    this.fx.update(dt);
    this.decals.update(dt);
    this.thrusters.update(dt);
    this.trails.update(dt);
    this.combatTrails.update(dt);
    for (const o of this.arena.obstacles) {
      const ox = o.dmgFx;
      if (!ox || !o.alive || !ox.warn || !ox.warnMat || !ox.warn.visible) continue;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 9 + o.id);
      ox.warnMat.opacity = 0.55 + 0.4 * pulse;
      ox.warn.position.y = (o.height ?? 2.2) + 0.62 + Math.sin(this.time * 3 + o.id) * 0.06;
      ox.warn.scale.setScalar(0.56 + 0.06 * pulse);
    }
    for (const f of this.fighters) {
      f.hitFlash = Math.max(0, f.hitFlash - dt * 4.5);
      if (this.opts.mode === 'guest') {
        const k = 1 - Math.exp(-16 * dt);
        f.x += (f.netX - f.x) * k;
        f.z += (f.netZ - f.z) * k;
        f.y += (f.netY - f.y) * k;
        f.yaw += angleDiff(f.netYaw - f.yaw) * k;
      }
      const moved = Math.hypot(f.x - f.lastX, f.z - f.lastZ);
      const spd = dt > 0 ? moved / dt : 0;
      const targetAmt = f.state === 'dash' ? 1 : Math.min(1, spd / 6);
      f.moveAmt += (targetAmt - f.moveAmt) * Math.min(1, dt * 12);
      f.speed = spd;
      f.lastX = f.x; f.lastZ = f.z;
      let jx = 0, jz = 0;
      if (f.hitFlash > 0.3 && (this.hitstopT > 0 || f.state === 'hurt')) {
        const amp = (this.hitstopT > 0 ? 0.11 : 0.05) * Math.min(1, f.hitFlash);
        const ph = (this.hitstopT > 0 ? performance.now() * 0.09 : this.time * 90) + f.idx * 2.1;
        jx = Math.sin(ph) * amp;
        jz = Math.cos(ph * 1.37) * amp;
      }
      f.rig.group.position.set(f.x + jx, f.y, f.z + jz);
      f.rig.group.rotation.y = f.yaw;
      const sup = supportBelow(this.arena.platforms, f.x, f.z, f.y + 0.2, f.radius, false, 0.2);
      f.rig.setGroundContact(sup.y, f.y);
      if (f.hitFlash > 0.02) f.rig.setFlash(f.hitFlash * 0.9);
      else if (f.odT > 0) f.rig.setFlash(0.2 + 0.14 * Math.sin(this.time * 16));
      else if (f.parryT > 0) f.rig.setFlash(0.35 + 0.3 * (f.parryT / PARRY_WINDOW));
      else if (f.odReadyT > 0 && f.od >= OD_MAX && !f.odUsed) f.rig.setFlash(0.1 + 0.09 * Math.sin(this.time * 7));
      f.rig.setOverdrive(f.odT > 0);
      const eb = f.odT > 0 ? 1 : (f.od >= OD_MAX && !f.odUsed ? 0.55 + 0.15 * Math.sin(this.time * 7) : (f.od / OD_MAX) * 0.4);
      f.rig.setEnergyBoost(f.alive ? Math.max(0, Math.min(1, eb)) : 0);
      const airHurt = !f.grounded && (f.airHitstun > 0 || f.launchT > 0);
      const clip: RigClip =
        f.state === 'dead' ? 'dead'
        : f.state === 'dash' ? (f.airDash ? 'air_dash' : 'dash')
        : f.state === 'attack' ? 'attack'
        : f.state === 'skill' ? 'skill'
        : f.state === 'hurt' ? (airHurt ? 'launched' : 'hurt')
        : (f.landingT > 0 && f.grounded) ? 'landing'
        : !f.grounded ? (f.vy > 0.5 ? 'jump' : 'fall')
        : f.guard ? 'guard' : 'idle';
      const stateT =
        f.state === 'dead' ? f.deadT
        : f.state === 'attack' ? f.attackT
        : f.state === 'skill' ? f.castT
        : f.state === 'hurt' ? f.stateT
        : f.state === 'dash' ? f.stateT
        : clip === 'landing' ? Math.max(0, 0.16 - f.landingT)
        : 0;
      const anim: RigAnim = {
        clip, stateT, moveAmt: f.moveAmt, speed: spd,
        castSkill: f.castSkill,
        spin: f.mech === 'blade' && f.state === 'skill' && f.castSkill === 2,
        guard: f.guard || (f.mech === 'tank' && f.drT > 0),
        charging: (f.mech === 'cannon' && f.state === 'skill' && f.castSkill === 0 && f.castT < 0.36)
          || (f.mech === 'falcon' && f.state === 'skill' && (f.castSkill === 0 ? f.castT < 0.3 : f.castSkill === 2 && f.castT < 0.42)),
        fastFall: f.fastFall,
        hover: f.hovering,
      };
      f.rig.update(dt, anim);
      // vertical state-driven FX + landing marker
      if (f.alive) {
        const acc = C(f.def.accent);
        const feetY = f.y + 0.5;
        if (f.hovering) {
          this.thrusters.emit(f.x + (Math.random() - 0.5) * 0.5, feetY, f.z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 1.0, -2.4, (Math.random() - 0.5) * 1.0, acc, 0.5, 0.28);
        } else if (!f.grounded && f.jumpHoldT > 0 && f.vy > 0) {
          this.thrusters.emit(f.x + (Math.random() - 0.5) * 0.3, feetY, f.z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.6, -3.2, (Math.random() - 0.5) * 0.6, acc, 0.42, 0.22);
        }
        if (f.airDash && f.state === 'dash' && Math.random() < 0.6) {
          this.trails.dash(f.x, f.y, f.z, Math.atan2(f.dashDirX, f.dashDirZ), f.def.accent, 1.6);
        }
        if (f.fastFall && !f.grounded && Math.random() < 0.5) {
          this.trails.emit(f.x + (Math.random() - 0.5) * 0.35, f.y + 0.8 + Math.random() * 0.8, f.z + (Math.random() - 0.5) * 0.35, 0, acc, 0.05, 0.9, 0.05, 0.22);
        }
        if (f.odT > 1.2 && Math.random() < 0.5) {
          this.thrusters.emit(f.x + (Math.random() - 0.5) * 1.1, f.y + 0.2 + Math.random() * 1.8, f.z + (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6, acc, 0.42, 0.4);
        }
        const falling = !f.grounded && f.state !== 'dead';
        if (f.state === 'attack' && f.attackMove === 2 && f.diveStartT < 0) {
          // telegraphed slam landing zone (§4.6)
          const tuning = SLAM_TUNING[f.mech as SlamMech] ?? SLAM_TUNING.blade;
          const supW = supportBelow(this.arena.platforms, f.x, f.z, f.y + 0.05, f.radius, false, 0.05);
          const eta = Math.max(0, Math.min(0.8, (f.y - supW.y) / Math.max(8, tuning.diveSpeed * 0.8)));
          const px = f.x + f.vx * eta * 0.6;
          const pz = f.z + f.vz * eta * 0.6;
          const wa = Math.min(0.8, (0.26 + 0.1 * Math.sin(this.time * 24)) * tuning.telegraph);
          this.decals.setWarning(f.idx, px, supW.y, pz, tuning.radius + 0.25, f.mech === 'tank' ? 0xff7a3a : f.def.accent, wa, this.time);
        } else if (falling) {
          const supW = supportBelow(this.arena.platforms, f.x, f.z, f.y + 0.05, f.radius, f.dropThroughT > 0, 0.05);
          const h = f.y - supW.y;
          if (h > 0.6 && (f.vy < -9 || f.fastFall || (h > 2.2 && f.vy < -3))) {
            const wr = f.radius * (1.25 + Math.min(1.2, Math.max(0, -f.vy) * 0.03));
            const wa = Math.min(0.85, 0.25 + h * 0.05 + Math.max(0, -f.vy) * 0.03);
            this.decals.setWarning(f.idx, f.x, supW.y, f.z, wr, f.fastFall ? 0xff5a4a : f.def.accent, wa, this.time);
          } else {
            this.decals.setWarning(f.idx, 0, 0, 0, 0, 0, 0, this.time);
          }
        } else {
          this.decals.setWarning(f.idx, 0, 0, 0, 0, 0, 0, this.time);
        }
      } else {
        this.decals.setWarning(f.idx, 0, 0, 0, 0, 0, 0, this.time);
      }
    }
    // projectile visuals & trails
    for (const p of this.projectiles) {
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.kind === 'rail') {
        p.mesh.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      }
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = 0.028;
        this.fx.spawnParticle(p.x, p.y, p.z, 0, 0.2, 0, new THREE.Color(p.color), p.kind === 'rail' ? 0.22 : 0.13, 0.22, 0);
      }
    }
    // aoe visuals
    for (const a of this.aoes) {
      const k = Math.min(1, a.t / a.delay);
      a.matFill.opacity = 0.07 + 0.2 * k;
      a.fill.scale.setScalar(a.r * (0.3 + 0.7 * k));
      a.matRing.opacity = 0.55 + 0.35 * Math.sin(this.time * 26);
    }
    // forge burn zone visuals
    for (const zn of this.burnZones) {
      const fade = Math.max(0, Math.min(1, (zn.dur - zn.t) / 0.5));
      zn.matFill.opacity = (0.1 + 0.07 * Math.sin(this.time * 7 + zn.id)) * fade;
      zn.matRing.opacity = (0.55 + 0.25 * Math.sin(this.time * 11 + zn.id)) * fade;
      zn.fill.scale.setScalar(zn.r * (0.94 + 0.04 * Math.sin(this.time * 5 + zn.id)));
    }
    this.updateFieldVisuals();
    if (this.opts.mode === 'training') this.updateTrainingVisuals();
  }

  // ================= networking =================

  private makeSnapshot(): Snapshot {
    const fs: FighterSnap[] = this.fighters.map(f => ({
      x: +f.x.toFixed(3), z: +f.z.toFixed(3), yaw: +f.yaw.toFixed(3),
      hp: Math.round(f.hp), en: Math.round(f.energy),
      st: STATE_LIST.indexOf(f.state), stT: +f.stateT.toFixed(3),
      aT: +f.attackT.toFixed(3), cs: f.castSkill, cT: +f.castT.toFixed(3), cst: f.castStage,
      sk: f.skills.map(s => +s.toFixed(2)),
      dcd: +f.dashCd.toFixed(2), inv: +f.invuln.toFixed(2),
      sT: +f.slowT.toFixed(2), sM: +f.slowMul.toFixed(2), fl: +f.hitFlash.toFixed(2),
      dr: +f.drT.toFixed(2), sp: +f.speedT.toFixed(2), ft: +f.fortT.toFixed(2),
      al: f.alive ? 1 : 0, dt: +f.deadT.toFixed(2), g: f.guard ? 1 : 0, gb: +f.guardBreakT.toFixed(2),
      dl: Math.round(f.dealt), tk: Math.round(f.taken),
      y: +f.y.toFixed(2), vy: +f.vy.toFixed(1), gr: f.grounded ? 1 : 0, gi: f.groundId,
      jc: f.jumpCount, adc: f.airDashCount, lt: +f.landingT.toFixed(2), ah: +f.airHitstun.toFixed(2),
      pr: Math.round(f.prop), ff: f.fastFall ? 1 : 0, ad: f.airDash ? 1 : 0, hov: f.hovering ? 1 : 0, cm: f.comboHits,
      od: Math.round(f.od), odt: +f.odT.toFixed(2), odu: f.odUsed ? 1 : 0, bu: f.burstUsed ? 1 : 0,
      pt: +f.parryT.toFixed(2), pc: +f.parryCounterT.toFixed(2), gcd: +f.grabCd.toFixed(2), am: f.attackMove,
      bc: f.bestCombo, pa: f.parries, bl: f.blocks, gbk: f.guardBreaks, aih: f.airHits, ek: f.envKills,
      dvU: f.diveUsed ? 1 : 0, dvH: f.diveHit ? 1 : 0, dvT: +f.diveStartT.toFixed(3), dvG: f.diveTargetId,
      dvB: +f.diveBuf.toFixed(2), sa: +f.slamArmor.toFixed(2), ab: f.actionBlocked ? 1 : 0,
      aax: +f.atkAimX.toFixed(2), aaz: +f.atkAimZ.toFixed(2), aas: f.atkAssist ? 1 : 0,
      hst: +f.hasteT.toFixed(2), hun: +f.huntT.toFixed(2), ht: Math.round(f.heat),
      mst: f.markSt, mby: f.markBy, hstk: f.huntSt,
    }));
    const ps: ProjSnap[] = this.projectiles.map(p => ({
      id: p.id, o: p.owner, kind: p.kind,
      x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
      vx: +p.vx.toFixed(1), vz: +p.vz.toFixed(1), c: p.color, r: p.radius,
      t: +p.t.toFixed(3), dur: p.dur, sx: +p.sx.toFixed(2), sz: +p.sz.toFixed(2), tx: +p.tx.toFixed(2), tz: +p.tz.toFixed(2),
      vy: +p.vy.toFixed(1), gv: p.gravity, y0: +p.y0.toFixed(2), ty: +p.ty.toFixed(2),
    }));
    const as: AoeSnap[] = this.aoes.map(a => ({
      id: a.id, o: a.owner, x: +a.x.toFixed(2), z: +a.z.toFixed(2), r: a.r,
      delay: a.delay, t: +a.t.toFixed(3), c: a.color,
    }));
    const ob = this.arena.obstacles.map(o => (o.alive ? Math.max(1, Math.round(o.hp)) : 0));
    return {
      tm: +this.time.toFixed(2), tl: +Math.max(0, this.timeLeft).toFixed(2),
      over: this.over ? 1 : 0, winner: this.winner, reason: this.reason,
      fs, ps, as, ob, ev: this.pendingEvents.slice(),
      rd: this.round, ws: [this.wins[0], this.wins[1]] as [number, number], mo: this.matchOver ? 1 : 0, bo: this.bestOf, re: this.roundEndSent ? 1 : 0,
      sd: this.sudden ? +Math.max(0, this.timeLeft).toFixed(2) : 0,
      oc: this.obj ? [OBJ_STATES.indexOf(this.obj.state), Math.round(this.obj.prog * 100), this.obj.owner, Math.round(this.obj.t * 10), this.obj.slot] : undefined,
      cc: this.ctrl ? (this.ctrl.alive ? Math.max(1, Math.round(this.ctrl.hp)) : 0) : undefined,
      res: this.result ?? undefined,
    };
  }

  applySnapshot(s: Snapshot): void {
    if (this.opts.mode !== 'guest') return;
    const wasOver = this.over;
    const prevRound = this.round;
    const prevRe = this.roundEndSent;
    this.time = s.tm;
    this.timeLeft = s.tl;
    this.over = s.over === 1;
    this.winner = s.winner;
    this.reason = s.reason === 'time' ? 'time' : 'ko';
    this.round = s.rd ?? this.round;
    if (s.ws) { this.wins[0] = s.ws[0]; this.wins[1] = s.ws[1]; }
    this.matchOver = s.mo === 1;
    this.roundEndSent = s.re === 1;
    const restarting = !this.over && wasOver;
    const forceSnap = restarting || this.round !== prevRound;
    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      const d = s.fs[i];
      if (!d) continue;
      f.netX = d.x; f.netZ = d.z; f.netY = d.y; f.netYaw = d.yaw;
      if (forceSnap || Math.abs(f.x - d.x) > 3 || Math.abs(f.z - d.z) > 3 || Math.abs(f.y - d.y) > 2.5) { f.x = d.x; f.z = d.z; f.y = d.y; f.yaw = d.yaw; }
      if (f.hp !== d.hp) f.hitFlash = Math.max(f.hitFlash, 0.9);
      f.hp = d.hp; f.energy = d.en;
      const prevState = f.state;
      const prevLanding = f.landingT;
      f.state = STATE_LIST[d.st] ?? 'idle';
      if (f.state === 'skill' && prevState !== 'skill') { /* starting cast locally handled by events/anim */ }
      f.stateT = d.stT; f.attackT = d.aT; f.castSkill = d.cs; f.castT = d.cT; f.castStage = d.cst;
      f.skills[0] = d.sk[0] ?? 0; f.skills[1] = d.sk[1] ?? 0; f.skills[2] = d.sk[2] ?? 0;
      f.dashCd = d.dcd; f.invuln = d.inv;
      f.slowT = d.sT; f.slowMul = d.sM;
      f.drT = d.dr; f.speedT = d.sp; f.fortT = d.ft;
      f.alive = d.al === 1; f.deadT = d.dt;
      f.guard = d.g === 1; f.guardBreakT = d.gb;
      f.dealt = d.dl; f.taken = d.tk;
      f.radius = f.def.radius;
      f.vy = d.vy; f.grounded = d.gr === 1; f.groundId = d.gi;
      f.jumpCount = d.jc; f.airDashCount = d.adc;
      if (prevLanding <= 0.01 && d.lt > 0.02) this.decals.impact(f.x, d.y, f.z, 1.3, f.def.accent);
      f.landingT = d.lt; f.airHitstun = d.ah; f.prop = d.pr;
      f.fastFall = d.ff === 1; f.airDash = d.ad === 1; f.hovering = d.hov === 1;
      f.comboHits = d.cm;
      f.od = d.od; f.odT = d.odt; f.odUsed = d.odu === 1; f.burstUsed = d.bu === 1;
      f.parryT = d.pt; f.parryCounterT = d.pc; f.grabCd = d.gcd; f.attackMove = d.am;
      f.bestCombo = d.bc; f.parries = d.pa; f.blocks = d.bl; f.guardBreaks = d.gbk; f.airHits = d.aih; f.envKills = d.ek ?? 0;
      f.diveUsed = d.dvU === 1; f.diveHit = d.dvH === 1; f.diveStartT = d.dvT ?? 0; f.diveTargetId = d.dvG ?? -1;
      f.diveBuf = d.dvB ?? 0; f.slamArmor = d.sa ?? 0; f.actionBlocked = d.ab === 1;
      f.atkAimX = d.aax ?? d.x; f.atkAimZ = d.aaz ?? d.z; f.atkAssist = d.aas === 1;
      f.hasteT = d.hst ?? 0; f.huntT = d.hun ?? 0; f.heat = d.ht ?? 0;
      f.markSt = d.mst ?? 0; f.markBy = d.mby ?? -1; f.huntSt = d.hstk ?? 0;
    }
    const snapDt = s.tm - this.lastSnapTm;
    this.lastSnapTm = s.tm;
    if (snapDt > 0 && snapDt < 0.5) {
      this.curveT += snapDt;
      if (this.curveT >= 1) {
        this.curveT -= 1;
        this.dmgCurve[0].push(Math.round(this.fighters[0].dealt));
        this.dmgCurve[1].push(Math.round(this.fighters[1].dealt));
      }
    }
    // obstacles
    for (let i = 0; i < this.arena.obstacles.length; i++) {
      const o = this.arena.obstacles[i];
      const hp = s.ob[i];
      if (hp === undefined) continue;
      if (hp <= 0) {
        if (o.alive) { o.alive = false; o.mesh.visible = false; }
      } else if (!o.alive) {
        // a new round revives breakables
        o.alive = true;
        o.hp = hp;
        o.mesh.visible = true;
        const fx = o.dmgFx;
        if (fx) {
          fx.stage = -1;
          if (fx.warn) fx.warn.visible = false;
          for (const m of fx.sideMats) m.opacity = 0;
        }
        applyObstacleStage(o);
      } else if (o.hp !== hp) {
        o.hp = hp;
        applyObstacleStage(o);
      }
    }
    // projectiles reconcile
    const seenP = new Set<number>();
    for (const ps of s.ps) {
      seenP.add(ps.id);
      let p = this.projectiles.find(q => q.id === ps.id);
      if (!p) {
        const mesh = this.acquireProjMesh(ps.kind, ps.c);
        p = {
          id: ps.id, owner: ps.o, kind: ps.kind, x: ps.x, y: ps.y, z: ps.z, vx: ps.vx, vy: ps.vy, vz: ps.vz,
          gravity: ps.gv, speed: Math.hypot(ps.vx, ps.vz), damage: 0, knock: 0, radius: ps.r, pierce: false, life: 1,
          pierceDecay: 1, pierceHeavyStop: false,
          launch: 0, airStun: 0,
          color: ps.c, mesh, trailT: 0, hitSet: [],
          sx: ps.sx, sz: ps.sz, tx: ps.tx, tz: ps.tz, t: ps.t, dur: ps.dur,
          y0: ps.y0, ty: ps.ty,
        };
        this.projectiles.push(p);
      } else {
        p.x = ps.x; p.y = ps.y; p.z = ps.z; p.vx = ps.vx; p.vy = ps.vy; p.vz = ps.vz;
        p.gravity = ps.gv; p.y0 = ps.y0; p.ty = ps.ty;
        p.t = ps.t; p.sx = ps.sx; p.sz = ps.sz; p.tx = ps.tx; p.tz = ps.tz; p.dur = ps.dur;
      }
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (!seenP.has(this.projectiles[i].id)) {
        this.releaseProjMesh(this.projectiles[i].mesh);
        this.projectiles.splice(i, 1);
      }
    }
    // aoes reconcile
    const seenA = new Set<number>();
    for (const as of s.as) {
      seenA.add(as.id);
      const a = this.aoes.find(q => q.id === as.id);
      if (!a) {
        const before = this.aoes.length;
        this.spawnAoe(as.o, as.x, as.z, as.r, as.delay, 0, 0, as.c, 0, 0);
        const created = this.aoes[this.aoes.length - 1];
        if (created && this.aoes.length === before + 1) { created.id = as.id; created.t = as.t; }
      } else {
        a.t = as.t;
      }
    }
    for (let i = this.aoes.length - 1; i >= 0; i--) {
      if (!seenA.has(this.aoes[i].id)) {
        this.releaseAoeMesh(this.aoes[i].mesh);
        this.aoes.splice(i, 1);
      }
    }
    for (const ev of s.ev) this.consumeEvent(ev);
    // sudden death countdown + neutral objective + control console (host-authoritative)
    this.suddenGuestT = s.sd ?? 0;
    if (s.oc && this.obj) {
      const o = this.obj;
      const st = OBJ_STATES[s.oc[0]] ?? 'idle';
      const slot = s.oc[4] ?? 0;
      const prevState = o.state;
      o.state = st;
      o.prog = (s.oc[1] ?? 0) / 100;
      o.owner = s.oc[2] ?? -1;
      o.t = (s.oc[3] ?? 0) / 10;
      o.slot = slot;
      const c = this.objCandidates()[slot % 3];
      o.x = c.x; o.z = c.z;
      if (prevState !== 'captured' && st === 'captured') {
        this.emit({ k: 'ring', x: o.x, z: o.z, y: 0.08, c: 0xffffff, r0: 0.5, r1: o.r + 1.4, life: 0.5 });
        this.emit({ k: 'flashfx', x: o.x, y: 1.5, z: o.z, c: 0xffe6c4, size: 2.4, life: 0.18, core: 0.5 });
        this.emit({ k: 'sound', n: 'charge' });
      }
    }
    if (s.cc !== undefined && this.ctrl) {
      const c = this.ctrl;
      const wasAlive = c.alive;
      if (s.cc <= 0) {
        if (wasAlive) {
          c.alive = false; c.hp = 0; c.respawnT = CTRL_RESPAWN;
          this.emit({ k: 'explode', x: c.x, z: c.z, r: 2.0, c: 0x7df3ff });
          this.emit({ k: 'sound', n: 'break' });
        }
      } else {
        if (!wasAlive) {
          c.alive = true; c.hitT = 0.4;
          this.emit({ k: 'ring', x: c.x, z: c.z, y: 0.06, c: 0x7df3ff, r0: 0.3, r1: 1.8, life: 0.3 });
        }
        c.hp = s.cc;
      }
    }
    // local over countdown for end screen
    if (this.over && !wasOver) {
      this.overT = 0;
      this.endSent = false;
      this.slowmoT = 0.5;
      this.opts.hooks.onRoundDecided?.({ round: this.round, winner: this.winner, reason: this.reason });
    }
    if (s.res && !this.result) {
      this.result = s.res;
      this.matchOver = true;
    }
    if (this.roundEndSent && !prevRe && !this.matchOver && this.over) {
      this.opts.hooks.onRoundEnd?.({
        round: this.round, winner: this.winner, reason: this.reason,
        wins: [this.wins[0], this.wins[1]], bestOf: this.bestOf,
        matchPoint: this.matchPointMask(), draw: this.winner === -1,
      });
    }
    if (restarting) {
      this.overT = 0;
      this.endSent = false;
      this.hitstopT = 0;
      this.slowmoT = 0;
      this.ai = createAI(this.rng);
      this.fx.reset();
      this.decals.reset();
      this.thrusters.reset();
      this.trails.reset();
      this.combatTrails.reset();
      this.frozen = true;
      this.opts.hooks.onRoundStart?.({
        round: this.round, bestOf: this.bestOf, wins: [this.wins[0], this.wins[1]],
        matchPoint: this.matchPointMask(), replay: this.round === prevRound,
      });
    }
  }

  private guestSendInput(dt: number, inp: InputState): void {
    const o = this.outInput;
    o.mx = inp.mx; o.mz = inp.mz; o.aimX = inp.aimX; o.aimZ = inp.aimZ; o.aimY = inp.aimY;
    o.basic = inp.basic; o.guard = inp.guard;
    o.jumpHeld = inp.jumpHeld; o.down = inp.down; o.lockTarget = inp.lockTarget;
    o.basicPress = o.basicPress || inp.basicPress;
    o.dash = o.dash || inp.dash;
    o.q = o.q || inp.q;
    o.e = o.e || inp.e;
    o.r = o.r || inp.r;
    o.jump = o.jump || inp.jump;
    o.quickFall = o.quickFall || inp.quickFall;
    o.interact = o.interact || inp.interact;
    o.overdrive = o.overdrive || inp.overdrive;
    if (this.sendAcc >= 1 / 40) {
      this.sendAcc = 0;
      const copy: InputState = { ...o };
      o.basicPress = false; o.dash = false; o.q = false; o.e = false; o.r = false; o.jump = false; o.quickFall = false; o.interact = false; o.overdrive = false;
      this.opts.net?.sendInput?.(copy);
    }
  }

  // guest: advance overT locally for end detection
  tickGuestOver(dt: number): void {
    if (this.over) this.overT += dt;
  }
}
