# 更新日志

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)，标签格式 `vMAJOR.MINOR.PATCH`。

## 未发布 — 新增三台机甲角色（猎隼 / 炽砧 / 荒狼）

在原有四台机甲基础上新增三台可选角色，各自拥有独立被动、Q/E/R 技能、GLB 模型、头像、AI、PvE 波次与强化卡、训练场试炼与帧数据。`MECH_ORDER` 扩为七台，联机 / 回放协议按 `MECH_ORDER.includes` 校验，无需改动协议版本。

- **猎隼 FALCON**（远距狙击 / 侦察，HP 98 · 移速 7.2 · 悬停机动）
  - 被动「隼眼标记」：持续瞄准同一目标 0.55 秒叠 1 层弱点（最多 3 层），每层使猎隼对其后续伤害 +6%，脱锁 1.1 秒后清空。
  - Q「长轨钉射」：蓄力后射出高速穿透钉，命中轻型目标后以 75% 伤害继续贯穿，遇重型（铁壁 / 炽砧）停止。
  - E「羽披折跃」：短距折跃并获得 2.4 秒射速加成（普攻冷却 ×0.55），附带一次小型冲击伤害。
  - R「天穹贯穿」：锁定射线并在延迟后射出贯穿光束，对路径上所有目标造成高额伤害。
- **炽砧 ANVIL**（近战重装 / 击退，HP 152 · 移速 6.0 · 蓄力高跳，模型源 `mech_brawler.blend`）
  - 被动「熔炉加压」：命中积累热量（0–100，4 秒后自然冷却），热量越高伤害最高 +30%，同时自身受到的伤害最高 +15%（重型目标抗性：减速 / 击退 / 硬直减免同铁壁）。
  - Q「八边崩击」：150° 扇形重拳击退并直接击碎防御（满额伤害 + 强制破防）。
  - E「液压突进」：向前液压冲撞，把敌人顶到场地边界时追加「撞墙」暴击伤害。
  - R「定音落锤」：跃起后砸地造成大范围震荡与短暂眩晕，并留下持续 4 秒的熔炉灼烧区（每 0.5 秒 DOT）。
- **荒狼 DIREWOLF**（游斗刺客 / 追击，HP 104 · 移速 9.0）
  - 被动「猎杀印记」：攻击生命低于 60% 的目标叠加印记，满 3 层触发一次额外「猎杀」爪击。
  - Q「狼爪裂袭」：三段快速爪击，第三击向前突进并击退。
  - E「尾脊横扫」：360° 装甲尾横扫，减速命中的敌人。
  - R「月下围猎」：6 秒内移速 ×1.45、普攻攻速 ×0.55，期间击杀刷新冲刺并缩短 Q/E 冷却。
- 数据与美术：`config.ts` 新增三台定义与 `MECH_ORDER`；`MechMaterials` 新增调色板（军绿琥珀 / 朱红电黄 / 沙金酸绿）；`scripts/blender-mech-export.py` 新增三个导出规格（`anvil` 复用 `mech_brawler.blend`）→ `public/art/mechs/mech_{falcon,anvil,wolf}.glb`，`GlbMech` 材质槽映射补齐 `feather_red / belt_cream / claw_gold` 与 `D_swing_tail` 尾部摆动；三张头像经 `blender-keyart.py` 重新渲染（`ui_portrait_{falcon,anvil,wolf}.png`）。
- 战斗与 AI：`battle.ts` 新增隼眼标记 / 熔炉热量 / 猎杀印记状态、穿透钉（`pierceDecay` / `pierceHeavyStop`）、破防判定（`guardCrush`）、灼烧区（`burnZones` + DOT tick）、空格内快照与哈希同步；`ai.ts` 三台机甲各自的距离偏好、悬停与技能释放条件；`moves/` 新增 `falcon.ts / anvil.ts / wolf.ts` 帧数据。
- 系统配套：`ui/icons.ts` 新增 12 个技能图标；`titleContent` 标题页预设、`PlayerHud` 配色、`Store` 头像、`BalanceReport` 汇总、`Pve` 波次池与每台 4 张专属强化卡（`f_* / a_* / w_*`）、`Training` 新增 9 条试炼、`VerticalMovement` / `CombatTuning` / `locomotion` 三张移动与重击 / 砸地 / 瞄准辅助表补全。
- 测试：新增 `tests/new-mechs.test.ts`（12 项：三台被动与 Q/E/R 行为）；`move-frame-data` 扩展七台并补新机甲身份断言；`pve` / `training-lab` / `glb-mech` / `art-assets` 适配七台规模。全量 31 文件 330 项通过、ESLint 通过、`npm run build` 通过（asset-audit 30 项 ✓）；端到端冒烟 34/34 通过（无 HMR 干扰的 dev 服务）；浏览器实机分别以 猎隼 vs 炽砧 / 荒狼 vs 猎隼 / 炽砧 vs 荒狼 进入对战并施放普攻与 Q/E/R，GLB 装配三角面数与导出文件一致（36676 / 38144 / 27312），控制台 0 报错。

