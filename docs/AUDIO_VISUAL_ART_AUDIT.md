# 《玄铁》视听美术全量问题审计

> 审计日期：2026-12-19 ｜ 代码版本：`xuantie-web@3.0.0-alpha.1`（`main` @ `0c12989`）
> 范围：只记**视听/美术**问题。按玩家第一人称浏览顺序编排：加载页 → 主页面 → 全局 UI → 机甲外观 → 地图资源 → 音频 → 过场与宣传物料。
> 方法：源码逐文件通读 + `public/art` 全部二进制资源解析（GLB 解析、WAV 头解析、PNG 头解析）+ `artifacts/e2e-roguelike/screens/` 15 张、`artifacts/e2e/screens/` 6 张、`docs/screenshots/` 4 张实机截图人工复核 + `docs/references/v32/` 4 张概念图对照。
> 本文件只列问题，不含任何修改建议。编号 `AREA-NN` 可被后续修复台账直接引用。

---

## 0. 资产底账（先看事实）

全项目 3D/图像资产的真实来源结构：

| 类别 | 文件数 | 规格 / 备注 |
| --- | ---: | --- |
| 机甲 GLB | 7 | 每台 27,312–55,460 tris；157–231 个 mesh（= primitive）；节点 187–264；材质槽 8–10；**textures=0、images=0、animations=0、skins=0**；总 11.07 MiB |
| 3D 用位图贴图 | **2** | `mech_trim_normal_01.png` 1024×1024、`mech_trim_orm_01.png` 1024×1024（全项目唯一两张 3D 贴图，7 机共用同一套） |
| 场景/天空/地面/道具位图贴图 | **0** | 全部由 `CanvasTexture` 运行时用 2D canvas 画出来（约 10 个绘制函数，分辨率 1024×640 封顶） |
| 机甲立绘头像 | 7 | PNG 384×384（67–148 KiB），由模型渲染 |
| 地图缩略图 | 4 | PNG 520×260（210–250 KB） |
| Boss 对话立绘 | 5 | WebP（47–84 KiB） |
| 结局 CG | 2 | WebP（76 / 103 KB，960×540 级） |
| 粒子贴图 | 4 | PNG 12×12–16×16（128–147 B/张） |
| 地面贴花 | 3 | PNG 64×64 / 64×32（339 B–3 KB） |
| 樱花植被贴图 | 4 | PNG 32×64 / 96×96 / 128×128（613 B–2.4 KB） |
| 字体 | 3 | NotoSerifSC-Bold 1.47 MB、NotoSansSC-Medium 1.10 MB、FusionPixel 235 KB |
| 音频 | 65 | WAV 共 8.0 MB（BGM 14 + ambience 4 + voice 6 + SFX 41） |
| 视频 / 过场动画 | **0** | — |
| 标识（Logo）位图资产 | **0** | 品牌字标只存在于 CSS 文本渐变与内联 SVG |

**结论性事实**：这个游戏的"美术资产"几乎全部是**代码生成的**——几何体（Box/Cylinder/Sphere/Torus/Plane）、canvas 2D 涂鸦贴图、CSS 渐变与文字。全项目真正的外部位图资产只有 18 张 UI 图（头像/缩略图/立绘/CG）加 11 张不足 128px 的小图。

---

## 1. 加载页（Boot / Loading）

来源：`index.html` 第 9–600 行内联样式 + 1231–1376 行 DOM，`src/boot.ts`，`src/boot.ts:119-125`，`src/main.ts:67/83/114/122/2770/3038`。

### 字体与排版

- **[BOOT-01]** 启动页字体栈首选中文字体是 `"ZCOOL XiaoWei"`（`index.html:21` `--boot-myth`），该项目**没有打包此字体**（`public/art/fonts/` 只有 3 个文件）。`ZCOOL XiaoWei` 缺失 → `"Noto Serif SC"`（未安装，网页字体名与打包的 `NotoSerifSCBundled` 不同名）→ `Songti SC/STSong`（仅 macOS）→ 泛型 `serif`。Windows 上实际落到系统宋体，与主界面的 `NotoSerifSCBundled` 不是同一字形。
- **[BOOT-02]** 启动页英文/技术字体栈 `"Orbitron", "Rajdhani", "Bahnschrift", "DIN Alternate", sans-serif`（`index.html:22-23`）中前两者未打包；`Bahnschrift` 仅 Windows 10+ 自带，`DIN Alternate` 仅 macOS 自带 → Linux/Steam Deck 上直接退化为无衬线系统字体，跨平台启动页字形不可控。
- **[BOOT-03]** 启动页正文 `font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`（`index.html:28/184/220`）三处均**不引用** `tokens.css` 里定义的 `@font-face` 名（`NotoSansSCBundled` / `NotoSerifSCBundled` / `FusionPixel`）；此时打包 CSS 尚未加载，启动页全程吃系统字体。
- **[BOOT-04]** `bootFont()` 只加载并等待 `FusionPixel 12px`（`src/boot.ts:121`，`main.ts:67`）。1.1 MB 的 `NotoSansSC-Medium` 与 1.47 MB 的 `NotoSerifSC-Bold` 不在等待范围内，`index.html` 中**没有任何** `<link rel="preload">`（全文 0 条 preload）。`font-display: swap` 下，启动页淡出 → 标题页先以回退字体画出 → 字体下载完再二次换字（FOUT）。
- **[BOOT-05]** 启动页主字标"玄铁"是纯文本 `h1.boot-logo`（`index.html:1258` + 内联 CSS 渐变/描边），没有任何字标文件、手写字或图形化 Logo；右下水印同为 `data-i18n="boot.logo"` 的垂直文本。
- **[BOOT-06]** 启动页副标/日志文案造词密集且中英混排：`天枢启阵 · 灵枢自检`、`灵枢序列`、`碑铭篆刻字体`、`太虚映现 · 首帧输出`、`TIANSHU · ORBIT`、`SYNC 000%`、`XUANTIE · SEAL`、`READY`、`TIANSHU · BOOT`、`XUANTIE · CORE`、`三维神机引擎`（`index.html:1245-1374`，`boot.ts:17-21`）。
- **[BOOT-07]** 启动页顶栏仍有 `第一赛季 / 熔火觉醒` 徽章（`index.html:1250`），与标题页已收束的买断制定位（"四幕动作肉鸽"）互相矛盾。

### 进度与节奏

