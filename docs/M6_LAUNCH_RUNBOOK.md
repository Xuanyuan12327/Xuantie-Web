# M6 《玄铁》1.0 全球同步发售值守与 Day-1 应急手册（S52）

> 状态：`BLOCKED_MARKED` · `[MARKED: 正式发售点击 Release 按钮及发售前 72 小时人工值守响应]`

## 1. 发售前最终点击前确认
1. 确认 Valve 终审与定价审批已呈绿灯。
2. 确认所有自动化门禁：`npm run i18n:check; npm run typecheck; npm run lint; npm test; npm run build; npm run sim:balance; npm run sim:act1; npm run sim:stress; npm run analyze:telemetry` 全部零错误通过。
3. 切换默认 Steam branch 至 `public` 并点击 Release。

## 2. 前 72 小时应急值守目标
- 崩溃率红线：`< 0.5%`
- 首周好评率目标：`≥ 85%`
- 快速热修通道：通过 `S44` 匿名崩溃堆栈摘要与 `npm run analyze:telemetry` 即时定位异常堆栈或极端卡死招式，24 小时内推送热修 Depot。
