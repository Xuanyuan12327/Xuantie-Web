export type MechId = 'blade' | 'cannon' | 'tank' | 'dash' | 'falcon' | 'anvil' | 'wolf';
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
  ammoMax?: number;
  reloadDelay?: number;
  reloadRate?: number;
  overheatDur?: number;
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
    hp: 290, speed: 8.2, radius: 0.78, mass: 1.0,
    color: 0xb52429, accent: 0x4af1fc, ui: '#e95747', ui2: '#91e8eb',
    basic: { type: 'melee', name: '三连斩', desc: '三段近战斩击，第三击伤害 +40% 并大幅击退。', damage: 14, cooldown: 0.38, range: 3.45, arc: 120, windup: 0.1, projectileSpeed: 0, knockback: 4.5 },
    skills: [
      { key: 'Q', name: '斩月', desc: '向前突进并挥出宽幅月牙斩，命中范围大、伤害高。', cooldown: 5.5 },
      { key: 'E', name: '燕返', desc: '瞬步穿过敌人，路径造成伤害，期间无敌。', cooldown: 7.5 },
      { key: 'R', name: '血刃风暴', desc: '原地高速旋转 1.3 秒，四段范围斩击并击退周围敌人。', cooldown: 15 },
    ],
    stats: { atk: 4, def: 2, spd: 4, range: 1 },
  },
  cannon: {
    id: 'cannon', name: '雷炮', en: 'CANNON', role: '远程消耗',
    quote: '我的射程，就是法则。',
    desc: '中远距离火力平台，10 发充能弹匣压制战场，打空会触发短暂散热，电磁炮与轨道轰炸可改写战局。',
    passive: '充能：每次普攻命中回复少量防御能量。',
    hp: 325, speed: 6.7, radius: 0.8, mass: 1.05,
    color: 0xdcccc0, accent: 0xff951d, ui: '#ff933f', ui2: '#ffda92',
    basic: { type: 'ranged', name: '能量连射', desc: '10 发充能弹匣，打空触发短暂过热散热，E/R 可快速散热补弹。', damage: 15, cooldown: 0.29, range: 18, arc: 0, windup: 0.08, projectileSpeed: 30, knockback: 3.0, ammoMax: 10, reloadDelay: 0.6, reloadRate: 4.5, overheatDur: 0.9 },
    skills: [
      { key: 'Q', name: '电磁炮', desc: '短暂蓄力后射出贯穿一切的高能光束，造成巨额伤害。', cooldown: 6 },
      { key: 'E', name: '散射爆弹', desc: '向目标点抛射爆弹造成范围伤害与击退，并立即散热补弹。', cooldown: 7.5 },
      { key: 'R', name: '天罚轨道炮', desc: '标记目标区域降下三轮轨道轰炸，并立即散热补弹。', cooldown: 16 },
    ],
    stats: { atk: 5, def: 2, spd: 2, range: 5 },
  },
  tank: {
    id: 'tank', name: '铁壁', en: 'TANK', role: '重装防御',
    quote: '山不过来，我便撞过去。',
    desc: '超重装甲机体，正面推进势不可挡，减伤与范围控制让它成为阵地战之王。',
    passive: '稳固：受到的击退与减速效果减半。',
    hp: 350, speed: 6.2, radius: 0.95, mass: 1.7,
    color: 0x25599b, accent: 0x57d7ff, ui: '#66a6eb', ui2: '#d7b476',
    basic: { type: 'melee', name: '重锤猛击', desc: '挥舞巨锤短距猛砸，伤害高并附带击退。', damage: 16, cooldown: 0.56, range: 3.35, arc: 115, windup: 0.15, projectileSpeed: 0, knockback: 6 },
    skills: [
      { key: 'Q', name: '震地冲撞', desc: '重步前冲并猛击地面，范围伤害、击退并减速敌人。', cooldown: 6 },
      { key: 'E', name: '壁垒', desc: '展开能量壁垒减伤 2 秒，并释放震退冲击波弹开近身敌人。', cooldown: 9 },
      { key: 'R', name: '铁壁堡垒', desc: '3.5 秒内进入堡垒形态：减伤、免控，并周期性释放震荡波。', cooldown: 15 },
    ],
    stats: { atk: 3, def: 5, spd: 1, range: 1 },
  },
  dash: {
    id: 'dash', name: '疾影', en: 'DASH', role: '突进刺客',
    quote: '你看见的，只是残像。',
    desc: '极限机动型机体，多段位移穿梭战场，以速度与无敌帧玩弄对手。',
    passive: '推进余势：冲刺命中后短时间内移速提升。',
    hp: 270, speed: 9.3, radius: 0.72, mass: 0.85,
    color: 0xbe205c, accent: 0x2de5df, ui: '#f05f9c', ui2: '#74e2d8',
    basic: { type: 'melee', name: '双刃快斩', desc: '极快的短距连斩，出手几乎无前摇。', damage: 13, cooldown: 0.23, range: 3.15, arc: 95, windup: 0.06, projectileSpeed: 0, knockback: 2.5 },
    skills: [
      { key: 'Q', name: '影袭', desc: '瞬间突进并斩击路径上的敌人，期间无敌。', cooldown: 4 },
      { key: 'E', name: '残像', desc: '获得移速与短暂无敌，并在原地留下快速引爆的残像。', cooldown: 7 },
      { key: 'R', name: '千影乱舞', desc: '围绕目标高速闪烁斩击 7 次，期间难以被命中。', cooldown: 15 },
    ],
    stats: { atk: 3, def: 1, spd: 5, range: 1 },
  },
  falcon: {
    id: 'falcon', name: '猎隼', en: 'FALCON', role: '远距狙击',
    quote: '风停在准星里的那一刻，猎物已经输了。',
    desc: '高挑纤细的远距狙击机体：5 发高精度轨弹配合持续瞄准标记，折跃羽披可瞬间换位、补弹并提升射速。',
    passive: '隼眼标记：持续瞄准同一目标会逐渐暴露弱点（最多 3 层），每层使猎隼对其造成的后续伤害提高 6%。',
    hp: 265, speed: 7.2, radius: 0.76, mass: 0.92,
    color: 0x246561, accent: 0xff9a26, ui: '#6bbfb9', ui2: '#ffc46b',
    basic: { type: 'ranged', name: '隼击', desc: '5 发高精度轨弹，打空进入散热，羽披折跃可立即补充 2 发。', damage: 18, cooldown: 0.49, range: 22, arc: 0, windup: 0.1, projectileSpeed: 40, knockback: 2.2, ammoMax: 5, reloadDelay: 0.72, reloadRate: 2.6, overheatDur: 1.1 },
    skills: [
      { key: 'Q', name: '长轨钉射', desc: '蓄力后射出高速穿透钉，命中轻型单位后继续贯穿，遇到重型单位停止。', cooldown: 6 },
      { key: 'E', name: '羽披折跃', desc: '羽披展开向目标方向短距离折跃，短暂提升射速并立即补充 2 发弹药。', cooldown: 7.5 },
      { key: 'R', name: '天穹贯穿', desc: '锁定一条长射线，短暂延迟后贯穿路径上所有目标，造成高额伤害。', cooldown: 15 },
    ],
    stats: { atk: 5, def: 1, spd: 3, range: 5 },
  },
  anvil: {
    id: 'anvil', name: '炽砧', en: 'ANVIL', role: '近战重装',
    quote: '炉火不熄，铁砧不冷。',
    desc: '以熔炉为心的重装近战机体：命中积热让拳脚越来越重，液压冲撞能把对手顶在墙上，落锤定音留下灼烧区。',
    passive: '熔炉加压：每次命中积累热量（最多 100），热量越高拳击越重（最高 +30%），但自身受到的伤害也会略微提高（最高 +15%）。',
    hp: 365, speed: 6.0, radius: 0.95, mass: 1.7,
    color: 0xba431a, accent: 0xff740d, ui: '#ef713c', ui2: '#ffb165',
    basic: { type: 'melee', name: '熔炉重拳', desc: '沉重拳击，命中积累热量；热量越高威力越大。', damage: 16, cooldown: 0.60, range: 3.3, arc: 110, windup: 0.15, projectileSpeed: 0, knockback: 6 },
    skills: [
      { key: 'Q', name: '八边崩击', desc: '扇形重拳击退前方敌人并直接击破其防御。', cooldown: 6 },
      { key: 'E', name: '液压突进', desc: '向前猛冲，把敌人顶到墙上造成额外伤害。', cooldown: 8 },
      { key: 'R', name: '定音落锤', desc: '跃起砸地，范围震荡并短暂眩晕敌人，并留下熔炉灼烧区。', cooldown: 16 },
    ],
    stats: { atk: 4, def: 4, spd: 1, range: 1 },
  },
  wolf: {
    id: 'wolf', name: '荒狼', en: 'DIREWOLF', role: '游斗刺客',
    quote: '荒原上，没有谁能跑赢猎手。',
    desc: '游斗追击型刺客：三段爪击与尾扫连段凶悍，对受伤目标叠加猎杀印记触发额外爪击与回血，围猎期间击杀不断刷新位移。',
    passive: '猎杀印记：攻击受伤目标（生命低于 65%）会叠加印记，满 3 层触发额外爪击并回复少量生命。',
    hp: 250, speed: 9.0, radius: 0.74, mass: 0.86,
    color: 0x5f6747, accent: 0xff7d0f, ui: '#a7b276', ui2: '#ffaf55',
    basic: { type: 'melee', name: '狼爪', desc: '迅捷的爪击连挠，出手极快。', damage: 11, cooldown: 0.27, range: 3.05, arc: 96, windup: 0.06, projectileSpeed: 0, knockback: 2.2 },
    skills: [
      { key: 'Q', name: '狼爪裂袭', desc: '三段快速爪击，最后一击向前突进并击退。', cooldown: 5 },
      { key: 'E', name: '尾脊横扫', desc: '用装甲尾横扫身后与侧方，并减速命中的敌人。', cooldown: 6.8 },
      { key: 'R', name: '月下围猎', desc: '短时间大幅提升移速与攻速，期间每次击杀刷新部分位移技能。', cooldown: 14.5 },
    ],
    stats: { atk: 3, def: 1, spd: 5, range: 1 },
  },
};

