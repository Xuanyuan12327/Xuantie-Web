/**
 * Menus 门面（薄外观层）：保持与 main.ts 的既有契约不变，
 * 内部委派给 src/ui/menus/** 下的独立界面模块（标题 / 档案 / 生涯 / 工坊 / 弹层）。
 */
import type { DummyMode } from './training/Training';
import type { CustomMapData } from './editor/CustomMap';
import type { ShareCardData, ShareLayout } from './meta/ShareCard';
import { TitleScreen } from './ui/menus/TitleScreen';
import { RecordsScreen } from './ui/menus/RecordsScreen';
import { CareerScreen } from './ui/menus/CareerScreen';
import { EditorScreen } from './ui/menus/EditorScreen';
import { MenuModals, type TrainingPanelView, type ReplayBarView, type PveUpgradeView } from './ui/menus/Modals';

export type { TrainingPanelView, ReplayBarView, PveUpgradeView } from './ui/menus/Modals';
export { esc } from './ui/core/dom';

export interface MenuCallbacks {
  onOnboardStart?(): void;
  onOnboardSkip?(): void;
  onBackToTitle?(): void;
  onTrainingDummy?(mode: DummyMode): void;
  onTrainingInfHp?(v: boolean): void;
  onTrainingInfRes?(v: boolean): void;
  onTrainingHitbox?(v: boolean): void;
  onTrainingSpeed?(v: number): void;
  onTrainingPauseToggle?(): void;
  onTrainingStep?(): void;
  onTrainingReset?(): void;
  onTrainingSave?(): void;
  onTrainingLoad?(): void;
  onTrainingRecordToggle?(): void;
  onTrainingExit?(): void;
  onReplayPlay?(id: string): void;
  onPveRiskStart?(risk: number): void;
  onPveRiskBack?(): void;
  onPveUpgradePick?(id: string): void;
  onEditorPlay?(data: CustomMapData): void;
  onReplayBar?(action: 'play' | 'restart' | 'speed' | 'clean' | 'shot' | 'exit', value?: number): void;
  onSignalPick?(id: string): void;
  onSignalClose?(): void;
  onGuideSkip?(): void;
  onNetRulePreset?(id: string): void;
  onNetRuleLoad?(): void;
  onNetRuleCopy?(): void;
}

export class Menus {
  private readonly title: TitleScreen;
  private readonly records: RecordsScreen;
  private readonly career: CareerScreen;
  private readonly editor: EditorScreen;
  private readonly modals: MenuModals;

  constructor(cb: MenuCallbacks) {
    this.title = new TitleScreen({
      onOnboardStart: () => cb.onOnboardStart?.(),
      onOnboardSkip: () => cb.onOnboardSkip?.(),
    });
    this.records = new RecordsScreen({
      onBackToTitle: () => cb.onBackToTitle?.(),
      onReplayPlay: (id) => cb.onReplayPlay?.(id),
    });
    this.career = new CareerScreen({
      onBackToTitle: () => cb.onBackToTitle?.(),
      onProfileChanged: () => this.title.renderProfile(),
    });
    this.editor = new EditorScreen({
      onBackToTitle: () => cb.onBackToTitle?.(),
      onEditorPlay: (data) => cb.onEditorPlay?.(data),
    });
    this.modals = new MenuModals(cb);
    this.title.renderProfile();
  }

  // ---------- title / onboarding ----------
  renderTitleProfile(): void {
    this.title.renderProfile();
  }

  showOnboardCard(on: boolean): void {
    this.title.showOnboard(on);
  }

  // ---------- records / career / editor ----------
  renderRecords(tab: 'history' | 'stats' | 'replays'): void {
    this.records.render(tab);
  }

  renderCareer(): void {
    this.career.render();
  }

  openEditor(): void {
    this.editor.open();
  }

  /** 兼容旧契约：打开并渲染工坊 */
  renderEditor(): void {
    this.editor.open();
  }

  // ---------- training / replay / pve / share / signal / guide / net rule ----------
  showTrainPanel(on: boolean): void {
    this.modals.showTrainPanel(on);
  }

  renderTraining(v: TrainingPanelView): void {
    this.modals.renderTraining(v);
  }

  openPveRisk(sel = 0): void {
    this.modals.openPveRisk(sel);
  }

  closePveRisk(): void {
    this.modals.closePveRisk();
  }

  openPveUpgrade(v: PveUpgradeView): void {
    this.modals.openPveUpgrade(v);
  }

  closePveUpgrade(): void {
    this.modals.closePveUpgrade();
  }

  openShare(data: ShareCardData, layout: ShareLayout = 'landscape'): void {
    this.modals.openShare(data, layout);
  }

  closeShare(): void {
    this.modals.closeShare();
  }

  setReplayBar(v: ReplayBarView): void {
    this.modals.setReplayBar(v);
  }

  openSignalWheel(): void {
    this.modals.openSignalWheel();
  }

  closeSignalWheel(): void {
    this.modals.closeSignalWheel();
  }

  get signalOpen(): boolean {
    return this.modals.signalOpen;
  }

  showGuide(step: number, total: number, text: string): void {
    this.modals.showGuide(step, total, text);
  }

  hideGuide(): void {
    this.modals.hideGuide();
  }

  setNetRule(code: string, presetId: string | null): void {
    this.modals.setNetRule(code, presetId);
  }

  // ---------- modal stack ----------
  topModal(): 'pveRisk' | 'pveUpgrade' | 'share' | 'signal' | null {
    return this.modals.topModal();
  }

  anyOpen(): boolean {
    return this.modals.anyOpen();
  }

  /** Close the topmost owned modal; returns true when something was closed. */
  closeTop(): boolean {
    return this.modals.closeTop();
  }
}