- **[BOOT-08]** 5 个步骤的进度权重 22/30/16/10/22（`boot.ts:16-22`）与真实加载量无对应。第 2 步 `menu`（30%）实际内容只有一行 `await preloadMechAssets('blade')`（`main.ts:114`）；第 3 步 `systems`（16%）从 `main.ts:122` 一直跑到 `main.ts:2770` 才 `bootDone('systems')`——中间包含整个战斗场景/服务/UI 的全部同步初始化，玩家实际会长时间卡在 3/5 的"载入中"。
- **[BOOT-09]** 首屏阻塞加载的 `mech_blade.glb` 实测 1,679,284 B（约 1.60 MiB），而代码注释写 "~1MB"（`GlbMech.ts:164`）——注释与事实不符。
- **[BOOT-10]** 进度百分比不是真实字节进度：`targetPct` 是 done 步骤权重求和（`boot.ts:76`），显示值用指数逼近 `shownPct += diff * 0.24` 补间（`boot.ts:67`）——数字是装饰性的，与网络/解析/首帧无关。
- **[BOOT-11]** `MIN_BOOT_MS = 820` 强制最短展示 820ms（`boot.ts:25`，135–137 行），再加 420ms 淡出（`FADE_MS`）→ 即使设备秒开也必须看 ≥1.24 秒启动动画，且**没有跳过入口**。
- **[BOOT-12]** 启动序列没有任何失败/超时分支：`bootReveal(fontReady)` 只在 `main.ts:3038` 的成功路径被调用；`preloadMechAssets` 若网络挂起，界面将永久停在启动页且无重试/错误提示。

### 画面与图形

- **[BOOT-13]** 启动页全部视觉由 CSS/SVG 线条构造：背景 4 层 radial-gradient + 扫描线 + 透视网格（`index.html:36-62`），核心环是 400×400 内联 SVG 的若干 `<circle stroke-dasharray>` + 两个多边形 + 一个文字"玄"（`index.html:1299-1343`）——无插画、无机库画面、无角色/机甲。
- **[BOOT-14]** favicon 是 32×32 内联 SVG 橙色三角（`index.html:8`，`fill='%23ff9a3c'`），与全站主色（金 `#eab554` / 青 `#3de8ff` / 黑 `#04060b`）不一致。
- **[BOOT-15]** 启动页样式与主应用样式是两套：600 行内联 CSS 定义了自己的 `--boot-*` 变量与字体栈，和 `src/ui/theme/tokens.css` 无任何共享；`index.html` 全文 1332 行 / 92.49 KB（gzip 21.52 KB）。

---

## 2. 主页面（标题 / 天枢机库）

来源：`index.html:609-707`、`src/ui/title/TitleStageDirector.ts`（1143 行）、`TitleAmbientDirector.ts`（1067 行）、`src/ui/theme/mythic-scifi.css`、`screens.css`，截图 `02_title_bar.png` / `01_title_consent.png` / `title.png` / `02b_title_en.png`。

### 3D 机库舞台

- **[TITLE-01]** 机库场景没有任何外部模型或贴图文件，整座舞台由 `TitleStageDirector.ts` 里的基本几何体拼装：`PlaneGeometry(72,72)` 地面（纯色 `0x0a1019`，roughness 0.78 / metalness 0.48，第 527–528 行）、`CylinderGeometry(…,12)` 展台（12 边，第 539–549 行）、`RingGeometry` 沟槽、`BoxGeometry` 灯带、`TorusGeometry(…,10,48)` 背环（第 686 行）、`CylinderGeometry(24 段, openEnded)` 两道体积光锥（第 668–671 行）。
- **[TITLE-02]** 舞台的所有图案（星轨符文环、机体纹章、门缝光、光束）都是运行时 `CanvasTexture` 手绘：门光 **8×128**（第 947–948 行）、光束 **16×128**（第 967–968 行）、符文环/纹章最多 **512×512**（第 985/1052 行）。没有一张预渲染的机库贴图。
- **[TITLE-03]** 金属反射环境用的是 three.js 自带 `RoomEnvironment`（`main.ts:80-82`）——一个通用的灰白摄影棚环境，与"东方赛博机库"主题无关；机甲/平台的高光是中性白光。
- **[TITLE-04]** 雾为 `FogExp2(BG_COLOR, 0.026)`（第 144 行），背景纯色；舞台四周无远景资产（无吊臂、整备架、线缆、指示灯阵列、机库内景），"机库"只成立于文案。
- **[TITLE-05]** 7 台机甲各有一套"机库主题"（`SkinPresets.ts` 的 `dojo_forge / deepsea_dock / cyber_spire / armillary_citadel` + `TitleAmbientDirector.ts` 的 `gale / forge / moor`）切换时**只换背景色、灯色和粒子类型**，场景几何完全不变——主题差异是色相差异。
- **[TITLE-06]** 舞台粒子：4 个粒子系统（Ember/Bubble/DataMote/Petal）加一个 200 行内联 shader 的尘埃场（`TitleAmbientDirector.ts:27-90`），粒子都是单色点/圆片（无贴图细节）；樱花树是 `CylinderGeometry(r1,r0,len,6,1)` 六棱枝干 + `IcosahedronGeometry(0.5,0)` 二十面体花团（第 577/597 行）。

### 标题页排版与信息层级

