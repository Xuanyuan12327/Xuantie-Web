/**
 * UI 门面（薄外观层）：保持与 main.ts 的既有契约不变，
 * 内部委派给 src/ui/** 下的组件化模块（主题 / 核心 / HUD / 菜单 / 弹层）。
 */
import type { MapId, MechId } from './config';
import type { CoreId } from './sim/TacticalCores';
import type { InputDeviceMode, KeyMap } from './input';
import type { ColorblindPreset } from './pve/boss/BossTelegraph';
import { $, maybe, setText, toggleCls } from './ui/core/dom';
import { EventBus } from './ui/core/EventBus';
import { UiRoot } from './ui/core/UiRoot';
import { ScreenRouter, type ScreenName, type ModalName } from './ui/core/ScreenRouter';
import { SettingsPanel } from './ui/menus/Modals';
import { HudController } from './ui/hud/HudController';
import type { FeedKind } from './ui/hud/CombatFeed';
import { SelectScreen } from './ui/menus/SelectScreen';
import { MapScreen } from './ui/menus/MapScreen';
import { ResultScreen } from './ui/menus/ResultScreen';
import { showToast } from './ui/components/Toast';
import { normalizeRoomCode, ROOM_CODE_LENGTH } from './netcode/signalChannel';

export type Quality = 'low' | 'mid' | 'high';

export interface AppSettings {
  master: number; // 0..100
  music: number;
  sfx: number;
  quality: Quality;
  shake: boolean;
  flash: boolean;
  camRot: boolean;
  colorblind: boolean;
  dmgSize: 'sm' | 'md' | 'lg';
  showDmg: boolean;
  hudScale: number;
  hudAlpha: number;
  hudDebug: boolean;
  extendBuffer: boolean;
  slowmo: boolean;
  renderScale: 0.65 | 0.85 | 1;
  fpsCap: 0 | 30 | 60 | 120;
  fov: number;
  camSens: number;
  invertY: boolean;
  colorblindPreset: ColorblindPreset;
  keymap: KeyMap;
}

export interface UICallbacks {
  onAction(action: string): void;
  onSelectCard(idx: number): void;
  onSelectHover(idx: number): void;
  onSelectConfirm(): void;
  onSelectBack(): void;
  onDiffCard(idx: number): void;
  onSelectCore?(core: Exclude<CoreId, 'none'>): void;
  onMapCard(idx: number): void;
  onMapConfirm(): void;
  onMapBack(): void;
  onPauseResume(): void;
  onPauseRestart(): void;
  onPauseSelect(): void;
  onPauseTitle(): void;
  onResultAgain(): void;
  onResultSelect(): void;
  onResultTitle(): void;
  onSettingsChange(s: AppSettings): void;
  onSettingsClose(): void;
  onHelpClose(): void;
  onOnlineClose(): void;
  onNetTab(tab: 'host' | 'join'): void;
  onNetBestOf(bo: 3 | 5): void;
  onNetGenOffer(): void;
  onNetAcceptAnswer(): void;
  onNetGenAnswer(): void;
  /** 房主：生成房间码并等待客机应答（房间码主流程） */
  onNetCreateRoom(): void;
  /** 客机：按 4 位房间码加入房间（房间码主流程） */
  onNetJoinRoom(): void;
  /** 运行时信令服务设置：保存 / 测速 / 重置 */
  onNetSignalSave?(url: string): void;
  onNetSignalTest?(url: string): void;
  onNetSignalReset?(): void;
  onFullscreenToggle(on: boolean): void;
}