## 未发布 — 新机甲建模替换（Blender .blend → GLB）

用 `mech-redesign/blend` 里重新设计的四台机甲（赤刃 / 雷炮 / 铁壁 / 疾影）替换原有程序化机甲外观；程序化构建器保留为 GLB 缺失时的兜底路径。不改战斗数值、碰撞半径、动画状态机与联机 / 回放协议。

- 新增导出脚本 `scripts/blender-mech-export.py`：读取 `mech_<id>.blend`，把每台机甲按设计比例烘焙缩放，将部件归类到关节组（`J_Hip / J_Torso / J_Head / J_ArmL / J_ArmR / J_ElbowL / J_ElbowR / J_LegL / J_LegR / J_ShinL / J_ShinR`，镜像件按 X 轴拆左右）、动态组（`D_swing_*` 裙甲摆动、`D_wing_*` 六片折翼、`D_shield*` 塔盾 / 环 / 核心、`D_gun` + `D_barrel` 转轮炮）、挂点标记（`M_*`）与喷口火焰锚点（`F_*`），导出 `public/art/mechs/mech_<id>.glb`（每台 0.85–1.35 MB，3.5–5.5 万三角面）。
- 新增运行时装配 `src/art/mechs/GlbMech.ts`：`preloadMechAssets()` 并行加载四台 GLB（失败仅告警并回退程序化模型）；模板按（组 × 材质槽 × LOD 档）合并几何并在所有机甲实例间共享；材质名（`armor_primary`、`armor_secondary`、`armor_dark`、`mechanical_joint`、`edge_wear`、`weapon_metal`、`horn_paint` / `fin_cyan`、`hazard_stripe`、`energy_core`、`energy_core_hot`）一一映射到 `MechMatSet` 槽位，沿用队伍描边 / 菲涅尔边缘光 / 受击闪白 / 能量过载发光；箱式投影 UV + 按部件尺寸划分 tier1 / tier2 细节档位，装甲槽位加反向外壳轮廓。
- `src/models.ts`：`MechRig` 构造时优先 `assembleGlbMech`，失败才调用旧 `builders/*`；GLB 机甲使用中性基础姿态（新模型自带站姿），躯干枢轴落在腰部（`resetPose` 复位到基座）使躯干俯仰 / 倒地动画更自然。
- `src/main.ts` 在机库舞台创建前、`src/dev/artExport.ts` 在 artReady 前等待 `preloadMechAssets()`。
- 选机 / HUD / 启动页头像重新经 `scripts/art-export-mechs.mjs` + `scripts/blender-keyart.py` 从新模型渲染（`public/art/ui/mechs/ui_portrait_*.png`），key-art 取景参数随新模型比例调整。
- 测试：新增 `tests/glb-mech.test.ts`（GLB 解析、模板含关节 / 动态组 / 挂点 / 喷口、装配后规范节点与插槽齐全、动态组件归属、全动画状态无 NaN、未加载 GLB 时回退旧模型）。

## 未发布 — 联机房间码与 GitHub Pages 发布

联机便捷化（房间码信令 + 手动信令码兜底）与 GitHub Pages 主入口发布落地，对应 [ONLINE_PLAY_DEPLOY_PLAN.md](ONLINE_PLAY_DEPLOY_PLAN.md)。**不改模拟 / 联机 / 回放协议版本号**（`SIM_VERSION` 仍为 3、`NET_PROTOCOL_VERSION` 仍为 3），`VSO2.` / `VSA2.` 手动信令码格式与握手、快照校验逻辑不变。

### 联机（房间码）

