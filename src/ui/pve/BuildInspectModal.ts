/**
 * BuildInspectModal：局内构筑总览浮窗（M2-03）。
 * 随时在分支路线图、整备站或战斗按 B 查看：当前玄核、全部已获规则卡与阶数效果、遗物、天劫词缀与消耗品。
 */
import type { RuleCardDef } from '../../combat/rules/BuildRuleEngine';
import { getLocale, t } from '../../i18n';
import { locCardName, locCoreName, locRelic } from '../../i18n/contentLocales';
import {
  describeRuleCard,
  findCatalogCard,
  getArchetypeLabel,
  RELIC_CATALOG,
  type CatalogRuleCardDef,
} from '../../pve/BuildCatalog';
import { HEAT_PACT_MODIFIERS } from '../../pve/HeatPact';
import type { PlayerEconomy } from '../../pve/RunMapGraph';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';
import { createArchetypeBadge, createHeatBadge, createRelicBadge } from './UiBadges';

export interface BuildInspectModalOptions {
  core: RuleCardDef;
  player: PlayerEconomy;
  selectedHeatIds: readonly string[];
  riskLevel: number;
  onClose: () => void;
  doc?: Document;
}

export function mountBuildInspectModal(opts: BuildInspectModalOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'build-inspect-modal',
    (container) => {
      const doc = container.ownerDocument;
      const loc = getLocale();
      container.replaceChildren();
      container.className = 'sa-overlay sa-build-inspect';

      const header = doc.createElement('div');
      header.className = 'sa-intermission-header';
      const title = doc.createElement('h2');
      title.textContent = `${t('build.title')} · ${t('heat.riskBadge', { risk: opts.riskLevel })}`;
      const closeBtn = doc.createElement('button');
      closeBtn.type = 'button';
      closeBtn.dataset.action = 'close-build-inspect';
      closeBtn.className = 'sa-close-mini';
      closeBtn.textContent = t('build.close');
      closeBtn.addEventListener('click', opts.onClose);
      header.append(title, closeBtn);
      container.appendChild(header);

      const addSection = (heading: string): HTMLDivElement => {
        const sec = doc.createElement('div');
        sec.className = 'sa-build-section';
        const h3 = doc.createElement('h3');
        h3.textContent = heading;
        sec.appendChild(h3);
        container.appendChild(sec);
        return sec;
      };

      // 1. Active Core
      const coreSec = addSection(t('build.core'));
      const coreChip = doc.createElement('div');
      coreChip.className = 'sa-build-item is-core';
      coreChip.appendChild(createArchetypeBadge(doc, 'core_archetype'));
      const coreBody = doc.createElement('div');
      coreBody.className = 'sa-build-item-body';
      const coreName = doc.createElement('strong');
      coreName.textContent = locCoreName(opts.core.id, opts.core.name, loc);
      const coreDesc = doc.createElement('span');
      coreDesc.textContent = describeRuleCard(opts.core, 1, loc);
      coreBody.append(coreName, coreDesc);
      coreChip.appendChild(coreBody);
      coreSec.appendChild(coreChip);

      // 2. Owned Rule Cards
      const cardsSec = addSection(`${t('build.cards')} (${opts.player.cards.length})`);
      if (opts.player.cards.length === 0) {
        const empty = doc.createElement('div');
        empty.className = 'sa-build-empty';
        empty.textContent = t('build.empty');
        cardsSec.appendChild(empty);
      } else {
        const grid = doc.createElement('div');
        grid.className = 'sa-build-grid';
        for (const owned of opts.player.cards) {
          const def = findCatalogCard(owned.id) as CatalogRuleCardDef | undefined;
          const item = doc.createElement('div');
          item.className = `sa-build-item is-tier-${owned.tier}`;
          item.dataset.cardId = owned.id;
          item.appendChild(createArchetypeBadge(doc, def?.archetype ?? 'core_archetype'));
          const body = doc.createElement('div');
          body.className = 'sa-build-item-body';
          const top = doc.createElement('div');
          top.className = 'sa-build-item-top';
          const name = doc.createElement('strong');
          name.textContent = `${locCardName(owned.id, def?.name ?? owned.id, loc)} · Mk.${owned.tier}`;
          const tag = doc.createElement('span');
          tag.className = 'sa-card-tag';
          tag.textContent = getArchetypeLabel(def?.archetype ?? 'core_archetype', loc);
          top.append(name, tag);
          const desc = doc.createElement('span');
          desc.textContent = def ? describeRuleCard(def, owned.tier, loc) : '';
          body.append(top, desc);
          item.appendChild(body);
          grid.appendChild(item);
        }
        cardsSec.appendChild(grid);
      }

      // 3. Relics & Consumables
      const relicSec = addSection(`${t('build.relics')} (${opts.player.relics.length})`);
      if (opts.player.relics.length === 0 && opts.player.consumables.length === 0) {
        const empty = doc.createElement('div');
        empty.className = 'sa-build-empty';
        empty.textContent = t('build.empty');
        relicSec.appendChild(empty);
      } else {
        const grid = doc.createElement('div');
        grid.className = 'sa-build-grid';
        for (const rId of opts.player.relics) {
          const r = RELIC_CATALOG.find((x) => x.id === rId);
          const item = doc.createElement('div');
          item.className = 'sa-build-item';
          item.appendChild(createRelicBadge(doc, rId, r?.rarity ?? 'common'));
          const body = doc.createElement('div');
          body.className = 'sa-build-item-body';
          const rLoc = locRelic(rId, r?.name ?? rId, r?.desc ?? '', loc);
          const name = doc.createElement('strong');
          name.textContent = rLoc.name;
          const desc = doc.createElement('span');
          desc.textContent = rLoc.desc;
          body.append(name, desc);
          item.appendChild(body);
          grid.appendChild(item);
        }
        if (opts.player.consumables.length > 0) {
          const item = doc.createElement('div');
          item.className = 'sa-build-item';
          item.appendChild(createRelicBadge(doc, 'repair_kit', 'common'));
          const body = doc.createElement('div');
          body.className = 'sa-build-item-body';
          const name = doc.createElement('strong');
          name.textContent = `${t('build.consumables')} ×${opts.player.consumables.length}`;
          body.appendChild(name);
          item.appendChild(body);
          grid.appendChild(item);
        }
        relicSec.appendChild(grid);
      }

      // 4. Active Heat Modifiers
      if (opts.selectedHeatIds.length > 0) {
        const heatSec = addSection(`${t('build.heat')} (${opts.selectedHeatIds.length})`);
        const row = doc.createElement('div');
        row.className = 'sa-build-grid';
        for (const hid of opts.selectedHeatIds) {
          const mod = HEAT_PACT_MODIFIERS.find((m) => m.id === hid);
          if (!mod) continue;
          const item = doc.createElement('div');
          item.className = 'sa-build-item is-heat';
          item.appendChild(createHeatBadge(doc, mod.category, mod.heatValue));
          const body = doc.createElement('div');
          body.className = 'sa-build-item-body';
          const name = doc.createElement('strong');
          name.textContent = t(mod.titleKey);
          body.appendChild(name);
          item.appendChild(body);
          row.appendChild(item);
        }
        heatSec.appendChild(row);
      }
    },
    { doc: opts.doc, blocking: true },
  );
}
