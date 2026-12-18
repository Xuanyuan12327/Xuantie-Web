/**
 * MenuModals：菜单侧自持弹层与覆盖层（训练实验室 / PvE 风险与强化 / 分享卡 / 回放条 / 战术信号 / 引导条 / 联机规则码）。
 * SettingsPanel：设置弹窗（画面 / 声音 / 操作键位 / 战斗辅助 / 无障碍），键位改绑与持久化。
 */
import { MECHS, type MechId } from '../../config';
import { PVE_RISKS, PVE_UPGRADES } from '../../pve/Pve';
import { SIGNALS } from '../../net';
import { DUMMY_MODES, TRIALS, type DummyMode } from '../../training/Training';
import { downloadShareCard, shareCardDataUrl, type ShareCardData, type ShareLayout } from '../../meta/ShareCard';
import { meta } from '../../meta/Store';
import {
  DEFAULT_KEYMAP, KEY_ACTION_LABEL, KEY_ACTION_ORDER, keyConflict, keyLabel,
  type KeyAction, type KeyMap,
} from '../../input';
import { $, $$, esc, maybe, setText, toggleCls } from '../core/dom';
import { Tabs } from '../components/Tabs';
import { openModal, closeModal, isModalOpen } from '../components/Modal';
import { showToast } from '../components/Toast';
import type { MenuCallbacks } from '../../Menus';
import type { AppSettings, Quality } from '../../ui';

export interface TrainingPanelView {
  dummy: DummyMode;
  infHp: boolean;
  infRes: boolean;
  hitbox: boolean;
  speed: number;
  paused: boolean;
  recording: boolean;
  hasRecording: boolean;
  playing: boolean;
  mech: MechId;
  stats: {
    dps: number; dealt: number; hits: number; maxCombo: number; airHits: number; parries: number;
    guardBreaks: number; basic: number; skills: [number, number, number]; slams: number; dashHits: number;
    /** v2.3.0 air-slam + input-buffer diagnostics (COMBAT §8.3 / §8.4) */
    slamAttempts: number; slamDiveHits: number; slamLandHits: number; slamWhiffs: number;
    slamFollowups: number; slamPunished: number;
    bufferConsumed: number; bufferExpired: number; bufferRejected: number; bufferTopReason: string;
  };
  /** Recent buffered inputs with outcome + reason (newest last). */
  history: { outcome: 'pending' | 'buffered' | 'consumed' | 'expired' | 'rejected'; text: string }[];
}

export interface ReplayBarView {
  visible: boolean;
  playing: boolean;
  speed: number;
  info: string;
  clean: boolean;
}

export type PveUpgradeView = { wave: number; risk: number; hp: number; maxHp: number; pool: string[] };

export type TopModalKind = 'pveRisk' | 'pveUpgrade' | 'share' | 'signal';

async function copyText(text: string): Promise<void> {
  if (!text) { showToast('暂无可复制的内容'); return; }
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制到剪贴板');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast('已复制到剪贴板'); } catch { showToast('请手动复制'); }
    ta.remove();
  }
}

export class MenuModals {
  private riskSel = 0;
  private shareData: ShareCardData | null = null;
  private shareLayout: ShareLayout = 'landscape';
  private readonly trainTabs: Tabs<'dummy' | 'assist' | 'trial' | 'frame' | 'record'>;
  private readonly trainPanes: HTMLElement[];
  private trainDummyBuilt = false;
  private trainStatsBuilt = false;
  private trainTrialsKey = '';
  private trainHistoryKey = '';
  private readonly statVals = new Map<string, HTMLElement>();
  private readonly segCache = new Map<string, HTMLButtonElement[]>();

  constructor(private readonly cb: MenuCallbacks) {
    const tpRoot = $('tp-tabs');
    this.trainPanes = $$<HTMLElement>('#train-panel .tp-pane');
    this.trainTabs = new Tabs<'dummy' | 'assist' | 'trial' | 'frame' | 'record'>(tpRoot, 'data-ttab', 'dummy', (v) => this.showTrainPane(v));
    this.showTrainPane('dummy');
    this.bind();
  }

  // ================= training panel =================
  private showTrainPane(tab: string): void {
    for (const p of this.trainPanes) toggleCls(p, 'hidden', p.dataset.tpane !== tab);
  }

  showTrainPanel(on: boolean): void {
    toggleCls($('train-panel'), 'hidden', !on);
  }