- 新增信令服务 `scripts/signal-server.mjs`：单文件、Node 内置 `http`、零第三方依赖；纯 HTTP 短轮询（无 WebSocket），统一 `/signal` 前缀——创建房间 `POST /signal/room`、查询 `GET /signal/room/{code}`、应答 `POST /signal/room/{code}/answer`、取应答 `GET /signal/room/{code}/answer`、关闭 `POST /signal/room/{code}/close`、健康检查 `GET /signal/health`；所有响应自带 CORS 头（含 `OPTIONS` 预检 204）与 `Cache-Control: no-store`。
- 房间码 4 位，字符集 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`（32 字符，剔除易混的 `I` `O` `0` `1`）；房间 TTL 120s，过期或关闭即释放；请求体上限 48KB（与 `MAX_MSG_BYTES` 一致）；每 IP 分读写两个限流桶（写请求 30 次/分钟、读请求 240 次/分钟，避免 1 次/秒的应答轮询被误伤），房间总数上限默认 500；错误码 `room_not_found` 404 / `room_expired` 410 / `room_taken` 409 / `rate_limited` 429（容量满附 `reason: "room_capacity"`）/ `too_large` 413 / `bad_request` 400，创建成功 201。
- 新增客户端 `src/netcode/signalChannel.ts`（注入式 `fetch`，便于单测）：`createRoom` / `joinRoom` / `waitAnswer` / `closeRoom`；`src/net.ts` 原有的 `createOffer` / `createAnswer` / `acceptAnswer` 保持不变，房间码流程只在其外层包一层。
- 联机弹窗新增「房间码」流程：房主建房显示 4 位房间码与房间链接，客机输码即自动完成 SDP 交换；手动信令码流程折叠进「高级 / 手动连接」区。
- 兜底降级：信令服务不可达、房间过期、应答超时、房间被占用、限流等任何失败都会提示原因并自动展开手动信令码，不阻断联机。
- 本地开发：`npm run signal`（`node scripts/signal-server.mjs`，监听 `0.0.0.0:8787`，唯一服务端环境变量 `SIGNAL_PORT` 可覆盖）启动信令服务，`npm run dev` 把同源 `/signal` 代理到 `http://127.0.0.1:8787`；信令前缀由 `VITE_SIGNAL_URL` 配置（默认同源 `/signal`，末尾斜杠自动去掉）。
- ICE 可配置：STUN 列表可由 `VITE_STUN_URLS`（逗号分隔）覆盖，内置默认列表在原有 google / miwifi 基础上增补 `stun:stun.qq.com:3478`；TURN 通过 `VITE_TURN_URL`（可多条）/ `VITE_TURN_USER` / `VITE_TURN_CRED` 在构建期注入（三者齐备才注入，不硬编码密钥），连接失败时提示更换网络或配置 TURN。

### 发布与部署

- 新增 GitHub Pages 部署工作流 `.github/workflows/pages.yml`，作为**主入口**：`push` 到 `main`、推送 `v*` 标签或手动 `workflow_dispatch` 触发，`npm ci` → `npm run build`（传入可选的 `VITE_SIGNAL_URL` / `VITE_STUN_URLS` / `VITE_TURN_*` 构建变量）→ 校验 `dist/index.html` 与 `dist/asset-manifest.json` → 上传并部署 `dist/`（`base: './'` 纯静态）；权限 `contents: read` / `pages: write` / `id-token: write`，`concurrency: pages` 且不取消进行中的部署。固定地址 `https://xuanyuan12327.github.io/Xuantie-Web/`（启用：Settings → Pages → Source 选 GitHub Actions，或 `gh api -X POST repos/Xuanyuan12327/Xuantie-Web/pages -f build_type=workflow`）。
- 国内静态镜像（腾讯云 EdgeOne Pages 等）列为**后续可选项**，默认不启用；需要时把同一 `dist/` 以 `npm ci && npm run build` 构建、输出目录 `dist` 接入，不改代码、不阻塞本轮上线。
- 新增信令服务部署样例：`deploy/vanta-signal.service`（systemd 单元，最小权限加固、唯一环境变量 `SIGNAL_PORT=8787`）、`deploy/nginx-signal.conf`（`/signal/` 反代 + 64k 请求体上限 + 关闭缓冲 + `no-store`；含独立子域（GitHub Pages 静态站）与同域同机自托管两种场景，CORS 注释块因服务端已自带而保持注释，并注明 8787 端口只允许本机反代访问）。
- README「部署与发布」章节重写：远端与版本策略（GitHub Pages 主入口固定地址）、发布前门禁检查单与发布后 Pages 可访问确认、GitHub Pages 启用/首次上线/构建变量的说明、可选国内镜像、信令服务部署（任意 Node 22 主机 / VPS，如腾讯云轻量）与可选的 coturn TURN 说明、回滚说明；同步功能列表、本地启动、目录结构、技术栈与「开发说明」中的联机与网络环境变量说明；路线图登记 v2.4.0 并保留「手柄 / 触屏不做」的决议记录。
- 文档索引 `docs/README.md` 收录 `ONLINE_PLAY_DEPLOY_PLAN.md`。

