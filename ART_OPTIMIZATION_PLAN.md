# VANTA Web 美术优化实施方案
> 状态：已合并 · 历史参考（细节由整合总案承载）  
> 最后验证：2026-12-17  
> 对应模块：`src/art/`  
> 验收：[docs/README.md](docs/README.md)

> 适用项目：`Xuantie-Web 仓库根目录`  
> 目标：在现有 Three.js 战斗工程上建立高扩展、数据驱动、可继续替换为手绘像素资源/GLB 模型的实时美术体系。

---

## 1. 现状结论与必须解决的问题

当前工程使用 Three.js `0.180`、TypeScript 和 Vite，美术资源全部由程序化几何体与 Canvas 纹理生成。

已确认的实现基础：

- `src/main.ts`：已配置 ACES 色调映射、sRGB 输出、`PMREMGenerator`、`UnrealBloomPass`、自定义调色 Shader 和三档画质。
- `src/models.ts`：`MechRig` 已具备躯干、头、手臂、肘、腿、膝、武器、翅膀、护盾和推进器等层级，并通过代码驱动待机、移动、攻击、技能、冲刺、格挡、受击和死亡姿态。
- `src/arena.ts`：包含熔岩、深海、赛博、武道场四张地图，使用 Canvas 地面纹理、基础几何体、动态机关、点光源和 `THREE.Points` 环境粒子。
- `src/fx.ts`：已有战斗特效基础对象。
- `src/ui.ts`、`index.html`、`src/style.css`：菜单、选人、地图、HUD、结算和设置均为 DOM UI。

当前美术表现与参考图之间的核心差距：

1. 武道场樱花树由 `IcosahedronGeometry` 色块球组成，整体仅做轻微 `rotation.z` 摆动，缺少手绘叶簇、枝干层级、弹簧反馈和叶片脱离过程。
2. 樱花、火星、气泡、数据微粒均为方形 `Points`，并在 CPU 中逐粒子更新位置；缺少贴图、旋转、翻转、阵风、落地堆积、爆发和复生长状态。
3. Canvas 纹理主要输出颜色图，缺少法线、粗糙度、AO、自发光和细节遮罩，材质层次不足。
4. 多张地图存在大量动态点光源和基础几何体，静态阴影、接触阴影、光照探针和假辉光没有形成统一性能策略。
5. 战斗事件与环境反馈没有统一总线，冲刺、锤击、炮击、落地和爆炸不能驱动植被、粒子、贴花、震屏和镜头效果。
6. DOM UI 是通用科技蓝样式，尚未形成与旧版像素字体、机甲配色、街机速度线和像素图标一致的视觉系统。

最终实施方向固定为：

> **竞技可读性优先的风格化 3D 像素舞台：手绘簇状植被与程序化硬表面机甲共存，统一风场、GPU 环境粒子、战斗事件反馈、材质贴图、光照后期和像素街机 UI。**

---

## 2. 新增美术架构

在不改变 `Battle`、网络同步、碰撞和技能数值接口的前提下，新增以下模块：

```text
src/art/
├── ArtDirector.ts              全局美术时间、画质、主题和事件入口
├── ArtCueBus.ts                战斗美术事件总线
├── wind/
│   └── WindDirector.ts         风向、风力、阵风、局部冲量
├── particles/
│   ├── GpuAmbientField.ts      GPU 环境粒子基类
│   ├── PetalSystem.ts          花瓣/落叶系统
│   ├── EmberSystem.ts          火星/灰烬系统
│   ├── BubbleSystem.ts         气泡/水流微粒系统
│   └── DataMoteSystem.ts       赛博数据粒子系统
├── vegetation/
│   ├── PixelCanopy.ts          手绘叶簇树冠
│   ├── SpringBranch.ts         弹簧枝干
│   ├── GroundLitter.ts         地面落叶/花瓣堆积
│   └── VegetationRegistry.ts
├── materials/
│   ├── TextureBaker.ts         Canvas 高度图转法线/AO/粗糙度
│   ├── MaterialLibrary.ts      地图和机甲共享材质
│   └── DecalLibrary.ts         焦痕、裂纹、水迹、弹孔、落叶贴花
├── lighting/
│   └── BiomeLighting.ts        地图灯光、探针、假辉光和接触阴影
├── post/
│   └── GradePresets.ts         每张地图的调色、Bloom、颗粒和像素强度
└── ui/
    └── pixel-theme.css         像素 UI 设计变量和组件样式
```