- **[TITLE-07]** 左侧从上到下共 5 层、12 个可交互物：kicker（天枢机库·壹号演武场）→ 主标题（clamp 54–112px 的文本"玄铁"）→ 副标 → 机甲卡（角色名/英文/描述/7 个文字 chip）→ 主 CTA「快速出战」→ 2 个次级 CTA → 3 个入口按钮。右侧 3D 机甲被覆盖。
- **[TITLE-08]** 7 个机甲切换 chip（`#title-roster`）**只有文字**（赤刃/雷炮/铁壁/疾影/猎隼/炽砧/荒狼）+ 两位数字编号，没有缩略图、头像或颜色标识——玩家在标题页选机甲时看不到机器长什么样。
- **[TITLE-09]** 顶栏右侧 5 个平级按钮（`四幕战役 / Boss Rush / 每日种子 / 军械库·档案 / 语言: 中文`）与左侧主 CTA 使用近似权重（细金框、同字号），与主操作「快速出战」争夺第一眼。
- **[TITLE-10]** 顶栏 profile 区（`#title-profile`）是两行约 10px 小字「角斗士 / 天枢机师」+ 菱形图标 + 「● 0」+ 「档案 0%」——两个裸数字（金币/档案）没有文字标签，图标是圆点和菱形，语义不明（`02_title_bar.png`）。
- **[TITLE-11]** 标题页顶部 toast（"已跳过新兵引导…"）直接压在顶栏/「四幕战役」按钮上沿（`artifacts/e2e/screens/title.png`），toast 与顶栏 z 序/纵向留白冲突。
- **[TITLE-12]** 主标题"玄铁"是文本渐变裁字（`mythic-scifi.css:330-347`：`background-image: linear-gradient(...)` + `background-clip: text` + 3 层 `drop-shadow`），左上配 14×14 手绘角标 `::before`、下方 2px 渐变线 `::after`；没有独立字标文件，英文环境下只是把中文衬线体缩小到 5.1vw（`mythic-scifi.css:349`），英文字面仍用中文衬线字族。
- **[TITLE-13]** 装帧文字过密：`title-shell::before` 挂 13px 竖排描边字"玄 鐵 紀 元 · 天 樞 重 工"、`::after` 挂 9.5px 页脚"天枢遥测 · 玄铁灵枢在线 · 壹号机库"——两者在 ≤1480px 宽 / ≤840px 高被 `display:none` 隐藏（`mythic-scifi.css:217/238`），即 1280×720 与 1366×768 下这些细节不存在，只有大屏可见。
- **[TITLE-14]** 同屏色相冲突：金色字标（#eab554）+ 青色描边（#3de8ff）+ 紫色机甲（赤刃默认涂装）+ 粉红发光 + 朱红印章 + 绿色粒子（道场主题）——6 种高饱和强调色同时出现（`02_title_bar.png`）。
- **[TITLE-15]** 3D 机甲边缘是一圈统一浅色反壳描边（`GlbMech.ts:51` `OUTLINE_SLOTS`），在深色背景上像贴纸白边；机甲胸口只有 1 个八角形 core 与头缝一条发光条可见，其余 256² 程序贴图细节在展示尺寸下不可分辨。
- **[TITLE-16]** 机甲在 1280×720 下从脚底到头顶角饰占据约 82% 画面高度：头顶翼角几乎触顶、脚底贴近底边文案线（`02_title_bar.png`）；头部比例极小、双肩三角翼巨大、腰细、裙甲宽——体块像低模玩具而非"重甲"。
- **[TITLE-17]** 机甲的"待机动画"只有整体呼吸（`TitleStageDirector.ts:287-290` 用 `IDLE_CLIP` + 正弦光强），刚体姿态几乎静止；无转身展示、无武器特写、无换机过渡动画。
- **[TITLE-18]** 标题页仅展示 1 台 3D 机甲；点击 7 个 chip 切换为即时替换（没有镜头/转场），其余 6 台在后台预取（`prefetchRemainingMechs`，`main.ts:123`）。

### 首次进入叠加层

- **[TITLE-19]** 新手引导卡（`#title-onboard`，约 40% 宽）从右侧盖住 3D 机甲的躯干与腿部（`02_title_bar.png`）。玩家第一次看到主页面 = 左侧文字墙 + 一张遮挡机甲的大卡片。
- **[TITLE-20]** 首次启动的遥测 consent 弹窗（`01_title_consent.png`）居中盖住标题与机甲；样式是通用深色矩形 + 两个全宽文字的按钮（"同意开启匿名上报 / 拒绝（保持完全离线）"），无图标、无插画、无切角装饰，与金黑主题割裂。
- **[TITLE-21]** 该 consent 弹窗与新手引导卡、标题页入场动画同时触发，首屏出现"弹窗叠卡片"的双覆盖（`01_title_consent.png` 命中）。
- **[TITLE-22]** 标题页所有按钮：主 CTA 是金色渐变 + 斜切角；次级/入口按钮是同样的深底细金框矩形；图标是 24px 单线 SVG（`src/ui/icons.ts`）——除配色外没有按钮层级区分（尺寸/图形/装饰相同）。

---

## 3. 全局 UI / 菜单 / 弹窗 / HUD

来源：`index.html:710-1228`、`src/ui/theme/*.css`（9 个文件 231 KB）、`src/ui/**`，截图 `select.png` / `05_run_map.png` / `09_card_reward.png` / `11_intermission.png` / `03_armory.png` / `07_boss_dialogue.png` / `15_ending.png` / `06/08/14`。

