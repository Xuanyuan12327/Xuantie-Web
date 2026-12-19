/**
 * contentLocales：全量三语内容映射字典（机体 / 战场 / 12 首领 / 8 玄核 / 170 规则卡 / 24 遗物 / 16 事件 / 5 对话 / 军械库与涂装）（M4-01）。
 * 保持 zh 与源定义一致，为 en / ja 提供统一术语表的地道翻译。
 */
import type { MechId } from '../config';
import { getLocale, type Locale } from './index';

export interface LocalizedPair {
  en: string;
  ja: string;
}

export interface MechLocaleEntry {
  name: string;
  role: string;
  desc: string;
  quote: string;
}

export const MECH_LOCALES: Record<MechId, Record<'en' | 'ja', MechLocaleEntry>> = {
  blade: {
    en: {
      name: 'Crimson Blade',
      role: 'Melee Burst',
      desc: 'High-mobility melee frame. Chain 3-hit combos to pressure targets and weave invulnerable dash slashes.',
      quote: 'A single timeless edge turns ten thousand foes to ash.',
    },
    ja: {
      name: '赤刃',
      role: '近接バースト',
      desc: '高機動近接フレーム。三連斬で圧力を重ね、無敵ステップ斬りで敵陣を切り裂く。',
      quote: '一閃老いず、万敵すべて塵と化す。',
    },
  },
  cannon: {
    en: {
      name: 'Thunder Cannon',
      role: 'Ranged Suppressor',
      desc: 'Mid-long range firepower platform with a 10-round charged mag, railgun pierce, and orbital bombardment.',
      quote: 'My firing range is the law.',
    },
    ja: {
      name: '雷砲',
      role: '遠距離制圧',
      desc: '10発装填のチャージ弾倉で戦場を制圧する中遠距離火力機。電磁砲と軌道爆撃で戦局を覆す。',
      quote: 'わが射程こそが、戦場の理。',
    },
  },
  tank: {
    en: {
      name: 'Iron Bastion',
      role: 'Heavy Vanguard',
      desc: 'Ultra-heavy armored sentinel built to hold ground with damage reduction, guard shockwaves, and bastion mode.',
      quote: 'If the mountain will not move, I will ram right through it.',
    },
    ja: {
      name: '鉄壁',
      role: '重装防衛',
      desc: '強固な装甲を誇る拠点戦の要。被ダメ軽減と衝撃波で正面突破を押し切る。',
      quote: '山動かずば、わが装甲で貫くのみ。',
    },
  },
  dash: {
    en: {
      name: 'Phantom Dash',
      role: 'Blink Assassin',
      desc: 'Extreme speed assassin that weaves multi-stage blinks and lingering afterimages to outmaneuver foes.',
      quote: 'What you struck was only an afterimage.',
    },
    ja: {
      name: '疾影',
      role: '突撃アサシン',
      desc: '極限の機動力を誇る暗殺機。多段ブリンクと残影爆破で敵を翻弄する。',
      quote: 'お前が斬ったのは、ただの残像だ。',
    },
  },
  falcon: {
    en: {
      name: 'Sky Falcon',
      role: 'Aerial Sniper',
      desc: 'Long-range railgun sniper with 5 precision rounds, weakpoint lock-on stacks, and wing-cloak repositioning.',
      quote: 'The moment the wind stops in my reticle, the prey has already lost.',
    },
    ja: {
      name: '猟隼',
      role: '長距離狙撃',
      desc: '高精度5発レールガンと弱点刻印を備える空戦狙撃機。羽衣ワープで瞬時に射線を確保する。',
      quote: '照準の風が止んだ瞬間、獲物の敗北は決している。',
    },
  },
  anvil: {
    en: {
      name: 'Molten Anvil',
      role: 'Furnace Brawler',
      desc: 'Furnace-driven heavy brawler: landed strikes build Heat for heavier punches and molten hazard zones.',
      quote: 'As long as the furnace burns, the anvil never cools.',
    },
    ja: {
      name: '熾砧',
      role: '重装格闘',
      desc: '炉心加圧式の重格闘機。命中ごとに熱量を蓄えて剛拳を強化し、灼熱の熔鉄域を残す。',
      quote: '炉火消えず、鉄砧また冷めず。',
    },
  },
  wolf: {
    en: {
      name: 'Direwolf',
      role: 'Pack Skirmisher',
      desc: 'Agile skirmisher with ferocious 3-claw combos, tail sweeps slows, and kill-reset hunt momentum.',
      quote: 'Out on the wastes, nothing outruns the hunter.',
    },
    ja: {
      name: '荒狼',
      role: '遊撃アサシン',
      desc: '三段爪撃と尾薙ぎで獲物を追いつめる遊撃機。月下の狩り中は撃破で機動スキルを連発できる。',
      quote: '荒野において、狩人より速く走る者はいない。',
    },
  },
};

export const MAP_LOCALES: Record<'dojo' | 'deepsea' | 'cyber' | 'lava', LocalizedPair> = {
  dojo: { en: 'Sakura Dojo', ja: '桜武道場' },
  deepsea: { en: 'Abyssal Trench', ja: '深海監聴区画' },
  cyber: { en: 'Neon Spire', ja: '霊枢ネオン屋上' },
  lava: { en: 'Molten Crucible', ja: '太虚熔鉄炉' },
};

export const BOSS_LOCALES: Record<string, { en: [string, string, string]; ja: [string, string, string] }> = {
  zhenyue_remnant: {
    en: ['Zhenyue · Broken Blade', 'Grandmaster Frame of the Mountain Gate', 'Iaido stance unleashed — Ember Blade awakened!'],
    ja: ['鎮岳・残剣', '山門試剣宗師メック', '抜刀式展開――断刃の余燼が激化する！'],
  },
  yuantong_deep: {
    en: ['Yuantong · Abyssal Eye', 'Deep-Trench Heavy Submersible Titan', 'Core depth seal broken — crushing abyssal surge!'],
    ja: ['淵瞳・重潜', '深海監聴重潜巨構', '深層水圧解放――淵流が荒れ狂う！'],
  },
  lingshu_phantom: {
    en: ['Lingshu · Mirage', 'Cyber Rooftop Blink Assassin', 'Dual-phase mirror split — Zero-Pivot protocol active!'],
    ja: ['霊枢・幻影', 'サイバー屋上転移暗殺機', '双相ミラー分裂――零枢プロトコル起動！'],
  },
  taixu_colossus: {
    en: ['Taixu · Molten Colossus', 'Sovereign Core of the Furnace', 'Astral Furnace Phase 2 overload — Ashen Domain!'],
    ja: ['太虚・熔核巨像', '熔火炉心主宰メック', '星穹炉心・第二段階過負荷――灰燼領域！'],
  },
  primordial_xuantie: {
    en: ['Tianshu · Primordial Xuantie', 'Apex True Frame of the Astral Armillary', 'Armillary True Form awakened — All Frames Converge!'],
    ja: ['天枢・原初玄鉄', '星穹渾儀・終焉真機', '渾儀真機覚醒――万械帰宗！'],
  },
  corrupted_blade: {
    en: ['Corrupted Crimson Echo', 'Rogue Vanguard Remnant', 'Overdrive resonance surging!'],
    ja: ['腐蝕赤刃の残影', '暴走先駆メック残響', 'オーバードライブ共鳴暴走！'],
  },
  corrupted_cannon: {
    en: ['Corrupted Cannon Echo', 'Overloaded Railgun Remnant', 'Railgun capacitors destabilizing!'],
    ja: ['腐蝕雷砲の残影', '過負荷電磁砲残響', '電磁砲コンデンサ臨界！'],
  },
  corrupted_tank: {
    en: ['Corrupted Bastion Echo', 'Scorched Shieldbearer Remnant', 'Heavy siege armor locked!'],
    ja: ['腐蝕鉄壁の残影', '焦土盾衛残響', '重装攻城シールド展開！'],
  },
  corrupted_dash: {
    en: ['Corrupted Phantom Echo', 'Void Blinkblade Remnant', 'Phase-shift trails accelerating!'],
    ja: ['腐蝕疾影の残影', '虚空瞬刃残響', '位相転移トレイル加速！'],
  },
  corrupted_falcon: {
    en: ['Corrupted Falcon Echo', 'High-Altitude Sniper Remnant', 'Orbital sightline acquired!'],
    ja: ['腐蝕猟隼の残影', '高空狙撃残響', '高高度レーザー照準完了！'],
  },
  corrupted_anvil: {
    en: ['Corrupted Anvil Echo', 'Runaway Forgehammer Remnant', 'Furnace pressure critical!'],
    ja: ['腐蝕熾砧の残影', '暴走熔槌残響', '炉心圧力臨界突破！'],
  },
  corrupted_wolf: {
    en: ['Corrupted Direwolf Echo', 'Frenzied Claw Remnant', 'Blood-frenzy pack protocol engaged!'],
    ja: ['腐蝕荒狼の残影', '狂化獣爪残響', '狂乱ハンティングプロトコル起動！'],
  },
};

