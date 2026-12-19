import * as THREE from 'three';
import type { MechDef } from './config';
import { releaseRegalia } from './art/mechs/FrameSkin';
import { FrameMotion } from './art/mechs/FrameMotion';
import { heightShadowParams } from './art/vertical/HeightShadow';
import * as G from './art/mechs/ArmorGeo';
import { shadowTex } from './art/mechs/MechTextures';
import { PALETTES, createMechMatSet, type MechKey, type MechMatSet } from './art/mechs/MechMaterials';
import { emptyDyn, MechKit, type MechDyn } from './art/mechs/MechKit';
import { RIM_STRENGTH, TEAM_STYLES, setRimTeam, setOutlineTeam, type TeamId } from './art/mechs/CharacterRim';
import { buildBlade } from './art/mechs/builders/Blade';
import { buildCannon } from './art/mechs/builders/Cannon';
import { buildTank } from './art/mechs/builders/Tank';
import { buildDash } from './art/mechs/builders/Dash';
import { assembleGlbMech, loadedFrameMaterials, hasMechAsset, isSentryFrame, type VariantFrame } from './art/mechs/GlbMech';
import { equipSentry } from './art/mechs/builders/Minions';
import {
  evaluatePoseTrack, findM2PoseTrack, type M2PoseClipKey, type PoseSample,
} from './art/mechs/PoseTrack';

export type RigClip =
  | 'idle' | 'attack' | 'skill' | 'dash' | 'guard' | 'hurt' | 'dead'
  | 'jump' | 'fall' | 'air_dash' | 'landing' | 'launched';

/** Canonical animation state list (§10.3). `attack_2..n` are derived via template. */
export const ANIM_STATES = [
  'idle', 'move', 'dash', 'jump', 'fall', 'land',
  'attack_1', 'skill_q', 'skill_e', 'skill_r',
  'guard_start', 'guard_hold', 'parry', 'hit', 'blockstun',
  'launch', 'air_combo', 'knockdown', 'getup', 'tech',
  'grab', 'throw', 'overdrive', 'death', 'victory',
] as const;
export type AnimState = (typeof ANIM_STATES)[number] | `attack_${number}`;

export interface AnimStateOpts {
  /** Combo step for 'attack' (1-based, default 1). */
  step?: number;
  /** Skill slot for 'skill': 0|1|2 or 'Q'|'E'|'R' (default Q). */
  slot?: number | string;
  /** Guard is held rather than just started. */
  hold?: boolean;
}

const RIG_STATE_ALIASES: Record<string, AnimState> = {
  walk: 'move', run: 'move',
  air_dash: 'dash',
  hover: 'fall', fastfall: 'fall', fast_fall: 'fall',
  landing: 'land',
  hurt: 'hit', launched: 'launch',
  block: 'blockstun', aircombo: 'air_combo',
  dead: 'death',
};

/** Map simplified rig/battle state names onto canonical §10.3 animation states. */
export function animStateForRigState(state: string, opts: AnimStateOpts = {}): AnimState {
  const s = state.trim().toLowerCase();
  if (s === 'attack' || s === 'attack_1') {
    const step = Math.max(1, Math.floor(opts.step ?? 1));
    return `attack_${step}`;
  }
  const attackMatch = /^attack_(\d+)$/.exec(s);
  if (attackMatch) return `attack_${Math.max(1, Number(attackMatch[1]))}`;
  if (s === 'skill') {
    if (typeof opts.slot === 'number') {
      const idx = Math.max(0, Math.min(2, Math.floor(opts.slot)));
      return (['skill_q', 'skill_e', 'skill_r'] as const)[idx];
    }
    const letter = String(opts.slot ?? 'q').trim().toLowerCase();
    if (letter === 'e' || letter === '1' || letter === 'skill_e') return 'skill_e';
    if (letter === 'r' || letter === '2' || letter === 'skill_r') return 'skill_r';
    return 'skill_q';
  }
  if (s === 'guard' && opts.hold) return 'guard_hold';
  if (s === 'guard') return 'guard_start';
  if ((ANIM_STATES as readonly string[]).includes(s)) return s as AnimState;
  return RIG_STATE_ALIASES[s] ?? 'idle';
}

/** Canonical node names shared by procedural rigs and GLB assets (§10.1). */
export const MECH_NODE_NAMES = [
  'MechRoot', 'Hip', 'Spine', 'Chest', 'Head',
  'Shoulder.L', 'Shoulder.R',
  'UpperArm.L', 'UpperArm.R', 'LowerArm.L', 'LowerArm.R', 'Hand.L', 'Hand.R',
  'WeaponMount.L', 'WeaponMount.R', 'BackPack',
  'UpperLeg.L', 'UpperLeg.R', 'LowerLeg.L', 'LowerLeg.R', 'Foot.L', 'Foot.R',
] as const;
export type MechNodeName = (typeof MECH_NODE_NAMES)[number];

/** Canonical named sockets (§10.1/§10.4). */
export const MECH_SOCKET_NAMES = [
  'Socket.Muzzle.L', 'Socket.Muzzle.R',
  'Socket.BladeTrail.L', 'Socket.BladeTrail.R',
  'Socket.Thruster.L', 'Socket.Thruster.R',
  'Socket.Impact', 'Socket.Aura',
] as const;
export type MechSocketName = (typeof MECH_SOCKET_NAMES)[number];

export interface RigAnim {
  clip: RigClip;
  stateT: number;
  moveAmt: number; // 0..1
  speed: number; // units/s
  castSkill?: number; // 0..2
  spin?: boolean;
  guard?: boolean;
  parry?: boolean;
  staggered?: boolean;
  charging?: boolean;
  fastFall?: boolean;
  hover?: boolean;
  combo?: number;
  lateral?: number;
  hitSide?: number;
  showcase?: boolean;
}

/** Mesh detail budget: low hides tier1+2, mid hides tier2, high shows everything. */
export type DetailQuality = 'low' | 'mid' | 'high';

const BUILDERS: Record<MechKey, (k: MechKit) => void> = {
  blade: buildBlade, cannon: buildCannon, tank: buildTank, dash: buildDash,
  // New roster members are GLB-first (public/art/mechs/mech_<id>.glb); when the asset is
  // missing these reuse the closest procedural archetype as the fallback silhouette.
  falcon: buildCannon, anvil: buildTank, wolf: buildDash,
};

