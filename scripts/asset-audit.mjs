/**
 * Static asset audit for web/public/art.
 *
 * Runs in two ways:
 *  - directly:  node scripts/asset-audit.mjs
 *  - as a Vite plugin (vite.config.ts), on dev-server start and on build
 *
 * Blocking errors (fail CLI with exit code 1 and abort production builds):
 *  - missing textures/fonts, oversized images, duplicated asset bytes
 * Warnings (reported only):
 *  - unused assets/fonts, naming-convention reminders
 *
 * Checks:
 *  - 缺失贴图 / 缺失字体: /art/... references in index.html and src/ with no file in public/
 *  - 未使用资源 / 未使用字体: files in public/art never referenced by the game, or @font-face
 *    families never used by a font-family rule
 *  - 超大图片: image side or byte size above the pixel-art budget
 *  - 重复材质 / 重复资源: identical file bytes stored under multiple paths
 *  - 命名规范提醒: art images not following `模块_类型_名称_编号` (lowercase snake_case, optional 2-digit index)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ART_DIR = path.join(PUBLIC_DIR, 'art');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const FONT_EXT = new Set(['.woff2', '.woff', '.ttf', '.otf']);
const LIMITS = { maxImageSide: 1024, maxImageBytes: 256 * 1024 };
// Full-screen art and sky panoramas are streamed separately from UI icons and tiles.
// Restrict the large-image budget to WebP masters in these two directories.
const SCENE_LIMITS = { maxImageSide: 2048, maxImageBytes: 480 * 1024 };
export function imageBudget(url) {
  return /^\/art\/(?:keyart|panoramas)\/[a-z_0-9]+\.webp$/.test(url) ? SCENE_LIMITS : LIMITS;
}

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p, exts));
    else if (!exts || exts.includes(path.extname(ent.name).toLowerCase())) out.push(p);
  }
  return out;
}

function toUrl(abs) {
  return '/' + path.relative(PUBLIC_DIR, abs).split(path.sep).join('/');
}

function imageSize(buf, ext) {
  if (ext === '.png' && buf.length >= 24 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (ext === '.gif' && buf.length >= 10) return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  if (ext === '.jpg' || ext === '.jpeg') {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return null;
  }
  if (ext === '.webp' && buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L' && buf.length >= 25) {
      const v = buf.readUInt32LE(21);
      return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) };
    }
  }
  return null;
}

const REF_CHAR = /[A-Za-z0-9_\-./]/;

/** Collects `/art/...` references as written in source: plain literals and `${...}` template paths. */
function extractRefs(text) {
  const refs = [];
  for (let i = 0; i < text.length - 5; i++) {
    if (text[i] !== '/' || text.slice(i, i + 5) !== '/art/') continue;
    const prev = i > 0 ? text[i - 1] : '';
    if (prev && /[.\w-]/.test(prev)) continue; // skip relative imports like './art/...'
    let j = i;
    let depth = 0;
    while (j < text.length) {
      const ch = text[j];
      if (ch === '$' && text[j + 1] === '{') { depth++; j += 2; continue; }
      if (depth > 0) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        j++;
        continue;
      }
      if (!REF_CHAR.test(ch)) break;
      j++;
    }
    const raw = text.slice(i, j);
    if (raw.length > 5) refs.push(raw);
    i = j - 1;
  }
  return refs;
}

function templateToRegex(raw) {
  let out = '^';
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '$' && raw[i + 1] === '{') {
      let depth = 1;
      let j = i + 2;
      while (j < raw.length && depth > 0) {
        if (raw[j] === '{') depth++;
        else if (raw[j] === '}') depth--;
        j++;
      }
      out += '[^/]+';
      i = j;
    } else {
      out += raw[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i++;
    }
  }
  return new RegExp(out + '$');
}

/** Severity per issue kind: blocking errors vs advisory warnings. */
export const ERROR_KINDS = new Set(['missing', 'duplicate', 'oversize']);

function readAppVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function fileType(ext) {
  if (IMAGE_EXT.has(ext)) return 'image';
  if (FONT_EXT.has(ext)) return 'font';
  return 'other';
}

