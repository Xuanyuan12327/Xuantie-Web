import * as THREE from 'three';
import type { MapDef, MapId } from '../../config';
export type HazardKind = 'vent' | 'lava' | 'leak' | 'laser' | 'pad' | 'node';

export interface Obstacle {
  id: number;
  x: number; z: number; hw: number; hd: number;
  hp: number; maxHp: number;
  breakable: boolean;
  alive: boolean;
  mesh: THREE.Object3D;
  baseY: number;
  /** vertical extent (top surface height) used for airborne pass-over and projectile cover. */
  height?: number;
  /** lazily attached damage-state visuals (crack overlays + warning badge), driven by battle. */
  dmgFx?: {
    sideMats: THREE.MeshBasicMaterial[];
    warnMat?: THREE.SpriteMaterial;
    warn?: THREE.Sprite;
    stage: number;
  };
}

export interface HazardDef {
  id: number;
  kind: HazardKind;
  x: number; z: number;
  r: number;
  hw: number; hd: number;
  period: number;
  offset: number;
  label: string;
  // attached visual handles
  v?: Record<string, THREE.Object3D | THREE.Material | THREE.Light | THREE.BufferGeometry>;
}

export interface HazardCycle {
  /** idle=间歇蓄势, warn=预警, active=生效, recovery=余波渐熄（不再造成伤害，视觉渐弱） */
  state: 'idle' | 'warn' | 'active' | 'recovery';
  /** 0→1 within warn / active, 1→0 within recovery, 0 while idle */
  k: number;
  phase: number;
}

/** 四态时长（秒）。相位仍从 offset=0 起算：warn → active → recovery → idle。 */
export const HAZARD_TIMING = {
  vent: { warn: 1.2, act: 1.0, rec: 0.6 },
  laser: { warn: 0.7, act: 1.3, rec: 0.5 },
} as const;

export function hazardCycle(h: HazardDef, time: number): HazardCycle {
  if (h.kind === 'lava' || h.kind === 'leak' || h.kind === 'pad' || h.kind === 'node') {
    return { state: 'active', k: 1, phase: 0 };
  }
  const tim = h.kind === 'vent' ? HAZARD_TIMING.vent : HAZARD_TIMING.laser;
  const p = (((time + h.offset) % h.period) + h.period) % h.period;
  if (p < tim.warn) return { state: 'warn', k: p / tim.warn, phase: p };
  if (p < tim.warn + tim.act) return { state: 'active', k: (p - tim.warn) / tim.act, phase: p };
  if (p < tim.warn + tim.act + tim.rec) {
    return { state: 'recovery', k: 1 - (p - tim.warn - tim.act) / tim.rec, phase: p };
  }
  return { state: 'idle', k: 0, phase: p };
}

/** 3D walkable collider. `y` is the top surface height; box volumes extend down by `height`. */
export type ColliderType = 'box' | 'top_surface' | 'one_way' | 'ramp' | 'cylinder';
export type ColliderMaterial = 'metal' | 'rock' | 'wood' | 'energy';

export interface Collider3D {
  id: number;
  type: ColliderType;
  material: ColliderMaterial;
  /** base (rest) position of the top surface centre */
  x: number; y: number; z: number;
  hw: number; hd: number;
  /** thickness of the box body (extends downward from y) */
  height: number;
  walkableTop: boolean;
  blocksProjectiles: boolean;
  /** runtime current position (moving platforms) */
  curX: number; curY: number; curZ: number;
  prevX: number; prevY: number; prevZ: number;
  /** per-step delta applied to riders */
  dx: number; dy: number; dz: number;
  moving?: { ax: number; az: number; ay: number; period: number; offset: number };
  mesh: THREE.Object3D;
}

export interface JumpPadDef {
  id: number;
  x: number; z: number; y: number;
  r: number;
  power: number; // vertical launch speed
  dirX: number; dirZ: number;
  hspeed: number; // horizontal launch speed along dir
  cooldown: number;
  mesh: THREE.Object3D;
  glowMat?: THREE.MeshBasicMaterial;
  ring?: THREE.Mesh;
  kick: number; // visual pulse timer
}

export interface UpdraftDef {
  id: number;
  x: number; z: number;
  r: number;
  forceY: number;
  maxRise: number;
  height: number;
  mesh: THREE.Object3D;
  mats?: THREE.MeshBasicMaterial[];
  rings?: THREE.Mesh[];
  /** ground-flow chevrons that slide inward along the floor */
  arrows?: THREE.Object3D[];
}

export interface ArenaRuntime {
  mapId: MapId;
  def: MapDef;
  group: THREE.Group;
  bounds: { type: 'circle'; r: number } | { type: 'rect'; hw: number; hd: number };
  obstacles: Obstacle[];
  hazards: HazardDef[];
  spawns: [{ x: number; z: number }, { x: number; z: number }];
  platforms: Collider3D[];
  jumpPads: JumpPadDef[];
  updrafts: UpdraftDef[];
  update(time: number, dt: number): void;
  dispose(): void;
  environment?: import('../../art/types').ArenaEnvironment;
}

/** Base map output before the shared vertical kit is layered on top. */
export type ArenaBase = Omit<ArenaRuntime, 'platforms' | 'jumpPads' | 'updrafts'>;
