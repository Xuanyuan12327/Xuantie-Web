import type { Collider3D, Obstacle } from '../maps/shared/ArenaTypes';
import { BODY_HEIGHT, BODY_CENTER } from '../physics/VerticalMovement';

export type HitShape = 'sphere' | 'box' | 'capsule' | 'sector';

export interface HitVolume {
  center: { x: number; y: number; z: number };
  shape: HitShape;
  radius?: number;
  halfExtents?: { x: number; y: number; z: number };
  angleDeg?: number;
  direction?: { x: number; z: number };
}

export interface Hurtbox {
  x: number; y: number; z: number; radius: number; height: number;
}

export function makeHurtbox(x: number, y: number, z: number, radius: number, height = BODY_HEIGHT): Hurtbox {
  return { x, y, z, radius, height };
}

function segmentPointDistY(py: number, y0: number, y1: number): number {
  if (py < y0) return y0 - py;
  if (py > y1) return py - y1;
  return 0;
}

/** Generic volume vs upright hurt capsule. */
export function hitVolumeHits(vol: HitVolume, t: Hurtbox): boolean {
  const c = vol.center;
  const y0 = t.y, y1 = t.y + t.height;
  if (vol.shape === 'sphere' || vol.shape === 'capsule' || vol.shape === 'sector') {
    const r = vol.radius ?? 1;
    const dx = t.x - c.x, dz = t.z - c.z;
    const d = Math.hypot(dx, dz);
    if (vol.shape === 'sector') {
      const dir = vol.direction ?? { x: 0, z: 1 };
      if (d - t.radius > r) return false;
      const ang = Math.abs(angleDiff(Math.atan2(dx, dz) - Math.atan2(dir.x, dir.z)));
      const arc = vol.angleDeg ?? 360;
      if (arc < 350 && ang > (arc * Math.PI) / 360 + 0.12) return false;
      const halfH = vol.halfExtents?.y ?? 1.5;
      return c.y - halfH <= y1 && c.y + halfH >= y0;
    }
    if (d - t.radius > r) return false;
    const vd = segmentPointDistY(c.y, y0, y1);
    return vd <= r + (vol.halfExtents?.y ?? 0);
  }
  // box
  const he = vol.halfExtents ?? { x: 0.5, y: 0.5, z: 0.5 };
  const cx = Math.max(c.x - he.x, Math.min(c.x + he.x, t.x));
  const cz = Math.max(c.z - he.z, Math.min(c.z + he.z, t.z));
  if (Math.hypot(t.x - cx, t.z - cz) - t.radius > 0) return false;
  return c.y - he.y <= y1 && c.y + he.y >= y0;
}

/**
 * Height-aware melee sector: horizontal sector test plus a vertical reach derived from
 * range. Ground fighters cannot cut up to platforms 2.4+ high; airborne fighters trade
 * center-to-center reach for the vertical window.
 */
export function meleeHits(
  ax: number, ay: number, az: number, dirX: number, dirZ: number,
  range: number, arcDeg: number,
  tx: number, ty: number, tz: number, targetRadius: number,
  pitch = 0,
): boolean {
  // aim pitch: up raises the hit center, down lowers it and shortens horizontal reach
  // (flat/default pitch=0 keeps the original behavior bit-for-bit).
  const p = Math.max(-0.9, Math.min(0.9, pitch));
  const up = Math.max(0, p);
  const down = Math.max(0, -p);
  const effRange = range * (down > 0 ? Math.max(0.6, 1 - down * 0.6) : 1);
  const dx = tx - ax, dz = tz - az;
  const d = Math.hypot(dx, dz);
  if (d - targetRadius > effRange) return false;
  const yaw = Math.atan2(dirX, dirZ);
  const ang = Math.abs(angleDiff(Math.atan2(dx, dz) - yaw));
  if (arcDeg < 350 && ang > (arcDeg * Math.PI) / 360 + 0.12) return false;
  const halfV = 0.88 + range * 0.08;
  const cy = ay + BODY_CENTER + up * 2.4 - down * 2.0;
  return cy - halfV <= ty + BODY_HEIGHT && cy + halfV >= ty;
}

/**
 * Downward air-slam strike volume: a vertical capsule hanging below the attacker's feet
 * versus the target's upright hurt capsule. Used for the descent segment of an air slam.
 */
