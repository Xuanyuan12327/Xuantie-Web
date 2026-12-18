/**
 * UGC workshop ("自定义工坊"): custom rule sets played on the built-in arenas.
 * Full geometric map editing is not provided; a custom map = arena choice + rule modifiers
 * (damage / cooldown / energy / hazards / health multiplier / match length) + share code.
 */
import { MAP_ORDER, MAPS, type MapId } from '../config';
import { normalizeRule, isDefaultRule, ruleLabel, type BattleRule } from '../sim/Rules';
import { storage } from '../io/Storage';

export interface CustomMapData {
  v: 1;
  id: string;
  name: string;
  base: MapId;
  desc: string;
  rule: BattleRule;
  hpMul: number;
  bestOf: 1 | 3 | 5;
  seed: number;
  heatModifiers?: string[];
  challengeSeed?: number;
  updatedAt: number;
}

export interface CustomMapDraft {
  name: string;
  base: MapId;
  desc: string;
  rule: BattleRule;
  hpMul: number;
  bestOf: 1 | 3 | 5;
  seed: number;
  heatModifiers?: string[];
  challengeSeed?: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  checks: { id: string; label: string; ok: boolean; note: string }[];
}

export const MAX_CUSTOM_MAPS = 20;
export const CUSTOM_MAP_KEY = 'vanta3d_custom_maps_v1';
export const CUSTOM_MAP_CODE_PREFIX = 'VCM1.';
export const CUSTOM_MAX_BYTES = 1200;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function defaultDraft(): CustomMapDraft {
  return {
    name: '自定义规则',
    base: 'lava',
    desc: '',
    rule: { dmgMul: 1, cdMul: 1, energyMul: 1, noHazard: false },
    hpMul: 1,
    bestOf: 3,
    seed: 20260101,
  };
}

export function newCustomMapId(): string {
  return `c${Date.now().toString(36)}${Math.floor(Math.random() * 0xffff).toString(36)}`;
}

export function normalizeBestOf(v: unknown): 1 | 3 | 5 {
  return v === 1 || v === 3 || v === 5 ? v : 3;
}

/** Clean arbitrary input into a structurally valid map (range clamps applied). */
export function sanitizeCustomMap(d: Partial<CustomMapData> & Partial<CustomMapDraft>, id?: string): CustomMapData {
  const base: MapId = typeof d.base === 'string' && (MAP_ORDER as string[]).includes(d.base) ? d.base as MapId : 'lava';
  const hpMulRaw = typeof d.hpMul === 'number' && Number.isFinite(d.hpMul) ? d.hpMul : 1;
  const seedRaw = typeof d.seed === 'number' && Number.isFinite(d.seed) ? Math.floor(d.seed) : 20260101;
  const heatModifiers = Array.isArray(d.heatModifiers)
    ? d.heatModifiers.filter((m): m is string => typeof m === 'string').slice(0, 12)
    : undefined;
  const challengeSeed =
    typeof d.challengeSeed === 'number' && Number.isFinite(d.challengeSeed)
      ? (Math.floor(d.challengeSeed) >>> 0)
      : undefined;
  return {
    v: 1,
    id: id ?? (typeof d.id === 'string' && /^[a-z0-9]{4,24}$/.test(d.id) ? d.id : newCustomMapId()),
    name: typeof d.name === 'string' ? d.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16) : '自定义规则',
    base,
    desc: typeof d.desc === 'string' ? d.desc.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) : '',
    rule: normalizeRule(d.rule),
    hpMul: Math.round(clamp(hpMulRaw, 0.5, 3) * 100) / 100,
    bestOf: normalizeBestOf(d.bestOf),
    seed: seedRaw >>> 0,
    ...(heatModifiers && heatModifiers.length > 0 ? { heatModifiers } : {}),
    ...(challengeSeed !== undefined ? { challengeSeed } : {}),
    updatedAt: Date.now(),
  };
}

/**
 * Validation gate before saving / playing / importing:
 * bounds + spawn safety + reachability are guaranteed by the built-in arena (checked here as a
 * static precondition), rule ranges are checked, hazard toggle noted, payload size limited.
 */
