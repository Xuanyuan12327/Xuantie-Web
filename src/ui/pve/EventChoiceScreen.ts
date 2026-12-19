/**
 * EventChoiceScreen：叙事抉择事件界面（S19）。
 * 通过 MountRoot 动态挂载，全部框体/按钮随 i18n locale 自动切换重绘。
 */
import { getLocale, t } from '../../i18n';
import { locEvent } from '../../i18n/contentLocales';
import type { Act1EventDef } from '../../pve/Act1Content';
import type { CatalogEventDef, CatalogEventOption } from '../../pve/BuildCatalog';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface EventChoiceScreenOptions {
  event: Act1EventDef | CatalogEventDef;
  onChoose: (optionIdx: 0 | 1) => void;
  doc?: Document;
}

export function mountEventChoiceScreen(opts: EventChoiceScreenOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'event-choice-screen',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-overlay sa-event-choice';

      const evLoc = locEvent(opts.event, getLocale());

      const heading = doc.createElement('div');
      heading.className = 'sa-event-kicker';
      heading.textContent = t('pve.eventTitle');

      const title = doc.createElement('h2');
      title.textContent = evLoc.title;

      const desc = doc.createElement('p');
      desc.textContent = evLoc.desc;

      const choices = doc.createElement('div');
      choices.className = 'sa-event-options';

      opts.event.options.forEach((opt, idx) => {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'sa-event-btn';
        btn.dataset.optionId = opt.id;
        const lbl = doc.createElement('strong');
        lbl.textContent = evLoc.optLabels[idx] ?? opt.label;
        btn.appendChild(lbl);

        const tags: string[] = [];
        if (opt.shardsDelta > 0) tags.push(t('event.shardsGain', { val: opt.shardsDelta }));
        else if (opt.shardsDelta < 0) tags.push(t('event.shardsCost', { val: Math.abs(opt.shardsDelta) }));
        if (opt.hpRatioDelta > 0) tags.push(t('event.hpGain', { val: Math.round(opt.hpRatioDelta * 100) }));
        else if (opt.hpRatioDelta < 0) tags.push(t('event.hpCost', { val: Math.round(Math.abs(opt.hpRatioDelta) * 100) }));
        if (opt.grantRandomCard) tags.push(t('event.cardReward'));
        if (opt.grantRelic) tags.push(t('event.relicReward'));
        if ((opt as CatalogEventOption).curseTag) tags.push(t('event.curseRisk'));
        if (tags.length > 0) {
          const pillRow = doc.createElement('span');
          pillRow.className = 'sa-event-tags';
          pillRow.textContent = tags.join(' · ');
          btn.appendChild(pillRow);
        }

        btn.addEventListener('click', () => opts.onChoose(idx as 0 | 1));
        choices.appendChild(btn);
      });

      container.append(heading, title, desc, choices);
    },
    opts.doc,
  );
}
