import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storage } from '../src/io/Storage';
import { createDemoGate } from '../src/platform/DemoConfig';
import { SteamworksClient } from '../src/platform/SteamworksClient';
import { CampaignController } from '../src/pve/CampaignController';
import { createRunEconomy, generateRunMap } from '../src/pve/RunMapGraph';
import {
  ACTIVE_RUN_STORE_KEY,
  clearActiveRunSnapshot,
  hasActiveRunSnapshot,
  loadActiveRunSnapshot,
  RUN_SNAPSHOT_SCHEMA,
  saveActiveRunSnapshot,
  type RunSnapshotPayload,
} from '../src/pve/RunSnapshot';

function makeSamplePayload(): RunSnapshotPayload {
  const graph = generateRunMap(20260401, 2);
  graph.currentAct = 2;
  graph.currentNodeId = 'a2_l1_0';
  const economy = createRunEconomy(1, 315);
  economy.players[0].cards.push({ id: 'b_iai_flash', tier: 2 });
  economy.players[0].relics.push('relic_parry_monocle');
  return {
    schema: RUN_SNAPSHOT_SCHEMA,
    savedAt: 1797600000000,
    playMode: 'campaign',
    mech: 'blade',
    coreId: 'core_striker',
    seed: 20260401,
    selectedHeatIds: ['hp_boss_vital'],
    graph,
    economy,
    hpRatio: 0.78,
    totalParries: 6,
    stepCount: 8,
    elapsedSec: 215,
    seenBossDialogues: ['zhenyue_remnant'],
  };
}

describe('M3-05 Mid-Run Autosave & Recovery', () => {
  beforeEach(() => {
    clearActiveRunSnapshot();
  });

  it('persists, validates checksum, and rejects corrupted or mismatched snapshots cleanly', () => {
    expect(hasActiveRunSnapshot()).toBe(false);
    const payload = makeSamplePayload();
    saveActiveRunSnapshot(payload);
    expect(hasActiveRunSnapshot()).toBe(true);

    const loaded = loadActiveRunSnapshot();
    expect(loaded).not.toBeNull();
    expect(loaded!.economy.players[0].shards).toBe(315);
    expect(loaded!.economy.players[0].cards[0]).toEqual({ id: 'b_iai_flash', tier: 2 });
    expect(loaded!.graph.currentAct).toBe(2);

    // Tamper checksum
    const raw = JSON.parse(storage.readRaw(ACTIVE_RUN_STORE_KEY)!) as { payload: RunSnapshotPayload; checksum: number };
    raw.checksum = (raw.checksum ^ 0x1234) >>> 0;
    storage.writeRaw(ACTIVE_RUN_STORE_KEY, JSON.stringify(raw));
    expect(loadActiveRunSnapshot()).toBeNull();
    expect(hasActiveRunSnapshot()).toBe(false);

    // Reject schema mismatch
    saveActiveRunSnapshot({ ...payload, schema: 999 });
    expect(loadActiveRunSnapshot()).toBeNull();
  });

  it('restores CampaignController state seamlessly when resuming a saved run', () => {
    const prevDoc = globalThis.document;
    const docObj: Record<string, unknown> = {};
    const doc = docObj as unknown as Document;
    const mk = () => {
      const el: Record<string, unknown> = {
        id: '',
        className: '',
        textContent: '',
        dataset: {} as Record<string, string>,
        children: [] as Record<string, unknown>[],
        ownerDocument: doc,
        classList: { toggle: () => {}, add: () => {}, remove: () => {} },
        addEventListener: () => {},
        appendChild: (c: Record<string, unknown>) => { (el.children as Record<string, unknown>[]).push(c); return c; },
        removeChild: (_c: Record<string, unknown>) => _c,
        append: () => {},
        replaceChildren: () => {},
        querySelector: () => null,
      };
      return el;
    };
    const root = mk();
    root.id = 'ui-root';
    Object.assign(docObj, {
      body: mk(),
      getElementById: (id: string) => (id === 'ui-root' ? root : null),
      createElement: () => mk(),
    });
    globalThis.document = doc;

    try {
      saveActiveRunSnapshot(makeSamplePayload());
      const ctrl = new CampaignController(
        {
          launchCampaignBattle: () => {},
          setBattlePaused: () => {},
          toast: () => {},
          onReturnToTitle: () => {},
          onProfileChanged: () => {},
        },
        createDemoGate(false),
        new SteamworksClient(),
      );
      expect(ctrl.canResumeSavedRun()).toBe(true);
      expect(ctrl.resumeSavedRun()).toBe(true);
      expect(ctrl.phase).toBe('map');
      expect(ctrl.graph.currentAct).toBe(2);
      expect(ctrl.economy.players[0].shards).toBe(315);
      expect(ctrl.economy.players[0].relics).toEqual(['relic_parry_monocle']);
      expect(ctrl.heat.riskLevel).toBe(2);
      expect(ctrl.seenBossDialogues.has('zhenyue_remnant')).toBe(true);
      ctrl.abortToIdle();
    } finally {
      globalThis.document = prevDoc;
    }
  });
});

afterEach(() => {
  clearActiveRunSnapshot();
});
