import type { MapId } from '../../config';
import { ARENA_SCALE } from './VerticalKit';

/**
 * VerticalKit world scale per map (§11.1): lava 1.67, others 1.6.
 * Aliases ARENA_SCALE from VerticalKit so there is a single source of truth.
 */
export const MAP_VERTICAL_SCALE: Record<MapId, number> = ARENA_SCALE;

/** Unified functional shape vocabulary (§11.2). */
export const FUNCTIONAL_SHAPES = [
  'main_ground', 'platform_edge', 'one_way_platform', 'jump_pad', 'wind_zone',
  'moving_platform', 'hazard_zone', 'cover', 'center_device',
] as const;
export type FunctionalShape = (typeof FUNCTIONAL_SHAPES)[number];

export interface FunctionalShapeSpec {
  label: string;
  shape: string;
  feedback: string;
}

/** Shape language + dynamic feedback table from §11.2. */
export const FUNCTIONAL_SHAPE_SPECS: Record<FunctionalShape, FunctionalShapeSpec> = {
  main_ground: { label: '主地面', shape: '大板块、低噪声、接缝、检修口', feedback: '常驻低对比' },
  platform_edge: { label: '平台边缘', shape: '连续边梁和低亮度边界灯', feedback: '坠落危险或机关激活时增强' },
  one_way_platform: { label: '单向平台', shape: '薄板、底部支架、向下箭头或缺口', feedback: '穿台时短暂半透明或下沉提示' },
  jump_pad: { label: '弹跳平台', shape: '向上箭头、弹性结构、能量缝', feedback: '压缩、回弹、粒子、音效' },
  wind_zone: { label: '气流区', shape: '风柱、流线粒子、环形导向纹', feedback: '风向和强度持续可读' },
  moving_platform: { label: '移动平台', shape: '轨道、齿轮、缆绳或磁浮结构', feedback: '方向、终点、等待时间可见' },
  hazard_zone: { label: '危险区', shape: '熔岩、深水、电网、能量场', feedback: '激活前预警色、脉冲和声音' },
  cover: { label: '掩体', shape: '箱体、岩柱、金属墩、木构', feedback: '裂纹、碎片、破坏状态同步' },
  center_device: { label: '中央机关', shape: '低矮核心或控制装置', feedback: '激活时成为最亮交互物' },
};

/** One primary centrepiece per map; §11.2 forbids multiple competing centre devices. */
export const CENTER_DEVICES: Record<MapId, readonly string[]> = {
  lava: ['中央铸台'],
  deepsea: ['中央金属格栅锁压台'],
  cyber: ['中央数据节点'],
  dojo: ['演武鼓阵'],
};

/** True when the map metadata declares exactly one centre device. */
export function hasSingleCenterDevice(mapId: MapId): boolean {
  return CENTER_DEVICES[mapId].length === 1;
}

export interface BiomeArtSpec {
  structure: string;
  palette: string;
  forbidden: string;
  mainDevice: string;
}

/** Four biome rows from §11.3 + the single centre device allowed per map. */
export const BIOME_ART_SPECS: Record<MapId, BiomeArtSpec> = {
  lava: {
    structure: '玄武岩、铆接钢板、熔岩河、吊桥、冷却管道、火山岩壁',
    palette: '黑褐、熔岩橙、少量冷青边界灯',
    forbidden: '全屏橙雾、过曝岩缝、多个等亮光柱',
    mainDevice: CENTER_DEVICES.lava[0],
  },
  deepsea: {
    structure: '耐压舱壁、玻璃水体、管道、闸门、水下平台',
    palette: '深蓝、青蓝、少量暖黄应急灯',
    forbidden: '地面与水体边界不清、蓝色技能融入背景',
    mainDevice: CENTER_DEVICES.deepsea[0],
  },
  cyber: {
    structure: '悬浮数据塔、能量桥、服务器模块、磁浮平台',
    palette: '冷灰、青、紫，警示统一红/琥珀',
    forbidden: '广告牌比角色亮、霓虹无层级',
    mainDevice: CENTER_DEVICES.cyber[0],
  },
  dojo: {
    structure: '木构回廊、石质演武台、樱花树、屋檐、水景、纸灯',
    palette: '木棕、石灰、低饱和樱粉、暖灯',
    forbidden: '全屏随机樱花、装饰遮挡平台边缘',
    mainDevice: CENTER_DEVICES.dojo[0],
  },
};
