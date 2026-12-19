/**
 * CardRewardScreen：战役战斗胜利后的三选一规则卡界面（v3.0）。
 */
import { getLocale, t } from '../../i18n';
import { locCardName } from '../../i18n/contentLocales';
import {
  describeRuleCard,
  getArchetypeLabel,
  type CatalogRuleCardDef,
} from '../../pve/BuildCatalog';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';
import { createArchetypeBadge } from './UiBadges';

export interface CardRewardScreenOptions {
  choices: readonly CatalogRuleCardDef[];
  onPick: (cardId: string) => void;
  onSkip: () => void;
  doc?: Document;
}

export function mountCardRewardScreen(opts: CardRewardScreenOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'card-reward-screen',
    (container) => {
      const doc = container.ownerDocument;
      const loc = getLocale();
      container.replaceChildren();
      container.className = 'sa-overlay sa-card-reward';

      const title = doc.createElement('h2');
      title.textContent = t('cardReward.title');
      container.appendChild(title);

      const grid = doc.createElement('div');
      grid.className = 'sa-card-grid';

      for (const card of opts.choices) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'sa-card-btn sa-card-framed';
        btn.dataset.cardId = card.id;
        btn.dataset.archetype = card.archetype;

        const ribbon = doc.createElement('div');
        ribbon.className = 'sa-card-ribbon';
        const tierEl = doc.createElement('span');
        tierEl.className = 'sa-card-tier';
        tierEl.textContent = 'Mk.I';
        const tagEl = doc.createElement('span');
        tagEl.className = 'sa-card-tag';
        tagEl.textContent = getArchetypeLabel(card.archetype, loc);
        ribbon.append(tierEl, tagEl);

        const head = doc.createElement('div');
        head.className = 'sa-card-head';
        head.appendChild(createArchetypeBadge(doc, card.archetype));
        const nameEl = doc.createElement('strong');
        nameEl.textContent = locCardName(card.id, card.name, loc);
        head.appendChild(nameEl);

        const descEl = doc.createElement('div');
        descEl.className = 'sa-card-desc';
        descEl.textContent = describeRuleCard(card, 1, loc);

        btn.append(ribbon, head, descEl);
        btn.addEventListener('click', () => opts.onPick(card.id));
        grid.appendChild(btn);
      }
      container.appendChild(grid);

      const skipBtn = doc.createElement('button');
      skipBtn.type = 'button';
      skipBtn.dataset.action = 'skip-reward';
      skipBtn.textContent = t('cardReward.skip');
      skipBtn.addEventListener('click', opts.onSkip);
      container.appendChild(skipBtn);
    },
    opts.doc,
  );
}