- **[UI-01]** 字号层级普遍偏小：正文/说明 11–13px；`mythic-scifi.css:236` 的 9.5px 页脚；选机卡片副行、chip 数字为 9–10px 级别。1280×720 在笔记本屏上需要凑近看。
- **[UI-02]** 图标体系只有一套 **24×24 单线内联 SVG**（`icons.ts`，`ICONS` 表全为单色 `currentColor` path）；无彩色图标、无 badge、无位图图标。HUD 底部技能栏（`06/08/14` 截图底部）是 6 个 44px 暗底方格，每格一个 24px 线框图标 + 键位小字，辨识度低。
- **[UI-03]** 选机页（`select.png`）：左侧 7 张卡片的头像为 384×384 暗底渲染图缩到约 40×40px，只能看见紫/蓝/橙色块；卡片下方 3 段彩色小条无文字说明。
- **[UI-04]** 选机页右侧详情是一整面文字：引语、被动、4 个玄核 2×2、4 个技能 2×2，合计 10+ 个文本框；没有技能演示动画、武器特写、属性雷达或任何图形化数值对比。
- **[UI-05]** 选机页详情面板背后透出放大的机甲模型（被深色面板压暗、模糊），占 400px 高度却完全看不清，只是"鬼影"背景。
- **[UI-06]** 卡牌奖励（`09_card_reward.png`）：3 张卡是几乎相同的深蓝底文本框（`CardRewardScreen.ts` 只生成 `sa-card-framed / ribbon / tier / tag / desc` 统一模板，无 rarity 字段），无卡面插画、无稀有度角标或卡框分级；每张卡左上只有一个 24px 单线图标 + "Mk.I" + 流派标签 + 两行 12px 描述。
- **[UI-07]** 整备站（`11_intermission.png`）：12+ 个同款圆角文本按钮（"机体维修 (50)"），每格只有 [小图标] + 名称 + 两行说明；无商品图、无分栏/页签、无货架感。
- **[UI-08]** 军械库（`03_armory.png`）：全屏两列纯文字按钮网格（"山门锻造库 [已拥有]" / "赤刃·玄曜漆 [未解锁]"）；无缩略图、无预览图、无涂装配色色块；顶部"档案总进度 0% · 0 合金币"全部为文本数字。
- **[UI-09]** 路线图（`05_run_map.png`）：用横向铺满屏幕的矩形文字按钮表来表示 5 层分支（每格两三个字：遭遇战 / 玄铁秘藏 / 残影精英 / 黑市商栈 / 限时试炼……），**没有连线、没有节点图标、没有路径关系图**；视觉上是一个调试菜单。
- **[UI-10]** 路线图/整备站等模态弹层的遮罩不彻底：背景里标题页的"玄铁"大字、"御太虚重甲"副标、左侧"联机对战/训练实验室"按钮轮廓都清晰可辨（`05_run_map.png`），画面脏、焦点散。
- **[UI-11]** Boss 对话（`07_boss_dialogue.png`）：全彩插画立绘被裁进约 76×76 的圆角小方块，脸与装具细节不可辨；与旁边 3D 低模场景是两套画风。
- **[UI-12]** 结局页（`15_ending.png`）：960×540（16:9）的结局 CG 被放进约 770×213（≈3.6:1）的横幅里，上下裁掉约 60%，人物只剩半身；"山门凯旋 · 普通结局"标题直接压在图左下角。
- **[UI-13]** 过场/章节横幅（`14_act4_boss_battle.png` "太虚·熔核巨像"）：纯 CSS 文字（青白渐变 + 发光），没有底板、纹饰、立绘或镜头画面，直接浮在 3D 场景中央。
- **[UI-14]** HUD 面板沿用旧 1v1 造型：左右各一块「头像 + 名字 + 红血条 + EN/PROP 两条副条 + 圆角外框」，顶部中央「ROUND 1/3 / 95」金字。与四幕肉鸽/战役模式混用（战役里顶部计时虽隐藏，但布局仍是 1v1 双人条）。
- **[UI-15]** HUD 竖条血条用红→橙渐变、能量条青色、体势条金色——同一块面板里三种高饱和渐变条并排，视觉噪音大。
- **[UI-16]** 结算/结局页的"复制 / 导出战绩分享卡"按钮没有分享卡预览、没有图形化战绩卡（只有文字按钮）。
- **[UI-17]** 中英混杂标签遍布界面：`BUY-TO-PLAY`、`Boss Rush`、`STEP 01 / 03`、`ARCHIVE`、`WORKSHOP`、`CAREER`、`ROUND 1/3`、`HOOK` 标签、`Mk.I / Mk.II`、`OPTIONS`、`Lv.3 上限` 等，与中文标题同屏。
- **[UI-18]** 同一类容器（面板/卡片/按钮/提示）都是"深蓝黑底 + 1px 细金边 + 小圆角"，层级只靠边框透明度/亮度差别；全站没有阴影深度、材质纹理或角饰区分。
- **[UI-19]** 旧赛季/通行证/任务 UI 仍在 DOM 里（`#screen-career`：`第一赛季 · 熔火觉醒`、`任务`、`赛季通行证`、`解锁高级轨道`，`index.html:788-837`），部分入口仅被 `.hidden` 隐藏；与买断制定位冲突。
- **[UI-20]** 新手指引卡 `#title-onboard`：深色矩形 + 6 行文字 + 两个按钮，无引导员形象/插画/图示，靠纯文本列操作键位。
- **[UI-21]** 选机/地图/记录页的头部都有 `STEP 01 / 03`、`STEP 03 / 03` 步骤编号（`index.html:713/735`），但肉鸽模式并不走这套 3 步流程——编号语义混乱。
- **[UI-22]** CSS 体量：`screens.css` 102 KB、`hud.css` 51 KB、`mythic-scifi.css` 27 KB、`components.css` 17 KB、`roguelike-ui.css` 12 KB、`impact.css` 12 KB、`fp.css` 11 KB、`base.css` 5 KB、`tokens.css` 5 KB；外加 `index.html` 600 行内联样式——内联/旧/新三套样式并存。

---

## 4. 机甲外观（7 台主角机 + 杂兵 + Boss）

### GLB 本体（实测解析）

| 文件 | 大小 | mesh 数 | 三角面 | 节点 | 材质槽 | 贴图 | 动画 | 蒙皮 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| mech_blade.glb（赤刃） | 1.60 MB | 208 | 38,232 | 238 | 9 | 0 | 0 | 0 |
| mech_cannon.glb（雷炮） | 1.59 MB | 231 | 37,704 | 264 | 10 | 0 | 0 | 0 |
| mech_tank.glb（铁壁） | 1.40 MB | 176 | 35,264 | 210 | 9 | 0 | 0 | 0 |
| mech_dash.glb（疾影） | 2.13 MB | 184 | 55,460 | 219 | 9 | 0 | 0 | 0 |
| mech_falcon.glb（猎隼） | 1.52 MB | 157 | 36,676 | 187 | 9 | 0 | 0 | 0 |
| mech_anvil.glb（炽砧） | 1.63 MB | 200 | 38,144 | 231 | 8 | 0 | 0 | 0 |
| mech_wolf.glb（荒狼） | 1.20 MB | 162 | 27,312 | 193 | 8 | 0 | 0 | 0 |

