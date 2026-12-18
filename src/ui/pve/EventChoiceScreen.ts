/**
 * EventChoiceScreen：叙事抉择事件界面（S19）。
 * 通过 MountRoot 动态挂载，全部框体/按钮随 i18n locale 自动切换重绘。
 */
import { t } from '../../i18n';
import type { Act1EventDef } from '../../pve/Act1Content';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface EventChoiceScreenOptions {
  event: Act1EventDef;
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

      const heading = doc.createElement('div');
      heading.className = 'sa-event-kicker';
      heading.textContent = t('pve.eventTitle');

      const title = doc.createElement('h2');
      title.textContent = opts.event.title;

      const desc = doc.createElement('p');
      desc.textContent = opts.event.desc;

      const choices = doc.createElement('div');
      choices.className = 'sa-event-options';

      opts.event.options.forEach((opt, idx) => {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.dataset.optionId = opt.id;
        btn.textContent = opt.label;
        btn.addEventListener('click', () => opts.onChoose(idx as 0 | 1));
        choices.appendChild(btn);
      });

      container.append(heading, title, desc, choices);
    },
    opts.doc,
  );
}
