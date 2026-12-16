export type MechId = 'blade' | 'cannon' | 'tank' | 'dash';
export type MapId = 'lava' | 'deepsea' | 'cyber' | 'dojo';
export type Difficulty = 0 | 1 | 2;

export interface SkillDef {
  key: 'Q' | 'E' | 'R';
  name: string;
  desc: string;
  cooldown: number;
}

export interface BasicDef {
  type: 'melee' | 'ranged';
  name: string;
  desc: string;
  damage: number;
  cooldown: number;
  range: number;
  arc: number; // degree, melee only
  windup: number; // delay before hit / projectile spawn
  projectileSpeed: number;
  knockback: number;
}

export interface MechDef {
  id: MechId;
  name: string;
  en: string;
  role: string;
  quote: string;
  desc: string;
  passive: string;
  hp: number;
  speed: number;
  radius: number;
  mass: number;
  color: number; // main hex
  accent: number; // glow hex
  ui: string; // css color
  ui2: string;
  basic: BasicDef;
  skills: SkillDef[];
  stats: { atk: number; def: number; spd: number; range: number };
}

export const MECHS: Record<MechId, MechDef> = {
  blade: {
    id: 'blade', name: '赤刃', en: 'BLADE', role: '近战爆发',
    quote: '一刀未老，万敌成尘。',
    desc: '高机动近战机体，三连斩叠加压制力，擅长贴身缠斗与瞬间切入。',
    passive: '连斩：普攻连续命中时第三击伤害提升并击退更远。',
    hp: 120, speed: 8.2, radius: 0.78, mass: 1.0,
    color: 0x4b1f78, accent: 0xff9ade, ui: '#b06cff', ui2: '#ff9ade',
    basic: { type: 'melee', name: '三连斩', desc: '三段近战斩击，第三击伤害 +40% 并大幅击退。', damage: 15, cooldown: 0.36, range: 3.6, arc: 120, windup: 0.1, projectileSpeed: 0, knockback: 4.5 },
    skills: [
      { key: 'Q', name: '斩月', desc: '向前突进并挥出宽幅月牙斩，命中范围大、伤害高。', cooldown: 5 },
      { key: 'E', name: '燕返', desc: '瞬步穿过敌人，路径造成伤害，期间无敌。', cooldown: 7 },
      { key: 'R', name: '血刃风暴', desc: '原地高速旋转 1.3 秒，四段范围斩击并击退周围敌人。', cooldown: 18 },
    ],
    stats: { atk: 4, def: 2, spd: 4, range: 1 },
  },
  cannon: {
    id: 'cannon', name: '雷炮', en: 'CANNON', role: '远程消耗',
    quote: '我的射程，就是法则。',
    desc: '中远距离火力平台，能量弹持续压制，电磁炮与轨道轰炸可瞬间改写战局。',
    passive: '充能：每次普攻命中回复少量防御能量。',
    hp: 110, speed: 6.5, radius: 0.8, mass: 1.05,
    color: 0xf27622, accent: 0xffb45a, ui: '#ff9a3d', ui2: '#ffe0a0',
    basic: { type: 'ranged', name: '能量连射', desc: '发射高速能量弹，命中回复防御能量。', damage: 13, cooldown: 0.3, range: 18, arc: 0, windup: 0.08, projectileSpeed: 28, knockback: 2.5 },
    skills: [
      { key: 'Q', name: '电磁炮', desc: '短暂蓄力后射出贯穿一切的高能光束，造成巨额伤害。', cooldown: 6 },
      { key: 'E', name: '散射爆弹', desc: '向目标点抛射爆弹，落地爆炸造成范围伤害与击退。', cooldown: 8 },
      { key: 'R', name: '天罚轨道炮', desc: '标记目标区域，降下三轮轨道轰炸。', cooldown: 20 },
    ],
    stats: { atk: 5, def: 2, spd: 2, range: 5 },
  },
  tank: {
    id: 'tank', name: '铁壁', en: 'TANK', role: '重装防御',
    quote: '山不过来，我便撞过去。',
    desc: '超重装甲机体，正面推进势不可挡，减伤与范围控制让它成为阵地战之王。',
    passive: '稳固：受到的击退与减速效果减半。',
    hp: 145, speed: 6.0, radius: 0.95, mass: 1.7,
    color: 0x2f76c9, accent: 0x55e6ff, ui: '#49a0ff', ui2: '#9df5ff',
    basic: { type: 'melee', name: '重锤猛击', desc: '挥舞巨锤短距猛砸，伤害高并附带击退。', damage: 14, cooldown: 0.58, range: 3.2, arc: 110, windup: 0.16, projectileSpeed: 0, knockback: 5 },
    skills: [
      { key: 'Q', name: '震地冲撞', desc: '猛击前方地面，范围伤害、击退并减速敌人。', cooldown: 6 },
      { key: 'E', name: '壁垒', desc: '展开能量壁垒 2 秒，大幅减伤。', cooldown: 10 },
      { key: 'R', name: '铁壁堡垒', desc: '3.5 秒内进入堡垒形态：减伤、免控，并周期性释放震荡波。', cooldown: 20 },
    ],
    stats: { atk: 3, def: 5, spd: 1, range: 1 },
  },
  dash: {
    id: 'dash', name: '疾影', en: 'DASH', role: '突进刺客',
    quote: '你看见的，只是残像。',
    desc: '极限机动型机体，多段位移穿梭战场，以速度与无敌帧玩弄对手。',
    passive: '推进余势：冲刺命中后短时间内移速提升。',
    hp: 102, speed: 9.3, radius: 0.72, mass: 0.85,
    color: 0xd72b9b, accent: 0x55f0ff, ui: '#e055c0', ui2: '#7df3ff',
    basic: { type: 'melee', name: '双刃快斩', desc: '极快的短距连斩，出手几乎无前摇。', damage: 12, cooldown: 0.22, range: 2.95, arc: 90, windup: 0.06, projectileSpeed: 0, knockback: 2.5 },
    skills: [
      { key: 'Q', name: '影袭', desc: '瞬间突进并斩击路径上的敌人，期间无敌。', cooldown: 4 },
      { key: 'E', name: '残像', desc: '获得移速与短暂无敌，并在原地留下延时爆炸的残像。', cooldown: 8 },
      { key: 'R', name: '千影乱舞', desc: '围绕目标高速闪烁斩击 7 次，期间难以被命中。', cooldown: 18 },
    ],
    stats: { atk: 3, def: 1, spd: 5, range: 1 },
  },
};