  private seg(id: string): HTMLButtonElement[] {
    let list = this.segCache.get(id);
    if (!list) {
      list = $$<HTMLButtonElement>(`#${id} button`);
      this.segCache.set(id, list);
    }
    return list;
  }

  private buildTrainStats(): void {
    this.trainStatsBuilt = true;
    const rows: [string, string][] = [
      ['dps', '5 秒 DPS'], ['dealt', '累计伤害'], ['hits', '命中次数'], ['maxCombo', '最高连击'],
      ['airHits', '空中命中'], ['parries', '精准弹反'], ['guardBreaks', '破防次数'],
      ['basicSlams', '普攻 / 下砸'], ['skills', '技能 Q/E/R'], ['dashHits', '冲刺命中'],
      ['slamHits', '下砸命中 / 尝试'], ['slamRates', '命中率 / 空挥率'],
      ['slamDetail', '下落 / 追击 / 反打'], ['slamRates2', '追击率 / 被反打率'],
      ['buffer', '缓冲 消费/过期/拒绝'],
    ];
    const box = $('train-stats');
    box.innerHTML = rows.map(([k, label]) =>
      `<div class="tp-stat"><span>${label}</span><b data-sk="${k}">—</b></div>`,
    ).join('');
    this.statVals.clear();
    for (const b of $$<HTMLElement>('b[data-sk]', box)) {
      if (b.dataset.sk) this.statVals.set(b.dataset.sk, b);
    }
  }

  private setStat(key: string, val: string): void {
    const el = this.statVals.get(key);
    if (el) setText(el, val);
  }

