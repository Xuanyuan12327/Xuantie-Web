# M2 Act 1 垂直切片同屏面数与平衡基准报告（S21）

> 生成命令：`npm run sim:act1`（结果文件：[act1-slice-benchmark.json](file:///d:/trae-work/steel_arena/web/artifacts/act1-slice-benchmark.json)）

## 1. 同屏三角面预算检查（Dojo + 2 玩家 + 4 杂兵 + 镇岳 Boss）
- **预算上限**：`180,000 tris`
- **实测总面数**：`113,910 tris`（**63.3% 预算占比，余量 66,090 tris**）
  - 地图场景（Dojo Arena）：`20,226 tris`
  - 玩家 1（Blade）：`16,050 tris`
  - 玩家 2（Cannon）：`29,942 tris`
  - Boss（Zhenyue 1.35× + 斗笠/披风/太刀）：`33,476 tris`
  - 4 个低模杂兵（`drone` + `turret` + `trooper` + `drone`）：`6,580 tris`（已清理复用 hero rig 的冗余骨架网格，实机节省 `~85,924 tris`）

## 2. 初始 3 机 Act 1 切片跑批结果（Seed `9001`, Risk 0）
| 机甲 | 核心 | 结果 | 总 Tick | 最终碎片 | 持有卡数 |
| --- | --- | --- | --- | --- | --- |
| `blade` | `core_striker` | 通关 (`victory`) | `2959` (`49.3s`) | `480` | `3` |
| `cannon` | `core_striker` | 通关 (`victory`) | `4386` (`73.1s`) | `480` | `3` |
| `tank` | `core_bulwark` | 通关 (`victory`) | `3983` (`66.4s`) | `480` | `3` |

## 3. 数值调优观察与待测硬件标记
- **发现**：连续两层强制精英节点（如种子 `9063`）在缺乏补给/维修前可能将低机动机体血量压至 `< 20%`，后续在 M3（`S33`）全量平衡时需控制层间残影精英连续出现概率或增加战前微回复。
- `[MARKED: Steam Deck 1280×800 中画质真机 >=40fps 实测待物理设备验证]`
