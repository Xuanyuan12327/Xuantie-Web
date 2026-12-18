/**
 * AttackTokenPool：1vN 群战公平攻击令牌池（M3-03）。
 * 限制同一时刻最多 `maxTokens`（默认 2）名杂兵同时发起主动攻击，
 * 其余单位外围游走牵制并在冷却后轮换，避免背面同时多段合击瞬秒玩家。
 */
export class AttackTokenPool {
  private readonly holders = new Map<number, number>(); // actorId -> expiresAtSec
  private readonly cooldowns = new Map<number, number>(); // actorId -> readyAtSec

  constructor(
    readonly maxTokens = 2,
    readonly holdSec = 1.6,
    readonly cooldownSec = 0.7,
  ) {}

  prune(aliveIds: ReadonlySet<number>, nowSec: number): void {
    for (const [id, exp] of this.holders) {
      if (!aliveIds.has(id) || nowSec >= exp) {
        this.holders.delete(id);
        if (aliveIds.has(id)) {
          this.cooldowns.set(id, nowSec + this.cooldownSec);
        }
      }
    }
    for (const [id, ready] of this.cooldowns) {
      if (!aliveIds.has(id) || nowSec >= ready) {
        this.cooldowns.delete(id);
      }
    }
  }

  hasToken(actorId: number, nowSec: number): boolean {
    const exp = this.holders.get(actorId);
    return exp !== undefined && nowSec < exp;
  }

  activeCount(nowSec: number): number {
    let n = 0;
    for (const exp of this.holders.values()) {
      if (nowSec < exp) n++;
    }
    return n;
  }

  requestToken(actorId: number, nowSec: number): boolean {
    if (this.hasToken(actorId, nowSec)) return true;
    // Purge any stale expired slots before checking capacity
    for (const [id, exp] of this.holders) {
      if (nowSec >= exp) {
        this.holders.delete(id);
        this.cooldowns.set(id, nowSec + this.cooldownSec);
      }
    }
    const readyAt = this.cooldowns.get(actorId);
    if (readyAt !== undefined && nowSec < readyAt) return false;
    if (this.holders.size >= this.maxTokens) return false;
    this.holders.set(actorId, nowSec + this.holdSec);
    return true;
  }

  releaseToken(actorId: number, nowSec: number): void {
    if (this.holders.delete(actorId)) {
      this.cooldowns.set(actorId, nowSec + this.cooldownSec);
    }
  }

  reset(): void {
    this.holders.clear();
    this.cooldowns.clear();
  }
}