- **[MECH-01]** 7 台 GLB **全部 0 贴图、0 嵌入图像、0 动画片段、0 蒙皮（skins）**。顶点属性只有 `POSITION / NORMAL / TEXCOORD_0 / COLOR_0`（**没有 TANGENT**）。
- **[MECH-02]** 每台由 157–231 个独立 mesh/primitive 与 187–264 个节点组成，逐装甲块硬拆；无 LOD 网格、无实例化源数据，全部靠 `GlbMech.ts` 运行时按组×材质槽×tier 合并。
- **[MECH-03]** 材质槽 8–10 个/台（`armor_primary / armor_secondary / armor_dark / edge_wear / mechanical_joint / weapon_metal / horn_paint / hazard_stripe / energy_core / energy_core_hot` + 专属 `belt_cream / feather_red / claw_gold / fin_cyan`）。
- **[MECH-04]** 表面贴图全是运行时 256²/128²/64² canvas 绘制（`MechTextures.ts:7` 注释与 214/503/561/573/638 行实测），色彩图、ORM、法线三套都是 canvas 程序噪声；7 台各自生成一套（非共享通用图集以外）。
- **[MECH-05]** UV 不是模型自带展开：GLB 虽然有 `TEXCOORD_0`，但运行时贴图用 `addBoxUV`（`GlbMech.ts:206`）**盒式投影 UV** 覆盖；装甲折面处纹素密度不等、接缝横扫甲片，细节贴图无法跟随零件边界。
- **[MECH-06]** 全项目唯一手工 3D 细节贴图是共用 Trim Sheet：`mech_trim_normal_01.png`（1024²，183 KB）+ `mech_trim_orm_01.png`（1024²，95 KB）——7 台机器共用同一张，所有硬表面的面板线/铆钉样式相同。
- **[MECH-07]** 装甲磨损是 256² 画布上 0.7–2px 的随机划痕（`MechTextures.ts:173-183` `drawScratches` / `drawEdgeChips`），放到 1080p 机体上表现为噪点而不是金属磨损。
- **[MECH-08]** 能量核心自发光 idle 1.05–1.22 / hot 3.10–3.55（`MechMaterials.ts:21` 参数带），但屏幕后处理 bloom 阈值 0.94–0.95、强度仅 0.17–0.24（`LightingProfile.ts` 头注释），发光几乎不扩散，截图中只是亮色块。
- **[MECH-09]** 轮廓是反壳（inverted-hull）描边，只作用于 `armorPrimary / armorSecondary / armorDark / horn / weapon` 5 个槽且 tier<2（`GlbMech.ts:51/450`）；从实机截图看是一圈等宽浅色/队色硬边，近景边缘厚重、远景发白。
- **[MECH-10]** 没有任何机甲有头部的独立结构：没有面罩分件、传感器阵列或可动头部细节，头部就是 1–2 个几何体 + 一条发光细条（`02_title_bar.png`、`select.png`）。
- **[MECH-11]** 手/脚/关节是方块与圆柱体块（`02_title_bar.png` 右手持刀处，握持手指不存在）。
- **[MECH-12]** 7 张头像立绘（`ui_portrait_*.png`，384×384）由模型渲染（`scripts/blender-keyart.py` / `art-export-mechs.mjs`），整体亮度极低、暗部死黑（见 `public/art/ui/mechs/ui_portrait_blade.png`），缩到 40px 后只能看出头盔轮廓与主色。
- **[MECH-13]** 8 套涂装（`SkinPresets.ts`：7 台专属 + `skin_honor_primordial`）只改 `primaryHex / accentHex / trailHex` 三个颜色值（`applyMechSkinPreset` 重新生成 armorMaps），不换模型、不换纹样、不换材质——「换色」即「换装」。
- **[MECH-14]** 机甲在战斗的第三人称俯视下只有约 100px 高（`06/08` 截图左侧），全部材质/贴图细节不可读，只剩轮廓+主色。
- **[MECH-15]** 与概念图差距：`docs/references/v32/mech_roster_concept.jpg` 为 4K 级硬表面 PBR 机设（分件、缝隙、光照、旧化），实机为扁平块面拼接，细节密度和明暗层次不在同一量级。

### 动画系统

- **[MECH-16]** 动画为**无骨骼的刚体组旋转**：`PoseSample` 只有 11 个标量通道（`torsoX/Y/Z、armRX/RZ、armLX/LZ、elbowRX/LX、bodyY/Z`，`PoseTrack.ts:8-20`）——**腿、脚、膝、头、手指完全不参与动画**。
- **[MECH-17]** 10 个 clip（`attack / skill_q / skill_e / skill_r / parry / staggered / hurt / jump / landing / dash`）全为共享模板（`makeAgileShared` / `makeHeavyShared` 两套，7 机复用）——同体型机甲动画同质。
- **[MECH-18]** 没有行走/奔跑/待机/空中循环动画（只有 `IDLE_PERIOD=6.4s` 的轻微呼吸与光强变化）；移动靠整体位移，无脚步、无转身、无起步停步。
- **[MECH-19]** 动画只有关键帧线性/缓动插值（`easeIn/easeOut/easeInOut/snap`，`PoseTrack.ts:44-52`），无动画混合、无 IK、无 root motion、无受击方向反应；受击固定播 `hurt`。
- **[MECH-20]** `PoseTrack` 每段轨道时间极短（hurt 0.28s 量级），动作起落由 HUD/特效补，没有武器轨迹帧与攻击前摇的逐帧对齐资产；技能演出依赖通用刀光 shader（`fx.ts`）。

### 杂兵与 Boss

- **[MECH-21]** 5 类杂兵（`Minions.ts` 的 drone / turret / trooper / shield_heavy / caster）全部由 10–14 段 Sphere/Cylinder + Box + Torus 拼成（例：drone = Sphere(0.42,14,10) + Cylinder(14) + Torus(8,18) + 2×Box，`Minions.ts:140-155`），每只 4–12 个 primitive。
- **[MECH-22]** 镇岳·残剑（Act 1 Boss）外观 = 赤刃骨架 + `CylinderGeometry(0.24,0.8,0.24,8)` 斗笠 + 5 片 `BoxGeometry` 披风 + `BoxGeometry(0.06,0.12,2.25)` 太刀（`Act1Encounter.ts:86-117`）——几何体拼贴。
- **[MECH-23]** 其余 4 个 Boss（渊瞳 / 灵枢 / 太虚 / 原初玄铁）全部是放大英雄骨架 + `Cylinder/Box/Torus/Octahedron/Cone` 挂件（`CampaignEncounters.ts:105-146`），无专属模型。
- **[MECH-24]** 7 位残影精英 = 通用英雄骨架 + 紫色自发光 + 单个 `TorusGeometry` 光环（`attachBossVisualVariant`），7 只共用同一套紫色滤镜与轮廓。
- **[MECH-25]** Boss 出场、转阶段、处决没有独立镜头资产或 CG/Cut-in 插画（只有文字横幅与通用运镜），5 张 Boss 立绘只在对话里出现（见 CUT 部分）。
- **[MECH-26]** 杂兵、Boss、主角机两套精度体系（主角 GLB 3–5 万面，杂兵几何体 1k–6k 面）同屏并置时材质与描边风格不完全一致。

---

## 5. 地图资源（4 张主图 + 终幕 + 天空 + 道具）