地图构建代码按生物群系拆分：

```text
src/maps/
├── createArena.ts
├── shared/
│   ├── ArenaBuilder.ts
│   ├── HazardFactory.ts
│   ├── PropFactory.ts
│   └── ArenaTypes.ts
├── lava/LavaArena.ts
├── deepsea/DeepseaArena.ts
├── cyber/CyberArena.ts
└── dojo/DojoArena.ts
```

拆分过程中必须保留现有 `ArenaRuntime` 对外结构：`group`、`bounds`、`obstacles`、`hazards`、`spawns`、`update(time, dt)` 和 `dispose()`。

---

## 3. 数据驱动的生物群系配置

每张地图必须提供统一的 `BiomeArtConfig`，禁止把颜色、雾、风、粒子、灯光和后期参数继续散落在构建函数中。

```ts
export interface BiomeArtConfig {
  id: 'lava' | 'deepsea' | 'cyber' | 'dojo';
  palette: {
    ground: number;
    primary: number;
    secondary: number;
    accent: number;
    fog: number;
  };
  fog: { color: number; density: number };
  exposure: number;
  bloom: { strength: number; radius: number; threshold: number };
  grade: {
    saturation: number;
    contrast: number;
    shadowTint: number;
    highlightTint: number;
    grain: number;
    scanline: number;
  };
  wind: {
    direction: number;
    baseSpeed: number;
    gustAmplitude: number;
    gustFrequency: number;
    turbulence: number;
  };
  ambientParticles: {
    type: 'ember' | 'bubble' | 'data' | 'petal';
    count: number;
    size: number;
    area: { hw: number; hd: number; height: number };
  };
  vegetation: Array<{
    type: 'sakura' | 'bamboo' | 'coral' | 'seaweed' | 'none';
    x: number;
    z: number;
    scale: number;
    phase: number;
  }>;
}
```

`ArtDirector` 负责加载配置、更新全局时间、切换后期预设、分发战斗 Cue 和统一释放资源。

---

## 4. 参考图风格的核心实现：风场、树冠、落叶与复生长

## 4.1 风场系统

新增 `WindDirector`，输出连续风状态：

```ts
export interface WindSample {
  directionX: number;
  directionZ: number;
  speed: number;
  gust: number;
  turbulence: number;
}
```

风场必须包含：

- 基础风向和风速；
- 低频阵风包络；
- 高频噪声扰动；
- 按高度增强的弯曲系数；
- 局部瞬时冲量，用于锤击、爆炸、冲刺和落地；
- 地图主题预设：熔岩热浪、深海暗流、赛博气流、武道场柔风。

风场只驱动视觉表现，不修改角色移动、弹道、碰撞、技能判定或网络同步状态。

## 4.2 手绘簇状树冠

武道场樱花树必须移除“光滑几何体球堆”的最终视觉方案，改为以下结构：

```text
SakuraTree
├── Trunk                 树干网格或手绘树干贴片
├── BranchRoot            枝干枢轴层级
│   ├── Branch_01
│   │   ├── Branch_02
│   │   └── CanopyLayer   后/中/前层手绘叶簇
│   └── ...
├── BlossomAnchors        花瓣生成标记
├── ContactShadow         柔和接触阴影
└── GroundLitterAnchor    地面堆积区域
```

树冠资源使用手绘像素簇状透明贴图，至少拆成：

- 深色叶簇底层；
- 中间粉色主体层；
- 亮色花团顶层；
- 零散花瓣飞边；
- 树干和主枝贴图。

近景树使用多层交叉平面或带 Alpha Test 的卡片；远景树使用简化贴片和 LOD。树冠材质必须关闭模糊过滤或使用项目统一的像素采样策略，避免出现模糊塑料球感。

## 4.3 枝干弹簧物理

每个主枝和细枝使用独立枢轴或弹簧骨骼：

