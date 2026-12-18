/**
 * 版本与确定性哈希：回放 / 联机协议兼容性判断的统一来源。
 * 改动模拟逻辑、规则、地图或机体数值时，必须递增对应版本号。
 */

export const APP_VERSION = '3.0.0-alpha.1';
export const SIM_VERSION = 4;
export const RULES_VERSION = 1;
export const MAPS_VERSION = 1;
export const MECHS_VERSION = 1;
export const REPLAY_PROTOCOL_VERSION = 3;
export const NET_PROTOCOL_VERSION = 4;
/** Curated replay frames are validated against the same run-length constraints. */
export const REPLAY_CHECKPOINT_INTERVAL = 600;

export const RULESET_SIGNATURE = `sim${SIM_VERSION}-rules${RULES_VERSION}-maps${MAPS_VERSION}-mechs${MECHS_VERSION}`;
export const BUILD_TAG = `${APP_VERSION}+${RULESET_SIGNATURE}`;

export interface VersionSet {
  build: string;
  sim: number;
  rules: number;
  maps: number;
  mechs: number;
  protocol: number;
}

export function currentReplayVersions(): VersionSet {
  return {
    build: BUILD_TAG,
    sim: SIM_VERSION,
    rules: RULES_VERSION,
    maps: MAPS_VERSION,
    mechs: MECHS_VERSION,
    protocol: REPLAY_PROTOCOL_VERSION,
  };
}

/** FNV-1a 32-bit string hash. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Incremental FNV-1a state hasher for fixed-point simulation snapshots. */
export class StateHasher {
  private h = 0x811c9dc5;

  int(v: number): this {
    this.h ^= v | 0;
    this.h = Math.imul(this.h, 0x01000193);
    return this;
  }

  num(v: number, scale = 1000): this {
    return this.int(Math.round(v * scale));
  }

  bool(b: boolean): this {
    return this.int(b ? 1 : 0);
  }

  str(s: string): this {
    for (let i = 0; i < s.length; i++) {
      this.h ^= s.charCodeAt(i);
      this.h = Math.imul(this.h, 0x01000193);
    }
    return this;
  }

  /** Hash a plain record of numeric fields deterministically (keys sorted). */
  fields(rec: Record<string, number>): this {
    const keys = Object.keys(rec).sort();
    for (const k of keys) {
      this.str(k);
      this.int(rec[k] | 0);
    }
    return this;
  }

  get value(): number {
    return this.h >>> 0;
  }
}
