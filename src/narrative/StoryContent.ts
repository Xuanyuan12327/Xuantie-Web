/**
 * StoryContent：开场/双结局分镜 CG 剧本、全 Boss 战前 4–5 句短对话气泡数据及「七机档案」完整设定文本（S37）。
 */
import type { MechId } from '../config';
import type { BossId } from '../pve/boss/BossDefs';

export interface StoryCgFrame {
  id: string;
  sceneTag: string;
  caption: string;
  subtext: string;
}

export const OPENING_CG_FRAMES: readonly StoryCgFrame[] = [
  { id: 'op_1', sceneTag: 'armillary_fall', caption: '纪元更迭之夜，天枢星穹浑仪裂解。', subtext: '失控的玄铁共鸣唤醒了沉睡于四大战场的先驱残影。' },
  { id: 'op_2', sceneTag: 'hangar_ignition', caption: '你在山门锻造库重启最后一具初型机体。', subtext: '星骸碎片与规则玄核成为重塑战局的唯一火种。' },
  { id: 'op_3', sceneTag: 'trial_begins', caption: '拔剑、装填、格挡——踏入四幕试炼之路。', subtext: '击败腐化宗师，直面原初玄铁的终极拷问。' },
];

export const NORMAL_ENDING_CG_FRAMES: readonly StoryCgFrame[] = [
  { id: 'ne_1', sceneTag: 'lava_victory', caption: '太虚熔核巨像轰然倒地，炽红岩浆逐渐冷却。', subtext: '四幕地脉趋于平静，山门试剑宗的炉火重燃。' },
  { id: 'ne_2', sceneTag: 'pact_whisper', caption: '然而归鞘之际，天枢浑仪的碎片仍指向更高天劫。', subtext: '【天劫仪已解锁：集齐 Risk 6 方可叩开真结局之门】' },
];

export const TRUE_ENDING_CG_FRAMES: readonly StoryCgFrame[] = [
  { id: 'te_1', sceneTag: 'stellar_break', caption: '天枢·原初玄铁在白金星芒的反制中粉碎核心枷锁。', subtext: '失控的浑仪化作平稳星轨，七机先驱的残影终于安息。' },
  { id: 'te_2', sceneTag: 'astral_dawn', caption: '晨光照耀重启的山门、深海、霓虹天台与熔火铸环。', subtext: '《玄铁》全篇终章圆满落幕，先驱之名铭刻星穹。' },
];

export interface DialogueLine {
  speaker: string;
  text: string;
}

export const BOSS_DIALOGUES: Partial<Record<BossId, readonly DialogueLine[]>> = {
  zhenyue_remnant: [
    { speaker: '镇岳·残剑', text: '来者何人？山门之外，久违金属碰撞声了。' },
    { speaker: '镇岳·残剑', text: '玄铁已锈，唯剑意长存——若接不住三段慢刀，便止步于此。' },
    { speaker: '先驱机体', text: '以精准弹反应战，借高台避开地火。' },
    { speaker: '镇岳·残剑', text: '好胆识！拔刀！' },
  ],
  yuantong_deep: [
    { speaker: '渊瞳·重潜', text: '声呐锁定：海沟监听站禁止外来信号靠近。' },
    { speaker: '渊瞳·重潜', text: '下潜至四千米水压带——你们的推力还能撑几秒？' },
    { speaker: '先驱机体', text: '借助涡轮升空气流，拆穿触雷封锁线。' },
    { speaker: '渊瞳·重潜', text: '高压声呐，齐射！' },
  ],
  lingshu_phantom: [
    { speaker: '灵枢·幻影', text: '霓虹塔顶的协议里，没有允许生还者通行的条款。' },
    { speaker: '灵枢·幻影', text: '你看到的残影究竟在哪一侧？背后，还是眼前？' },
    { speaker: '先驱机体', text: '盯紧白金星芒的刹那回身反制！' },
    { speaker: '灵枢·幻影', text: '光刃交错——瞬间分胜负！' },
  ],
  taixu_colossus: [
    { speaker: '太虚·熔核巨像', text: '熔炉温度攀升至三千度，凡铁皆当重铸为渣！' },
    { speaker: '太虚·熔核巨像', text: '双锤落地，石柱亦不能保你苟全！' },
    { speaker: '先驱机体', text: '击碎护柱借机反击，别被熔炉过载吞噬！' },
    { speaker: '太虚·熔核巨像', text: '来吧，接受千锤之炼！' },
  ],
  primordial_xuantie: [
    { speaker: '天枢·原初玄铁', text: '跨越六重天劫而来的挑战者，你终于走到浑仪核心之前。' },
    { speaker: '天枢·原初玄铁', text: '世间一切武艺、火器、护盾与玄核，皆自吾身演化。' },
    { speaker: '先驱机体', text: '哪怕一切始于原初，今日亦要由我们亲手改写终局！' },
    { speaker: '天枢·原初玄铁', text: '日月同蚀，星穹收敛——试以全力接下此剑！' },
  ],
};

export interface MechArchiveDossier {
  mech: MechId;
  codeName: string;
  origin: string;
  combatPhilosophy: string;
  loreNote: string;
}

export const SEVEN_MECH_ARCHIVES: Record<MechId, MechArchiveDossier> = {
  blade: { mech: 'blade', codeName: 'XT-01 赤刃', origin: '山门试剑宗近卫初型', combatPhilosophy: '三连快斩接居合反制，空中追击压制节奏。', loreNote: '机翼铭刻历代宗师试剑印痕，在绝境中愈战愈勇。' },
  cannon: { mech: 'cannon', codeName: 'XT-02 雷炮', origin: '东海磁轨炮台重装化型号', combatPhilosophy: '中远距高频弹幕与磁暴聚拢控场。', loreNote: '炮管冷却液曾随海啸沉睡，重启后仍保持惊人贯穿力。' },
  tank: { mech: 'tank', codeName: 'XT-03 铁壁', origin: '镇岳工坊初代重盾卫士', combatPhilosophy: '以厚重装甲与广域弹反化解强敌攻势。', loreNote: '盾面凹痕见证了山门陷落夜三十六次正面迎击。' },
  dash: { mech: 'dash', codeName: 'XT-04 疾影', origin: '灵枢都市极速突袭实验机', combatPhilosophy: '高频残影折跃与背刺弱点瞬杀。', loreNote: '拆除冗余装甲后换来超越声障的瞬步爆发力。' },
  falcon: { mech: 'falcon', codeName: 'XT-05 猎隼', origin: '高空巡航狙击侦察平台', combatPhilosophy: '长时间滞空推进与超视距精准轨狙。', loreNote: '羽披散热翼片使其在深海涡流与裂谷悬崖间来去自如。' },
  anvil: { mech: 'anvil', codeName: 'XT-06 炽砧', origin: '太虚熔炉重工破拆巨械', combatPhilosophy: '熔炉加压双刃剑：蓄热提升破坏力并引发热能泄压爆发。', loreNote: '锻锤每次震击都在校准浑仪核心的共鸣频率。' },
  wolf: { mech: 'wolf', codeName: 'XT-07 荒狼', origin: '荒原游击猎杀改装原型', combatPhilosophy: '高机动双爪撕裂与击杀回血续航连猎。', loreNote: '无人认领的孤狼协议，只认最强猎手为主人。' },
};