```ts
interface SpringBranch {
  node: THREE.Object3D;
  stiffness: number;
  damping: number;
  mass: number;
  restRotation: THREE.Euler;
  velocity: THREE.Vector3;
}
```

更新规则：

1. 风场按枝干高度、方向和刚度写入目标角度。
2. 弹簧计算产生自然滞后和回弹。
3. 点击、冲刺、爆炸和锤击通过 `impulse(position, radius, force)` 写入局部角速度。
4. 粗枝刚度高、摆幅小；细枝刚度低、响应快；树冠层使用更大的次级摆动。
5. 所有摆动使用渲染帧本地表现，不进入战斗状态和网络数据。

## 4.4 GPU 花瓣系统

现有 `makeParticles()` 方形点必须替换为带花瓣纹理的 GPU 粒子系统。

每个粒子至少包含：

```ts
interface PetalParticle {
  spawnPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Euler;
  angularVelocity: THREE.Vector3;
  size: number;
  colorSeed: number;
  phase: number;
  fallSpeed: number;
  swayAmplitude: number;
  swayFrequency: number;
  groundY: number;
  state: 'falling' | 'grounded' | 'fading';
}
```

运行要求：

- 使用 `InstancedMesh`、`THREE.Points + ShaderMaterial` 或自定义实例化缓冲，禁止每帧回读并更新全部 CPU 位置。
- 花瓣贴图使用透明像素图形，不使用方形色块。
- 下落过程包含重力、空气阻力、横向摆动、翻转、风向加速和落地停止。
- 暴风或技能冲击时提高生成率、初速度和脱离范围。
- 花瓣颜色在深粉、樱花粉、浅粉和近白高光之间按实例随机。
- 落地花瓣进入 `GroundLitterSystem`，使用贴花或低面数实例堆积，达到数量上限后淡出并回收。
- 地面堆积只出现在树根、墙边和非中央战斗高频区域，避免污染技能判定视觉。

## 4.5 爆发与复生长

环境系统必须提供统一接口：

```ts
environment.burst('petal', {
  position: THREE.Vector3,
  count: number,
  impulse: THREE.Vector3,
  color?: number,
  lifetime?: number
});

environment.growBack('sakura');
```

`growBack` 必须执行完整状态恢复：

1. 停止额外落叶生成。
2. 回收空中花瓣或加速淡出。
3. 清除地面堆积。
4. 树冠按层级和高度延迟展开。
5. 枝干从弯曲状态回弹至静止姿态。
6. 恢复风场基础参数。

复生长动画使用缩放、遮罩展开、顶点生长或预绘帧动画实现，不允许直接瞬间显示。

---

## 5. 四张地图的环境粒子主题

同一套 `GpuAmbientField + WindDirector + GroundResidue` 架构必须复用于四张地图。

| 地图 | 环境主体 | 动态表现 | 地面残留/交互 |
|---|---|---|---|
| 熔岩炼场 | 火星、灰烬、热浪、熔岩喷口冲击 | 向上热浮力、横向阵风、闪烁、喷口爆发 | 焦痕、裂纹红光、灰烬堆积、爆炸烟尘 |
| 深海舱室 | 气泡、悬浮微粒、水流线 | 上浮、左右摆动、水流加速、海草和珊瑚摆动 | 水迹、气泡环、海藻晃动、渗漏扩散 |
| 赛博中枢 | 数据碎片、雨丝、电火花、全息尘 | 横向风、故障闪烁、吸附、电弧脉冲 | 湿面反射、电火花焦痕、霓虹碎片 |
| 武道场 | 樱花、竹叶、纸垂、布幔、灯笼 | 柔风、阵风、枝干弹簧、花瓣翻转 | 花瓣堆积、竹叶散落、灯笼暖光摇晃 |

地图中的机关动画继续保留现有预警、激活和结束状态，但必须通过 `ArtCueBus` 同时触发粒子、灯光、震屏和音效事件。

---

## 6. 战斗事件与环境反馈联动

新增 `ArtCueBus`，统一接收战斗表现事件：

