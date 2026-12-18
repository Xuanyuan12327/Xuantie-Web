/**
 * RecordsScreen：战绩档案（对局历史 / 数据面板 / 回放）。
 * 统一列表行与仪表盘栅格；导出 / 导入 / 清空 / 重置统计 / 回放删除均在此绑定。
 */
import { MECHS, MAPS, type MechId } from '../../config';
import { meta, MetaStore } from '../../meta/Store';
import { listReplays, listReplayEntries, deleteReplay, replaySizeKB, isLegacyV1, isLegacyV2 } from '../../meta/Replays';
import { getAnalyticsSummary, getAnalyticsEvents, resetAnalytics } from '../../sim/Analytics';
import { $, $$, esc, fmtDate, pct, toggleCls } from '../core/dom';
import { armConfirm } from '../components/Button';
import { showToast } from '../components/Toast';

export interface RecordsCallbacks {
  onBackToTitle(): void;
  onReplayPlay(id: string): void;
}

type RecordsTab = 'history' | 'stats' | 'replays';

function isWin(r: { mode: string; winner: number; wins: [number, number] }): boolean {
  if (r.mode === 'pve') return r.wins[1] > 0;
  return r.winner === 0;
}

export class RecordsScreen {
  private readonly tabBtns: HTMLButtonElement[];
  private readonly historyPane: HTMLElement;
  private readonly statsPane: HTMLElement;
  private readonly replaysPane: HTMLElement;
  private readonly formatEl: HTMLElement;

  constructor(private readonly cb: RecordsCallbacks) {
    this.tabBtns = $$<HTMLButtonElement>('.rec-tab[data-rtab]');
    this.historyPane = $('rec-history');
    this.statsPane = $('rec-stats');
    this.replaysPane = $('rec-replays');
    this.formatEl = $('records-format');
    this.bind();
  }

