import { describe, it, expect, beforeEach } from 'vitest';
import {
  defaultDraft, normalizeBestOf, sanitizeCustomMap, validateCustomMap, customMapRuleSummary,
  encodeCustomMap, decodeCustomMap, saveCustomMap, listCustomMaps, getCustomMap, deleteCustomMap,
  MAX_CUSTOM_MAPS, CUSTOM_MAP_KEY, CUSTOM_MAP_CODE_PREFIX,
} from '../src/editor/CustomMap';
import { storage } from '../src/io/Storage';

describe('CustomMap', () => {
  beforeEach(() => storage.removeRaw(CUSTOM_MAP_KEY));

  it('defaultDraft is structurally valid but warns about no custom modifiers', () => {
    const m = sanitizeCustomMap(defaultDraft(), 'map_default_1');
    const res = validateCustomMap(m);
    expect(res.ok).toBe(true);
    expect(res.warnings.join('|')).toContain('未设置任何自定义修饰');
  });

  it('normalizeBestOf only allows 1/3/5', () => {
    expect(normalizeBestOf(1)).toBe(1);
    expect(normalizeBestOf(3)).toBe(3);
    expect(normalizeBestOf(5)).toBe(5);
    expect(normalizeBestOf(2)).toBe(3);
    expect(normalizeBestOf('5')).toBe(3);
    expect(normalizeBestOf(undefined)).toBe(3);
  });

  it('sanitizeCustomMap clamps ranges, strips control chars and fixes bad ids', () => {
    const m = sanitizeCustomMap({
      id: 'BAD ID!', name: '  测试\n规则  ', base: 'cyber' as never,
      rule: { dmgMul: 99, cdMul: 0.1, energyMul: 1.5, noHazard: true },
      hpMul: 10, bestOf: 9, seed: 12.9, desc: 'desc\u0007',
    }, 'fixed_01');
    expect(m.id).toBe('fixed_01');
    expect(m.name).not.toContain('\n');
    expect(m.desc).not.toContain('\u0007');
    expect(m.rule.dmgMul).toBe(2);
    expect(m.rule.cdMul).toBe(0.5);
    expect(m.hpMul).toBe(3);
    expect(m.bestOf).toBe(3);
    expect(m.seed).toBe(12);
    const bad = sanitizeCustomMap({ base: 'nowhere' as never, hpMul: Number.NaN });
    expect(bad.base).toBe('lava');
    expect(bad.hpMul).toBe(1);
    expect(bad.id).toMatch(/^[a-z0-9]{4,24}$/);
  });

  it('validateCustomMap rejects empty names, bad hpMul and bad bestOf', () => {
    const base = sanitizeCustomMap({ rule: { dmgMul: 1.4, cdMul: 1, energyMul: 1, noHazard: false } }, 'map_ok_01');
    expect(validateCustomMap(base).ok).toBe(true);
    expect(validateCustomMap({ ...base, name: '' }).ok).toBe(false);
    expect(validateCustomMap({ ...base, name: 'x'.repeat(17) }).ok).toBe(false);
    expect(validateCustomMap({ ...base, desc: 'd'.repeat(61) }).ok).toBe(false);
    expect(validateCustomMap({ ...base, hpMul: 0.2 }).ok).toBe(false);
    expect(validateCustomMap({ ...base, bestOf: 2 as never }).ok).toBe(false);
    const lowDmg = validateCustomMap({ ...base, rule: { ...base.rule, dmgMul: 0.55 } });
    expect(lowDmg.ok).toBe(true);
    expect(lowDmg.warnings.length).toBeGreaterThan(0);
  });

  it('customMapRuleSummary describes modifiers', () => {
    const s = customMapRuleSummary({ rule: { dmgMul: 1.5, cdMul: 1, energyMul: 1, noHazard: true }, hpMul: 1.2, bestOf: 5 });
    expect(s).toContain('伤害×1.5');
    expect(s).toContain('关闭机关');
    expect(s).toContain('生命×1.2');
    expect(s).toContain('BO5');
    expect(customMapRuleSummary({ rule: { dmgMul: 1, cdMul: 1, energyMul: 1, noHazard: false }, hpMul: 1, bestOf: 1 })).toBe('标准规则 · 单局决胜');
  });

  it('encode/decode round-trips a custom map and preserves the id-independent payload', () => {
    const m = sanitizeCustomMap({
      name: '铁壁擂台', desc: '高血量 · 慢节奏', base: 'dojo',
      rule: { dmgMul: 1.25, cdMul: 1.5, energyMul: 0.75, noHazard: false },
      hpMul: 1.6, bestOf: 5, seed: 123456,
    }, 'map_roundtrip');
    const code = encodeCustomMap(m);
    expect(code.startsWith(CUSTOM_MAP_CODE_PREFIX)).toBe(true);
    expect(/[+/=]/.test(code)).toBe(false);
    const back = decodeCustomMap(code);
    expect(back).not.toBeNull();
    if (!back) return;
    expect(back.name).toBe(m.name);
    expect(back.desc).toBe(m.desc);
    expect(back.base).toBe(m.base);
    expect(back.rule).toEqual(m.rule);
    expect(back.hpMul).toBe(m.hpMul);
    expect(back.bestOf).toBe(m.bestOf);
    expect(back.seed).toBe(m.seed);
  });

  it('decodeCustomMap rejects malformed codes', () => {
    expect(decodeCustomMap('')).toBeNull();
    expect(decodeCustomMap('VCM0.abc')).toBeNull();
    expect(decodeCustomMap(CUSTOM_MAP_CODE_PREFIX + '@@@')).toBeNull();
    expect(decodeCustomMap(CUSTOM_MAP_CODE_PREFIX + 'A'.repeat(3000))).toBeNull();
    const wrongVersion = CUSTOM_MAP_CODE_PREFIX + Buffer.from(JSON.stringify({ v: 2, n: 'x', b: 'lava' })).toString('base64');
    expect(decodeCustomMap(wrongVersion)).toBeNull();
    const badBase = CUSTOM_MAP_CODE_PREFIX + Buffer.from(JSON.stringify({ v: 1, n: 'x', b: 'moon' })).toString('base64');
    expect(decodeCustomMap(badBase)).toBeNull();
  });

  it('save / list / get / delete persist through storage', () => {
    const a = sanitizeCustomMap({ name: '规则甲', rule: { dmgMul: 1.4, cdMul: 1, energyMul: 1, noHazard: false } }, 'map_save_01');
    const b = sanitizeCustomMap({ name: '规则乙', rule: { dmgMul: 1, cdMul: 1, energyMul: 1, noHazard: true } }, 'map_save_02');
    expect(saveCustomMap(a).ok).toBe(true);
    expect(saveCustomMap(b).ok).toBe(true);
    expect(listCustomMaps().map(m => m.id).sort()).toEqual(['map_save_01', 'map_save_02']);
    expect(getCustomMap('map_save_01')?.name).toBe('规则甲');
    expect(saveCustomMap(sanitizeCustomMap({ name: '' }, 'map_save_03')).ok).toBe(false);
    const updated = sanitizeCustomMap({ name: '规则甲改', rule: { dmgMul: 1.6, cdMul: 1, energyMul: 1, noHazard: false } }, 'map_save_01');
    expect(saveCustomMap(updated).ok).toBe(true);
    expect(listCustomMaps().length).toBe(2);
    expect(getCustomMap('map_save_01')?.name).toBe('规则甲改');
    deleteCustomMap('map_save_01');
    expect(getCustomMap('map_save_01')).toBeNull();
    expect(listCustomMaps().map(m => m.id)).toEqual(['map_save_02']);
  });

  it('enforces the maximum number of saved maps', () => {
    for (let i = 0; i < MAX_CUSTOM_MAPS; i++) {
      const m = sanitizeCustomMap({ name: `图${i}`, rule: { dmgMul: 1.5, cdMul: 1, energyMul: 1, noHazard: false } }, `map_limit_${String(i).padStart(2, '0')}`);
      expect(saveCustomMap(m).ok).toBe(true);
    }
    const extra = sanitizeCustomMap({ name: '超额', rule: { dmgMul: 1.5, cdMul: 1, energyMul: 1, noHazard: false } }, 'map_limit_overflow');
    const res = saveCustomMap(extra);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('最多保存');
  });
});
