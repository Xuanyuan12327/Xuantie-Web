/**
 * CareerScreen：角斗士档案 / 每日与每周任务 / 赛季通行证 / 外观收藏。
 * 四个页签（.rec-tab[data-ctab]）对应 .career-pane[data-cpane]。
 */
import { MECHS, MECH_ORDER, type MechId } from '../../config';
import {
  meta, TITLES, AVATARS, PLATES, SEASON_NAME, SEASON_TIERS, rewardLabel, levelInfo, allTasks, PREMIUM_PASS_ENABLED,
} from '../../meta/Store';
import { TRIALS } from '../../training/Training';
import { $, $$, esc, pct, toggleCls } from '../core/dom';
import { armConfirm } from '../components/Button';
import { Tabs } from '../components/Tabs';
import { showToast } from '../components/Toast';

export interface CareerCallbacks {
  onBackToTitle(): void;
  /** 档案变化后刷新标题页档案卡 */
  onProfileChanged(): void;
}

type CareerTab = 'overview' | 'tasks' | 'season' | 'cosmetics';

export class CareerScreen {
  private readonly tabs: Tabs<CareerTab>;
  private readonly panes: HTMLElement[];
  private readonly seasonNameEl: HTMLElement;
  private readonly subEl: HTMLElement;

  constructor(private readonly cb: CareerCallbacks) {
    this.seasonNameEl = $('career-season-name');
    this.subEl = $('career-sub');
    const root = $('screen-career').querySelector<HTMLElement>('.rec-tabs');
    if (!root) throw new Error('missing career tabs');
    this.panes = $$<HTMLElement>('.career-pane', $('screen-career'));
    this.tabs = new Tabs<CareerTab>(root, 'data-ctab', 'overview', (v) => this.showPane(v));
    this.showPane('overview');
    this.bind();
  }

  private showPane(tab: CareerTab): void {
    for (const p of this.panes) toggleCls(p, 'hidden', p.dataset.cpane !== tab);
  }

