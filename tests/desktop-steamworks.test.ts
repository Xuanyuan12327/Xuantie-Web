import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SteamworksClient, isCloudSyncAllowed } from '../src/platform/SteamworksClient';
import { ACTIVE_RUN_STORE_KEY } from '../src/pve/RunSnapshot';

const require = createRequire(import.meta.url);

describe('M4-02 Electron Bridge, Atomic Save & Scoped Steam Cloud', () => {
  it('excludes mid-run active snapshot from Steam Cloud while syncing permanent meta saves', () => {
    const writes: Array<[string, string]> = [];
    const client = new SteamworksClient({
      cloudRead: () => null,
      cloudWrite: (k, v) => {
        writes.push([k, v]);
        return true;
      },
      cloudDelete: () => true,
    });
    const mirror = client.createCloudMirror();

    expect(isCloudSyncAllowed(ACTIVE_RUN_STORE_KEY)).toBe(false);
    expect(isCloudSyncAllowed('vanta3d_meta_v1')).toBe(true);

    mirror.write(ACTIVE_RUN_STORE_KEY, '{"seed":123}');
    mirror.write('vanta3d_meta_v1', '{"coins":99}');

    expect(writes).toEqual([['vanta3d_meta_v1', '{"coins":99}']]);
    expect(mirror.read(ACTIVE_RUN_STORE_KEY)).toBeNull();
    expect(mirror.read('vanta3d_meta_v1')).toBe('{"coins":99}');
  });

  it('degrades steamworks-bridge gracefully without native SDK and performs crash-safe atomic writes', () => {
    const bridgeMod = require(path.resolve(process.cwd(), 'electron/steamworks-bridge.cjs')) as {
      createSteamworksBridge: (appId?: number) => {
        enableElectronOverlay: () => { ok: boolean };
        init: () => { ok: boolean; fallback?: string };
        runCallbacks: () => boolean;
        isSteamRunningOnSteamDeck: () => boolean;
        showGamepadTextInput: (desc: string, cur: string) => { available: boolean; submitted: boolean; text: string };
      };
      atomicWriteFile: (filePath: string, content: string) => boolean;
      readFileSafe: (filePath: string) => string | null;
    };

    const bridge = bridgeMod.createSteamworksBridge(480);
    const init = bridge.init();
    expect(typeof init.ok).toBe('boolean');
    expect(bridge.runCallbacks()).toBe(false);
    expect(bridge.isSteamRunningOnSteamDeck()).toBe(false);
    expect(bridge.showGamepadTextInput('Seed', '1234').text).toBe('1234');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xuantie-atomic-'));
    try {
      const target = path.join(tmpDir, 'nested', 'profile.json');
      expect(bridgeMod.atomicWriteFile(target, '{"v":1}')).toBe(true);
      expect(bridgeMod.atomicWriteFile(target, '{"v":2}')).toBe(true);
      expect(bridgeMod.readFileSafe(target)).toBe('{"v":2}');
      const leftovers = fs.readdirSync(path.join(tmpDir, 'nested')).filter((f) => f.endsWith('.tmp'));
      expect(leftovers).toHaveLength(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