export interface HudData {
  p1Hp: number; p1MaxHp: number; p1En: number;
  p2Hp: number; p2MaxHp: number; p2En: number;
  p1Prop: number; p1MaxProp: number;
  p2Prop: number; p2MaxProp: number;
  timeLeft: number;
  p1Skills: number[]; p2Skills: number[];
  p1DashCd: number;
  p1Mech: MechId;
  p1AirDash: number; p1AirDashMax: number;
  p1Alt: number;
  airCombo: number;
  lockOn: boolean;
  /** overdrive gauge 0..100 (fighter 0 / fighter 1) */
  p1Od: number; p2Od: number;
  /** overdrive active time remaining (s) */
  p1OdT: number; p2OdT: number;
  p1OdUsed: boolean; p2OdUsed: boolean;
  p1Guard: boolean; p2Guard: boolean;
  p1Parry: boolean; p2Parry: boolean;
  p1Broken: boolean; p2Broken: boolean;
  /** own (skill-bar) overdrive state */
  ownOd: number; ownOdT: number; ownOdUsed: boolean; ownBroken: boolean;
  /** best-of match state */
  round: number; bestOf: number; wins: [number, number];
  /** campaign / PvE wave mode: hides P2 duel panel & round timer when true */
  campaignMode?: boolean;
  hideTimer?: boolean;
  /** ranged ammo / overheat & supply buff state */
  p1Ammo?: number; p1MaxAmmo?: number; p1Overheat?: number; p1OverheatMax?: number; p1FuryT?: number;
}

export type AnnouncerKind = 'count' | 'go' | 'ko' | 'timeup' | 'round' | 'mp';

export interface SelectHeader { cur: number; total: number; title: string; sub: string }

export interface ResultRow {
  label: string;
  p1: string;
  p2: string;
  p1Hi?: boolean;
  p2Hi?: boolean;
}

export interface ResultScoreView {
  p1: number;
  p2: number;
  need: number;
  bestOf: number;
  rounds: { who: number; tag: string }[];
}

export interface ResultView {
  /** S/A/B/C rating shown in the result hero and share card. */
  grade?: 'S' | 'A' | 'B' | 'C';
  kicker: string;
  title: string;
  sub: string;
  lose: boolean;
  p1Name: string;
  p2Name: string;
  p1Color: string;
  p2Color: string;
  rows: ResultRow[];
  /** cumulative damage dealt per second */
  curve?: [number[], number[]];
  /** best-of round score strip */
  score?: ResultScoreView;
  /** career / trial reward lines shown above the stats table */
  rewardLines?: string[];
}

/** 事件总线负载：设置 / 键位 / 路由变化（供后续扩展订阅） */
type UiEvents = {
  'screen:change': ScreenName;
  'modal:change': ModalName;
  'settings:change': AppSettings;
  'keymap:change': KeyMap;
  'hud:mechs': { p1: MechId; p2: MechId; p2Tag: string };
};

export class UI {
  private readonly cb: UICallbacks;
  private readonly bus = new EventBus<UiEvents>();
  private readonly root: UiRoot;
  private readonly router: ScreenRouter;
  private readonly settingsPanel: SettingsPanel;
  private readonly hud: HudController;
  private readonly select: SelectScreen;
  private readonly map: MapScreen;
  private readonly result: ResultScreen;

  constructor(cb: UICallbacks) {
    this.cb = cb;
    this.root = new UiRoot();
    this.router = new ScreenRouter();
    this.settingsPanel = new SettingsPanel({
      onChange: (s) => this.handleSettingsChange(s),
      onFullscreenToggle: (on) => this.cb.onFullscreenToggle(on),
    });
    this.hud = new HudController();
    this.select = new SelectScreen({
      onSelectCard: (idx) => this.cb.onSelectCard(idx),
      onSelectHover: (idx) => this.cb.onSelectHover(idx),
      onDiffCard: (idx) => this.cb.onDiffCard(idx),
      onSelectCore: (core) => this.cb.onSelectCore?.(core),
    });
    this.map = new MapScreen({
      onMapCard: (idx) => this.cb.onMapCard(idx),
      onMapConfirm: () => this.cb.onMapConfirm(),
    });
    this.result = new ResultScreen();
    this.bind();
    this.refreshKeyHints();
    this.bus.on('settings:change', (s) => this.bus.emit('keymap:change', s.keymap));
  }

