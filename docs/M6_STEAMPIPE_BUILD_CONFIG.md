# M6 SteamPipe 传包配置与 1.0 发售定价清单（S51）

> 状态：`BLOCKED_MARKED` · `[MARKED: 需使用正式 AppID/DepotID 登录 steamcmd 上传 RC 构建，并在 Steamworks 提交 Valve 终审与定价审批]`

## 1. SteamPipe VDF 清单
- 主构建清单：[app_build_100.vdf](file:///d:/trae-work/steel_arena/web/steam/app_build_100.vdf)
- Windows Depot：[depot_build_win.vdf](file:///d:/trae-work/steel_arena/web/steam/depot_build_win.vdf)
- Linux / Steam Deck Depot：[depot_build_linux.vdf](file:///d:/trae-work/steel_arena/web/steam/depot_build_linux.vdf)

## 2. 定价与首发折扣配置
- 国区推荐定价：`¥48 – ¥58`
- 海外（USD）基础定价：`$12.99 – $14.99`
- 首发折扣：`10% Launch Discount`（持续 14 天）
- 打包验证顺序：`npm run build` -> Electron/Steamworks 封装目录填入 VDF `contentroot` -> `steamcmd +run_app_build steam/app_build_100.vdf`。
