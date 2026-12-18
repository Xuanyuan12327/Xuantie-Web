# M6 Demo 遥测卡点调优与平衡热修手册（S49）

> 命令：`npm run analyze:telemetry [telemetry_dump.json]` -> 生成 `artifacts/telemetry-analysis.json`

## 调整判定规则
1. **Act 1 首通率 `< 35%`**：优先加宽「镇岳·残剑」慢刀/居合前摇判定 `+30ms` 或调高补给节点回血比例，绝不直接砍掉白金弹反核心正反馈。
2. **第 2 局重开率 `< 45%`**：检查前 15 分钟异常流失波次，压缩首战至第一次三选一选卡耗时在 `≤ 90 秒` 内。
3. **冷门卡选取 `< 10% 均值`**：直接在 [BuildCatalog.ts](file:///d:/trae-work/steel_arena/web/src/pve/BuildCatalog.ts) 上调 Mk.I 数值或降低 `icd`。

- `[MARKED: 真实热修参数需结合 S48 新品节结束后回流的实战 JSON 执行]`