export const CORE_LOCALES: Record<string, LocalizedPair> = {
  core_striker: { en: 'Army-Breaker Core · Mk.0', ja: '破軍玄核・初型' },
  core_bulwark: { en: 'Basalt Bulwark Core · Mk.0', ja: '玄武玄核・初型' },
  core_zephyr: { en: 'Gale Zephyr Core · Mk.0', ja: '疾風玄核・初型' },
  core_conduit: { en: 'Tianshu Conduit Core · Mk.0', ja: '天枢玄核・初型' },
  core_overheat: { en: 'Crucible Heat Core · Mk.0', ja: '熔炉玄核・初型' },
  core_reaper: { en: 'Soul-Reaper Core · Mk.0', ja: '噬魂玄核・初型' },
  core_prism: { en: 'Prism Reflux Core · Mk.0', ja: '折光玄核・初型' },
  core_tempest: { en: 'Thunderclap Core · Mk.0', ja: '驚雷玄核・初型' },
};

export const CARD_LOCALES: Record<string, LocalizedPair> = {
  // Act 1 cards (25)
  a1_b_crimson_arc: { en: 'Crimson Moon Aftershock', ja: '赤月余波' },
  a1_b_shadow_step: { en: 'Shadow-Step Etch', ja: '影歩留痕' },
  a1_b_blood_echo: { en: 'Bloodlust Echo', ja: '嗜血回響' },
  a1_b_air_reap: { en: 'Swallow Sky-Cleaver', ja: '飛燕断空' },
  a1_b_parry_draw: { en: 'Iaido Riposte', ja: '居合反斬' },
  a1_b_iai_release: { en: 'Quick-Draw Burst', ja: '抜刀爆発' },
  a1_b_lifesteal: { en: 'Crimson Leech', ja: '赤刃吸命' },
  a1_c_double_bolt: { en: 'Twin Pulse Shell', ja: '双連パルス' },
  a1_c_flux_burst: { en: 'Overload EMP Pulse', ja: '過負荷電磁震' },
  a1_c_rail_arc: { en: 'Chained Arc Coil', ja: '連鎖電弧' },
  a1_c_cool_loop: { en: 'Superconduct Sink', ja: '超伝導放熱' },
  a1_c_vortex: { en: 'Magnetic Singularity', ja: '磁暴収束' },
  a1_c_slow_shell: { en: 'Stasis Slug', ja: '静滞弾芯' },
  a1_c_charge_kill: { en: 'Salvage Capacitor', ja: '回収コンデンサ' },
  a1_t_parry_quake: { en: 'Mountain Quake Counter', ja: '震山反衝' },
  a1_t_fort_aegis: { en: 'Monolith Aegis', ja: '磐石軽減' },
  a1_t_slam_burn: { en: 'Slam Cinders', ja: '熔震余燼' },
  a1_t_shield_heal: { en: 'Bastion Repair', ja: '堡塁修復' },
  a1_t_crush_vuln: { en: 'Armor-Shatter Shock', ja: '砕甲震懾' },
  a1_t_parry_win: { en: 'Wide Guard Reflex', ja: '広域弾き' },
  a1_t_heavy_stack: { en: 'Heavy Pressurization', ja: '重装蓄圧' },
  a1_g_dash_reset: { en: 'Nimble Circuit', ja: '霊動回路' },
  a1_g_sky_fuel: { en: 'Aerial Booster Core', ja: '空戦推進コア' },
  a1_g_vital_surge: { en: 'Battlefield Siphon', ja: '戦場汲能' },
  a1_g_exec_amp: { en: 'Exploit Opening', ja: '虚隙追撃' },
  // Blade (+11)
  b_iai_flash: { en: 'Instantaneous Iaido', ja: '刹那居合' },
  b_iai_execute: { en: 'Mountain-Split Sever', ja: '断岳斬鋼' },
  b_iai_counter_rush: { en: 'Riposte Footwork', ja: '反撃歩法' },
  b_blood_rend: { en: 'Crimson Scar Slash', ja: '裂血斬痕' },
  b_blood_harvest: { en: 'Scarlet Lotus Harvest', ja: '紅蓮収穫' },
  b_blood_berserk: { en: 'Boiling Bloodtide', ja: '赤潮沸騰' },
  b_sky_dive_wave: { en: 'Swallow Airquake', ja: '燕返震空' },
  b_sky_hang: { en: 'Sky-Step Vault', ja: '踏空借力' },
  b_dash_draw: { en: 'Flash-Step Draw', ja: '瞬歩抜刀' },
  b_guard_cleave: { en: 'Guard-Break Cleave', ja: '破防劈斬' },
  b_tempo_blade: { en: 'Swift Blade Cadence', ja: '疾刀連律' },
  // Cannon (+11)
  c_flux_overload: { en: 'High-Energy Overload', ja: '高出力過負荷' },
  c_flux_discharge: { en: 'Arc-Light Vent', ja: 'アーク放圧' },
  c_flux_capacitor: { en: 'Capacitor Magazine', ja: '蓄電弾倉' },
  c_rail_pierce: { en: 'Rail Penetrator', ja: '磁軌貫通' },
  c_rail_snipe: { en: 'Long-Charge Railgun', ja: '長距離蓄砲' },
  c_rail_cluster: { en: 'Split-Beam Pulse', ja: '分束パルス' },
  c_rail_recoil: { en: 'Recoil Dash Shift', ja: '反動ステップ' },
  c_vortex_crush: { en: 'Gravity Collapse', ja: '重力崩壊' },
  c_siege_bastion: { en: 'Turret Ward', ja: '砲台シールド' },
  c_volt_leech: { en: 'Volt Siphon', ja: '電弧吸収' },
  c_barrage_cd: { en: 'Thermal Barrage Loop', ja: '連射熱循環' },
  // Tank (+11)
  t_counter_anvil: { en: 'Anvil Deflection', ja: '鉄砧弾返' },
  t_counter_bastion: { en: 'Absolute Bulwark', ja: '絶対壁塁' },
  t_counter_retaliate: { en: 'Seismic Retaliation', ja: '震盪反撃' },
  t_molten_core: { en: 'Molten Heart Chamber', ja: '熔鉄心室' },
  t_molten_eruption: { en: 'Hammer Aftershock', ja: '重槌余震' },
  t_molten_vital: { en: 'Steel Regeneration', ja: '玄鋼自癒' },
  t_crush_armor: { en: 'Shield-Crushing Weight', ja: '砕盾重圧' },
  t_charge_slam: { en: 'Thruster Ram Charge', ja: '推進重圧' },
  t_armor_detonate: { en: 'Reactive Plate Detonation', ja: '重甲爆破' },
  t_iron_airdrop: { en: 'Iron Curtain Drop', ja: '天降鉄幕' },
  t_unbreakable: { en: 'Immovable Wisdom', ja: '不動明王' },
  // Dash (18)
  d_phantom_cut: { en: 'Twin Afterimage Slash', ja: '残影双斬' },
  d_phantom_reset: { en: 'Instant Return', ja: '瞬影帰位' },
  d_phantom_flurry: { en: 'Mach Thrust', ja: '高速連刺' },
  d_phantom_detonate: { en: 'Shadow-Blade Burst', ja: '影刃起爆' },
  d_backstab_amp: { en: 'Backstab Weakpoint', ja: '背撃弱点' },
  d_blink_parry: { en: 'Mirage Parry', ja: '幻影弾き' },
  d_tempo_speed: { en: 'Sonic Maneuver', ja: '音速機動' },
  d_air_blink: { en: 'Sky-Blink Slash', ja: '空閃斬撃' },
  d_shock_dash: { en: 'Sonic Boom Dash', ja: '音爆ダッシュ' },
  d_shadow_leech: { en: 'Shadow Vitality', ja: '影汲生機' },
  d_blink_cd: { en: 'Coldlight Circuit', ja: '冷光回路' },
  d_status_edge: { en: 'Venom-Etched Edge', ja: '淬影毒鋒' },
  d_break_flash: { en: 'Flash Armor Break', ja: '閃撃破防' },
  d_phase_shield: { en: 'Phase-Shift Ward', ja: '位相シールド' },
  d_down_chain: { en: 'Soul-Chase Chain', ja: '追魂連殺' },
  d_parry_haste: { en: 'Intercept Rush', ja: '迎撃加速' },
  d_dodge_heal: { en: 'Gale Breather', ja: '疾風調息' },
  d_evade_guard: { en: 'Phantasm Evasion', ja: '幻身回避' },
  // Falcon (18)
  f_hawk_mark: { en: 'Hawkeye Lock', ja: '隼眼ロック' },
  f_hawk_burst: { en: 'Skyline Pierce', ja: '天穹穿甲' },
  f_hover_fuel: { en: 'Perpetual Pinions', ja: '永動羽翼' },
  f_air_snipe: { en: 'Altitude Snipe', ja: '高空狙殺' },
  f_rail_chain: { en: 'Ionized Long Rail', ja: '電離長軌' },
  f_feather_blink: { en: 'Plume-Cloak Warp', ja: '羽衣転移' },
  f_sky_volley: { en: 'Skywing Salvo', ja: '天翼斉射' },
  f_air_heal: { en: 'Sky Recovery', ja: '高空回収' },
  f_slow_bolt: { en: 'Talon Stasis Bolt', ja: '鷹爪遅滞弾' },
  f_wing_shield: { en: 'Gale Deflector', ja: '風障偏向' },
  f_overheat_vent: { en: 'Wing Heat Vent', ja: '羽翼放熱' },
  f_air_execute: { en: 'Falcon Dive Cleave', ja: '猟隼急降下斬' },
  f_mark_sustain: { en: 'Target Energy Tap', ja: 'ロック汲能' },
  f_vortex_shot: { en: 'Cyclone Tether Shot', ja: '旋風収束弾' },
  f_rapid_bolt: { en: 'Light-Rail Reload', ja: '軽軌連装' },
  f_down_surge: { en: 'Airspace Execution', ja: '制空処決' },
  f_parry_snipe: { en: 'Parry Snap-Snipe', ja: '弾き瞬狙' },
  f_sky_clear: { en: 'Cruise Refit', ja: '巡航整備' },
  // Anvil (18)
  n_furnace_heat: { en: 'Furnace Pressurization', ja: '炉心加圧' },
  n_furnace_nova: { en: 'Boiler Blastwave', ja: '爆炉震爆' },
  n_furnace_burn: { en: 'Scorched Earth Embers', ja: '焦土余燼' },
  n_hammer_crush: { en: 'Octa-Hammer Crush', ja: '八辺重碾' },
  n_hammer_guard: { en: 'Forged Iron Impact', ja: '鍛鉄震撃' },
  n_hydro_dash: { en: 'Hydraulic Ram', ja: '油圧突進' },
  n_sludge_shield: { en: 'Slag Plating', ja: '熔滓メッキ' },
  n_parry_forge: { en: 'Anvil Sparks', ja: '鍛鉄火花' },
  n_slag_heal: { en: 'Residual Heat Patch', ja: '余熱修復' },
  n_slag_overdrive: { en: 'Furnace Awakening', ja: '火炉覚醒' },
  n_heavy_slam_air: { en: 'Heaven-Shaking Hammer', ja: '震天落槌' },
  n_thermal_shield: { en: 'Tempered Shield', ja: '焼入シールド' },
  n_forge_pull: { en: 'Heatwave Pull', ja: '熱波吸引' },
  n_molten_lifesteal: { en: 'Molten Steel Leech', ja: '燃鋼吸血' },
  n_vent_haste: { en: 'Pressure-Vent Surge', ja: '減圧加速' },
  n_anvil_cd: { en: 'Hammer Recoil Cycle', ja: '重槌回転' },
  n_iron_execute: { en: 'Soulforge Harvest', ja: '鍛魂収穫' },
  n_boiler_clear: { en: 'Chamber Cooldown', ja: '炉室冷却' },
  // Wolf (18)
  w_claw_bleed: { en: 'Rending Wolf Claws', ja: '裂傷狼爪' },
  w_claw_rip: { en: 'Bloodthirsty Tear', ja: '嗜血裂断' },
  w_pack_pounce: { en: 'Starved Wolf Pounce', ja: '餓狼強襲' },
  w_pack_howl: { en: 'Frenzied Warhowl', ja: '狂狼戦吼' },
  w_feral_kill: { en: 'Hunting Instinct', ja: '狩猟本能' },
  w_feral_down: { en: 'Pack Pursuit', ja: '群狼追撃' },
  w_parry_bite: { en: 'Counter Fang', ja: '逆咬反撃' },
  w_air_pounce: { en: 'Aerial Fang Pounce', ja: '空襲飛翔撃' },
  w_frenzy_hurt: { en: 'Wounded Frenzy', ja: '被創狂化' },
  w_prey_mark: { en: 'Prey Scent Mark', ja: '獲物刻印' },
  w_guard_shred: { en: 'Shredding Claws', ja: '砕爪破防' },
  w_predator_heal: { en: 'Flesh & Fang Echo', ja: '血肉回響' },
  w_sprint_tempo: { en: 'Relentless Chase', ja: '疾駆追撃' },
  w_claw_shock: { en: 'Ground-Pounce Shock', ja: '震地強襲' },
  w_blood_surge: { en: 'Crimson Surge', ja: '狂潮湧動' },
  w_cd_howl: { en: 'Feral Cadence', ja: '野性冷却' },
  w_parry_win: { en: 'Beast Intuition', ja: '野獣直感' },
  w_hunt_rest: { en: 'Lick Wounds', ja: '戦後舐傷' },
  // Universal (40)
  u_parry_heal: { en: 'Golden Bell Mending', ja: '金鐘回春' },
  u_parry_burst: { en: 'Parry Shockwave', ja: '弾き衝撃波' },
  u_parry_vuln: { en: 'Expose Opening', ja: '看破弱点' },
  u_parry_od: { en: 'Sword-Intent Resonance', ja: '剣意共鳴' },
  u_parry_shield: { en: 'Xuantie Guard Ward', ja: '玄鉄防衛盾' },
  u_dash_shield: { en: 'Evasive Shield', ja: '回避シールド' },
  u_dash_energy: { en: 'Dash Capacitor', ja: 'ダッシュ充電' },
  u_dash_thrust: { en: 'Jet Propulsion', ja: 'ジェット推進' },
  u_dash_haste: { en: 'Windstep Stride', ja: '風行歩' },
  u_air_dmg: { en: 'Aerial Dominance', ja: '制空圧制' },
  u_air_shield: { en: 'Sky Canopy Shield', ja: '空戦護幕' },
  u_air_slam: { en: 'Orbital Meteor Drop', ja: '高空隕撃' },
  u_hover_regen: { en: 'Hover Equilibrium', ja: 'ホバー調息' },
  u_skill_burn: { en: 'Incendiary Directive', ja: '焦熱指令' },
  u_skill_slow: { en: 'Magnetic Damping', ja: '磁力減速' },
  u_skill_vuln: { en: 'Armor Analysis', ja: '弱点剖析' },
  u_skill_od: { en: 'Tactical Overclock', ja: '戦術オーバークロック' },
  u_skill_cd: { en: 'Cooling Matrix', ja: '冷却マトリクス' },
  u_basic_spark: { en: 'High-Freq Arc Spark', ja: '高周波アーク' },
  u_basic_od: { en: 'Charged Combo', ja: '蓄電連撃' },
  u_basic_leech: { en: 'Micro-Flux Siphon', ja: '微流吸収' },
  u_proj_chain: { en: 'Arc-Guided Bolt', ja: '誘導跳電' },
  u_proj_push: { en: 'Concussive Warhead', ja: '衝撃弾頭' },
  u_hurt_armor: { en: 'Emergency Dampener', ja: '緊急減傷' },
  u_hurt_shield: { en: 'Reactive Counter-Ward', ja: '被弾反制盾' },
  u_hurt_od: { en: 'Grit Resonance', ja: '苦肉蓄能' },
  u_kill_heal: { en: 'Battlefield Salvage', ja: '戦利修繕' },
  u_kill_cd: { en: 'Execution Refresh', ja: '撃破リフレッシュ' },
  u_kill_shield: { en: 'Bloodied Carapace', ja: '嗜戦護層' },
  u_down_od: { en: 'Finisher Surge', ja: 'フィニッシュ爆発' },
  u_wave_heal: { en: 'Inter-Wave Field Repair', ja: '戦間応急修理' },
  u_wave_energy: { en: 'Full-System Recharge', ja: '全系統充電' },
  u_heal_shield: { en: 'Overflow Shield Matrix', ja: '過剰回復シールド' },
  u_heal_buff: { en: 'Prolonged Synergy', ja: 'バフ延長' },
  u_status_burn: { en: 'Catalytic Ignition', ja: '触媒燃焼' },
  u_status_amp: { en: 'Affliction Amplifier', ja: '異常追撃' },
  u_guard_break_od: { en: 'Shatter Feedback', ja: '破防フィードバック' },
  u_cd_query_flow: { en: 'Fluid Cycle', ja: '滑空サイクル' },
  u_move_thrust: { en: 'Aerodynamic Glide', ja: '機動滑空' },
  u_overheat_safe: { en: 'Emergency Thermal Purge', ja: '過熱緊急冷却' },
};