  // ---------- settings / key hints ----------
  private handleSettingsChange(s: AppSettings): void {
    this.cb.onSettingsChange(s);
    this.bus.emit('settings:change', s);
    this.refreshKeyHints();
  }

  /** 按当前键位刷新 HUD 技能栏键位提示与说明页键帽（改键 / 读取存档后调用） */
  refreshKeyHints(): void {
    const km = this.settingsPanel.getSettings().keymap;
    this.root.hydrateKeyHints(km);
    this.hud.refreshKeyHints(km);
  }

  getSettings(): AppSettings {
    return this.settingsPanel.getSettings();
  }

  setSettings(s: AppSettings): void {
    this.settingsPanel.setSettings(s);
  }

  hydrateKeyHints(device: InputDeviceMode): void {
    const km = this.settingsPanel.getSettings().keymap;
    this.root.hydrateKeyHints(km, device);
    this.hud.refreshKeyHints(km, device);
  }

  setFullscreenUi(on: boolean): void {
    this.settingsPanel.setFullscreenUi(on);
  }

  // ---------- event binding ----------
  private bind(): void {
    for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#screen-title [data-action]'))) {
      b.addEventListener('click', () => this.cb.onAction(b.dataset.action ?? ''));
    }
    $('select-confirm').addEventListener('click', () => this.cb.onSelectConfirm());
    $('select-back').addEventListener('click', () => this.cb.onSelectBack());
    $('map-confirm').addEventListener('click', () => this.cb.onMapConfirm());
    $('map-back').addEventListener('click', () => this.cb.onMapBack());
    $('pause-resume').addEventListener('click', () => this.cb.onPauseResume());
    $('pause-restart').addEventListener('click', () => this.cb.onPauseRestart());
    $('pause-select').addEventListener('click', () => this.cb.onPauseSelect());
    $('pause-title').addEventListener('click', () => this.cb.onPauseTitle());
    $('result-again').addEventListener('click', () => this.cb.onResultAgain());
    $('result-select').addEventListener('click', () => this.cb.onResultSelect());
    $('result-title-btn').addEventListener('click', () => this.cb.onResultTitle());
    // 兼容旧契约：点击结果标题同样返回标题
    $('result-title').addEventListener('click', () => this.cb.onResultTitle());
    $('settings-close').addEventListener('click', () => this.cb.onSettingsClose());
    $('help-close').addEventListener('click', () => this.cb.onHelpClose());
    $('online-close').addEventListener('click', () => this.cb.onOnlineClose());

