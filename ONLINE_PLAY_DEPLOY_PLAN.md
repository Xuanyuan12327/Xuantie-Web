# 联机便捷化与 GitHub Pages 发布方案（ONLINE PLAY & DEPLOY PLAN）

> 状态：当前有效 · 待实施（v2.4.0 规划）
> 最后验证：2026-12-17
> 对应模块：`src/net.ts`、`src/netcode/`、`src/main.ts`、`index.html`、`scripts/signal-server.mjs`、`.github/workflows/`
> 验收：见文末验收清单

## 1. 方向决议（2026-12-17）

| 事项 | 决议 |
| --- | --- |
| 手柄（Gamepad API） | **不做**，从路线图移除 |
| 触屏操作 | **不做**，从路线图移除（目标平台为桌面 WebGL2 浏览器） |
| 联机便捷化 | **房间码信令 + 手动信令码兜底**：极轻 HTTP 信令服务只交换 SDP，对局数据仍走 WebRTC P2P 直连 |
| 分发/发布 | **GitHub Pages 为主入口**（2026-12-17 用户改定；复用现有仓库与 Actions，零成本零运维）；国内云镜像为后续可选加速 |

原则：**不动联机数据面**（WebRTC DataChannel + 联机协议 v2 的信封/握手/快照逻辑），房间码只是把"手动复制两轮 SDP 码"换成"输一个 4 位码"。

## 2. 现状（实测 2026-12-17）

- 联机：房主「生成邀请码」得 `VSO2.` 长码 → 对方粘贴到加入页生成 `VSA2.` 应答码 → 发回房主 → 房主粘贴完成连接。**4 步复制粘贴**。
- ICE：仅 3 个 STUN（`stun.l.google.com:19302`、`stun1.l.google.com:19302`、`stun.miwifi.com:3478`），**无 TURN**；Google STUN 国内基本不可达，跨网/对称 NAT 下穿透成功率低。
- 分发：`base: './'` 纯静态产物（`dist/`），无任何部署配置；GitHub Pages 未启用；本机无云账号凭证。
- 依赖：运行时仅 `three`；无 WebSocket/服务端依赖。

## 3. 分发与发布

### 3.1 主入口：GitHub Pages
- 固定地址：`https://xuanyuan12327.github.io/Xuantie-Web/`（仓库 public、`base: './'` 相对路径，无需改构建配置）。
- workflow `.github/workflows/pages.yml`：`push` 到 `main` 或推送 `v*` 标签或手动 `workflow_dispatch` → `npm ci && npm run build` → 上传并部署 `dist/`。
- 启用：仓库 Settings → Pages → Source 选 **GitHub Actions**；或 API `gh api -X POST repos/Xuanyuan12327/Xuantie-Web/pages -f build_type=workflow`（主理人可代执行）。
- 首发：推送 workflow 到 `main` 后手动触发一次（或打 `v2.4.0` 标签）即上线；每次合并 `main` 自动更新。
- 说明：纯静态无路由，无需 history 回退；`index.html` 短缓存、带 hash 的 `assets/*` 长缓存由 Pages 默认处理即可。

### 3.2 可选：国内加速镜像（后续）
- 若国内部分网络访问 `github.io` 不稳定，可把 `dist/` 原样接到国内静态托管（腾讯云 EdgeOne Pages / Cloudflare Pages 等，构建命令 `npm ci && npm run build`、输出目录 `dist`），与 Pages 同源产物，不改代码；不阻塞本轮上线。
- 不选 Vercel / Netlify / itch.io 作为入口：国内访问不稳定或被限。

## 4. 联机便捷化：房间码信令

### 4.1 目标体验
房主点「创建房间」→ 界面显示 **4 位房间码 + 房间链接** → 朋友打开同一网址，输入房间码 → 自动完成 SDP 交换 → 进入选机/对局。
手动信令码 UI 保留在「高级 / 手动连接」折叠区，作为信令服务不可用或极端网络下的兜底。

### 4.2 架构
- **信令面**：纯 HTTP 短轮询（不用 WebSocket 长连接），无状态部署友好，任何 serverless/轻量服务器都能跑。
- **数据面**：现有 WebRTC DataChannel，协议 v2 不变；`NET_PROTOCOL_VERSION`、`VSO2./VSA2.` 格式均不变。
- 房间码：4 位 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`（32 字符、剔除易混字符），TTL 120s，过期/关闭即释放；服务端按 IP 限流 + 房间数上限。

### 4.3 HTTP API（前缀 `/signal`）
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/signal/room` | 房主创建：提交 `{ offer }` → 返回 `{ code, expiresAt }` |
| GET | `/signal/room/{code}` | 客机查询房间是否存在并取 `offer` → `{ state, offer }` |
| POST | `/signal/room/{code}/answer` | 客机提交 `{ answer }`；房间只允许一次应答 |
| GET | `/signal/room/{code}/answer` | 房主轮询取 `answer`（1s 间隔，上限 120s）→ `{ state, answer }` |
| POST | `/signal/room/{code}/close` | 任一方关闭房间，立即释放 |
- 状态：`waiting`（等应答）/ `answered`（应答可取）/ `closed`。
- 错误码：`room_not_found` / `room_expired` / `room_taken` / `rate_limited` / `too_large`，请求体上限 48KB（与 `MAX_MSG_BYTES` 一致）。
- 隐私：信令服务只短暂中转 SDP，不接触对局数据；SDP 在 TTL 过期或连接完成后即清除。