export const RELIC_LOCALES: Record<string, { en: [string, string]; ja: [string, string] }> = {
  relic_iron_talisman: { en: ['Mountain Gate Talisman', 'On Perfect Parry, restore 12 HP and trigger a mini shockwave.'], ja: ['山門鉄符', 'ジャスト弾き時、HPを12回復し小衝撃波を放つ。'] },
  relic_sky_feather: { en: ['Abyssal Plume Thruster', 'Aerial hits restore an extra 20 thruster fuel.'], ja: ['玄羽スラスター', '空中命中時、推進燃料を追加で20回復。'] },
  relic_ember_core: { en: ['Smoldering Ember Seed', 'Skill hits inflict Burn damage over time.'], ja: ['余燼の火種', 'スキル命中時、燃焼ダメージを付与する。'] },
  relic_clockwork: { en: ['Clockwork Pocketwatch', 'Kills refund 1.5s cooldown on all skills.'], ja: ['機械式懐中時計', '敵撃破時、全スキルのCTを1.5秒短縮する。'] },
  relic_capacitor: { en: ['Surge Capacitor', 'Dashing immediately restores 8 Guard Energy.'], ja: ['蓄電コンデンサ', 'ダッシュ直後に防衛ENを8回復する。'] },
  relic_blood_oath: { en: ['Warpath Dogtag', 'Basic hits deal +4 flat bonus damage.'], ja: ['戦意認識票', '通常攻撃命中時、固定ダメージ+4を追加。'] },
  relic_abyssal_compass: { en: ['Abyssal Compass', 'Aerial hits grant 12 shield and extend hover fuel.'], ja: ['深淵コンパス', '空中命中時、シールド+12とホバー燃料を獲得。'] },
  relic_neon_prism: { en: ['Lingshu Prism', 'Projectiles chain lightning once and inflict Vulnerable.'], ja: ['霊枢プリズム', '弾丸命中時、連鎖電撃1回と脆弱を付与。'] },
  relic_slag_crucible: { en: ['Taixu Crucible', 'Overheating emits a 20 DMG shockwave and vents 30 Heat.'], ja: ['太虚坩堝', '過熱時に20ダメージ衝撃波を放ち熱量-30。'] },
  relic_parry_monocle: { en: ['Astrolabe Monocle', 'Successful parry widens the next parry window by +50ms.'], ja: ['観星モノクル', '弾き成功後、次の弾き受付時間を+0.05秒延長。'] },
  relic_vampire_coil: { en: ['Hemal Coil', 'Kills restore 14 HP and 10 Energy.'], ja: ['血源コイル', '敵撃破時、HP14とEN10を回復する。'] },
  relic_dojo_lantern: { en: ['Gatekeeper Lantern', 'Clearing each encounter restores 25 HP.'], ja: ['山門提灯', '各戦闘ウェーブ突破後にHPを25回復する。'] },
  relic_thunder_bell: { en: ['Awakening Thunderbell', 'Skill hits unleash 2-bounce chain lightning.'], ja: ['驚蟄雷鈴', 'スキル命中時、連鎖電撃を発動する。'] },
  relic_jade_seal: { en: ['Xuanyu Jade Seal', 'Reduce incoming damage by 12% and gain brief Haste when hit.'], ja: ['玄玉印', '被弾ダメージを12%軽減し一時的に加速を得る。'] },
  relic_wind_pinion: { en: ['Gale Pinion', 'Dashing grants 18 thruster fuel immediately.'], ja: ['扶揺風翎', 'ダッシュ直後に推進燃料を18回復する。'] },
  relic_star_core: { en: ['Tianshu Star Core', 'Casting any skill grants +8 bonus Overdrive.'], ja: ['天枢星核', 'スキル発動時に追加でオーバードライブ+8。'] },
  relic_break_chisel: { en: ['Armor-Splitter Chisel', 'Guard Breaks trigger an 18 DMG delayed slash and 25% Vulnerable.'], ja: ['破甲玄鑿', 'ガード破壊時に18ダメージ残影斬と脆弱25%を付与。'] },
  relic_mirror_shard: { en: ['Mirage Glass Shard', 'Dashing leaves a 12 DMG delayed afterimage slash.'], ja: ['幻影の欠片', 'ダッシュ時に12ダメージの遅延残影斬を残す。'] },
  relic_overflow_chalice: { en: ['Brimming Chalice', 'Convert 60% of overflow healing into Shield.'], ja: ['盈満聖杯', '過剰回復量の60%をシールドへ変換する。'] },
  relic_magnetic_ring: { en: ['Flux Ring', 'Applying statuses lightly pulls nearby enemies inward.'], ja: ['磁暴指輪', '状態異常付与時、周囲の敵をわずかに引き寄せる。'] },
  relic_magma_boot: { en: ['Magma Greaves', 'Aerial strikes trigger a compact shockwave on impact.'], ja: ['熔岩グリーブ', '空中攻撃命中時に小型衝撃波を発生させる。'] },
  relic_kinetic_drum: { en: ['Kinetic War Drum', 'Downing an enemy resets your Dash cooldown.'], ja: ['動能戦鼓', '敵をダウンさせた瞬間ダッシュCTが解消される。'] },
  relic_primordial_crown: { en: ['Primordial Star Crown', 'All skill hits deal +15% DMG and inflict Burn.'], ja: ['原初星冕', '全スキル与ダメージ+15%かつ燃焼を付与する。'] },
  relic_chronometer: { en: ['Chronometer Mainspring', 'Casting a skill refunds 0.8s cooldown across all skills.'], ja: ['クロノメータ発条', 'スキル発動時、全スキルのCTを0.8秒短縮。'] },
};