```ts
export type ArtCueType =
  | 'dash'
  | 'land'
  | 'melee_swing'
  | 'melee_hit'
  | 'projectile_fire'
  | 'projectile_hit'
  | 'block'
  | 'guard'
  | 'parry'
  | 'hammer_slam'
  | 'explosion'
  | 'skill_cast'
  | 'death'
  | 'heal';

export interface ArtCue {
  type: ArtCueType;
  position: THREE.Vector3;
  direction?: THREE.Vector3;
  normal?: THREE.Vector3;
  color?: number;
  scale?: number;
  mechId?: string;
}
```

必须实现的联动：

- 冲刺：地面速度线、残影、尘土或水花/火星，两侧植被受局部冲量弯曲。
- 锤击落地：环形冲击波、地面裂纹贴花、碎屑、镜头震动和花瓣/灰尘爆发。
- 炮击：炮口闪光、烟雾、弹壳、光源脉冲和弹道拖尾。
- 格挡：几何护盾波纹、火花方向反射和金属高频闪光。
- 弹反：高亮闪环、短促定格、放射状速度线和更强音效反馈。
- 机甲死亡：爆炸碎片、烟尘、地面焦痕和持续燃烧粒子。
- 技能释放：按角色颜色触发能量环、粒子柱、武器拖尾和后期曝光脉冲。

所有 Cue 只负责表现，不参与伤害计算。

---

## 7. 材质与程序化贴图升级

## 7.1 从单色 Canvas 纹理升级为贴图组

`TextureBaker` 必须支持从同一绘制过程或高度数据生成：

```ts
interface BakedTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}
```

要求：

- 颜色贴图使用 sRGB。
- 法线、粗糙度、AO 贴图使用线性色彩空间。
- 地面纹理必须可平铺，并提供重复率、接缝检查和细节层。
- 中央战斗区域降低高频纹理对比，边缘、机关和掩体提高对比。
- 木纹、金属、岩石、榻榻米、湿地面和熔岩必须具有不同粗糙度与法线强度。
- 发光区域使用独立 `emissiveMap`，禁止整张地面均匀自发光。

## 7.2 共享材质库

建立统一材质：

```text
MechArmor
PaintedMetal
DarkMetal
Rock
Wood
Tatami
PaperScreen
LavaFlow
WaterSurface
WetFloor
Hologram
EnergyCrystal
PetalSprite
LeafSprite
GroundDecal
```

机甲材质必须保留四台机体现有识别色，并增加：

- 边缘磨损；
- 划痕和油污；
- 装甲接缝 AO；
- 能量区域遮罩；
- 受击闪白；
- 灼烧、冰冻、电击状态颜色；
- 阵营色和玩家色替换接口。

---

## 8. 灯光、阴影与接触阴影

每张地图必须提供独立灯光配置，包含半球光、主方向光、轮廓光、环境反射、雾和局部光源预算。

强制优化规则：

- 只有主方向光和指定关键光源允许投射实时阴影。
- 灯笼、熔岩、水柱、全息屏等大量局部光源使用非阴影点光源、自发光材质和光晕 Sprite。
- 所有掩体、柱子、树木、道具和机甲脚下必须具有柔和接触阴影或阴影贴片。
- 静态场景使用烘焙 AO、顶点色或生成的 AO 贴图增强接缝和底部暗部。
- 金属地面、湿滑赛博地面和水面使用统一环境反射，不依赖大量实时光源堆叠。
- 灯光参数必须接入低、中、高三档画质；低端关闭多余点光、粒子和后期，但保留玩法预警颜色与机关可读性。

---

## 9. 后期与色彩脚本

`main.ts` 中的全局调色 Shader 改为按地图切换：

```ts
interface GradePreset {
  saturation: number;
  contrast: number;
  shadowColor: THREE.Color;
  highlightColor: THREE.Color;
  vignette: number;
  grain: number;
  scanline: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
}
```

四张地图色彩目标：

- 熔岩：黑红地面、橙黄高光、热浪曝光和暗色边缘。
- 深海：蓝绿阴影、青色体积光、低对比漂浮微粒。
- 赛博：深紫黑底、品红/青色对撞、湿面反射和轻微故障色差。
- 武道场：暖木色、米白障子、樱花粉和灯笼橙，整体对比低于赛博地图，但角色轮廓必须突出。

像素扫描线、颗粒和色差只作用于 3D Canvas，DOM HUD 保持原生清晰。

