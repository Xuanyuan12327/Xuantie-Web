/**
 * V3.0 打包产物接线审计（`npm run audit:bundle`）。
 * 对 `dist/`（或 `--dist <dir>`）的 index.html + JS + CSS 做静态验证，确保 v3.0 新模块真的进入了生产产物：
 *  1) MountRoot 动态界面 id（天劫仪 / 分支图 / 事件 / 选牌 / 整备站 / 结局 / 军械库 / 隐私同意 / BossHud / Boss 对话 / 标题栏）；
 *  2) 三语 i18n 文案（简中 / EN / JP）全部打进 bundle；
 *  3) 平台与系统接线（Steam 桌面桥、云存档镜像、遥测 consent key、涂装存档 key、核心音效预加载路径、demo 构建标记）；
 *  4) CSS 产物包含 roguelike-ui 关键类名；index.html 带 #ui-root 与 viewport；
 *  5) 生产产物不得残留 DEV 调试句柄 `__vanta`、不得出现根绝对路径 `/art/audio/sfx`；
 *  6) 汇报各 JS chunk 的原始 / gzip 体积与预算。
 *
 * 退出码：0 = 全部通过；1 = 存在缺失项或预算超限。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const distArgIdx = args.indexOf('--dist');
const distDir = path.resolve(process.cwd(), distArgIdx >= 0 && args[distArgIdx + 1] ? args[distArgIdx + 1] : 'dist');

if (!fs.existsSync(distDir)) {
  console.error(`[audit:bundle] ✗ 找不到产物目录 ${distDir}。请先运行 \`npm run build\`。`);
  process.exit(1);
}

const indexPath = path.join(distDir, 'index.html');
const assetsDir = path.join(distDir, 'assets');
if (!fs.existsSync(indexPath) || !fs.existsSync(assetsDir)) {
  console.error(`[audit:bundle] ✗ ${distDir} 缺少 index.html 或 assets/，请先运行 \`npm run build\`。`);
  process.exit(1);
}

const html = fs.readFileSync(indexPath, 'utf8');
const assetFiles = fs.readdirSync(assetsDir).filter((f) => /\.(js|css|mjs)$/i.test(f)).sort();
const jsFiles = assetFiles.filter((f) => /\.(js|mjs)$/i.test(f));
const cssFiles = assetFiles.filter((f) => /\.css$/i.test(f));
const read = (f) => fs.readFileSync(path.join(assetsDir, f), 'utf8');
const js = jsFiles.map(read).join('\n');
const css = cssFiles.map(read).join('\n');

const results = [];
let currentGroup = '';
function group(name) { currentGroup = name; }
function check(name, ok, detail = '') {
  results.push({ group: currentGroup, name, ok: !!ok, detail });
}
function mustContainJs(name, needle) {
  const ok = js.includes(needle);
  check(name, ok, ok ? `found "${needle}"` : `missing "${needle}" in JS bundle`);
}
function mustContainCss(name, needle) {
  const ok = css.includes(needle);
  check(name, ok, ok ? `found ".${needle}"` : `missing ".${needle}" in CSS bundle`);
}
function mustNotContainJs(name, needle) {
  const ok = !js.includes(needle);
  check(name, ok, ok ? `clean (no "${needle}")` : `FORBIDDEN "${needle}" leaked into production JS`);
}

// ------------------------------------------------------------
group('MountRoot 动态界面（#ui-root）');
for (const id of [
  'heat-pact-modal', 'run-map-screen', 'event-choice-screen', 'card-reward-screen',
  'intermission-screen', 'ending-screen', 'armory-modal', 'telemetry-consent-modal',
  'boss-hud', 'boss-dialogue-overlay', 'title-bar',
]) {
  mustContainJs(id, id);
}
check('index.html 含 #ui-root 容器', /id=["']ui-root["']/.test(html), 'index.html #ui-root');
check('index.html 引用构建后的 JS / CSS 产物', /assets\/index-[\w-]+\.js/.test(html) && /assets\/index-[\w-]+\.css/.test(html));

// ------------------------------------------------------------
group('三语 i18n 文案（简中 / EN / JP）');
mustContainJs('zh · 标题栏 四幕战役', '四幕战役');
mustContainJs('zh · 标题栏 军械库·档案', '军械库·档案');
mustContainJs('zh · 天劫仪标题', '天劫仪 · 机制修饰器');
mustContainJs('zh · Demo 徽标', '免费试玩版');
mustContainJs('en · Campaign', 'Campaign');
mustContainJs('en · Heavenly Pact', 'Heavenly Pact · Heat Modifiers');
mustContainJs('en · Free Demo badge', 'Free Demo · Act 1 & 3 Starter Mechs');
mustContainJs('ja · 4幕キャンペーン', '4幕キャンペーン');
mustContainJs('ja · 天劫儀', '天劫儀・難易度モディファイア');
mustContainJs('ja · 無料体験版', '無料体験版');
mustContainJs('i18n 三语 locale 均被打包', ['"zh"', '"en"', '"ja"'].every((s) => js.includes(s)));

// ------------------------------------------------------------
group('平台与系统接线');
mustContainJs('Steam 桌面桥 window.xuantieDesktop', 'xuantieDesktop');
mustContainJs('Steam 云存档写入 IPC', 'cloudWrite');
mustContainJs('成就解锁调用', 'activateAchievement');
mustContainJs('遥测同意 localStorage key', 'vanta3d_telemetry_consent_v1');
mustContainJs('遥测同意文案', 'telemetry');
mustContainJs('涂装存档 key', 'xuantie_skin_v1');
mustContainJs('核心音效预加载目录', 'art/audio/sfx');
mustContainJs('核心音效文件名 parryCue', 'parryCue');
mustContainJs('核心音效文件名 staggerBreak', 'staggerBreak');
mustContainJs('Demo 试玩构建标记（VITE_DEMO_BUILD 内联）', 'demo');
mustContainJs('SkyDome 终幕 biome id', 'armillary_finale');
mustContainJs('CampaignController 战斗模式', '"campaign"');
mustContainJs('ArmoryModal 容错天赋 meta', 'emergency_armor');
mustContainJs('Boss 对话自动跳过偏好', 'autoSkipSeen');
mustContainJs('结局分享导出字段', 'XUANTIE 1.0');

// ------------------------------------------------------------
group('CSS 产物（roguelike-ui.css）');
for (const cls of [
  'sa-overlay', 'sa-title-bar', 'sa-demo-pill', 'sa-armory-grid', 'sa-heat-list',
  'sa-run-layers', 'sa-run-layer', 'sa-node-btn', 'sa-card-grid', 'sa-event-options',
  'sa-shop-actions', 'sa-boss-hud', 'sa-boss-hp-bar', 'sa-boss-posture-bar', 'sa-dialogue-bubble',
]) {
  mustContainCss(cls, cls);
}

// ------------------------------------------------------------
group('生产产物洁净度（禁止项）');
mustNotContainJs('DEV 调试句柄 __vanta 已剔除', '__vanta');
mustNotContainJs('无根绝对路径 "/art/audio/sfx"', '"/art/audio/sfx"');
mustNotContainJs('无根绝对路径 "/art/audio/sfx/"', '"/art/audio/sfx/');
mustNotContainJs('VITE_DEMO_BUILD 已静态内联（非原始 env 名）', 'VITE_DEMO_BUILD');

// ------------------------------------------------------------
group('产物体积与预算');
const GZIP_BUDGET_KB = { main: 380, three: 200, css: 60 };
const sizeRows = [];
let gzipTotal = 0;
for (const f of [...jsFiles, ...cssFiles]) {
  const raw = fs.readFileSync(path.join(assetsDir, f));
  const gz = zlib.gzipSync(raw, { level: 9 }).length;
  gzipTotal += gz;
  const kind = /three/i.test(f) ? 'three' : /\.css$/i.test(f) ? 'css' : 'main';
  sizeRows.push({ f, kind, rawKb: raw.length / 1024, gzKb: gz / 1024 });
  if (GZIP_BUDGET_KB[kind]) {
    const ok = gz / 1024 <= GZIP_BUDGET_KB[kind];
    check(`${f} gzip ${(gz / 1024).toFixed(1)} kB ≤ ${GZIP_BUDGET_KB[kind]} kB`, ok, `${(raw.length / 1024).toFixed(1)} kB raw`);
  }
}
check(`JS+CSS gzip 总量 ${(gzipTotal / 1024).toFixed(1)} kB ≤ 640 kB`, gzipTotal / 1024 <= 640);

// ------------------------------------------------------------
const failures = results.filter((r) => !r.ok);
let printedGroup = '';
for (const r of results) {
  if (r.group !== printedGroup) {
    printedGroup = r.group;
    console.log(`\n[${printedGroup}]`);
  }
  console.log(`  ${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `  → ${r.detail}`}`);
}

console.log('\n[产物体积]');
for (const s of sizeRows) {
  console.log(`  ${s.f.padEnd(34)} ${s.rawKb.toFixed(1).padStart(8)} kB raw  ${s.gzKb.toFixed(1).padStart(7)} kB gzip  (${s.kind})`);
}
console.log(`  合计 gzip ${(gzipTotal / 1024).toFixed(1)} kB · 资源文件 ${assetFiles.length} 个 · 产物目录 ${path.relative(process.cwd(), distDir) || '.'}`);

if (failures.length > 0) {
  console.error(`\n[audit:bundle] ✗ ${failures.length}/${results.length} 项失败`);
  process.exit(1);
}
console.log(`\n[audit:bundle] ✓ ${results.length}/${results.length} 项全部通过：v3.0 模块均已正确接入生产产物`);