export interface EventLocaleEntry {
  title: string;
  desc: string;
  options: [string, string];
}

export const EVENT_LOCALES: Record<string, Record<'en' | 'ja', EventLocaleEntry>> = {
  ev_broken_shrine: {
    en: {
      title: 'Shattered Blade Mound',
      desc: 'Faint Xuantie resonance pulses among broken blades. Sacrifice shards for resonance, or strip the wreckage?',
      options: ['Offer 45 Shards for a random Rule Card', 'Salvage 75 Star-Wreck Shards (-8% HP)'],
    },
    ja: {
      title: '残破剣塚',
      desc: '折れた刃の狭間に微かな玄鉄の鼓動が流れている。欠片を捧げて共鳴を願うか、残骸を解体するか？',
      options: ['45欠片を捧げてランダム規則カード獲得', '残剣を解体し75欠片獲得（装甲-8%）'],
    },
  },
  ev_forge_well: {
    en: {
      title: 'Mountain Spirit Spring',
      desc: 'Coolant mingles with ley-line waters, ready to mend armor or temper your core.',
      options: ['Soak armor to restore 35% HP', 'Spend 15% HP to gain 90 Shards'],
    },
    ja: {
      title: '山門霊泉',
      desc: '冷却液と霊脈泉水が交わり、装甲の修復にもコアの鍛錬にも使える。',
      options: ['装甲を浸しHPを35%回復', 'HP15%を代償に90欠片を獲得'],
    },
  },
  ev_wandering_smith: {
    en: {
      title: 'Wandering Artificer',
      desc: 'A bronze-masked mechanic inventories lost relics beside the trail.',
      options: ['Pay 100 Shards to buy a Relic', 'Trade spare parts for 50 Shards'],
    },
    ja: {
      title: '行商機匠',
      desc: '銅仮面をつけた機匠が遺失レリックの棚卸しを行っている。',
      options: ['100欠片でレリックを購入', '予備部品を交換し50欠片獲得'],
    },
  },
  ev_echo_mirror: {
    en: {
      title: 'Zhenyue Trial Stele',
      desc: 'The stone stele reflects the Grandmaster’s ancient sword intent.',
      options: ['Face the Sword Intent: -12% HP for a random Card', 'Memorize the form: safely restore 15% HP'],
    },
    ja: {
      title: '鎮岳試練碑',
      desc: '石碑にはかつて鎮岳宗師が放った剣意が映し出されている。',
      options: ['剣意と対峙：HP-12%でランダムカード獲得', '型を心に刻む：安全にHP15%回復'],
    },
  },
  ev_abyssal_altar: {
    en: {
      title: 'Abyssal Altar',
      desc: 'An ancient sunken reactor hums steadily at the bottom of the trench.',
      options: ['Sacrifice 20% Armor for a rare Relic (+Curse)', 'Siphon residual power for 85 Shards'],
    },
    ja: {
      title: '深海祭壇',
      desc: '海溝の底に沈んだ古代炉が今も低い唸りを上げている。',
      options: ['装甲20%を捧げレリック獲得（呪い付与）', '余剰エネルギーを吸収し85欠片獲得'],
    },
  },
  ev_cyber_black_box: {
    en: {
      title: 'Lingshu Blackbox',
      desc: 'Encrypted tactical telemetry intercepted, guarded by feedback countermeasures.',
      options: ['Force decrypt: gain 1 Rule Card (-10% HP)', 'Fence encrypted data for 70 Shards'],
    },
    ja: {
      title: '霊枢ブラックボックス',
      desc: '暗号化された戦術データを傍受したが、逆探知ファイアウォールが作動中。',
      options: ['強制解読：規則カード1枚獲得（HP-10%）', '匿名売却で70欠片を獲得'],
    },
  },
  ev_lava_crucible: {
    en: {
      title: 'Taixu Molten Pool',
      desc: 'Rare core alloy floats atop boiling Xuantie magma.',
      options: ['Quench-forge: spend 60 Shards for a random Card', 'Rest by the embers to restore 28% HP'],
    },
    ja: {
      title: '太虚熔池',
      desc: '煮えたぎる玄鉄マグマの表面に希少なコア素材が浮かんでいる。',
      options: ['焼入再鋳：60欠片でランダムカード獲得', '余熱で休息しHPを28%回復'],
    },
  },
  ev_cursed_scroll: {
    en: {
      title: 'Echo Pact Scroll',
      desc: 'An engraved contract left by a corrupted mech radiates an eerie violet glow.',
      options: ['Sign the Cursed Pact: +120 Shards & 1 Card (-15% HP)', 'Burn the scroll safely (+18% HP)'],
    },
    ja: {
      title: '残影の契約',
      desc: '腐蝕メックが遺した刻紋の契約書が不気味な紫光を放っている。',
      options: ['呪いの契約：120欠片＆カード1枚（HP-15%）', '契約書を焼き払い安全にHP18%回復'],
    },
  },
  ev_rogue_quartermaster: {
    en: {
      title: 'Rogue Quartermaster',
      desc: 'An unarmored logistics officer is liquidating reserve crates.',
      options: ['Spend 95 Shards for a Relic Crate', 'Scrap surplus ammo for 55 Shards'],
    },
    ja: {
      title: '離反補給官',
      desc: '武装を解いた技術士官が備蓄物資を格安で処分している。',
      options: ['95欠片で希少レリック箱を購入', '廃棄弾薬を回収し55欠片獲得'],
    },
  },
  ev_sonar_beacon: {
    en: {
      title: 'Pulse Sonar Beacon',
      desc: 'A deep-sea sonar array sweeps the sector periodically.',
      options: ['Sync frequency (-35 Shards) for a random Card', 'Dismantle the core cell for 65 Shards'],
    },
    ja: {
      title: 'パルスソナー灯台',
      desc: '深海ソナー塔が周囲のメックを周期的にスキャンしている。',
      options: ['周波数同期（-35欠片）でランダムカード獲得', 'コア電池を分解し65欠片獲得'],
    },
  },
  ev_neon_dojo: {
    en: {
      title: 'Holographic Dojo',
      desc: 'An intact holographic sparring rig still runs legacy drills on the cyber rooftop.',
      options: ['Complete drill (-14% HP) for a random Card', 'Use stasis pod to restore 32% HP'],
    },
    ja: {
      title: 'ホログラム道場',
      desc: 'サイバー屋上のホロ演習場では旧時代のテストプログラムが稼働していた。',
      options: ['特訓達成（HP-14%）でランダムカード獲得', '休眠ポッドを利用しHP32%回復'],
    },
  },
  ev_armillary_fragment: {
    en: {
      title: 'Armillary Gear Fragment',
      desc: 'A brass gear shed from the Astral Armillary hovers motionless in midair.',
      options: ['Attune with 110 Shards to forge a Relic', 'Chart its orbit (+20% HP & +35 Shards)'],
    },
    ja: {
      title: '天枢渾儀の破片',
      desc: '星穹渾儀から零れ落ちた真鍮の歯車が空中に静止している。',
      options: ['110欠片を共鳴させレリックを鋳造', '軌道を記録しHP20%回復＆35欠片獲得'],
    },
  },
  ev_coolant_pipe: {
    en: {
      title: 'High-Pressure Coolant Line',
      desc: 'A ruptured conduit vents cryogenic mist across the catwalk.',
      options: ['Emergency cryo-flush (+40% HP, -30 Shards)', 'Canister the gas for 60 Shards'],
    },
    ja: {
      title: '高圧冷媒配管',
      desc: '破損したパイプから超低温の冷媒ミストが噴き出している。',
      options: ['応急冷却処置（HP+40%／30欠片消費）', '冷媒を充填売却し60欠片獲得'],
    },
  },
  ev_fallen_pilot: {
    en: {
      title: 'Fallen Vanguard Frame',
      desc: 'A cold heavy wreck still clutches its weapon beside the barricade.',
      options: ['Retrieve tactical chip (-5% HP) for a random Card', 'Salvage Xuantie plates for 80 Shards'],
    },
    ja: {
      title: '戦没先駆メック',
      desc: 'とうに冷え切った重装機の残骸が、今も武装を握り締めている。',
      options: ['戦術チップ回収（HP-5%）でランダムカード', '玄鉄装甲を回収し80欠片獲得'],
    },
  },
  ev_abyss_whisper: {
    en: {
      title: 'Whisper from the Abyss',
      desc: 'A void transmission attempts to overwrite your combat heuristics.',
      options: ['Accept the whisper (+135 Shards, -18% HP, Curse)', 'Reject overwrite and mend 22% HP'],
    },
    ja: {
      title: '深淵の囁き',
      desc: '虚空の信号が機体の戦闘プロトコルを上書きしようとしている。',
      options: ['囁きを受諾（+135欠片／HP-18%／呪い）', '上書きを拒否しHP22%修復'],
    },
  },
  ev_grand_anvil: {
    en: {
      title: 'Thousand-Strike Anvil',
      desc: 'An automated artificer furnace along Act 4’s rim still hammers autonomously.',
      options: ['Spend 80 Shards to reforge a Relic', 'Gather star-slag for 75 Shards'],
    },
    ja: {
      title: '千槌の鍛台',
      desc: '第四幕の縁に残る自動神匠炉が独りでに槌音を響かせている。',
      options: ['80欠片を投じレリックを再鍛造', '星骸スラグを回収し75欠片獲得'],
    },
  },
};

