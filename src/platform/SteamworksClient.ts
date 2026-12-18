/**
 * SteamworksClient：1.0 全量 Steamworks SDK 封装（S43）。
 * - Steam Cloud 双写/恢复 StorageService
 * - 36 项 Steam 成就表与触发状态缓存
 * - Boss Rush / Daily Seed Leaderboard 榜单上传（含 validateLeaderboardFloor 防物理下限作弊）
 * - Steam Lobby + SDR / WebRTC 信令桥接（正式环境屏蔽测试 MQTT）
 */
import type { CloudMirror, StorageService } from '../io/Storage';
import type { LeaderboardSubmission } from '../pve/EndgameModes';

export const IS_TEST_MQTT_DISABLED_IN_STEAM = true;

export interface SteamAchievementDef {
  id: string;
  name: string;
  category: 'campaign' | 'combat' | 'coop' | 'endgame' | 'collection';
}

export const STEAM_ACHIEVEMENTS: readonly SteamAchievementDef[] = [
  { id: 'ACH_FIRST_PARRY', name: '白金一瞬', category: 'combat' },
  { id: 'ACH_PARRY_25', name: '钢铁宗师', category: 'combat' },
  { id: 'ACH_PARRY_100', name: '听风辩刃', category: 'combat' },
  { id: 'ACH_ACT1_CLEAR', name: '山门试剑过关', category: 'campaign' },
  { id: 'ACH_ACT2_CLEAR', name: '深渊破浪', category: 'campaign' },
  { id: 'ACH_ACT3_CLEAR', name: '灵枢破夜', category: 'campaign' },
  { id: 'ACH_ACT4_CLEAR', name: '太虚熔火凯旋', category: 'campaign' },
  { id: 'ACH_TRUE_FINALE', name: '原初玄铁终焉', category: 'endgame' },
  { id: 'ACH_KILL_ZHENYUE', name: '残剑折锋', category: 'campaign' },
  { id: 'ACH_KILL_YUANTONG', name: '渊瞳闭目', category: 'campaign' },
  { id: 'ACH_KILL_LINGSHU', name: '幻影归无', category: 'campaign' },
  { id: 'ACH_KILL_TAIXU', name: '巨像熄炉', category: 'campaign' },
  { id: 'ACH_KILL_ELITE_7', name: '七机残影终结者', category: 'collection' },
  { id: 'ACH_CLEAR_BLADE', name: '赤刃传承', category: 'collection' },
  { id: 'ACH_CLEAR_CANNON', name: '雷炮轰鸣', category: 'collection' },
  { id: 'ACH_CLEAR_TANK', name: '不动铁壁', category: 'collection' },
  { id: 'ACH_CLEAR_DASH', name: '疾影无双', category: 'collection' },
  { id: 'ACH_CLEAR_FALCON', name: '制空猎隼', category: 'collection' },
  { id: 'ACH_CLEAR_ANVIL', name: '千锤炽砧', category: 'collection' },
  { id: 'ACH_CLEAR_WOLF', name: '荒狼独行', category: 'collection' },
  { id: 'ACH_UNLOCK_ALL_MECHS', name: '七机齐聚', category: 'collection' },
  { id: 'ACH_RISK_1', name: '初入天劫', category: 'endgame' },
  { id: 'ACH_RISK_3', name: '三重天劫', category: 'endgame' },
  { id: 'ACH_RISK_6', name: '六道劫灭', category: 'endgame' },
  { id: 'ACH_BOSS_RUSH_CLEAR', name: '九关连破', category: 'endgame' },
  { id: 'ACH_BOSS_RUSH_S', name: '百炼 S 级', category: 'endgame' },
  { id: 'ACH_BOSS_RUSH_SPLUS', name: '绝代 S+ 宗师', category: 'endgame' },
  { id: 'ACH_DAILY_SEED', name: '星穹每日试炼', category: 'endgame' },
  { id: 'ACH_COOP_CLEAR', name: '并肩克敌', category: 'coop' },
  { id: 'ACH_COOP_REVIVE_5', name: '生死与共', category: 'coop' },
  { id: 'ACH_BUILD_MK3', name: '超频 Mk.III', category: 'combat' },
  { id: 'ACH_AIR_COMBO_10', name: '浮空连斩', category: 'combat' },
  { id: 'ACH_NO_HIT_BOSS', name: '零伤无垢', category: 'combat' },
  { id: 'ACH_RELIC_COLLECTOR', name: '古物行商', category: 'collection' },
  { id: 'ACH_TALENT_MAXED', name: '万全整备', category: 'collection' },
  { id: 'ACH_CODEX_100', name: '七机档案全解', category: 'collection' },
];

