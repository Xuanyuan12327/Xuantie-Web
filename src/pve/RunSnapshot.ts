/**
 * RunSnapshot：局内自动存档与断点续玩持久化（M3-05）。
 * 使用独立存储键 `xuantie_active_run_v1` 与 FNV-1a 校验和，
 * 避免刷新/闪退丢失整局构筑，同时在损坏或版本不匹配时安全降级清空。
 */
import type { MechId } from '../config';
import { storage } from '../io/Storage';
import type { RunEconomyState, RunMapGraph } from './RunMapGraph';

export const ACTIVE_RUN_STORE_KEY = 'xuantie_active_run_v1';
export const RUN_SNAPSHOT_SCHEMA = 1;

export interface RunSnapshotPayload {
  schema: number;
  savedAt: number;
  playMode: 'campaign' | 'daily';
  mech: MechId;
  coreId: string;
  seed: number;
  selectedHeatIds: string[];
  graph: RunMapGraph;
  economy: RunEconomyState;
  hpRatio: number;
  totalParries: number;
  stepCount: number;
  elapsedSec: number;
  seenBossDialogues: string[];
}

export interface StoredRunSnapshot {
  payload: RunSnapshotPayload;
  checksum: number;
}

export function computeSnapshotChecksum(payload: RunSnapshotPayload): number {
  const json = JSON.stringify(payload);
  let h = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function saveActiveRunSnapshot(payload: RunSnapshotPayload): void {
  const envelope: StoredRunSnapshot = {
    payload,
    checksum: computeSnapshotChecksum(payload),
  };
  storage.writeRaw(ACTIVE_RUN_STORE_KEY, JSON.stringify(envelope));
}

export function loadActiveRunSnapshot(): RunSnapshotPayload | null {
  const raw = storage.readRaw(ACTIVE_RUN_STORE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredRunSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.payload || typeof parsed.checksum !== 'number') {
      clearActiveRunSnapshot();
      return null;
    }
    const p = parsed.payload;
    if (
      p.schema !== RUN_SNAPSHOT_SCHEMA ||
      (p.playMode !== 'campaign' && p.playMode !== 'daily') ||
      !p.graph || !Array.isArray(p.graph.acts) || p.graph.acts.length !== 4 ||
      !p.economy || !Array.isArray(p.economy.players) || p.economy.players.length < 1
    ) {
      clearActiveRunSnapshot();
      return null;
    }
    if (computeSnapshotChecksum(p) !== (parsed.checksum >>> 0)) {
      clearActiveRunSnapshot();
      return null;
    }
    return p;
  } catch {
    clearActiveRunSnapshot();
    return null;
  }
}

export function hasActiveRunSnapshot(): boolean {
  return loadActiveRunSnapshot() !== null;
}

export function clearActiveRunSnapshot(): void {
  storage.removeRaw(ACTIVE_RUN_STORE_KEY);
}
