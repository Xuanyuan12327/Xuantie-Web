/**
 * IntermissionScreen：幕间整备站界面（S19）。
 * 支持独立玩家账本维修 / 刷新 / 买卡 / 升阶 / 买遗物 / 净化 / 准备下一幕，并响应语言切换重绘。
 */
import { getLocale, t } from '../../i18n';
import { locCardName, locRelic } from '../../i18n/contentLocales';
import type { Act1RelicDef } from '../../pve/Act1Content';
import type { RuleCardDef } from '../../combat/rules/BuildRuleEngine';
import type { RuleTier } from '../../combat/rules/RuleEvents';
import {
  describeRuleCard,
  findCatalogCard,
  type CatalogRelicDef,
  type CatalogRuleCardDef,
} from '../../pve/BuildCatalog';
import {
  rerollCost,
  SHOP_COSTS,
  type PlayerEconomy,
} from '../../pve/RunMapGraph';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';
import { createArchetypeBadge, createRelicBadge } from './UiBadges';

export interface IntermissionScreenOptions {
  act: number;
  player: PlayerEconomy;
  shopCards: RuleCardDef[];
  shopRelic: Act1RelicDef | null;
  shopRelics?: readonly Act1RelicDef[];
  onRepair: () => void;
  onReroll: () => void;
  onBuyCard: (cardId: string) => void;
  onUpgradeCard: (cardId: string) => void;
  onPurgeCard: (cardId: string) => void;
  onBuyRelic: (relicId: string) => void;
  onBuyConsumable: (itemId: string) => void;
  onInspectBuild?: () => void;
  onReady: () => void;
  doc?: Document;
}

export function mountIntermissionScreen(opts: IntermissionScreenOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'intermission-screen',
    (container) => {
      const doc = container.ownerDocument;
      const loc = getLocale();
      container.replaceChildren();
      container.className = 'sa-overlay sa-intermission';

      const header = doc.createElement('div');
      header.className = 'sa-intermission-header';
      const title = doc.createElement('h2');
      title.textContent = t('pve.intermissionTitle', { act: opts.act });
      const headRight = doc.createElement('div');
      headRight.className = 'sa-header-tools';
      const wallet = doc.createElement('span');
      wallet.dataset.role = 'shards';
      wallet.textContent = `${t('common.shards')}: ${opts.player.shards}`;
      headRight.appendChild(wallet);
      if (opts.onInspectBuild) {
        const inspectBtn = doc.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'sa-inspect-btn';
        inspectBtn.dataset.action = 'inspect-build';
        inspectBtn.textContent = t('build.inspectBtn', { count: opts.player.cards.length });
        inspectBtn.addEventListener('click', opts.onInspectBuild);
        headRight.appendChild(inspectBtn);
      }
      header.append(title, headRight);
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
        const eff = describeRuleCard(card, 1, loc);
        const arch = (card as CatalogRuleCardDef).archetype ?? 'core_archetype';
        const btn = mkBtn('', `buy-card:${card.id}`, owned || opts.player.shards < SHOP_COSTS.buyCard, () => opts.onBuyCard(card.id));
        btn.className = 'sa-shop-rich-btn';
        const head = doc.createElement('div');
        head.className = 'sa-card-head';
        head.appendChild(createArchetypeBadge(doc, arch));
        const lbl = doc.createElement('strong');
        lbl.textContent = `${locCardName(card.id, card.name, loc)} · ${t('shop.buyCard', { cost: SHOP_COSTS.buyCard })}`;
        head.appendChild(lbl);
        btn.appendChild(head);
        if (eff) {
          const d = doc.createElement('span');
          d.className = 'sa-card-desc';
          d.textContent = eff;
          btn.appendChild(d);
        }
        actions.appendChild(btn);
      }

      const relicStock = opts.shopRelics && opts.shopRelics.length > 0
        ? opts.shopRelics
        : (opts.shopRelic ? [opts.shopRelic] : []);
      for (const relic of relicStock) {
        const ownedRelic = opts.player.relics.includes(relic.id);
        const rarity = (relic as CatalogRelicDef).rarity ?? 'common';
        const btn = mkBtn('', `buy-relic:${relic.id}`, ownedRelic || opts.player.shards < SHOP_COSTS.buyRelic, () => opts.onBuyRelic(relic.id));
        btn.className = 'sa-shop-rich-btn';
        const head = doc.createElement('div');
        head.className = 'sa-card-head';
        head.appendChild(createRelicBadge(doc, relic.id, rarity));
        const rl = locRelic(relic.id, relic.name, relic.desc, loc);
        const lbl = doc.createElement('strong');
        lbl.textContent = `${rl.name} · ${t('shop.buyRelic', { cost: SHOP_COSTS.buyRelic })}`;
        head.appendChild(lbl);
        const desc = doc.createElement('span');
        desc.className = 'sa-card-desc';
        desc.textContent = rl.desc;
        btn.append(head, desc);
        actions.appendChild(btn);
      }

      for (const owned of opts.player.cards) {
        const upgradeCost = owned.tier === 1 ? SHOP_COSTS.upgradeMk2 : SHOP_COSTS.upgradeMk3;
        const cardDef = findCatalogCard(owned.id);
        const cardName = locCardName(owned.id, cardDef?.name ?? owned.id, loc);
        const arch = (cardDef as CatalogRuleCardDef | undefined)?.archetype ?? 'core_archetype';
        const nextTier = Math.min(3, owned.tier + 1) as RuleTier;
        const curDesc = cardDef ? describeRuleCard(cardDef, owned.tier, loc) : '';
        const nextDesc = cardDef ? describeRuleCard(cardDef, nextTier, loc) : '';
        const upBtn = mkBtn('', `upgrade-card:${owned.id}`, owned.tier >= 3 || opts.player.shards < upgradeCost, () => opts.onUpgradeCard(owned.id));
        upBtn.className = 'sa-shop-rich-btn';
        const head = doc.createElement('div');
        head.className = 'sa-card-head';
        head.appendChild(createArchetypeBadge(doc, arch));
        const lbl = doc.createElement('strong');
        lbl.textContent = `${cardName} Mk.${owned.tier} → Mk.${nextTier} · ${t('shop.upgrade', { cost: upgradeCost })}`;
        head.appendChild(lbl);
        upBtn.appendChild(head);
        if (owned.tier < 3 && nextDesc) {
          const delta = doc.createElement('span');
          delta.className = 'sa-upgrade-delta';
          delta.textContent = `▲ ${nextDesc}`;
          if (curDesc) {
            const cur = doc.createElement('span');
            cur.className = 'sa-card-desc';
            cur.textContent = curDesc;
            upBtn.appendChild(cur);
          }
          upBtn.appendChild(delta);
        }
        actions.appendChild(upBtn);
        actions.appendChild(
          mkBtn(
            `${cardName} · ${t('shop.purge', { cost: SHOP_COSTS.purgeCard })}`,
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
