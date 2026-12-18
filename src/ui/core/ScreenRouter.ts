/**
 * ScreenRouter：全屏界面（title / select / map / result / records / career / editor）
 * 与 UI 自持弹窗（settings / help / online / pause）的显隐路由。
 */
export type ScreenName = 'title' | 'select' | 'map' | 'result' | 'records' | 'career' | 'editor' | 'ending' | null;
export type ModalName = 'settings' | 'help' | 'online' | 'pause' | null;

const SCREEN_IDS = [
  'screen-title', 'screen-select', 'screen-map', 'screen-result',
  'screen-records', 'screen-career', 'screen-editor', 'screen-ending',
] as const;

const MODAL_IDS = ['modal-settings', 'modal-help', 'modal-online', 'modal-pause'] as const;

export class ScreenRouter {
  private _current: ScreenName = 'title';
  private _modal: ModalName = null;
  private readonly screens = new Map<string, HTMLElement>();
  private readonly modals = new Map<string, HTMLElement>();

  constructor() {
    for (const id of SCREEN_IDS) {
      const el = document.getElementById(id);
      if (el) this.screens.set(id, el);
    }
    for (const id of MODAL_IDS) {
      const el = document.getElementById(id);
      if (el) this.modals.set(id, el);
    }
  }

  get screen(): ScreenName { return this._current; }
  get modal(): ModalName { return this._modal; }

  showScreen(name: ScreenName): void {
    this._current = name;
    for (const [id, el] of this.screens) {
      const on = name !== null && id === `screen-${name}`;
      if (el.classList.contains('active') !== on) el.classList.toggle('active', on);
      if (el.classList.contains('hidden') === on) el.classList.toggle('hidden', !on);
    }
  }

  showModal(name: ModalName): void {
    this._modal = name;
    for (const [id, el] of this.modals) {
      const on = name !== null && id === `modal-${name}`;
      if (el.classList.contains('hidden') === on) el.classList.toggle('hidden', !on);
    }
  }

  anyModalOpen(): boolean {
    for (const el of this.modals.values()) {
      if (!el.classList.contains('hidden')) return true;
    }
    return false;
  }
}