export interface DialoguePair {
  speaker: string;
  text: string;
}

export const DIALOGUE_LOCALES: Record<string, Record<'en' | 'ja', readonly DialoguePair[]>> = {
  zhenyue_remnant: {
    en: [
      { speaker: 'Zhenyue · Broken Blade', text: 'Who approaches? It has been an age since steel rang beyond the Mountain Gate.' },
      { speaker: 'Zhenyue · Broken Blade', text: 'Xuantie rusts, yet the Way of the Sword endures — survive my three delayed draws, or fall here.' },
      { speaker: 'Vanguard Frame', text: 'Meet the flash with a Perfect Parry, and take the high platforms to evade ground fire.' },
      { speaker: 'Zhenyue · Broken Blade', text: 'Bold spirit! Draw your blade!' },
    ],
    ja: [
      { speaker: '鎮岳・残剣', text: '何者だ？山門の外で鋼の鳴る音を聞くのも久しいな。' },
      { speaker: '鎮岳・残剣', text: '玄鉄は錆びても剣意は朽ちぬ――三段の遅斬りを受け止めねば、ここで散れ。' },
      { speaker: '先駆メック', text: '白金閃をジャスト弾きで迎え撃ち、高台を利用して地火を躱す！' },
      { speaker: '鎮岳・残剣', text: '見事な度胸！抜刀せよ！' },
    ],
  },
  yuantong_deep: {
    en: [
      { speaker: 'Yuantong · Abyssal Eye', text: 'Sonar lock: the trench listening outpost forbids unauthorized signals.' },
      { speaker: 'Yuantong · Abyssal Eye', text: 'At four thousand meters of water pressure — how many seconds will your thrusters hold?' },
      { speaker: 'Vanguard Frame', text: 'Ride the turbine updrafts and shatter the minefield blockade!' },
      { speaker: 'Yuantong · Abyssal Eye', text: 'High-pressure sonar — fire all salvos!' },
    ],
    ja: [
      { speaker: '淵瞳・重潜', text: 'ソナーロック：海溝監聴基地への無断接近は許可されていない。' },
      { speaker: '淵瞳・重潜', text: '水深四千メートルの高圧帯――お前のスラスターはあと何秒持つ？' },
      { speaker: '先駆メック', text: 'タービン上昇気流を掴み、機雷封鎖線を突破する！' },
      { speaker: '淵瞳・重潜', text: '高圧ソナー、一斉掃射！' },
    ],
  },
  lingshu_phantom: {
    en: [
      { speaker: 'Lingshu · Mirage', text: 'Under Neon Spire protocols, zero survivors are cleared for transit.' },
      { speaker: 'Lingshu · Mirage', text: 'Which shadow is real — the one behind you, or right before your eyes?' },
      { speaker: 'Vanguard Frame', text: 'Watch the platinum glint and snap-parry the instant she materializes!' },
      { speaker: 'Lingshu · Mirage', text: 'Photon blades crossed — decided in a single blink!' },
    ],
    ja: [
      { speaker: '霊枢・幻影', text: 'ネオン屋上プロトコルに、生存者の通過を許す条項はない。' },
      { speaker: '霊枢・幻影', text: 'お前が見ている残像はどっちだ？背後か、それとも目の前か？' },
      { speaker: '先駆メック', text: '白金閃の瞬間を見極め、反転カウンターで仕留める！' },
      { speaker: '霊枢・幻影', text: '光刃交錯――一瞬で決着をつけよう！' },
    ],
  },
  taixu_colossus: {
    en: [
      { speaker: 'Taixu · Molten Colossus', text: 'Furnace core climbing to three thousand degrees — base iron melts to slag!' },
      { speaker: 'Taixu · Molten Colossus', text: 'When twin hammers fall, no stone pillar can shelter you!' },
      { speaker: 'Vanguard Frame', text: 'Break its guard between slams and avoid the furnace overload ring!' },
      { speaker: 'Taixu · Molten Colossus', text: 'Come then — endure the tempering of a thousand strikes!' },
    ],
    ja: [
      { speaker: '太虚・熔核巨像', text: '炉心温度三千度突破――凡鉄はすべて熔滓へ還るのだ！' },
      { speaker: '太虚・熔核巨像', text: '双槌が落ちれば、石柱とてお前を守れはしない！' },
      { speaker: '先駆メック', text: '強撃の合間に体勢を崩し、炉心過負荷の炎環に呑まれるな！' },
      { speaker: '太虚・熔核巨像', text: '来い――千槌の試煉を受けるがいい！' },
    ],
  },
  primordial_xuantie: {
    en: [
      { speaker: 'Tianshu · Primordial Xuantie', text: 'Challenger who crossed Six-Tier Heavenly Calamity — you stand before the Armillary Heart at last.' },
      { speaker: 'Tianshu · Primordial Xuantie', text: 'Every martial form, firearm, ward, and tactical core sprang from my frame.' },
      { speaker: 'Vanguard Frame', text: 'Even if all began with the Primordial, today we rewrite the ending ourselves!' },
      { speaker: 'Tianshu · Primordial Xuantie', text: 'Sun and moon eclipsed, stars converged — meet this strike with all you are!' },
    ],
    ja: [
      { speaker: '天枢・原初玄鉄', text: '六重の天劫を越えし挑戦者よ、ついに渾儀の核心へ辿り着いたか。' },
      { speaker: '天枢・原初玄鉄', text: '世のあらゆる武技・銃火・盾壁・玄核はすべてわが身より生まれ出でた。' },
      { speaker: '先駆メック', text: 'たとえすべてが原初に始まろうとも、結末は今日ここで私たちが書き換える！' },
      { speaker: '天枢・原初玄鉄', text: '日月同蝕、星穹収束――全霊をもってこの一剣を受けよ！' },
    ],
  },
};

