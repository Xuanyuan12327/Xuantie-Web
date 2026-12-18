/**
 * SelectScreen：选机页（机甲列表 + 检视面板）与难度选择卡。
 * #screen-select 自身为半透明玻璃，MenuBackdrop 3D 舞台保持可见。
 */
import { MECHS, DIFFS, MECH_ORDER, type MechDef, type MechId } from '../../config';
import { CORE_ORDER, TACTICAL_CORES, type CoreId } from '../../sim/TacticalCores';
import { publicUrl } from '../../assetUrl';
import { $, esc, toggleCls } from '../core/dom';
import { statRow } from '../components/StatBar';
import { icon, mechSkillIcon } from '../icons';
import type { SelectHeader } from '../../ui';

export interface SelectCallbacks {
  onSelectCard(idx: number): void;
  onSelectHover(idx: number): void;
  onDiffCard(idx: number): void;
  onSelectCore?(core: Exclude<CoreId, 'none'>): void;
}

const STAT_KEYS = ['atk', 'def', 'spd', 'range'] as const;
const SKILL_SLOTS = ['q', 'e', 'r'] as const;

export class SelectScreen {
  private readonly cards: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly diff: HTMLElement;
  private readonly stepEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private cardsBuilt = false;
  private diffBuilt = false;
  private detailMech: MechId | null = null;
  private selectedCore: Exclude<CoreId, 'none'> = 'striker';

  constructor(private readonly cb: SelectCallbacks) {
    this.cards = $('mech-cards');
    this.detail = $('mech-detail');
    this.diff = $('diff-cards');
    this.stepEl = $('select-step');
    this.titleEl = $('select-title');
    this.subEl = $('select-sub');
    this.detail.addEventListener('scroll', () => this.updateDetailOverflow(), { passive: true });
    window.addEventListener('resize', () => this.updateDetailOverflow());
  }

  /** v2.3.0: 检视面板内容溢出时才显示滚动提示条，滚到底自动隐藏。 */
  private updateDetailOverflow(): void {
    const el = this.detail;
    if (el.classList.contains('hidden')) return;
    const over = el.scrollHeight - el.clientHeight > 6;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 6;
    toggleCls(el, 'has-overflow', over);
    toggleCls(el, 'at-bottom', !over || atBottom);
  }

  renderHeader(h: SelectHeader): void {
    this.stepEl.textContent = `STEP ${String(h.cur).padStart(2, '0')} / ${String(h.total).padStart(2, '0')}`;
    this.titleEl.textContent = h.title;
    this.subEl.textContent = h.sub;
  }