  private bind(): void {
    for (const t of this.tabBtns) {
      t.addEventListener('click', () => this.render((t.dataset.rtab as RecordsTab) ?? 'history'));
    }
    $('records-back').addEventListener('click', () => this.cb.onBackToTitle());

    $('history-export').addEventListener('click', () => {
      const json = meta.exportHistory();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vanta_history_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      $('history-note').textContent = `已导出 ${meta.getHistory().length} 条战绩`;
    });

    $('history-import').addEventListener('click', () => $<HTMLInputElement>('history-file').click());
    $<HTMLInputElement>('history-file').addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const added = meta.importHistory(String(reader.result ?? ''));
          $('history-note').textContent = `已导入 ${added} 条新战绩（自动去重合并）`;
        } catch (err) {
          $('history-note').textContent = `导入失败：${err instanceof Error ? err.message : '格式错误'}`;
        }
        input.value = '';
        this.render('history');
      };
      reader.onerror = () => {
        $('history-note').textContent = '导入失败：无法读取文件';
        input.value = '';
      };
      reader.readAsText(file);
    });

    $('history-clear').addEventListener('click', () => {
      const btn = $<HTMLButtonElement>('history-clear');
      armConfirm(btn, '再点一次确认清空', () => {
        meta.clearHistory();
        $('history-note').textContent = '已清空对局历史';
        this.render('history');
      });
    });

    $('analytics-reset').addEventListener('click', () => {
      const btn = $<HTMLButtonElement>('analytics-reset');
      armConfirm(btn, '再点一次确认重置', () => {
        resetAnalytics();
        showToast('统计数据已重置');
        this.render('stats');
      });
    });

    $('replay-list').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const play = t.closest<HTMLButtonElement>('[data-rp-play]');
      if (play) { this.cb.onReplayPlay(play.dataset.rpPlay ?? ''); return; }
      const del = t.closest<HTMLButtonElement>('[data-rp-del]');
      if (del) {
        const id = del.dataset.rpDel ?? '';
        if (del.dataset.armed === '1') {
          deleteReplay(id);
          showToast('已删除回放');
          this.render('replays');
        } else {
          del.dataset.armed = '1';
          del.textContent = '再点确认';
          window.setTimeout(() => {
            if (del.isConnected) { del.dataset.armed = ''; del.textContent = '删除'; }
          }, 3000);
        }
      }
    });
  }

  render(tab: RecordsTab): void {
    for (const t of this.tabBtns) toggleCls(t, 'active', t.dataset.rtab === tab);
    toggleCls(this.historyPane, 'hidden', tab !== 'history');
    toggleCls(this.statsPane, 'hidden', tab !== 'stats');
    toggleCls(this.replaysPane, 'hidden', tab !== 'replays');
    const hist = meta.getHistory();
    this.formatEl.textContent = `对局历史 ${hist.length} 场 · 回放 ${listReplays().length} 份`;
    if (tab === 'history') this.renderHistory(hist);
    else if (tab === 'stats') this.renderStats();
    else this.renderReplays();
  }

  private renderHistory(hist: ReturnType<typeof meta.getHistory>): void {
    const recent = hist.slice(0, 12).reverse();
    const wins = hist.filter(r => isWin(r)).length;
    const trend = $('rec-trend');
    trend.innerHTML = recent.length
      ? `<div class="rt-bars">${recent.map(r => `<i class="rt-bar ${isWin(r) ? 'win' : 'loss'}" title="${esc(MetaStore.recordTitle(r))}"></i>`).join('')}</div>` +
        `<div class="rt-sum"><span><b>${hist.length}</b> 场</span><span>胜 <b>${wins}</b></span><span>胜率 <b>${hist.length ? pct(wins / hist.length) : '—'}</b></span></div>`
      : '<div class="rt-sum">还没有战绩记录，完成一局对战或破阵试炼后会显示在这里。</div>';
    const list = $('history-list');
    if (!hist.length) {
      list.innerHTML = '<div class="rec-empty">暂无对局历史</div>';
      return;
    }
    list.innerHTML = hist.map((r) => {
      const won = isWin(r);
      const a = MECHS[r.p1]?.name ?? r.p1;
      const b = MECHS[r.p2]?.name ?? r.p2;
      const score = r.mode === 'pve' ? `清空 ${r.wins[1]} 波` : `${r.wins[0]} : ${r.wins[1]}`;
      const reason = r.reason === 'time' ? '时间到' : r.reason === 'wave' ? '试炼终结' : '击倒';
      return `<div class="rec-row ${won ? 'win' : 'loss'}">
        <div class="rr-main">
          <span class="rr-tag">${esc(MetaStore.modeLabel(r.mode))}</span>
          <b class="rr-title">${esc(a)} vs ${esc(b)}</b>
          <span class="rr-score">${score}</span>
          <span class="rr-meta">${esc(MAPS[r.mapId]?.name ?? r.mapId)} · ${Math.round(r.duration)}s · ${reason} · 伤害 ${r.dealt} · 最高连击 ${r.maxCombo} · 弹反 ${r.parries} · 地形击杀 ${r.envKills}</span>
        </div>
        <span class="rr-date">${fmtDate(r.ts)}</span>
      </div>`;
    }).join('');
  }

  private renderStats(): void {
    const s = getAnalyticsSummary();
    const grid: [string, string][] = [
      ['对局数', String(s.matches)],
      ['平均回合', `${s.avgRoundSec.toFixed(1)}s`],
      ['超时率', pct(s.timeUpRatio)],
      ['弹反率', pct(s.parryRate)],
      ['取消衔接', pct(s.cancelRate)],
      ['空中命中', pct(s.airHitRatio)],
      ['地形击杀 / 局', s.matches ? (s.envKillRatio).toFixed(2) : '—'],
      ['核心占领', String(s.objCapture)],
      ['控制台击破', String(s.consoleBreak)],
      ['PvE 击杀', String(s.pveKills)],
      ['突然死亡', String(s.suddenDeath)],
      ['累计事件', String(s.totalEvents)],
    ];
    $('analytics-grid').innerHTML = grid.map(([k, val]) =>
      `<div class="an-cell"><b class="an-v">${esc(val)}</b><span class="an-k">${esc(k)}</span></div>`).join('');

    const mechRows = s.perMech.map((m) => {
      const def = MECHS[m.mech as MechId];
      const col = def?.ui ?? '#9fb3da';
      const col2 = def?.ui2 ?? '#ffffff';
      return `<div class="an-mech" style="--mc:${col};--mc-2:${col2}">` +
        `<span class="am-dot"></span>` +
        `<b class="am-name">${esc(def?.name ?? m.mech)}</b>` +
        `<span class="an-bar"><i style="width:${Math.round(Math.max(0, Math.min(1, m.rate)) * 100)}%"></i></span>` +
        `<span class="am-num">${m.picks} 场 · 胜率 ${pct(m.winRate)} · 占比 ${pct(m.rate)}</span>` +
        `</div>`;
    }).join('');
    const evs = Object.entries(getAnalyticsEvents()).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const evRows = evs.map(([k, n]) => `<span class="an-ev"><b>${n}</b><span>${esc(k)}</span></span>`).join('');
    $('analytics-list').innerHTML =
      `<div class="an-sec"><h4>机甲出场</h4>${mechRows || '<div class="rec-empty">暂无出场数据</div>'}</div>` +
      `<div class="an-sec"><h4>事件计数</h4><div class="an-evs">${evRows || '<div class="rec-empty">暂无事件</div>'}</div></div>` +
      `<div class="an-since">统计起始：${fmtDate(s.since)}（全部为本地数据）</div>`;
  }

  private renderReplays(): void {
    const list = listReplayEntries();
    const box = $('replay-list');
    if (!list.length) {
      box.innerHTML = '<div class="rec-empty">暂无回放。完成一局单人 / 联机（房主）/ 自定义规则对战后会自动保存最近 8 份回放。</div>';
      return;
    }
    box.innerHTML = list.map((e) => {
      const r = e.data;
      if (isLegacyV1(r) || isLegacyV2(r) || !e.compatible) {
        const legacy = isLegacyV1(r) || isLegacyV2(r);
        const p1 = legacy ? (r.p1 ?? '?') : (r as { p1: string }).p1;
        const p2 = legacy ? (r.p2 ?? '?') : (r as { p2: string }).p2;
        const a = MECHS[p1 as keyof typeof MECHS]?.name ?? p1;
        const b = MECHS[p2 as keyof typeof MECHS]?.name ?? p2;
        return `<div class="rec-row replay incompatible">
          <div class="rr-main">
            <span class="rr-tag">${legacy ? '旧版回放' : '不兼容'}</span>
            <b class="rr-title">${esc(a)} vs ${esc(b)}</b>
            <span class="rr-meta">${esc(e.reason ?? '与当前版本不兼容')} · ${replaySizeKB(r)} KB · ${fmtDate(e.ts)}</span>
          </div>
          <div class="rr-btns">
            <button type="button" class="primary-btn small" disabled title="${esc(e.reason ?? '')}">不可播放</button>
            <button type="button" class="ghost-btn small" data-rp-del="${esc(e.id)}">删除</button>
          </div>
        </div>`;
      }
      const a = MECHS[r.p1]?.name ?? r.p1;
      const b = MECHS[r.p2]?.name ?? r.p2;
      const w = r.winner === 0 ? a : r.winner === 1 ? b : '平局';
      const cps = r.checkpoints.length;
      return `<div class="rec-row replay">
        <div class="rr-main">
          <span class="rr-tag">${esc(MetaStore.modeLabel(r.mode))}</span>
          <b class="rr-title">${esc(a)} vs ${esc(b)}</b>
          <span class="rr-score">${r.wins[0]} : ${r.wins[1]} · ${r.winner >= 0 ? esc(w) + ' 胜' : '平局'}</span>
          <span class="rr-meta">${esc(MAPS[r.mapId]?.name ?? r.mapId)} · ${Math.round(r.duration)}s · ${r.stepCount} 步 · ${cps} 校验点 · ${replaySizeKB(r)} KB · ${fmtDate(r.ts)}</span>
        </div>
        <div class="rr-btns">
          <button type="button" class="primary-btn small" data-rp-play="${esc(r.id)}">播放</button>
          <button type="button" class="ghost-btn small" data-rp-del="${esc(r.id)}">删除</button>
        </div>
      </div>`;
    }).join('');
  }
}
