/**
 * BossStrikeResolver：Boss/精英招式空间命中判定与 VFX 触发解耦模块（M4-04）。
 * 从 Battle 拆分出的纯攻击几何体结算：区域圈 / 扇形近战 / 远程轨迹与锁定偏移角（lockedYaw）。
 */
import type { DamageResult, Fighter } from '../battle';
import type { BossMoveDef } from '../pve/boss/BossDefs';

export interface BossStrikeHost {
  enemiesOf(f: Fighter): Fighter[];
  emitRing(x: number, z: number, y: number, c: number, r0: number, r1: number, life: number): void;
  emitSlash(x: number, y: number, z: number, yaw: number, c: number, range: number, arc: number, life: number, pitch: number): void;
  applyDamage(
    target: Fighter,
    attackerIdx: number,
    amount: number,
    knock: number,
    dirX: number,
    dirZ: number,
    opts: { ignoreGuard?: boolean; parryable?: boolean },
  ): DamageResult;
}

export function resolveBossStrike(
  host: BossStrikeHost,
  boss: Fighter,
  move: BossMoveDef,
  dmgMul = 1,
  lockedYaw?: number,
): DamageResult[] {
  const results: DamageResult[] = [];
  if (!boss.alive) return results;
  const targets = host.enemiesOf(boss);
  if (targets.length === 0) return results;

  const lead = targets[0];
  boss.yaw = lockedYaw ?? Math.atan2(lead.x - boss.x, lead.z - boss.z);

  const fx = Math.sin(boss.yaw);
  const fz = Math.cos(boss.yaw);
  const halfCos = Math.cos(((move.arcDeg * Math.PI) / 180) * 0.5);
  const dmg = Math.max(1, Math.round(move.damage * dmgMul));

  if (move.kind === 'zone') {
    host.emitRing(boss.x, boss.z, boss.y + 0.08, 0xff4a3d, 0.6, move.radius, 0.35);
  } else {
    host.emitSlash(
      boss.x + fx * 1.4,
      boss.y + 1.2,
      boss.z + fz * 1.4,
      boss.yaw,
      move.kind === 'parryable' ? 0xf5f8ff : 0xff3d3d,
      move.range,
      move.arcDeg,
      0.24,
      0,
    );
  }

  for (const t of targets) {
    if (!t.alive) continue;
    const dx = t.x - boss.x;
    const dz = t.z - boss.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;

    if (move.kind === 'zone') {
      if (dist <= move.radius + t.radius && Math.abs(t.y - boss.y) <= 1.35) {
        results.push(host.applyDamage(t, boss.idx, dmg, 6.0, nx, nz, { ignoreGuard: false, parryable: false }));
      }
    } else {
      const dot = nx * fx + nz * fz;
      const closeFallback = lockedYaw === undefined ? dist < boss.radius + t.radius + 0.4 : dist < 0.65;
      const withinArc = move.arcDeg >= 359 || dot >= halfCos || closeFallback;
      if (dist <= move.range + t.radius && withinArc) {
        results.push(
          host.applyDamage(t, boss.idx, dmg, 6.5, nx, nz, {
            ignoreGuard: move.kind === 'unblockable',
            parryable: move.kind === 'parryable',
          }),
        );
      }
    }
  }
  return results;
}