export const MECH_ORDER: MechId[] = ['blade', 'cannon', 'tank', 'dash'];

export interface MapDef {
  id: MapId;
  name: string;
  en: string;
  desc: string;
  tags: string[];
  // visual theme
  bg: number;
  fog: number;
  fogDensity: number;
  ambient: number;
  key: number; // key light color
  fill: number; // fill/hemisphere color
  accent: number; // css/three accent
  accent2: number;
  preview: string; // css gradient for card
}

export const MAPS: Record<MapId, MapDef> = {
  lava: {
    id: 'lava', name: '熔岩炼场', en: 'LAVA FOUNDRY',
    desc: '熔岩环绕的圆形铸台。火山口周期性喷发，岩浆裂缝持续灼烧，岩柱可被击碎。',
    tags: ['圆形场地', '周期喷发', '岩浆灼烧', '可破坏岩柱'],
    bg: 0x120604, fog: 0x1a0705, fogDensity: 0.017,
    ambient: 0x40201a, key: 0xff9a5c, fill: 0x3a1410,
    accent: 0xff6a2a, accent2: 0xffd36b,
    preview: 'radial-gradient(circle at 50% 62%, #ff7a2a 0%, #a12a12 26%, #2a0a08 58%, #090403 100%)',
  },
  deepsea: {
    id: 'deepsea', name: '深海舱室', en: 'DEEP SEA BAY',
    desc: '万米深海中的加压舱。气泡推进器提供爆发加速，渗水低压区不断损耗机体。',
    tags: ['矩形舱室', '加速踏板', '渗水区', '可破坏货箱'],
    bg: 0x03121e, fog: 0x041a2b, fogDensity: 0.02,
    ambient: 0x1c3448, key: 0x7fd4ff, fill: 0x0c2a40,
    accent: 0x38c8ff, accent2: 0x9ff0ff,
    preview: 'radial-gradient(ellipse at 50% 30%, #4fd8ff 0%, #0f6488 32%, #062438 62%, #020d16 100%)',
  },
  cyber: {
    id: 'cyber', name: '赛博中枢', en: 'CYBER CORE',
    desc: '霓虹闪烁的数据核心。激光栅栏周期启闭，中央数据节点快速回能，机箱掩体可摧毁。',
    tags: ['矩形场地', '激光栅栏', '回能节点', '可破坏机箱'],
    bg: 0x080416, fog: 0x0b0620, fogDensity: 0.018,
    ambient: 0x241c48, key: 0xd7c9ff, fill: 0x1a1040,
    accent: 0x9a52f0, accent2: 0x4ee6ff,
    preview: 'radial-gradient(ellipse at 50% 45%, #b45cff 0%, #4a1f8f 30%, #170b36 62%, #05020f 100%)',
  },
  dojo: {
    id: 'dojo', name: '武道场', en: 'SAKURA DOJO',
    desc: '樱瓣纷飞的古风道场。演武鼓阵回复能量，地火机关周期喷燃，木箱掩体可被击碎。',
    tags: ['矩形场地', '演武鼓阵', '地火机关', '可破坏木箱'],
    bg: 0x1a1014, fog: 0x241318, fogDensity: 0.016,
    ambient: 0x4a3038, key: 0xffd2a8, fill: 0x3a2228,
    accent: 0xff7ab8, accent2: 0xffc36b,
    preview: 'radial-gradient(ellipse at 50% 38%, #ff9ac8 0%, #a8406e 30%, #3a1c2c 64%, #10080c 100%)',
  },
};

export const MAP_ORDER: MapId[] = ['lava', 'deepsea', 'cyber', 'dojo'];

export interface DiffDef {
  name: string;
  en: string;
  desc: string;
  aimErr: number;
  react: number;
  aggression: number;
  dodge: number;
  skillRate: number;
}

export const DIFFS: DiffDef[] = [
  { name: '新兵', en: 'ROOKIE', desc: '反应较慢，瞄准有偏差，偶尔会踩进机关。适合熟悉操作。', aimErr: 2.4, react: 0.55, aggression: 0.55, dodge: 0.25, skillRate: 0.5 },
  { name: '精英', en: 'VETERAN', desc: '标准对手：会走位、会闪避范围技并合理使用技能。', aimErr: 1.2, react: 0.3, aggression: 0.78, dodge: 0.55, skillRate: 0.8 },
  { name: '王牌', en: 'ACE', desc: '极强预判与反应，积极规避威胁并频繁压制。', aimErr: 0.5, react: 0.14, aggression: 0.95, dodge: 0.82, skillRate: 1.1 },
];

export const BATTLE_TIME = 99;
