/**
 * ArmoryModal：1.0 军械库、容错天赋、4 座机库主题、机甲涂装与七机档案图鉴弹窗（v3.0）。
 */
import type { MechId } from '../../config';
import { getLocale, t } from '../../i18n';
import { locArmoryItem, locMechArchive, locTalent } from '../../i18n/contentLocales';
import { meta } from '../../meta/Store';
import {
  ARMORY_ITEMS,
  computeCodexCompletion,
  HONOR_MILESTONES,
  isSkinUnlocked,
  MECH_UNLOCK_MILESTONES,
  MERCY_TALENTS,
  type HangarThemeId,
  type MercyTalentId,
} from '../../meta/ArmoryMeta';
import { MECH_SKIN_PRESETS } from '../../art/mechs/SkinPresets';
import { SEVEN_MECH_ARCHIVES } from '../../narrative/StoryContent';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface ArmoryModalOptions {
  selectedMech: MechId;
  equippedSkinId: string;
  onEquipSkin: (skinId: string) => void;
  onHangarChange: (theme: HangarThemeId) => void;
  onClose: () => void;
  doc?: Document;
}

export function mountArmoryModal(opts: ArmoryModalOptions): MountedScreenHandle {
  const handle: MountedScreenHandle = mountDynamicScreen(
    'armory-modal',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-overlay sa-armory-modal';
      const armory = meta.p.armory;
      const codex = computeCodexCompletion(armory);

      const header = doc.createElement('h2');
      header.textContent = `${t('armory.title')} · ${t('armory.codexPct', { pct: codex.pct })} · ${t('armory.coins', { coins: meta.p.coins })}`;
      container.appendChild(header);

      // 1) Mercy Talents (capped Lv.3)
      const talentHead = doc.createElement('h3');
      talentHead.textContent = t('armory.talents');
      container.appendChild(talentHead);
      const talentGrid = doc.createElement('div');
      talentGrid.className = 'sa-armory-grid';
      for (const td of MERCY_TALENTS) {
        const lv = armory.talents[td.id] ?? 0;
        const cost = lv < td.maxLevel ? td.costs[lv] : 0;
        const tl = locTalent(td.id, td.name, td.desc, getLocale());
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.dataset.talentId = td.id;
        btn.disabled = lv >= td.maxLevel || meta.p.coins < cost;
        btn.textContent = lv >= td.maxLevel
          ? `${tl.name} (${t('armory.maxLevel')}) — ${tl.desc}`
          : `${tl.name} Lv.${lv}/3 (${cost}) — ${tl.desc}`;
        btn.addEventListener('click', () => {
          if (meta.upgradeTalent(td.id as MercyTalentId)) handle.rerender();
        });
        talentGrid.appendChild(btn);
      }
      container.appendChild(talentGrid);

      // 2) Hangar Themes & Armory Skins
      const shopHead = doc.createElement('h3');
      shopHead.textContent = t('armory.shop');
      container.appendChild(shopHead);
      const shopGrid = doc.createElement('div');
      shopGrid.className = 'sa-armory-grid';
      for (const item of ARMORY_ITEMS) {
        const owned = armory.ownedArmoryIds.includes(item.id);
        const itemName = locArmoryItem(item.id, item.name, getLocale());
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.dataset.armoryItem = item.id;
        btn.disabled = !owned && meta.p.coins < item.cost;
        btn.textContent = owned
          ? `${itemName} [${t('armory.owned')}]`
          : `${itemName} (${t('armory.coins', { coins: item.cost })})`;
        btn.addEventListener('click', () => {
          if (owned && item.kind === 'hangar') {
            const theme = item.id.replace('hangar_', '') as HangarThemeId;
            armory.equippedHangar = theme;
            opts.onHangarChange(theme);
            handle.rerender();
          } else if (owned && item.kind === 'skin') {
            opts.onEquipSkin(item.id);
            handle.rerender();
          } else if (meta.buyArmory(item.id)) {
            if (item.kind === 'hangar') opts.onHangarChange(armory.equippedHangar);
            else if (item.kind === 'skin') opts.onEquipSkin(item.id);
            handle.rerender();
          }
        });
        shopGrid.appendChild(btn);
      }
      container.appendChild(shopGrid);

      // 3) Mech Skin Presets + Archives & Honors (Strictly requires ownership / honor unlock)
      const skinHead = doc.createElement('h3');
      skinHead.textContent = t('armory.skinsAndCodex');
      container.appendChild(skinHead);
      const skinGrid = doc.createElement('div');
      skinGrid.className = 'sa-armory-grid';

      const defaultBtn = doc.createElement('button');
      defaultBtn.type = 'button';
      defaultBtn.dataset.skinPreset = 'default';
      defaultBtn.textContent = `${t('armory.defaultSkin')}${!opts.equippedSkinId ? ` [${t('armory.equipped')}]` : ''}`;
      defaultBtn.addEventListener('click', () => {
        opts.onEquipSkin('');
        handle.rerender();
      });
      skinGrid.appendChild(defaultBtn);

      for (const sp of MECH_SKIN_PRESETS) {
        const unlocked = isSkinUnlocked(armory, sp.id);
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.dataset.skinPreset = sp.id;
        btn.disabled = !unlocked;
        const active = opts.equippedSkinId === sp.id;
        const suffix = !unlocked
          ? ` [${t('armory.locked')}]`
          : active
            ? ` [${t('armory.equipped')}]`
            : '';
        btn.textContent = `${locArmoryItem(sp.id, sp.name, getLocale())}${suffix}`;
        btn.addEventListener('click', () => {
          if (!isSkinUnlocked(armory, sp.id)) return;
          opts.onEquipSkin(sp.id);
          handle.rerender();
        });
        skinGrid.appendChild(btn);
      }
      container.appendChild(skinGrid);

      const dossier = locMechArchive(opts.selectedMech, SEVEN_MECH_ARCHIVES[opts.selectedMech], getLocale());
      const lore = doc.createElement('div');
      lore.className = 'sa-armory-lore';
      lore.textContent = `${dossier.codeName} · ${dossier.origin} — ${dossier.combatPhilosophy} (${dossier.loreNote}) | ${t('armory.milestones', { count: MECH_UNLOCK_MILESTONES.length })} · ${t('armory.honors', { cur: armory.unlockedHonors.length, total: HONOR_MILESTONES.length })}`;
      container.appendChild(lore);

      const closeBtn = doc.createElement('button');
      closeBtn.type = 'button';
      closeBtn.dataset.action = 'close-armory';
      closeBtn.textContent = t('common.back');
      closeBtn.addEventListener('click', opts.onClose);
      container.appendChild(closeBtn);
    },
    opts.doc,
  );
  return handle;
}
