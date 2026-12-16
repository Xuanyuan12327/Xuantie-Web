/** Custom room / UGC rule multipliers shared by online rooms, custom maps and the editor. */
export interface BattleRule {
  dmgMul: number;
  cdMul: number;
  energyMul: number;
  noHazard: boolean;
}

export const DEFAULT_RULE: BattleRule = { dmgMul: 1, cdMul: 1, energyMul: 1, noHazard: false };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function normalizeRule(r?: Partial<BattleRule> | null): BattleRule {
  if (!r) return { ...DEFAULT_RULE };
  const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    dmgMul: clamp(num(r.dmgMul, 1), 0.5, 2),
    cdMul: clamp(num(r.cdMul, 1), 0.5, 1.75),
    energyMul: clamp(num(r.energyMul, 1), 0.5, 2),
    noHazard: !!r.noHazard,
  };
}

export function isDefaultRule(r: BattleRule): boolean {
  return r.dmgMul === 1 && r.cdMul === 1 && r.energyMul === 1 && !r.noHazard;
}

export function ruleLabel(r: BattleRule): string {
  const parts: string[] = [];
  if (r.dmgMul !== 1) parts.push(`伤害×${r.dmgMul.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}`);
  if (r.cdMul !== 1) parts.push(`冷却×${r.cdMul.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}`);
  if (r.energyMul !== 1) parts.push(`回能×${r.energyMul.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}`);
  if (r.noHazard) parts.push('关闭机关');
  return parts.length ? parts.join(' · ') : '标准规则';
}

const RULE_PREFIX = 'VANTA-RULE-';

/** Compact shareable rule code (URL-safe base64). */
export function encodeRuleCode(r: BattleRule): string {
  const n = normalizeRule(r);
  const payload = JSON.stringify({ v: 1, d: n.dmgMul, c: n.cdMul, e: n.energyMul, h: n.noHazard ? 1 : 0 });
  const b64 = btoa(payload).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return RULE_PREFIX + b64;
}

export function decodeRuleCode(code: string): BattleRule | null {
  try {
    const s = code.trim();
    if (!s.startsWith(RULE_PREFIX)) return null;
    let b64 = s.slice(RULE_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const obj = JSON.parse(atob(b64)) as { v?: number; d?: number; c?: number; e?: number; h?: number };
    if (!obj || obj.v !== 1) return null;
    return normalizeRule({ dmgMul: obj.d, cdMul: obj.c, energyMul: obj.e, noHazard: !!obj.h });
  } catch {
    return null;
  }
}
