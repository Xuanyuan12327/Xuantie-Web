/**
 * VANTA UI 图标系统 —— 统一 24×24 viewBox、currentColor、1.75 线宽、圆角线帽/连接。
 *
 * 全部图标为内联 SVG 字符串（零位图、零网络请求、随主题色 currentColor 变化）。
 * 用法：icon('blade-q', 24) → '<svg ...>…</svg>'
 */

export type IconName =
  | 'duel' | 'trial' | 'inspect' | 'rotate' | 'campaign' | 'globe' | 'armory' | 'calendar' | 'alloy'
  // 赤刃 BLADE
  | 'blade-basic' | 'blade-q' | 'blade-e' | 'blade-r'
  // 雷炮 CANNON
  | 'cannon-basic' | 'cannon-q' | 'cannon-e' | 'cannon-r'
  // 铁壁 TANK
  | 'tank-basic' | 'tank-q' | 'tank-e' | 'tank-r'
  // 疾影 DASH
  | 'dash-basic' | 'dash-q' | 'dash-e' | 'dash-r'
  // 猎隼 FALCON
  | 'falcon-basic' | 'falcon-q' | 'falcon-e' | 'falcon-r'
  // 炽砧 ANVIL
  | 'anvil-basic' | 'anvil-q' | 'anvil-e' | 'anvil-r'
  // 荒狼 DIREWOLF
  | 'wolf-basic' | 'wolf-q' | 'wolf-e' | 'wolf-r'
  // 战斗系统
  | 'overdrive' | 'dash' | 'jump' | 'energy' | 'lock' | 'guard' | 'parry'
  | 'core' | 'console' | 'signal' | 'timer' | 'skull'
  // 菜单 / 通用
  | 'single' | 'online' | 'training' | 'pve' | 'records' | 'career' | 'editor'
  | 'trophy' | 'tasks' | 'workshop' | 'replay' | 'settings' | 'help'
  | 'close' | 'check' | 'chevron-left' | 'chevron-right' | 'chevron-down'
  | 'play' | 'pause' | 'share' | 'download' | 'copy' | 'refresh' | 'warn'
  | 'star' | 'spark' | 'flame' | 'medal' | 'lock-closed' | 'bolt';