来源：`src/maps/dojo/DojoArena.ts`、`deepsea/DeepseaArena.ts`、`cyber/CyberArena.ts`、`lava/LavaArena.ts`、`shared/VerticalKit.ts`（877 行）、`shared/ArenaBuilder.ts`、`src/art/env/SkyDome.ts`、`src/art/lighting/*`、`src/art/post/GradePresets.ts`，截图 `06/08/14`、`battle_lava.png`、`battle_1920x1080.png`。

- **[MAP-01]** 4 张地图**没有任何外部贴图或 3D 模型文件**。地面/墙面/纹样贴图全部由 `canvasTexture(w,h,draw)` 运行时 2D 绘制，最大 1024×640（`DojoArena.ts:24`、`DeepseaArena.ts:21`、`CyberArena.ts:21`）；墙体/箱子/柱子/灯笼/鸟居/平台/机关全部是 `BoxGeometry / PlaneGeometry / CylinderGeometry / SphereGeometry / TorusGeometry / CircleGeometry` 硬编码摆位。
- **[MAP-02]** 地面贴图纹素密度不足：以武道场为例，地板 `BoxGeometry(25,0.6,16)` × `ARENA_SCALE 1.55` ≈ 38.75×24.8 m，贴一张 1024×640 canvas ≈ 26 px/m；第一人称贴地看地面是一层软糊色块（对比商业游戏常见 512px/m 级别）。
- **[MAP-03]** 全部 canvas 贴图固定 `anisotropy = 4`（`ArenaBuilder.ts:10`、`MechTextures.ts:88/667`、`TextureBaker.ts:62`，全工程只有这 4 处赋值），没有按设备能力取 `renderer.capabilities.getMaxAnisotropy()`——斜视角地面/地板快速糊掉。
- **[MAP-04]** 全 4 张图里只有**武道场地面**带 PBR 材质贴图（`DojoArena.ts:98` 的 `bakeMaterialMaps`：`size: 128`、normalStrength 4.6、aoStrength 2.0，经 `floorBake.normalMap / roughnessMap / aoMap` 接入）；其余 3 张图的地面、全部墙体、道具、平台**没有任何 normal/roughness/ao 贴图**（`maps` 目录检索 `normalMap|roughnessMap|metalnessMap|envMap` 仅 Dojo 这 1 处）。
- **[MAP-05]** 那张唯一烘焙贴图的分辨率是 **128×128**（`DojoArena.ts:99`）——即使有法线也只到 128 像素 tile。
- **[MAP-06]** 贴图噪点为 `noiseDots()` 里的 `Math.random()`（`ArenaBuilder.ts:14-21`）——每次刷新页面地图噪点像素都不同（不可复现、不可缓存），纯视觉噪点密度依赖随机。
- **[MAP-07]** 几何体分段极低：圆柱 6–16 边、球 8–16 段、环 6–24 段、所有箱子/台子是无倒角 `BoxGeometry`——`06/08` 截图里两排大木箱棱角生硬、无破损、无接缝，像仓库测试白模。
- **[MAP-08]** 地面贴花 3 张：`decal_crack_01.png` 64×64（505 B）、`decal_petal_pile_01.png` 64×32（339 B）、`decal_scorch_01.png` 64×64（3 KB）——贴在数米见方的地面会是低分辨率模糊块。
- **[MAP-09]** 粒子源贴图 4 张：`fx_bubble_01.png` 16×16（147 B）、`fx_data_01.png` 12×12（128 B）、`fx_ember_01.png` 12×12（132 B）、`fx_petal_01.png` 16×16（130 B）——基本是纯色小方块；`battle_lava.png` 里的火星是放大的马赛克方块（无渐变、无拖尾、无体积）。
- **[MAP-10]** 天空穹顶 `SkyDome.ts`：`SphereGeometry(110,20,14)` + 单色 `MeshBasicMaterial`（每幕一个纯 hex，如 dojo sky `0x1e2538`），没有天空渐变/云/星/月/远山图；所有远景剪影是纯色几何体——dojo 6 个 `ConeGeometry(16,36,8)` + 2 根 Box 柱 + 1 根横梁 Box + 1 个 Torus；cyber 8 个 `BoxGeometry(10,h,10)`；lava 1 个 `TorusGeometry(56,3.2,8,28)` + 4 个 `CylinderGeometry(4,7,44,10)`；deepsea 5 个 Torus；终幕 3 个 Torus（全图 ≤4000 tris）。
- **[MAP-11]** 环境反射无 HDRI：`BiomeEnv.ts` 用 `ENV_SPECS` 手写 gradient dome 色标 + 若干 emissive 平面经 PMREM 生成 → 反射是平滑渐变和色块，没有真实环境细节。
- **[MAP-12]** 全场无环境光遮蔽（无 SSAO/GTAO/接触阴影）；渲染器只开 `PCFSoftShadowMap`（`main.ts:73-74`）。`06/08/14` 中箱子/台子底部与地面缺少接地暗部，物体发飘。
- **[MAP-13]** 后处理层次极薄：仅 bloom + 简单 grade；参数被刻意压到 bloom `threshold 0.94–0.95`、`strength 0.17–0.24`、`radius 0.36–0.42`、扫描线 0、grain 0.008–0.011、vignette 0.14–0.20（`LightingProfile.ts` 头注释与 `GradePresets.ts`）——画面没有辉光、没有景深、没有色调细节，观感接近"默认 Three.js 场景"。
- **[MAP-14]** 单色化严重：`battle_lava.png` 里地面、天空、道具、远景清一色橙红，明度/饱和度拉不开，主体机甲被同色淹没；`06_campaign_battle.png` 木地板大面积平铺棕色，缺少主色/辅色/点缀色层次。
- **[MAP-15]** 道具复用与重复感：`06/08` 的是同一批大木箱（同一木纹 canvas 贴图、同一尺寸比例）成排出现；4 张图的地面/木/石/金属质感全部出自同几个 canvas 手绘函数（同样的笔触、线宽、噪点），材质之间区分度低。
- **[MAP-16]** 机关（火盆、涡轮、激光塔、地火、移动平台）全部是几何体 + additive 发光片，没有体积光/烟雾/热浪/粒子流等氛围资产；`14_act4_boss_battle.png` 里熔岩图远景基本是暗褐剪影块。
- **[MAP-17]** 4 幕的 Boss 专用场仅仅是在同一张图上加摆了若干道具（无独立场景/贴图/光照资产），与普通遭遇战场共享同一套素材。
- **[MAP-18]** 地图缩略图（`public/art/ui/maps/ui_map_*.png`，520×260，210–250 KB）与战斗内 3D 画面不是同一视角/风格（偏示意图），地图选择界面的图片不代表实际进入后的画面。
- **[MAP-19]** 场景内没有任何可读的材质文字/标识（招牌、地标、铭文），环境叙事 100% 由 UI 文案承担；3D 世界没有"名字"。
- **[MAP-20]** 樱花植被：树皮贴图 32×64（613 B）、花冠 96×96–128×128（1–2.4 KB），枝干为 6 段圆柱、花团为 0 级细分 `IcosahedronGeometry(0.5,0)` 二十面体（`TitleAmbientDirector.ts:540-600`）——极度低模。
- **[MAP-21]** 拆箱/场景粒子 `makeParticles` 用默认 64×64 radial-gradient 白色圆点 + `Math.random()` 位置（`ArenaBuilder.ts`），与地图主题无关的通用光点。
- **[MAP-22]** 地图几何体没有合并/实例化优化（box/cyl 每个单独 `new Mesh`，同款木箱/柱子各自成 mesh），视觉上同款材质+同款 UV 的重复块加剧了"程序生成"观感。

