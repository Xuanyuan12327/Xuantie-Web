import type { Collider3D } from '../maps/shared/ArenaTypes';

/** Advance moving platforms to `time` (deterministic, fixed-step safe). */
export function updateMovingPlatforms(platforms: Collider3D[], time: number): void {
  for (const c of platforms) {
    c.prevX = c.curX; c.prevY = c.curY; c.prevZ = c.curZ;
    if (c.moving) {
      const m = c.moving;
      const k = Math.sin(((time + m.offset) / m.period) * Math.PI * 2);
      c.curX = c.x + m.ax * k;
      c.curZ = c.z + m.az * k;
      c.curY = c.y + m.ay * k;
    } else {
      c.curX = c.x; c.curY = c.y; c.curZ = c.z;
    }
    c.dx = c.curX - c.prevX;
    c.dy = c.curY - c.prevY;
    c.dz = c.curZ - c.prevZ;
    c.mesh.position.set(c.curX, c.curY, c.curZ);
  }
}

/** Reset runtime positions (arena creation). */
export function initPlatforms(platforms: Collider3D[], time: number): void {
  for (const c of platforms) {
    c.prevX = c.curX = c.x; c.prevY = c.curY = c.y; c.prevZ = c.curZ = c.z;
    c.dx = 0; c.dy = 0; c.dz = 0;
  }
  updateMovingPlatforms(platforms, time);
  for (const c of platforms) {
    c.prevX = c.curX; c.prevY = c.curY; c.prevZ = c.curZ;
    c.dx = 0; c.dy = 0; c.dz = 0;
  }
}

export function isSolid(c: Collider3D): boolean {
  return c.type === 'box' || c.type === 'cylinder';
}

export function isOneWay(c: Collider3D): boolean {
  return c.type === 'one_way' || c.type === 'top_surface';
}

/** Horizontal footprint test used for landing / support. */
export function footprintOverlap(c: Collider3D, x: number, z: number, radius: number): boolean {
  const m = radius * 0.45;
  return Math.abs(x - c.curX) <= c.hw + m && Math.abs(z - c.curZ) <= c.hd + m;
}

/** Horizontal footprint test for solid body blocking (slightly tighter). */
export function bodyOverlap(c: Collider3D, x: number, z: number, radius: number): boolean {
  return Math.abs(x - c.curX) <= c.hw + radius * 0.9 && Math.abs(z - c.curZ) <= c.hd + radius * 0.9;
}

export function colliderBottom(c: Collider3D): number {
  return c.curY - c.height;
}

export function colliderTop(c: Collider3D): number {
  return c.curY;
}
