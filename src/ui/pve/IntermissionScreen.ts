/**
 * IntermissionScreen：幕间整备站界面（S19）。
 * 支持独立玩家账本维修 / 刷新 / 买卡 / 升阶 / 买遗物 / 净化 / 准备下一幕，并响应语言切换重绘。
 */
import { t } from '../../i18n';
import type { Act1RelicDef } from '../../pve/Act1Content';
import type { RuleCardDef } from '../../combat/rules/BuildRuleEngine';
import {
  rerollCost,
  SHOP_COSTS,
  type PlayerEconomy,
} from '../../pve/RunMapGraph';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface IntermissionScreenOptions {
  act: number;
  player: PlayerEconomy;
  shopCards: RuleCardDef[];
  shopRelic: Act1RelicDef | null;
  onRepair: () => void;
  onReroll: () => void;
  onBuyCard: (cardId: string) => void;
  onUpgradeCard: (cardId: string) => void;
  onPurgeCard: (cardId: string) => void;
  onBuyRelic: (relicId: string) => void;
  onBuyConsumable: (itemId: string) => void;
  onReady: () => void;
  doc?: Document;
}

export function mountIntermissionScreen(opts: IntermissionScreenOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'intermission-screen',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-overlay sa-intermission';

      const header = doc.createElement('div');
      header.className = 'sa-intermission-header';
      const title = doc.createElement('h2');
      title.textContent = t('pve.intermissionTitle', { act: opts.act });
      const wallet = doc.createElement('span');
      wallet.dataset.role = 'shards';
      wallet.textContent = `${t('common.shards')}: ${opts.player.shards}`;
      header.append(title, wallet);
      container.appendChild(header);

      const actions = doc.createElement('div');
      actions.className = 'sa-shop-actions';

      const mkBtn = (label: string, testId: string, disabled: boolean, handler: () => void): HTMLButtonElement => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.dataset.action = testId;
        b.disabled = disabled;
        b.textContent = label;
        b.addEventListener('click', handler);
        return b;
      };

      actions.appendChild(
        mkBtn(
          t('shop.repair', { cost: SHOP_COSTS.repair }),
          'repair',
          opts.player.shards < SHOP_COSTS.repair,
          opts.onRepair,
        ),
      );
      const rc = rerollCost(opts.player);
      actions.appendChild(
        mkBtn(
          t('shop.reroll', { cost: rc }),
          'reroll',
          opts.player.shards < rc,
          opts.onReroll,
        ),
      );
      actions.appendChild(
        mkBtn(
          t('shop.buyConsumable', { cost: SHOP_COSTS.buyConsumable }),
          'buy-consumable',
          opts.player.shards < SHOP_COSTS.buyConsumable,
          () => opts.onBuyConsumable('repair_kit'),
        ),
      );

      for (const card of opts.shopCards) {
        const owned = opts.player.cards.some((c) => c.id === card.id);
        actions.appendChild(
          mkBtn(
            `${card.name} · ${t('shop.buyCard', { cost: SHOP_COSTS.buyCard })}`,
            `buy-card:${card.id}`,
            owned || opts.player.shards < SHOP_COSTS.buyCard,
            () => opts.onBuyCard(card.id),
          ),
        );
      }

      if (opts.shopRelic) {
        const ownedRelic = opts.player.relics.includes(opts.shopRelic.id);
        actions.appendChild(
          mkBtn(
            `${opts.shopRelic.name} · ${t('shop.buyRelic', { cost: SHOP_COSTS.buyRelic })}`,
            `buy-relic:${opts.shopRelic.id}`,
            ownedRelic || opts.player.shards < SHOP_COSTS.buyRelic,
            () => opts.onBuyRelic(opts.shopRelic!.id),
          ),
        );
      }

      for (const owned of opts.player.cards) {
        const upgradeCost = owned.tier === 1 ? SHOP_COSTS.upgradeMk2 : SHOP_COSTS.upgradeMk3;
        actions.appendChild(
          mkBtn(
            `${owned.id} Mk.${owned.tier} · ${t('shop.upgrade', { cost: upgradeCost })}`,
            `upgrade-card:${owned.id}`,
            owned.tier >= 3 || opts.player.shards < upgradeCost,
            () => opts.onUpgradeCard(owned.id),
          ),
        );
        actions.appendChild(
          mkBtn(
            `${owned.id} · ${t('shop.purge', { cost: SHOP_COSTS.purgeCard })}`,
            `purge-card:${owned.id}`,
            opts.player.shards < SHOP_COSTS.purgeCard,
            () => opts.onPurgeCard(owned.id),
          ),
        );
      }

      container.appendChild(actions);

      const readyBtn = mkBtn(t('pve.readyNext'), 'ready-next', false, opts.onReady);
      readyBtn.className = 'sa-ready-btn';
      container.appendChild(readyBtn);
    },
    opts.doc,
  );
}
