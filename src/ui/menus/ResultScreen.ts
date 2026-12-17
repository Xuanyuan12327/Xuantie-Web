/**
 * ResultScreen：VS 开场卡（#vs-card）与结算页渲染。
 * 结算首屏只呈现：胜负标题 + ≤3 条高光 + 奖励 + 主操作；完整数据表与伤害曲线默认折叠在 <details> 内。
 */
import { MECHS, MAPS, type MapId, type MechId } from '../../config';
import { $, clamp, esc, setStyle, setText, toggleCls } from '../core/dom';
import { MECH_COLORS } from '../hud/PlayerHud';
import type { ResultView } from '../../ui';

export class ResultScreen {
  private readonly kickerEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private readonly badgesEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly rewardsEl: HTMLElement;
  private readonly detailsEl: HTMLDetailsElement;
  private readonly statsEl: HTMLElement;
  private readonly curveEl: HTMLElement;
  private readonly gradeEl: HTMLElement;
  private readonly vsCard: HTMLElement;

  constructor() {
    this.kickerEl = $('result-kicker');
    this.titleEl = $('result-title');
    this.subEl = $('result-sub');
    this.badgesEl = $('result-badges');
    this.scoreEl = $('result-score');
    this.rewardsEl = $('result-rewards');
    this.detailsEl = $('result-details') as HTMLDetailsElement;
    this.statsEl = $('result-stats');
    this.curveEl = $('result-curve');
    this.gradeEl = $('result-grade');
    this.vsCard = $('vs-card');
  }

  // ================= VS card =================
  showVs(p1: MechId, p2: MechId, mapId: MapId, p2Tag: string, bestOf = 3): void {
    const a = MECHS[p1];
    const b = MECHS[p2];
    setText($('vs-p1'), a.name);
    setText($('vs-p1-role'), `${a.en} · ${a.role}`);
    setText($('vs-p2'), b.name);
    setText($('vs-p2-role'), `${b.en} · ${b.role}`);
    setText($('vs-p2-tag'), p2Tag);
    setText($('vs-map'), `${MAPS[mapId].name} · ${MAPS[mapId].en}`);
    setText($('vs-format'), bestOf > 1 ? `BO${bestOf} · ${bestOf === 5 ? '五局三胜' : '三局两胜'} · 先取 ${(bestOf + 1) >> 1} 胜` : '单回合决胜');
    const card = this.vsCard;
    setStyle(card, '--p1c', MECH_COLORS[p1][0]);
    setStyle(card, '--p1c2', MECH_COLORS[p1][1]);
    setStyle(card, '--p2c', MECH_COLORS[p2][0]);
    setStyle(card, '--p2c2', MECH_COLORS[p2][1]);
    toggleCls(card, 'hidden', false);
    card.style.animation = 'none';
    void card.offsetWidth;
    card.style.animation = '';
  }

  hideVs(): void {
    toggleCls(this.vsCard, 'hidden', true);
  }

  // ================= result screen =================
  render(v: ResultView): void {
    setText(this.kickerEl, v.kicker);
    setText(this.titleEl, v.title);
    toggleCls(this.titleEl, 'lose', v.lose);
    setText(this.subEl, v.sub);

    // 对局评级徽章（S/A/B/C）：与分享卡同一公式
    const gradeEl = this.gradeEl;
    if (v.grade) {
      toggleCls(gradeEl, 'hidden', false);
      gradeEl.className = `result-grade g-${v.grade}${v.lose ? ' lose' : ''}`;
      gradeEl.innerHTML = `<span class="rg-tag">GRADE</span><b>${esc(v.grade)}</b>`;
      gradeEl.setAttribute('role', 'img');
      gradeEl.setAttribute('aria-label', `对局评级 ${v.grade}`);
      gradeEl.style.animation = 'none';
      void gradeEl.offsetWidth;
      gradeEl.style.animation = '';
    } else {
      toggleCls(gradeEl, 'hidden', true);
      gradeEl.innerHTML = '';
      gradeEl.removeAttribute('aria-label');
    }

    // 高光统计：优先我方领先项（p1Hi），最多 3 条
    const hi = v.rows.filter(r => r.p1Hi);
    const picks = (hi.length ? hi : v.rows).slice(0, 3);
    this.badgesEl.innerHTML = picks.map(r =>
      `<span class="rh-item"><span class="rh-k">${esc(r.label)}</span><b class="rh-v">${esc(r.p1)}</b></span>`).join('');

    this.renderScore(v);
    this.renderRewards(v.rewardLines);
    this.renderStats(v);
    this.renderCurve(v);
    // 首屏折叠明细
    this.detailsEl.open = false;
  }