### 方向决议（2026-12-17）

- 分发改定：**GitHub Pages 为主入口**（复用现有仓库与 Actions，零成本零运维）；国内静态镜像为后续可选加速。
- 手柄（Gamepad API）与触屏操作**不做**，从路线图移除；目标平台为桌面 WebGL2 浏览器。
- 联机便捷化只做「房间码 + 手动码兜底」：信令只交换 SDP，对局数据仍走 WebRTC P2P；不做自建中转服务器承载对局流量。

### 测试（待补）

- 新增用例数量与全量用例总数、本地信令集成验证与房间码双机联机验证结果：待工程线与质量门回传后填写（先不写数字）。

### 待上线（人工）

- 启用 GitHub Pages：仓库 Settings → Pages → Source 选 GitHub Actions（或 `gh api -X POST repos/Xuanyuan12327/Xuantie-Web/pages -f build_type=workflow`），推送后在 Actions 手动触发一次 `Deploy GitHub Pages`（或打 `v2.4.0` 标签）完成首次上线，并确认 `https://xuanyuan12327.github.io/Xuantie-Web/` 可访问。
- 信令服务器（任意 Node 22 主机 / VPS，如腾讯云轻量）+ 域名 + HTTPS 上线；在仓库 Actions Variables 配 `VITE_SIGNAL_URL` 后重发 Pages；上线前实测国内可达的 STUN 列表。
- 未就绪前的线上表现：静态站正常（手动信令码联机可用），房间码入口失败后自动退回手动信令码。

## v2.3.0 — 2026-12-17

全面体验与美术迭代（对应 `FULL_EXPERIENCE_ART_ITERATION_PLAN.md`）。不改模拟 / 联机 / 回放协议版本号，不改既有战斗平衡数值（疾影仅新增上瞄对空浮空）。

### 视觉美术

- 受击闪白改为暖白热光：装甲 emissive 峰值由满白降到约 68% 并偏暖橙白（`(1.0, 0.72, 0.5) × 0.68`），边缘光峰值补偿由 +0.14 提到 +0.2；受击机甲固有色与轮廓保持可辨，屏幕闪白 / 顿帧 / 震屏 / 伤害数字 / 命中粒子链路不变。
- HUD 血条残影语义修正：新增 `.hp-up` 状态；回血与回合重置时残影条即时贴合，不再延迟追赶；受伤时保留 260ms 延迟 + 360ms 追赶。
- 结算页新增六边形对局评级徽章（S/A/B/C）：`src/ui/resultGrade.ts` 统一常规对局与 PvE 试炼评级口径（分享卡复用同一公式）；徽章带分级配色（S 琥珀 / A 青 / B 蓝 / C 灰）与入场弹出动效，`prefers-reduced-motion` 下取消动画。
- 选机检视面板滚动可发现性：主题化细滚动条、仅在内容溢出且未滚到底时显示的吸底提示条（滚动到底自动隐藏）、切换机甲滚动归零；`max-height: 900px` 下紧凑排版。
- 训练面板「最近输入」条目按结果着色（消费绿 / 过期灰 / 拒绝红）。

### 游玩体验

- 训练实验室「帧数据」页新增下砸诊断：下砸命中/尝试、命中率、空挥率、下落/追击/被反打计数、追击率/被反打率；输入缓冲消费/过期/拒绝计数与首要拒绝原因（复用 `INPUT_REJECT_LABEL` 中文标签，补充战斗内自定义原因的中文映射）。
- 新增训练输入历史：`battle.ts` 在训练模式（P1）发出 `buffer_consumed` / `buffer_expired` / `buffer_rejected` 分析事件（携带动作 id 与原因）；`main.ts` 写入 `InputHistory` 并在训练面板「最近输入」实时显示最近 6 条（`帧号 动作 → 已消费 / 过期 / 拒绝原因`），开始或退出对局时清空；非训练模式不发出这些事件。
- 疾影补全对空手段：上瞄（`aimP > 0.2`）普攻上挑浮空，前两段 `launch 3.2 / airStun 0.38`、第三段终结 `launch 4.8 / airStun 0.46`；平瞄 / 下瞄与其余机甲逻辑不变。
- 新增测试（共 15 项）：对局评级（4）、疾影对空真实战斗循环（2）、训练缓冲诊断事件（4）、地面 AOE 高度上限 / 下砸空挥惩罚 / 贴地下砸时序（5）。

