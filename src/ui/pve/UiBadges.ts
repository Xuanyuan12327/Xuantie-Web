/**
 * UiBadges：2D 流派徽章、遗物纹章、天劫印记、Boss 立绘与结局插画资源解析器（M2-03）。
 * 全部 SVG 图标均采用参数化紧凑矢量路径以控制主包 gzip 体积；
 * 2D 位图全部通过 publicUrl(...) 解析以兼容 subpath 部署与 asset-audit。
 */
import { publicUrl } from '../../assetUrl';
import type { BossId } from '../../pve/boss/BossDefs';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface BadgeStyle {
  color: string;
  path: string;
}

const GLYPHS = {
  blade: 'M18 4L9 13l-2-1-3 3 2 2-2 2 1 1 2-2 2 2 3-3-1-2 9-9V4h-2z',
  parry: 'M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3zm0 4v9',
  wing: 'M4 16c4-6 9-10 16-11-3 4-4 6-4 9-3 0-6 1-8 4l-4-2z',
  bolt: 'M13 3L6 13h5l-1 8 8-11h-5l0-7z',
  rail: 'M3 11h13v2H3v-2zm13-3l5 4-5 4V8zM5 7h8M5 17h8',
  shield: 'M12 3l7 3v6c0 4.4-2.9 7.9-7 9-4.1-1.1-7-4.6-7-9V6l7-3z',
  flame: 'M12 3c2 3 5 5 5 9a5 5 0 11-10 0c0-2.4 1.3-4.3 2.7-6 .2 1.8 1.2 2.7 2.3 3 0-2-.2-4 0-6z',
  dagger: 'M19 4l-8 8-3 1 1 3-4 4 1 1 4-4 3 1 1-3 8-8-3-3z',
  target: 'M12 5a7 7 0 100 14 7 7 0 000-14zm0 4a3 3 0 110 6 3 3 0 010-6zm0-6v3m0 12v3m9-9h-3M6 12H3',
  hammer: 'M4 7l5-4 4 4-2 2 8 8-2 2-8-8-2 2-3-6z',
  claw: 'M5 6c2 4 2 8 0 12M12 4c2 5 2 11 0 16M19 6c-2 4-2 8 0 12',
  heart: 'M12 20l-6.5-6.2A4.2 4.2 0 0112 8.2a4.2 4.2 0 016.5 5.6L12 20z',
  tempo: 'M4 13h4l2-5 4 9 2-4h4',
  vortex: 'M12 4a8 8 0 11-5.6 2.3M12 8a4 4 0 103.5 6',
  core: 'M12 3l6.5 4.5v9L12 21l-6.5-4.5v-9L12 3zm0 5a4 4 0 100 8 4 4 0 000-8z',
  crown: 'M4 17l1-9 4 4 3-6 3 6 4-4 1 9H4z',
  skull: 'M12 4a6 6 0 00-6 6c0 2.5 1.4 4.2 3 5v3h6v-3c1.6-.8 3-2.5 3-5a6 6 0 00-6-6zm-2 7h1m2 0h1',
} as const;

const ARCHETYPE_BADGES: Record<string, BadgeStyle> = {
  blood_tempest: { color: '#ef4758', path: GLYPHS.blade },
  iai_parry: { color: '#3de8ff', path: GLYPHS.parry },
  sky_reap: { color: '#a5b4fc', path: GLYPHS.wing },
  flux_overload: { color: '#38bdf8', path: GLYPHS.bolt },
  rail_siege: { color: '#67e8f9', path: GLYPHS.rail },
  fortress_counter: { color: '#eab554', path: GLYPHS.shield },
  molten_bastion: { color: '#fb923c', path: GLYPHS.flame },
  afterimage_blitz: { color: '#c084fc', path: GLYPHS.tempo },
  blink_backstab: { color: '#f472b6', path: GLYPHS.dagger },
  rail_mark: { color: '#60a5fa', path: GLYPHS.target },
  aerial_hawk: { color: '#7dd3fc', path: GLYPHS.wing },
  furnace_overheat: { color: '#f97316', path: GLYPHS.flame },
  forge_slam: { color: '#f59e0b', path: GLYPHS.hammer },
  bleed_hunt: { color: '#f43f5e', path: GLYPHS.claw },
  pack_pounce: { color: '#fb7185', path: GLYPHS.dagger },
  universal_sustain: { color: '#6ee7b7', path: GLYPHS.heart },
  universal_parry: { color: '#9ceeff', path: GLYPHS.parry },
  universal_tempo: { color: '#3de8ff', path: GLYPHS.tempo },
  universal_aerial: { color: '#bae6fd', path: GLYPHS.wing },
  universal_status: { color: '#c084fc', path: GLYPHS.vortex },
  universal_burst: { color: '#fbbf24', path: GLYPHS.bolt },
  core_archetype: { color: '#ffe3a3', path: GLYPHS.core },
};

