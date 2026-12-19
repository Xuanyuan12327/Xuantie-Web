/**
 * BossDialogueOverlay：Boss 战前 4–5 句短对话气泡覆盖层（S37）。
 * 支持一键跳过与“二周目自动跳过已读 Boss 对话”偏好，挂载至 #ui-root。
 */
import type { BossId } from '../../pve/boss/BossDefs';
import type { DialogueLine } from '../../narrative/StoryContent';
import { getLocale, t } from '../../i18n';
import { locDialogueLines } from '../../i18n/contentLocales';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';
import { bossPortraitUrl } from '../pve/UiBadges';

export interface BossDialogueOverlayOptions {
  bossId: BossId;
  lines: readonly DialogueLine[];
  seenBosses: Set<string>;
  autoSkipSeen: boolean;
  onComplete: (skipped: boolean) => void;
  doc?: Document;
}

export function mountBossDialogueOverlay(opts: BossDialogueOverlayOptions): MountedScreenHandle {
  // Respect user's auto-skip preference once the Boss dialogue has already been read
  if (opts.autoSkipSeen && opts.seenBosses.has(opts.bossId)) {
    opts.onComplete(true);
    return { rerender() {}, unmount() {} };
  }

  let index = 0;

  const finish = (skipped: boolean): void => {
    opts.seenBosses.add(opts.bossId);
    opts.onComplete(skipped);
  };

  const handle = mountDynamicScreen(
    'boss-dialogue-overlay',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-dialogue-bubble';
      const lines = locDialogueLines(opts.bossId, opts.lines, getLocale());
      const cur = lines[index];
      if (!cur) {
        finish(false);
        return;
      }

      const portrait = doc.createElement('img');
      portrait.className = 'sa-dialogue-portrait';
      portrait.src = bossPortraitUrl(opts.bossId);
      portrait.alt = cur.speaker;
      portrait.decoding = 'async';

      const content = doc.createElement('div');
      content.className = 'sa-dialogue-content';
      const speaker = doc.createElement('strong');
      speaker.className = 'sa-dialogue-speaker';
      speaker.textContent = cur.speaker;
      const body = doc.createElement('p');
      body.textContent = cur.text;
      content.append(speaker, body);

      const nextBtn = doc.createElement('button');
      nextBtn.type = 'button';
      nextBtn.dataset.action = 'dialogue-next';
      nextBtn.textContent = index + 1 < lines.length ? t('dialogue.next') : t('dialogue.startFight');
      nextBtn.addEventListener('click', () => {
        index++;
        if (index >= lines.length) finish(false);
        else handle.rerender();
      });

      const skipBtn = doc.createElement('button');
      skipBtn.type = 'button';
      skipBtn.dataset.action = 'dialogue-skip';
      skipBtn.textContent = t('dialogue.skip');
      skipBtn.addEventListener('click', () => finish(true));

      container.append(portrait, content, skipBtn, nextBtn);
    },
    opts.doc,
  );

  return handle;
}
