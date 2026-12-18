/**
 * MinionAffixes：杂兵 4 种协同词缀逻辑（S25）。
 * - shield_link：护盾链接（锚点存活时为附近队友提供 35% 减伤）
 * - suppressing_focus：掩护集火（有近战队友贴近目标时，远程队友装填/射速提升 +35%）
 * - blink_support：瞬步支援（重伤友方血量 < 45% 时触发冷却重置脱战瞬移）
 * - death_detonate：自爆遗言（死亡时在脚下产生延时高爆警告区）
 */
import type { Fighter } from '../battle';

export type MinionAffixId =
  | 'shield_link'
  | 'suppressing_focus'
  | 'blink_support'
  | 'death_detonate';

export interface DeathDetonateZone {
  x: number;
  z: number;
  radius: number;
  damage: number;
  fuseRemaining: number;
  detonated: boolean;
}

export interface MinionAffixUnit {
  actorIdx: number;
  affixes: MinionAffixId[];
  blinkCd: number;
  detonatedOnDeath: boolean;
}

export interface MinionAffixTickReport {
  linkedDamageMulByIdx: Record<number, number>;
  fireRateMulByIdx: Record<number, number>;
  blinkedActorIdxs: number[];
  detonationHits: Array<{ targetIdx: number; damage: number }>;
}

export class MinionAffixCoordinator {
  private readonly units = new Map<number, MinionAffixUnit>();
  readonly pendingDetonations: DeathDetonateZone[] = [];

  register(actorIdx: number, affixes: readonly MinionAffixId[]): void {
    this.units.set(actorIdx, {
      actorIdx,
      affixes: [...affixes],
      blinkCd: 0,
      detonatedOnDeath: false,
    });
  }

  getUnit(actorIdx: number): MinionAffixUnit | undefined {
    return this.units.get(actorIdx);
  }

  step(
    dt: number,
    allies: readonly Fighter[],
    players: readonly Fighter[],
  ): MinionAffixTickReport {
    const linkedDamageMulByIdx: Record<number, number> = {};
    const fireRateMulByIdx: Record<number, number> = {};
    const blinkedActorIdxs: number[] = [];
    const detonationHits: Array<{ targetIdx: number; damage: number }> = [];

    const aliveMinions = allies.filter((a) => a.alive && a.hp > 0);
    const alivePlayers = players.filter((p) => p.alive && p.hp > 0);

    // 1) Detect newly dead death_detonate minions
    for (const a of allies) {
      const unit = this.units.get(a.idx);
      if (!unit) continue;
      if (unit.blinkCd > 0) unit.blinkCd = Math.max(0, unit.blinkCd - dt);
      if (!a.alive && unit.affixes.includes('death_detonate') && !unit.detonatedOnDeath) {
        unit.detonatedOnDeath = true;
        this.pendingDetonations.push({
          x: a.x,
          z: a.z,
          radius: 3.6,
          damage: 28,
          fuseRemaining: 1.1,
          detonated: false,
        });
      }
    }

    // 2) shield_link: any alive shield_link holder shields allies within 7.5m (mul = 0.65)
    for (const linkHolder of aliveMinions) {
      const u = this.units.get(linkHolder.idx);
      if (!u?.affixes.includes('shield_link')) continue;
      for (const peer of aliveMinions) {
        if (peer.idx === linkHolder.idx) continue;
        if (Math.hypot(peer.x - linkHolder.x, peer.z - linkHolder.z) <= 7.5) {
          linkedDamageMulByIdx[peer.idx] = 0.65;
        }
      }
    }

    // 3) suppressing_focus: if any minion is engaging within 3.8m of a player, boost ranged suppressing_focus units
    const playerPinned = alivePlayers.some((p) =>
      aliveMinions.some((m) => Math.hypot(m.x - p.x, m.z - p.z) <= 3.8),
    );
    for (const m of aliveMinions) {
      const u = this.units.get(m.idx);
      if (u?.affixes.includes('suppressing_focus') && playerPinned) {
        fireRateMulByIdx[m.idx] = 1.35;
      }
    }

    // 4) blink_support: teleport low-HP ally (<45% HP) away from nearest threat once off CD
    for (const supporter of aliveMinions) {
      const u = this.units.get(supporter.idx);
      if (!u?.affixes.includes('blink_support') || u.blinkCd > 0) continue;
      const wounded = aliveMinions.find(
        (m) => m.idx !== supporter.idx && m.hp / Math.max(1, m.maxHp) < 0.45,
      );
      const nearestPlayer = alivePlayers[0];
      if (wounded && nearestPlayer) {
        const dx = wounded.x - nearestPlayer.x;
        const dz = wounded.z - nearestPlayer.z;
        const len = Math.hypot(dx, dz) || 1;
        wounded.x += (dx / len) * 5.2;
        wounded.z += (dz / len) * 5.2;
        u.blinkCd = 6.5;
        blinkedActorIdxs.push(wounded.idx);
      }
    }

    // 5) Advance pending death_detonate fuses
    for (const zone of this.pendingDetonations) {
      if (zone.detonated) continue;
      zone.fuseRemaining = Math.max(0, zone.fuseRemaining - dt);
      if (zone.fuseRemaining <= 0) {
        zone.detonated = true;
        for (const p of alivePlayers) {
          if (Math.hypot(p.x - zone.x, p.z - zone.z) <= zone.radius + p.radius) {
            p.hp = Math.max(0, p.hp - zone.damage);
            detonationHits.push({ targetIdx: p.idx, damage: zone.damage });
          }
        }
      }
    }

    return {
      linkedDamageMulByIdx,
      fireRateMulByIdx,
      blinkedActorIdxs,
      detonationHits,
    };
  }
}