### 4.4 前端流程与降级
- 新增 `src/netcode/signalChannel.ts`（纯函数/可注入 fetch，便于单测）：`createRoom(offer)` / `joinRoom(code)` / `waitAnswer(code)` / `closeRoom(code)`。
- `src/net.ts` 保留现有 `createOffer` / `createAnswer` / `acceptAnswer`，仅在其外层包一层房间码流程。
- 房主生成 offer 后 POST 换码；客机取到 offer → 本机 `createAnswer` → POST → 双向连通。
- 任何一步失败（网络错误 / 非 2xx / 超时）→ 界面提示原因并**自动展开手动信令码兜底**，不阻断使用。
- 信令地址通过 `VITE_SIGNAL_URL` 配置（默认同源 `/signal`，本地 dev 走 Vite 代理到 `127.0.0.1:8787`）。

### 4.5 ICE / TURN 升级
- STUN 列表改为可配置：保留现有 + 增补国内可达公共 STUN（上线前实测可用性再定列表）。
- TURN 可选：通过 `VITE_TURN_URL` / `VITE_TURN_USER` / `VITE_TURN_CRED` 构建期注入（不硬编码密钥，未配置则不加入）；连接失败时提示"换网络或配置 TURN"。
- 不做：自建中转服务器承载对局流量。

## 5. 信令服务端

- 单文件 `scripts/signal-server.mjs`：Node 内置 `http`，**零第三方依赖**；内存 `Map` 存房间 + 过期清理定时器 + 每 IP 令牌桶限流。
- 本地：`npm run signal`（127.0.0.1:8787）+ Vite dev 代理 `/signal`。
- 部署选项：
  - **A（推荐起步）腾讯云轻量应用服务器 / 任意 VPS**：Node 进程 + systemd/pm2 守护 + Nginx/Caddy TLS 反代；同机可选装 coturn 做 TURN。
  - **B 云函数 SCF（HTTP 触发）**：需要外部存储（KV/Redis）或接受实例粘性，复杂度更高，非首选。
  - **C EdgeOne Pages Functions**：若控制台支持边缘函数 + KV 再评估。
- 成本：轻量服务器活动价低，几十元/年量级；信令流量极小（仅 SDP）。

## 6. 实施拆分

| ID | 负责 | 内容 |
| --- | --- | --- |
| E1 | engineering-lead | `scripts/signal-server.mjs`（房间码/轮询/TTL/限流/关闭）+ 单元测试 |
| E2 | engineering-lead | `src/netcode/signalChannel.ts` 客户端 + 单测（fetch 注入，覆盖成功/过期/占用/超时/限流） |
| E3 | engineering-lead | 联机弹窗新增「房间码」流程（房主/客机两态），手动信令码折叠为兜底，失败自动降级 |
| E4 | engineering-lead | STUN 列表可配置 + 可选 TURN 构建期注入 + 连接失败提示 |
| R1 | release-ops-lead | 部署配置：GitHub Pages workflow（主入口）+ README 部署/发布章节 + 国内镜像可选说明 |
| Q1 | quality-lead | 全量门禁（typecheck/lint/test/build/audit/e2e）+ 本地信令集成验证 + 房间码流程走查 |

## 7. 需要人工的前置

1. **启用 GitHub Pages**：Settings → Pages → Source 选 GitHub Actions（主理人可用 `gh api` 代执行）；无需云账号、无需实名。
2. **信令服务载体**（房间码上线必需）：任选一台可跑 Node 的服务器 / VPS（如腾讯云轻量、其他主机），或后续再定；未部署时静态站与手动信令码照常可用。
3. **自定义域名**（可选）：默认 `github.io` 地址即可分享。
4. 暂未就绪时：静态站可先上线（手动信令码联机照常可用），房间码功能随信令服务部署后通过 `VITE_SIGNAL_URL` 接入。

## 8. 验收清单

- [ ] 房间码：房主创建得 4 位码，客机输码完成连接，对局协议 v2 握手/快照校验不变
- [ ] 兜底：信令服务不可达/房间过期/超时时自动提示并展开手动信令码流程
- [ ] 服务端：TTL 过期清理、关闭释放、重复应答拒绝、请求体上限、每 IP 限流均有单测
- [ ] ICE：STUN 可配置；未配置 TURN 时不注入；连接失败给出可读提示
- [ ] 发布：GitHub Pages 启用并完成一次真实部署（`https://xuanyuan12327.github.io/Xuantie-Web/` 可访问）；README 记录发布与信令部署步骤
- [ ] 质量门：typecheck / lint 0 警告 / 全量单测 / build / 资源审计 / E2E 34/34 全过
- [ ] 文档：README 路线图移除手柄/触屏不做项；docs/README 索引收录本方案；CHANGELOG 记录版本

## 9. 风险与缓解

| 风险 | 缓解 |
| --- | --- |
| 信令服务单机故障 | 手动信令码兜底；客户端失败自动降级；同文件可直接多实例部署（房间码随机、无共享状态） |
| 跨网 NAT 穿透失败（无 TURN） | 预留 TURN 配置项并在失败提示中引导；上线前实测国内 STUN 可达性 |
| 房间码被枚举/滥用 | 4 位 base32 + 120s TTL + 每 IP 限流 + 房间上限 + 单次应答 |
| GitHub Pages 国内部分网络访问不稳定 | 后续可选接国内静态镜像（同一 `dist/`，不改代码）；链接分享时注明 |
| 房间码信令服务暂无载体 | 不阻塞：静态站先上线，手动信令码兜底照常可用；有 Node 主机后设 `VITE_SIGNAL_URL` 即接入 |
| 联机标签页后台节流导致轮询变慢 | 轮询间隔 1s + 最长 120s 超时，配合页面可见性 API 提示 |
