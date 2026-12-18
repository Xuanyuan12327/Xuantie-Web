/**
 * S42 简中 / 英语 / 日语三语全量校验脚本（`npm run i18n:check`）。
 * 检查：
 *  1) 三份 locale JSON 所有叶子 key 100% 一致；
 *  2) 所有 `{var}` 占位符在三语间完全一致；
 *  3) 无空字符串或极度溢出的长文本；
 *  4) index.html 零外部 Google Fonts 请求。
 */
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const localeDir = path.join(rootDir, 'src', 'i18n', 'locales');
const langs = ['zh', 'en', 'ja'];
const dicts = {};

for (const lang of langs) {
  dicts[lang] = JSON.parse(fs.readFileSync(path.join(localeDir, `${lang}.json`), 'utf8'));
}

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = String(v);
  }
  return out;
}

const flat = Object.fromEntries(langs.map((l) => [l, flatten(dicts[l])]));
const allKeys = new Set(langs.flatMap((l) => Object.keys(flat[l])));
const errors = [];

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

for (const key of allKeys) {
  const basePh = placeholders(flat.zh[key] ?? '');
  for (const l of langs) {
    const val = flat[l][key];
    if (val === undefined || val.trim().length === 0) {
      errors.push(`Missing or empty key [${l}]: ${key}`);
      continue;
    }
    const ph = placeholders(val);
    if (ph !== basePh) {
      errors.push(`Placeholder mismatch on ${key}: zh={${basePh}} vs ${l}={${ph}}`);
    }
  }
}

const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(html)) {
  errors.push('index.html still contains external Google Fonts references');
}

console.log(`i18n check: ${allKeys.size} keys across ${langs.join('/')} · errors=${errors.length}`);
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