  private bind(): void {
    $('career-back').addEventListener('click', () => this.cb.onBackToTitle());

    const idEl = $('career-id');
    idEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('#career-name-save');
      if (!btn) return;
      this.saveName();
    });
    idEl.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' && (e.target as HTMLElement).id === 'career-name-in') {
        this.saveName();
      }
    });

    $('career-tasks').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-task-claim]');
      if (!btn) return;
      const id = btn.dataset.taskClaim ?? '';
      const rw = meta.claimTask(id);
      if (rw) {
        showToast(`已领取：+${rw.xp} XP · +${rw.coins} 币 · +${rw.season} 赛季`);
        meta.refreshTitles();
        this.afterChange();
      }
    });

    $('season-track').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-claim-tier]');
      if (!btn) return;
      const tier = Number(btn.dataset.claimTier);
      const track = btn.dataset.claimTrack === 'premium' ? 'premium' : 'free';
      const res = meta.claimSeason(tier, track);
      if ('error' in res) { showToast(res.error); return; }
      showToast(`已领取：${rewardLabel(res.reward.kind, res.reward.value)}`);
      this.afterChange();
    });

    const premBtnEl = $('career-premium');
    premBtnEl.style.display = PREMIUM_PASS_ENABLED ? '' : 'none';
    premBtnEl.addEventListener('click', () => {
      if (!PREMIUM_PASS_ENABLED) return;
      if (meta.p.premium) { showToast('高级轨道已解锁'); return; }
      const btn = $<HTMLButtonElement>('career-premium');
      armConfirm(btn, '再点确认解锁（本地演示）', () => {
        meta.setPremium(true);
        showToast('高级轨道已解锁（本机）');
        this.afterChange();
      });
    });

    $('career-cos').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cos-kind]');
      if (!btn || btn.disabled) return;
      const kind = btn.dataset.cosKind as 'title' | 'avatar' | 'plate';
      const id = btn.dataset.cosId ?? '';
      if (meta.equip(kind, id)) {
        showToast('已装备');
        this.afterChange();
      }
    });

    $('career-rename').addEventListener('click', () => {
      this.tabs.select('overview', true);
      const inp = document.getElementById('career-name-in') as HTMLInputElement | null;
      if (inp) window.setTimeout(() => { inp.focus(); inp.select(); }, 0);
    });

    $('career-reset').addEventListener('click', () => {
      const btn = $<HTMLButtonElement>('career-reset');
      armConfirm(btn, '再点确认重置档案', () => {
        meta.resetAll();
        showToast('档案已重置');
        this.afterChange();
      });
    });
  }

  private saveName(): void {
    const inp = document.getElementById('career-name-in') as HTMLInputElement | null;
    if (!inp) return;
    const name = inp.value.trim().slice(0, 12);
    if (!name) { showToast('名称不能为空'); return; }
    meta.setName(name);
    showToast('名称已更新');
    this.afterChange();
  }

  private afterChange(): void {
    this.render();
    this.cb.onProfileChanged();
  }

  render(): void {
    const p = meta.p;
    const lv = meta.level;
    const sea = meta.season;
    this.seasonNameEl.textContent = SEASON_NAME;
    const title = TITLES.find(t => t.id === p.equip.title)?.name ?? '角斗士';
    const av = AVATARS.find(a => a.id === p.equip.avatar)?.name ?? '玄铁核心';
    const plateCol = PLATES.find(x => x.id === p.equip.plate)?.color ?? '#9fb3da';
    const t = p.totals;
    const codex = meta.getCodexProgress();
    this.subEl.textContent = `LV.${lv.level} · ${title} · 合金币 ${p.coins} · 七机图鉴 ${codex.pct}% · 综合胜率 ${t.games ? pct(t.wins / t.games) : '—'}`;

    const stat = (k: string, v: string): string => `<div class="cid-stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`;
    $('career-id').innerHTML =
      `<div class="cid-top">
        <span class="cid-av" style="--pl:${plateCol}">${p.equip.avatar === 'core' ? '◆' : esc(MECHS[p.equip.avatar as MechId]?.name.slice(0, 1) ?? '◆')}</span>
        <span class="cid-av-name"><input type="text" id="career-name-in" maxlength="12" value="${esc(p.name)}" aria-label="角斗士名称" /><button type="button" class="ghost-btn small" id="career-name-save">保存</button></span>
        <span class="cid-title" style="color:${plateCol}">${esc(title)}</span>
      </div>
      <div class="cid-bar"><span class="lvl">等级 LV.${lv.level}</span><div class="career-bar"><i style="width:${lv.pct.toFixed(1)}%"></i></div><span class="xp">${lv.cur} / ${lv.need} XP</span></div>
      <div class="cid-stats">
        ${stat('对局', String(t.games))}${stat('胜场', String(t.wins))}${stat('胜率', t.games ? pct(t.wins / t.games) : '—')}
        ${stat('总时长', `${Math.round(t.time / 60)} 分`)}${stat('造成伤害', String(Math.round(t.dealt)))}${stat('精准弹反', String(t.parries))}
        ${stat('最高连击', String(t.maxCombo))}${stat('地形击杀', String(t.envKills))}${stat('最佳波次', String(p.pve.bestWave))}
      </div>
      <div class="sh-next" style="margin-top:8px">头像 · ${esc(av)} · 训练试炼 ${p.trials.length}/${TRIALS.length}</div>`;

    $('career-mechs').innerHTML = MECH_ORDER.map((id) => {
      const m = p.mech[id];
      const li = levelInfo(m.xp);
      const def = MECHS[id];
      const wr = m.games ? pct(m.wins / m.games) : '—';
      return `<div class="cm-row" style="--mc:${def.ui};--mc-2:${def.ui2}">
        <b class="cm-name">${esc(def.name)}<em>${esc(def.en)}</em></b>
        <div class="cm-bar"><i style="width:${li.pct.toFixed(1)}%"></i></div>
        <span class="cm-meta">Lv.${li.level} · ${m.games} 场 · 胜率 ${wr}</span>
      </div>`;
    }).join('');

    meta.ensureTasks();
    const tasks = allTasks();
    const taskRow = (def: (typeof tasks)[number]): string => {
      const st = meta.taskState(def.id);
      const done = st.prog >= def.target;
      const prog = Math.min(st.prog, def.target);
      const rew = `+${def.reward.xp} XP · +${def.reward.coins} 币 · +${def.reward.season} 赛季`;
      const action = st.claimed
        ? '<span class="tk-claimed">已领取</span>'
        : done
          ? `<button type="button" class="primary-btn small" data-task-claim="${esc(def.id)}">领取</button>`
          : '';
      return `<div class="task-row${st.claimed ? ' claimed' : done ? ' done' : ''}">
        <div class="tk-top"><span class="tk-kind ${def.kind}">${def.kind === 'daily' ? '每日' : '每周'}</span><b>${esc(def.name)}</b><span class="tk-desc">${esc(def.desc)}</span></div>
        <div class="tk-prog"><div class="career-bar"><i style="width:${Math.round((prog / def.target) * 100)}%"></i></div><span>${prog}/${def.target}</span></div>
        <div class="tk-foot"><span class="tk-reward">${rew}</span>${action}</div>
      </div>`;
    };
    $('career-tasks').innerHTML =
      `<div class="tk-group"><div class="tk-group-title">每日任务 DAILY</div>${tasks.filter(x => x.kind === 'daily').map(taskRow).join('')}</div>` +
      `<div class="tk-group"><div class="tk-group-title">每周任务 WEEKLY</div>${tasks.filter(x => x.kind === 'weekly').map(taskRow).join('')}</div>`;

    $('season-head').innerHTML =
      `<div class="sh-row"><b>赛季等级 Lv.${sea.level} / 20</b><span>${sea.maxed ? '已达最高等级' : `${sea.cur} / ${sea.need} 赛季经验`}</span></div>
      <div class="career-bar sea"><b style="width:${sea.pct.toFixed(1)}%"></b></div>
      <div class="sh-next">${sea.nextReward ? `下一档奖励：免费 ${esc(rewardLabel(sea.nextReward.free.kind, sea.nextReward.free.value))} · 高级 ${esc(rewardLabel(sea.nextReward.premium.kind, sea.nextReward.premium.value))}` : '赛季奖励已全部解锁'}</div>`;
    const premBtn = $('career-premium');
    premBtn.textContent = p.premium ? '已解锁高级轨道' : '解锁高级轨道（本地）';
    toggleCls(premBtn, 'on', p.premium);

    $('season-track').innerHTML = SEASON_TIERS.map((row) => {
      const reached = sea.maxed || sea.level >= row.tier;
      const cell = (track: 'free' | 'premium', rw: (typeof row)['free']): string => {
        const key = `${track}:${row.tier}`;
        const claimed = p.seasonClaims.includes(key);
        const avail = reached && !claimed && (track === 'free' || p.premium);
        const cls = claimed ? 'claimed' : avail ? 'avail' : reached ? 'blocked' : 'locked';
        const label = claimed ? '已领' : !reached ? '未解锁' : track === 'premium' && !p.premium ? '需高级' : '领取';
        return `<div class="tier-cell ${track} ${cls}">
          <span class="tc-label">${esc(rewardLabel(rw.kind, rw.value))}</span>
          ${avail
            ? `<button type="button" class="ghost-btn tiny" data-claim-tier="${row.tier}" data-claim-track="${track}">${label}</button>`
            : `<span class="tc-state">${label}</span>`}
        </div>`;
      };
      return `<div class="tier-row${reached ? ' reached' : ''}">
        <span class="tier-num">${String(row.tier).padStart(2, '0')}</span>
        ${cell('free', row.free)}
        ${cell('premium', row.premium)}
      </div>`;
    }).join('');

    $('career-cos').innerHTML =
      `<div class="cos-group"><div class="cos-label">称号 TITLES</div><div class="cos-items">${TITLES.map((x) => {
        const own = p.titles.includes(x.id);
        return `<button type="button" class="cos-item ${own ? 'own' : 'lock'}${p.equip.title === x.id ? ' on' : ''}" data-cos-kind="title" data-cos-id="${esc(x.id)}"${own ? '' : ' disabled'}>${esc(x.name)}</button>`;
      }).join('')}</div></div>` +
      `<div class="cos-group"><div class="cos-label">头像 AVATARS</div><div class="cos-items">${AVATARS.map((x) => {
        const own = p.avatars.includes(x.id);
        return `<button type="button" class="cos-item ${own ? 'own' : 'lock'}${p.equip.avatar === x.id ? ' on' : ''}" data-cos-kind="avatar" data-cos-id="${esc(x.id)}"${own ? '' : ' disabled'}>${esc(x.name)}</button>`;
      }).join('')}</div></div>` +
      `<div class="cos-group"><div class="cos-label">铭牌 PLATES</div><div class="cos-items">${PLATES.map((x) => {
        const own = p.plates.includes(x.id);
        return `<button type="button" class="cos-item ${own ? 'own' : 'lock'}${p.equip.plate === x.id ? ' on' : ''}" data-cos-kind="plate" data-cos-id="${esc(x.id)}" style="--sw:${x.color}"${own ? '' : ' disabled'}><i class="cos-sw"></i>${esc(x.name)}</button>`;
      }).join('')}</div></div>`;

    $('career-trials').innerHTML = TRIALS.map((tr) => {
      const done = p.trials.includes(tr.id);
      return `<span class="ct-item${done ? ' done' : ''}" title="${esc(tr.desc)}">${done ? '✔' : '·'} ${esc(MECHS[tr.mech].name)} · ${esc(tr.name)}</span>`;
    }).join('');
  }
}
