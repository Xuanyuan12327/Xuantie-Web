import { t } from './i18n';

// Milestones rather than an invented download percentage. A stage can complete
// out of order (e.g. fonts already in the browser cache).
const STEPS = ['renderer', 'menu', 'systems', 'font', 'frame'] as const;
export type BootStep = typeof STEPS[number];
const done = new Set<BootStep>();
const root = document.getElementById('boot');
const fill = document.getElementById('boot-fill');
const label = document.getElementById('boot-label');
const count = document.getElementById('boot-count');

export function bootDone(step: BootStep): void {
  done.add(step);
  const next = STEPS.findIndex(id => !done.has(id));
  if (fill) fill.style.width = `${done.size / STEPS.length * 100}%`;
  if (count) count.textContent = `${done.size} / ${STEPS.length}`;
  if (label) label.textContent = next < 0 ? t('boot.ready') : t(`boot.step${next + 1}`);
}

/** Let input and the splash paint between expensive initialization tasks. */
export function bootPaint(): Promise<void> {
  return new Promise(resolve => {
    const fallback = window.setTimeout(resolve, 180);
    requestAnimationFrame(() => {
      clearTimeout(fallback);
      setTimeout(resolve, 0);
    });
  });
}

/** Large assets must not strand players on the loading screen. */
export async function bootOptional(task: Promise<unknown>, ms: number): Promise<void> {
  let timeout: number | undefined;
  try {
    await Promise.race([task, new Promise<void>(resolve => { timeout = window.setTimeout(resolve, ms); })]);
  } catch {
    // A failed font or artwork request leaves the system font and live stage available.
  } finally {
    clearTimeout(timeout);
  }
}

export async function bootFont(): Promise<void> {
  if (document.fonts) {
    await bootOptional(Promise.allSettled([
      document.fonts.load('500 16px "NotoSansSCBundled"'),
      document.fonts.load('700 36px "NotoSerifSCBundled"'),
      document.fonts.load('12px "FusionPixel"'),
    ]), 2600);
  }
  bootDone('font');
}

export async function bootReveal(fontReady: Promise<void>): Promise<void> {
  const art = document.getElementById('title-art') as HTMLImageElement | null;
  await Promise.all([fontReady, bootOptional(art?.decode() ?? Promise.resolve(), 2500)]);
  await bootPaint();
  bootDone('frame');
  if (!root) return;
  root.setAttribute('aria-hidden', 'true');
  root.classList.add('is-done');
  const remove = (): void => root.remove();
  root.addEventListener('transitionend', ev => {
    if (ev.target === root && ev.propertyName === 'opacity') remove();
  });
  window.setTimeout(remove, 360);
}
