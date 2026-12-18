import type { DiffDef } from './config';
import type { HazardDef, ArenaRuntime } from './arena';
import { hazardCycle } from './arena';
import { emptyInput, type InputState } from './input';
import { MECH_MOBILITY, BODY_CENTER } from './physics/VerticalMovement';
import { Rng } from './sim/Rng';
import { SLAM_TUNING, type SlamMech } from './combat/CombatTuning';

export interface AIController {
  strafeDir: number;
  strafeT: number;
  dodgeCd: number;
  guardT: number;
  thinkT: number;
  skillCd: number;
  aggro: number;
  jumpCd: number;
  hoverT: number;
  routeT: number;
  /** Cooldown after committing to an air slam (prevents repeated jump/slam attempts). */
  slamCd: number;
  /** Consecutive whiffed slams (capped at 2) to stop the AI spamming dive attempts. */
  slamWhiffStreak: number;
  /** True while waiting for the outcome of the last slam commitment. */
  slamPending: boolean;
  /** Seeded RNG for every AI decision (replays stay deterministic). */
  rng: Rng;
}

const AI_DEFAULT_SEED = 0x51a7c0de;

export function createAI(rng?: Rng): AIController {
  const r = rng ?? new Rng(AI_DEFAULT_SEED);
  return {
    strafeDir: r.next() < 0.5 ? 1 : -1, strafeT: 1.5, dodgeCd: 0, guardT: 0, thinkT: 0, skillCd: 0.8,
    aggro: 0.5, jumpCd: 0, hoverT: 0, routeT: 0, slamCd: 0, slamWhiffStreak: 0, slamPending: false, rng: r,
  };
}

export interface AIFighterView {
  x: number; y: number; z: number; vy: number;
  grounded: boolean;
  hp: number; maxHp: number; energy: number;
  prop: number; maxProp: number;
  jumpCount: number; airDashCount: number; airHitstun: number; launchT: number;
  state: string; stateT: number; castSkill: number; castT: number; mech: string;
  skills: number[]; dashCd: number; alive: boolean; radius: number;
  guard: boolean;
  od: number; odT: number; odUsed: boolean; burstUsed: boolean;
  /** Optional slam/status telemetry supplied by Battle's Fighter view. */
  slowT?: number;
  attackMove?: number;
  diveHit?: boolean;
  actionHit?: boolean;
}

export interface AITargetView extends AIFighterView {
  vx: number; vz: number;
}

/** Horizontal lead time (seconds) used for AI air-slam prediction (0.10–0.20s band). */
export const AI_SLAM_LEAD = 0.15;

/** Predicts a target's horizontal position `t` seconds ahead (clamped to 0–0.20s). */
export function predictAhead(x: number, z: number, vx: number, vz: number, t: number): { x: number; z: number } {
  const k = Math.max(0, Math.min(0.2, Number.isFinite(t) ? t : 0));
  return { x: x + vx * k, z: z + vz * k };
}

export interface AISlamInput {
  mech: string;
  selfX: number; selfZ: number; selfY: number; selfVy: number;
  selfAirHitstun: number;
  selfGrounded?: boolean;
  foeX: number; foeZ: number; foeY: number; foeVx: number; foeVz: number;
  foeGrounded: boolean;
  foeSlowT?: number;
  foeCornered?: boolean;
  foeDodgeReady?: boolean;
  whiffStreak?: number;
  rngRoll?: number;
}

/**
 * Pure air-slam commitment check: starts only when the predicted (0.15s) target position plus
 * velocity uncertainty stays inside the effective slam radius. Tank additionally requires the
 * target to be slowed, cornered or out of dodge resources; cannon cannot slam.
 */
export function shouldAISlam(input: AISlamInput): boolean {
  if (input.mech === 'cannon' || input.selfGrounded === true) return false;
  const tuning = SLAM_TUNING[input.mech as SlamMech];
  if (!tuning) return false;
  if (input.selfAirHitstun > 0 || input.selfVy > 0.6) return false;
  if ((input.whiffStreak ?? 0) >= 2) return false;
  const above = input.selfY - input.foeY;
  if (above < 1.6 || above > 7.5) return false;
  const pred = predictAhead(input.foeX, input.foeZ, input.foeVx, input.foeVz, AI_SLAM_LEAD);
  const moveErr = Math.hypot(pred.x - input.foeX, pred.z - input.foeZ) * 0.5;
  const reachErr = Math.hypot(pred.x - input.selfX, pred.z - input.selfZ);
  if (moveErr >= tuning.radius) return false;
  if (reachErr + moveErr > tuning.radius * 1.05) return false;
  const roll = input.rngRoll ?? 1;
  if (input.mech === 'tank') {
    const hardToDodge = (input.foeSlowT ?? 0) > 0 || input.foeCornered === true || input.foeDodgeReady === false;
    return hardToDodge && roll < 0.55;
  }
  return roll < (input.mech === 'dash' ? 0.6 : 0.5);
}

