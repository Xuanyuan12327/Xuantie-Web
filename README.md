# Xuantie-Web / VANTA — 玄铁 · 钢铁角斗场 3D

> Xuantie-Web / VANTA — a stylized 3D mech arena fighter with vertical combat, local AI, training lab and WebRTC PvP.

一个用 Three.js 打造的 3D 机甲竞技场格斗游戏：四台定位迥异的机体、四张主题地图、真正的立体空战（二段跳 / 空中冲刺 / 快速下落 / 悬停 / 跳板 / 气流 / 移动平台）、本地 AI、训练场、波次试炼（PvE）、自定义规则工坊与 WebRTC 联机。

![标题界面](docs/screenshots/title.png)
![熔岩角斗场战斗](docs/screenshots/battle_lava.png)

## 功能

- **四台机体**：赤刃（均衡近战）、雷炮（远程炮击 + 悬停）、铁壁（重装格挡 + 蓄力高跳）、疾影（双空冲刺客）。每台拥有普攻、Q/E/R 技能、超载（OD）与连招爆发、抓取破防、精准弹反。
- **四张地图**：熔岩铸钢、深海耐压舱、赛博数据桥、武道庭院，各自拥有独立的障碍、机关、平台与主题化视觉。
- **立体战斗**：单向平台、移动平台、跳板、上升气流、喷口机关；快速下落、空中冲刺、悬停推进、下落攻击与平台蹬墙。
- **多种模式**：单人对战（三档 AI 难度）、试炼场（木桩 / 连招）、PvE 波次挑战（含精英与 Boss、三档风险、局内强化三选一）、回放（v2 协议，带校验点与状态哈希）、WebRTC 联机（房间信令码，协议 v2 握手与快照校验）。
- **训练与数据**：连招试炼、帧数据与伤害统计、战绩与生涯、成就、赛季等级、分享卡片。
- **自定义工坊**：可视化编辑对局规则（伤害 / 冷却 / 能量倍率、关闭机关、生命倍率、BO1/3/5、种子），可分享规则码、导入导出存档。
- **可访问性与体验**：全局焦点陷阱与 `focus-visible` 焦点环、纯键盘可完成全流程、过场跳过、窄窗口 HUD 防重叠、多分辨率自适应、音频在首次用户手势后才解锁。
- **性能**：画质分档（高 / 低）、细节分级、着色器预热、GPU/帧时间监控（开发模式 `window.__vanta.getPerf()`）、资源按需加载与释放探针。

## 在线 / 本地运行

### 环境要求

- Node.js **20 LTS 或更高**（开发与测试使用 Node 22 / 24）
- npm 10+
- 支持 WebGL2 的现代桌面浏览器（Chrome / Edge / Firefox / Safari）

### 本地启动

```bash
npm ci            # 安装锁定依赖
npm run dev       # 启动开发服务器 http://127.0.0.1:5173/
npm run build     # 类型检查 + 生产构建，产物在 dist/
npm run preview   # 本地预览生产构建
```

构建产物为纯静态文件（`base: './'`），可直接部署到任意静态托管（GitHub Pages、Netlify、Vercel、Nginx 或本地静态服务器）。

### 测试与门禁

```bash
npm run typecheck   # tsc --noEmit（严格模式）
npm run lint        # ESLint 9 flat config
npm test            # Vitest 单元测试（模拟 / 协议 / 存档 / 回放 / 地图 / AI / PvE）
npm run audit:assets  # 资源审计（错误阻断），输出 artifacts/asset-audit.json 与 asset-manifest.json
npm run build       # 构建同时执行资源审计并内嵌 asset-manifest.json
npm run test:e2e    # 浏览器端到端冒烟（需要本机 Chrome/Chromium，可选 CHROME_PATH）
```

## 操作说明

| 动作 | 键位 |
| --- | --- |
| 移动 | `W` `A` `S` `D` |
| 瞄准 / 攻击方向 | 鼠标（或方向键辅助） |
| 普通攻击 | 鼠标左键 / `J` |
| 跳跃（长按高跳 / 悬停） | `Space` |
| 冲刺（空中冲刺） | `Shift` |
| 快速下落 | `Ctrl` |
| 技能 Q / E / R | `Q` / `E` / `R` |
| 抓取 / 破防 | `F` |
| 超载 / 连招爆发 | `X` |
| 锁定目标 | `T` / 鼠标中键 |
| 格挡 / 弹反 | 鼠标右键（按住） |
| 交互 / 确认 / 跳过 | `Enter` / `F` |
| 暂停 / 返回 | `Esc` |

键位可在「设置 → 按键绑定」中自定义，方向键同样支持；界面提示由统一键位映射生成。

## 技术栈

- **渲染**：Three.js r170（WebGL2）、自研程序化机甲与地图构建器、后处理（Bloom / 色调映射 / 分级）、粒子与 VFX 事件总线、程序化音频（WebAudio 合成，无外部音频依赖）
- **模拟**：固定步长 60Hz 确定性战斗模拟、带种子的 `Rng`、状态哈希与回放校验
- **网络**：WebRTC DataChannel + 手动信令码；协议 v2（版本握手、序列号 / 确认、快照校验、限长）
- **界面**：原生 TypeScript 组件化 UI（无框架），CSS 变量主题，图标字体子集化
- **工程**：Vite 6、TypeScript 5.6（strict）、Vitest 3、ESLint 9、GitHub Actions

