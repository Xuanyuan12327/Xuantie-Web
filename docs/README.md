# 文档索引

本目录是 Xuantie-Web 的文档入口。根目录中的方案文档保留为历史与设计参考，**质量门禁与整改状态以 [`PROJECT_COMPREHENSIVE_AUDIT_PLAN.md`](../PROJECT_COMPREHENSIVE_AUDIT_PLAN.md) 为总基线**。

## 当前有效

| 文档 | 状态 | 最后验证 | 对应代码模块 |
| --- | --- | --- | --- |
| [PROJECT_COMPREHENSIVE_AUDIT_PLAN.md](../PROJECT_COMPREHENSIVE_AUDIT_PLAN.md) | 当前有效 · 质量总基线（P0 已整改，P1 部分落地） | 2026-12-17 | `tests/`、`scripts/asset-audit.mjs`、`src/netcode/`、`src/meta/Replays.ts`、`src/ui/core/FocusTrap.ts` |
| [VANTA_ART_UI_INTEGRATED_MASTER_PLAN.md](../VANTA_ART_UI_INTEGRATED_MASTER_PLAN.md) | 当前有效 · 美术与 UI 细节总案（主体已落地，持续打磨） | 2026-12-17 | `src/art/`、`src/ui/`、`src/style.css` |
| [docs/MECH_CONCEPT_THREEJS_SPEC.md](MECH_CONCEPT_THREEJS_SPEC.md) | 当前有效 · 四机甲设定与 Three.js 实现规格 | 2026-12-17 | `src/art/mechs/`、`src/config.ts` |
| [COMBAT_CEILING_DESIGN.md](../COMBAT_CEILING_DESIGN.md) | 部分落地 · 操作上限与连招深度设计 | 2026-12-17 | `src/combat/`、`src/battle.ts`、`src/training/` |
| [COMBAT_AIR_GROUND_POLISH_PLAN.md](../COMBAT_AIR_GROUND_POLISH_PLAN.md) | 已落地 · 对战细节迭代（v2.2.0 落地 16 项，v2.3.0 补齐 6 项，验收 22/22 全部闭合） | 2026-12-17 | `src/battle.ts`、`src/combat/CombatTuning.ts`、`src/combat/HitQuery3D.ts`、`src/combat/moves/`、`src/combat/config/`、`src/ai.ts`、`src/training/` |
| [GAMEPLAY_TITLE_UI_MASTER_PLAN.md](../GAMEPLAY_TITLE_UI_MASTER_PLAN.md) | 当前有效 · 首页/HUD 与战斗规格（M1–M4 已实施，M5 部分落地；其中 `BalanceReport` / `GlbPipeline` / `FunctionalShapes` 为接口 + 单测就绪、尚未接入运行路径） | 2026-12-17 | `src/ui/title/`、`src/ui/hud/`、`src/ui/theme/`、`src/combat/`、`src/training/`、`src/sim/BalanceReport.ts`、`src/art/mechs/GlbPipeline.ts`、`src/maps/shared/FunctionalShapes.ts` |
| [FULL_EXPERIENCE_ART_ITERATION_PLAN.md](../FULL_EXPERIENCE_ART_ITERATION_PLAN.md) | 已落地 · 全面体验与美术迭代（v2.3.0：V1–V4 / G1–G4 / P1–P2） | 2026-12-17 | `src/models.ts`、`src/battle.ts`、`src/ui/hud/PlayerHud.ts`、`src/ui/menus/ResultScreen.ts`、`src/ui/resultGrade.ts`、`src/ui/menus/SelectScreen.ts`、`src/ui/menus/Modals.ts`、`src/training/InputHistory.ts`、`vite.config.ts` |
| [ONLINE_PLAY_DEPLOY_PLAN.md](../ONLINE_PLAY_DEPLOY_PLAN.md) | 当前有效 · 联机便捷化与 GitHub Pages 发布方案（房间码信令 + 手动码兜底；GitHub Pages 为主入口，国内镜像后续可选；手柄/触屏确定不做） | 2026-12-17 | `src/net.ts`、`src/netcode/`、`scripts/signal-server.mjs`、`.github/workflows/` |

## 已落地（历史执行记录）

| 文档 | 状态 | 说明 |
| --- | --- | --- |
| [VANTA_FULL_EXPANSION_MASTER_PLAN.md](../VANTA_FULL_EXPANSION_MASTER_PLAN.md) | 已落地 · 历史总案 | 立体化与全维度拓展，已由 v2.0.0 实装 |
| [GAME_DESIGN_EXPANSION.md](../GAME_DESIGN_EXPANSION.md) | 已落地 · 历史方案 | 四机甲 / 四地图 / 模式扩展需求来源 |
| [ART_OPTIMIZATION_PLAN.md](../ART_OPTIMIZATION_PLAN.md) | 已合并 · 历史参考 | 美术体系要求，细节由整合总案承载 |
| [ART_POLISH_EXECUTION_PLAN.md](../ART_POLISH_EXECUTION_PLAN.md) | 已落地 · 执行记录 | 美术质感与演出优化 |
| [UI_REDESIGN_EXECUTION_PLAN.md](../UI_REDESIGN_EXECUTION_PLAN.md) | 已落地 · 执行记录 | UI 组件化与座舱风格重设计 |

## 其他

- [README.md](../README.md) — 项目介绍、运行、操作、目录结构与推送说明
- [CHANGELOG.md](../CHANGELOG.md) — 版本变更记录
- [LICENSE](../LICENSE) — MIT 许可证
- `screenshots/` — 关键界面与战斗截图（由 E2E 冒烟脚本生成）
- `references/v32/` — 本地概念参考图（4 张，约 15MB，仅本机参考，不随仓库提交，已由 `.gitignore` 忽略）

## 文档状态约定

每份方案文档头部都带有状态块：

```text
> 状态：当前有效 / 已落地 / 已合并 / 部分落地 / 已废弃
> 最后验证：YYYY-MM-DD
> 对应模块：...
> 验收：...
```

- **当前有效**：仍在指导实现或作为规格依据；
- **已落地**：需求已全部进入代码，文档仅作历史记录，不得再把已完成项写成“待新建”；
- **已合并**：内容被更上层的总案吸收；
- **部分落地**：主干已实现，仍有明确的待办子项。
