# 玄铁

> 东方赛博神话 3D 机甲对战游戏 —— 御太虚重甲，斩星穹之巅。

**玄铁**是一款基于 Three.js 构建的次世代 3D 机甲格斗与立体空战游戏。游戏以「东方神话 × 赛博重工」为视觉主题，提供七台高辨识度机甲、四张实体机关立体战场、默认第一人称战斗视角（随时切回第三人称俯视）、本地 AI 对战、训练实验室、破阵试炼（PvE）、自定义规则工坊与免部署 WebRTC 联机对战。

- **在线试玩（GitHub Pages）**：https://xuanyuan12327.github.io/Xuantie-Web/

![主界面天枢机库](docs/screenshots/title.png)
![熔岩熔炉战场](docs/screenshots/battle_lava.png)

## 核心特色

- **天枢机库与东方赛博视觉**：启动启阵星轨仪与双轴旋转星穹浑仪主页舞台、三跨机库穹顶桁架、7 台机体专属神环图腾，支持 360° 鼠标拖拽预览机甲细节。
- **七台原创机甲（Blender GLB 重装骨架）**：
  - **赤刃**：均衡近战剑士，三连斩叠加压制，擅长切入与追击。
  - **雷炮**：重装远程火力，导弹齐射、磁轨贯通与浮空推进。
  - **铁壁**：玄铁巨盾重装，蓄力高跳砸地、强力格挡与护盾反击。
  - **疾影**：高机动双冲刺客，瞬步绕背与高速连击。
  - **猎隼**：高空远程狙击，隼眼标记与超长距贯穿射线。
  - **炽砧**：熔炉重锤战士，过热增伤、破防重击与灼烧熔岩区。
  - **荒狼**：游斗突袭刺客，猎杀印记、三段爪击与高速追猎。
- **默认第一人称战斗（支持 `V` 键实时切换俯视）**：第一人称驾驶舱视角内置机甲双臂武器视图、鼠标锁定与灵敏度实时微调（`[` / `]`）、弹性目标锁定追踪（`T` / 中键）、动态战术准星、离屏敌方雷达与无遮挡受击反馈。
- **四张实体化立体地图**：熔岩熔炉、深海耐压舱、赛博屋顶、武道庭院。地图机关全部融入场景结构（深海旋转涡轮风扇跳板、铸铁排热栅格、天台安防激光塔、下沉青铜地火盆），并配有单向浮台、移动平台与上升气流。
- **零门槛 WebRTC 联机对战**：
  - **4 位房间码 / 一键邀请链接**：房主生成 4 位房间码与 `?join=CODE` 分享链接，好友点击即可自动填码直连。
  - **公网免部署云端信令**：在 GitHub Pages 等静态托管环境下自动启用内置零后端公共信令（MQTT-over-WSS 实时房间问答），开箱即用。
  - **自部署与手动兜底**：支持本地节点信令（`npm run signal`）、Cloudflare Workers / Render 免费部署（见 [deploy/README.md](deploy/README.md)），以及手动邀请码 / 应答码直连兜底；战斗帧数据全程走浏览器 P2P DataChannel，不经过中转服务器。
- **完整玩法体系**：单人对战（三档 AI 难度）、联机对战、训练实验室（木桩状态、受击盒、帧数据与输入历史）、破阵试炼（波次挑战与局内三选一强化）、自定义规则工坊、战绩档案、赛季任务与确定性 v2 回放。

## 操作说明

默认以**第一人称视角**进入战斗，点击画面即可锁定鼠标：

| 动作 | 键位 |
| --- | --- |
| 移动 | `W` `A` `S` `D` |
| 视角瞄准 / 转向 | 鼠标（第一人称锁定后控制视角） |
| 切换第一人称 / 俯视视角 | `V` |
| 鼠标灵敏度调节 | `[` / `]` |
| 目标锁定切换 | `T` / 鼠标中键 |
| 普通攻击 | 鼠标左键 / `J` |
| 格挡 / 精准弹反 | 鼠标右键（短按弹反，长按举盾） |
| 跳跃 / 长按悬停 | `Space` |
| 冲刺 / 空中冲刺 | `Shift` |
| 快速下落 / 空中下砸 | `Ctrl` |
| 技能 Q / E / R | `Q` / `E` / `R` |
| 超载爆发 / 受身脱身 | `X` |
| 抓取 / 互动 | `G` / `F` |
| 暂停 / 解锁鼠标 / 返回 | `Esc` |

