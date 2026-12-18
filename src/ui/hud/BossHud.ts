/**
 * BossHud：顶部首领血条、韧性条、阶段指示、破韧提示及双人队友状态挂件（S19）。
 */
import type { BossMoveKind } from '../../pve/boss/BossDefs';
import { t } from '../../i18n';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

export interface TeammateHudBadge {
  callsign: string;
  hpRatio: number;
  shield: number;
  downed: boolean;
  bleedoutSec: number;
}

export interface BossHudState {
  name: string;
  hp: number;
  maxHp: number;
  posture: number;
  maxPosture: number;
  phase: 1 | 2;
  staggered: boolean;
  telegraphKind?: BossMoveKind | 'hazard' | 'area' | null;
  teammate?: TeammateHudBadge | null;
}

export function mountBossHud(
  getState: () => BossHudState,
  doc?: Document,
): MountedScreenHandle {
  return mountDynamicScreen(
    'boss-hud',
    (container) => {
      const d = container.ownerDocument;
      const st = getState();
      container.replaceChildren();
      container.className = 'sa-boss-hud';

      const hpPct = st.maxHp > 0 ? Math.max(0, Math.min(100, (st.hp / st.maxHp) * 100)) : 0;
      const posturePct = st.maxPosture > 0 ? Math.max(0, Math.min(100, (st.posture / st.maxPosture) * 100)) : 0;

      const title = d.createElement('div');
      title.className = 'sa-boss-title';
      title.textContent = `${st.name} · ${t('boss.phase', { phase: st.phase })}`;

      const hpBar = d.createElement('div');
      hpBar.className = 'sa-boss-hp-bar';
      hpBar.dataset.role = 'hp';
      hpBar.textContent = `${t('boss.hp')}: ${Math.round(st.hp)} / ${Math.round(st.maxHp)} (${Math.round(hpPct)}%)`;

      const postureBar = d.createElement('div');
      postureBar.className = 'sa-boss-posture-bar';
      postureBar.dataset.role = 'posture';
      postureBar.textContent = `${t('boss.posture')}: ${Math.round(posturePct)}%`;

      container.append(title, hpBar, postureBar);

      if (st.staggered) {
        const badge = d.createElement('div');
        badge.className = 'sa-boss-staggered';
        badge.dataset.role = 'staggered';
        badge.textContent = t('boss.staggered');
        container.appendChild(badge);
      }

      if (st.telegraphKind === 'parryable' || st.telegraphKind === 'unblockable' || st.telegraphKind === 'hazard') {
        const hint = d.createElement('div');
        hint.className = 'sa-boss-telegraph';
        hint.dataset.telegraph = st.telegraphKind;
        hint.textContent = st.telegraphKind === 'parryable' ? t('boss.parryableHint') : t('boss.hazardHint');
        container.appendChild(hint);
      }

      if (st.teammate) {
        const ally = d.createElement('div');
        ally.className = 'sa-teammate-badge';
        ally.dataset.role = 'teammate';
        const hpLabel = `${Math.round(st.teammate.hpRatio * 100)}%`;
        ally.textContent = st.teammate.downed
          ? `${st.teammate.callsign} DOWN (${st.teammate.bleedoutSec.toFixed(1)}s)`
          : `${st.teammate.callsign} HP ${hpLabel} · SHD ${Math.round(st.teammate.shield)}`;
        container.appendChild(ally);
      }
    },
    doc,
  );
}