export function validateCustomMap(data: CustomMapData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const checks: ValidationResult['checks'] = [];
  const push = (id: string, label: string, ok: boolean, note: string): void => {
    checks.push({ id, label, ok, note });
    if (!ok) errors.push(`${label}：${note}`);
  };

  const name = (data.name ?? '').trim();
  push('name', '名称', name.length >= 1 && name.length <= 16 && !/[\u0000-\u001f]/.test(name),
    name.length ? `${name.length}/16 字符` : '名称不能为空');
  const descLen = (data.desc ?? '').length;
  push('desc', '简介', descLen <= 60 && !/[\u0000-\u001f]/.test(data.desc ?? ''), descLen ? `${descLen}/60 字符` : '未填写（可留空）');

  const baseOk = (MAP_ORDER as string[]).includes(data.base);
  const baseName = baseOk ? MAPS[data.base as MapId].name : '未知';
  push('base', '战场', baseOk, baseOk ? `${baseName}（内置战场）` : '未知战场');
  // built-in arenas are pre-validated: all spawns inside bounds, collision volumes don't overlap spawns,
  // every platform / hazard is reachable by all mechs (jump + dash kits). We verify the precondition.
  push('spawn', '出生点 / 越界', baseOk, baseOk ? '使用内置战场出生点，均在边界内' : '缺少有效战场');
  push('reach', '可达性', baseOk, baseOk ? '全部高台与机关可经跳跃/冲刺到达' : '缺少有效战场');
  const HAZARD_MAPS: Record<MapId, boolean> = { lava: true, deepsea: true, cyber: true, dojo: true };
  const hazardReady = baseOk && HAZARD_MAPS[data.base as MapId];
  push('hazard', '机关周期', baseOk, data.rule.noHazard ? '已关闭机关（noHazard）' : hazardReady ? '机关随内置战场同步周期运行' : '该战场无周期机关');

  const r = normalizeRule(data.rule);
  const ruleOk = Number.isFinite(r.dmgMul) && Number.isFinite(r.cdMul) && Number.isFinite(r.energyMul);
  push('rule', '规则倍率', ruleOk,
    ruleOk ? `伤害×${r.dmgMul} · 冷却×${r.cdMul} · 回能×${r.energyMul}${r.noHazard ? ' · 机关关闭' : ''}` : '倍率非法');
  const hpOk = Number.isFinite(data.hpMul) && data.hpMul >= 0.5 && data.hpMul <= 3;
  push('hp', '生命倍率', hpOk, hpOk ? `×${data.hpMul.toFixed(2)}` : '需在 0.5 ~ 3.0 之间');
  const boOk = data.bestOf === 1 || data.bestOf === 3 || data.bestOf === 5;
  push('bo', '赛制', boOk, boOk ? (data.bestOf === 1 ? '单局决胜' : `BO${data.bestOf}`) : '仅支持 BO1 / BO3 / BO5');

  const size = new TextEncoder().encode(JSON.stringify(data)).length;
  push('size', '资源大小', size <= CUSTOM_MAX_BYTES, `${size}/${CUSTOM_MAX_BYTES} 字节`);
  // no script execution surface exists — rules are pure numeric data
  push('script', '脚本权限', true, '规则为纯数值数据，无脚本执行面');

  if (r.dmgMul <= 0.62) warnings.push('伤害倍率偏低，击倒时间会明显拉长');
  if (r.dmgMul >= 1.75 && r.cdMul <= 0.6) warnings.push('高伤害 + 短冷却，对局节奏会非常快');
  if (data.hpMul >= 2.4 && r.dmgMul <= 0.8) warnings.push('高生命 + 低伤害，可能出现长时间僵持');
  if (isDefaultRule(r) && data.hpMul === 1 && data.bestOf === 3) warnings.push('未设置任何自定义修饰（等同标准规则）');

  return { ok: errors.length === 0, errors, warnings, checks };
}

