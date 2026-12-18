/**
 * S49 Demo 遥测分析与平衡微调建议生成脚本（`npm run analyze:telemetry`）。
 * 支持读取外部真实遥测文件（传参路径），默认使用内置合成样本演练并生成可执行调优报告。
 */
import fs from 'node:fs';
import path from 'node:path';

const sampleArg = process.argv[2];
const outDir = path.join(process.cwd(), 'artifacts');
fs.mkdirSync(outDir, { recursive: true });

const data = sampleArg && fs.existsSync(sampleArg)
  ? JSON.parse(fs.readFileSync(sampleArg, 'utf8'))
  : {
      schema: 'xuantie_telemetry_v1',
      sessions: 1000,
      medianPlaytimeMin: 31,
      firstRunStarts: 1000,
      secondRunStarts: 520,
      act1Clears: 490,
      earlyChurnBefore15m: 165,
      crashCount: 4,
      bossDeaths: {
        zhenyue_remnant: 310,
        corrupted_blade: 140,
      },
      cardPickCounts: {
        a1_b_crimson_arc: 420,
        a1_t_parry_quake: 290,
        a1_g_exec_amp: 58,
      },
    };

const secondRunRate = +(data.secondRunStarts / Math.max(1, data.firstRunStarts) * 100).toFixed(1);
const act1ClearRate = +(data.act1Clears / Math.max(1, data.firstRunStarts) * 100).toFixed(1);
const crashRate = +(data.crashCount / Math.max(1, data.sessions) * 100).toFixed(2);
const recommendations = [];

if (secondRunRate < 45) recommendations.push('Second-run rate < 45%: tighten onboarding pacing and surface early core synergy faster.');
if (act1ClearRate < 35) recommendations.push('Act 1 clear rate < 35%: widen Zhenyue parry telegraph window by +30ms and reduce Risk 0 elite damage.');
if (act1ClearRate > 65) recommendations.push('Act 1 clear rate > 65%: increase Zhenyue phase-2 aggression by +10%.');
if (crashRate >= 1.0) recommendations.push('Crash rate >= 1%: prioritize top sanitized stack trace hotfix.');

for (const [cardId, picks] of Object.entries(data.cardPickCounts ?? {})) {
  if (picks < 100) recommendations.push(`Low-pick card [${cardId}] (${picks} picks): boost Mk.I effect value by +15% in BuildCatalog.`);
}

const report = {
  generatedAt: new Date().toISOString(),
  metrics: {
    medianPlaytimeMin: data.medianPlaytimeMin,
    secondRunRatePct: secondRunRate,
    act1ClearRatePct: act1ClearRate,
    crashRatePct: crashRate,
  },
  recommendations,
};

fs.writeFileSync(path.join(outDir, 'telemetry-analysis.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));