  private renderScore(v: ResultView): void {
    const el = this.scoreEl;
    if (v.score && v.score.bestOf > 1) {
      const sc = v.score;
      toggleCls(el, 'hidden', false);
      el.style.setProperty('--p1c', v.p1Color);
      el.style.setProperty('--p2c', v.p2Color);
      const pipsHtml = (n: number, cls: string): string => {
        let s = '';
        for (let i = 0; i < sc.need; i++) s += `<i class="rsc-pip${i < n ? ' won' : ''}"></i>`;
        return `<span class="rsc-pips ${cls}">${s}</span>`;
      };
      const rounds = sc.rounds.map((r, i) =>
        `<span class="rsc-round ${r.who === 0 ? 'p1' : r.who === 1 ? 'p2' : 'dr'}"><b>R${i + 1}</b>${esc(r.tag)}</span>`).join('');
      el.innerHTML =
        `<div class="rsc-side p1">${pipsHtml(sc.p1, 'p1')}<b class="rsc-num">${sc.p1}</b></div>` +
        `<div class="rsc-mid"><span class="rsc-bo">BO${sc.bestOf}</span><span class="rsc-colon">:</span></div>` +
        `<div class="rsc-side p2"><b class="rsc-num">${sc.p2}</b>${pipsHtml(sc.p2, 'p2')}</div>` +
        `<div class="rsc-rounds">${rounds}</div>`;
    } else {
      toggleCls(el, 'hidden', true);
      el.innerHTML = '';
    }
  }

  private renderRewards(lines?: string[]): void {
    const el = this.rewardsEl;
    if (lines && lines.length) {
      toggleCls(el, 'hidden', false);
      el.innerHTML = lines.map(l => `<span class="rr-item">${esc(l)}</span>`).join('');
    } else {
      toggleCls(el, 'hidden', true);
      el.innerHTML = '';
    }
  }

  private renderStats(v: ResultView): void {
    const box = this.statsEl;
    box.style.setProperty('--p1c', v.p1Color);
    box.style.setProperty('--p2c', v.p2Color);
    box.innerHTML =
      `<div class="rs-head"><span class="rs-side p1">${esc(v.p1Name)}</span><span class="rs-mid">VS</span><span class="rs-side p2">${esc(v.p2Name)}</span></div>` +
      v.rows.map(r =>
        `<div class="rs-row"><b class="rs-v p1${r.p1Hi ? ' hi' : ''}">${esc(r.p1)}</b><span class="rs-k">${esc(r.label)}</span><b class="rs-v p2${r.p2Hi ? ' hi' : ''}">${esc(r.p2)}</b></div>`).join('');
  }

  private renderCurve(v: ResultView): void {
    const el = this.curveEl;
    el.style.setProperty('--p1c', v.p1Color);
    el.style.setProperty('--p2c', v.p2Color);
    if (v.curve && v.curve[0].length >= 2) {
      toggleCls(el, 'hidden', false);
      el.innerHTML = this.curveSvg(v.curve, v.p1Name, v.p2Name);
    } else {
      toggleCls(el, 'hidden', true);
      el.innerHTML = '';
    }
  }

  private curveSvg(curve: [number[], number[]], p1Name: string, p2Name: string): string {
    const W = 240, H = 58, padX = 3, padY = 5;
    const maxV = Math.max(1, ...curve[0], ...curve[1]);
    const line = (arr: number[]): string => arr.map((val, i) => {
      const x = padX + (i / Math.max(1, arr.length - 1)) * (W - padX * 2);
      const y = H - padY - (clamp(val / maxV, 0, 1)) * (H - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <line class="rc-mid" x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" vector-effect="non-scaling-stroke" />
        <polyline class="rc-line p1" points="${line(curve[0])}" vector-effect="non-scaling-stroke" />
        <polyline class="rc-line p2" points="${line(curve[1])}" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="rc-legend"><span class="p1"><i></i>${esc(p1Name)} 累计伤害</span><span class="rc-max">峰值 ${maxV}</span><span class="p2">${esc(p2Name)} 累计伤害<i></i></span></div>`;
  }
}