export function customMapRuleSummary(d: Pick<CustomMapData, 'rule' | 'hpMul' | 'bestOf'>): string {
  const parts: string[] = [ruleLabel(normalizeRule(d.rule))];
  if (d.hpMul !== 1) parts.push(`生命×${d.hpMul.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}`);
  parts.push(d.bestOf === 1 ? '单局决胜' : `BO${d.bestOf}`);
  return parts.join(' · ');
}

/** Compact shareable code: VCM1.<urlsafe-base64(JSON)> */
export function encodeCustomMap(data: CustomMapData): string {
  const n = sanitizeCustomMap(data, data.id);
  const payload: Record<string, unknown> = {
    v: 1, n: n.name, b: n.base, d: n.desc,
    r: [n.rule.dmgMul, n.rule.cdMul, n.rule.energyMul, n.rule.noHazard ? 1 : 0],
    h: n.hpMul, o: n.bestOf, s: n.seed,
  };
  if (n.heatModifiers && n.heatModifiers.length > 0) payload.hm = n.heatModifiers;
  if (n.challengeSeed !== undefined) payload.cs = n.challengeSeed;
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return CUSTOM_MAP_CODE_PREFIX + b64;
}

export function decodeCustomMap(code: string): CustomMapData | null {
  try {
    const s = code.trim();
    if (!s.startsWith(CUSTOM_MAP_CODE_PREFIX)) return null;
    if (s.length > 2048) return null;
    let b64 = s.slice(CUSTOM_MAP_CODE_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const json = decodeURIComponent(escape(atob(b64)));
    const o = JSON.parse(json) as {
      v?: number; n?: string; b?: string; d?: string;
      r?: [number, number, number, number]; h?: number; o?: number; s?: number;
      hm?: string[]; cs?: number;
    };
    if (!o || o.v !== 1) return null;
    if (typeof o.b !== 'string' || !(MAP_ORDER as string[]).includes(o.b)) return null;
    const r = Array.isArray(o.r) ? o.r : [1, 1, 1, 0];
    return sanitizeCustomMap({
      name: o.n, base: o.b as MapId, desc: o.d ?? '',
      rule: { dmgMul: r[0], cdMul: r[1], energyMul: r[2], noHazard: !!r[3] },
      hpMul: o.h, bestOf: normalizeBestOf(o.o), seed: o.s,
      heatModifiers: o.hm, challengeSeed: o.cs,
    });
  } catch {
    return null;
  }
}

// ---- local persistence ----

function readAll(): CustomMapData[] {
  try {
    const raw = storage.readRaw(CUSTOM_MAP_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const out: CustomMapData[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Partial<CustomMapData>;
      if (typeof o.id !== 'string' || typeof o.name !== 'string') continue;
      if (typeof o.base !== 'string' || !(MAP_ORDER as string[]).includes(o.base)) continue;
      out.push(sanitizeCustomMap(o, o.id));
    }
    return out.slice(0, MAX_CUSTOM_MAPS);
  } catch {
    return [];
  }
}

function writeAll(list: CustomMapData[]): boolean {
  return storage.writeRaw(CUSTOM_MAP_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM_MAPS)));
}

export function listCustomMaps(): CustomMapData[] {
  return readAll().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getCustomMap(id: string): CustomMapData | null {
  return readAll().find(m => m.id === id) ?? null;
}

/** Save (insert or overwrite by id). Returns false when the list is full or storage fails. */
export function saveCustomMap(data: CustomMapData): { ok: boolean; error?: string; map?: CustomMapData } {
  const clean = sanitizeCustomMap(data, data.id);
  const check = validateCustomMap(clean);
  if (!check.ok) return { ok: false, error: check.errors[0] ?? '校验未通过' };
  const list = readAll();
  const idx = list.findIndex(m => m.id === clean.id);
  if (idx >= 0) list[idx] = clean;
  else if (list.length >= MAX_CUSTOM_MAPS) return { ok: false, error: `最多保存 ${MAX_CUSTOM_MAPS} 张自定义规则` };
  else list.unshift(clean);
  if (!writeAll(list)) return { ok: false, error: '本地存储空间不足' };
  return { ok: true, map: clean };
}

export function deleteCustomMap(id: string): void {
  writeAll(readAll().filter(m => m.id !== id));
}