export function auditAssets() {
  const issues = [];
  const add = (kind, msg) => issues.push({ kind, severity: ERROR_KINDS.has(kind) ? 'error' : 'warn', msg });
  const artFiles = walk(ART_DIR).map(toUrl).sort();
  const artSet = new Set(artFiles);

  const sourcePaths = [
    path.join(ROOT, 'index.html'),
    ...walk(path.join(ROOT, 'src'), ['.ts', '.css']),
  ].filter((p) => fs.existsSync(p));
  const htmlText = fs.existsSync(path.join(ROOT, 'index.html')) ? fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8') : '';
  const cssText = sourcePaths.filter((p) => p.endsWith('.css')).map((p) => fs.readFileSync(p, 'utf8')).join('\n');

  const refs = new Map();
  const assetRefs = new Map();
  const addRef = (file, where) => {
    if (!assetRefs.has(file)) assetRefs.set(file, new Set());
    assetRefs.get(file).add(where);
  };
  for (const src of sourcePaths) {
    const text = fs.readFileSync(src, 'utf8');
    const where = path.relative(ROOT, src).split(path.sep).join('/');
    for (const raw of extractRefs(text)) {
      if (!refs.has(raw)) refs.set(raw, where);
      addRef(raw, where);
    }
  }

  // 1) missing files
  const used = new Set();
  let unresolved = 0;
  for (const [raw, where] of refs) {
    const ext = path.extname(raw).toLowerCase();
    const isFont = FONT_EXT.has(ext);
    const label = isFont ? '缺失字体' : '缺失贴图';
    if (raw.includes('${')) {
      const re = templateToRegex(raw);
      const hits = artFiles.filter((f) => re.test(f));
      if (hits.length === 0) {
        unresolved++;
        add('missing', `${label}: ${raw}（模板引用，来自 ${where}）`);
      }
      hits.forEach((f) => { used.add(f); addRef(f, where); });
    } else if (artSet.has(raw)) {
      used.add(raw);
    } else {
      unresolved++;
      add('missing', `${label}: ${raw}（来自 ${where}）`);
    }
  }
  void unresolved;

  // 2) unused files / unused @font-face families
  for (const f of artFiles) {
    if (used.has(f)) continue;
    const ext = path.extname(f).toLowerCase();
    add(FONT_EXT.has(ext) ? 'unused-font' : 'unused', `${FONT_EXT.has(ext) ? '未使用字体' : '未使用资源'}: ${f}`);
  }
  const cssNoFace = cssText.replace(/@font-face\s*\{[^}]*\}/g, '');
  const faceRe = /@font-face\s*\{([^}]*)\}/g;
  let faceMatch;
  while ((faceMatch = faceRe.exec(cssText))) {
    const fam = /font-family\s*:\s*['"]?([^;'"}]+)['"]?/.exec(faceMatch[1]);
    if (!fam) continue;
    const name = fam[1].trim();
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const usedByRule = new RegExp(`(^|[^-\\w])['"]?${escaped}['"]?`, 'm').test(cssNoFace)
      || new RegExp(`(^|[^-\\w])['"]?${escaped}['"]?`, 'm').test(htmlText);
    if (!usedByRule) add('unused-font', `未使用字体族: @font-face "${name}" 未被任何 font-family 规则引用`);
  }

  // 3) oversized images + 4) duplicated bytes + manifest collection
  const appVersion = readAppVersion();
  const byHash = new Map();
  const assets = [];
  let totalBytes = 0;
  let imageCount = 0;
  let fontCount = 0;
  for (const f of artFiles) {
    const abs = path.join(PUBLIC_DIR, f.slice(1));
    const buf = fs.readFileSync(abs);
    const ext = path.extname(f).toLowerCase();
    const type = fileType(ext);
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    let width = null;
    let height = null;
    if (IMAGE_EXT.has(ext)) {
      imageCount++;
      const dim = imageSize(buf, ext);
      if (dim) { width = dim.w; height = dim.h; }
      const budget = imageBudget(f);
      if (dim && (dim.w > budget.maxImageSide || dim.h > budget.maxImageSide)) {
        add('oversize', `超大图片: ${f} 尺寸 ${dim.w}x${dim.h} 超过 ${budget.maxImageSide}px 上限`);
      } else if (buf.length > budget.maxImageBytes) {
        add('oversize', `超大图片: ${f} 体积 ${(buf.length / 1024).toFixed(0)}KB 超过 ${budget.maxImageBytes / 1024}KB 上限`);
      }
    } else if (type === 'font') {
      fontCount++;
    }
    totalBytes += buf.length;
    assets.push({
      path: f,
      type,
      bytes: buf.length,
      sha256,
      width,
      height,
      refs: Array.from(assetRefs.get(f) ?? []).sort(),
      used: used.has(f),
      version: appVersion,
    });
    if (!byHash.has(sha256)) byHash.set(sha256, []);
    byHash.get(sha256).push(f);
  }
  for (const group of byHash.values()) {
    if (group.length > 1) add('duplicate', `重复材质/资源（内容完全相同）: ${group.join(' == ')}`);
  }

  // 5) naming-convention reminder（仅提醒，不阻断构建）：模块_类型_名称_编号
  //    模块 / 类型 / 名称 为小写英文或数字片段，编号为可选的两位数字后缀（如 _01）。
  for (const f of artFiles) {
    const ext = path.extname(f).toLowerCase();
    if (!IMAGE_EXT.has(ext)) continue;
    const stem = path.basename(f, path.extname(f));
    const parts = stem.split('_');
    const wellFormed = parts.length >= 3
      && parts.every((t) => /^[a-z0-9]+$/.test(t))
      && parts.every((t, i) => !/^\d+$/.test(t) || (i === parts.length - 1 && /^\d{2,}$/.test(t)));
    if (!wellFormed) {
      add('naming', `命名规范提醒: ${f} 建议遵循「模块_类型_名称_编号」（小写下划线，编号为可选两位数字，如 ui_panel_primary_01）`);
    }
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warn');
  const manifest = {
    schema: 1,
    generator: 'scripts/asset-audit.mjs',
    appVersion,
    totals: { files: artFiles.length, bytes: totalBytes, images: imageCount, fonts: fontCount, errors: errors.length, warnings: warnings.length },
    limits: { ...LIMITS, sceneWebp: SCENE_LIMITS },
    assets,
  };
  return { files: artFiles.length, issues, errors, warnings, manifest };
}

