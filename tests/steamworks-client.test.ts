import { describe, expect, it } from 'vitest';
import { StorageService } from '../src/io/Storage';
import {
  IS_TEST_MQTT_DISABLED_IN_STEAM,
  STEAM_ACHIEVEMENTS,
  SteamworksClient,
} from '../src/platform/SteamworksClient';
import { buildLeaderboardSubmission } from '../src/pve/EndgameModes';

describe('S43 Steamworks SDK Integration (Cloud, 36 Achievements, Leaderboards, Lobby/P2P)', () => {
  it('dual-writes and hydrates saves via Steam Cloud Mirror without MQTT', () => {
    expect(IS_TEST_MQTT_DISABLED_IN_STEAM).toBe(true);
    expect(STEAM_ACHIEVEMENTS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(STEAM_ACHIEVEMENTS.map((a) => a.id)).size).toBe(STEAM_ACHIEVEMENTS.length);

    const backing = new Map<string, string>();
    const client = new SteamworksClient({
      cloudRead: (k) => backing.get(k) ?? null,
      cloudWrite: (k, v) => { backing.set(k, v); return true; },
      cloudDelete: (k) => backing.delete(k),
    });

    const stLocal = new StorageService(() => null);
    client.attachStorageCloudMirror(stLocal);
    stLocal.writeRaw('save_profile', '{"coins":320}');
    expect(backing.get('save_profile')).toBe('{"coins":320}');

    // Separate device with empty local cache hydrates from Steam Cloud
    const stOtherMachine = new StorageService(() => null);
    const client2 = new SteamworksClient({
      cloudRead: (k) => backing.get(k) ?? null,
    });
    client2.attachStorageCloudMirror(stOtherMachine);
    expect(stOtherMachine.readRaw('save_profile')).toBe('{"coins":320}');
  });

  it('unlocks achievements, rejects invalid leaderboard floor, and routes lobby/P2P packets', async () => {
    const client = new SteamworksClient();
    expect(await client.unlockAchievement('ACH_TRUE_FINALE')).toBe(true);
    expect(client.isAchievementUnlocked('ACH_TRUE_FINALE')).toBe(true);
    expect(await client.unlockAchievement('UNKNOWN_ACH')).toBe(false);

    const validSub = buildLeaderboardSubmission('boss_rush_v1', {
      mech: 'blade',
      risk: 6,
      clearMs: 310_000,
      hitsTaken: 2,
      parries: 11,
      bossesDefeated: 9,
      grade: 'S+',
      simHash: 12345,
    });
    expect(await client.uploadLeaderboard(validSub)).toBe(true);

    const invalidSub = buildLeaderboardSubmission('boss_rush_v1', {
      mech: 'blade',
      risk: 0,
      clearMs: 2_000,
      hitsTaken: 0,
      parries: 0,
      bossesDefeated: 9,
      grade: 'S+',
      simHash: 1,
    });
    expect(await client.uploadLeaderboard(invalidSub)).toBe(false);

    const lobby = await client.createCoopLobby(2);
    expect(lobby.ok).toBe(true);
    await client.sendP2P('peer_2', '{"tick":12}');
    const packets = await client.pollP2P();
    expect(packets).toEqual([{ from: 'peer_2', data: '{"tick":12}' }]);
  });
});
