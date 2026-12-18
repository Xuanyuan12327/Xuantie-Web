// Compatibility facade: arena builders now live in src/maps/*
export { createArena, hazardCycle } from './maps/createArena';
export type { HazardKind, Obstacle, HazardDef, HazardCycle, ArenaRuntime, Collider3D, ColliderType, ColliderMaterial, JumpPadDef, UpdraftDef, ArenaExpandOptions, ArenaLayoutVariant } from './maps/createArena';