### 工程

- Vite 生产构建将 `three` 拆为独立长缓存 chunk（rollup `manualChunks`）：入口 JS `1,222.74 kB (gzip 362.65 kB)` → `675.08 kB (gzip 223.68 kB)`，另有 `three` chunk `553.61 kB (gzip 141.55 kB)`；`chunkSizeWarningLimit` 1600 → 800。
- 单元测试扩展至 27 个文件 267 项（v2.2.0 为 23 文件 252 项）。
- 对应 `COMBAT_AIR_GROUND_POLISH_PLAN.md` 验收清单 22 项全部闭合（第 2/6/10/12/14/21 条本轮补齐）。

### 已知问题

- `InputQueue`、moves 帧数据表（41 条）、`FrameReadout`、`ComboTrialEvaluator`、`TrainingDebugRenderer`、`BalanceReport`、`GlbPipeline`、`FunctionalShapes` 仍为独立模块 + 单测，尚未替换战斗主循环现行路径（本轮仅将 `InputHistory` 接入训练面板展示）；两套 `INPUT_PRIORITY` 仍待合并。
- 主入口仍为单 JS 入口（`three` 已独立分包），路由 / 模块级懒加载、GLB/KTX2 正式管线、手柄支持仍待后续。

## v2.2.0 — 2026-12-17

对战细节与首页/HUD 美术迭代，对应 `COMBAT_AIR_GROUND_POLISH_PLAN.md` 与 `GAMEPLAY_TITLE_UI_MASTER_PLAN.md`（M1–M3）。

### 对战（模拟版本 sim3）

- 空对地下砸闭环：两段判定（下落段下方胶囊 + 落地地面 AOE，单目标只结算一次）、弱追踪、落点预警、按机甲差异调参（赤刃突刺 / 铁壁震地 / 疾影机动），落地改为压制/倒地而非上挑；每次离地仅一次主动下砸，支持命中后派生。
- 输入缓冲分动作管理（普攻 / 冲刺 / 技能 / 跳跃 / 受身 / 下砸独立窗口与过期），受击/倒地/弹反清理低优先级缓冲；修复跳跃取消后残留攻击状态。
- 三维瞄准：俯仰进入近战判定中心（上瞄上移、下瞄下移缩短距离），赤刃二段上挑对空、铁壁上挥对空；启动首帧小幅辅助瞄准与短前冲。
- 反馈与连招保护：分层顿帧（轻击 / 重击 / 终结暴击 / 格挡 / 弹反）、同帧多源震屏合并、分层音效、连击硬直衰减与高空强制击倒。
- AI 预判下砸决策与训练统计扩展（下砸命中/空挥/追击、缓冲消费/过期/拒绝计数）。
- 模拟版本 `SIM_VERSION` 2→3、联机协议 `NET_PROTOCOL_VERSION` 2→3（旧版回放/联机不兼容）。

### 战斗镜头

- 取景重写为「按机甲身高定安全取景」：按双方机甲视觉身高（铁壁 2.15 / 赤刃 2.3 / 雷炮 2.35 / 疾影 2.4，缺省 2.1）取平均，在 16:9 下把机甲投影高度框到视口约 25%（`framingRatio` 可调），再用二分求解反推相机距离；地图半径不再决定取景距离（仅保留用于震屏幅度归一化），中性距离由原先 r≈20 时约 12.5 收近到约 7.4–8.5，开场机甲在画面里更大。
- 距离随间距与高度自适应：双方间距小于 4.5 时最多推近 12%，拉开后按每米 3.5% 平滑拉远（上限 +60%）；任一方升空（1.6–6.5 高度区间）最多再拉远 50%；高度差大时最多再拉远 18%。
- 垂直与水平安全取景：把双方脚底、头顶，以及按当前速度预测的落点（最多前瞻 1.5 秒、水平漂移上限 5 m/s）一起纳入画面边界，只有超出安全带才拉远，避免空中连段与下砸落点出画。
- 窄窗口适配：宽高比低于 1.6 时 FOV 46→56，取景退到窄窗下限（视口占比 0.205、距离约 +18%），整体仍受最小 4 / 最大 26 距离约束。
- 镜头平滑改为指数阻尼（中心、距离、注视点），单帧 dt 钳到 0.1 秒，长帧不再让镜头瞬移；既有前摇推进、下落跟随、遮挡压低俯角、命中后座与震屏反馈全部保留。
- 预留接口：另导出 `snap(kind)` / `snapBack()`（0.25–0.35 秒快速回中，parry / slam / finisher / ko / explode 各带轻量推拉强调）、`setLockBias()`（锁定偏移低通）、`getDebugState()` 与 `BattleCameraRigOptions` / `MECH_CAMERA_HEIGHTS`；`main.ts` 当前仍走既有 `punchIn` / `pushDown` / `biasFocus` 路径，这些新接口尚未接入。