  renderMechSelect(selectedIdx: number, detailMech: MechId, showCards: boolean, selectedCore: Exclude<CoreId, 'none'> = this.selectedCore): void {
    this.selectedCore = selectedCore;
    toggleCls(this.cards, 'hidden', !showCards);
    toggleCls(this.detail, 'hidden', !showCards);
    toggleCls(this.diff, 'hidden', true);
    if (!showCards) return;
    if (!this.cardsBuilt) {
      this.cardsBuilt = true;
      this.cards.innerHTML = MECH_ORDER.map((id, i) => this.cardHtml(id, i === selectedIdx, i)).join('');
      for (const el of Array.from(this.cards.querySelectorAll<HTMLElement>('.mech-card'))) {
        const idx = Number(el.dataset.idx);
        el.addEventListener('click', () => this.cb.onSelectCard(idx));
        el.addEventListener('mouseenter', () => this.cb.onSelectHover(idx));
      }
    } else {
      for (const el of Array.from(this.cards.querySelectorAll<HTMLElement>('.mech-card'))) {
        toggleCls(el, 'sel', Number(el.dataset.idx) === selectedIdx);
      }
    }
    if (this.detailMech !== detailMech) {
      this.detailMech = detailMech;
      this.detail.innerHTML = this.detailHtml(detailMech);
      this.detail.style.setProperty('--mc', MECHS[detailMech].ui);
      this.detail.style.setProperty('--mc-2', MECHS[detailMech].ui2);
      for (const btn of Array.from(this.detail.querySelectorAll<HTMLButtonElement>('.md-core-btn'))) {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.core as Exclude<CoreId, 'none'>;
          if (!cid) return;
          this.selectedCore = cid;
          this.syncCoreSelection();
          this.cb.onSelectCore?.(cid);
        });
      }
      this.detail.scrollTop = 0;
      this.updateDetailOverflow();
      requestAnimationFrame(() => this.updateDetailOverflow());
    } else {
      this.syncCoreSelection();
    }
  }

  private syncCoreSelection(): void {
    for (const btn of Array.from(this.detail.querySelectorAll<HTMLElement>('.md-core-btn'))) {
      toggleCls(btn, 'sel', btn.dataset.core === this.selectedCore);
    }
  }

  renderDifficulty(selected: number): void {
    toggleCls(this.cards, 'hidden', true);
    toggleCls(this.detail, 'hidden', true);
    toggleCls(this.diff, 'hidden', false);
    if (!this.diffBuilt) {
      this.diffBuilt = true;
      this.diff.innerHTML = DIFFS.map((d, i) =>
        `<button type="button" class="diff-card${i === selected ? ' sel' : ''}" data-idx="${i}">
          <div class="dc-name">${esc(d.name)}</div>
          <div class="dc-en">${esc(d.en)}</div>
          <div class="dc-desc">${esc(d.desc)}</div>
        </button>`).join('');
      for (const el of Array.from(this.diff.querySelectorAll<HTMLElement>('.diff-card'))) {
        const idx = Number(el.dataset.idx);
        el.addEventListener('click', () => this.cb.onDiffCard(idx));
      }
    } else {
      for (const el of Array.from(this.diff.querySelectorAll<HTMLElement>('.diff-card'))) {
        toggleCls(el, 'sel', Number(el.dataset.idx) === selected);
      }
    }
  }

  private cardHtml(id: MechId, selected: boolean, idx: number): string {
    const m = MECHS[id];
    const bars = STAT_KEYS.map(k => `<i><b style="width:${m.stats[k] * 20}%"></b></i>`).join('');
    return `<button type="button" class="mech-card${selected ? ' sel' : ''}" data-idx="${idx}" data-mech="${id}" style="--mc:${m.ui};--mc-2:${m.ui2}">
      <span class="mc-portrait"><img src="${publicUrl(`/art/ui/mechs/ui_portrait_${id}.png`)}" alt="${esc(m.name)}" draggable="false"></span>
      <span class="mc-body">
        <span class="mc-title"><span class="mc-name">${esc(m.name)}</span><span class="mc-en">${esc(m.en)}</span></span>
        <span class="mc-role">${esc(m.role)}</span>
        <span class="mc-bars" aria-hidden="true">${bars}</span>
      </span>
      <span class="mc-idx">0${idx + 1}</span>
    </button>`;
  }

  private detailHtml(id: MechId): string {
    const m: MechDef = MECHS[id];
    const pi = m.passive.indexOf('：');
    const pname = pi > 0 ? m.passive.slice(0, pi) : '特性';
    const pdesc = pi > 0 ? m.passive.slice(pi + 1) : m.passive;
    const skills = m.skills.map((s, i) =>
      `<div class="md-skill">
        <div class="md-sk-ico">${icon(mechSkillIcon(id, SKILL_SLOTS[i]))}</div>
        <div class="md-sk-body">
          <div class="md-sk-head"><b>${esc(s.name)}</b><span class="md-sk-key">${esc(s.key)}</span><span class="md-sk-cd">CD ${s.cooldown}s</span></div>
          <div class="md-sk-desc">${esc(s.desc)}</div>
        </div>
      </div>`).join('');
    const basic = `<div class="md-skill">
        <div class="md-sk-ico">${icon(mechSkillIcon(id, 'basic'))}</div>
        <div class="md-sk-body">
          <div class="md-sk-head"><b>${esc(m.basic.name)}</b><span class="md-sk-key">LMB</span><span class="md-sk-cd">${m.basic.type === 'melee' ? '近战' : '远程'} · 伤害 ${m.basic.damage}</span></div>
          <div class="md-sk-desc">${esc(m.basic.desc)}</div>
        </div>
      </div>`;
    const stats = statRow('攻击', m.stats.atk / 5, `${m.stats.atk}/5`) +
      statRow('防御', m.stats.def / 5, `${m.stats.def}/5`) +
      statRow('速度', m.stats.spd / 5, `${m.stats.spd}/5`) +
      statRow('射程', m.stats.range / 5, `${m.stats.range}/5`);
    const paints: [string, string, string][] = [
      ['主涂装', m.ui, m.ui2],
      ['逆色', m.ui2, m.ui],
      ['夜航', '#1c2438', m.ui],
      ['白垩', '#e9eef8', m.ui],
    ];
    const swatches = paints.map(([name, a, b]) =>
      `<span class="md-sw" style="--sw:${a};--sw2:${b}"><i></i><span>${name}</span></span>`).join('');
    return `<div class="md-head">
        <div class="md-portrait"><img src="${publicUrl(`/art/ui/mechs/ui_portrait_${id}.png`)}" alt="${esc(m.name)}" draggable="false"></div>
        <div class="md-titles">
          <div class="md-role">${esc(m.en)} · ${esc(m.role)}</div>
          <div class="md-name">${esc(m.name)}</div>
          <div class="md-quote">「${esc(m.quote)}」</div>
        </div>
      </div>
      <div class="md-desc">${esc(m.desc)}</div>
      <div class="md-passive"><span class="md-pill">PASSIVE</span><span><b>${esc(pname)}</b>：${esc(pdesc)}</span></div>
      <div class="md-sec-title">玄核模块 <em>TACTICAL CORE</em></div>
      <div class="md-cores">${CORE_ORDER.map((cid) => {
        const c = TACTICAL_CORES[cid];
        return `<button type="button" class="md-core-btn${cid === this.selectedCore ? ' sel' : ''}" data-core="${cid}" style="--core-c:${c.color}" title="${esc(c.desc)}">
          <span class="mc-core-top"><b>${esc(c.name)}</b><em>${esc(c.tag)}</em></span>
          <span class="mc-core-sub">${esc(c.shortDesc)}</span>
        </button>`;
      }).join('')}</div>
      <div class="md-sec-title">技能组 <em>SKILLS</em></div>
      <div class="md-skills">${basic}${skills}</div>
      <div class="md-sec-title">性能参数 <em>PARAMS</em></div>
      <div class="md-stats">${stats}</div>
      <div class="md-sec-title">涂装 <em>PAINT</em></div>
      <div class="md-swatches">${swatches}</div>
      <div class="md-vitals">
        <div class="md-vital"><em>HP</em><b>${m.hp}</b></div>
        <div class="md-vital"><em>SPD</em><b>${m.speed.toFixed(1)}</b></div>
        <div class="md-vital"><em>ATK</em><b>${m.basic.damage}</b></div>
        <div class="md-vital"><em>ROLE</em><b>${esc(m.role)}</b></div>
      </div>
      <div class="md-scroll-hint" aria-hidden="true">向下滚动 · 查看性能参数与涂装 ↓</div>`;
  }
}
