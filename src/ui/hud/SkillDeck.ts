/**
 * SkillDeck：底部技能栏（普攻 / 冲刺 / Q / E / R / 超载）。
 * 技能图标全部来自 icons.ts 的内联 SVG（currentColor），不再引用 ui_icon_*.png。
 */
import { MECHS, type MechId } from '../../config';
import { t } from '../../i18n';
import type { InputDeviceMode, KeyMap } from '../../input';
import { glyphForAction } from '../components/KeyCap';
import { $, setStyle, toggleCls } from '../core/dom';
import { SkillSlot } from '../components/SkillSlot';
import { icon, mechSkillIcon } from '../icons';
import { MECH_COLORS } from './PlayerHud';
import { dashSlotView, odSlotView, skillSlotView } from './HudViewModel';
import type { HudData } from '../../ui';

const SKILL_ACTS = ['skillQ', 'skillE', 'skillR'] as const;
const SKILL_SLOTS = ['q', 'e', 'r'] as const;

export class SkillDeck {
  private readonly bar: HTMLElement;
  private readonly basic: SkillSlot;
  private readonly dash: SkillSlot;
  private readonly skills: SkillSlot[];
  private readonly od: SkillSlot;
  private mech: MechId = 'blade';
  private prevReady = { skills: [false, false, false], dash: false, od: false, init: false };

  constructor() {
    this.bar = $('skill-bar');
    const find = (slot: string): SkillSlot => {
      const el = this.bar.querySelector<HTMLElement>(`.skill-slot[data-slot="${slot}"]`);
      if (!el) throw new Error(`missing skill slot ${slot}`);
      return new SkillSlot(el);
    };
    this.basic = find('basic');
    this.dash = find('dash');
    this.skills = [find('0'), find('1'), find('2')];
    this.od = find('od');
  }

  /** 切换机甲：刷新三色、技能图标、技能名与键帽 */
  setMechs(mech: MechId, km: KeyMap): void {
    this.mech = mech;
    const [c1, c2] = MECH_COLORS[mech];
    const def = MECHS[mech];
    setStyle(this.bar, '--mc', c1);
    setStyle(this.bar, '--mc-2', c2);
    this.basic.setIcon(icon(mechSkillIcon(mech, 'basic')));
    this.basic.setName(def.basic.name);
    this.dash.setIcon(icon('dash'));
    this.dash.setName(t('hud.dash'));
    for (let i = 0; i < 3; i++) {
      this.skills[i].setIcon(icon(mechSkillIcon(mech, SKILL_SLOTS[i])));
      this.skills[i].setName(def.skills[i]?.name ?? '');
    }
    this.od.setIcon(icon('overdrive'));
    this.od.setName(t('hud.overdrive'));
    this.prevReady = { skills: [false, false, false], dash: false, od: false, init: false };
    this.refreshKeys(km);
  }

  /** 键位或输入设备变更后刷新全部槽位键帽（不改图标） */
  refreshKeys(km: KeyMap, device: InputDeviceMode = 'kbm'): void {
    this.basic.setKey(device === 'kbm' ? 'LMB' : device === 'ps' ? 'R2' : 'RT');
    this.dash.setKey(glyphForAction('dash', km, device));
    for (let i = 0; i < 3; i++) this.skills[i].setKey(glyphForAction(SKILL_ACTS[i], km, device));
    this.od.setKey(glyphForAction('overdrive', km, device));
  }

  update(h: HudData, _km: KeyMap): void {
    toggleCls(this.bar, 'broken', h.ownBroken);

    const wasInit = this.prevReady.init;

    // 普攻（远程弹匣与过热散热进度）
    const maxAmmo = h.p1MaxAmmo ?? 0;
    if (maxAmmo > 0) {
      const oh = h.p1Overheat ?? 0;
      const ohMax = Math.max(0.1, h.p1OverheatMax ?? 1.25);
      if (oh > 0) {
        this.basic.setCooldown((oh / ohMax) * 100, oh.toFixed(1));
        this.basic.flag('busy', true);
        this.basic.flag('locked', true);
      } else {
        const cur = Math.max(0, Math.floor(h.p1Ammo ?? maxAmmo));
        this.basic.setCooldown(0, cur < maxAmmo ? `${cur}/${maxAmmo}` : '');
        this.basic.flag('busy', false);
        this.basic.flag('locked', false);
      }
    } else {
      this.basic.setCooldown(0, '');
      this.basic.flag('busy', false);
      this.basic.flag('locked', false);
    }

    // Q / E / R
    const defs = MECHS[h.p1Mech].skills;
    for (let i = 0; i < 3; i++) {
      const sv = skillSlotView(h.p1Skills[i] ?? 0, defs[i]?.cooldown ?? 1, h.ownBroken);
      const slot = this.skills[i];
      slot.setCooldown(sv.cdPct, sv.cdLabel);
      slot.flag('ready', sv.ready);
      slot.flag('busy', sv.busy);
      slot.flag('locked', sv.locked);
      if (wasInit && sv.ready && !this.prevReady.skills[i]) slot.pulseReady();
      this.prevReady.skills[i] = sv.ready;
    }

    // 冲刺
    const dv = dashSlotView(h.p1DashCd, false);
    this.dash.setCooldown(dv.cdPct, dv.cdLabel);
    this.dash.flag('ready', dv.ready);
    this.dash.flag('busy', dv.busy);
    this.dash.flag('locked', false);
    if (wasInit && dv.ready && !this.prevReady.dash) this.dash.pulseReady();
    this.prevReady.dash = dv.ready;

    // 超载
    const ov = odSlotView(h.ownOd, h.ownOdT, h.ownOdUsed);
    this.od.setCooldown(ov.cdPct, ov.cdLabel);
    this.od.setCharge(ov.chargePct);
    this.od.flag('ready', ov.ready);
    this.od.flag('od-run', ov.active);
    this.od.flag('used', ov.usedUp);
    this.od.flag('busy', ov.busy);
    if (wasInit && ov.ready && !this.prevReady.od) this.od.pulseReady();
    this.prevReady.od = ov.ready;
    this.prevReady.init = true;
  }
}
