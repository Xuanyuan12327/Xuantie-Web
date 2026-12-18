/**
 * S39 全量视听集成性能与内存释放终压脚本（`npm run sim:stress`）。
 * 连续在 dojo / deepsea / cyber / lava 4 大战场执行 10 次 创建+SkyDome+2P+4杂兵+Boss -> dispose 循环，
 * 验证全战场同屏三角面 <= 180,000 tris，且 dispose() 后 SkyDome 与场景子节点清理归零。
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

const entryFile = path.join(cacheDir, 'm4-stress-entry.ts');
const bundleFile = path.join(cacheDir, 'm4-stress-bundle.mjs');

fs.writeFileSync(
  entryFile,
  `import '../tests/setup';
export * as THREE from 'three';
export { Battle } from '../src/battle';
export { spawnCampaignBoss } from '../src/pve/boss/CampaignEncounters';
export { spawnAct1MinionWave } from '../src/pve/boss/Act1Encounter';
export { createBiomeSkyDome } from '../src/art/env/SkyDome';
export { countObjectTris } from '../src/art/mechs/builders/Minions';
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

const { THREE, Battle, spawnCampaignBoss, spawnAct1MinionWave, createBiomeSkyDome, countObjectTris } =
  await import(pathToFileURL(bundleFile).href);

const MAX_TRIS = 180_000;
const BIOMES = [
  { mapId: 'dojo', bossId: 'zhenyue_remnant', dome: 'dojo' },
  { mapId: 'deepsea', bossId: 'yuantong_deep', dome: 'deepsea' },
  { mapId: 'cyber', bossId: 'lingshu_phantom', dome: 'cyber' },
  { mapId: 'lava', bossId: 'taixu_colossus', dome: 'lava' },
  { mapId: 'lava', bossId: 'primordial_xuantie', dome: 'armillary_finale' },
];

const cycles = [];
const t0 = performance.now();

const VARIANTS = ['atrium', 'highways', 'pillars'];

for (let i = 0; i < 10; i++) {
  const cfg = BIOMES[i % BIOMES.length];
  const variant = VARIANTS[i % VARIANTS.length];
  const scene = new THREE.Scene();
  const dome = createBiomeSkyDome(cfg.dome);
  scene.add(dome.group);

  const b = new Battle(scene, {
    p1: 'blade',
    p2: 'tank',
    mapId: cfg.mapId,
    mode: 'sandbox',
    seed: 4000 + i,
    arenaVariant: variant,
    bossArena: true,
    arenaHorizontalMul: 1.55,
    hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
  });
  b.frozen = false;
  b.spawnActor({ mech: 'cannon', team: 0, role: 'ally', x: -3.5, z: 1 });
  spawnCampaignBoss(b, cfg.bossId, 6);
  spawnAct1MinionWave(b, ['drone', 'turret', 'shield_heavy', 'caster']);

  const totalTris = countObjectTris(scene);
  dome.dispose();
  b.dispose();
  scene.clear();

  cycles.push({
    cycle: i + 1,
    biome: cfg.dome,
    bossId: cfg.bossId,
    totalTris,
    withinBudget: totalTris <= MAX_TRIS,
    postDisposeSceneChildren: scene.children.length,
    postDisposeDomeChildren: dome.group.children.length,
  });
}

const elapsedMs = +(performance.now() - t0).toFixed(1);
const maxTrisObserved = Math.max(...cycles.map((c) => c.totalTris));
const report = {
  generatedAt: new Date().toISOString(),
  cyclesCompleted: cycles.length,
  elapsedMs,
  triLimit: MAX_TRIS,
  maxTrisObserved,
  allWithinBudget: cycles.every((c) => c.withinBudget),
  allDisposedClean: cycles.every((c) => c.postDisposeSceneChildren === 0 && c.postDisposeDomeChildren === 0),
  cycles,
};

fs.writeFileSync(path.join(outDir, 'm4-perf-stress.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify({ cycles: report.cyclesCompleted, maxTrisObserved, triLimit: MAX_TRIS, allWithinBudget: report.allWithinBudget, allDisposedClean: report.allDisposedClean, elapsedMs }, null, 2));

if (!report.allWithinBudget || !report.allDisposedClean) {
  console.error('M4 perf/dispose stress gate failed');
  process.exit(1);
}