### 首页与 HUD（M1 / M2）

- 首页信息架构重构：顶部状态条（品牌/赛季/压缩档案/设置·帮助图标）、左侧唯一主按钮「快速出战」+ 联机/训练次按钮 + 低频四入口，移除底部英文页脚。
- 首页 3D 机库舞台拆分至 `src/ui/title/*`：默认赤刃右侧单机展示、分层机库远景与倒角展台、冷暖三灯 + 青色轮廓光、360ms 切换过渡、按主题/机甲的来源化粒子（熔岩余烬/深海气泡/赛博数据微粒/武道场粉白樱花）与画质降级、`prefers-reduced-motion` 降级。
- 战斗 HUD 重排为命名网格布局，中央 70% 无遮挡；技能坞居中 52–60px 槽位、独立推进条、回合点形状差异、连段计数侧置、PARRY/COUNTER/BREAK/PERFECT DODGE 500–900ms 事件标签，1366×768 / 601×625 / 390×844 响应式与色盲/减少动态效果适配。
- 设置新增：伤害数字开关、HUD 缩放、HUD 透明度、训练调试层常显。

### 输入队列、帧数据与战斗测试（M3）

- 确定性输入队列 `src/combat/input/`：渲染层边沿捕获生成 `InputFrame` 与按键意图，固定步长内按优先级（超载 > 防御 > 冲刺 > 跳跃 > 下 > 普攻 > 技能 Q/E/R > 抓取 > 锁定 > 切换目标）消费；各动作独立缓冲窗口（默认 120ms，可设 40–500ms），同键后按覆盖先按并记录 `conflict`，过期与拒绝逐条写入可查历史（`tooEarly` / `bufferTooShort` / `stateNotAllowed` / `resourceShortage` / `stunned` / `conflict`）；受击、倒地或弹反时仅保留高优先级缓冲（超载 / 防御 / 冲刺 / 跳跃），兼容单向平台穿台（`dropThrough`）与快速下落（`fastFall`）及点按/长按升级（默认 180ms）。队列可完全序列化/反序列化，原始输入与经回放打包/解包后的输入产生逐字段一致的队列状态。
- 招式帧数据层 `src/combat/moves/`：四机甲共 41 条招式帧数据（三段普攻、重击、Q/E/R 技能、抓取、空中、空中下砸、冲刺攻击），统一描述前摇、活跃帧区间、后摇、伤害、硬直、击退与击飞、判定盒、动量曲线、资源消耗、取消窗口与 VFX 事件名（14 个规范事件白名单）；提供帧阶段/取消可用性查询，并以单测校验各类型帧区间、判定盒区间与取消矩阵。
- 取消矩阵与连段保护：`src/combat/CombatTuning.ts` 新增 `ATTACK_PHASES` / `CANCEL_POLICY`，区分轻击、重击、终结技、技能在命中 / 被挡 / 空挥下的可取消动作与开启时间（终结技命中不可接技能，技能命中仅可接冲刺或跳跃，空挥仅可接冲刺）；`src/combat/config/comboProtection.ts` 镜像战斗内连段保护参数（伤害衰减每段 5.5% / 下限 40%、击飞衰减每段 8% / 下限 35%、连击加速下落每段 7% / 最多 8 层、强制下砸阈值），并定义四条统一状态链、受身/爆发资源规则、弹地与撞墙上限及抓取结算分支。
- 机甲移动配置 `src/combat/config/locomotion.ts`：以机甲身高 H 为单位的移动基准表（速度、加速、摩擦、跳跃与长按跳高度、重力、空中控制、冲刺距离与冷却、空中冲刺次数、快速下落、转向速率）及四机甲差异，`resolveLocomotion()` 按实际身高换算绝对单位，跳跃初速按 `√(2gh)` 推导并与 `VerticalMovement` 的推进/冲刺数据对齐。
- 训练实验室扩展：训练假人新增「冲刺闪避（dodge）」行为模式（朝远离攻击的方向冲刺闪避，练习追击与预判）；训练统计新增下砸尝试、下落段命中、落地段命中、空挥、追击、被反打次数，以及输入缓冲消费 / 过期 / 拒绝次数与拒绝原因分布；新增 60Hz 帧读数（`FrameReadout`）、输入历史（`InputHistory`，记录按键是否进入缓冲、缓冲时长、被哪个动作消费 / 过期 / 拒绝原因）、连招挑战评估与 S/A/B/C/fail 评级（`ComboTrialEvaluator`）、对象池化判定盒调试渲染器（`TrainingDebugRenderer`，攻击 / 受击 / 抓取盒、AOE、飞行物、落点与地面高度，更新期不新增场景对象）。
- 训练目标配置数据表（预留）：`src/training/Training.ts` 新增 `DUMMY_HEIGHTS`（地面 / 低空 1.2m / 高空 2.4m）、`DUMMY_STATES`（常规 / 浮空 / 倒地 / 靠墙 / 靠掩体 / 平台边缘）、`DUMMY_BEHAVIORS`（静止 / 横移 / 冲刺闪避 / 持续格挡 / 攻击 / 自动受身）与 `DummySetup` / `createDummySetup` / `dummyHeightY`，目前仅有数据表与单测覆盖，尚未接入战斗与训练面板。
- AI 批量平衡验证：新增 `src/sim/BalanceReport.ts`，以固定种子无头运行 AI 对 AI 对局（`Battle` 新增 `p1AI` 选项驱动双端），汇总胜率、命中 / 格挡 / 弹反 / 闪避 / 空中命中占比、冲刺·跳跃·技能取消次数、抓取破防、爆发脱困、异常长连段与逐机甲统计，输出中文报告与 FNV-1a 结果哈希用于检测平衡漂移，重复运行结果与哈希一致（离线验证工具，目前仅由单测驱动，未接入游戏运行路径）。
- 资产与地图规格（预留接口）：`src/art/mechs/GlbPipeline.ts` 提供 GLB 元数据校验（文件与贴图体积上限、LOD、socket 命名、单位与朝向、许可及来源 SHA-256）与资产条目构建，仅纯数据校验、未接入加载器；`src/models.ts` 补充规范骨骼节点名、socket 名与动画状态映射；`src/maps/shared/FunctionalShapes.ts` 统一九类功能形状词汇、各图唯一中央机关、四图美术规格与地图垂直尺度。
- 自动化验证：新增经真实 `Battle` 循环驱动的脚本化回归（`tests/combo-air-chain.test.ts`），覆盖「地面普攻 → 跳跃取消 → 位移技能 → 跳跃取消 → 空中下砸」，校验事件序列、累积伤害与掉血一致、下砸命中倒地且不重复结算、落地后空中资源清零；另为输入队列、帧数据、取消矩阵、连段保护、移动配置、训练实验室（含假人冲刺闪避行为 `tests/training-dummy-dodge.test.ts`）、平衡报告、资产与地图规格补充单测。单元测试扩展至 23 个文件 252 项（M1/M2 阶段为 14 个文件 137 项）。