export interface MechArchiveLocaleEntry {
  codeName: string;
  origin: string;
  combatPhilosophy: string;
  loreNote: string;
}

export const MECH_ARCHIVE_LOCALES: Record<MechId, Record<'en' | 'ja', MechArchiveLocaleEntry>> = {
  blade: {
    en: {
      codeName: 'XT-01 Crimson Blade',
      origin: 'Mountain Gate Sword-Sect Vanguard Prototype',
      combatPhilosophy: 'Three-hit blitz combos chained into iaido parries and aerial pursuit.',
      loreNote: 'Its wings bear sword-marks etched by past grandmasters, growing fiercer under pressure.',
    },
    ja: {
      codeName: 'XT-01 赤刃',
      origin: '山門試剣宗・近衛初型',
      combatPhilosophy: '三連斬から居合弾きへ繋ぎ、空中追撃で主導権を握る。',
      loreNote: '翼には歴代宗師の試剣痕が刻まれ、窮地ほど鋭さを増す。',
    },
  },
  cannon: {
    en: {
      codeName: 'XT-02 Thunder Cannon',
      origin: 'East-Sea Rail Battery Heavy Conversion',
      combatPhilosophy: 'Mid-to-long-range barrage and magnetic vortex crowd control.',
      loreNote: 'Its coolant slept beneath the tsunami for decades yet retained terrifying armor-piercing output.',
    },
    ja: {
      codeName: 'XT-02 雷砲',
      origin: '東海電磁砲台・重装改修型',
      combatPhilosophy: '中遠距離の高頻度弾幕と磁暴収束による制圧戦。',
      loreNote: '津波の底で眠っていた冷却液は、再起動後も驚異的な貫通力を維持している。',
    },
  },
  tank: {
    en: {
      codeName: 'XT-03 Iron Bastion',
      origin: 'Zhenyue Foundry First-Gen Shield Sentinel',
      combatPhilosophy: 'Heavy plating and wide-arc deflection to break fierce assaults.',
      loreNote: 'Thirty-six dents on its buckler testify to the night the Mountain Gate fell.',
    },
    ja: {
      codeName: 'XT-03 鉄壁',
      origin: '鎮岳工房・初代重盾衛士',
      combatPhilosophy: '重厚な装甲と広域弾きで強敵の猛攻を受け止める。',
      loreNote: '盾面の凹みは山門陥落の夜、正面から三十六度迎え撃った証。',
    },
  },
  dash: {
    en: {
      codeName: 'XT-04 Phantom Dash',
      origin: 'Lingshu Spire High-Speed Blink Experimental Frame',
      combatPhilosophy: 'Rapid afterimage warps and weakpoint backstab bursts.',
      loreNote: 'Stripped of redundant armor in exchange for supersonic step acceleration.',
    },
    ja: {
      codeName: 'XT-04 疾影',
      origin: '霊枢都市・高速強襲実験機',
      combatPhilosophy: '高頻度残影ワープと背後弱点の瞬殺。',
      loreNote: '余剰装甲を削ぎ落とし、音速を超える瞬歩機動を獲得した。',
    },
  },
  falcon: {
    en: {
      codeName: 'XT-05 Sky Falcon',
      origin: 'High-Altitude Recon & Rail Sniper Platform',
      combatPhilosophy: 'Extended hover flight paired with beyond-visual-range railgun precision.',
      loreNote: 'Feathered radiator vanes let it glide cleanly through deep-sea eddies and cliffside gales.',
    },
    ja: {
      codeName: 'XT-05 猟隼',
      origin: '高高度巡航・狙撃偵察プラットフォーム',
      combatPhilosophy: '長時間ホバー推進と超視距精密レールガン狙撃。',
      loreNote: '羽翼型の放熱フィンにより、深海渦流から絶壁の強風まで自在に飛翔する。',
    },
  },
  anvil: {
    en: {
      codeName: 'XT-06 Molten Anvil',
      origin: 'Taixu Furnace Heavy Demolition Colossus',
      combatPhilosophy: 'Pressurized furnace double-edge: stored heat amps strikes and fuels vent bursts.',
      loreNote: 'Every hammer impact subtly tunes the resonance frequency of the Armillary Heart.',
    },
    ja: {
      codeName: 'XT-06 熾砧',
      origin: '太虚熔炉・重工破砕巨械',
      combatPhilosophy: '蓄熱するほど威力を増し、減圧爆発へ繋ぐ炉心加圧戦法。',
      loreNote: '鍛槌の一撃ごとに渾儀コアとの共鳴周波数が調律されていく。',
    },
  },
  wolf: {
    en: {
      codeName: 'XT-07 Direwolf',
      origin: 'Wasteland Skirmisher Refit Prototype',
      combatPhilosophy: 'Agile twin-claw rends chained with kill-sustain hunting momentum.',
      loreNote: 'An unclaimed lone-wolf protocol that answers only to the apex hunter.',
    },
    ja: {
      codeName: 'XT-07 荒狼',
      origin: '荒野遊撃・狩猟改修プロトタイプ',
      combatPhilosophy: '高機動双爪連撃と撃破回復による連続ハンティング。',
      loreNote: '持ち主を持たぬ孤狼プロトコルは、最強の狩人のみに従う。',
    },
  },
};