const RELIC_STYLE_LIST: readonly BadgeStyle[] = [
  { color: '#eab554', path: GLYPHS.core },
  { color: '#3de8ff', path: GLYPHS.target },
  { color: '#f97316', path: GLYPHS.flame },
  { color: '#9ceeff', path: GLYPHS.parry },
  { color: '#ef4758', path: GLYPHS.heart },
  { color: '#fbbf24', path: GLYPHS.crown },
  { color: '#60a5fa', path: GLYPHS.bolt },
  { color: '#6ee7b7', path: GLYPHS.shield },
  { color: '#a5b4fc', path: GLYPHS.wing },
  { color: '#c084fc', path: GLYPHS.vortex },
];

const HEAT_CATEGORY_GLYPH: Record<string, BadgeStyle> = {
  arena: { color: '#fb923c', path: GLYPHS.flame },
  boss: { color: '#ff5c5c', path: GLYPHS.skull },
  economy: { color: '#eab554', path: GLYPHS.vortex },
  player: { color: '#f472b6', path: GLYPHS.parry },
};

function makeSvgBadge(
  doc: Document,
  extraClass: string,
  style: BadgeStyle,
  ariaLabel?: string,
): HTMLSpanElement {
  const wrap = doc.createElement('span');
  wrap.className = `sa-badge ${extraClass}`;
  wrap.style?.setProperty?.('--badge-accent', style.color);
  if (ariaLabel && typeof wrap.setAttribute === 'function') {
    wrap.setAttribute('aria-label', ariaLabel);
  }

  const mkEl = (tag: string): Element =>
    typeof doc.createElementNS === 'function' ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag);
  const setAttr = (el: Element, k: string, v: string): void => {
    if (typeof el.setAttribute === 'function') el.setAttribute(k, v);
  };

  const svg = mkEl('svg');
  setAttr(svg, 'viewBox', '0 0 24 24');
  setAttr(svg, 'aria-hidden', 'true');
  const path = mkEl('path');
  setAttr(path, 'd', style.path);
  setAttr(path, 'fill', 'none');
  setAttr(path, 'stroke', 'currentColor');
  setAttr(path, 'stroke-width', '1.8');
  setAttr(path, 'stroke-linecap', 'round');
  setAttr(path, 'stroke-linejoin', 'round');
  svg.appendChild(path);
  wrap.appendChild(svg);
  return wrap;
}

export function createArchetypeBadge(doc: Document, archetypeId: string): HTMLSpanElement {
  const st = ARCHETYPE_BADGES[archetypeId] ?? ARCHETYPE_BADGES.core_archetype;
  return makeSvgBadge(doc, 'sa-badge-arch', st, archetypeId);
}

export function createRelicBadge(doc: Document, relicId: string, rarity: 'common' | 'rare' | 'boss' = 'common'): HTMLSpanElement {
  let h = 0;
  for (let i = 0; i < relicId.length; i++) h = (h * 31 + relicId.charCodeAt(i)) >>> 0;
  const base = RELIC_STYLE_LIST[h % RELIC_STYLE_LIST.length];
  const color = rarity === 'boss' ? '#ffe066' : rarity === 'rare' ? '#3de8ff' : base.color;
  return makeSvgBadge(doc, `sa-badge-relic is-${rarity}`, { color, path: base.path }, relicId);
}

export function createHeatBadge(doc: Document, category: string, heatValue: number): HTMLSpanElement {
  const st = HEAT_CATEGORY_GLYPH[category] ?? HEAT_CATEGORY_GLYPH.boss;
  const wrap = makeSvgBadge(doc, 'sa-badge-heat', st, category);
  const pip = doc.createElement('span');
  pip.className = 'sa-badge-pip';
  pip.textContent = `+${heatValue}`;
  wrap.appendChild(pip);
  return wrap;
}

const BOSS_PORTRAIT_KEY: Partial<Record<BossId, string>> = {
  zhenyue_remnant: 'zhenyue',
  yuantong_deep: 'yuantong',
  lingshu_phantom: 'lingshu',
  taixu_colossus: 'taixu',
  primordial_xuantie: 'primordial',
};

export function bossPortraitUrl(bossId: BossId): string {
  const key = BOSS_PORTRAIT_KEY[bossId] ?? 'zhenyue';
  return publicUrl(`/art/ui/bosses/ui_boss_${key}_01.webp`);
}

export function endingVisualUrl(endingType: 'normal' | 'true'): string {
  return publicUrl(`/art/ui/endings/ui_ending_${endingType}_01.webp`);
}