---

## 10. 机甲与武器表现层

`MechRig` 现有骨骼层级和 `update(dt, anim)` 接口必须保留。后续模型替换通过视觉层完成，不重写战斗逻辑。

必须补齐的挂点：

```text
muzzle_r
muzzle_l
weapon_tip_r
weapon_tip_l
hammer_head
shield_center
back_thruster_l
back_thruster_r
foot_l
foot_r
impact_center
```

当前代码驱动动画必须在攻击有效帧、开火帧、脚步帧和落地帧输出动画事件。事件先由本地表现层消费，再由 `ArtCueBus` 转换为特效、音效、扬尘和环境冲量。

机甲视觉升级顺序：

1. 为现有几何体增加法线/AO/边缘磨损和能量遮罩。
2. 增加武器拖尾、炮口闪光、推进器火焰和脚部接触阴影。
3. 增加受击方向反馈、护盾材质和死亡碎片。
4. 建立 GLB 替换规范：统一米制、原点、前方向、骨骼名、动画名、插槽名和材质 ID。
5. GLB 模型接入后继续使用现有动画状态机和战斗事件，不允许形成第二套角色控制逻辑。

---

## 11. 特效系统要求

战斗特效与环境粒子拆成两个系统：

- `CombatFX`：短生命周期、强反馈、对象池管理。
- `AmbientFX`：长生命周期、低密度变化、GPU 模拟。

必须统一的战斗特效包括：

```text
刀光弧带
炮击闪光
弹道拖尾
命中火花
金属碎片
格挡波纹
护盾六边形面
弹反闪光
冲刺残影
落地冲击波
爆炸火球与烟尘
治疗光效
死亡残骸
```

所有特效必须支持：

- 位置、方向、法线、颜色和缩放参数；
- 对象池复用；
- 加法混合与深度写入控制；
- 动画事件触发；
- 画质分级；
- 镜头震动和命中停顿参数；
- 结束后正确释放材质、几何和贴图引用。

---

## 12. DOM UI 像素化改造

保留 `index.html` 中现有元素 ID、回调和 `UI` 类逻辑，只替换视觉层和必要图标资源。

必须执行：

1. 将旧项目中的像素字体复制到 `public/fonts/`，通过 `@font-face` 接入标题、HUD、倒计时和技能键位。
2. 建立九宫格像素面板、按钮、血条、能量条、技能槽、弹窗和地图卡片边框。
3. 使用统一机甲色变量：赤刃紫粉、雷炮橙白、铁壁蓝黄、疾影青品红。
4. 用像素技能图标替换 emoji 和字符占位；图标输出到 `public/art/ui/icons/`。
5. 选人卡片保留属性条和技能描述，增加角色立绘/3D 展示区域的速度线、网格和选中粒子。
6. 地图选择卡片使用统一俯视渲染缩略图，禁止四张图来自不同透视和光照体系。
7. HUD 必须保证在战斗相机、技能特效和低血量红屏叠加时仍可读取。
8. 所有文字继续由 DOM 渲染，禁止把中文烘焙进背景图。

---

## 13. 美术资源目录与命名

新增二进制或手绘资源统一放入：

```text
public/art/
├── fonts/
├── vegetation/
│   ├── sakura/
│   ├── bamboo/
│   ├── coral/
│   └── seaweed/
├── particles/
├── decals/
├── ui/
│   ├── panels/
│   ├── icons/
│   └── maps/
├── mechs/
├── weapons/
└── environments/
```

Aseprite、PSD、Krita 等源文件放入：

```text
art-source/
```

命名规则：

```text
env_dojo_sakura_canopy_back.png
env_dojo_sakura_canopy_mid.png
env_dojo_sakura_branch_01.png
fx_petal_01.png
fx_ember_01.png
decal_scorch_01.png
ui_panel_primary_9slice.png
ui_icon_blade_q.png
chr_blade_body.glb
wpn_hammer_head.glb
```

禁止中文文件名、空格、时间戳、洋红抠像底和未压缩的超大 PNG 直接进入运行时目录。

---

## 14. 实施顺序

### 第一阶段：武道场垂直切片

