# Xuantie-Web / VANTA — 玄铁 · 钢铁角斗场 3D

> Xuantie-Web / VANTA — a stylized 3D mech arena fighter with vertical combat, local AI, training lab and WebRTC PvP.

一个用 Three.js 打造的 3D 机甲竞技场格斗游戏：七台定位迥异的机体、四张主题地图、真正的立体空战（二段跳 / 空中冲刺 / 快速下落 / 悬停 / 跳板 / 气流 / 移动平台）、本地 AI、训练场、波次试炼（PvE）、自定义规则工坊与 WebRTC 联机。

![标题界面](docs/screenshots/title.png)
![熔岩角斗场战斗](docs/screenshots/battle_lava.png)

## 功能

- **七台机体**：赤刃（均衡近战）、雷炮（远程炮击 + 悬停）、铁壁（重装格挡 + 蓄力高跳）、疾影（双空冲刺客）、猎隼（远距狙击 + 隼眼标记 + 长轨贯穿）、炽砧（熔炉热量 + 重拳破防 + 落锤灼烧区）、荒狼（猎杀印记 + 三段爪击 + 月下围猎）。每台拥有普攻、Q/E/R 技能、专属被动、超载（OD）与连招爆发、抓取破防、精准弹反。
- **四张地图**：熔岩铸钢、深海耐压舱、赛博数据桥、武道庭院，各自拥有独立的障碍、机关、平台与主题化视觉。
- **立体战斗**：单向平台、移动平台、跳板、上升气流、喷口机关；快速下落、空中冲刺、悬停推进、下落攻击与平台蹬墙。
- **多种模式**：单人对战（三档 AI 难度）、试炼场（木桩 / 连招）、PvE 波次挑战（含精英与 Boss、三档风险、局内强化三选一）、回放（v2 协议，带校验点与状态哈希）、WebRTC 联机（**房间码快速连接**：房主建房出一个 4 位房间码，朋友输码即连；信令服务不可用时自动退回**手动信令码**兜底；协议 v2 握手与快照校验）。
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
npm run signal    # 可选：本地信令服务（房间码联机用），监听 0.0.0.0:8787，端口可用 SIGNAL_PORT 覆盖
```

构建产物为纯静态文件（`base: './'`），可直接部署到任意静态托管；**主入口为 GitHub Pages：`https://xuanyuan12327.github.io/Xuantie-Web/`**（推送 `main` 自动部署），国内静态镜像为后续可选加速，详见下文「[部署与发布](#部署与发布)」。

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
- **网络**：WebRTC DataChannel（对局数据 P2P 直连）+ 房间码 HTTP 信令（`scripts/signal-server.mjs`，零依赖、可自部署；失败自动退回手动信令码）；协议 v2（版本握手、序列号 / 确认、快照校验、限长）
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
│  ├─ net.ts / netcode/       # WebRTC 联机、协议 v2（protocol.ts）与房间码信令客户端（signalChannel.ts）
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
├─ scripts/                   # 资源审计、资源生成、字体子集化、E2E 冒烟、信令服务（signal-server.mjs）
├─ tests/                     # Vitest 单元测试
├─ docs/                      # 设计文档、截图、文档索引
├─ deploy/                    # 信令服务部署样例（systemd unit、Nginx 反代）
├─ .github/                   # CI / Pages 工作流、Issue / PR 模板
├─ PROJECT_COMPREHENSIVE_AUDIT_PLAN.md  # 综合审计与整改计划
└─ vite.config.ts / vitest.config.ts / eslint.config.js / tsconfig.json
```

## 资源与版权

- **代码**：MIT License（见 [LICENSE](LICENSE)）。
- **模型与贴图**：四台机甲模型由 [Blender](https://www.blender.org/) 源文件导出为 GLB（`public/art/mechs/mech_<id>.glb`，重导出脚本 `scripts/blender-mech-export.py`），运行时由 `src/art/mechs/GlbMech.ts` 装配到 `MechKit` 关节骨架并复用 `MechMatSet` 材质 / 队伍描边 / 受击与能量效果；`src/art/mechs/builders/*` 为 GLB 缺失时的程序化兜底。地图与特效仍由 `src/art` / `src/maps` 程序化生成；`public/art` 下的 UI 插画、头像（`scripts/art-export-mechs.mjs` + `scripts/blender-keyart.py` 从游戏内机甲渲染）、贴花、粒子与植被贴图随仓库分发。
- **字体**：`public/art/fonts/fusion-pixel-12px-monospaced-zh_hans.woff2` 为子集化后的 Fusion Pixel 字体（SIL Open Font License 1.1）。
- **音频**：全部由 WebAudio 实时合成，无第三方音频素材。
- **依赖**：Three.js（MIT）。

## 开发说明

- `window.__vanta` 仅在开发模式（`import.meta.env.DEV`）注入，用于自动化验证（`getState` / `getBattle` / `getAudio` / `getPerf` / `leakProbe` 等），生产构建中会被移除。
- 资源审计把 `missing`、`duplicate`、`oversize` 视为构建错误（`npm run build` 会失败），`unused`、`naming` 仅报告；构建产物 `dist/asset-manifest.json` 记录每个资源的哈希、字节数、尺寸、类型、引用源码与版本。
- 回放使用 v2 协议：输入按位打包定点化，每 600 步写入校验点，结束时写入最终状态哈希；旧版 v1 回放会在列表标记为「不兼容」。
- 联机使用协议 v2：`hello / hello-ok / hello-err` 握手校验版本，`seq / ack` 单调校验，快照与输入均经过字段级清洗和长度限制，邀请码前缀为 `VSO2.`（邀请）与 `VSA2.`（应答）。
- 联机连接走「房间码」便捷流程，底层仍是同一套 WebRTC 握手：房主把 `offer` 交信令服务换 4 位房间码（字符集 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`，32 字符、剔除易混的 `I` `O` `0` `1`；TTL 120s），客机输码取 `offer`、回 `answer`，双方拿到信令即离开信令服务、对局数据仍走 P2P。信令只中转 SDP，不接触对局数据。
- 任何一步失败（信令服务不可达 / 房间过期 / 应答超时 / 限流）都会提示原因并自动展开「手动信令码」折叠区，两条路径共用同一套握手与快照校验逻辑，不阻断联机。
- 本地调试房间码：`npm run signal`（`scripts/signal-server.mjs`，端口 `SIGNAL_PORT`，默认 8787）配合 `npm run dev`——开发服务器把同源 `/signal` 代理到 `127.0.0.1:8787`（代理配置见 `vite.config.ts`）。
- 构建期网络环境变量（均可选，不配即用默认值）：`VITE_SIGNAL_URL`（信令前缀，默认同源 `/signal`）、`VITE_STUN_URLS`（逗号分隔，覆盖内置 STUN 列表——默认含 google 两个、`stun.miwifi.com`、`stun.qq.com`）、`VITE_TURN_URL`（可逗号分隔多条）/ `VITE_TURN_USER` / `VITE_TURN_CRED`（三者齐备才注入 TURN，否则不注入 ICE 配置）。接口与变量命名以 `scripts/signal-server.mjs`、`src/netcode/signalChannel.ts` 及 [ONLINE_PLAY_DEPLOY_PLAN.md](ONLINE_PLAY_DEPLOY_PLAN.md) 为准。

## 路线图

- [x] v2.1.0：综合审计整改（测试 / CI / 资源审计 / HUD 自适应 / 可访问性 / 音频手势 / 回放与联机协议 v2 / 独立仓库化）
- [x] v2.2.0：对战细节与首页/HUD 美术迭代（下砸闭环、3D 瞄准、输入队列/帧数据、训练实验室、机库舞台与 HUD 网格、镜头重写）
- [x] v2.3.0：全面体验与美术迭代（受击暖白热光、血条残影语义、结算评级徽章、选机滚动提示、训练下砸/缓冲诊断与输入历史、疾影对空、three 独立分包）
- [x] 新机甲建模替换：四台机甲换用重新设计的模型（GLB 关节组 + 动态子组，程序化构建器保留兜底），选机 / HUD 头像重渲
- [x] 新角色扩充：新增猎隼（远距狙击）、炽砧（熔炉重装）、荒狼（游斗刺客）三台机甲，含 GLB 模型、头像、被动与 Q/E/R 技能、AI、PvE 强化与训练场试炼
- [ ] 正式 GLB 管线与骨骼动画（当前为刚体关节组 GLB + 程序化动画，蒙皮骨骼动画待后续）
- [ ] v2.4.0：联机房间码信令与 GitHub Pages 发布（方案见 [ONLINE_PLAY_DEPLOY_PLAN.md](ONLINE_PLAY_DEPLOY_PLAN.md)；文档与部署配置已就绪，待上线验证）
- [ ] 在线排行榜与回放分享服务
- [ ] 更多地图
- [x] ~~手柄（Gamepad API）映射、手柄振动与触屏操作配置~~ — 已确定不做（2026-12-17）

## 部署与发布

### 远端仓库与版本

- 远端：`https://github.com/Xuanyuan12327/Xuantie-Web`（`main` 分支 + 标签 `v2.1.0` / `v2.2.0` / `v2.3.0`）。
- 产物：纯静态 `dist/`（`base: './'` 相对路径、无前端路由、无服务端渲染），任意静态托管都能直接托管；`dist/asset-manifest.json` 随构建产出记录资源清单。
- 版本：语义化版本，格式 `vMAJOR.MINOR.PATCH`；`main` 始终可发布，每次发版打 tag 并更新 [CHANGELOG.md](CHANGELOG.md)。
- 分发策略（2026-12-17 决议，用户改定）：**GitHub Pages 为主入口**——固定地址 `https://xuanyuan12327.github.io/Xuantie-Web/`，复用现有仓库与 Actions，零成本零运维；**国内静态镜像为后续可选加速**（见「可选：国内加速镜像」）。（Vercel / Netlify / itch.io 国内访问不稳定或被限，不作入口。）
- 推荐节奏：`main` 推送 → GitHub Pages 自动部署（主入口，`.github/workflows/pages.yml`）；打 `v*` 标签同样触发部署（正式发版口径）；随时可在 Actions 手动 `workflow_dispatch` 重发。信令服务（房间码联机）独立部署，与静态站发布互不阻塞。

### 发布前检查单（门禁）

```bash
npm run typecheck                 # tsc --noEmit（strict）
npm run lint                      # ESLint 9 flat config
npm test                          # Vitest 全量单测
npm run build                     # tsc --noEmit && vite build（内含资源审计，missing / duplicate / oversize 直接失败）
npm run audit:assets              # 资源审计报告 → artifacts/asset-audit.json 与 artifacts/asset-manifest.json
NODE_OPTIONS= npm run test:e2e    # 浏览器端到端冒烟（沙箱环境清空 NODE_OPTIONS，避免 safe-delete shim 干扰）
```

- [ ] 上述 6 条全绿（CI 同步执行：`.github/workflows/ci.yml` 的 quality + e2e，含多分辨率截图对比）
- [ ] 本地 `npm run preview` 手动冒烟：首页 → 选机 → 对战 → 结算；联机分别走「房间码」与「手动信令码」两条路径（房间码需信令服务可达）
- [ ] `CHANGELOG.md` 已记录本次变更；README 版本 / 路线图同步；`docs/README.md` 索引状态同步
- [ ] 版本号只在发版提交里更新（`package.json` 与 tag 一致）
- [ ] 提交 `main` → 打 `vMAJOR.MINOR.PATCH` 标签 → `git push origin main --tags`
- [ ] 发布后确认 Pages 可访问：`curl -I https://xuanyuan12327.github.io/Xuantie-Web/` 返回 200，打开页面为新版本（必要时在 Actions → Deploy GitHub Pages 里确认 build / deploy 两个 job 均成功）

> 回滚：静态入口按版本回滚——revert 提交（或切回上一个 `v*` 标签的 commit）推送 `main` 即重新部署；也可在 Actions → Deploy GitHub Pages 里对旧 tag / 旧提交手动 `workflow_dispatch` 重发。若启用了国内镜像，按同版本重新部署即可。信令服务不持有对局数据，回退静态站版本无需同步回滚它。

### 主入口：GitHub Pages

免费静态托管，固定访问地址：**`https://xuanyuan12327.github.io/Xuantie-Web/`**（仓库 public、`base: './'` 相对路径，无需为子路径改构建配置）。

部署由 `.github/workflows/pages.yml` 完成：`push` 到 `main`、推送 `v*` 标签、或手动 `workflow_dispatch` 触发 → `npm ci` → `npm run build` → 校验 `dist/index.html` 与 `dist/asset-manifest.json` → 上传 `dist/` → 部署 Pages。权限 `contents: read` / `pages: write` / `id-token: write`，`concurrency.group: pages` 且不取消进行中的部署。

- **启用（一次性，人工）**：仓库 Settings → Pages → Build and deployment → Source 选择 **GitHub Actions**；等价命令（需要仓库 admin 权限的 token）：
  ```bash
  gh api -X POST repos/Xuanyuan12327/Xuantie-Web/pages -f build_type=workflow
  ```
- **首次上线**：`pages.yml` 推到 `main` 后，在 Actions 里对 `Deploy GitHub Pages` 手动 `Run workflow` 一次（或直接打 `v2.4.0` 标签）；之后每次合并 `main` 自动更新，无需再手动操作。
- **缓存 / 路由**：纯静态无前端路由，不需要 SPA history fallback；`index.html` 短缓存、文件名带 hash 的 `assets/*` 长缓存由 Pages 默认策略处理即可。
- **该工作流只负责「构建 + 发布」，不替代质量门**：typecheck / lint / 单测 / E2E 由 `.github/workflows/ci.yml` 承担（`main` 与 `v*` 标签同样触发 CI）。
- **构建期网络变量（可选）**：仓库 Settings → Secrets and variables → Actions 里配置 Variables `VITE_SIGNAL_URL` / `VITE_STUN_URLS` / `VITE_TURN_URL` / `VITE_TURN_USER` 与 Secret `VITE_TURN_CRED`，`pages.yml` 会把它们传进 `npm run build`；不配置时为空，前端按「未配置」走默认（同源 `/signal`、内置 STUN、不下发 TURN）。
- **注意**：分享页面与联机链接时用上面的固定地址；若朋友所在网络访问 `github.io` 不稳定，见下节。

### 可选：国内加速镜像（后续）

若部分国内网络访问 `github.io` 不稳定，可把 `dist/` 原样接到国内静态托管（腾讯云 **EdgeOne Pages**、Cloudflare Pages 等）作为**可选镜像**，不改代码、与 Pages 同源产物，**不阻塞本轮上线**：

| 项 | EdgeOne Pages 参考值（以控制台实际界面为准） |
| --- | --- |
| 前置 | 腾讯云账号实名认证；连接 Git 仓库 `Xuanyuan12327/Xuantie-Web` 并授权 |
| 生产分支 | `main` |
| 构建命令 | `npm ci && npm run build` |
| 输出目录 | `dist` |
| Node 版本 | 20 及以上（推荐 22） |
| 环境变量 | 同上（`VITE_SIGNAL_URL` / `VITE_STUN_URLS` / `VITE_TURN_*`），按需填写 |
| 备选上传 | 不接 Git 时本地 `npm ci && npm run build`，手动上传 `dist/`（`index.html` 置于站点根） |

默认域名国内可直接访问；绑定自定义域名通常需要 ICP 备案。镜像站上线后记得同样回归一次「房间码 + 手动信令码」联机（`VITE_SIGNAL_URL` 指向的 HTTPS 信令端点需对镜像域名可达）。

### 信令服务部署（「房间码」联机所需，可选）

房间码只是把「手动复制两轮 SDP 信令码」换成「输入 4 位码」，对局数据仍走 WebRTC P2P DataChannel、联机协议版本不变；信令服务只短暂中转 SDP（房间 TTL 120s，过期或关闭即释放），不接触对局数据。

- 服务端：`scripts/signal-server.mjs` —— 单文件、Node 内置 `http`、**零第三方依赖**；纯 HTTP 短轮询（不用 WebSocket），路由前缀 `/signal`（含 `/signal/health` 健康检查）；请求体上限 48KB；每 IP 分读写两个限流桶（写请求 30 次/分钟、读请求 240 次/分钟），房间总数上限默认 500；响应自带 CORS 头（`Access-Control-Allow-Origin: *`）与 `Cache-Control: no-store`。
- 本地：`npm run signal`（即 `node scripts/signal-server.mjs`）监听 `0.0.0.0:8787`，端口用唯一服务端环境变量 `SIGNAL_PORT` 覆盖；`npm run dev` 把同源 `/signal` 代理到 `http://127.0.0.1:8787`（配置见 `vite.config.ts`）。生产机上请用安全组 / 防火墙挡住 8787，对外只走 443 反代。
- **不部署也照常可用**：静态站一切照常，联机走「手动信令码」；房间码入口失败时会提示原因并自动展开手动码兜底，不阻断联机。

#### 步骤（任意 Node 22 主机 / VPS，如腾讯云轻量，推荐）

1. 准备一台有公网 IP 的 Linux 服务器，安装 **Node 22**（nvm 或发行版仓库均可），并把一个域名（如 `signal.example.com`）解析到该 IP。
2. 部署脚本与 systemd 单元（样例：[`deploy/vanta-signal.service`](deploy/vanta-signal.service)）：

   ```bash
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin vanta
   sudo mkdir -p /opt/vanta-signal
   sudo cp -r scripts /opt/vanta-signal/
   sudo chown -R vanta:vanta /opt/vanta-signal
   sudo cp deploy/vanta-signal.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now vanta-signal
   systemctl status vanta-signal      # 应为 active (running)
   journalctl -u vanta-signal -f      # 查看日志
   ```

3. 反代与 HTTPS（样例：[`deploy/nginx-signal.conf`](deploy/nginx-signal.conf)）：`/signal/` → `http://127.0.0.1:8787/signal/`，请求体上限 64k（服务端 48k + 余量），关闭响应缓冲、`Cache-Control: no-store`；证书用 certbot 申请（按实际域名与证书路径改写样例）。

   ```bash
   sudo cp deploy/nginx-signal.conf /etc/nginx/conf.d/vanta-signal.conf   # 先改 server_name / 证书路径 / 目录
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. 接起来（二选一）：
   - **独立子域信令 + GitHub Pages 静态站（主入口，推荐）**：仓库 Settings → Secrets and variables → Actions → **Variables** 新增 `VITE_SIGNAL_URL=https://signal.example.com/signal`，再重跑一次 `Deploy GitHub Pages`（或推送 `main`）重新构建。服务端所有响应已自带 CORS 头（含 `OPTIONS` 预检 204），**Nginx 就不要再加一份**（重复头会被浏览器拒绝）——`deploy/nginx-signal.conf` 里的 CORS 注释块保持注释即可。若启用了国内镜像，记得给镜像站同样配一份构建变量。
   - **同域同机（自托管兜底）**：一台 Nginx 同时托管 `dist/` 并反代 `/signal/`，前端不设 `VITE_SIGNAL_URL`（走默认同源 `/signal`），没有跨域问题；适合不启用 Pages、完全自托管的场景。

5. 自检（先本机，再经反代）：

   ```bash
   curl -i http://127.0.0.1:8787/signal/health          # 200 {"ok":true,"rooms":<n>}
   curl -i http://127.0.0.1:8787/signal/room/AAAA       # 404 {"ok":false,"error":"room_not_found"}
   curl -i https://signal.example.com/signal/health     # 反代与证书通了同上
   ```

   建/查房间失败时的错误码：`room_not_found` 404、`room_expired` 410、`room_taken` 409、`rate_limited` 429（房间容量满时附 `reason: "room_capacity"`）、`too_large` 413、`bad_request` 400；成功创建为 201（`{"ok":true,"code":"XXXX","expiresAt":<ms>}`）。
6. 容错：服务端状态全在进程内存、无共享存储，可同机多端口起多实例由负载均衡轮询；单机故障时客户端自动退回手动信令码。

#### 可选：TURN 中继（跨网 / 对称 NAT 打不通时）

- 同一台机器可装 coturn，开放 3478/UDP（受限网络可再加 5349/TLS）。关键配置示意：`listening-port=3478`、`realm=signal.example.com`、`user=vanta:<强密码>`、`min-port=49160`、`max-port=49200`。
- 前端构建期注入：`VITE_TURN_URL=turn:signal.example.com:3478`（可逗号分隔多条）、`VITE_TURN_USER`、`VITE_TURN_CRED`——写在仓库 Actions Variables / Secret（`VITE_TURN_CRED`）或本地 `.env.local`；三者齐备才注入 ICE 配置，缺一不注入。
- 注意：这些值会打进前端产物，建议为前端单开一个**仅能使用 TURN** 的账号并加流量配额 / 限速；TURN 会真实消耗服务器转发流量。连接失败时界面提示换网络或配置 TURN。

#### 不采用的路子

- 云函数（SCF）/ EdgeOne Pages Functions：需要外部 KV 存储或实例粘性，复杂度更高，暂不采用。
- 自建中转服务器承载对局流量：不做，对局数据始终 P2P。
