/**
 * TitleScreen：主菜单的玩家档案卡（#title-profile）与新兵引导弹层（#title-onboard）。
 * 主菜单按钮的 data-action 由 UI 门面统一绑定，这里只处理档案与引导。
 */
import { onLocaleChange, t } from '../../i18n';
import { meta, TITLES, AVATARS, PLATES } from '../../meta/Store';
import { $, esc, toggleCls } from '../core/dom';
import { icon } from '../icons';
import { publicUrl } from '../../assetUrl';

export interface TitleCallbacks {
  onOnboardStart(): void;
  onOnboardSkip(): void;
}

export class TitleScreen {
  private readonly profileEl: HTMLElement;
  private readonly onboardEl: HTMLElement;

  constructor(private readonly cb: TitleCallbacks) {
    this.profileEl = $('title-profile');
    this.onboardEl = $('title-onboard');
    this.bindOnboard();
    onLocaleChange(() => this.renderProfile());
  }

  private bindOnboard(): void {
    $('onboard-start').addEventListener('click', () => this.cb.onOnboardStart());
    $('onboard-skip').addEventListener('click', () => this.cb.onOnboardSkip());
  }

  renderProfile(): void {
    const p = meta.p;
    const rawTitle = TITLES.find(ti => ti.id === p.equip.title)?.name;
    const title = !rawTitle || p.equip.title === 't_rookie' ? t('title.defaultPilotTitle') : rawTitle;
    const pilotName = p.name === '角斗士' ? t('title.defaultPilotName') : p.name;
    const av = AVATARS.find(a => a.id === p.equip.avatar)?.id ?? 'core';
    const plate = PLATES.find(x => x.id === p.equip.plate)?.color ?? '#9fb3da';
    const codex = meta.getCodexProgress();
    const avatarUrl = publicUrl(av === 'core' ? '/art/ui/brand/ui_crest_forge.svg' : `/art/ui/mechs/ui_helm_${av}.webp`);
    this.profileEl.innerHTML =
      `<img class="tp-av" src="${avatarUrl}" draggable="false" alt="">` +
      `<span class="tp-info"><span class="tp-name">${esc(pilotName)}</span><span class="tp-title" style="color:${plate}">${esc(title)}</span></span>` +
      `<span class="tp-meta"><span class="tp-coin">${icon('alloy', 16)}${esc(t('title.coins'))} <b>${p.coins}</b></span><span class="tp-lv">${esc(t('title.profileCodex', { pct: codex.pct }))}</span></span>`;
  }

  showOnboard(on: boolean): void {
    toggleCls(this.onboardEl, 'hidden', !on);
  }
}
