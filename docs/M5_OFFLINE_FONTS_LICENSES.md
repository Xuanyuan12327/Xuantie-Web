# M5 离线三语字体与 Electron 桌面封装授权清单（S41）

> `[MARKED: 商业字体 .woff2 实文件打包至 public/art/fonts/ 及 electron-builder 安装包签名需桌面打包机最终执行]`

## 1. 零外链离线改造验证
- 已彻底移除 [index.html](file:///d:/trae-work/steel_arena/web/index.html) 中 `fonts.googleapis.com` 与 `fonts.gstatic.com` 外部字体链接。
- 断网环境下运行零外部 HTTP/CDN 请求。

## 2. 推荐开源离线字体与授权（SIL OFL 1.1）
| 语言 / 用途 | 字体名称 | 授权协议 | 建议本地放置路径 |
| --- | --- | --- | --- |
| 简体中文正文 & HUD | Noto Sans SC (Subset WOFF2) | SIL Open Font License 1.1 | `public/art/fonts/NotoSansSC-Regular.woff2` |
| 日语正文 & HUD | Noto Sans JP (Subset WOFF2) | SIL Open Font License 1.1 | `public/art/fonts/NotoSansJP-Regular.woff2` |
| 英文科技数字 & 标题 | Orbitron / Rajdhani | SIL Open Font License 1.1 | `public/art/fonts/Orbitron-Bold.woff2` |

## 3. Electron 主进程配置（[main.cjs](file:///d:/trae-work/steel_arena/web/electron/main.cjs)）
- 启用独立显卡优先 (`force_high_performance_gpu`) 与 `ignore-gpu-blocklist`。
- 提供 `desktop:toggleFullscreen`、`desktop:setBorderless` 与 `desktop:setFpsCap`（`30/60/120/144/240`）IPC 控制。