所有核心键位均可在「设置 → 操作键位」中自由重绑定。

## 本地运行与开发

### 环境要求

- Node.js **20 LTS 或更高**（推荐 22+）
- npm 10+
- 支持 WebGL2 的现代桌面浏览器（Chrome / Edge / Firefox / Safari）

### 常用命令

```bash
npm ci              # 安装依赖
npm run dev         # 启动本地开发服务器 http://127.0.0.1:5173/
npm run signal      # 可选：启动本地房号信令服务（端口 8787，Vite 自动代理 /signal）
npm run typecheck   # TypeScript 严格类型检查
npm run lint        # ESLint 检查
npm test            # Vitest 单元测试
npm run audit:assets # 校验贴图、模型、字体与资源清单
npm run build       # 类型检查 + 生产构建（输出至 dist/，含资源审计）
npm run preview     # 本地预览生产构建产物
npm run test:e2e    # 浏览器端到端冒烟测试（需本地 Chrome/Chromium）
```

## 技术架构

- **3D 渲染与特效**：Three.js（WebGL2）、Blender GLB 机甲与程序化骨骼联动、后处理管线（Bloom / 径向冲击模糊 / 集中线 / 冲击帧）、粒子池与 WebAudio 程序化实时合成音效。
- **战斗模拟**：60Hz 固定步长确定性模拟、种子化随机数、状态哈希与 v2 回放校验。
- **网络联机**：WebRTC DataChannel P2P 直连（协议 v2 握手、输入序列确认、状态快照校验）＋ 内置云端公共信令 / 自部署 HTTP 信令双通道。
- **前端工程**：原生 TypeScript 组件化 UI、CSS 变量主题体系、Vite 6、Vitest 3、ESLint 9、GitHub Actions 自动构建发布。

## 目录结构

```text
web/
├─ src/
│  ├─ main.ts                 # 应用入口、主循环、联机与模式编排
│  ├─ battle.ts               # 60Hz 确定性战斗核心、回放与状态快照
│  ├─ config.ts               # 七台机甲、四张地图与三档 AI 难度配置
│  ├─ ai.ts                   # 基于种子 RNG 的对战 AI 决策
│  ├─ net.ts / netcode/       # WebRTC 直连、协议 v2、HTTP 信令与云端公共信令
│  ├─ camera/                 # 第一人称战斗控制器与第三人称镜头系统
│  ├─ art/                    # GLB 机甲装配、材质、光照、打击感与粒子特效
│  ├─ maps/                   # 熔岩、深海、赛博、武道场四张地图与实体机关
│  ├─ combat/                 # 动作招式与帧数据配置
│  ├─ physics/                # 立体移动与碰撞物理
│  ├─ training/ / pve/ / editor/ # 训练场、破阵试炼、自定义规则工坊
│  ├─ ui/                     # 主页舞台、HUD、菜单、主题与可访问性管理
│  └─ audio.ts                # WebAudio 程序化音效合成
├─ public/art/                # GLB 机甲模型、头像立绘、贴图与子集化字体
├─ scripts/                   # 资源审计、模型导出、E2E 测试与本地信令服务
├─ deploy/                    # 云端与自建信令部署配置（Cloudflare Workers / Render / Nginx）
├─ tests/                     # Vitest 单元测试
└─ .github/workflows/         # CI 质量门与 GitHub Pages 自动部署
```

## 部署说明

- **主入口自动发布**：推送至 `main` 分支或推送 `v*` 版本标签时，`.github/workflows/pages.yml` 会自动执行 `npm run build` 并发布纯静态 `dist/` 到 GitHub Pages（https://xuanyuan12327.github.io/Xuantie-Web/）。
- **免部署联机**：静态站默认直连内置云端公共信令，玩家无需任何服务器配置即可通过 4 位房间码或房间链接联机。
- **可选自建信令**：如需使用独立 HTTPS 信令，可按 [deploy/README.md](deploy/README.md) 部署到 Cloudflare Workers / Render 或任意 Node 主机，并在游戏内「联机对战 → 信令服务器设置」填入地址即可。

## 开源与版权

- **项目代码**：MIT License（详见 [LICENSE](LICENSE)）。
- **3D 渲染引擎**：Three.js（MIT）。
- **字体**：`public/art/fonts/fusion-pixel-12px-monospaced-zh_hans.woff2`（SIL Open Font License 1.1）。
- **音频素材**：全部由 WebAudio 实时程序化合成。