  renderTraining(v: TrainingPanelView): void {
    if (!this.trainDummyBuilt) {
      this.trainDummyBuilt = true;
      const wrap = $('train-dummy');
      wrap.innerHTML = DUMMY_MODES.map(d =>
        `<button type="button" class="tp-dummy" data-mode="${d.id}" title="${esc(d.desc)}"><b>${esc(d.name)}</b><em>${esc(d.desc)}</em></button>`,
      ).join('');
      wrap.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.tp-dummy');
        if (b?.dataset.mode) this.cb.onTrainingDummy?.(b.dataset.mode as DummyMode);
      });
    }
    for (const b of $$<HTMLButtonElement>('#train-dummy .tp-dummy')) {
      toggleCls(b, 'on', b.dataset.mode === v.dummy);
    }
    const setSeg = (id: string, on: (b: HTMLButtonElement) => boolean): void => {
      for (const b of this.seg(id)) toggleCls(b, 'on', on(b));
    };
    setSeg('train-inf-hp', b => (b.dataset.v === '1') === v.infHp);
    setSeg('train-inf-en', b => (b.dataset.v === '1') === v.infRes);
    setSeg('train-hitbox', b => (b.dataset.v === '1') === v.hitbox);
    setSeg('train-speed', b => Number(b.dataset.v) === v.speed);
    setText($('train-mode-tag'), v.recording ? '录制中…' : v.playing ? '输入回放' : v.paused ? '已暂停' : '自由训练');
    setText($('train-pause'), v.paused ? '继续' : '暂停');
    const recBtn = $('train-record');
    setText(recBtn, v.recording ? '停止录制' : v.hasRecording ? '重录输入' : '录制输入');
    toggleCls(recBtn, 'rec', v.recording);

    if (!this.trainStatsBuilt) this.buildTrainStats();
    const s = v.stats;
    this.setStat('dps', s.dps.toFixed(0));
    this.setStat('dealt', String(Math.round(s.dealt)));
    this.setStat('hits', String(s.hits));
    this.setStat('maxCombo', String(s.maxCombo));
    this.setStat('airHits', String(s.airHits));
    this.setStat('parries', String(s.parries));
    this.setStat('guardBreaks', String(s.guardBreaks));
    this.setStat('basicSlams', `${s.basic} / ${s.slams}`);
    this.setStat('skills', `${s.skills[0]}/${s.skills[1]}/${s.skills[2]}`);
    this.setStat('dashHits', String(s.dashHits));
    const att = Math.max(0, s.slamAttempts);
    const land = Math.max(0, s.slamLandHits);
    const rate = (n: number): string => (att > 0 ? `${Math.round(Math.min(1, n / att) * 100)}%` : '—');
    this.setStat('slamHits', `${land} / ${att}`);
    this.setStat('slamRates', `命中 ${rate(land)} · 空挥 ${rate(Math.max(0, s.slamWhiffs))}`);
    this.setStat('slamDetail', `${s.slamDiveHits} / ${s.slamFollowups} / ${s.slamPunished}`);
    const hitTotal = Math.max(0, s.slamDiveHits + s.slamLandHits);
    const rateOf = (n: number, d: number): string => (d > 0 ? `${Math.round(Math.min(1, n / d) * 100)}%` : '—');
    this.setStat('slamRates2', `追击 ${rateOf(s.slamFollowups, hitTotal)} · 反打 ${rateOf(s.slamPunished, Math.max(0, s.slamWhiffs))}`);
    this.setStat('buffer', `${s.bufferConsumed} / ${s.bufferExpired} / ${s.bufferRejected}${s.bufferTopReason ? ` · ${s.bufferTopReason}` : ''}`);

    const histKey = v.history.map(h => `${h.outcome}:${h.text}`).join('|');
    if (histKey !== this.trainHistoryKey) {
      this.trainHistoryKey = histKey;
      const histEl = $('train-history');
      histEl.innerHTML = v.history.length
        ? v.history.map(h => `<div class="tp-hist ${h.outcome}">${esc(h.text)}</div>`).join('')
        : '<div class="tp-hist-empty">暂无缓冲记录 · 在硬直或后摇中提前按键试试</div>';
    }

    const mine = TRIALS.filter(t => t.mech === v.mech);
    const key = `${v.mech}|${mine.map(t => (meta.p.trials.includes(t.id) ? '1' : '0')).join('')}`;
    if (key !== this.trainTrialsKey) {
      this.trainTrialsKey = key;
      $('train-trials').innerHTML = mine.map((t) => {
        const done = meta.p.trials.includes(t.id);
        return `<div class="tp-trial ${done ? 'done' : ''}"><span class="tt-mark">${done ? '✔' : 'T' + t.tier}</span><div><b>${esc(t.name)}</b><em>${esc(t.desc)}</em></div></div>`;
      }).join('');
    }
  }

  // ================= pve modals =================
  openPveRisk(sel = 0): void {
    this.riskSel = Math.max(0, Math.min(PVE_RISKS.length - 1, sel));
    this.renderRiskCards();
    openModal('modal-pve-risk');
  }

  private renderRiskCards(): void {
    $('risk-cards').innerHTML = PVE_RISKS.map((r) =>
      `<div class="risk-card ${r.lv === this.riskSel ? 'sel' : ''}" data-risk="${r.lv}">
        <div class="rk-en">${esc(r.en)}</div>
        <div class="rk-name">${esc(r.name)}</div>
        <div class="rk-desc">${esc(r.desc)}</div>
        <div class="rk-affix">${esc(r.affix)}</div>
        <div class="rk-reward">局外奖励 ×${r.reward}</div>
      </div>`,
    ).join('');
  }

  closePveRisk(): void {
    closeModal('modal-pve-risk');
  }

  openPveUpgrade(v: PveUpgradeView): void {
    const risk = PVE_RISKS[Math.max(0, Math.min(PVE_RISKS.length - 1, v.risk))];
    $('pve-wave-info').innerHTML =
      `<span>第 <b>${v.wave}</b> 波已肃清</span><span>生命 <b>${v.hp} / ${v.maxHp}</b></span><span>风险 <b>${esc(risk?.name ?? '')}</b></span><span>选择一项强化以继续</span>`;
    $('upg-cards').innerHTML = v.pool.map((id, i) => {
      const u = PVE_UPGRADES.find(x => x.id === id);
      if (!u) return '';
      const mechName = u.mech === 'any' ? '通用' : MECHS[u.mech as MechId]?.name ?? u.mech;
      return `<button type="button" class="upg-card" data-upg="${esc(id)}">
        <span class="uc-idx">${i + 1}</span>
        <span class="uc-tag">${esc(u.tag)} · ${esc(mechName)}</span>
        <b class="uc-name">${esc(u.name)}</b>
        <em class="uc-desc">${esc(u.desc)}</em>
      </button>`;
    }).join('');
    openModal('modal-pve-upgrade');
  }

  closePveUpgrade(): void {
    closeModal('modal-pve-upgrade');
  }

  // ================= share card =================
  openShare(data: ShareCardData, layout: ShareLayout = 'landscape'): void {
    this.shareData = data;
    this.shareLayout = layout;
    this.renderShare();
    openModal('modal-share');
  }

  private renderShare(): void {
    if (!this.shareData) return;
    for (const t of $$<HTMLButtonElement>('.share-tabs .rec-tab')) {
      toggleCls(t, 'active', t.dataset.layout === this.shareLayout);
    }
    $<HTMLImageElement>('share-img').src = shareCardDataUrl(this.shareData, this.shareLayout);
  }

  closeShare(): void {
    closeModal('modal-share');
    this.shareData = null;
  }

  // ================= replay bar =================
  setReplayBar(v: ReplayBarView): void {
    toggleCls($('replay-bar'), 'hidden', !v.visible);
    if (!v.visible) return;
    setText($('rb-play'), v.playing ? '暂停' : '继续');
    setText($('rb-info'), v.info);
    for (const b of $$<HTMLButtonElement>('#rb-speed button')) toggleCls(b, 'on', Number(b.dataset.s) === v.speed);
    setText($('rb-clean'), v.clean ? '退出净画面' : '净画面');
    toggleCls($('rb-clean'), 'on', v.clean);
  }

  // ================= signal wheel =================
  openSignalWheel(): void {
    $('sw-grid').innerHTML = SIGNALS.map(s =>
      `<button type="button" class="sw-btn" data-signal="${esc(s.id)}"><span class="sw-key">${esc(s.key)}</span><b>${esc(s.label)}</b><em>${esc(s.desc)}</em></button>`,
    ).join('');
    openModal('signal-wheel');
  }

  closeSignalWheel(): void {
    closeModal('signal-wheel');
  }

  get signalOpen(): boolean {
    return isModalOpen('signal-wheel');
  }

  // ================= guide banner =================
  showGuide(step: number, total: number, text: string): void {
    setText($('gb-step'), `${step} / ${total}`);
    setText($('gb-text'), text);
    toggleCls($('guide-banner'), 'hidden', false);
  }

  hideGuide(): void {
    toggleCls($('guide-banner'), 'hidden', true);
  }

  // ================= online rules =================
  setNetRule(code: string, presetId: string | null): void {
    $<HTMLInputElement>('net-rule-code').value = code;
    for (const b of $$<HTMLButtonElement>('#net-rules button')) {
      toggleCls(b, 'on', presetId !== null && b.dataset.rule === presetId);
    }
  }

  // ================= modal stack =================
  topModal(): TopModalKind | null {
    if (this.signalOpen) return 'signal';
    if (isModalOpen('modal-share')) return 'share';
    if (isModalOpen('modal-pve-upgrade')) return 'pveUpgrade';
    if (isModalOpen('modal-pve-risk')) return 'pveRisk';
    return null;
  }

  anyOpen(): boolean {
    return this.topModal() !== null;
  }

  /** Close the topmost owned modal; returns true when something was closed. */
  closeTop(): boolean {
    const top = this.topModal();
    if (!top) return false;
    if (top === 'signal') { this.closeSignalWheel(); this.cb.onSignalClose?.(); }
    else if (top === 'share') this.closeShare();
    else if (top === 'pveUpgrade') { /* locked choice: must pick */ }
    else if (top === 'pveRisk') { this.closePveRisk(); this.cb.onPveRiskBack?.(); }
    return true;
  }

  // ================= event binding =================
  private bind(): void {
    // training panel
    for (const b of $$<HTMLButtonElement>('#train-inf-hp button')) b.addEventListener('click', () => this.cb.onTrainingInfHp?.(b.dataset.v === '1'));
    for (const b of $$<HTMLButtonElement>('#train-inf-en button')) b.addEventListener('click', () => this.cb.onTrainingInfRes?.(b.dataset.v === '1'));
    for (const b of $$<HTMLButtonElement>('#train-hitbox button')) b.addEventListener('click', () => this.cb.onTrainingHitbox?.(b.dataset.v === '1'));
    for (const b of $$<HTMLButtonElement>('#train-speed button')) b.addEventListener('click', () => this.cb.onTrainingSpeed?.(Number(b.dataset.v)));
    $('train-pause').addEventListener('click', () => this.cb.onTrainingPauseToggle?.());
    $('train-step').addEventListener('click', () => this.cb.onTrainingStep?.());
    $('train-reset').addEventListener('click', () => this.cb.onTrainingReset?.());
    $('train-save').addEventListener('click', () => this.cb.onTrainingSave?.());
    $('train-load').addEventListener('click', () => this.cb.onTrainingLoad?.());
    $('train-record').addEventListener('click', () => this.cb.onTrainingRecordToggle?.());
    $('train-exit').addEventListener('click', () => this.cb.onTrainingExit?.());

    // pve modals
    $('risk-cards').addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.risk-card');
      if (!card) return;
      const lv = Number(card.dataset.risk);
      if (Number.isFinite(lv)) { this.riskSel = lv; this.renderRiskCards(); }
    });
    $('risk-cards').addEventListener('dblclick', () => this.cb.onPveRiskStart?.(this.riskSel));
    $('pve-risk-back').addEventListener('click', () => { this.closePveRisk(); this.cb.onPveRiskBack?.(); });
    $('pve-risk-start').addEventListener('click', () => this.cb.onPveRiskStart?.(this.riskSel));
    $('upg-cards').addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLButtonElement>('.upg-card');
      if (!card?.dataset.upg) return;
      const id = card.dataset.upg;
      this.closePveUpgrade();
      this.cb.onPveUpgradePick?.(id);
    });

    // share modal
    for (const t of $$<HTMLButtonElement>('.share-tabs .rec-tab')) {
      t.addEventListener('click', () => {
        const l = t.dataset.layout === 'portrait' ? 'portrait' : 'landscape';
        this.shareLayout = l;
        this.renderShare();
      });
    }
    $('share-close').addEventListener('click', () => this.closeShare());
    $('share-download').addEventListener('click', () => {
      if (!this.shareData) return;
      const data = this.shareData;
      const layout = this.shareLayout;
      void downloadShareCard(data, layout).then(ok => showToast(ok ? '分享卡已下载' : '浏览器阻止了下载'));
    });

    // replay bar
    $('rb-play').addEventListener('click', () => this.cb.onReplayBar?.('play'));
    $('rb-restart').addEventListener('click', () => this.cb.onReplayBar?.('restart'));
    for (const b of $$<HTMLButtonElement>('#rb-speed button')) {
      b.addEventListener('click', () => this.cb.onReplayBar?.('speed', Number(b.dataset.s)));
    }
    $('rb-clean').addEventListener('click', () => this.cb.onReplayBar?.('clean'));
    $('rb-shot').addEventListener('click', () => this.cb.onReplayBar?.('shot'));
    $('rb-exit').addEventListener('click', () => this.cb.onReplayBar?.('exit'));

    // signal wheel
    $('sw-grid').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.sw-btn');
      if (!b?.dataset.signal) return;
      const id = b.dataset.signal;
      this.closeSignalWheel();
      this.cb.onSignalPick?.(id);
    });
    $('sw-close').addEventListener('click', () => { this.closeSignalWheel(); this.cb.onSignalClose?.(); });

    // guide
    $('guide-skip').addEventListener('click', () => this.cb.onGuideSkip?.());

    // online rule presets
    $('net-rules').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-rule]');
      if (b?.dataset.rule) this.cb.onNetRulePreset?.(b.dataset.rule);
    });
    $('net-rule-load').addEventListener('click', () => this.cb.onNetRuleLoad?.());
    $('net-copy-rule').addEventListener('click', () => {
      const v = $<HTMLInputElement>('net-rule-code').value;
      this.cb.onNetRuleCopy?.();
      void copyText(v);
    });
  }
}