export const TALENT_LOCALES: Record<string, { en: [string, string]; ja: [string, string] }> = {
  emergency_armor: { en: ['Emergency Xuantie Plate', 'Start each run with bonus max armor (+15 / +30 / +45).'], ja: ['応急玄鉄装甲', '出撃時に最大装甲を追加（+15 / +30 / +45）。'] },
  intermission_discount: { en: ['Intermission Rebate', 'Reduce Intermission Depot prices by 5% / 10% / 15%.'], ja: ['整備ステーション割引', '戦間整備ショップの価格を5% / 10% / 15%割引。'] },
  posture_focus: { en: ['Posture-Break Focus', 'On Perfect Parry or Guard Break, restore Shield & Energy (+12 / +24 / +36).'], ja: ['破靭集気', 'ジャスト弾き・ガード破壊時にシールド＆EN回復（+12 / +24 / +36）。'] },
};

export const MILESTONE_REQ_LOCALES: Record<MechId, LocalizedPair> = {
  blade: { en: 'Starter Frame', ja: '初期機体' },
  cannon: { en: 'Starter Frame', ja: '初期機体' },
  tank: { en: 'Starter Frame', ja: '初期機体' },
  dash: { en: 'Clear Act 1 on any Risk', ja: '第1幕を任意難易度でクリア' },
  falcon: { en: 'Land ≥ 12 Total Perfect Parries', ja: '累計ジャスト弾き 12回以上' },
  anvil: { en: 'Clear Full 4-Act Campaign', ja: '本編第4幕まで完全クリア' },
  wolf: { en: 'Win at Heavenly Pact Risk 3', ja: '天劫Risk 3で勝利達成' },
};