1. 建立 `ArtDirector`、`BiomeArtConfig`、`WindDirector` 和资源释放接口。
2. 用 `PixelCanopy + SpringBranch + PetalSystem + GroundLitter` 替换现有樱花球和方形花瓣。
3. 接入武道场灯笼、纸垂、竹子和花瓣的统一风场。
4. 增加冲刺、落地、锤击和爆炸对花瓣与枝干的局部冲量。
5. 完成武道场地面材质法线、AO、接触阴影和暖色调后期。

验收画面必须同时满足：

- 树冠具有手绘簇状层次，不再是光滑几何体球。
- 花瓣具有贴图、翻转、摆动、落地堆积和复生长。
- 风存在阵风变化，枝干和花瓣运动速度不同。
- 机甲技能不会被植被遮挡，中央战斗区保持清晰。

### 第二阶段：战斗反馈与特效统一

1. 建立 `ArtCueBus` 和动画事件。
2. 改造刀光、炮击、命中、格挡、冲刺、落地和爆炸特效。
3. 增加地面贴花、冲击波、镜头震动和短暂定格。
4. 完成机甲材质、边缘磨损、能量遮罩和脚下阴影。

### 第三阶段：其余三张地图迁移

按同一架构接入：

- 熔岩火星、热浪、焦痕和喷口冲击；
- 深海气泡、水流、海草、珊瑚和水迹；
- 赛博雨丝、数据碎片、电弧、湿面反射和故障闪烁。

每张地图必须复用粒子基类、风场接口、贴花池、灯光配置和后期预设，禁止复制第四套独立粒子循环。

### 第四阶段：UI、菜单与资源管线

1. 接入像素字体、九宫格组件、技能图标和地图缩略图。
2. 升级标题、选人、地图选择、HUD、结算和暂停界面。
3. 菜单 3D 背景接入环境微粒、选中光环和机甲展示反馈。
4. 建立资源压缩、命名检查、尺寸检查和未使用资源清理流程。

### 第五阶段：性能与构建验收

必须通过：

```bash
npm run build
```

运行时验收指标：

- 高端画质战斗场景稳定 60 FPS。
- 中端画质通过 DPR、阴影、粒子数量和后期开关保持流畅。
- 低端画质关闭高成本后期和动态阴影后，机关预警、角色轮廓和 HUD 仍清晰。
- 环境粒子不再逐帧上传全量 CPU 位置。
- 场景切换后几何体、材质、纹理、粒子、灯光和事件监听全部释放。
- 不改变现有碰撞、出生点、机关周期、网络消息和技能伤害。

---

## 15. AI 生成资源统一描述词

生成武道场植被和宣传素材时使用：

```text
手绘像素风格游戏植被，成簇樱花色块，深粉、樱花粉、浅粉和少量近白高光，
不规则树冠边缘，清晰像素笔触，柔和暗色树干，日式武道场环境，
高角度俯视游戏视角，轮廓清楚，适合分层动画和骨骼摆动，
纯色或透明背景，无文字、无水印、无照片写实纹理。
```

生成地图环境时使用：

```text
风格化 3D 像素竞技场，高角度俯视，中央战斗区域低对比且开阔，
掩体和危险区域边缘清晰，主题色统一，材质具有手绘细节、AO、
边缘磨损和克制的能量自发光，街机竞技可读性优先，
无角色、无 UI、无文字、无水印。
```

生成特效贴图时使用：

```text
像素风游戏粒子贴图，单个花瓣/火星/气泡/能量碎片居中，
透明背景，轮廓干净，颜色饱和，适合加法混合和序列帧动画，
无投影、无场景、无文字、无水印。
```

---

## 16. 最终交付状态

完成后，`web` 项目必须形成以下可扩展能力：

- 新地图通过配置和模块化 Kit 接入，不复制整套渲染循环。
- 新植被通过树冠层、枝干骨骼、粒子和堆积贴花组合生产。
- 新角色通过统一骨骼、插槽、动画事件和材质 ID 接入。
- 新技能通过 `ArtCueBus` 复用特效、震屏、音效和环境反应。
- 新 UI 组件通过像素设计变量和九宫格资源扩展。
- 画质、资源压缩、对象池、LOD 和资源释放由统一管线管理。
