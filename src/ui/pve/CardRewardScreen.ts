/**
 * CardRewardScreen：战役战斗胜利后的三选一规则卡界面（v3.0）。
 */
import { t } from '../../i18n';
import type { CatalogRuleCardDef } from '../../pve/BuildCatalog';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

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
        btn.dataset.cardId = card.id;
        btn.textContent = `${card.name} [${card.archetype}] · ${card.tierNotes[0]}`;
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
