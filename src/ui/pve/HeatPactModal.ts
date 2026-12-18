/**
 * HeatPactModal：「天劫仪」动态 UI 弹窗（S28），通过 MountRoot 挂载并使用 i18n t()。
 */
import { t } from '../../i18n';
import { computeHeatRisk, HEAT_PACT_MODIFIERS } from '../../pve/HeatPact';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface HeatPactModalOptions {
  selectedIds: string[];
  onToggle: (id: string) => void;
  onConfirm: (riskLevel: number) => void;
  doc?: Document;
}

export function mountHeatPactModal(opts: HeatPactModalOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'heat-pact-modal',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-overlay sa-heat-pact';
      const summary = computeHeatRisk(opts.selectedIds);

      const title = doc.createElement('h2');
      title.textContent = `${t('heat.title')} · ${t('heat.riskBadge', { risk: summary.riskLevel })}`;
      container.appendChild(title);

      if (summary.hiddenFinaleUnlocked) {
        const finale = doc.createElement('div');
        finale.className = 'sa-heat-finale';
        finale.dataset.role = 'true-finale-unlocked';
        finale.textContent = t('heat.trueFinaleReady');
        container.appendChild(finale);
      }

      const list = doc.createElement('div');
      list.className = 'sa-heat-list';
      for (const mod of HEAT_PACT_MODIFIERS) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.dataset.modId = mod.id;
        const active = opts.selectedIds.includes(mod.id);
        btn.dataset.active = String(active);
        btn.textContent = `${t(mod.titleKey)} (+${mod.heatValue})`;
        btn.addEventListener('click', () => opts.onToggle(mod.id));
        list.appendChild(btn);
      }
      container.appendChild(list);

      const confirmBtn = doc.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.dataset.action = 'confirm-heat';
      confirmBtn.textContent = t('common.confirm');
      confirmBtn.addEventListener('click', () => opts.onConfirm(summary.riskLevel));
      container.appendChild(confirmBtn);
    },
    opts.doc,
  );
}