interface PoseDef { armR: [number, number, number]; armL: [number, number, number]; elbowR: number; elbowL: number; }
/** Rigid rest pose for GLB mechs: the redesigned models are authored in their own idle stance. */
const NEUTRAL_POSE: PoseDef = { armR: [0, 0, 0], armL: [0, 0, 0], elbowR: 0, elbowL: 0 };
/** Base arm/elbow offsets for the procedural builders (which model limbs hanging straight). */
const POSES: Record<MechKey, PoseDef> = {
  blade: { armR: [-0.7, 0, -0.16], armL: [-0.62, 0, 0.16], elbowR: -0.55, elbowL: -0.5 },
  cannon: { armR: [-0.45, 0, 0], armL: [-0.3, 0, 0], elbowR: 0.32, elbowL: -0.75 },
  // tank right arm is raised slightly so the long war hammer hangs clear of the ground
  tank: { armR: [-0.55, 0, 0.14], armL: [-0.5, 0.28, 0], elbowR: -0.35, elbowL: -1.05 },
  dash: { armR: [-0.42, 0, -0.1], armL: [-0.32, 0, 0.14], elbowR: -0.15, elbowL: -0.55 },
  falcon: { armR: [-0.45, 0, 0], armL: [-0.3, 0, 0], elbowR: 0.32, elbowL: -0.75 },
  anvil: { armR: [-0.55, 0, 0.14], armL: [-0.5, 0.28, 0], elbowR: -0.35, elbowL: -1.05 },
  wolf: { armR: [-0.42, 0, -0.1], armL: [-0.32, 0, 0.14], elbowR: -0.15, elbowL: -0.55 },
};

/** Mount anchors every rig must expose for VFX / weapon systems. */
const REQUIRED_MOUNTS = [
  'muzzle_r', 'muzzle_l', 'weapon_tip_r', 'weapon_tip_l', 'hammer_head',
  'shield_center', 'impact_center', 'back_thruster_l', 'back_thruster_r',
  'thruster_l', 'thruster_r', 'thruster_back', 'foot_l', 'foot_r', 'landing_fx',
];
const warnedMounts = new Set<string>();

function auditMounts(mechId: string, mounts: Record<string, THREE.Object3D>): void {
  for (const name of REQUIRED_MOUNTS) {
    if (mounts[name]) continue;
    const key = `${mechId}:${name}`;
    if (warnedMounts.has(key)) continue;
    warnedMounts.add(key);
    console.warn(`[asset-audit] ⚠ 机甲 ${mechId} 缺失挂点: ${name}`);
  }
}

export class MechRig {
  readonly group = new THREE.Group();
  /** Named attachment anchors (muzzle_r, weapon_tip_r, hammer_head, ...). */
  readonly mounts: Record<string, THREE.Object3D> = {};
  readonly id: MechKey;
  readonly stats: { tris: number; hullTris: number; meshes: number };
  /** Team side: 0 = P1 cold cyan look, 1 = enemy red look. */
  team: TeamId;
  /** Canonical animation state (§10.3); set through setAnimState(). */
  encounterPose: RigAnim | null = null;
  animState: AnimState = 'idle';

  private readonly sockets: Record<string, THREE.Object3D> = {};
  private readonly nodes: Record<string, THREE.Object3D> = {};

  private kit: MechKit;
  private mats: MechMatSet;
  private dyn: MechDyn;
  private pose: PoseDef;
  private bulk = 1;
  /** Rest position of the torso group (0 for procedural rigs, the waist pivot for GLB rigs). */
  private readonly torsoBase = new THREE.Vector3();

  // per-rig materials & fx objects (disposed in dispose())
  private ownMats: THREE.Material[] = [];
  private fireMat: THREE.MeshBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;
  private bubbleMat: THREE.MeshBasicMaterial;
  private wireMat: THREE.MeshBasicMaterial;
  private ringMat: THREE.MeshBasicMaterial;
  private shadowMesh: THREE.Mesh;
  private bubble: THREE.Mesh;
  private bubbleWire: THREE.Mesh;
  private ring: THREE.Mesh;
  private beltDummy: THREE.Object3D | null = null;

  // animation state
  private time = Math.random() * 10;
  private walkPhase = 0;
  private motion?: FrameMotion;
  private flashAmt = 0;
  private flashPrev = 0;
  private spinAngle = 0;
  private baseWeaponX = -0.55;
  private leftArmBaseX = 0.15;
  private worldY = 0;
  private contactY = 0;
  // driver state
  private energyBoost = 0;
  private overdrive = false;
  private detail: DetailQuality = 'high';
  /** 展示场景（标题页）可缩放 Fresnel 轮廓光；默认为 1，不影响对战可读性。 */
  private rimScale = 1;
  /** 发光槽位倍率：对战里略压低，避免攻击/技能瞬间的高亮把武器与核心打成白色。 */
  private glowScale = 1;
  // smoothed dynamical values
  private energySm = 0.12;
  private wingFold = 0.2;
  private shieldBlend = 0;
  private rippleT = 99;

  private sentryGeometry?: THREE.BufferGeometry[];