### 已知问题

- 输入队列、招式帧数据、取消矩阵镜像、移动配置、帧读数、输入历史、连招评估与判定盒调试渲染（`src/combat/input/`、`src/combat/moves/`、`src/combat/config/`、`src/training/{FrameReadout,InputHistory,ComboTrialEvaluator,TrainingDebugRenderer}`）为独立模块 + 单测落地，尚未接入战斗主循环与训练面板（`src/` 内 import 数为 0；战斗内现行的输入缓冲、取消与下砸判定仍由 `CombatTuning` 与 `HitQuery3D` 承担）。
- 两套输入优先级表并存：`src/combat/input/inputTypes.ts` 的 `INPUT_PRIORITY`（超载 > 防御 > 冲刺 > 跳跃 > 下 > 普攻 > 技能 > 抓取 > 锁定 > 切换目标）与 `src/combat/CombatTuning.ts` 的 `INPUT_PRIORITY`（受身 > 弹反 > 冲刺 > 技能 > 跳跃 > 下砸 > 普攻 > 移动），接入输入队列前需先合并，否则会出现文档优先级与战斗实际优先级不一致。
- 疾影缺少专门的普攻上挑对空招式，对空依赖 Q 影袭与 R 千影乱舞配合空中机动；赤刃二段上挑、铁壁上挥已实现，但赤刃 / 铁壁 / 疾影的对空手段暂无自动化验证。
- 训练统计中的下砸率、空挥率、追击率、被反打率与输入缓冲计数已采集，但尚未显示在训练面板；假人的高度 / 状态 / 行为配置表只有数据表与单测，未接入战斗与训练面板。
- 平衡报告 `src/sim/BalanceReport.ts` 与地图功能形状规格 `src/maps/shared/FunctionalShapes.ts` 同为接口 + 单测就绪，尚未接入运行路径（暂无 npm 脚本入口）。
- 正式 GLB / KTX2 管线仍未接入，`GlbPipeline` 目前只提供元数据校验与来源记录接口。