function isNearBorder(arena: ArenaRuntime, x: number, z: number, radius: number): boolean {
  const b = arena.bounds;
  if (b.type === 'circle') return Math.hypot(x, z) > b.r - radius - 2.8;
  return Math.abs(x) > b.hw - radius - 2.2 || Math.abs(z) > b.hd - radius - 2.2;
}

function clampToArena(arena: ArenaRuntime, x: number, z: number, r: number): [number, number] {
  if (arena.bounds.type === 'circle') {
    const d = Math.hypot(x, z);
    const lim = arena.bounds.r - r - 0.3;
    if (d > lim) { x = (x / d) * lim; z = (z / d) * lim; }
  } else {
    const hw = arena.bounds.hw - r - 0.3, hd = arena.bounds.hd - r - 0.3;
    x = Math.max(-hw, Math.min(hw, x));
    z = Math.max(-hd, Math.min(hd, z));
  }
  return [x, z];
}

/**
 * Arena footprint scale relative to the calibration baseline (world units):
 * circle r=16 / rect 16.64x10.24 half extents. All steering margins, avoidance radii
 * and route-search distances are derived from this so the AI keeps working on larger
 * (or legacy smaller) battlefields without hard-coded sizes.
 */
function arenaScaleOf(arena: ArenaRuntime): number {
  const b = arena.bounds;
  if (b.type === 'circle') return Math.min(1.6, Math.max(0.8, b.r / 16));
  return Math.min(1.6, Math.max(0.8, (b.hw / 16.64 + b.hd / 10.24) * 0.5));
}