export function downwardMeleeHits(
  ax: number, ay: number, az: number,
  tx: number, ty: number, tz: number,
  targetRadius: number,
  reach: number,
  radius: number,
): boolean {
  const hd = Math.hypot(tx - ax, tz - az);
  const hGap = Math.max(0, hd - targetRadius);
  if (hGap > radius) return false;
  const segTop = ay + 0.35;
  const segBottom = ay - Math.max(0, reach);
  const tgtBottom = ty;
  const tgtTop = ty + BODY_HEIGHT;
  let vGap = 0;
  if (segBottom > tgtTop) vGap = segBottom - tgtTop;
  else if (segTop < tgtBottom) vGap = tgtBottom - segTop;
  return Math.hypot(hGap, vGap) <= radius;
}

/** Sphere blast (hammer slam, explosions in air or ground): reaches both ground and air. */
export function blastHits(
  cx: number, cy: number, cz: number, r: number,
  tx: number, ty: number, tz: number, targetRadius: number, height = BODY_HEIGHT,
): boolean {
  const dx = tx - cx, dz = tz - cz;
  const d = Math.hypot(dx, dz);
  if (d > r + targetRadius * 0.35) return false;
  const vd = segmentPointDistY(cy, ty, ty + height);
  return vd <= r * 0.85 + 0.35;
}

/** Ground-only AOE (telegraph discs on the floor): whiffs against targets above low air. */
export function groundAoeHits(
  cx: number, cz: number, r: number,
  tx: number, ty: number, tz: number, targetRadius: number, maxAirY = 1.05,
): boolean {
  if (ty > maxAirY) return false;
  const dx = tx - cx, dz = tz - cz;
  return Math.hypot(dx, dz) <= r + targetRadius * 0.3;
}

/** Segment vs cover test (2D obstacle boxes + solid colliders) for ranged LOS checks. */
export function segmentBlocked(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  obstacles: Obstacle[], platforms: Collider3D[],
): boolean {
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    const x = ax + (bx - ax) * k;
    const y = ay + (by - ay) * k;
    const z = az + (bz - az) * k;
    for (const o of obstacles) {
      if (!o.alive) continue;
      const oh = o.height ?? 2.2;
      if (y > oh) continue;
      if (Math.abs(x - o.x) <= o.hw && Math.abs(z - o.z) <= o.hd) return true;
    }
    for (const c of platforms) {
      if (c.type !== 'box' && c.type !== 'cylinder') continue;
      if (y > c.curY || y < c.curY - c.height) continue;
      if (Math.abs(x - c.curX) <= c.hw && Math.abs(z - c.curZ) <= c.hd) return true;
    }
  }
  return false;
}

export function angleDiff(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface TargetCapsule {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  height?: number;
}

/** Deterministic multi-target melee sector query, sorted by ascending target id. */
export function queryMeleeTargets(
  ax: number, ay: number, az: number, dirX: number, dirZ: number,
  range: number, arcDeg: number, targets: readonly TargetCapsule[], pitch = 0,
): number[] {
  const hits: number[] = [];
  for (const t of targets) {
    if (meleeHits(ax, ay, az, dirX, dirZ, range, arcDeg, t.x, t.y, t.z, t.radius, pitch)) {
      hits.push(t.id);
    }
  }
  hits.sort((a, b) => a - b);
  return hits;
}

/** Deterministic multi-target blast / ground AOE query, sorted by ascending target id. */
export function queryBlastTargets(
  cx: number, cy: number, cz: number, r: number,
  targets: readonly TargetCapsule[], groundLevel = false, maxAirY = 1.05,
): number[] {
  const hits: number[] = [];
  for (const t of targets) {
    const ok = groundLevel
      ? groundAoeHits(cx, cz, r, t.x, t.y, t.z, t.radius, maxAirY)
      : blastHits(cx, cy, cz, r, t.x, t.y, t.z, t.radius, t.height ?? BODY_HEIGHT);
    if (ok) hits.push(t.id);
  }
  hits.sort((a, b) => a - b);
  return hits;
}

/** Deterministic multi-target generic volume query, sorted by ascending target id. */
export function queryVolumeTargets(vol: HitVolume, targets: readonly TargetCapsule[]): number[] {
  const hits: number[] = [];
  for (const t of targets) {
    if (hitVolumeHits(vol, { x: t.x, y: t.y, z: t.z, radius: t.radius, height: t.height ?? BODY_HEIGHT })) {
      hits.push(t.id);
    }
  }
  hits.sort((a, b) => a - b);
  return hits;
}
