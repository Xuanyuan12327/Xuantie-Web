/**
 * S21 Act 1 垂直切片同屏面数与平衡基准脚本（`npm run sim:act1`）。
 * 验证：
 *  1) Dojo 场景 + 2 名玩家 + 4 杂兵 + 镇岳 Boss 同屏三角面总数 <= 180,000 tris；
 *  2) 初始 3 机（blade / cannon / tank）单人 Act 1 切片可完整跑通并输出数值摘要。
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

const entryFile = path.join(cacheDir, 'act1-bench-entry.ts');
const bundleFile = path.join(cacheDir, 'act1-bench-bundle.mjs');

fs.writeFileSync(
  entryFile,
  `import '../tests/setup';
export * as THREE from 'three';
export { Battle } from '../src/battle';
export { Act1SliceRunner } from '../src/pve/Act1SliceRunner';
export { spawnZhenyueBoss, spawnAct1MinionWave } from '../src/pve/boss/Act1Encounter';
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

const { THREE, Battle, Act1SliceRunner, spawnZhenyueBoss, spawnAct1MinionWave, countObjectTris } =
  await import(pathToFileURL(bundleFile).href);

const MAX_TRIS_BUDGET = 180_000;

const scene = new THREE.Scene();
const b = new Battle(scene, {
  p1: 'blade',
  p2: 'tank',
  mapId: 'dojo',
  mode: 'sandbox',
  seed: 20260401,
  hooks: { sound: () => {}, shake: () => {}, damageNumber: () => {}, flash: () => {} },
});
b.frozen = false;
const ally = b.spawnActor({ mech: 'cannon', team: 0, role: 'ally', x: -3.5, z: 1 });
const bossHandle = spawnZhenyueBoss(b, 0);
const minionWave = spawnAct1MinionWave(b, ['drone', 'turret', 'trooper', 'drone']);

const totalSceneTris = countObjectTris(b.root);
const arenaTris = countObjectTris(b.arena.group);
const bossTris = countObjectTris(bossHandle.boss.rig.group);
const p1Tris = countObjectTris(b.actors[0].rig.group);
const p2Tris = countObjectTris(ally.rig.group);
const minionTris = minionWave.totalMinionTris;

const t0 = performance.now();
const starterMechs = ['blade', 'cannon', 'tank'];
const mechRuns = [];
for (let i = 0; i < starterMechs.length; i++) {
  const mech = starterMechs[i];
  const r = new Act1SliceRunner({
    mech,
    coreId: mech === 'tank' ? 'core_bulwark' : 'core_striker',
    seed: 9001,
    risk: 0,
  });
  let totalTicks = 0;
  let cleared = false;
  for (let step = 0; step < 5 && r.stage !== 'victory' && r.stage !== 'defeat'; step++) {
    const choices = r.availableNodes();
    if (choices.length === 0) break;
    const picked =
      (r.hpRatio < 0.8
        ? choices.find((n) => n.kind === 'supply')
          ?? choices.find((n) => n.kind === 'event')
          ?? choices.find((n) => n.kind === 'black_market')
          ?? choices.find((n) => n.kind === 'combat')
        : null) ?? choices[0];
    r.selectNode(picked.id);
    if (r.stage === 'event') r.chooseEvent(0);
    else if (r.stage === 'combat') {
      const res = r.resolveActiveCombat(75);
      totalTicks += res.ticks;
      if (r.stage === 'reward' && r.rewardChoices[0]) {
        r.pickRewardCard(r.rewardChoices[0].id);
      }
    } else if (r.stage === 'reward' && r.rewardChoices[0]) {
      r.pickRewardCard(r.rewardChoices[0].id);
    }
    if (r.stage === 'intermission') {
      r.finishIntermission();
      cleared = r.bossCleared;
    }
  }
  mechRuns.push({
    mech,
    cleared,
    stage: r.stage,
    totalTicks,
    finalHpRatio: +r.hpRatio.toFixed(3),
    shards: r.player0.shards,
    cardsOwned: r.player0.cards.length,
  });
}
const elapsedMs = +(performance.now() - t0).toFixed(1);

const report = {
  generatedAt: new Date().toISOString(),
  triBudget: {
    limit: MAX_TRIS_BUDGET,
    withinBudget: totalSceneTris <= MAX_TRIS_BUDGET,
    totalSceneTris,
    arenaTris,
    p1Tris,
    p2Tris,
    bossTris,
    minionTris,
  },
  elapsedMs,
  mechRuns,
};

fs.writeFileSync(path.join(outDir, 'act1-slice-benchmark.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));

if (!report.triBudget.withinBudget) {
  console.error(`Triangle budget exceeded: ${totalSceneTris} > ${MAX_TRIS_BUDGET}`);
  process.exit(1);
}
if (mechRuns.some((m) => !m.cleared)) {
  console.warn('Warning: at least one starter mech failed headless Act 1 run:', mechRuns);
  process.exit(1);
}
