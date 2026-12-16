import { describe, it, expect } from 'vitest';
import {
  DEFAULT_RULE, normalizeRule, isDefaultRule, ruleLabel, encodeRuleCode, decodeRuleCode,
} from '../src/sim/Rules';

describe('Rules', () => {
  it('normalizeRule returns defaults for null/undefined', () => {
    expect(normalizeRule()).toEqual(DEFAULT_RULE);
    expect(normalizeRule(null)).toEqual(DEFAULT_RULE);
    expect(DEFAULT_RULE).toEqual({ dmgMul: 1, cdMul: 1, energyMul: 1, noHazard: false });
  });

  it('normalizeRule clamps multipliers and rejects non-finite values', () => {
    expect(normalizeRule({ dmgMul: 99, cdMul: 0.01, energyMul: -5 }).dmgMul).toBe(2);
    expect(normalizeRule({ cdMul: 99 }).cdMul).toBe(1.75);
    expect(normalizeRule({ energyMul: 0.01 }).energyMul).toBe(0.5);
    expect(normalizeRule({ dmgMul: Number.NaN }).dmgMul).toBe(1);
    expect(normalizeRule({ dmgMul: Infinity }).dmgMul).toBe(1);
    expect(normalizeRule({ noHazard: 1 as unknown as boolean }).noHazard).toBe(true);
  });

  it('isDefaultRule only true for exact defaults', () => {
    expect(isDefaultRule(DEFAULT_RULE)).toBe(true);
    expect(isDefaultRule({ ...DEFAULT_RULE, noHazard: true })).toBe(false);
    expect(isDefaultRule({ ...DEFAULT_RULE, dmgMul: 1.1 })).toBe(false);
  });

  it('ruleLabel formats non-default parts', () => {
    expect(ruleLabel(DEFAULT_RULE)).toBe('标准规则');
    const label = ruleLabel({ dmgMul: 1.5, cdMul: 1, energyMul: 2, noHazard: true });
    expect(label).toContain('伤害×1.5');
    expect(label).toContain('回能×2');
    expect(label).toContain('关闭机关');
    expect(label).not.toContain('冷却');
  });

  it('rule code round-trips through URL-safe base64', () => {
    const rule = { dmgMul: 1.25, cdMul: 1.5, energyMul: 0.75, noHazard: true };
    const code = encodeRuleCode(rule);
    expect(code.startsWith('VANTA-RULE-')).toBe(true);
    expect(/[+/=]/.test(code)).toBe(false);
    expect(decodeRuleCode(code)).toEqual(normalizeRule(rule));
  });

  it('rule code decoding rejects malformed input', () => {
    expect(decodeRuleCode('')).toBeNull();
    expect(decodeRuleCode('NOT-A-CODE')).toBeNull();
    expect(decodeRuleCode('VANTA-RULE-@@@')).toBeNull();
    const wrongVersion = 'VANTA-RULE-' + Buffer.from(JSON.stringify({ v: 2, d: 1, c: 1, e: 1, h: 0 })).toString('base64');
    expect(decodeRuleCode(wrongVersion)).toBeNull();
  });
});