export function updateAI(
  self: AIFighterView,
  foe: AITargetView,
  hazards: HazardDef[],
  arena: ArenaRuntime,
  diff: DiffDef,
  mem: AIController,
  time: number,
  dt: number,
  aoes: { x: number; z: number; r: number; t: number; delay: number; owner: number; selfIdx?: number }[],
  supply?: { x: number; y: number; z: number; kind: string } | null,
): InputState {
  const inp = emptyInput();
  if (!self.alive || !foe.alive) return inp;
  const rng = mem.rng;

  // combo burst out of hitstun (once per round, costs 50 gauge) — more willing when hurt
  if ((self.state === 'hurt' || self.airHitstun > 0) && !self.burstUsed && self.od >= 50) {
    if ((self.hp < self.maxHp * 0.55 || rng.next() < 0.4) && rng.next() < dt * (5 + diff.react * 7)) {
      inp.overdrive = true;
      return inp;
    }
  }

  const dx = foe.x - self.x;
  const dz = foe.z - self.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const nx = dx / dist;
  const nz = dz / dist;

  // ---- aim with error (wobble) ----
  const s = arenaScaleOf(arena);
  const err = diff.aimErr * (0.35 + 0.65 * Math.min(1, dist / (8 * s))) * (0.6 + 0.4 * Math.sin(time * 1.3 + self.x));
  const px = -nz, pz = nx;
  inp.aimX = foe.x + px * err;
  inp.aimZ = foe.z + pz * err;
  inp.aimY = foe.y + BODY_CENTER + Math.sin(time * 1.7 + self.z) * diff.aimErr * 0.2;
  // lead slightly for cannon projectiles on higher difficulty
  if (self.mech === 'cannon') {
    const lead = Math.min(0.45, dist / (26 * s)) * (diff.aimErr < 1 ? 0.85 : 0.35);
    inp.aimX += foe.vx * lead;
    inp.aimZ += foe.vz * lead;
  }

  mem.strafeT -= dt;
  if (mem.strafeT <= 0) { mem.strafeT = 1.2 + rng.next() * 2.2; if (rng.next() < 0.65) mem.strafeDir *= -1; }
  mem.dodgeCd = Math.max(0, mem.dodgeCd - dt);
  mem.skillCd = Math.max(0, mem.skillCd - dt);
  mem.thinkT -= dt;
  mem.jumpCd = Math.max(0, mem.jumpCd - dt);
  mem.hoverT = Math.max(0, mem.hoverT - dt);
  mem.routeT = Math.max(0, mem.routeT - dt);
  mem.slamCd = Math.max(0, mem.slamCd - dt);

  // resolve the previous slam commitment: connecting resets the whiff streak, landing without
  // a hit (dive or shockwave) counts as a whiff so the AI stops repeating dive attempts.
  if (mem.slamPending) {
    if (self.state === 'attack' && self.attackMove === 2) {
      if (self.diveHit || self.actionHit) { mem.slamPending = false; mem.slamWhiffStreak = 0; }
    } else if (self.grounded) {
      mem.slamPending = false;
      mem.slamWhiffStreak = Math.min(2, mem.slamWhiffStreak + 1);
    }
  }

  const onFloor = self.y <= 1.1;
  const dyF = foe.y - self.y;
  const lowHp = self.hp / self.maxHp < 0.36;

  // ---- danger detection ----
  let dangerX = 0, dangerZ = 0, danger = 0;
  let evadeJump = false;
  for (const h of hazards) {
    if (h.kind === 'vent') {
      if (!onFloor) continue;
      const c = hazardCycle(h, time);
      if (c.state === 'idle') continue;
      const hd = Math.hypot(self.x - h.x, self.z - h.z);
      // recovery is harmless: only a gentle nudge out of the residual zone, no panic dash
      const pad = c.state === 'warn' ? 0.45 * s : c.state === 'active' ? 0.85 * s : 0.2 * s;
      const rr = h.r + self.radius + pad;
      if (hd < rr) {
        const base = c.state === 'active' ? 1.7 : c.state === 'warn' ? 0.9 : 0.28;
        const w = base * (1 - hd / rr) + (c.state === 'recovery' ? 0.1 : 0.4);
        const ax = hd > 0.05 ? (self.x - h.x) / hd : 1, az = hd > 0.05 ? (self.z - h.z) / hd : 0;
        dangerX += ax * w; dangerZ += az * w; danger = Math.max(danger, w);
      }
    } else if (h.kind === 'lava' || h.kind === 'leak') {
      if (!onFloor) continue;
      const m = 0.5 * s;
      const hw = h.hw + m, hd = h.hd + m;
      if (Math.abs(self.x - h.x) < hw && Math.abs(self.z - h.z) < hd) {
        // push toward nearest edge
        const ox = hw - Math.abs(self.x - h.x);
        const oz = hd - Math.abs(self.z - h.z);
        if (ox < oz) { dangerX += (self.x > h.x ? 1 : -1) * 1.2; }
        else { dangerZ += (self.z > h.z ? 1 : -1) * 1.2; }
        danger = Math.max(danger, 1.0);
      }
    } else if (h.kind === 'laser') {
      if (self.y > 1.6) continue;
      const c = hazardCycle(h, time);
      const near = Math.abs(self.x - h.x) < h.hw + 1.0 * s && Math.abs(self.z - h.z) < h.hd + self.radius + 0.9;
      if (near) {
        const dirZ = self.z >= h.z ? 1 : -1;
        if (c.state === 'active') {
          dangerZ += dirZ * 2.2;
          danger = Math.max(danger, 1.6);
        } else if (c.state === 'warn') {
          dangerZ += dirZ * 1.4;
          danger = Math.max(danger, 1.0);
        } else if (c.state === 'recovery' && Math.abs(self.z - h.z) < h.hd + self.radius + 0.2) {
          dangerZ += dirZ * 0.3;
          danger = Math.max(danger, 0.3);
        }
      }
    }
  }
  for (const a of aoes) {
    if (a.owner === 1) continue; // own AoE is safe
    const rem = a.delay - a.t;
    if (rem > 0.55 || rem < -0.05) continue;
    const d = Math.hypot(self.x - a.x, self.z - a.z);
    if (d < a.r + self.radius + 0.25) {
      const ax = d > 0.05 ? (self.x - a.x) / d : 1, az = d > 0.05 ? (self.z - a.z) / d : 0;
      const w = 2.4;
      dangerX += ax * w; dangerZ += az * w;
      danger = Math.max(danger, 1.8);
      if (rem < 0.24 && rem > 0 && self.grounded && self.y < 1.05) evadeJump = true;
    }
  }

  // ---- base steering ----
  let mx = 0, mz = 0;
  const ranged = self.mech === 'cannon' || self.mech === 'falcon';
  const pref = ranged ? (self.mech === 'falcon' ? 9.6 : 8.2) * s : (self.mech === 'tank' || self.mech === 'anvil') ? 2.5 : 2.4;
  const range = self.mech === 'falcon' ? 16 : self.mech === 'cannon' ? 15
    : (self.mech === 'tank' || self.mech === 'anvil') ? 2.75
    : self.mech === 'dash' ? 2.5 : self.mech === 'wolf' ? 2.6 : 2.9;
  if (danger > 0.55) {
    mx = dangerX; mz = dangerZ;
    const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    // slide along the hazard edge toward the foe so long hazards can't pin the AI in place
    const etx = -mz, etz = mx;
    const eside = etx * nx + etz * nz >= 0 ? 1 : -1;
    mx += nx * 0.42 + etx * eside * 0.55;
    mz += nz * 0.42 + etz * eside * 0.55;
    const l2 = Math.hypot(mx, mz) || 1; mx /= l2; mz /= l2;
    if (mem.dodgeCd <= 0 && rng.next() < diff.dodge * dt * 9) {
      inp.dash = true; mem.dodgeCd = 1.6;
      inp.aimX = self.x + mx * 6; inp.aimZ = self.z + mz * 6;
      inp.aimY = self.y + BODY_CENTER;
      return inp;
    }
  } else {
    let radial = 0;
    if (ranged) {
      if (dist > pref + 0.9) radial = 1;
      else if (dist < pref - 1.1) radial = -1;
    } else if (dist > range - 0.35) {
      radial = 1;
    } else if (dist < 0.9) {
      radial = -0.5;
    }
    const strafe = (0.55 + diff.aggression * 0.35) * mem.strafeDir;
    mx = nx * radial + px * strafe;
    mz = nz * radial + pz * strafe;
    // pull toward arena center when close to border
    const [clx, clz] = clampToArena(arena, self.x + mx * 1.5, self.z + mz * 1.5, self.radius);
    if (Math.hypot(clx - (self.x + mx * 1.5), clz - (self.z + mz * 1.5)) > 0.4) {
      mx = -self.x * 0.9 + px * 0.6 * mem.strafeDir;
      mz = -self.z * 0.9 + pz * 0.6 * mem.strafeDir;
    }
    // avoid obstacles & ground-blocking platforms: steer around if directly blocking (only near ground)
    const av = 1.6 * s;
    const avoidBox = (bx: number, bz: number, hw: number, hd: number): void => {
      const ox = self.x - bx, oz = self.z - bz;
      const nx2 = Math.max(-hw - self.radius, Math.min(hw + self.radius, ox));
      const nz2 = Math.max(-hd - self.radius, Math.min(hd + self.radius, oz));
      const ddx = ox - nx2, ddz = oz - nz2;
      const od = Math.hypot(ddx, ddz);
      if (od < av && od > 0.001) {
        const w = (av - od) / av;
        const ux = ddx / od, uz = ddz / od;
        const tx = -uz, tz = ux;
        const side = tx * nx + tz * nz >= 0 ? 1 : -1;
        mx += (ux * 0.8 + tx * side) * w * 1.5;
        mz += (uz * 0.8 + tz * side) * w * 1.5;
      }
    };
    for (const o of arena.obstacles) {
      if (!o.alive) continue;
      if (self.y > (o.height ?? 2.2) - 0.2) continue;
      avoidBox(o.x, o.z, o.hw, o.hd);
    }
    for (const p of arena.platforms) {
      if (p.type === 'one_way' || p.type === 'ramp') continue;
      // solid ledges that block ground walking (underside below body height) — walk around or the AI gets stuck
      if (self.y > p.y - 0.25 || p.y - p.height > 2.1) continue;
      avoidBox(p.curX, p.curZ, p.hw, p.hd);
    }
    // steer clear of updraft columns at ground level when the foe is not above (they'd lift the AI off its path)
    if (self.grounded && dyF <= 1.2) {
      for (const u of arena.updrafts) {
        const ux = self.x - u.x, uz = self.z - u.z;
        const ud = Math.hypot(ux, uz);
        const rr = u.r + 1.7 * s;
        if (ud < rr) {
          const w = (rr - ud) / rr;
          mx += (ud > 0.01 ? ux / ud : 1) * w * 4.0;
          mz += (ud > 0.01 ? uz / ud : 0) * w * 4.0;
        }
      }
    }
    // low-grade residual danger (recovery phase / glancing edge): slide out gently without a panic dash
    if (danger > 0.2) { mx += dangerX * 1.6; mz += dangerZ * 1.6; }
    const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    if (supply && danger < 0.35) {
      const sd = Math.hypot(supply.x - self.x, supply.z - self.z);
      const wantHeal = supply.kind === 'heal' && self.hp < self.maxHp * 0.65 && sd < 16 * s;
      const wantOther = sd < 10 * s && Math.abs(supply.y - self.y) < 3.6;
      if ((wantHeal || wantOther) && sd > 0.6) {
        const sx = (supply.x - self.x) / sd, sz = (supply.z - self.z) / sd;
        const w = wantHeal ? 0.72 : 0.45;
        mx = mx * (1 - w) + sx * w;
        mz = mz * (1 - w) + sz * w;
        const ml = Math.hypot(mx, mz) || 1;
        mx /= ml; mz /= ml;
      }
    }
  }
  inp.mx = mx; inp.mz = mz;

  // ---- vertical behaviours ----
  const mob = MECH_MOBILITY[self.mech as keyof typeof MECH_MOBILITY];
  const pressure = danger > 0.55;

  if (evadeJump && self.grounded && mem.jumpCd <= 0) {
    inp.jump = true; inp.jumpHeld = true; mem.jumpCd = 0.5;
  }

  if (self.grounded) {
    if (!pressure && dyF > 1.3 && dist < 12 * s) {
      // take a jump pad / updraft to reach the high ground (prefer routes that also close on the foe)
      let tx = 0, tz = 0, best = 1e9, found = false;
      for (const p of arena.jumpPads) {
        const d = Math.hypot(p.x - self.x, p.z - self.z);
        const score = d + Math.hypot(p.x - foe.x, p.z - foe.z) * 0.25;
        if (score < best) { best = score; tx = p.x; tz = p.z; found = true; }
      }
      for (const u of arena.updrafts) {
        const d = Math.hypot(u.x - self.x, u.z - self.z);
        const score = d + Math.hypot(u.x - foe.x, u.z - foe.z) * 0.25 + 0.8;
        if (score < best) { best = score; tx = u.x; tz = u.z; found = true; }
      }
      const onRoute = arena.jumpPads.some(p => Math.hypot(p.x - self.x, p.z - self.z) < p.r + 0.35)
        || arena.updrafts.some(u => Math.hypot(u.x - self.x, u.z - self.z) < u.r * 0.8);
      if (found && best < 11.5 * s && !onRoute) {
        const rl = Math.hypot(tx - self.x, tz - self.z) || 1;
        inp.mx = (tx - self.x) / rl; inp.mz = (tz - self.z) / rl;
      }
      if (mem.jumpCd <= 0 && dist < 6.5 && rng.next() < 3 * dt) {
        inp.jump = true; inp.jumpHeld = true; mem.jumpCd = 0.8;
      }
    } else if (!pressure) {
      const meleeStyle = self.mech !== 'cannon' && self.mech !== 'falcon';
      const wantsAir = meleeStyle && dist < (self.mech === 'tank' ? 3.1 : 3.5) && dyF > -0.6 && dyF < 2.4;
      if (wantsAir && mem.jumpCd <= 0 && rng.next() < diff.aggression * dt * (self.mech === 'tank' ? 0.8 : 1.7)) {
        inp.jump = true; inp.jumpHeld = true; mem.jumpCd = 0.85;
      }
      // cannon / falcon: pop a hover to dodge ground pressure / find angles
      if (ranged && mem.jumpCd <= 0 && self.prop > 55 && (lowHp || dist < 8) && rng.next() < dt * (lowHp ? 0.9 : 0.28)) {
        inp.jump = true; inp.jumpHeld = true; mem.hoverT = 0.7 + rng.next() * 0.5; mem.jumpCd = 1.5;
      }
    }
  } else if (mob) {
    const canAirJump = self.jumpCount >= 1 && self.jumpCount <= mob.airJumps && self.prop >= mob.airJumpCost && self.airHitstun <= 0;
    const canAirDash = self.airDashCount < mob.airDashes && self.prop >= mob.airDashCost && self.dashCd <= 0 && self.airHitstun <= 0;
    // keep rising / hover
    if (ranged && mem.hoverT > 0 && self.prop > 3 && self.airHitstun <= 0) {
      inp.jumpHeld = true;
    } else if (self.vy > 0.7 && self.airHitstun <= 0) {
      inp.jumpHeld = true;
    }
    // chase with an air jump when the foe is level or above
    if (canAirJump && self.jumpCount === 1 && mem.jumpCd <= 0 && dyF > -1.0 && dist < 5.4 && self.vy < 1.8 && rng.next() < 0.55) {
      inp.jump = true; inp.jumpHeld = true; mem.jumpCd = 0.4;
    }
    // air dash to close distance / dodge
    if (canAirDash && dist > 2.8 && dist < 10 && rng.next() < (0.22 + diff.aggression * 0.45) * dt * 4) {
      inp.mx = nx; inp.mz = nz;
      inp.dash = true;
      mem.jumpCd = Math.max(mem.jumpCd, 0.3);
    }
    // fast-fall onto a lower foe
    const aboveFoe = self.y - foe.y;
    if (aboveFoe > 1.7 && dist < 4.0 && self.vy < 1.0 && self.airHitstun <= 0) {
      // dash mech: air-dash escape / reposition after a slam connect
      if (self.mech === 'dash' && self.state === 'attack' && self.attackMove === 2 && self.diveHit === true && canAirDash) {
        inp.mx = -nx; inp.mz = -nz;
        inp.dash = true;
        return inp;
      }
      const slamActive = self.state === 'attack' && self.attackMove === 2;
      if (!slamActive) {
        inp.quickFall = true;
        // dive slam onto a grounded target: predict ahead, only commit inside the effective radius
        if (mem.slamCd <= 0 && aboveFoe > 1.6 && self.vy < 0.5 && foe.grounded && !ranged) {
          const pred = predictAhead(foe.x, foe.z, foe.vx, foe.vz, AI_SLAM_LEAD);
          const detail = self.mech === 'tank'
            ? {
                foeSlowT: foe.slowT ?? 0,
                foeCornered: isNearBorder(arena, foe.x, foe.z, foe.radius),
                foeDodgeReady: foe.dashCd <= 0.12,
              }
            : {};
          if (shouldAISlam({
            mech: self.mech,
            selfX: self.x, selfZ: self.z, selfY: self.y, selfVy: self.vy, selfAirHitstun: self.airHitstun,
            foeX: foe.x, foeZ: foe.z, foeY: foe.y, foeVx: foe.vx, foeVz: foe.vz, foeGrounded: foe.grounded,
            whiffStreak: mem.slamWhiffStreak,
            rngRoll: rng.next(),
            ...detail,
          })) {
            inp.aimX = pred.x; inp.aimZ = pred.z;
            inp.basic = true;
            inp.basicPress = true;
            mem.slamCd = 1.15;
            mem.slamPending = true;
            mem.jumpCd = Math.max(mem.jumpCd, 0.7);
          }
        }
      }
    }
  }

  // ---- basic attack ----
  const vertOk = ranged || Math.abs(dyF) < 2.35;
  let los = true;
  if (ranged) {
    for (const o of arena.obstacles) {
      if (!o.alive) continue;
      if (Math.max(self.y, foe.y) > (o.height ?? 2.2) - 0.25) continue;
      // rough segment-AABB check at 5 samples
      for (let i = 1; i <= 5; i++) {
        const k = i / 6;
        const sx = self.x + dx * k, sz = self.z + dz * k;
        if (Math.abs(sx - o.x) < o.hw + 0.25 && Math.abs(sz - o.z) < o.hd + 0.25) { los = false; break; }
      }
      if (!los) break;
    }
  }
  if (dist < range && vertOk && los) {
    if (self.mech === 'cannon' || danger < 0.55) inp.basic = true;
    inp.basicPress = true;
  }

  // ---- guard ----
  if (danger < 0.55 && self.grounded && self.energy > 22 && diff.react < 0.5) {
    const startGuard = self.guard ? true : rng.next() < diff.aggression * dt * 11;
    if ((foe.state === 'attack' && dist < 3.6 && Math.abs(dyF) < 2.2 && startGuard) || (lowHp && dist < 4.5 && !inp.basic && Math.abs(dyF) < 2.2 && (self.guard || rng.next() < dt * 5))) {
      inp.guard = true;
    }
  }

  // ---- grab / guard crush & overdrive ----
  if (self.od >= 100 && self.odT <= 0 && !self.odUsed && danger < 0.55) {
    const odRange = self.mech === 'cannon' ? 13 : 6.5;
    if (dist < odRange && rng.next() < dt * (2.5 + diff.react * 3)) inp.overdrive = true;
  }
  if (foe.guard && dist < 2.4 && Math.abs(dyF) < 1.6 && self.grounded && danger < 0.55 && rng.next() < dt * (1.6 + diff.react * 2.6)) {
    inp.interact = true;
  }

  // ---- skills ----
  if (mem.skillCd <= 0) {
    const rate = diff.skillRate;
    const canQ = self.skills[0] <= 0;
    const canE = self.skills[1] <= 0;
    const canR = self.skills[2] <= 0;
    const rnd = () => rng.next() < 0.7 * rate * dt * 6;
    const groundFoe = foe.y < 1.25;
    const level = Math.abs(dyF) < 2.2;
    let used = false;
    if (self.mech === 'blade') {
      if (canR && dist < 3.4 && level && (foe.hp < foe.maxHp * 0.6 || rnd())) { inp.r = true; used = true; }
      else if (canQ && dist > 2.4 && dist < 4.6 && level && rnd()) { inp.q = true; used = true; }
      else if (canE && dist > 3 && dist < 6.5 && level && rnd()) { inp.e = true; used = true; }
    } else if (self.mech === 'cannon') {
      if (canR && dist > 4 && dist < 12 && los && groundFoe && rnd()) { inp.r = true; used = true; }
      else if (canQ && dist > 4 && dist < 14 && los && rnd()) { inp.q = true; used = true; }
      else if (canE && dist > 3.5 && dist < 11 && groundFoe && rnd()) { inp.e = true; used = true; }
    } else if (self.mech === 'tank') {
      if (canR && dist < 5.5 && level && (self.hp < self.maxHp * 0.75 || rnd())) { inp.r = true; used = true; }
      else if (canE && (self.hp < self.maxHp * 0.65 || (foe.state !== 'idle' && dist < 4)) && level && rnd()) { inp.e = true; used = true; }
      else if (canQ && dist < 4.2 && level && groundFoe && rnd()) { inp.q = true; used = true; }
    } else if (self.mech === 'falcon') {
      if (canR && dist > 5 && dist < 18 && los && level && rnd()) { inp.r = true; used = true; }
      else if (canQ && dist > 5 && dist < 17 && los && level && rnd()) { inp.q = true; used = true; }
      else if (canE && (lowHp || dist < 5.5) && level && rnd()) { inp.e = true; used = true; }
    } else if (self.mech === 'anvil') {
      if (canR && dist < 4.6 && level && (self.hp < self.maxHp * 0.7 || rnd())) { inp.r = true; used = true; }
      else if (canQ && dist < 3.6 && level && rnd()) { inp.q = true; used = true; }
      else if (canE && dist > 1.4 && dist < 6.2 && level && rnd()) { inp.e = true; used = true; }
    } else if (self.mech === 'wolf') {
      if (canR && dist < 4.2 && level && (foe.hp < foe.maxHp * 0.7 || rnd())) { inp.r = true; used = true; }
      else if (canQ && dist > 1.1 && dist < 4.2 && level && rnd()) { inp.q = true; used = true; }
      else if (canE && dist < 3.2 && level && rnd()) { inp.e = true; used = true; }
    } else {
      if (canR && dist < 4.2 && rnd()) { inp.r = true; used = true; }
      else if (canQ && dist > 2.5 && dist < 6.8 && level && rnd()) { inp.q = true; used = true; }
      else if (canE && (lowHp || dist < 4) && level && groundFoe && rnd()) { inp.e = true; used = true; }
    }
    if (used) mem.skillCd = 0.85 / Math.max(0.4, rate);
  }

  return inp;
}
