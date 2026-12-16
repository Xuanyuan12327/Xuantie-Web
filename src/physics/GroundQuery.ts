import type { Collider3D, UpdraftDef } from '../maps/shared/ArenaTypes';
import { footprintOverlap, isOneWay, isSolid, colliderBottom } from './Collider3D';

export interface GroundHit {
  y: number;
  collider: Collider3D | null;
}

export const GROUND_EPS = 0.001;

/**
 * Highest walkable surface at or below `fromY + stepUp` under (x, z).
 * One-way platforms only count when approached from above (fromY >= top - 0.12),
 * unless the fighter is already riding them. `dropThrough` skips one-way tops.
 */
export function supportBelow(
  platforms: Collider3D[],
  x: number, z: number, fromY: number, radius: number,
  dropThrough = false, stepUp = 0.35,
): GroundHit {
  let bestY = 0;
  let best: Collider3D | null = null;
  for (const c of platforms) {
    if (!c.walkableTop) continue;
    if (!footprintOverlap(c, x, z, radius)) continue;
    const top = c.curY;
    if (top > fromY + stepUp) continue;
    if (isOneWay(c)) {
      if (dropThrough) continue;
      if (fromY < top - 0.14) continue;
    }
    if (top > bestY) { bestY = top; best = c; }
  }
  return { y: bestY, collider: best };
}

/** Surface directly under a fighter that is currently standing/grounded on it. */
export function currentGround(
  platforms: Collider3D[], x: number, z: number, radius: number, groundId: number,
): Collider3D | null {
  if (groundId < 0) return null;
  const c = platforms.find(p => p.id === groundId);
  if (!c) return null;
  return footprintOverlap(c, x, z, radius) ? c : null;
}

/** Highest surface top that a falling body crosses between prevY and nextY. */
export function landingSurface(
  platforms: Collider3D[],
  x: number, z: number, prevY: number, nextY: number, radius: number, dropThroughId: number,
): GroundHit {
  let bestY = 0;
  let best: Collider3D | null = null;
  for (const c of platforms) {
    if (!c.walkableTop) continue;
    if (c.id === dropThroughId) continue;
    if (!footprintOverlap(c, x, z, radius)) continue;
    const top = c.curY;
    // must have been above (or on) the top before this step and now be at/below it
    if (prevY < top - 0.06) continue;
    if (nextY > top) continue;
    if (top > bestY) { bestY = top; best = c; }
  }
  return { y: bestY, collider: best };
}

/** First solid platform ceiling hit while rising. Returns clamped Y or null. */
export function ceilingBlock(
  platforms: Collider3D[], x: number, z: number, prevY: number, nextY: number, bodyH: number, radius: number,
): number | null {
  let hit: number | null = null;
  for (const c of platforms) {
    if (!isSolid(c)) continue;
    if (!footprintOverlap(c, x, z, radius * 0.7)) continue;
    const bottom = colliderBottom(c);
    if (prevY + bodyH <= bottom + 0.05 && nextY + bodyH > bottom) {
      const y = bottom - bodyH;
      if (hit === null || y < hit) hit = y;
    }
  }
  return hit;
}

/** Push a body out of solid platform side walls (horizontal only). */
export function pushOutOfSolids(
  platforms: Collider3D[], x: number, z: number, y: number, radius: number, bodyH: number,
): [number, number] {
  for (const c of platforms) {
    if (!isSolid(c)) continue;
    const top = c.curY;
    const bottom = colliderBottom(c);
    // vertical overlap between fighter body [y+0.35, y+bodyH] and platform volume
    if (y + 0.35 >= top - 0.02) continue;
    if (y + bodyH <= bottom) continue;
    const cx = Math.max(c.curX - c.hw, Math.min(c.curX + c.hw, x));
    const cz = Math.max(c.curZ - c.hd, Math.min(c.curZ + c.hd, z));
    const dx = x - cx, dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        x += (dx / d) * push; z += (dz / d) * push;
      } else {
        const penL = x - (c.curX - c.hw), penR = (c.curX + c.hw) - x;
        const penT = z - (c.curZ - c.hd), penB = (c.curZ + c.hd) - z;
        const m = Math.min(penL, penR, penT, penB);
        if (m === penL) x = c.curX - c.hw - radius;
        else if (m === penR) x = c.curX + c.hw + radius;
        else if (m === penT) z = c.curZ - c.hd - radius;
        else z = c.curZ + c.hd + radius;
      }
    }
  }
  return [x, z];
}

/** Updraft covering (x, z) at height y. */
export function updraftAt(updrafts: UpdraftDef[], x: number, z: number, y: number): UpdraftDef | null {
  for (const u of updrafts) {
    if (y > u.height) continue;
    const dx = x - u.x, dz = z - u.z;
    if (dx * dx + dz * dz <= u.r * u.r) return u;
  }
  return null;
}

/** Ground height without one-way platforms (for projectile / AOE checks). */
export function topSurfaceAt(platforms: Collider3D[], x: number, z: number, fromY: number): number {
  const g = supportBelow(platforms, x, z, fromY, 0, true, 0.05);
  return g.y;
}
