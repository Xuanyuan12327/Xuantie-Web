/**
 * TelemetryConsentModal：首次启动隐私同意弹窗（S44），通过 MountRoot 挂载并使用 i18n t()。
 * 未明确点击「同意」前禁止发起任何网络遥测请求，且随时可拒。
 */
import { t } from '../../i18n';
import { setTelemetryConsent } from '../../sim/Analytics';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface TelemetryConsentModalOptions {
  onDecision: (accepted: boolean) => void;
  doc?: Document;
}

export function mountTelemetryConsentModal(opts: TelemetryConsentModalOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'telemetry-consent-modal',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-overlay sa-telemetry-modal';
      container.setAttribute?.('role', 'dialog');
      container.setAttribute?.('aria-modal', 'true');
      container.setAttribute?.('aria-labelledby', 'telemetry-title');
      container.setAttribute?.('aria-describedby', 'telemetry-description');

      const title = doc.createElement('h2');
      title.id = 'telemetry-title';
      title.textContent = t('telemetry.title');

      const desc = doc.createElement('p');
      desc.id = 'telemetry-description';
      desc.textContent = t('telemetry.desc');

      const acceptBtn = doc.createElement('button');
      acceptBtn.type = 'button';
      acceptBtn.dataset.action = 'telemetry-accept';
      acceptBtn.textContent = t('telemetry.accept');
      acceptBtn.addEventListener('click', () => {
        setTelemetryConsent('opted_in');
        opts.onDecision(true);
      });

      const declineBtn = doc.createElement('button');
      declineBtn.type = 'button';
      declineBtn.dataset.action = 'telemetry-decline';
      declineBtn.textContent = t('telemetry.decline');
      declineBtn.addEventListener('click', () => {
        setTelemetryConsent('opted_out');
        opts.onDecision(false);
      });

      container.append(title, desc, declineBtn, acceptBtn);
    },
    opts.doc,
  );
}