export interface DesktopSteamApi {
  cloudRead(name: string): Promise<string | null> | string | null;
  cloudWrite(name: string, content: string): Promise<boolean> | boolean;
  cloudDelete(name: string): Promise<boolean> | boolean;
  activateAchievement(id: string): Promise<boolean> | boolean;
  isAchievementActivated(id: string): Promise<boolean> | boolean;
  uploadLeaderboardScore(board: string, score: number, details: number[]): Promise<boolean> | boolean;
  downloadLeaderboardScores(board: string, count: number): Promise<unknown[]> | unknown[];
  createLobby(maxMembers: number): Promise<{ ok: boolean; lobbyId?: string }> | { ok: boolean; lobbyId?: string };
  inviteFriendToLobby(lobbyId: string): Promise<boolean> | boolean;
  sendP2P(steamId: string, payload: string): Promise<boolean> | boolean;
  pollP2P(): Promise<Array<{ from: string; data: string }>> | Array<{ from: string; data: string }>;
  showGamepadTextInput?(
    description: string,
    existingText: string,
  ): Promise<{ available: boolean; submitted: boolean; text: string }>;
  isSteamRunningOnSteamDeck?(): Promise<boolean> | boolean;
}

/** Mid-run snapshots stay local-only so offline Steam Deck play cannot clash with PC Steam Cloud. */
export const CLOUD_EXCLUDED_KEYS = new Set<string>(['xuantie_active_run_v1']);

export function isCloudSyncAllowed(key: string): boolean {
  return !CLOUD_EXCLUDED_KEYS.has(key);
}

export class SteamworksClient {
  private readonly cloudCache = new Map<string, string>();
  private readonly unlockedAchievements = new Set<string>();
  private readonly p2pInbox: Array<{ from: string; data: string }> = [];

  constructor(private readonly nativeBridge?: Partial<DesktopSteamApi>) {}

  createCloudMirror(): CloudMirror {
    return {
      read: (key: string) => {
        if (!isCloudSyncAllowed(key)) return null;
        if (this.cloudCache.has(key)) return this.cloudCache.get(key) ?? null;
        const r = this.nativeBridge?.cloudRead?.(key);
        return typeof r === 'string' ? r : null;
      },
      write: (key: string, value: string) => {
        if (!isCloudSyncAllowed(key)) return;
        this.cloudCache.set(key, value);
        void this.nativeBridge?.cloudWrite?.(key, value);
      },
      remove: (key: string) => {
        if (!isCloudSyncAllowed(key)) return;
        this.cloudCache.delete(key);
        void this.nativeBridge?.cloudDelete?.(key);
      },
    };
  }

  attachStorageCloudMirror(storageSvc: StorageService): void {
    storageSvc.setCloudMirror(this.createCloudMirror());
  }

  async unlockAchievement(id: string): Promise<boolean> {
    if (!STEAM_ACHIEVEMENTS.some((a) => a.id === id)) return false;
    this.unlockedAchievements.add(id);
    if (this.nativeBridge?.activateAchievement) {
      return Boolean(await this.nativeBridge.activateAchievement(id));
    }
    return true;
  }

  isAchievementUnlocked(id: string): boolean {
    return this.unlockedAchievements.has(id);
  }

  async uploadLeaderboard(sub: LeaderboardSubmission): Promise<boolean> {
    if (!sub.validFloor) return false;
    if (this.nativeBridge?.uploadLeaderboardScore) {
      return Boolean(await this.nativeBridge.uploadLeaderboardScore(sub.boardId, sub.score, [...sub.details]));
    }
    return true;
  }

  async createCoopLobby(maxMembers = 2): Promise<{ ok: boolean; lobbyId: string }> {
    if (this.nativeBridge?.createLobby) {
      const res = await this.nativeBridge.createLobby(maxMembers);
      return { ok: res.ok, lobbyId: res.lobbyId ?? 'steam_lobby_mock' };
    }
    return { ok: true, lobbyId: 'steam_lobby_mock' };
  }

  async sendP2P(peerId: string, payload: string): Promise<boolean> {
    if (this.nativeBridge?.sendP2P) {
      return Boolean(await this.nativeBridge.sendP2P(peerId, payload));
    }
    this.p2pInbox.push({ from: peerId, data: payload });
    return true;
  }

  async pollP2P(): Promise<Array<{ from: string; data: string }>> {
    if (this.nativeBridge?.pollP2P) {
      return await this.nativeBridge.pollP2P();
    }
    const items = this.p2pInbox.splice(0, this.p2pInbox.length);
    return items;
  }
}