// ============================================================
// SettingsPanel
// ============================================================
export interface SettingsPanelCallbacks {
  onChange(s: AppSettings): void;
  onFullscreenToggle(on: boolean): void;
}

type SettingsTab = 'video' | 'audio' | 'keys' | 'assist' | 'access';

export class SettingsPanel {
  private settings: AppSettings;
  private listeningKey: KeyAction | null = null;
  private keyWarnTimer = 0;
  private readonly tabs: Tabs<SettingsTab>;
  private readonly panes: HTMLElement[];

  constructor(private readonly cb: SettingsPanelCallbacks) {
    this.settings = this.loadSettings();
    this.panes = $$<HTMLElement>('#modal-settings .set-pane');
    this.tabs = new Tabs<SettingsTab>($('set-tabs'), 'data-stab', 'video', (v) => this.showPane(v));
    this.showPane('video');
    this.bind();
    this.buildKeyRows();
    this.setSettings(this.settings);
  }

  private showPane(tab: SettingsTab): void {
    for (const p of this.panes) toggleCls(p, 'hidden', p.dataset.pane !== tab);
  }

  // ---------- persistence ----------
  private loadSettings(): AppSettings {
    const def: AppSettings = {
      master: 80, music: 55, sfx: 85, quality: 'high', shake: true, flash: true, camRot: true,
      colorblind: false, dmgSize: 'md', showDmg: true, hudScale: 1, hudAlpha: 1, hudDebug: false,
      extendBuffer: false, slowmo: true,
      renderScale: 1, fpsCap: 60, fov: 76, camSens: 1.0, invertY: false, colorblindPreset: 'standard',
      keymap: { ...DEFAULT_KEYMAP },
    };
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...def, keymap: { ...def.keymap } };
      const s = JSON.parse(raw) as Partial<AppSettings>;
      const km: KeyMap = { ...DEFAULT_KEYMAP };
      const rk = s.keymap as Partial<Record<KeyAction, unknown>> | undefined;
      if (rk && typeof rk === 'object') {
        for (const a of KEY_ACTION_ORDER) {
          const v = rk[a];
          if (typeof v === 'string' && v.length > 0 && v.length <= 32) km[a] = v;
        }
        // older saves may collide with newly added actions (e.g. lock used to share F with grab)
        const used = new Set<string>();
        for (const a of KEY_ACTION_ORDER) {
          if (used.has(km[a])) km[a] = DEFAULT_KEYMAP[a];
          used.add(km[a]);
        }
      }
      return {
        master: typeof s.master === 'number' ? Math.max(0, Math.min(100, s.master)) : def.master,
        music: typeof s.music === 'number' ? Math.max(0, Math.min(100, s.music)) : def.music,
        sfx: typeof s.sfx === 'number' ? Math.max(0, Math.min(100, s.sfx)) : def.sfx,
        quality: s.quality === 'low' || s.quality === 'mid' || s.quality === 'high' ? s.quality : def.quality,
        shake: typeof s.shake === 'boolean' ? s.shake : def.shake,
        flash: typeof s.flash === 'boolean' ? s.flash : def.flash,
        camRot: typeof s.camRot === 'boolean' ? s.camRot : def.camRot,
        colorblind: typeof s.colorblind === 'boolean' ? s.colorblind : def.colorblind,
        dmgSize: s.dmgSize === 'sm' || s.dmgSize === 'md' || s.dmgSize === 'lg' ? s.dmgSize : def.dmgSize,
        showDmg: typeof s.showDmg === 'boolean' ? s.showDmg : def.showDmg,
        hudScale: typeof s.hudScale === 'number' ? Math.max(0.8, Math.min(1.2, s.hudScale)) : def.hudScale,
        hudAlpha: typeof s.hudAlpha === 'number' ? Math.max(0.4, Math.min(1, s.hudAlpha)) : def.hudAlpha,
        hudDebug: typeof s.hudDebug === 'boolean' ? s.hudDebug : def.hudDebug,
        extendBuffer: typeof s.extendBuffer === 'boolean' ? s.extendBuffer : def.extendBuffer,
        slowmo: typeof s.slowmo === 'boolean' ? s.slowmo : def.slowmo,
        renderScale: s.renderScale === 0.65 || s.renderScale === 0.85 || s.renderScale === 1 ? s.renderScale : def.renderScale,
        fpsCap: s.fpsCap === 0 || s.fpsCap === 30 || s.fpsCap === 60 || s.fpsCap === 120 ? s.fpsCap : def.fpsCap,
        fov: typeof s.fov === 'number' ? Math.max(60, Math.min(95, Math.round(s.fov))) : def.fov,
        camSens: typeof s.camSens === 'number' ? Math.max(0.5, Math.min(2.0, Number(s.camSens.toFixed(2)))) : def.camSens,
        invertY: typeof s.invertY === 'boolean' ? s.invertY : def.invertY,
        colorblindPreset: (
          s.colorblindPreset === 'standard' || s.colorblindPreset === 'deuteranopia' ||
          s.colorblindPreset === 'protanopia' || s.colorblindPreset === 'tritanopia'
        ) ? s.colorblindPreset : (s.colorblind ? 'deuteranopia' : def.colorblindPreset),
        keymap: km,
      };
    } catch {
      return { ...def, keymap: { ...def.keymap } };
    }
  }

  private saveSettings(): void {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
  }

  getSettings(): AppSettings {
    return { ...this.settings, keymap: { ...this.settings.keymap } };
  }

  setSettings(s: AppSettings): void {
    this.settings = { ...s, keymap: { ...s.keymap } };
    const st = this.settings;
    $<HTMLInputElement>('set-master').value = String(st.master);
    $<HTMLInputElement>('set-music').value = String(st.music);
    $<HTMLInputElement>('set-sfx').value = String(st.sfx);
    setText($('set-master-v'), String(st.master));
    setText($('set-music-v'), String(st.music));
    setText($('set-sfx-v'), String(st.sfx));
    const segOn = (id: string, test: (b: HTMLButtonElement) => boolean): void => {
      for (const b of $$<HTMLButtonElement>(`#${id} button`)) toggleCls(b, 'on', test(b));
    };
    segOn('set-quality', b => b.dataset.q === st.quality);
    segOn('set-shake', b => (b.dataset.v === '1') === st.shake);
    segOn('set-flash', b => (b.dataset.v === '1') === st.flash);
    segOn('set-camrot', b => (b.dataset.v === '1') === st.camRot);
    segOn('set-colorblind', b => (b.dataset.v === '1') === st.colorblind);
    segOn('set-dmgSize', b => b.dataset.v === st.dmgSize);
    segOn('set-showdmg', b => (b.dataset.v === '1') === st.showDmg);
    segOn('set-hudscale', b => Number(b.dataset.v) === st.hudScale);
    segOn('set-hudalpha', b => Number(b.dataset.v) === st.hudAlpha);
    segOn('set-huddebug', b => (b.dataset.v === '1') === st.hudDebug);
    segOn('set-buffer', b => (b.dataset.v === '1') === st.extendBuffer);
    segOn('set-slowmo', b => (b.dataset.v === '1') === st.slowmo);
    segOn('set-rscale', b => Number(b.dataset.v) === st.renderScale);
    segOn('set-fpscap', b => Number(b.dataset.v) === st.fpsCap);
    segOn('set-inverty', b => (b.dataset.v === '1') === st.invertY);
    segOn('set-cbpreset', b => b.dataset.v === st.colorblindPreset);
    const fovEl = maybe<HTMLInputElement>('set-fov');
    if (fovEl) fovEl.value = String(st.fov);
    const fovVal = maybe<HTMLElement>('set-fov-v');
    if (fovVal) setText(fovVal, String(st.fov));
    const csEl = maybe<HTMLInputElement>('set-camsens');
    if (csEl) csEl.value = String(Math.round(st.camSens * 100));
    const csVal = maybe<HTMLElement>('set-camsens-v');
    if (csVal) setText(csVal, `${st.camSens.toFixed(2)}x`);
    this.refreshKeyRows();
  }

  // ---------- key rebind ----------
  private buildKeyRows(): void {
    const wrap = $('set-keys');
    wrap.innerHTML = KEY_ACTION_ORDER.map((a) =>
      `<div class="set-row key-row"><label>${esc(KEY_ACTION_LABEL[a])}</label><button type="button" class="key-btn" data-key-action="${a}">${esc(keyLabel(this.settings.keymap[a]))}</button></div>`,
    ).join('');
    for (const btn of $$<HTMLButtonElement>('.key-btn', wrap)) {
      btn.addEventListener('click', () => this.startKeyCapture(btn.dataset.keyAction as KeyAction));
    }
  }

  private refreshKeyRows(): void {
    for (const btn of $$<HTMLButtonElement>('#set-keys .key-btn')) {
      const a = btn.dataset.keyAction as KeyAction;
      const listening = this.listeningKey === a;
      toggleCls(btn, 'listening', listening);
      const label = listening ? '按下新按键…' : keyLabel(this.settings.keymap[a]);
      if (btn.textContent !== label) btn.textContent = label;
    }
  }

  private startKeyCapture(action: KeyAction): void {
    this.listeningKey = action;
    this.showKeyWarn('');
    this.refreshKeyRows();
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.removeEventListener('keydown', handler, true);
      this.listeningKey = null;
      if (e.code !== 'Escape') {
        const conflict = keyConflict(this.settings.keymap, action, e.code);
        if (conflict) {
          this.showKeyWarn(`${keyLabel(e.code)} 无法绑定：${conflict}`);
        } else {
          this.settings.keymap[action] = e.code;
          this.pushSettings();
        }
      }
      this.refreshKeyRows();
    };
    window.addEventListener('keydown', handler, true);
  }

  private showKeyWarn(text: string): void {
    const el = $('set-keys-warn');
    el.textContent = text;
    window.clearTimeout(this.keyWarnTimer);
    if (text) this.keyWarnTimer = window.setTimeout(() => { el.textContent = ''; }, 3200);
  }

  private pushSettings(): void {
    this.saveSettings();
    this.setSettings(this.settings);
    this.cb.onChange(this.getSettings());
  }

  setFullscreenUi(on: boolean): void {
    for (const b of $$<HTMLButtonElement>('#set-fullscreen button')) {
      toggleCls(b, 'on', (b.dataset.v === '1') === on);
    }
  }

  // ---------- binding ----------
  private bind(): void {
    for (const [id, key] of [['set-master', 'master'], ['set-music', 'music'], ['set-sfx', 'sfx']] as const) {
      const el = $<HTMLInputElement>(id);
      el.addEventListener('input', () => {
        (this.settings[key] as number) = Number(el.value);
        this.pushSettings();
      });
    }
    for (const b of $$<HTMLButtonElement>('#set-quality button')) {
      b.addEventListener('click', () => {
        this.settings.quality = (b.dataset.q ?? 'high') as Quality;
        this.pushSettings();
      });
    }
    const boolSeg = (id: string, key: 'shake' | 'flash' | 'camRot' | 'colorblind' | 'showDmg' | 'hudDebug' | 'extendBuffer' | 'slowmo' | 'invertY'): void => {
      for (const b of $$<HTMLButtonElement>(`#${id} button`)) {
        b.addEventListener('click', () => {
          this.settings[key] = b.dataset.v === '1';
          this.pushSettings();
        });
      }
    };
    boolSeg('set-shake', 'shake');
    boolSeg('set-flash', 'flash');
    boolSeg('set-camrot', 'camRot');
    for (const b of $$<HTMLButtonElement>('#set-colorblind button')) {
      b.addEventListener('click', () => {
        const on = b.dataset.v === '1';
        this.settings.colorblind = on;
        if (on && this.settings.colorblindPreset === 'standard') {
          this.settings.colorblindPreset = 'deuteranopia';
        } else if (!on) {
          this.settings.colorblindPreset = 'standard';
        }
        this.pushSettings();
      });
    }
    boolSeg('set-showdmg', 'showDmg');
    boolSeg('set-huddebug', 'hudDebug');
    boolSeg('set-buffer', 'extendBuffer');
    boolSeg('set-slowmo', 'slowmo');
    boolSeg('set-inverty', 'invertY');
    for (const b of $$<HTMLButtonElement>('#set-rscale button')) {
      b.addEventListener('click', () => {
        const v = Number(b.dataset.v);
        this.settings.renderScale = v === 0.65 || v === 0.85 ? v : 1;
        this.pushSettings();
      });
    }
    for (const b of $$<HTMLButtonElement>('#set-fpscap button')) {
      b.addEventListener('click', () => {
        const v = Number(b.dataset.v);
        this.settings.fpsCap = v === 0 || v === 30 || v === 120 ? v : 60;
        this.pushSettings();
      });
    }
    for (const b of $$<HTMLButtonElement>('#set-cbpreset button')) {
      b.addEventListener('click', () => {
        const v = b.dataset.v;
        if (v === 'standard' || v === 'deuteranopia' || v === 'protanopia' || v === 'tritanopia') {
          this.settings.colorblindPreset = v;
          this.settings.colorblind = v !== 'standard';
          this.pushSettings();
        }
      });
    }
    const fovEl = maybe<HTMLInputElement>('set-fov');
    if (fovEl) {
      fovEl.addEventListener('input', () => {
        this.settings.fov = Math.max(60, Math.min(95, Number(fovEl.value) || 76));
        this.pushSettings();
      });
    }
    const csEl = maybe<HTMLInputElement>('set-camsens');
    if (csEl) {
      csEl.addEventListener('input', () => {
        this.settings.camSens = Math.max(0.5, Math.min(2.0, (Number(csEl.value) || 100) / 100));
        this.pushSettings();
      });
    }
    for (const b of $$<HTMLButtonElement>('#set-dmgSize button')) {
      b.addEventListener('click', () => {
        const v = b.dataset.v;
        this.settings.dmgSize = v === 'sm' || v === 'lg' ? v : 'md';
        this.pushSettings();
      });
    }
    for (const [id, key] of [['set-hudscale', 'hudScale'], ['set-hudalpha', 'hudAlpha']] as const) {
      for (const b of $$<HTMLButtonElement>(`#${id} button`)) {
        b.addEventListener('click', () => {
          const v = Number(b.dataset.v);
          if (Number.isFinite(v)) this.settings[key] = v;
          this.pushSettings();
        });
      }
    }
    $('set-keys-reset').addEventListener('click', () => {
      this.settings.keymap = { ...DEFAULT_KEYMAP };
      this.showKeyWarn('');
      this.pushSettings();
    });
    for (const b of $$<HTMLButtonElement>('#set-fullscreen button')) {
      b.addEventListener('click', () => {
        this.cb.onFullscreenToggle(b.dataset.v === '1');
      });
    }
  }
}

const SETTINGS_KEY = 'vanta3d_settings_v1';
