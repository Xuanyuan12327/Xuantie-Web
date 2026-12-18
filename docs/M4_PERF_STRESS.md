# M4 全量视听集成性能与内存释放终压报告（S39）

> 运行命令：`npm run sim:stress`（详细 JSON：[m4-perf-stress.json](file:///d:/trae-work/steel_arena/web/artifacts/m4-perf-stress.json)）

## 1. 10 轮连续切换创建 + `dispose()` 压测结果
- **测试场景循环**：`dojo` (`zhenyue_remnant`)、`deepsea` (`yuantong_deep`)、`cyber` (`lingshu_phantom`)、`lava` (`taixu_colossus`)、`armillary_finale` (`primordial_xuantie`) 各两轮（每轮含 **SkyDome + 2 名玩家 + 4 杂兵含重盾/术式机 + 对应 Boss**）。
- **三角面峰值**：`122,218 tris`（严格低于 `180,000 tris` 上限，留有 `57,782 tris` 余量）。
- **内存与场景释放**：10 轮调用 `dome.dispose() + battle.dispose() + scene.clear()` 后，`postDisposeSceneChildren === 0` 且 `postDisposeDomeChildren === 0`，零残余几何引用泄漏。
- **压测耗时**：`1,042.5ms`（10 轮完整构建与释放）。

## 2. 硬件帧率待测标记
- `[MARKED: 需在 Steam Deck / 同等核显真机上运行 full 4-act 粒子+天空盒实机压测验证 >=40fps & WebGL 堆内存长期稳定]`