---

## 6. 音频（"听"）

来源：`public/art/audio/**` 全部 65 个 WAV 逐个解析，`scripts/generate-audio-assets.py`（23.7 KB），`src/audio.ts`。

### BGM / 环境音

- **[AUD-01]** 14 条 BGM 全部是 **6.00–10.91 秒**的循环片段：`bgm_boss_primordial_*` 6.00s、`bgm_boss_*` 6.67s、`bgm_act4_lava_*` 6.96s、`bgm_act3_cyber_*` 7.06s、`bgm_act2_deepsea_*` 7.62s、`bgm_act1_dojo_*` 7.87s、`bgm_hangar_base` 10.43s、`bgm_ending_base` 10.91s。
- **[AUD-02]** 全部 BGM 为 **22050 Hz、单声道、16-bit PCM WAV**（`SR_BGM = 22050`，`generate-audio-assets.py:19`），Nyquist 上限 11.025 kHz——金属高频、镲片空气感在采样层面就不存在。
- **[AUD-03]** BGM 合成是纯 numpy 正弦叠加：`np.sin` 基波 + 2/3 次泛音 + `tanh` 饱和（脚本 282–290、304–315 行），没有采样乐器、鼓组、混音母带；听起来是电子音/风铃琶音。
- **[AUD-04]** 所有曲目共用同一段旋律模版 `melody_pattern = [0, 2, 4, 3, 2, 4, 5, 2, 0, 3, 4, 2, 5, 4, 3, 1]`（第 311 行）和 `scale_semis` 五声音阶；各曲区别只有 `(bpm, root_hz, scale_semis, has_combat)` 四个参数（`synth_bgm_pair`）。
- **[AUD-05]** 所谓"自适应双轨垂直混音"（`audio.ts:447-472`）是把 base 与 combat 两个独立 loop 同时 `loop=true` 播放、交叉调 `GainNode`——没有小节对齐、没有过渡段、没有节奏分层；而且每首只有 6–8 秒，两层在同一小段里同步重复。
- **[AUD-06]** 4 条环境音（`amb_cyber/deepsea/dojo/lava`）均为 **8.00 秒、22050 Hz、单声道**、过滤噪声（`synth_ambience`：`fft_band_filter(noise, ...)`），没有周期变化/事件点（lava 除外有个 1046.5Hz 正弦回声声呐）。
- **[AUD-07]** 14 条 BGM 共约 4.45 MB、4 条 ambience 约 1.41 MB——用未压缩 WAV 存极短合成循环，体积与内容严重倒挂。

### 音效 / 语音

- **[AUD-08]** 41 条 SFX 全部 0.08–1.05 秒（`uiMove.wav` 80ms、`uiClick.wav` 140ms、`slash.wav` 260ms、`hit.wav` 200ms…），制作方式为 `modal_ring()`（衰减正弦模态）、`freq_sweep()`（正弦扫频）、`fft_band_filter(noise)` 三层合成（脚本 69–110 行）——全部是"哔/嗡/嚓"合成音，无金属碰撞、机械、材质、身体的实录采样。
- **[AUD-09]** `voice/` 目录 6 个文件（`act_clear / ally_down / ally_revived / boss_entrance / overdrive_burst / parry_break`）**全部等长 1.05 秒、等大小 92,654 B**——是合成 horn/stinger，不是人声配音；目录名 `voice` 有误导性。
- **[AUD-10]** 65 条音频**无一立体声**（全部 ch=1）；`AudioEngine` 仅部分 SFX 走 `PannerNode`（`audio.ts:519-537`，`refDistance=4, maxDistance=45`），BGM、ambience、voice 全部直进 `musicBus` 无空间定位、无声道分离。
- **[AUD-11]** 无混响/无 IR/无距离低通/无遮挡衰减；除 `duckMusic()` 简单降增益（`audio.ts:357-363`）外无动态处理。
- **[AUD-12]** 无音乐-玩法同步：无节拍时钟、无连击音阶递进、无 Boss 阶段音乐切换（只有 base/combat 两轨调音量）。
- **[AUD-13]** 音频全部由 `scripts/generate-audio-assets.py` 生成（numpy 脚本），非音乐人/音效库/版权素材，无任何真实乐器/人声/环境录音。
- **[AUD-14]** 音频首次预加载时机：`preloadAllSamples` 只在首次 `pointerdown/keydown` 后触发（`main.ts:940-946`）——首次点击的同一瞬间要现下载并解码 41 个 WAV（约 1.6 MB SFX），首击音效可能延迟。

---

## 7. 过场 / 立绘 / 结局 / 宣传物料

