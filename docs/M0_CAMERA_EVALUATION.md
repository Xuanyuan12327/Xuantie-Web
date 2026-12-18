# M0 `S01` 三视角对比评估报告

> 生成日期：2026-12-18 · 关联代码：[ThirdPersonActionController.ts](file:///d:/trae-work/steel_arena/web/src/camera/ThirdPersonActionController.ts) / [FirstPersonController.ts](file:///d:/trae-work/steel_arena/web/src/camera/FirstPersonController.ts) / [BattleCameraRig.ts](file:///d:/trae-work/steel_arena/web/src/camera/BattleCameraRig.ts)

## 1. 几何与动作肉鸽可见性对比

| 评估维度 | 第一人称 (`fp`) | 第三人称越肩 (`tps`) | 战术俯视 (`arena`) |
| --- | --- | --- | --- |
| **高台跳台落点可见度** | 脚下平台边缘与落点遮挡较重，需低头看脚 | 右后上方 4.8m 弹簧臂完整展示机体脚下阴影与台面边缘 | 俯视全局最佳，但多敌同屏时拉远导致机体占比下降 |
| **背后机关 / 侧翼敌机预警** | 横向 FOV 76°，侧后激光/多敌合围易盲区 | 机体前身+周边 3.5m 地面投影同时可见，防背刺更强 | 全局可见，但缺少近身动作压迫感与精准指向射击手感 |
| **Boss 抬手前摇 & 弹反读招** | 贴身白金/红危压迫感最强，但近身易被巨型模型糊脸 | 既能看清 Boss 全身抬手/地火/星芒，又保留指针瞄准精度 | 中远距离可读，但垂直空战高低差判断偏弱 |
| **弹簧臂防穿墙** | 不适用 | 已接入 `resolveSpringArmDistance()` AABB 碰撞回弹（最小 1.2m） | 仅做平台微调 |

## 2. 工程定型建议

1. **PvE 主线 / 双人共斗 / Boss 战默认推荐 `tps`（越肩动作视角）**，兼顾高台跳跃落点、周边多敌预警、Boss 抬手可读性与指向瞄准。
2. **1v1 竞技场 / 传统模式保留 `fp` 与 `arena` 支持**，统一通过 `KeyV` 在三视角之间瞬切（已在 `src/main.ts` 接入）。

## 3. 人工实测标记

- `[MARKED: 需组织 3–5 名真人玩家在实机录制并盲测确认手感]`：代码层原型与自动化几何单测已就绪；高台跳跃+周期激光+2敌测试局的真人盲测误触率统计需由人类测试员在实机浏览器运行后补录数据。