    // online modal
    for (const t of Array.from(document.querySelectorAll<HTMLButtonElement>('.net-tab'))) {
      t.addEventListener('click', () => this.cb.onNetTab(t.dataset.tab === 'join' ? 'join' : 'host'));
    }
    for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#net-bestof button'))) {
      b.addEventListener('click', () => this.cb.onNetBestOf(b.dataset.bo === '5' ? 5 : 3));
    }
    $('net-gen-offer').addEventListener('click', () => this.cb.onNetGenOffer());
    $('net-accept-answer').addEventListener('click', () => this.cb.onNetAcceptAnswer());
    $('net-gen-answer').addEventListener('click', () => this.cb.onNetGenAnswer());
    $('net-copy-offer').addEventListener('click', () => { void this.copyFrom('net-offer'); });
    $('net-copy-answer').addEventListener('click', () => { void this.copyFrom('net-answer-out'); });
    // 房间码主流程
    $('net-create-room').addEventListener('click', () => this.cb.onNetCreateRoom());
    $('net-join-room').addEventListener('click', () => this.cb.onNetJoinRoom());
    $('net-copy-room').addEventListener('click', () => {
      const txt = maybe('net-room-code')?.textContent?.trim() ?? '';
      void this.copyText(txt === '----' ? '' : txt);
    });
    $('net-copy-link').addEventListener('click', () => {
      const link = maybe<HTMLInputElement>('net-room-link')?.value ?? '';
      void this.copyText(link, 'net-room-link');
    });
    maybe('net-signal-save')?.addEventListener('click', () => {
      const val = maybe<HTMLInputElement>('net-signal-url')?.value ?? '';
      this.cb.onNetSignalSave?.(val);
    });
    maybe('net-signal-test')?.addEventListener('click', () => {
      const val = maybe<HTMLInputElement>('net-signal-url')?.value ?? '';
      this.cb.onNetSignalTest?.(val);
    });
    maybe('net-signal-reset')?.addEventListener('click', () => {
      this.cb.onNetSignalReset?.();
    });
    const roomInput = maybe<HTMLInputElement>('net-room-input');
    if (roomInput) {
      roomInput.addEventListener('input', () => {
        const clean = normalizeRoomCode(roomInput.value);
        if (roomInput.value !== clean) roomInput.value = clean;
        this.syncNetJoinButton();
      });
      roomInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (normalizeRoomCode(roomInput.value).length === ROOM_CODE_LENGTH) this.cb.onNetJoinRoom();
      });
    }
  }

  private async copyText(text: string, fallbackId?: string): Promise<void> {
    const val = text.trim();
    if (!val) { this.toast('暂无可复制的内容'); return; }
    try {
      await navigator.clipboard.writeText(val);
      this.toast('已复制到剪贴板');
      return;
    } catch { /* fall back to selection copy */ }
    const el = fallbackId ? maybe<HTMLInputElement | HTMLTextAreaElement>(fallbackId) : null;
    if (el) {
      el.focus();
      el.select();
      try {
        document.execCommand('copy');
        this.toast('已复制到剪贴板');
        return;
      } catch { /* ignore */ }
    }
    this.toast('复制失败，请手动复制');
  }

  private async copyFrom(id: string): Promise<void> {
    const el = maybe<HTMLTextAreaElement>(id);
    if (!el) return;
    const val = el.value;
    if (!val) { this.toast('暂无可复制的内容'); return; }
    await this.copyText(val, id);
  }

  // ---------- screens / modals ----------
  showScreen(name: ScreenName): void {
    this.router.showScreen(name);
    this.bus.emit('screen:change', name);
  }

  showHud(on: boolean): void {
    toggleCls($('hud'), 'hidden', !on);
  }

  showModal(name: ModalName): void {
    this.router.showModal(name);
    this.bus.emit('modal:change', name);
  }

  anyModalOpen(): boolean {
    return this.router.anyModalOpen();
  }

  toast(msg: string): void {
    showToast(msg);
  }

  // ---------- broadcast / combat transient ----------
  announcer(text: string, kind: AnnouncerKind, sub?: string, holdMs = 900): void {
    this.hud.feed.announcer(text, kind, sub, holdMs);
  }

  flash(color: string, alpha: number, dur: number): void {
    this.hud.feed.flash(color, alpha, dur);
  }

  damageNumber(px: number, py: number, text: string, kind: string, dirX = 0, dirY = -12): void {
    this.hud.feed.damageNumber(px, py, text, kind, dirX, dirY);
  }

  /** Screen-edge arc pointing toward an incoming hit. `angle` is radians from screen centre to the attacker. */
  hitDir(angle: number, blocked: boolean, heavy: boolean): void {
    this.hud.feed.hitDir(angle, blocked, heavy);
  }

  setVignetteLow(on: boolean): void {
    this.hud.feed.setVignetteLow(on);
  }

  /** 事件流：播报关键战斗事件（最多同时显示 3 条，自动淡出） */
  pushFeed(text: string, kind: FeedKind = 'info'): void {
    this.hud.pushFeed(text, kind);
  }

  setPing(ms: number | null, extra?: { jitter?: number }): void {
    this.hud.setPing(ms, extra);
  }

  // ---------- field HUD / hint / map name ----------
  updateFieldHud(
    field: {
      sudden: number;
      obj: { state: string; prog: number; owner: number; t: number } | null;
      ctrl: { alive: boolean; hp: number; maxHp: number; respawnT: number } | null;
    } | null,
    pve: { wave: number; kills: number; risk: number } | null,
    ruleText: string | null,
  ): void {
    this.hud.updateField(field, pve, ruleText);
  }

  setHint(text: string | null, kind: 'cooldown' | 'resource' | 'guard' | 'info' = 'info'): void {
    this.hud.feed.setHint(text, kind);
  }

  setMapName(name: string, en?: string): void {
    this.hud.feed.setMapName(name, en);
  }

  // ---------- select screen ----------
  renderSelectHeader(h: SelectHeader): void {
    this.select.renderHeader(h);
  }

  renderMechSelect(selectedIdx: number, detailMech: MechId, showCards: boolean, selectedCore?: Exclude<CoreId, 'none'>): void {
    this.select.renderMechSelect(selectedIdx, detailMech, showCards, selectedCore);
  }

  renderDifficulty(selected: number): void {
    this.select.renderDifficulty(selected);
  }

  renderMaps(selected: number, step: SelectHeader | null): void {
    this.map.render(selected, step);
  }

  // ---------- VS / result ----------
  showVs(p1: MechId, p2: MechId, mapId: MapId, p2Tag: string, bestOf = 3): void {
    this.result.showVs(p1, p2, mapId, p2Tag, bestOf);
  }

  hideVs(): void {
    this.result.hideVs();
  }

  showResult(v: ResultView): void {
    this.result.render(v);
    this.showScreen('result');
  }

  // ---------- HUD ----------
  setHudMechs(p1: MechId, p2: MechId, p2Tag: string): void {
    const km = this.settingsPanel.getSettings().keymap;
    this.hud.setMechs(p1, p2, p2Tag, km);
    this.bus.emit('hud:mechs', { p1, p2, p2Tag });
  }

  updateHud(h: HudData): void {
    this.hud.update(h, this.settingsPanel.getSettings().keymap);
  }

  // ---------- online modal ----------
  setNetTab(tab: 'host' | 'join'): void {
    for (const t of Array.from(document.querySelectorAll<HTMLButtonElement>('.net-tab'))) {
      toggleCls(t, 'active', t.dataset.tab === tab);
    }
    toggleCls($('net-host'), 'hidden', tab !== 'host');
    toggleCls($('net-join'), 'hidden', tab !== 'join');
  }

  setNetBestOf(bo: 3 | 5): void {
    for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#net-bestof button'))) {
      toggleCls(b, 'on', b.dataset.bo === String(bo));
    }
  }

  /** BO format badge shown in the mech-select and map-select headers. */
  setFormatHint(text: string): void {
    setText($('select-format'), text);
    setText($('map-format'), text);
  }

  /** Round / match score line shown at the top of the pause modal. */
  setPauseMeta(text: string): void {
    setText($('pause-meta'), text);
  }

  setOnlineStatus(text: string, kind: 'ok' | 'err' | null = null): void {
    const el = $('net-status');
    el.textContent = text;
    el.classList.remove('ok', 'err');
    if (kind === 'ok') el.classList.add('ok');
    if (kind === 'err') el.classList.add('err');
  }

  setNetValue(id: string, value: string): void {
    const el = maybe<HTMLTextAreaElement>(id);
    if (el) el.value = value;
  }

  getNetValue(id: string): string {
    const el = maybe<HTMLTextAreaElement>(id);
    return el ? el.value.trim() : '';
  }

  /** 显示 / 隐藏房主房间码区（code 为 null 时隐藏并复位）。 */
  setNetRoomCode(code: string | null, link?: string): void {
    const box = maybe('net-room-host-box');
    const codeEl = maybe('net-room-code');
    const linkEl = maybe<HTMLInputElement>('net-room-link');
    if (code) {
      if (box) box.classList.remove('hidden');
      if (codeEl) codeEl.textContent = code;
      if (linkEl) linkEl.value = link ?? code;
    } else {
      if (box) box.classList.add('hidden');
      if (codeEl) codeEl.textContent = '----';
      if (linkEl) linkEl.value = '';
    }
  }

  /** 房间码流程里的状态行（host：房主等待区；join：客机输入区下方）。 */
  setNetRoomHint(target: 'host' | 'join', text: string, kind: 'ok' | 'err' | null = null): void {
    const el = maybe(target === 'host' ? 'net-room-hint' : 'net-room-join-hint');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('ok', 'err');
    if (kind === 'ok') el.classList.add('ok');
    if (kind === 'err') el.classList.add('err');
  }

  /** 读取客机输入的 4 位房间码（已归一化）。 */
  getNetRoomCode(): string {
    const el = maybe<HTMLInputElement>('net-room-input');
    return normalizeRoomCode(el?.value ?? '');
  }

  /** 填入客机房间码输入框并同步「加入房间」按钮可用态。 */
  setNetRoomCodeInput(code: string): void {
    const el = maybe<HTMLInputElement>('net-room-input');
    if (!el) return;
    el.value = normalizeRoomCode(code);
    this.syncNetJoinButton();
  }

  /** 设置联机弹窗内的自定义信令服务地址输入框与提示。 */
  setSignalConfigUrl(url: string): void {
    const el = maybe<HTMLInputElement>('net-signal-url');
    if (el) el.value = url;
  }

  setSignalConfigHint(text: string, kind: 'ok' | 'err' | null = null): void {
    const el = maybe('net-signal-hint');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('ok', 'err');
    if (kind === 'ok') el.classList.add('ok');
    if (kind === 'err') el.classList.add('err');
  }

  private syncNetJoinButton(): void {
    const btn = maybe<HTMLButtonElement>('net-join-room');
    if (!btn) return;
    const el = maybe<HTMLInputElement>('net-room-input');
    btn.disabled = normalizeRoomCode(el?.value ?? '').length !== ROOM_CODE_LENGTH;
  }

  /** 展开当前页签（或指定页签）的手动信令码兜底区。 */
  expandNetManual(tab?: 'host' | 'join'): void {
    const hostHidden = maybe('net-host')?.classList.contains('hidden') ?? false;
    const cur: 'host' | 'join' = tab ?? (hostHidden ? 'join' : 'host');
    const el = maybe<HTMLDetailsElement>(cur === 'host' ? 'net-manual-host' : 'net-manual-join');
    if (el) el.open = true;
  }

  resetOnlineFields(): void {
    for (const id of ['net-offer', 'net-answer-in', 'net-offer-in', 'net-answer-out']) {
      const el = maybe<HTMLTextAreaElement>(id);
      if (el) el.value = '';
    }
    this.setNetRoomCode(null);
    const roomInput = maybe<HTMLInputElement>('net-room-input');
    if (roomInput) roomInput.value = '';
    this.setNetRoomHint('host', '等待对方输入房间码…', null);
    this.setNetRoomHint('join', '房间码由 4 位字母 / 数字组成（不含 0 O 1 I）', null);
    for (const id of ['net-manual-host', 'net-manual-join']) {
      const d = maybe<HTMLDetailsElement>(id);
      if (d) d.open = false;
    }
    this.syncNetJoinButton();
    this.setOnlineStatus('未连接', null);
  }

  setOnlineButtonsDisabled(disabled: boolean): void {
    for (const id of ['net-gen-offer', 'net-accept-answer', 'net-gen-answer', 'net-create-room']) {
      const el = maybe<HTMLButtonElement>(id);
      if (el) el.disabled = disabled;
    }
    const join = maybe<HTMLButtonElement>('net-join-room');
    if (join) {
      join.disabled = disabled
        || normalizeRoomCode(maybe<HTMLInputElement>('net-room-input')?.value ?? '').length !== ROOM_CODE_LENGTH;
    }
  }
}
