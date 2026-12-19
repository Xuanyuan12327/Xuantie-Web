/**
 * EndingScreen：通关结局页（S32）。
 * 支持普通结局（第 4 幕通关）与真结局（Risk 6 击败天枢·原初玄铁），
 * 展示构筑总览卡、可导出战绩分享摘要与演职员表。
 */
import { MECHS, type MechId } from '../../config';
import { getLocale, t } from '../../i18n';
import { locCardName, locCoreName, locMechName, locRelic } from '../../i18n/contentLocales';
import { findCatalogCard, RELIC_CATALOG, type CatalogRuleCardDef } from '../../pve/BuildCatalog';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';
import { createArchetypeBadge, createRelicBadge, endingVisualUrl } from './UiBadges';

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

      const hero = doc.createElement('div');
      hero.className = 'sa-ending-hero';
      const art = doc.createElement('img');
      art.className = 'sa-ending-art';
      art.src = endingVisualUrl(opts.summary.endingType);
      art.alt = opts.summary.endingType;
      art.decoding = 'async';
      const title = doc.createElement('h1');
      title.textContent = opts.summary.endingType === 'true'
        ? t('ending.trueTitle')
        : t('ending.normalTitle');
      hero.append(art, title);

      const buildTitle = doc.createElement('h3');
      buildTitle.textContent = t('ending.buildSummary');

      const stats = doc.createElement('div');
      stats.className = 'sa-ending-stats';
      const loc = getLocale();
      const mechName = locMechName(opts.summary.mech, MECHS[opts.summary.mech]?.name ?? opts.summary.mech, loc);
      const coreName = locCoreName(opts.summary.coreId, findCatalogCard(opts.summary.coreId)?.name ?? opts.summary.coreId, loc);
      stats.textContent = `${mechName} · ${coreName} · ${t('ending.riskLabel')} ${opts.summary.risk} · ${Math.round(opts.summary.clearSec)} ${t('ending.secUnit')} · ${opts.summary.cardIds.length} ${t('ending.cardsUnit')} · ${opts.summary.relicIds.length} ${t('ending.relicsUnit')}`;

      const chips = doc.createElement('div');
      chips.className = 'sa-ending-chips';
      for (const cid of opts.summary.cardIds.slice(0, 8)) {
        const c = findCatalogCard(cid) as CatalogRuleCardDef | undefined;
        const chip = doc.createElement('span');
        chip.className = 'sa-ending-chip';
        chip.appendChild(createArchetypeBadge(doc, c?.archetype ?? 'core_archetype'));
        const lbl = doc.createElement('span');
        lbl.textContent = locCardName(cid, c?.name ?? cid, loc);
        chip.appendChild(lbl);
        chips.appendChild(chip);
      }
      for (const rid of opts.summary.relicIds.slice(0, 6)) {
        const r = RELIC_CATALOG.find((x) => x.id === rid);
        const chip = doc.createElement('span');
        chip.className = 'sa-ending-chip';
        chip.appendChild(createRelicBadge(doc, rid, r?.rarity ?? 'common'));
        const lbl = doc.createElement('span');
        lbl.textContent = locRelic(rid, r?.name ?? rid, r?.desc ?? '', loc).name;
        chip.appendChild(lbl);
        chips.appendChild(chip);
      }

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

      container.append(hero, buildTitle, stats, chips, shareBtn, credits, homeBtn);
    },
    opts.doc,
  );
}