function report(issues, files, warn, info, error) {
  const errs = issues.filter((i) => i.severity === 'error');
  const warns = issues.filter((i) => i.severity !== 'error');
  if (issues.length === 0) {
    info(`[asset-audit] ✓ ${files} 个资源通过校验（缺失贴图 / 重复材质 / 超大图片 / 未使用字体）`);
    return;
  }
  for (const issue of errs) error(`[asset-audit] ✗ ${issue.msg}`);
  for (const issue of warns) warn(`[asset-audit] ⚠ ${issue.msg}`);
  if (errs.length) error(`[asset-audit] ✗ 共 ${errs.length} 项阻断性错误 / ${warns.length} 项提醒（扫描 ${files} 个资源）`);
  else warn(`[asset-audit] ⚠ 共 ${warns.length} 项提醒，无阻断性错误（扫描 ${files} 个资源）`);
}

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  if (i >= 0 && i + 1 < process.argv.length) return process.argv[i + 1];
  const pref = process.argv.find((a) => a.startsWith(flag + '='));
  return pref ? pref.slice(flag.length + 1) : null;
}

function writeJson(file, data) {
  const abs = path.resolve(ROOT, file);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return abs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = auditAssets();
  report(
    res.issues,
    res.files,
    (m) => console.warn(m),
    (m) => console.log(m),
    (m) => console.error(m),
  );
  const outFile = argValue('--out');
  const manifestFile = argValue('--manifest');
  if (outFile) console.log(`[asset-audit] 报告已写入 ${writeJson(outFile, { appVersion: res.manifest.appVersion, totals: res.manifest.totals, issues: res.issues, assets: res.manifest.assets })}`);
  if (manifestFile) console.log(`[asset-audit] 清单已写入 ${writeJson(manifestFile, res.manifest)}`);
  if (res.errors.length > 0) process.exitCode = 1;
}