  constructor(public def: MechDef, isP1: boolean, variant?: VariantFrame) {
    const id: MechKey = def.id;
    this.id = id;
    const visual = variant && (isSentryFrame(variant) || hasMechAsset(variant)) ? variant : id;
    this.group.userData.frame = visual;
    this.group.userData.mech = id;
    this.team = isP1 ? 0 : 1;
    this.bulk = id === 'tank' ? 1.26 : id === 'anvil' ? 1.22 : id === 'cannon' ? 1.06 : id === 'falcon' ? 1.0 : id === 'dash' ? 0.9 : id === 'wolf' ? 0.9 : 0.96;
    const P = PALETTES[id];

    // ---- per-rig materials (textures/geometry/shader programs are shared) ----
    this.fireMat = new THREE.MeshBasicMaterial({
      // 推进火光用主发光色而非偏白 glowHot：加色混合下才不会把喷口烧成一团白
      color: P.glow, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.mats = loadedFrameMaterials(id, this.team, visual) ?? createMechMatSet(id, this.team);
    this.dyn = emptyDyn();
    this.kit = new MechKit(this.mats, this.mounts, this.dyn, this.fireMat);
    // New redesigned mechs (GLB exported from the Blender .blend sources) replace the
    // procedural builders; the builders stay as the fallback when the asset is absent.
    const fromGlb = assembleGlbMech(this.kit, visual);
    if (!fromGlb) {
      if (isSentryFrame(visual)) this.sentryGeometry = equipSentry(this.kit,visual);
      else BUILDERS[id](this.kit);
    }
    this.pose = fromGlb || this.sentryGeometry ? NEUTRAL_POSE : POSES[id];
    this.baseWeaponX = this.pose.armR[0];
    this.leftArmBaseX = this.pose.armL[0];
    this.torsoBase.copy(this.kit.torso.position);

    // ---- common mount anchors (weapon / nozzle / foot / shield / hammer mounts come from the builder) ----
    this.kit.mount('impact_center', this.kit.group, 0, 1.0, 0);
    this.kit.mount('landing_fx', this.kit.group, 0, 0.06, 0);
    if (!this.mounts.hammer_head) this.mounts.hammer_head = this.mounts.weapon_tip_r;

    this.group.name = 'MechRoot';
    this.group.add(this.kit.group);
    if (visual !== id) this.fireMat.color.copy(this.mats.energy.emissive);
    if (fromGlb && visual === id) this.kit.group.scale.x = id === 'anvil' ? 1.24 : id === 'wolf' ? 1.13 : 1.045;
    this.setupNodeMeta();
    if (this.kit.frame) this.motion = new FrameMotion(this.kit.frame);
    setOutlineTeam(this.kit.outlines, this.team);
    if (this.dyn.belt) this.beltDummy = new THREE.Object3D();
    this.stats = { tris: this.kit.tris, hullTris: this.kit.hullTris, meshes: this.kit.meshes };

    // ---- soft contact shadow blob ----
    this.shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, opacity: 0.58, depthWrite: false });
    this.shadowMesh = new THREE.Mesh(G.plane(2, 2), this.shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.018;
    this.shadowMesh.scale.setScalar(this.bulk * 1.25);
    this.shadowMesh.renderOrder = 1;
    this.group.add(this.shadowMesh);

    // ---- guard shield bubble (team tinted) ----
    const shieldR = id === 'tank' ? 1.42 : 1.3;
    const st = TEAM_STYLES[this.team];
    this.bubbleMat = new THREE.MeshBasicMaterial({
      color: st.bubble, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.bubble = new THREE.Mesh(G.sphere(shieldR, 20, 14), this.bubbleMat);
    this.bubble.position.y = 1.15;
    this.bubble.visible = false;
    this.group.add(this.bubble);
    this.wireMat = new THREE.MeshBasicMaterial({
      color: st.bubble, wireframe: true, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.bubbleWire = new THREE.Mesh(G.sphere(shieldR + 0.02, 12, 8), this.wireMat);
    this.bubbleWire.position.y = 1.15;
    this.bubbleWire.visible = false;
    this.group.add(this.bubbleWire);

    // ---- thin low-brightness team ring under the feet ----
    this.ringMat = new THREE.MeshBasicMaterial({
      color: st.ring, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(G.ring(0.98, 1.1, 48), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.ring.scale.setScalar(0.82 + this.bulk * 0.24);
    this.group.add(this.ring);

    this.ownMats = [
      ...this.mats.all, this.fireMat, this.shadowMat, this.bubbleMat, this.wireMat, this.ringMat,
    ];
    this.resetPose();
    this.applyDetail();
    if (import.meta.env.DEV) auditMounts(id, this.mounts);
  }

  // ---------------- driver API ----------------

  /** Switch team look (rim colours, silhouette outline, foot ring, guard bubble). */
  setTeam(team: TeamId): void {
    this.team = team;
    const st = TEAM_STYLES[team];
    setRimTeam(this.mats.rim, team);
    setOutlineTeam(this.kit.outlines, team);
    this.ringMat.color.setHex(st.ring);
    this.bubbleMat.color.setHex(st.bubble);
    this.wireMat.color.setHex(st.bubble);
  }

  /**
   * Extra energy glow 0..1 (drives ONLY the emissive slots: cores, eyes, blade seams,
   * energy rings). Use for overdrive / charge states; never brightens the whole body.
   */
  setEnergyBoost(k: number): void {
    this.energyBoost = Math.max(0, Math.min(1, k));
  }

  /**
   * 标题页等展示场景用：隐藏反壳描边（对战里用于阵营辨色的亮边），
   * 避免机甲周身出现一圈生硬白光。
   */
  setOutlineVisible(visible: boolean): void {
    for (const m of this.kit.outlines) m.visible = visible;
  }

  /** Hide gameplay-only markers while displaying the rig in the hangar. */
  setShowcase(on: boolean): void {
    this.ring.visible = !on;
    this.setOutlineVisible(!on);
  }

  /** 缩放 Fresnel 轮廓光强度（展示场景压低高光，防止白色装甲过曝）。 */
  setRimScale(scale: number): void {
    this.rimScale = Math.max(0, scale);
    this.mats.rim.uRimStrength.value = RIM_STRENGTH * this.rimScale;
  }

  /**
   * 展示场景专用：把偏白的“热发光”颜色往主发光色回拉（0 = 调色板原色，1 = 完全用主发光色），
   * 避免疾影羽刃、铁壁护盾核心等大面积发光条在标题页被打成一片死白；对战保持原色。
   */
  setHotGlowBlend(mix: number): void {
    const k = Math.max(0, Math.min(1, mix));
    if (this.group.userData.frame !== this.id) {
      this.mats.energyCore.emissive.lerp(this.mats.energy.emissive, mix * 0.45);
      return;
    }
    const P = PALETTES[this.id];
    const c = new THREE.Color(P.glowHot);
    if (k > 0) c.lerp(new THREE.Color(P.glow), k);
    this.mats.energyCore.emissive.copy(c);
  }

  /** 缩放所有能量槽位（核心/眼睛/刃缝）的发光强度；用于对战里压制攻击/技能瞬间的过曝。 */
  setEnergyGlowScale(scale: number): void {
    this.glowScale = Math.max(0.3, Math.min(1.2, scale));
  }

  /** Convenience wrapper: overdrive = sustained 0.85 energy boost on top of any setEnergyBoost. */
  setOverdrive(on: boolean): void {
    this.overdrive = on;
  }

  /** Mesh detail budget; call with quality presets so low/mid shed small parts (screws, vents, small fins). */
  setDetail(q: DetailQuality): void {
    if (this.detail === q) return;
    this.detail = q;
    this.applyDetail();
  }

  private applyDetail(): void {
    const q = this.detail;
    if (this.kit.frame) {
      const level = q === 'low' ? 2 : q === 'mid' ? 1 : 0;
      for (const {mesh, levels} of this.kit.frame.surfaces) {
        const geo = levels[level];
        mesh.visible = !!geo;
        if (geo) mesh.geometry = geo;
      }
    }
    const t1 = q !== 'low';
    const t2 = q === 'high';
    for (const o of this.kit.tier1) o.visible = t1;
    for (const o of this.kit.tier2) o.visible = t2;
  }

  setFlash(amount: number): void { this.flashAmt = Math.max(this.flashAmt, amount); }

  /**
   * Project the contact shadow onto the supporting surface at world `groundY`
   * while the rig group itself sits at world `worldY`. Higher = smaller opacity,
   * wider blob; landing snaps it back to full darkness under the feet.
   */
  setGroundContact(groundY: number, worldY: number): void {
    this.contactY = groundY;
    this.worldY = worldY;
  }

  /** Named node lookup (`MechRoot`, `Chest`, `Hand.L`, ...). */
  getNode(name: string): THREE.Object3D | null {
    return this.nodes[name] ?? null;
  }

  get nodeNames(): readonly string[] {
    return Object.keys(this.nodes);
  }

  /** Named socket lookup (`Socket.Muzzle.L`, `Socket.Impact`, ...). */
  getSocket(name: string): THREE.Object3D | null {
    return this.sockets[name] ?? null;
  }

  get socketNames(): readonly string[] {
    return Object.keys(this.sockets);
  }

  /** Record canonical animation state; procedural update() keeps driving the visible clip. */
  setAnimState(state: AnimState): void {
    this.animState = state;
  }

  /**
   * Structural naming + pivots + sockets (§10.1). Purely additive: identity pivots and
   * empty markers keep every mesh transform (and thus the rendered look) unchanged.
   */
  private setupNodeMeta(): void {
    const k = this.kit;

    // Hip = existing body pivot; Spine/Chest wraps torso with an identity transform.
    k.body.name = 'Hip';
    const spine = new THREE.Object3D();
    spine.name = 'Spine';
    k.body.add(spine);
    spine.add(k.torso);
    k.torso.name = 'Chest';
    k.head.name = 'Head';

    // Shoulder pivots absorb the arm root offset so the arm chain matches §10.1 while motion is identical.
    const shoulderL = new THREE.Object3D();
    shoulderL.name = 'Shoulder.L';
    shoulderL.position.copy(k.armL.position);
    k.body.add(shoulderL);
    shoulderL.add(k.armL);
    k.armL.position.set(0, 0, 0);
    k.armL.name = 'UpperArm.L';

    const shoulderR = new THREE.Object3D();
    shoulderR.name = 'Shoulder.R';
    shoulderR.position.copy(k.armR.position);
    k.body.add(shoulderR);
    shoulderR.add(k.armR);
    k.armR.position.set(0, 0, 0);
    k.armR.name = 'UpperArm.R';

    k.elbowL.name = 'LowerArm.L';
    k.elbowR.name = 'LowerArm.R';

    const handL = k.frame?.pivots.get('J_PalmL') ?? new THREE.Object3D();
    handL.name = 'Hand.L';
    if (!k.frame) handL.position.set(0, -0.46, 0.04);
    k.elbowL.add(handL);
    const weaponMountL = new THREE.Object3D();
    weaponMountL.name = 'WeaponMount.L';
    handL.add(weaponMountL);

    const handR = k.frame?.pivots.get('J_PalmR') ?? new THREE.Object3D();
    handR.name = 'Hand.R';
    if (!k.frame) handR.position.set(0, -0.46, 0.04);
    k.elbowR.add(handR);
    const weaponMountR = new THREE.Object3D();
    weaponMountR.name = 'WeaponMount.R';
    handR.add(weaponMountR);

    const backPack = new THREE.Object3D();
    backPack.name = 'BackPack';
    const thrusterBack = this.mounts.thruster_back;
    if (thrusterBack && thrusterBack.parent === k.torso) backPack.position.copy(thrusterBack.position);
    else backPack.position.set(0, 1.5, -0.5);
    k.torso.add(backPack);

    k.legL.name = 'UpperLeg.L';
    k.legR.name = 'UpperLeg.R';
    k.shinL.name = 'LowerLeg.L';
    k.shinR.name = 'LowerLeg.R';

    const footL = k.frame?.pivots.get('J_FootL') ?? new THREE.Object3D();
    footL.name = 'Foot.L';
    const footMountL = this.mounts.foot_l;
    if (!k.frame) footL.position.copy(footMountL ? footMountL.position : new THREE.Vector3(0, -0.48, 0.1));
    k.shinL.add(footL);

    const footR = k.frame?.pivots.get('J_FootR') ?? new THREE.Object3D();
    footR.name = 'Foot.R';
    const footMountR = this.mounts.foot_r;
    if (!k.frame) footR.position.copy(footMountR ? footMountR.position : new THREE.Vector3(0, -0.48, 0.1));
    k.shinR.add(footR);

    const nodeMap: Record<string, THREE.Object3D> = {
      MechRoot: this.group, Hip: k.body, Spine: spine, Chest: k.torso, Head: k.head,
      'Shoulder.L': shoulderL, 'Shoulder.R': shoulderR,
      'UpperArm.L': k.armL, 'UpperArm.R': k.armR,
      'LowerArm.L': k.elbowL, 'LowerArm.R': k.elbowR,
      'Hand.L': handL, 'Hand.R': handR,
      'WeaponMount.L': weaponMountL, 'WeaponMount.R': weaponMountR,
      BackPack: backPack,
      'UpperLeg.L': k.legL, 'UpperLeg.R': k.legR,
      'LowerLeg.L': k.shinL, 'LowerLeg.R': k.shinR,
      'Foot.L': footL, 'Foot.R': footR,
    };
    for (const name of MECH_NODE_NAMES) this.nodes[name] = nodeMap[name];

    const chest = k.torso;
    this.addSocket('Socket.Muzzle.L', this.mounts.muzzle_l, chest, [-0.3, 0.1, 0.3]);
    this.addSocket('Socket.Muzzle.R', this.mounts.muzzle_r, chest, [0.3, 0.1, 0.3]);
    this.addSocket('Socket.BladeTrail.L', this.mounts.weapon_tip_l ?? this.mounts.muzzle_l, chest, [-0.3, 0.1, 0.3]);
    this.addSocket('Socket.BladeTrail.R', this.mounts.weapon_tip_r ?? this.mounts.muzzle_r, chest, [0.3, 0.1, 0.3]);
    this.addSocket('Socket.Thruster.L', this.mounts.thruster_l ?? this.mounts.back_thruster_l, chest, [-0.2, 0.1, -0.4]);
    this.addSocket('Socket.Thruster.R', this.mounts.thruster_r ?? this.mounts.back_thruster_r, chest, [0.2, 0.1, -0.4]);
    this.addSocket('Socket.Impact', this.mounts.impact_center, chest, [0, 1, 0]);
    this.addSocket('Socket.Aura', undefined, chest, [0, 1.5, 0]);
  }

  private addSocket(
    name: string,
    anchor: THREE.Object3D | undefined,
    fallbackParent: THREE.Object3D,
    fallbackPos: [number, number, number],
  ): void {
    const socket = new THREE.Object3D();
    socket.name = name;
    const parent = anchor?.parent ?? fallbackParent;
    if (anchor) socket.position.copy(anchor.position);
    else socket.position.set(fallbackPos[0], fallbackPos[1], fallbackPos[2]);
    parent.add(socket);
    this.sockets[name] = socket;
  }

  mountWorld(name: string, out: THREE.Vector3): THREE.Vector3 | null {
    const m = this.mounts[name];
    if (!m) return null;
    return m.getWorldPosition(out);
  }

  // ---------------- pose / animation ----------------

  private applyPoseSample(pose: PoseSample, includeElbows = true): void {
    const k = this.kit;
    k.torso.rotation.set(pose.torsoX, pose.torsoY, pose.torsoZ);
    k.armR.rotation.x = pose.armRX; k.armR.rotation.z = pose.armRZ;
    k.armL.rotation.x = pose.armLX; k.armL.rotation.z = pose.armLZ;
    if (includeElbows) {
      k.elbowR.rotation.x = pose.elbowRX;
      k.elbowL.rotation.x = pose.elbowLX;
    }
    k.body.position.y += pose.bodyY;
    k.body.position.z += pose.bodyZ;
  }

  private resetPose(): void {
    const p = this.pose;
    const k = this.kit;
    k.torso.rotation.set(0, 0, 0);
    k.torso.position.copy(this.torsoBase);
    k.head.rotation.set(0, 0, 0);
    k.armR.rotation.set(p.armR[0], p.armR[1], p.armR[2]);
    k.armL.rotation.set(p.armL[0], p.armL[1], p.armL[2]);
    k.elbowR.rotation.set(p.elbowR, 0, 0);
    k.elbowL.rotation.set(p.elbowL, 0, 0);
    k.legL.rotation.set(0, 0, 0);
    k.legR.rotation.set(0, 0, 0);
    k.shinL.rotation.set(0, 0, 0);
    k.shinR.rotation.set(0, 0, 0);
    k.body.position.set(0, 0, 0);
    k.body.rotation.set(0, 0, 0);
    const D = this.dyn;
    for (const w of D.wings) w.obj.rotation.set(w.bx, w.by, w.bz);
    if (D.shield) {
      D.shield.group.rotation.set(D.shield.baseX, D.shield.baseY, 0);
      D.shield.wave.visible = false;
    }
  }

  private updateFallbackPose(dt: number, a: RigAnim): void {
    const t = this.time;
    const kit = this.kit;
    const id = this.id;
    const {torso,head,body,armL,armR,elbowL,elbowR,legL,legR,shinL,shinR} = kit;
    this.resetPose();
    const clip = a.clip;
    const st = a.stateT;
    const sid = a.castSkill ?? 0;
    const airClip = clip === 'jump' || clip === 'fall' || clip === 'air_dash' || clip === 'landing' || clip === 'launched';
    const moveTarget = clip === 'dash' ? 1 : a.moveAmt;
    if (moveTarget > 0.02 && clip !== 'attack' && clip !== 'skill' && !airClip) {
      this.walkPhase += dt * (5.0 + a.speed * 1.05);
      const sw = Math.sin(this.walkPhase) * 0.72 * Math.min(1, moveTarget);
      legL.rotation.x = sw;
      legR.rotation.x = -sw;
      shinL.rotation.x = Math.max(0, -Math.cos(this.walkPhase)) * 0.85 * Math.min(1, moveTarget);
      shinR.rotation.x = Math.max(0, Math.cos(this.walkPhase)) * 0.85 * Math.min(1, moveTarget);
      armL.rotation.x += -sw * 0.45;
      armR.rotation.x += sw * 0.3;
      torso.position.y += Math.abs(Math.sin(this.walkPhase)) * 0.06;
      torso.rotation.z = Math.sin(this.walkPhase) * 0.035;
    } else if (clip !== 'dash' && clip !== 'dead' && clip !== 'hurt' && !airClip) {
      // idle breathing
      torso.position.y += Math.sin(t * 2.1) * 0.045;
      head.rotation.y = Math.sin(t * 0.8) * 0.12;
      armL.rotation.x += Math.sin(t * 2.1 + 0.4) * 0.04;
      armR.rotation.x += Math.sin(t * 2.1) * 0.04;
    }

    if (clip === 'attack') {
      const track = findM2PoseTrack(id, 'attack');
      if (track) {
        this.applyPoseSample(evaluatePoseTrack(track, st));
      } else {
        const k = Math.min(1, st / 0.16);
        if (this.def.basic.type === 'melee') {
          torso.rotation.y = (1 - k) * 0.9 - 0.55 * k;
          armR.rotation.x = -2.1 + 2.9 * k;
          armR.rotation.z = -0.25;
          elbowR.rotation.x = -0.25;
          if (id === 'blade' || id === 'dash' || id === 'wolf') {
            armL.rotation.x = -1.3 + 1.1 * k;
            elbowL.rotation.x = -0.4;
          }
          if (st > 0.16) {
            const rec = Math.min(1, (st - 0.16) / 0.16);
            torso.rotation.y = -0.55 * (1 - rec);
            armR.rotation.x = 0.8 * (1 - rec) + this.baseWeaponX * rec;
          }
        } else {
          const rec = Math.max(0, 1 - st / 0.2);
          armR.rotation.x = this.baseWeaponX - 0.25 * rec;
          torso.rotation.x = -0.06 * rec;
          body.position.z = -0.12 * rec;
        }
      }
    } else if (clip === 'skill') {
      const skillKey: M2PoseClipKey = sid === 0 ? 'skill_q' : sid === 1 ? 'skill_e' : 'skill_r';
      const skillTrack = !a.spin && !a.charging ? findM2PoseTrack(id, skillKey) : null;
      if (skillTrack) {
        this.applyPoseSample(evaluatePoseTrack(skillTrack, st));
      } else if (a.spin) {
        this.spinAngle += dt * 26;
        torso.rotation.y = 0;
        body.rotation.y = this.spinAngle;
        armR.rotation.x = -1.55;
        armR.rotation.z = 0;
        armL.rotation.x = -1.55;
        armL.rotation.y = 0.3;
        torso.position.y += Math.sin(t * 30) * 0.04;
      } else if (a.charging) {
        torso.rotation.x = 0.14;
        armR.rotation.x = this.baseWeaponX;
        armL.rotation.x = -1.0;
        elbowR.rotation.x = 0.9;
      } else if ((id === 'tank' || id === 'anvil') && sid === 0) {
        // ground slam: raise both arms then slam
        const raise = st < 0.28 ? st / 0.28 : 1;
        const slam = st >= 0.28 ? Math.min(1, (st - 0.28) / 0.1) : 0;
        armR.rotation.x = -2.4 * raise + 2.7 * slam;
        armR.rotation.z = 0;
        armL.rotation.x = -2.0 * raise + 2.2 * slam;
        torso.rotation.x = -0.16 * raise + 0.3 * slam;
        torso.position.y = -0.12 * slam;
      } else if (id === 'anvil' && sid === 2) {
        // 定音落锤: both fists raised overhead for the leaping hammer slam
        const raise = Math.min(1, st / 0.3);
        armR.rotation.x = -2.6 * raise;
        armL.rotation.x = -2.3 * raise;
        torso.rotation.x = -0.2 * raise;
        torso.position.y += 0.12 * raise;
      } else if (id === 'dash' || id === 'wolf') {
        torso.rotation.x = 0.3;
        armL.rotation.x = -1.3;
        armR.rotation.x = -1.3;
        elbowL.rotation.x = -0.4;
        elbowR.rotation.x = -0.4;
        body.position.z = 0.15;
      } else {
        // generic cast: raise weapon arm
        const k = Math.min(1, st / 0.18);
        armR.rotation.x = this.baseWeaponX - 0.9 * k;
        armL.rotation.x = this.leftArmBaseX - 0.5 * k;
        torso.rotation.x = -0.08 * k;
      }
      if (id === 'tank' && sid >= 1) {
        armL.rotation.set(-1.35, 0.35, 0);
        elbowL.rotation.x = -1.2;
        torso.rotation.x = 0.1;
      }
    } else if (clip === 'dash') {
      const dashTrack = findM2PoseTrack(id, 'dash');
      if (dashTrack) {
        this.applyPoseSample(evaluatePoseTrack(dashTrack, st));
      } else {
        torso.rotation.x = 0.42;
        body.position.z = 0.2;
        torso.position.y = -0.1;
        armL.rotation.x = 1.0;
        const heavyDash = id === 'tank' || id === 'anvil';
        armR.rotation.x = heavyDash ? -0.5 : -0.2;
        if (heavyDash) elbowR.rotation.x = -0.55;
      }
      legL.rotation.x = 0.55;
      legR.rotation.x = -0.5;
    } else if (clip === 'hurt') {
      const hurtTrack = findM2PoseTrack(id, a.staggered ? 'staggered' : 'hurt');
      if (hurtTrack) {
        this.applyPoseSample(evaluatePoseTrack(hurtTrack, st));
      } else {
        const k = Math.max(0, 1 - st / 0.24);
        torso.rotation.x = -0.3 * k;
        torso.position.z = -0.16 * k;
        armL.rotation.x = 0.5 * k;
        armR.rotation.x = this.baseWeaponX - 0.4 * k;
      }
    } else if (clip === 'guard') {
      const parryTrack = a.parry ? findM2PoseTrack(id, 'parry') : null;
      if (parryTrack) {
        this.applyPoseSample(evaluatePoseTrack(parryTrack, st));
      } else {
        torso.rotation.x = 0.08;
        torso.position.y -= 0.08;
        if (id === 'tank') {
          armL.rotation.set(-1.3, 0.4, 0);
          elbowL.rotation.x = -1.25;
        } else {
          armL.rotation.x = -1.25;
          armR.rotation.x = -1.15;
          elbowL.rotation.x = -0.9;
          elbowR.rotation.x = -0.9;
        }
      }
    } else if (clip === 'dead') {
      const k = Math.min(1, st / 0.55);
      body.rotation.z = (id === 'tank' || id === 'anvil' ? 0.6 : 1.35) * k;
      body.position.y = -0.35 * k;
      torso.rotation.x = 0.2 * k;
      armL.rotation.x = 0.6 * k;
      armR.rotation.x = 0.6 * k;
    } else if (clip === 'jump') {
      const jumpTrack = findM2PoseTrack(id, 'jump');
      if (jumpTrack) {
        this.applyPoseSample(evaluatePoseTrack(jumpTrack, st), false);
      } else {
        torso.rotation.x = -0.1;
        body.position.y = 0.06;
        armL.rotation.x = -0.25;
        armR.rotation.x = this.baseWeaponX - 0.2;
        armL.rotation.z = 0.32;
        armR.rotation.z = -0.26;
      }
      legL.rotation.x = -0.55;
      legR.rotation.x = -0.2;
      shinL.rotation.x = 0.95;
      shinR.rotation.x = 0.6;
    } else if (clip === 'fall') {
      const fl = Math.sin(t * 14) * 0.04;
      if (a.hover) {
        // thruster hover: upright, legs dangling on a gentle sway
        torso.rotation.x = 0.03;
        body.position.y = 0.05 + Math.sin(t * 3.4) * 0.04;
        legL.rotation.x = -0.12 + fl;
        legR.rotation.x = -0.12 - fl;
        shinL.rotation.x = 0.3;
        shinR.rotation.x = 0.3;
        armL.rotation.z = 0.24;
        armR.rotation.z = -0.24;
        armL.rotation.x = -0.1;
        armR.rotation.x = this.baseWeaponX - 0.1;
      } else if (a.fastFall) {
        // fast fall: streamlined dive
        torso.rotation.x = 0.34;
        body.position.y = 0.04;
        legL.rotation.x = 0.12;
        legR.rotation.x = 0.24;
        shinL.rotation.x = 0.2;
        shinR.rotation.x = 0.16;
        armL.rotation.x = 0.9;
        armR.rotation.x = this.baseWeaponX + 0.8;
        armL.rotation.z = 0.2;
        armR.rotation.z = -0.2;
      } else {
        torso.rotation.x = 0.1 + fl;
        legL.rotation.x = -0.35;
        legR.rotation.x = 0.22;
        shinL.rotation.x = 0.7;
        shinR.rotation.x = 0.5;
        armL.rotation.z = 0.5;
        armR.rotation.z = -0.46;
        armL.rotation.x = -0.3;
        armR.rotation.x = this.baseWeaponX - 0.32;
      }
    } else if (clip === 'air_dash') {
      torso.rotation.x = 0.6;
      body.position.z = 0.26;
      body.position.y = 0.08;
      armL.rotation.x = 1.25;
      armR.rotation.x = -0.45;
      armL.rotation.z = 0.2;
      armR.rotation.z = -0.2;
      legL.rotation.x = 0.85;
      legR.rotation.x = -0.75;
      shinL.rotation.x = 0.35;
      shinR.rotation.x = 0.5;
    } else if (clip === 'landing') {
      // crouch absorbing the impact, recovering over the recovery window
      const landTrack = findM2PoseTrack(id, 'landing');
      if (landTrack) {
        this.applyPoseSample(evaluatePoseTrack(landTrack, st), false);
      } else {
        const rec0 = Math.max(0, 1 - st / 0.16);
        torso.position.y = -0.2 * rec0;
        torso.rotation.x = 0.2 * rec0;
        body.position.y = -0.05 * rec0;
      }
      const rec = Math.max(0, 1 - st / 0.16);
      legL.rotation.x = -0.45 * rec;
      legR.rotation.x = -0.45 * rec;
      shinL.rotation.x = 0.9 * rec;
      shinR.rotation.x = 0.9 * rec;
      armL.rotation.x = 0.3 * rec;
      armR.rotation.x = id === 'tank' ? -0.45 : this.baseWeaponX + 0.25 * rec;
    } else if (clip === 'launched') {
      // knocked airborne / hitstun: arched back, limbs flailing
      const fl = Math.sin(t * 22) * 0.08;
      torso.rotation.x = -0.6;
      body.rotation.x = -0.25;
      armL.rotation.x = -1.1 + fl;
      armR.rotation.x = this.baseWeaponX - 0.9 - fl;
      armL.rotation.z = 0.55;
      armR.rotation.z = -0.55;
      legL.rotation.x = -0.7;
      legR.rotation.x = 0.35;
      shinL.rotation.x = 0.55;
      shinR.rotation.x = 0.3;
    }
  }

  update(dt: number, a: RigAnim): void {
    if (this.encounterPose && a.clip !== 'dead' && a.clip !== 'launched') a = this.encounterPose;
    this.time += dt;
    const t = this.time;
    const D = this.dyn;
    const mats = this.mats;
    const id = this.id;
    const clip = a.clip;
    const st = a.stateT;
    const sid = a.castSkill ?? 0;
    const airClip = clip === 'jump' || clip === 'fall' || clip === 'air_dash' || clip === 'landing' || clip === 'launched';
    const moveTarget = clip === 'dash' ? 1 : a.moveAmt;
    if (this.motion) {
      this.motion.update(dt, a, this.group.rotation.y);
      this.walkPhase += dt * (5.0 + a.speed * 1.05);
    } else {
      this.updateFallbackPose(dt,a);
    }

    // ---------------- flash / ripple bookkeeping ----------------
    const flashIn = this.flashAmt;
    if (flashIn > this.flashPrev + 0.08 && flashIn > 0.3) this.rippleT = 0;
    this.flashAmt = Math.max(0, flashIn - dt * 7.5);
    const f = this.flashAmt;
    this.flashPrev = f;
    this.rippleT += dt;

    // ---------------- state factors for secondary motion / energy ----------------
    const dashLike = clip === 'dash' || clip === 'air_dash';
    const hover = clip === 'fall' && !!a.hover;
    const fastFall = clip === 'fall' && !!a.fastFall;
    const moveK = airClip || clip === 'attack' || clip === 'skill' ? 0 : Math.min(1, moveTarget);
    const dashK = dashLike ? 1 : 0;
    const deadK = clip === 'dead' ? Math.min(1, st / 0.55) : 0;
    const guardOn = !!a.guard || (clip === 'skill' && id === 'tank' && sid >= 1);

    // ---------------- secondary motion: skirts / tassets / tail plates ----------------
    for (const s of D.swings) {
      const stride = Math.sin(this.walkPhase + s.phase) * 0.62 * moveK;
      const breeze = Math.sin(t * 1.7 + s.phase * 1.3) * 0.3;
      const air = airClip
        ? (clip === 'jump' ? 0.35 : clip === 'landing' ? -0.5 : clip === 'air_dash' ? 0.7 : 0.55)
        : 0;
      const sw = stride + breeze + air;
      s.obj.rotation.x = s.bx + s.ax * s.amp * sw + s.flare * dashK + 0.4 * deadK;
      s.obj.rotation.z = s.bz + s.az * s.amp * sw * 0.6;
    }

    // ---------------- folding wings (dash) ----------------
    if (D.wings.length) {
      let fold: number;
      if (clip === 'dash' || clip === 'air_dash') fold = 1;
      else if (fastFall) fold = 0.95;
      else if (clip === 'dead') fold = 0.6;
      else if (clip === 'landing') fold = 0.45;
      else if (clip === 'jump') fold = 0.35;
      else if (hover) fold = 0.3;
      else if (clip === 'hurt') fold = 0.25;
      else if (clip === 'attack') fold = -0.42;
      else if (clip === 'skill') fold = -0.3;
      else if (clip === 'fall' || clip === 'launched') fold = -0.18;
      else fold = 0.22 * moveK;
      this.wingFold += (fold - this.wingFold) * Math.min(1, dt * (fold < this.wingFold ? 9 : 12));
      const fk = this.wingFold;
      for (const w of D.wings) {
        const sway = Math.sin(t * 1.35 + w.phase) * 0.05 + Math.sin(t * 2.3 + w.phase * 1.7) * 0.022;
        w.obj.rotation.x = w.bx + w.fx * fk;
        w.obj.rotation.y = w.by + w.fy * fk + sway * 0.35;
        w.obj.rotation.z = w.bz + w.fz * fk + sway;
      }
    }

    // ---------------- rotary cannon: barrel spin, recoil, belt sway ----------------
    if (D.gun) {
      let rec = 0;
      if (clip === 'attack') {
        const kk = Math.min(1, st / 0.3);
        rec = Math.sin(kk * Math.PI) * 0.07;
      }
      D.gun.group.position.z = D.gun.baseZ - rec;
      if (D.barrel) {
        const spin = clip === 'attack' ? 22 : clip === 'skill' ? 16 : 2.2;
        D.barrel.rotation.z += spin * dt;
      }
    }
    if (D.belt && this.beltDummy) {
      const belt = D.belt;
      const bm = belt.mesh;
      const tm = this.beltDummy;
      const firing = clip === 'attack';
      const amp = 0.03 + 0.05 * moveK + 0.06 * dashK + (firing ? 0.03 + 0.05 * Math.min(1, st / 0.3) : 0);
      const freq = firing ? 11 : 5.5;
      const base = belt.base;
      for (let i = 0; i < belt.n; i++) {
        const b = i * 6;
        const ph = t * freq + i * 0.55;
        tm.position.set(base[b], base[b + 1], base[b + 2]);
        tm.rotation.set(
          base[b + 3] + Math.sin(ph) * amp,
          base[b + 4] + Math.sin(ph * 0.7 + 1.3) * amp * 0.8,
          0,
        );
        tm.updateMatrix();
        bm.setMatrixAt(i, tm.matrix);
      }
      bm.instanceMatrix.needsUpdate = true;
    }

    // ---------------- shield rig (tank): raise / guard blend, ring shimmer, parry ripple ----------------
    if (D.shield) {
      const sh = D.shield;
      this.shieldBlend += ((guardOn ? 1 : 0) - this.shieldBlend) * Math.min(1, dt * 10);
      const g = this.shieldBlend;
      const gs = g * g * (3 - 2 * g);
      sh.group.rotation.x = sh.baseX + (sh.guardX - sh.baseX) * gs;
      sh.group.rotation.y = sh.baseY + (sh.guardY - sh.baseY) * gs;
      const r0 = sh.rings[0], r1 = sh.rings[1];
      r0.rotation.z = Math.sin(t * 0.9) * 0.04 + gs * 0.1;
      r1.rotation.z = -Math.sin(t * 1.2 + 0.6) * 0.06 - gs * 0.16;
      sh.core.scale.setScalar(1 + 0.04 * Math.sin(t * 3.1) + gs * 0.08 + this.energySm * 0.05);
      // expanding parry / parry-break ripple
      const rp = this.rippleT;
      const wm = sh.wave.material as THREE.MeshBasicMaterial;
      if (rp < 0.5) {
        const q = rp / 0.5;
        const sc = 0.8 + q * 2.4;
        sh.wave.visible = true;
        sh.wave.scale.set(sc, sc, 1);
        wm.opacity = (1 - q) * 0.52;
      } else if (gs > 0.05) {
        sh.wave.visible = true;
        const sc = 0.92 + 0.06 * Math.sin(t * 6) + gs * 0.1;
        sh.wave.scale.set(sc, sc, 1);
        wm.opacity = gs * (0.1 + 0.04 * Math.sin(t * 7));
      } else {
        sh.wave.visible = false;
        wm.opacity = 0;
      }
    }

    // ---------------- guard shield bubble ----------------
    this.bubble.visible = guardOn;
    this.bubbleWire.visible = guardOn;
    if (guardOn) {
      this.bubbleMat.opacity = 0.07 + 0.03 * Math.sin(t * 9);
      this.wireMat.opacity = 0.055 + 0.025 * Math.sin(t * 7);
    }

    // ---------------- thruster flames ----------------
    const pe = clip === 'dash' || clip === 'air_dash' ? 1.8
      : hover ? 1.55
      : clip === 'jump' || clip === 'fall' || clip === 'launched' ? 1.25
      : a.moveAmt > 0.3 ? 1.1
      : clip === 'attack' || clip === 'skill' ? 0.95
      : 0.55;
    for (const fl of D.flames) {
      const flick = 0.92 + 0.1 * Math.sin(t * 31 + fl.phase);
      const wsc = fl.w * (0.42 + 0.58 * pe);
      fl.obj.scale.set(wsc, wsc, fl.w * pe * flick);
    }
    this.fireMat.opacity = Math.min(0.72, 0.4 + 0.22 * pe + 0.05 * Math.sin(t * 30));

    // ---------------- energy emissive dynamics ----------------
    const clipBoost = clip === 'skill'
      ? (a.charging ? 0.55 + 0.45 * Math.min(1, st / 0.35) : 0.85)
      : clip === 'attack' ? 0.55 + 0.35 * Math.min(1, st / 0.12)
      : dashLike ? 0.55
      : clip === 'hurt' || clip === 'launched' ? 0.45
      : clip === 'jump' || clip === 'fall' ? 0.45
      : clip === 'guard' ? 0.3
      : clip === 'landing' ? 0.25
      : 0.1 * moveK;
    const flashBoost = Math.min(0.6, f * 1.45);
    const target = Math.max(clipBoost, this.energyBoost, this.overdrive ? 0.85 : 0, flashBoost);
    this.energySm += (target - this.energySm) * Math.min(1, dt * 10);
    const es = this.energySm;
    const pulse = 0.94 + 0.06 * Math.sin(t * (2.0 + 3.0 * es));
    const energies = mats.energies;
    for (let i = 0; i < energies.length; i++) {
      const e = energies[i];
      e.mat.emissiveIntensity = Math.min(4.0, (e.idle + (e.hot - e.idle) * es) * pulse * this.glowScale);
    }

    // ---------------- hit flash (v2.3.0: warm heat tint capped below full white so armor hue and silhouette stay readable) ----------------
    const hi = Math.max(0, Math.min(1, (f - 0.36) / 0.58));
    const hiS = hi * hi * (3 - 2 * hi);
    const flashW = hiS * 0.68;
    const flashMats = mats.flash;
    for (let i = 0; i < flashMats.length; i++) {
      flashMats[i].emissive.setRGB(1.0 * flashW, 0.72 * flashW, 0.5 * flashW);
    }
    mats.rim.uRimStrength.value = RIM_STRENGTH * this.rimScale + hiS * 0.2;

    // ---------------- team ring + height-aware contact shadow ----------------
    this.ringMat.opacity = 0.22 + 0.07 * Math.sin(t * 3) + Math.min(0.16, f * 0.22);
    const sp = heightShadowParams(this.bulk, this.worldY, this.contactY, clip === 'dead');
    this.shadowMesh.position.y = sp.localY;
    this.shadowMesh.scale.setScalar(sp.scale);
    this.shadowMat.opacity = sp.opacity;
  }

  dispose(): void {
    for (const m of this.ownMats) m.dispose();
    this.ownMats = [];
    if (this.dyn.belt) {
      this.dyn.belt.mesh.dispose();
      this.dyn.belt = undefined;
    }
    releaseRegalia(this.group);
    this.kit.frame?.skeleton.dispose();
    this.sentryGeometry?.forEach(g=>g.dispose());
    this.kit.outlines.length = 0;
    this.group.removeFromParent();
  }
}