export const ARMORY_ITEM_LOCALES: Record<string, LocalizedPair> = {
  hangar_dojo_forge: { en: 'Dojo Forge Bay', ja: '山門鍛造ドック' },
  hangar_deepsea_dock: { en: 'Abyssal Sub Dock', ja: '深淵潜水ドック' },
  hangar_cyber_spire: { en: 'Lingshu Neon Deck', ja: '霊枢ネオンデッキ' },
  hangar_armillary_citadel: { en: 'Tianshu Armillary Hall', ja: '天枢渾儀殿' },
  skin_blade_obsidian: { en: 'Blade · Obsidian Lacquer', ja: '赤刃・玄曜漆' },
  skin_cannon_cobalt: { en: 'Cannon · Cobalt Tide', ja: '雷砲・滄瀾' },
  skin_tank_vermilion: { en: 'Bastion · Vermilion', ja: '鉄壁・朱雀' },
  skin_dash_phantom: { en: 'Dash · Violet Mirage', ja: '疾影・幻紫' },
  skin_falcon_arctic: { en: 'Falcon · Arctic Plume', ja: '猟隼・霜羽' },
  skin_anvil_magma: { en: 'Anvil · Magma Core', ja: '熾砧・熔核' },
  skin_wolf_bloodmoon: { en: 'Direwolf · Bloodmoon', ja: '荒狼・血月' },
  trail_gold_spark: { en: 'Platinum Blade Trail', ja: '白金剣気トレイル' },
  trail_violet_arc: { en: 'Violet Arc Afterimage', ja: '紫電残影トレイル' },
  plate_vanguard_amber: { en: 'Vanguard Amber Nameplate', ja: '先駆金珀ネームプレート' },
};

export const SKIN_EXTRA_LOCALES: Record<string, LocalizedPair> = {
  skin_honor_vanguard: { en: 'Mountain Gate Torch Paint', ja: '山門伝火記念塗装' },
  skin_honor_primordial: { en: 'Primordial Xuantie Radiance', ja: '原初玄鉄・鎏金塗装' },
  skin_honor_grandmaster: { en: 'Grandmaster S+ Gilded Paint', ja: '宗師S+鎏金塗装' },
};

export const HONOR_LOCALES: Record<string, { en: [string, string]; ja: [string, string] }> = {
  honor_normal_clear: { en: ['Mountain Gate Torch Paint', 'Clear Act 4 Campaign'], ja: ['山門伝火記念塗装', '本編第4幕クリア'] },
  honor_risk6_true: { en: ['Primordial Xuantie Radiance', 'Defeat Tianshu · Primordial Xuantie at Risk 6'], ja: ['原初玄鉄輝光塗装', 'Risk 6で天枢・原初玄鉄を撃破'] },
  honor_rush_splus: { en: ['Grandmaster S+ Gilded Paint', 'Achieve S+ Rank in Boss Rush'], ja: ['宗師S+鎏金塗装', 'Boss RushでS+評価獲得'] },
};

// ---- Helper Resolvers ----

export function locMech(
  id: MechId,
  zhDef: { name: string; role: string; desc: string; quote: string },
  loc: Locale = getLocale(),
): MechLocaleEntry {
  if (loc === 'zh') return { name: zhDef.name, role: zhDef.role, desc: zhDef.desc, quote: zhDef.quote };
  return MECH_LOCALES[id]?.[loc] ?? { name: zhDef.name, role: zhDef.role, desc: zhDef.desc, quote: zhDef.quote };
}

export function locMechName(id: MechId, fallbackName: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallbackName;
  return MECH_LOCALES[id]?.[loc]?.name ?? fallbackName;
}

export function locMapName(id: 'dojo' | 'deepsea' | 'cyber' | 'lava', fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return MAP_LOCALES[id]?.[loc] ?? fallback;
}

export function locBossName(id: string, fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return BOSS_LOCALES[id]?.[loc]?.[0] ?? fallback;
}

export function locBossTitle(id: string, fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return BOSS_LOCALES[id]?.[loc]?.[1] ?? fallback;
}

export function locBossCallout(id: string, fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return BOSS_LOCALES[id]?.[loc]?.[2] ?? fallback;
}

export function locCoreName(id: string, fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return CORE_LOCALES[id]?.[loc] ?? fallback;
}

export function locCardName(id: string, fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return CARD_LOCALES[id]?.[loc] ?? fallback;
}

export function locRelic(id: string, fallbackName: string, fallbackDesc: string, loc: Locale = getLocale()): { name: string; desc: string } {
  if (loc === 'zh') return { name: fallbackName, desc: fallbackDesc };
  const pair = RELIC_LOCALES[id]?.[loc];
  return pair ? { name: pair[0], desc: pair[1] } : { name: fallbackName, desc: fallbackDesc };
}

export function locEvent<T extends { id: string; title: string; desc: string; options: readonly { label: string }[] }>(
  ev: T,
  loc: Locale = getLocale(),
): { title: string; desc: string; optLabels: [string, string] } {
  if (loc === 'zh') {
    return { title: ev.title, desc: ev.desc, optLabels: [ev.options[0]?.label ?? '', ev.options[1]?.label ?? ''] };
  }
  const hit = EVENT_LOCALES[ev.id]?.[loc];
  if (!hit) {
    return { title: ev.title, desc: ev.desc, optLabels: [ev.options[0]?.label ?? '', ev.options[1]?.label ?? ''] };
  }
  return { title: hit.title, desc: hit.desc, optLabels: hit.options };
}

export function locDialogueLines(
  bossId: string,
  fallback: readonly DialoguePair[],
  loc: Locale = getLocale(),
): readonly DialoguePair[] {
  if (loc === 'zh') return fallback;
  return DIALOGUE_LOCALES[bossId]?.[loc] ?? fallback;
}

export function locMechArchive(
  mech: MechId,
  fallback: MechArchiveLocaleEntry,
  loc: Locale = getLocale(),
): MechArchiveLocaleEntry {
  if (loc === 'zh') return fallback;
  return MECH_ARCHIVE_LOCALES[mech]?.[loc] ?? fallback;
}

export function locTalent(id: string, fallbackName: string, fallbackDesc: string, loc: Locale = getLocale()): { name: string; desc: string } {
  if (loc === 'zh') return { name: fallbackName, desc: fallbackDesc };
  const hit = TALENT_LOCALES[id]?.[loc];
  return hit ? { name: hit[0], desc: hit[1] } : { name: fallbackName, desc: fallbackDesc };
}

export function locArmoryItem(id: string, fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return ARMORY_ITEM_LOCALES[id]?.[loc] ?? SKIN_EXTRA_LOCALES[id]?.[loc] ?? fallback;
}

export function locMilestoneReq(mech: MechId, fallback: string, loc: Locale = getLocale()): string {
  if (loc === 'zh') return fallback;
  return MILESTONE_REQ_LOCALES[mech]?.[loc] ?? fallback;
}

export function locHonor(id: string, fallbackName: string, fallbackReq: string, loc: Locale = getLocale()): { name: string; req: string } {
  if (loc === 'zh') return { name: fallbackName, req: fallbackReq };
  const hit = HONOR_LOCALES[id]?.[loc];
  return hit ? { name: hit[0], req: hit[1] } : { name: fallbackName, req: fallbackReq };
}
