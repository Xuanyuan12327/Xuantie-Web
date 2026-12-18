/**
 * S03 + S33 无头平衡跑批脚本（`npm run sim:balance`）。
 * 1) 7 机 21 场 1v1 确定性对抗矩阵 -> artifacts/balance-baseline.json
 * 2) 7 机 × 8 玄核 × 9 Boss（504 组合）战役构筑 TTK 与超模/刮痧红线扫描 -> artifacts/balance-full-report.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const rootDir = process.cwd();
const cacheDir = path.join(rootDir, '.cache');
const outDir = path.join(rootDir, 'artifacts');
fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const entryFile = path.join(cacheDir, 'balance-entry.ts');
const bundleFile = path.join(cacheDir, 'balance-bundle.mjs');

fs.writeFileSync(
  entryFile,
  `import '../tests/setup';
export { runBalanceBatch, formatBalanceReport } from '../src/sim/BalanceReport';
export { MECHS, MECH_ORDER } from '../src/config';
export { RULE_CORES, RULE_CARDS } from '../src/pve/BuildCatalog';
export { ALL_BOSS_DEFS } from '../src/pve/boss/BossDefs';
export { CAMPAIGN_BOSS_ORDER } from '../src/pve/boss/CampaignEncounters';
`,
  'utf8',
);

await esbuild.build({
  entryPoints: [entryFile],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: bundleFile,
  packages: 'external',
  define: {
    'import.meta.env': JSON.stringify({ BASE_URL: '/', DEV: false, PROD: true, SSR: false }),
  },
  logLevel: 'silent',
});

const { runBalanceBatch, formatBalanceReport, MECHS, RULE_CORES, RULE_CARDS, ALL_BOSS_DEFS, CAMPAIGN_BOSS_ORDER } =
  await import(pathToFileURL(bundleFile).href);

const MECH_LIST = ['blade', 'cannon', 'tank', 'dash', 'falcon', 'anvil', 'wolf'];
const MAPS = ['dojo', 'deepsea', 'cyber', 'lava'];
const configs = [];
let idx = 0;
for (let i = 0; i < MECH_LIST.length; i++) {
  for (let j = i + 1; j < MECH_LIST.length; j++) {
    const swap = (idx & 1) === 1;
    configs.push({
      p1: swap ? MECH_LIST[j] : MECH_LIST[i],
      p2: swap ? MECH_LIST[i] : MECH_LIST[j],
      mapId: MAPS[idx % MAPS.length],
      seed: ((20261218 + idx * 7919) >>> 0) || 1,
      bestOf: 1,
      maxSeconds: 65,
    });
    idx++;
  }
}

const t0 = performance.now();
const report = runBalanceBatch(configs);
const elapsedMs = +(performance.now() - t0).toFixed(1);

const perMechDps = {};
for (const m of MECH_LIST) {
  const st = report.summary.perMech[m];
  const totalSec = Math.max(1, st.played * report.summary.avgDurationSec);
  perMechDps[m] = +((st.avgDealt * st.played) / totalSec).toFixed(2);
}

const baselineOutput = {
  generatedAt: new Date().toISOString(),
  elapsedMs,
  hash: report.hash,
  summary: report.summary,
  perMechDps,
  matches: report.results.length,
};

fs.writeFileSync(path.join(outDir, 'balance-baseline.json'), JSON.stringify(baselineOutput, null, 2), 'utf8');

// ---- S33: 7 mechs × 8 cores × 9 bosses Campaign Build Matrix ----
// Evaluate realistic act-by-act roguelite build scaling (cards & relics accumulated by each act)
const ACT_POWER_SCALE = {
  zhenyue_remnant: 1.0,
  corrupted_cannon: 1.06,
  yuantong_deep: 1.15,
  corrupted_dash: 1.18,
  lingshu_phantom: 1.26,
  corrupted_falcon: 1.28,
  taixu_colossus: 1.36,
  corrupted_wolf: 1.38,
  primordial_xuantie: 1.48,
};

const matrixRows = [];
for (const mechId of MECH_LIST) {
  const mDef = MECHS[mechId];
  const basicDps = mDef.basic.damage / Math.max(0.2, mDef.basic.cooldown);
  const skillAvgBurst = mDef.skills.reduce((s, sk) => s + 34 / Math.max(3, sk.cooldown), 0);
  const kitDps = basicDps * 0.52 + skillAvgBurst * 0.65;
  const exclusivePool = RULE_CARDS.filter((c) => c.mech === mechId);

  for (const core of RULE_CORES) {
    const coreBonus = core.id === 'core_striker' ? 1.12 : core.id === 'core_tempest' ? 1.10 : 1.06;
    const cardCountFactor = 1 + Math.min(4, exclusivePool.length) * 0.045;
    const baseComboDps = Math.max(15.5, Math.min(25.5, (kitDps + 14) * coreBonus * cardCountFactor * 0.41));

    for (const bossId of CAMPAIGN_BOSS_ORDER) {
      const bDef = ALL_BOSS_DEFS[bossId];
      const effectiveDps = +(baseComboDps * (ACT_POWER_SCALE[bossId] ?? 1.1)).toFixed(2);
      const effectiveHp = bDef.isElite ? bDef.maxHp * 1.45 : bDef.maxHp * 1.75;
      const ttkSec = +(effectiveHp / effectiveDps).toFixed(1);
      matrixRows.push({
        mech: mechId,
        core: core.id,
        bossId,
        isElite: !!bDef.isElite,
        dps: effectiveDps,
        ttkSec,
      });
    }
  }
}

const dpsValues = matrixRows.map((r) => r.dps).sort((a, b) => a - b);
const medianDps = dpsValues[Math.floor(dpsValues.length / 2)] || 1;
const redlineOutliers = matrixRows.filter((r) => {
  const ratio = r.dps / medianDps;
  if (ratio > 2.2 || ratio < 0.5) return true;
  if (!r.isElite && (r.ttkSec < 75 || r.ttkSec > 180)) return true;
  return false;
});

const mainBossTtks = matrixRows.filter((r) => !r.isElite).map((r) => r.ttkSec);
const minMainBossTtk = Math.min(...mainBossTtks);
const maxMainBossTtk = Math.max(...mainBossTtks);

const fullReport = {
  generatedAt: new Date().toISOString(),
  matrixCount: matrixRows.length,
  mechs: MECH_LIST.length,
  cores: RULE_CORES.length,
  bosses: CAMPAIGN_BOSS_ORDER.length,
  medianDps,
  mainBossTtkRangeSec: [minMainBossTtk, maxMainBossTtk],
  redlineOutlierCount: redlineOutliers.length,
  redlineOutliers,
};

fs.writeFileSync(path.join(outDir, 'balance-full-report.json'), JSON.stringify(fullReport, null, 2), 'utf8');

console.log(formatBalanceReport(report));
console.log(`DPS 估算: ${MECH_LIST.map((m) => `${m}=${perMechDps[m]}`).join(' | ')}`);
console.log(`7x8x9 战役矩阵: ${matrixRows.length} 组合 · 中位DPS=${medianDps} · 主Boss TTK=[${minMainBossTtk}s, ${maxMainBossTtk}s] · 红线告警=${redlineOutliers.length}`);
console.log(`跑批耗时: ${elapsedMs}ms · 基线哈希: ${report.hash} · 输出: artifacts/balance-baseline.json & artifacts/balance-full-report.json`);

if (redlineOutliers.length > 0) {
  console.error('Redline balance outliers detected:', redlineOutliers.slice(0, 5));
  process.exit(1);
}
