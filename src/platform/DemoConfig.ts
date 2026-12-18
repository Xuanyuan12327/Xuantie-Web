/**
 * DemoConfig：Act 1 免费试玩 Demo 门禁与 1.0 正式版存档无损继承（S46）。
 * Demo 限制：
 *  - 开放初始 3 机（blade / cannon / tank），锁死 dash / falcon / anvil / wolf
 *  - 仅开放 Act 1（包含残影精英、镇岳·残剑与 Act 1 Boss Rush），严禁进入 Act 2–4
 *  - 仅开放 Risk 0–1
 *  - 开放 2 人联机共斗与简中/英/日三语
 *  - Demo 存档 JSON 可 100% 无损继承至 1.0 完整版
 */
import type { MechId } from '../config';
import { createDefaultArmoryProfile } from '../meta/ArmoryMeta';
import type { Profile } from '../meta/Store';

export const DEMO_ALLOWED_MECHS: readonly MechId[] = ['blade', 'cannon', 'tank'];
export const DEMO_MAX_ACT = 1;
export const DEMO_MAX_RISK = 1;

export interface DemoGate {
  isDemo: boolean;
  canPickMech(mech: MechId): boolean;
  canEnterAct(act: number): boolean;
  canSelectRisk(risk: number): boolean;
  canPlayCoop(): boolean;
  canPlayAct1BossRush(): boolean;
}

export function createDemoGate(isDemo: boolean): DemoGate {
  return {
    isDemo,
    canPickMech(mech: MechId): boolean {
      if (!isDemo) return true;
      return DEMO_ALLOWED_MECHS.includes(mech);
    },
    canEnterAct(act: number): boolean {
      if (!isDemo) return act >= 1 && act <= 4;
      return act >= 1 && act <= DEMO_MAX_ACT;
    },
    canSelectRisk(risk: number): boolean {
      if (!isDemo) return risk >= 0 && risk <= 6;
      return risk >= 0 && risk <= DEMO_MAX_RISK;
    },
    canPlayCoop(): boolean {
      return true;
    },
    canPlayAct1BossRush(): boolean {
      return true;
    },
  };
}

/** Validates and migrates a Demo profile JSON string into a full 1.0 Profile losslessly. */
export function migrateDemoSaveToFull(rawDemoJson: string): { ok: true; profile: Profile } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawDemoJson) as Partial<Profile>;
    if (!parsed || parsed.v !== 1 || typeof parsed.name !== 'string') {
      return { ok: false, error: 'Invalid save header' };
    }
    const profile: Profile = {
      ...(parsed as Profile),
      v: 1,
      premium: false,
      armory: parsed.armory ?? createDefaultArmoryProfile(),
    };
    return { ok: true, profile };
  } catch {
    return { ok: false, error: 'Corrupt save JSON' };
  }
}
