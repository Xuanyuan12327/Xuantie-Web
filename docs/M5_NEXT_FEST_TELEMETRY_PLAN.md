# M5 Steam 新品节（Next Fest）7 天遥测与愿望单监控方案（S48）

> 状态：`BLOCKED_MARKED` · `[MARKED: 需于 Steam Next Fest 官方活动期间开启直播并连续 7 天收集真实玩家遥测与愿望单增长]`

## 1. 量化验证目标指标
| 指标名称 | 过关红线目标 | 采集来源 |
| --- | --- | --- |
| 中位试玩时长 | `≥ 25 分钟` | Steamworks Playtime Stats |
| 第 2 局主动重开率 | `≥ 45%` | `S44` `xuantie_telemetry_v1` (`second_run / first_run`) |
| Act 1 首通成功率 | `35% – 65%` | `S44` `act1_clear / act1_attempts` |
| 客户端崩溃率 | `< 1.0%` | `S44` `crashes.length / sessions` |

## 2. 异常预警响应流程
- 每日拉取匿名汇总日志并执行 `npm run analyze:telemetry`；若前 15 分钟流失率异常升高，定位卡点波次或 Boss 招式窗口进入 `S49` 快速热修。
