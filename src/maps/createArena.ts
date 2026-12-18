import { MAPS, type MapId } from '../config';
import type { ArenaBase, ArenaRuntime } from './shared/ArenaTypes';
import { buildLava } from './lava/LavaArena';
import { buildDeepsea } from './deepsea/DeepseaArena';
import { buildCyber } from './cyber/CyberArena';
import { buildDojo } from './dojo/DojoArena';
import { expandArena, ARENA_SCALE, type ArenaExpandOptions, type ArenaLayoutVariant } from './shared/VerticalKit';

export type { HazardKind, Obstacle, HazardDef, HazardCycle, ArenaRuntime, Collider3D, ColliderType, ColliderMaterial, JumpPadDef, UpdraftDef } from './shared/ArenaTypes';
export type { ArenaExpandOptions, ArenaLayoutVariant };
export { hazardCycle } from './shared/ArenaTypes';

function buildBase(mapId: MapId): ArenaBase {
  const def = MAPS[mapId];
  if (mapId === 'lava') return buildLava(def);
  if (mapId === 'deepsea') return buildDeepsea(def);
  if (mapId === 'dojo') return buildDojo(def);
  return buildCyber(def);
}

export function createArena(mapId: MapId, opts?: ArenaExpandOptions): ArenaRuntime {
  return expandArena(buildBase(mapId), ARENA_SCALE[mapId], opts);
}