## v2.1.0 — 2026-12-17

综合审计整改版本（对应 `PROJECT_COMPREHENSIVE_AUDIT_PLAN.md`）。

### 工程与质量门禁

- 新增 Vitest 单元测试（89 项）：RNG、规则归一化、状态哈希、输入打包与回放游标、垂直运动、快照校验、联机协议、自定义地图、存储服务、AI 种子确定性、PvE 波次数据。
- 新增 ESLint 9 flat 配置与 `typecheck` / `lint` / `test` / `test:e2e` / `audit:assets` / `build` 脚本。
- 新增 GitHub Actions CI：安装 → 类型检查 → Lint → 单测 → 资源审计 → 构建 → 多分辨率截图对比。
- 资源审计升级为阻断式：`missing` / `duplicate` / `oversize` 为错误并阻断构建；`unused` / `naming` 作为警告输出；生成含 SHA-256、字节数、尺寸、类型、引用方和版本的资源清单，并在构建产物中输出 `dist/asset-manifest.json`。
- 项目独立为 `Xuantie-Web` 仓库结构：完整 `.gitignore`、README、LICENSE、CHANGELOG、Issue / PR 模板与文档索引。

### 战斗与系统

- 修复快速下落速度低于普通下落上限的问题（快速下落现可突破常规终端速度）。
- 音频引擎在首次用户手势前不创建 `AudioContext`，并统计丢弃事件、页面不可见时自动挂起。
- 输入新增捕获模式：菜单 / 弹窗打开时不再向战斗泄漏按键。
- 全局焦点陷阱与焦点恢复：弹窗、引导与信号轮盘可用纯键盘操作，`focus-visible` 焦点环统一。

### 回放与联机

- 回放协议升级到 v2：输入按位打包定点化、每 600 步写入状态哈希校验点、结束时写入最终哈希；回放结束时提示校验是否一致，旧版 v1 回放标记为不兼容。
- 联机协议升级到 v2：`v / seq / ts / ack` 信封、48KB 消息上限、输入 / 快照 / 控制消息字段级校验、序列号单调与确认、RTT / 抖动 / 丢包 / 协议错误指标、握手版本校验（不匹配在开战前拒绝）。邀请码 / 应答码更新为 `VSO2.` / `VSA2.` 前缀。

### 界面与体验

- 窄窗口与多分辨率 HUD 布局审计与防重叠修正。
- 设置、战绩、工坊、结算等页面沿用统一主题变量与滚动 / 焦点规则。
- 新增 `PerfMonitor`（帧时间分位、长帧占比、GPU 计数）并通过开发模式 `window.__vanta.getPerf()` 暴露。
- 存储写入失败时向用户提示并记录失败日志，支持导出 / 导入存档包。

### 资源与美术

- 资源生成脚本与资源审计对齐，所有运行时资源带清单与哈希。
- 熔岩地图环境亮度与中央装饰降噪，提高机关预警与敌方轮廓的辨识度。
- 战斗镜头更贴近机甲主体（常规交战镜头高度提升约 30%，增加前摇推进与命中后座反馈）。

### 已知问题

- 正式 GLB / KTX2 管线尚未接入，机甲与地图仍由程序化构建器生成。
- 联机依赖手动复制信令码（无内置信令服务器）。
- 回放仅在相同版本间保证校验一致。

## v2.0.0 — 2026-12-16

- 纯网页 Three.js 重制版（`web/`）：四机甲、四地图、立体空战、训练场、PvE 波次、自定义工坊、WebRTC 联机、回放系统。
- 美术精修与光照物理单位重标定、输入缓冲、返回布局修复、GPU 资源释放修复。
