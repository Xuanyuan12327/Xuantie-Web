/**
 * EndingScreen：通关结局页（S32）。
 * 支持普通结局（第 4 幕通关）与真结局（Risk 6 击败天枢·原初玄铁），
 * 展示构筑总览卡、可导出战绩分享摘要与演职员表。
 */
import type { MechId } from '../../config';
import { t } from '../../i18n';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface RunEndingSummary {
  endingType: 'normal' | 'true';
  mech: MechId;
  coreId: string;
  risk: number;
  clearSec: number;
  parries: number;
  cardIds: string[];
  relicIds: string[];
}

export function formatShareableRunSummary(summary: RunEndingSummary): string {
  return JSON.stringify({
    game: 'XUANTIE 1.0',
    ending: summary.endingType,
    mech: summary.mech,
    core: summary.coreId,
    risk: summary.risk,
    clearSec: Math.round(summary.clearSec),
    parries: summary.parries,
    cards: summary.cardIds.length,
    relics: summary.relicIds.length,
  });
}

export interface EndingScreenOptions {
  summary: RunEndingSummary;
  onExportShare?: (payload: string) => void;
  onReturnHome: () => void;
  doc?: Document;
}

export function mountEndingScreen(opts: EndingScreenOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'ending-screen',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-overlay sa-ending';
      container.dataset.endingType = opts.summary.endingType;

      const title = doc.createElement('h1');
      title.textContent = opts.summary.endingType === 'true'
        ? t('ending.trueTitle')
        : t('ending.normalTitle');

      const buildTitle = doc.createElement('h3');
      buildTitle.textContent = t('ending.buildSummary');

      const stats = doc.createElement('div');
      stats.className = 'sa-ending-stats';
      stats.textContent = `${opts.summary.mech.toUpperCase()} · ${opts.summary.coreId} · Risk ${opts.summary.risk} · ${Math.round(opts.summary.clearSec)}s · ${opts.summary.cardIds.length} cards · ${opts.summary.relicIds.length} relics`;

      const shareBtn = doc.createElement('button');
      shareBtn.type = 'button';
      shareBtn.dataset.action = 'export-share';
      shareBtn.textContent = t('ending.shareExport');
      shareBtn.addEventListener('click', () => {
        opts.onExportShare?.(formatShareableRunSummary(opts.summary));
      });

      const credits = doc.createElement('div');
      credits.className = 'sa-ending-credits';
      credits.textContent = t('ending.credits');

      const homeBtn = doc.createElement('button');
      homeBtn.type = 'button';
      homeBtn.dataset.action = 'return-home';
      homeBtn.textContent = t('ending.returnHome');
      homeBtn.addEventListener('click', opts.onReturnHome);

      container.append(title, buildTitle, stats, shareBtn, credits, homeBtn);
    },
    opts.doc,
  );
}
