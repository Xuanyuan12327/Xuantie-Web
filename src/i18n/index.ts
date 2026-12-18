/**
 * i18n：简中 / 英语 / 日语三语本地化内核（S12）。
 * 所有新增动态界面一律通过 `t(key, vars)` 取词并订阅 `onLocaleChange`，严禁硬编码中文到 index.html。
 */
import zh from './locales/zh.json';
import en from './locales/en.json';
import ja from './locales/ja.json';

export type Locale = 'zh' | 'en' | 'ja';

type DictNode = string | { [k: string]: DictNode };

const LOCALES: Record<Locale, DictNode> = { zh, en, ja };

let currentLocale: Locale = 'zh';
const listeners = new Set<(loc: Locale) => void>();

export function getAvailableLocales(): readonly Locale[] {
  return ['zh', 'en', 'ja'];
}

export function getLocale(): Locale {
  return currentLocale;
}

export function setLocale(next: Locale): void {
  if (!LOCALES[next] || next === currentLocale) return;
  currentLocale = next;
  for (const cb of listeners) {
    try { cb(next); } catch { /* ignore listener errors */ }
  }
}

export function onLocaleChange(cb: (loc: Locale) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function lookup(dict: DictNode, key: string): string | null {
  const parts = key.split('.');
  let cur: DictNode | undefined = dict;
  for (const part of parts) {
    if (!cur || typeof cur === 'string') return null;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : null;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const raw = lookup(LOCALES[currentLocale], key) ?? lookup(LOCALES.zh, key) ?? key;
  if (!vars) return raw;
  return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}