const ICONS: Record<IconName, string> = {
  'campaign': '<path d="m2 11 5-6 5 6 4-5 6 8M2 19h20M6 19l6-8 6 8M12 9V2l6 1-6 3"/><path d="M4 11v4m16-2v2"/>',
  'duel': '<path d="m3 3 4 1 12 13-2 2L4 7zm18 0-4 1-4 4m-5 5-4 4 3 3 4-5M21 3l-1 4-4 4M4 14l6 6m4 0 6-6M3 21l3-3m12 0 3 3"/>',
  'trial': '<path d="m3 8 4 5 5-10 5 10 4-5-2 11H5zM5 16h14"/><path d="m12 10 2 4h-4z" fill="currentColor" stroke="none"/>',
  'inspect': '<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 10 9-5m-9 5L3 7m9 5v10M7.5 4.5l9 5"/>',
  'rotate': '<path d="M8 9H3V4m0 5a10 10 0 1 1 1 8"/><rect x="9" y="7" width="6" height="10" rx="3"/><path d="M12 7v4"/>',
  'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18Z"/>',
  'armory': '<path d="m3 7 9-4 9 4v10l-9 4-9-4Zm0 0 9 4 9-4M12 11v10M8 5l9 4v4"/>',
  'calendar': '<path d="M3 6h18v15H3ZM7 3v5m10-5v5M3 11h18m-13 5h2m4 0h2"/>',
  'alloy': '<path d="m12 2 9 5v10l-9 5-9-5V7z"/><path fill="currentColor" stroke="none" d="m12 6 5 3v6l-5 3-5-3V9z"/>',
  // ============ 赤刃 BLADE：紫粉 · 近战爆发 ============
  // 三连斩：三道爪痕式斩击
  'blade-basic':
    '<path d="M5 4c4 3 8 7 11 13"/><path d="M9 3c4 3 8 7 10 12"/><path d="M14 3c3 3 5 6 6 10"/>',
  // 斩月：新月斩弧 + 锋点
  'blade-q':
    '<path d="M19.5 4.5A10 10 0 104.5 19.5 8 8 0 0119.5 4.5z"/><path d="M15.5 8.5l2.5-2.5"/><circle cx="11.5" cy="12.5" r="1" fill="currentColor" stroke="none"/>',
  // 燕返：回转双翼
  'blade-e':
    '<path d="M3 7l9 5-3.5 1.2L6 18l1.5-5.6z"/><path d="M21 7l-9 5 3.5 1.2L18 18l-1.5-5.6z"/><path d="M10.5 19.5h3"/>',
  // 血刃风暴：旋刃风眼
  'blade-r':
    '<path d="M12 4.5a7.5 7.5 0 107.5 7.5"/><path d="M12 12c0-3 2.2-5.2 5-5.2M12 12c3 0 5.2 2.2 5.2 5M12 12c0 3-2.2 5.2-5 5.2M12 12c-3 0-5.2-2.2-5.2-5"/>',

  // ============ 雷炮 CANNON：橙白 · 远程消耗 ============
  // 能量连射：三发弹道
  'cannon-basic':
    '<circle cx="6" cy="8" r="1.4"/><circle cx="6" cy="16" r="1.4"/><circle cx="12.5" cy="12" r="1.4"/><path d="M9.5 8H18M9.5 16H18M16 12h4.5"/>',
  // 电磁炮：双轨 + 加速弹芯
  'cannon-q':
    '<path d="M4 9h11M4 15h11"/><path d="M15 12h5M18 8l3 4-3 4"/><circle cx="4" cy="9" r="1.1"/><circle cx="4" cy="15" r="1.1"/>',
  // 散射爆弹：中心爆点 + 八向破片
  'cannon-e':
    '<circle cx="12" cy="12" r="2"/><path d="M12 4v3.5M12 16.5V20M4 12h3.5M16.5 12H20M6.3 6.3l2.5 2.5M15.2 15.2l2.5 2.5M17.7 6.3l-2.5 2.5M8.8 15.2l-2.5 2.5"/>',
  // 天罚轨道炮：轨道环 + 天降光柱
  'cannon-r':
    '<ellipse cx="12" cy="5.5" rx="8" ry="2.6"/><path d="M12 8.1v8.4"/><path d="M7.5 20l4.5-3 4.5 3"/>',

  // ============ 铁壁 TANK：蓝黄 · 重装防御 ============
  // 重锤猛击：重锤砸地
  'tank-basic':
    '<rect x="7" y="3.5" width="10" height="4.5" rx="1"/><path d="M12 8v6"/><path d="M6 18l3-2M18 18l-3-2M12 20v-2"/>',
  // 震地冲撞：下压冲击 + 地震波
  'tank-q':
    '<path d="M12 3v9M8.5 6L12 3l3.5 3"/><path d="M4 15c2.2 2.8 5 4 8 4s5.8-1.2 8-4"/><path d="M3 19c2.6 1.4 5.6 2 9 2s6.4-.6 9-2"/>',
  // 壁垒：砖墙
  'tank-e':
    '<path d="M4 20V8h16v12"/><path d="M4 12h16M4 16h16M9 8v4M15 8v4M12 12v4M9 16v4M15 16v4"/>',
  // 铁壁堡垒：带门城堡
  'tank-r':
    '<path d="M4 20V9h3V6h3v3h4V6h3v3h3v11z"/><path d="M4 20h16"/><path d="M10 20v-5a2 2 0 014 0v5"/>',

  // ============ 疾影 DASH：品红青 · 突进刺客 ============
  // 双刃快斩：交叉双刃
  'dash-basic':
    '<path d="M5 4l14 15M19 4L5 19"/><path d="M3.5 9.5L8 5M20.5 9.5L16 5"/>',
  // 影袭：残影弧 + 突刺
  'dash-q':
    '<path d="M9 4a8 8 0 000 16 9 9 0 01-3-8 9 9 0 013-8z"/><path d="M12 12h8M16.5 7.5L21 12l-4.5 4.5"/>',
  // 残像：三重残影
  'dash-e':
    '<path d="M16 5l4.5 7-4.5 7"/><path d="M10 5l5 7-5 7"/><path d="M4.5 7.5L8.5 12l-4 4.5"/>',
  // 千影乱舞：虚线圈 + 乱刃
  'dash-r':
    '<circle cx="12" cy="12" r="8.5" stroke-dasharray="2.5 3.5"/><path d="M7 7l10 10M17 7L7 17"/><path d="M12 5.5v13"/>',

  // ============ 猎隼 FALCON：军绿琥珀 · 远距狙击 ============
  // 隼击：准星锁定
  'falcon-basic':
    '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  // 长轨钉射：贯穿钉 + 穿透双轨
  'falcon-q':
    '<path d="M3 12h15M14 8l4 4-4 4"/><path d="M8 7v10M16 7v10" opacity=".55"/><circle cx="4" cy="12" r="1.1"/>',
  // 羽披折跃：羽翼 + 折跃
  'falcon-e':
    '<path d="M20 4c-8 1-13 6-15 15 7-1 12-5 14-11"/><path d="M14 8l2-2M10 11l2-2M7 15l2-2"/><path d="M15 18l3 3 3-3"/>',
  // 天穹贯穿：斜贯长射线
  'falcon-r':
    '<path d="M3 20L21 4"/><path d="M15 4h6v6"/><path d="M5 12l3-3M9 16l3-3" opacity=".55"/>',

  // ============ 炽砧 ANVIL：朱红电黄 · 熔炉重装 ============
  // 熔炉重拳：铁拳
  'anvil-basic':
    '<path d="M5 10.5h14v5a4.5 4.5 0 01-4.5 4.5h-5A4.5 4.5 0 015 15.5z"/><path d="M8 10.5V7.5a1.5 1.5 0 013 0v3M11 10.5V6.5a1.5 1.5 0 013 0v4M14 10.5V7.5a1.5 1.5 0 013 0v3"/>',
  // 八边崩击：八边形冲击
  'anvil-q':
    '<path d="M8.5 3.5h7L20.5 8.5v7L15.5 20.5h-7L3.5 15.5v-7z"/><circle cx="12" cy="12" r="2.2"/><path d="M12 6.5v1.8M12 15.7v1.8M6.5 12h1.8M15.7 12h1.8" opacity=".6"/>',
  // 液压突进：液压活塞前冲
  'anvil-e':
    '<path d="M3 12h12M11 8l4 4-4 4"/><path d="M18 7v10M21 9v6"/><path d="M3 8.5v7" opacity=".6"/>',
  // 定音落锤：落锤砸地 + 震荡
  'anvil-r':
    '<rect x="8.5" y="3" width="7" height="4.5" rx="1"/><path d="M12 7.5V12"/><path d="M4 17.5c2.5 2 5.2 3 8 3s5.5-1 8-3"/><path d="M5.5 13l-1.5 1M18.5 13l1.5 1" opacity=".7"/>',

  // ============ 荒狼 DIREWOLF：沙金酸绿 · 游斗刺客 ============
  // 狼爪：三道爪痕
  'wolf-basic':
    '<path d="M5 4c4 4 7 8 9 15"/><path d="M9.5 3c4 4 7 8 9 14"/><path d="M14.5 3.5c3 3.5 5 7 6.5 11"/>',
  // 狼爪裂袭：三段爪击 + 前冲
  'wolf-q':
    '<path d="M5 5c3 2 5 5 6 9"/><path d="M9 4c3 2 5 5 6 9"/><path d="M13 4c2.5 2 4 4 5 7"/><path d="M13 19l5-5-5-5" opacity=".7"/>',
  // 尾脊横扫：弧形尾扫
  'wolf-e':
    '<path d="M5 19c6 1 12-2 15-8"/><path d="M20 11l-1 5-5-1"/><path d="M4 15c3 3 7 4 11 3" opacity=".55"/>',
  // 月下围猎：残月 + 猎爪
  'wolf-r':
    '<path d="M16 4a8 8 0 108 10 6.5 6.5 0 01-8-10z"/><path d="M6 12l2 1.5-1 2.2-2.2-1z" opacity=".7"/>',

  // ============ 战斗系统 ============
  'overdrive': '<path d="M13 2.5L5.5 13H11l-1 8.5L18.5 11H13z"/>',
  'dash': '<path d="M3 12h8M7.5 8l4 4-4 4"/><path d="M14 7l5 5-5 5"/><path d="M19.5 5l4 7-4 7" opacity=".55"/>',
  'jump': '<path d="M12 16.5V5M7 10l5-5 5 5"/><path d="M5 20h14"/>',
  'energy': '<rect x="2.5" y="8" width="16" height="9" rx="2"/><path d="M21.5 11v3"/><path d="M6 11v3M9.5 11v3M13 11v3"/>',
  'lock':
    '<circle cx="12" cy="12" r="6"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  'guard': '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
  'parry':
    '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M12 8l1.3 2.6 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z"/>',
  'core':
    '<path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z"/><path d="M12 8l4 4-4 4-4-4z"/>',
  'console':
    '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M8 9.5l2.5 2L8 13.5M13 13.5h3.5"/><path d="M8 20h8"/>',
  'signal':
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 12l4.5-4.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><path d="M12 3.5v1.6M12 18.9v1.6M3.5 12h1.6M18.9 12h1.6"/>',
  'timer': '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5v3"/>',
  'skull':
    '<path d="M12 3a7 7 0 00-7 7c0 2.5 1.2 4.2 3 5.3V18h8v-2.7c1.8-1.1 3-2.8 3-5.3a7 7 0 00-7-7z"/><circle cx="9" cy="11.5" r="1.4"/><circle cx="15" cy="11.5" r="1.4"/><path d="M10.5 18v2.5M13.5 18v2.5"/>',

  // ============ 菜单 ============
  'single': '<path d="M20 4l-4.5 1.5L7 14l3 3 8.5-8.5z"/><path d="M6 13l5 5"/><path d="M7.5 16.5L4 20l1.5-1.5"/>',
  'online':
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 2.6 4.2 5.6 4.2 9s-1.4 6.4-4.2 9c-2.8-2.6-4.2-5.6-4.2-9S9.2 5.6 12 3z"/>',
  'training': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
  'pve': '<path d="M3 7.5c3-2 6-2 9 0s6 2 9 0M3 12.5c3-2 6-2 9 0s6 2 9 0M3 17.5c3-2 6-2 9 0s6 2 9 0"/>',
  'records': '<path d="M4 20h16"/><path d="M7 20v-7M12 20V5M17 20v-10"/>',
  'career':
    '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5V3.2h6v1.3"/><path d="M9 11l2 2 4-4M9 16.5h5"/>',
  'editor':
    '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94z"/>',
  'trophy':
    '<path d="M8 4h8v4.5a4 4 0 01-8 0z"/><path d="M8 5.5H5.5v1A2.5 2.5 0 008 9M16 5.5h2.5v1A2.5 2.5 0 0116 9"/><path d="M12 12.5V16M8.5 20h7M9.5 20c0-1.8 1-3 2.5-3s2.5 1.2 2.5 3"/>',
  'tasks':
    '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5V3.2h6v1.3"/><path d="M9 11l2 2 4-4M9 16.5h5"/>',
  'workshop':
    '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94z"/>',
  'replay':
    '<path d="M4 12a8 8 0 108-8 8 8 0 00-6.3 3"/><path d="M4 4v4h4"/><path d="M10.5 9.2l4.5 2.8-4.5 2.8z"/>',
  'settings':
    '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M18.5 5.5l-1.9 1.9M7.4 16.6l-1.9 1.9"/>',
  'help':
    '<circle cx="12" cy="12" r="9"/><path d="M9.3 9.3a2.8 2.8 0 015.4 1c0 1.8-2.7 2.3-2.7 3.7"/><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/>',

  // ============ 通用 ============
  'close': '<path d="M6 6l12 12M18 6L6 18"/>',
  'check': '<path d="M4.5 12.5l5 5L19.5 6.5"/>',
  'chevron-left': '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  'chevron-right': '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  'chevron-down': '<path d="M6 9.5l6 6 6-6"/>',
  'play': '<path d="M7.5 4.8l11 7.2-11 7.2z"/>',
  'pause': '<path d="M8.5 5v14M15.5 5v14"/>',
  'share':
    '<circle cx="6" cy="12" r="2.2"/><circle cx="17.5" cy="5.5" r="2.2"/><circle cx="17.5" cy="18.5" r="2.2"/><path d="M8 11l7.4-4.4M8 13l7.4 4.4"/>',
  'download': '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  'copy':
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M5.5 15.5V6.5a2 2 0 012-2h8"/>',
  'refresh': '<path d="M19.5 12a7.5 7.5 0 11-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/>',
  'warn':
    '<path d="M12 3.8L21 19.5H3z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="16.6" r=".9" fill="currentColor" stroke="none"/>',
  'star': '<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z"/>',
  'spark': '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  'flame': '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2.2 1-3.6 2.2-4.8.3 1.6 1 2.4 1.8 2.8C10.6 8 11 5.4 12 3z"/>',
  'medal': '<circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 9.5L6 3h4l2 5 2-5h4l-2.5 6.5"/><path d="M12 12.2l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z"/>',
  'lock-closed': '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
  'bolt': '<path d="M13 2.5L5.5 13H11l-1 8.5L18.5 11H13z"/>',
};

