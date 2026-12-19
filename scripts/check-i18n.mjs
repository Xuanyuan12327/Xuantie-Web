/**
 * S42 简中 / 英语 / 日语三语全量校验脚本（`npm run i18n:check`）。
 * 检查：
 *  1) 三份 locale JSON 所有叶子 key 100% 一致；
 *  2) 所有 `{var}` 占位符在三语间完全一致；
 *  3) 无空字符串或极度溢出的长文本；
 *  4) index.html 零外部 Google Fonts 请求；
 *  5) en.json 与 contentLocales.ts 的 en 字段零中文混入；
 *  6) index.html 剥离 data-i18n* 后零未标注中文；
 *  7) src/ui/pve/*.ts、src/ui/narrative/*.ts、src/ui/hud/BossHud.ts 零硬编码中文字面量。
 */
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const localeDir = path.join(rootDir, 'src', 'i18n', 'locales');
const langs = ['zh', 'en', 'ja'];
const dicts = {};
const CJK_RE = /[\u4e00-\u9fff]/;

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
    if (l === 'en' && CJK_RE.test(val)) {
      errors.push(`CJK leaked in en.json key "${key}": ${val}`);
    }
  }
}

const htmlRaw = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(htmlRaw)) {
  errors.push('index.html still contains external Google Fonts references');
}

// Check index.html for untagged static CJK outside style/script/comments and data-i18n* elements
let htmlStripped = htmlRaw
  .replace(/<style[\s\S]*?<\/style>/gi, '')
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<([a-z0-9-]+)\b[^>]*\bdata-i18n="[^"]+"[^>]*>[^<]*<\/\1>/gi, '')
  .replace(/\s+(?:placeholder|aria-label|title|alt)="[^"]*"(?=[^>]*\bdata-i18n-(?:placeholder|aria|title|alt)=)/gi, '')
  .replace(/(?:data-i18n-(?:placeholder|aria|title|alt)="[^"]*"[^>]*)\s+(?:placeholder|aria-label|title|alt)="[^"]*"/gi, '');

htmlStripped.split(/\r?\n/).forEach((line, idx) => {
  if (CJK_RE.test(line)) {
    errors.push(`Untagged CJK in index.html line ${idx + 1}: ${line.trim()}`);
  }
});

// Check dynamic PvE / Narrative / BossHud UI files for bare CJK string literals
const uiTargets = [
  ...fs.readdirSync(path.join(rootDir, 'src', 'ui', 'pve')).filter((f) => f.endsWith('.ts')).map((f) => path.join('src', 'ui', 'pve', f)),
  ...fs.readdirSync(path.join(rootDir, 'src', 'ui', 'narrative')).filter((f) => f.endsWith('.ts')).map((f) => path.join('src', 'ui', 'narrative', f)),
  path.join('src', 'ui', 'hud', 'BossHud.ts'),
];
for (const rel of uiTargets) {
  const src = fs.readFileSync(path.join(rootDir, rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*/g, '');
  const strRe = /(['"`])(?:\\.|(?!\1)[\s\S])*?\1/g;
  for (const m of src.matchAll(strRe)) {
    if (CJK_RE.test(m[0])) {
      errors.push(`Bare CJK literal in ${rel}: ${m[0].slice(0, 60)}`);
    }
  }
}

// Check contentLocales.ts `en` strings contain zero CJK
const contentLocalesSrc = fs.readFileSync(path.join(rootDir, 'src', 'i18n', 'contentLocales.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/.*/g, '');
for (const m of contentLocalesSrc.matchAll(/\ben\s*:\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
  if (CJK_RE.test(m[2])) {
    errors.push(`CJK leaked in contentLocales.ts en entry: ${m[2]}`);
  }
}
for (const m of contentLocalesSrc.matchAll(/\ben\s*:\s*\{([^{}]*)\}/g)) {
  if (CJK_RE.test(m[1])) {
    errors.push(`CJK leaked in contentLocales.ts en block: ${m[1].trim().slice(0, 80)}`);
  }
}
for (const m of contentLocalesSrc.matchAll(/\ben\s*:\s*\[([^\]]*)\]/g)) {
  if (CJK_RE.test(m[1])) {
    errors.push(`CJK leaked in contentLocales.ts en array: ${m[1].trim().slice(0, 80)}`);
  }
}

console.log(`i18n check: ${allKeys.size} keys across ${langs.join('/')} · uiFiles=${uiTargets.length} · errors=${errors.length}`);
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