export const MECH_ORDER: MechId[] = ['blade', 'cannon', 'tank', 'dash', 'falcon', 'anvil', 'wolf'];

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
    bg: 0x261d1b, fog: 0x665954, fogDensity: 0.017,
    ambient: 0x40201a, key: 0xff9a5c, fill: 0x3a1410,
    accent: 0xff6a2a, accent2: 0xffd36b,
    preview: 'radial-gradient(circle at 50% 62%, #ff7a2a 0%, #a12a12 26%, #2a0a08 58%, #090403 100%)',
  },
  deepsea: {
    id: 'deepsea', name: '深海舱室', en: 'DEEP SEA BAY',
    desc: '万米深海中的加压舱。气泡推进器提供爆发加速，渗水低压区不断损耗机体。',
    tags: ['矩形舱室', '加速踏板', '渗水区', '可破坏货箱'],
    bg: 0x092334, fog: 0x135367, fogDensity: 0.02,
    ambient: 0x1c3448, key: 0x7fd4ff, fill: 0x0c2a40,
    accent: 0x38c8ff, accent2: 0x9ff0ff,
    preview: 'radial-gradient(ellipse at 50% 30%, #4fd8ff 0%, #0f6488 32%, #062438 62%, #020d16 100%)',
  },
  cyber: {
    id: 'cyber', name: '赛博中枢', en: 'CYBER CORE',
    desc: '霓虹闪烁的数据核心。激光栅栏周期启闭，中央数据节点快速回能，机箱掩体可摧毁。',
    tags: ['矩形场地', '激光栅栏', '回能节点', '可破坏机箱'],
    bg: 0x111225, fog: 0x403557, fogDensity: 0.018,
    ambient: 0x241c48, key: 0xd7c9ff, fill: 0x1a1040,
    accent: 0x9a52f0, accent2: 0x4ee6ff,
    preview: 'radial-gradient(ellipse at 50% 45%, #b45cff 0%, #4a1f8f 30%, #170b36 62%, #05020f 100%)',
  },
  dojo: {
    id: 'dojo', name: '武道场', en: 'SAKURA DOJO',
    desc: '樱瓣纷飞的古风道场。演武鼓阵回复能量，地火机关周期喷燃，木箱掩体可被击碎。',
    tags: ['矩形场地', '演武鼓阵', '地火机关', '可破坏木箱'],
    bg: 0x828b9c, fog: 0x8d999f, fogDensity: 0.016,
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
  { name: '新兵', en: 'ROOKIE', desc: '反应温和，瞄准有明显偏差，适合熟悉第一人称操作。', aimErr: 2.8, react: 0.62, aggression: 0.44, dodge: 0.18, skillRate: 0.4 },
  { name: '精英', en: 'VETERAN', desc: '标准对手：走位与技能节奏适中，会适时格挡与规避。', aimErr: 1.65, react: 0.38, aggression: 0.62, dodge: 0.4, skillRate: 0.62 },
  { name: '王牌', en: 'ACE', desc: '敏捷反应与压制走位，更具挑战性但保留破绽窗口。', aimErr: 0.85, react: 0.2, aggression: 0.8, dodge: 0.66, skillRate: 0.88 },
];

export const BATTLE_TIME = 99;
