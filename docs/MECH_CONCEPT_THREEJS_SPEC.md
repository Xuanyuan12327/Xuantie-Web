# VANTA 四机甲概念参考与 Three.js 实现说明
> 状态：当前有效 · 四机甲设定与实现规格  
> 最后验证：2026-12-17  
> 对应模块：`src/art/mechs/`、`src/config.ts`  
> 验收：[文档索引](README.md)

> 概念图用于锁定比例、剪影、装甲分块、武器尺度和材质方向。实际游戏模型必须按实时战斗资产简化：单机甲首版 `30k–60k` 三角面，主贴图不超过 `2048²`，保留骨骼、动画事件和武器挂点。

---

## 0. 通用 Three.js 渲染口径

四台机甲必须处于同一套渲染体系，不能每台使用完全不同的 Shader 和曝光。

### 0.1 材质槽

每台机甲固定拆分为：

```text
armor_primary      主装甲漆面
armor_secondary    次级色块/装甲片
armor_dark         深色装甲底
mechanical_joint   金属关节与液压结构
edge_wear          边缘磨损金属
energy_core        小面积能量核心
weapon_metal       武器金属
thruster_core      推进器内焰
```

推荐参数区间：

```text
主装甲 metalness 0.45–0.62，roughness 0.34–0.58
深色结构 metalness 0.62–0.82，roughness 0.42–0.68
磨损边缘 metalness 0.82–0.92，roughness 0.18–0.32
橡胶/液压管 roughness 0.72–0.9
能量材质 emissiveIntensity 待机 0.8–1.4，技能/超载时 2.0–4.0
```

### 0.2 灯光与轮廓

- 主方向光负责体积和阴影，强度约 `1.8–2.2`。
- 冷色补光强度 `0.25–0.4`，只保留暗部结构。
- Fresnel 轮廓光强度 `0.55–0.9`，用于把机甲从复杂地图中分离。
- P1 使用冷白青外轮廓，敌方使用红/品红外轮廓；队伍轮廓只出现在边缘、脚下环和锁定标记。
- 机甲脚下必须有实时阴影或高度感知接触阴影；腾空时阴影变淡、缩小并投影到下方平台。

### 0.3 几何实现

程序化阶段禁止直接用无倒角方块作为最终装甲：

- 主体装甲使用带倒角的 `RoundedBoxGeometry` 或自定义 `ExtrudeGeometry`。
- 胸甲、肩甲、裙甲、翼片和武器刃使用 `Shape + ExtrudeGeometry` 制作梯形、切角和尖锐轮廓。
- 关节、炮管、喷口和液压杆使用 `CylinderGeometry`。
- 尖角和装甲刺使用低分段 `ConeGeometry`，但必须配合装甲底座，避免像孤立圆锥。
- 所有几何体按尺寸、倒角半径和分段数缓存。
- 装甲缝隙、螺丝、散热槽和磨损优先通过 normal/AO/roughness 贴图表达，不堆叠大量小 Mesh。

### 0.4 必须保留的挂点

```text
muzzle_r / muzzle_l
weapon_tip_r / weapon_tip_l
shield_center
hammer_head
back_thruster_l / back_thruster_r
foot_l / foot_r
landing_fx
```

---

## 1. 赤刃 / BLADE