- **[CUT-01]** 全游戏 **0 个视频、0 段 CG 动画、0 个 Action 特写镜头资产**；所有"演出"= CSS 文字横幅 + 相机位置移动 + HUD 弹出 + 通用特效。
- **[CUT-02]** 5 张 Boss 立绘（`ui_boss_{zhenyue,yuantong,lingshu,taixu,primordial}_01.webp`，47–84 KiB）唯一出现位置是 Boss 对话的 ~76px 方框（`07_boss_dialogue.png`）——高分辨率立绘被压到几乎不可用。
- **[CUT-03]** 结局 CG 仅 2 张（`ui_ending_normal_01.webp` 76 KB、`ui_ending_true_01.webp` 103 KB，960×540 级），无开场 CG、无幕间插画、无角色立绘。
- **[CUT-04]** 2D 立绘/CG 是日系动漫厚涂风（红甲武士、仙山、飞鸟），3D 世界是低模方块机甲——2D 与 3D 不是同一套设定，玩家无法把立绘对应到游戏里的 Boss。
- **[CUT-05]** 剧情全部 3–4 句文本 + 一张小头像；无配音（`voice/` 是 stinger），无字幕风格化面板。
- **[CUT-06]** 商店物料 0 件：4 套 Steam 胶囊图、60 秒实机预告片、6 张 1920×1080 截图均未制作（`docs/M4_STORE_ASSETS_SPEC.md` 状态 `BLOCKED_MARKED`）。
- **[CUT-07]** `docs/references/v32/` 的 4 张概念图（`title_hangar_concept.jpg` / `battle_hud_concept.jpg` / `lava_arena_concept.jpg` / `mech_roster_concept.jpg`）是全套成片级画风（4K 概念图），与实际截图不是同一质量层级；概念图从未转化为可用的产品资产。

---

## 8. 汇总：按"来源"看视听资产结构

| 画面元素 | 实际来源 | 是否有专用美术资产 |
| --- | --- | --- |
| 加载页全部图形 | 内联 CSS + 内联 SVG | 无 |
| 标题/机库舞台 | 代码几何体 + 512² canvas 手绘环 | 无 |
| 标题字标 | CSS 文本渐变 | 无（无 logo 文件） |
| 7 台机甲网格 | GLB（无贴图） | 有模型，无贴图/无动画 |
| 机甲表面细节 | 256² canvas 程序生成 | 无 |
| 机甲动画 | 共享模板刚体旋转（11 通道） | 无（无骨骼/无动作资产） |
| 7 张头像 | 模型渲染 384² | 有（渲染产物） |
| 5 张 Boss 立绘、2 张结局图 | 外部 WebP | 有（但尺寸小、出现地方小） |
| 4 张地图场景 | 基本几何体 + 1024×640 canvas 涂鸦 | 无 |
| 天空/远景 | 单色球 + 纯色几何剪影 | 无 |
| 地面 PBR 贴图 | 128² 烘焙（仅道场地面） | 仅 1 处 |
| 粒子/贴花/樱花 | 12–128 px 小图（128 B–2.4 KB） | 微型占位级 |
| BGM | 6–11s、22.05kHz 单声道 numpy 正弦循环 | 无（脚本合成） |
| SFX / voice | 0.08–1.05s 合成音 | 无（脚本合成） |
| 过场/预告片/商店物料 | — | 无 |

### 按严重度汇总的原子问题数

| 板块 | 编号范围 | 条数 |
| --- | --- | ---: |
| 加载页 | BOOT-01 … BOOT-15 | 15 |
| 主页面 | TITLE-01 … TITLE-22 | 22 |
| 全局 UI / 弹窗 / HUD | UI-01 … UI-22 | 22 |
| 机甲外观（含杂兵/Boss/动画） | MECH-01 … MECH-26 | 26 |
| 地图资源 | MAP-01 … MAP-22 | 22 |
| 音频 | AUD-01 … AUD-14 | 14 |
| 过场 / 结局 / 商业物料 | CUT-01 … CUT-07 | 7 |
| **合计** | — | **128** |

---

## 附录 A：全量图片资源规格速查

| 资源 | 规格 | 大小 |
| --- | --- | ---: |
| `textures/mech_trim_normal_01.png` | 1024×1024 RGB 8bit | 183,032 B |
| `textures/mech_trim_orm_01.png` | 1024×1024 RGB 8bit | 95,196 B |
| `ui/mechs/ui_portrait_*.png` ×7 | 384×384 RGB 8bit | 67–148 KiB |
| `ui/maps/ui_map_*.png` ×4 | 520×260 RGBA 8bit | 210–243 KiB |
| `ui/bosses/ui_boss_*_01.webp` ×5 | WebP | 47–84 KiB |
| `ui/endings/ui_ending_*_01.webp` ×2 | WebP | 76 / 103 KiB |
| `decals/decal_crack_01.png` | 64×64 RGBA | 505 B |
| `decals/decal_petal_pile_01.png` | 64×32 RGBA | 339 B |
| `decals/decal_scorch_01.png` | 64×64 RGBA | 3,055 B |
| `particles/fx_bubble_01.png` | 16×16 RGBA | 147 B |
| `particles/fx_data_01.png` | 12×12 RGBA | 128 B |
| `particles/fx_ember_01.png` | 12×12 RGBA | 132 B |
| `particles/fx_petal_01.png` | 16×16 RGBA | 130 B |
| `vegetation/sakura/env_dojo_sakura_bark.png` | 32×64 RGBA | 613 B |
| `vegetation/sakura/env_dojo_sakura_canopy_front.png` | 96×96 RGBA | 1,325 B |
| `vegetation/sakura/env_dojo_sakura_canopy_mid.png` | 128×128 RGBA | 2,400 B |
| `vegetation/sakura/env_dojo_sakura_canopy_back.png` | 128×128 RGBA | 2,436 B |
| 字体 `NotoSerifSC-Bold.woff2` | woff2 | 1,475,284 B |
| 字体 `NotoSansSC-Medium.woff2` | woff2 | 1,099,572 B |
| 字体 `fusion-pixel-12px-monospaced-zh_hans.woff2` | woff2 | 235,008 B |

## 附录 B：全量音频资源规格速查

| 分组 | 数量 | 格式 | 时长 | 大小合计 |
| --- | ---: | --- | --- | ---: |
| `bgm/*.wav` | 14 | 22050 Hz / mono / 16-bit WAV | 6.00–10.91 s | ≈4.45 MB |
| `ambience/*.wav` | 4 | 22050 Hz / mono / 16-bit WAV | 8.00 s | ≈1.41 MB |
| `sfx/*.wav` | 41 | 44100 Hz / mono / 16-bit WAV | 0.08–1.05 s | ≈1.5 MB |
| `voice/*.wav` | 6 | 44100 Hz / mono / 16-bit WAV | 1.05 s（全部等长） | 555,924 B |
| 合计 | 65 | 全部单声道 | — | ≈8.0 MB |