## 目录结构

```text
web/
├─ src/
│  ├─ main.ts                 # 入口：启动、主循环、界面编排、DEV 调试句柄
│  ├─ battle.ts               # 战斗编排：固定步进、回放录制/回放、状态哈希、快照
│  ├─ config.ts               # 机甲 / 地图 / 难度 / 规则数据
│  ├─ ai.ts                   # AI（种子化 RNG、难度行为参数）
│  ├─ net.ts / netcode/       # WebRTC 联机与协议 v2（protocol.ts）
│  ├─ audio.ts                # 程序化音频引擎（手势解锁、可见性挂起）
│  ├─ physics/                # 垂直运动、碰撞等物理模块
│  ├─ sim/                    # Rng、Rules、Version（状态哈希）、Analytics
│  ├─ combat/                 # 帧数据与战斗动作
│  ├─ pve/                    # 波次试炼数据与规则
│  ├─ training/               # 训练场
│  ├─ editor/                 # 自定义地图 / 规则校验与编解码
│  ├─ meta/                   # 存档、战绩、回放（v2）、分享卡片、赛季
│  ├─ io/Storage.ts           # 存储服务（容错、内存回退、导入导出）
│  ├─ perf/PerfMonitor.ts     # 帧时间与 GPU 计数监控
│  ├─ maps/                   # 四张地图的场景与主题
│  ├─ art/                    # 机甲构建器、材质、灯光、后期、粒子、垂直套件
│  ├─ camera/                 # 战斗镜头装置
│  ├─ ui/                     # UI 组件、菜单、HUD、主题、焦点管理
│  └─ style.css
├─ public/art/                # 运行时资源（字体、贴花、粒子、头像、地图插画、植被）
├─ scripts/                   # 资源审计、资源生成、字体子集化、E2E 冒烟
├─ tests/                     # Vitest 单元测试
├─ docs/                      # 设计文档、截图、文档索引
├─ .github/                   # CI 工作流、Issue / PR 模板
├─ PROJECT_COMPREHENSIVE_AUDIT_PLAN.md  # 综合审计与整改计划
└─ vite.config.ts / vitest.config.ts / eslint.config.js / tsconfig.json
```

## 资源与版权

- **代码**：MIT License（见 [LICENSE](LICENSE)）。
- **模型与贴图**：机甲、地图、特效全部由 `src/art` / `src/maps` 程序化生成；`public/art` 下的 UI 插画、头像、贴花、粒子与植被贴图由 `scripts/gen-art-assets.mjs` 生成并随仓库分发。
- **字体**：`public/art/fonts/fusion-pixel-12px-monospaced-zh_hans.woff2` 为子集化后的 Fusion Pixel 字体（SIL Open Font License 1.1）。
- **音频**：全部由 WebAudio 实时合成，无第三方音频素材。
- **依赖**：Three.js（MIT）。

## 开发说明

- `window.__vanta` 仅在开发模式（`import.meta.env.DEV`）注入，用于自动化验证（`getState` / `getBattle` / `getAudio` / `getPerf` / `leakProbe` 等），生产构建中会被移除。
- 资源审计把 `missing`、`duplicate`、`oversize` 视为构建错误（`npm run build` 会失败），`unused`、`naming` 仅报告；构建产物 `dist/asset-manifest.json` 记录每个资源的哈希、字节数、尺寸、类型、引用源码与版本。
- 回放使用 v2 协议：输入按位打包定点化，每 600 步写入校验点，结束时写入最终状态哈希；旧版 v1 回放会在列表标记为「不兼容」。
- 联机使用协议 v2：`hello / hello-ok / hello-err` 握手校验版本，`seq / ack` 单调校验，快照与输入均经过字段级清洗和长度限制，邀请码前缀为 `VSO2.`（邀请）与 `VSA2.`（应答）。

## 路线图

- [x] v2.1.0：综合审计整改（测试 / CI / 资源审计 / HUD 自适应 / 可访问性 / 音频手势 / 回放与联机协议 v2 / 独立仓库化）
- [ ] 正式 GLB 管线与骨骼动画（接口与注册表已预留）
- [ ] 手柄（Gamepad API）映射与触屏操作配置
- [ ] 在线排行榜与回放分享服务
- [ ] 手柄振动与更多地图

## 推送到 GitHub（首次）

仓库已初始化为独立本地仓库（分支 `main`，首个根提交 + 标签 `v2.1.0`），尚未配置任何远端。使用你的 GitHub 账号创建**新的空私有仓库** `Xuantie-Web` 后执行：

```bash
gh repo create Xuantie-Web --private --source=. --remote=origin --push   # 方式 A：已安装 gh
# 方式 B：手动创建空仓库后
git remote add origin https://github.com/<你的用户名>/Xuantie-Web.git
git push -u origin main
git push origin v2.1.0
```

推送前请确认：

```bash
git remote -v        # 仅指向新的 Xuantie-Web 仓库
git log --oneline    # 仅包含 Web 项目的提交历史
git status           # 无未提交的大体积构建产物
```

建议在仓库设置中开启分支保护（要求 CI 通过后才允许合并到 `main`），Release 时按 `vMAJOR.MINOR.PATCH` 打标签并附构建产物与变更说明（见 [CHANGELOG.md](CHANGELOG.md)）。