![赤刃概念参考](https://aka.doubaocdn.com/s/KHzwdUD5uz)

### 设计关键词

瘦高、前倾、武士装甲、尖锐头冠、长尾裙甲、高频长刀、紫粉能量。

### Three.js 结构描述

赤刃由窄躯干、长腿、高肩甲和长武器构成。头部使用后掠的红色锐角冠饰，胸部为多层 V 形切角装甲，腰部垂下数片可随奔跑和攻击摆动的长裙甲。肩甲向外形成尖锐几何轮廓，背部保留小型推进/能量背包。

长刀长度约为机体高度的 `0.9–1.05` 倍，是最远的剪影部件。刀身使用细长 `ExtrudeGeometry`，刀刃边缘使用独立的薄发光 Mesh 或 Fresnel Shader；刀鞘、刀柄、护手和末端装饰必须分件，便于攻击动画和刀光挂点对齐。

### 推荐色值

```text
主装甲       #4B1F78
次级品红装甲 #B52B78
深色内构     #1B1028
金属边缘     #9AA2BD
刃光         #FF9ADE
刃芯         #FFE6F8
警示红       #FF3D4D
```

### 特效与动画

- 普攻：刀光沿 `weapon_tip_r` 生成弧形拖尾，命中点产生定向火花。
- 冲刺：身后出现紫粉色残像和短速度线。
- 跳跃/下砸：落地生成环形冲击、刀光裂纹和烟尘。
- 超载：胸部核心、刀刃能量缝和眼部亮度提升，不把全身改成高亮白色。
- 动画重点：拔刀预备、三段连斩、收刀、冲刺取消和空中旋斩。

### 建模 AI 描述词

```text
Stylized high-end 3D mech duelist, slender forward-leaning samurai armor,
sharp swept-back crest, layered chevron chest plates, long articulated skirt
armor, angular shoulder blades, oversized high-frequency katana with a thin
pink-white glowing edge, purple and magenta painted metal, dark mechanical
joints, beveled hard-surface panels, visible seams and hydraulic details,
strong full-body silhouette, cinematic PBR, cool rim light, full body game
character reference, no text.
```

---

## 2. 雷炮 / CANNON

![雷炮概念参考](https://aka.doubaocdn.com/s/DZaoFQeVWX)

### 设计关键词

重型火力、宽肩粗臂、旋转多管炮、弹药背包、弹链、橙白工业警示色。

### Three.js 结构描述

雷炮使用四台机体中最宽的肩臂和最厚的胸甲。右臂不是普通手持步枪，而是与前臂整合的大型旋转炮组：中心转轴、六根炮管、外部固定环、供弹口和枪口装置必须分层。背部设置弹药箱、电池/推进模块和可见弹链，弹链可用重复的小盒体或圆柱实例化。

头部橙色冠饰保持尖锐，但体量小于肩炮，避免头部抢过武器轮廓。腿部短而粗壮，足部宽大，表现开火后座和重落地稳定性。

### 推荐色值

```text
灰白装甲   #D8DDE4
橙色装甲   #F27622
枪灰内构   #30343B
警示黄     #FFC81E
炮口火光   #FFB15A
能量核心   #FF9A22
```

### 特效与动画

- 开火：炮口闪光、短寿命点光源、烟雾、弹壳和炮管旋转同步。
- 连发：炮管旋转速度与射速一致，炮口热量逐渐提高 emissive。
- 重炮蓄力：能量向炮口收缩，发射后产生后座位移、地面烟尘和大范围爆炸。
- 落地：重机体产生更强的地面冲击环和碎石。
- 动画重点：转管预热、连续射击、炮击后座、蓄力炮和推进悬停。

### 建模 AI 描述词

```text
Stylized heavy artillery mech, broad shoulders and thick arms, integrated
rotary multi-barrel cannon, ammunition backpack, visible belt feed, orange
crest, white-gray industrial armor with orange panels and warning yellow
stripes, dense beveled hard-surface machinery, hydraulic pistons, heat vents,
scratched metal, oversized weapon silhouette, cinematic PBR, warm muzzle glow,
cool rim light, full body game character reference, no text.
```

---

## 3. 铁壁 / TANK

![铁壁概念参考](https://aka.doubaocdn.com/s/VC4ZMzPL2s)

### 设计关键词

重装堡垒、黄色双角、大型能量盾、厚重钉锤、蓝白装甲、稳定桩足。

### Three.js 结构描述

铁壁的重心最低，胸甲、肩甲和盾牌形成接近矩形的防御轮廓。左肩盾由多层同心装甲环、中心能量核心和厚重边框组成；盾牌必须作为独立组挂在左臂，支持举盾、盾击、弹反波纹和破防碎裂动画。

右手钉锤使用大体积锤首，锤首由中央金属块、上下装甲板、侧面钉刺和能量槽构成。头部双角使用弯曲或分段锥形结构，避免两根简单直圆锥。腿部和足部加宽，站立时具有“固定在地面”的重量感。

### 推荐色值

```text
蓝色主装甲 #2F76C9
白色装甲   #DCE8F2
黄色角/警示 #E8B83C
青色盾核心 #55E6FF
深色结构   #172A44
金属边缘   #B9C8D8
```

### 特效与动画

- 普通格挡：盾面产生青色环形波纹和接触火花。
- 精准弹反：高亮冲击环、短暂时间停顿和方向性金属碎片。
- 盾击：盾牌前推产生短距离冲击波。
- 重锤下砸：落点预警、地面裂纹、碎石、尘环和较强镜头震动。
- 破防：盾面能量熄灭、装甲碎片飞散、机体进入大硬直。
- 动画重点：举盾、盾击、锤击蓄力、落地震地和受击后撤。

### 建模 AI 描述词

```text
Stylized heavy defender mech, lowest and widest silhouette, blue-white armor,
yellow horn-like crests, massive layered energy shield with cyan core on left
arm, oversized armored war hammer with blunt spikes, round pauldrons, thick
hydraulic legs and planted feet, durable scratched metal, clear panel seams,
strong fortress-like shape, cinematic PBR, cool rim light, full body game
character reference, no text.
```

---

## 4. 疾影 / DASH

![疾影概念参考](https://aka.doubaocdn.com/s/EF86wyyxvA)

### 设计关键词

高速刺杀、流线翼片、多组推进器、轻型爪刃、品红与青色、前倾机动姿态。

### Three.js 结构描述

疾影使用窄腰、长腿和大面积背部折叠翼。翼片由多片尖锐梯形装甲组成，可在待机、冲刺、空中转向和攻击时改变角度。小腿外侧和足部增加流线型鳍片，喷口数量多于其他机体，但单个喷口体积更小，以表达高机动而不是重火力。

武器为双手轻型能量爪刃或短刃，不使用长刀或重炮。手部、前臂和翼片的轮廓应形成多个向后延伸的锐角，使静止模型也具有速度方向。

### 推荐色值

```text
品红主装甲 #D72B9B
深紫副装甲 #32145F
青色能量   #55F0FF
深色内构   #180D2B
金属边缘   #7E8AA8
刃芯       #DFFFFF
```

### 特效与动画

- 冲刺：多层残影、青色推进焰和快速收缩的速度线。
- 空中机动：空中冲刺、二段跳和转向时喷口粒子改变方向。
- 连段攻击：爪刃留下较短的交叉弧形拖尾，强调多段位移而不是大范围斩击。
- 突进爆发：瞬间出现青色闪光环和残影分身。
- 动画重点：起跑前倾、折返、空中冲刺、多段爪击、翻墙/蹬地和受身。

### 建模 AI 描述词

```text
Stylized high-speed assassin mech, slim elongated proportions, magenta and
deep purple armor, multiple folding wing fins and vector thrusters, cyan
energy claws, aerodynamic leg fairings, sharp backward-swept silhouette,
agile predatory stance, beveled hard-surface panels, glowing energy seams,
cinematic PBR, cyan rim and thruster light, full body game character
reference, no text.
```

---

## 5. 从概念图到游戏资产的验收

四张概念图只作为高完成度目标，实际接入前必须通过：

1. 纯黑剪影测试：四台机甲在无颜色和发光时仍可区分。
2. 战斗视角测试：缩小到实际镜头距离后，武器、肩甲、背部模块和队伍轮廓仍清晰。
3. 材质测试：主装甲、关节、磨损边缘和能量部件不存在相同塑料反光。
4. 动画测试：肩、肘、髋、膝、武器和裙甲在最大攻击幅度下不严重穿模。
5. 挂点测试：炮口、刀尖、盾心、锤首和喷口特效位置与动画同步。
6. 性能测试：中低画质关闭部分小零件和动态光源后，仍保留核心剪影、武器色和关键技能光效。

正式 GLB 制作时，以本目录概念图作为正面、3/4 视角、配色和武器尺度依据；拓扑、UV、骨骼命名、动画事件和挂点必须遵循 `UI_REDESIGN_EXECUTION_PLAN.md` 第 13 章。