const FALLBACK: IconName = 'bolt';

export interface IconOpts {
  /** 额外 class，附加在 <svg> 上 */
  cls?: string;
  /** 额外内联样式属性（如 vertical-align 等） */
  stroke?: number;
}

/** 返回一段内联 SVG 字符串。`size` 同时写入 width/height（默认 24）。 */
export function icon(name: IconName, size = 24, opts?: IconOpts | string): string {
  const body = ICONS[name] ?? ICONS[FALLBACK];
  const cls = typeof opts === 'string' ? opts : opts?.cls;
  const sw = typeof opts === 'object' && opts?.stroke ? opts.stroke : 1.75;
  return (
    `<svg class="v-icon${cls ? ' ' + cls : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" ` +
    `aria-hidden="true" focusable="false">${body}</svg>`
  );
}

/** 某机甲某技能槽对应的图标名。 */
export function mechSkillIcon(mech: string, slot: 'basic' | 'q' | 'e' | 'r'): IconName {
  const id = (mech === 'blade' || mech === 'cannon' || mech === 'tank' || mech === 'dash'
    || mech === 'falcon' || mech === 'anvil' || mech === 'wolf') ? mech : 'blade';
  return `${id}-${slot}` as IconName;
}

export function hasIcon(name: string): name is IconName {
  return Object.prototype.hasOwnProperty.call(ICONS, name);
}
