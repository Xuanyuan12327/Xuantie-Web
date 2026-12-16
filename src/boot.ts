/**
 * Boot overlay driver. The overlay markup + inline styles live in index.html so it paints
 * before the module loads; this file advances it through the real init milestones (renderer,
 * menu scene, systems, pixel font, first rendered frame) and fades it out afterwards.
 */
export type BootStep = 'renderer' | 'menu' | 'systems' | 'font' | 'frame';

const STEPS: { id: BootStep; label: string; weight: number }[] = [
  { id: 'renderer', label: '初始化渲染管线', weight: 22 },
  { id: 'menu', label: '构建主界面场景', weight: 30 },
  { id: 'systems', label: '初始化输入与界面', weight: 16 },
  { id: 'font', label: '载入像素字体', weight: 10 },
  { id: 'frame', label: '渲染首帧', weight: 22 },
];

const root = document.getElementById('boot');
const fill = document.getElementById('boot-fill');
const pctEl = document.getElementById('boot-pct');
const labelEl = document.getElementById('boot-label');
const done = new Set<BootStep>();

function render(): void {
  if (!root) return;
  const next = STEPS.find((s) => !done.has(s.id));
  const pct = STEPS.reduce((sum, s) => sum + (done.has(s.id) ? s.weight : 0), 0);
  if (fill) fill.style.width = `${pct}%`;
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (labelEl) labelEl.textContent = next ? next.label : '准备就绪';
  root.classList.toggle('is-ready', !next);
}

/** Resolves after the browser had a chance to paint (raced with a timer for throttled background tabs). */
export function bootPaint(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const fin = (): void => {
      if (settled) return;
      settled = true;
      resolve();
    };
    requestAnimationFrame(() => setTimeout(fin, 0));
    setTimeout(fin, 180);
  });
}

export function bootDone(step: BootStep): void {
  done.add(step);
  render();
}

/** Starts loading the pixel font early so it overlaps with scene construction; never rejects. */
export function bootFont(): Promise<void> {
  if (!document.fonts) return Promise.resolve();
  return document.fonts.load('12px "FusionPixel"', 'VANTA 玄铁 钢铁角斗场').then(
    () => undefined,
    () => undefined,
  );
}

/** Waits for the font and the first rendered game frame, completes the meter and fades the overlay out. */
export async function bootReveal(fontReady: Promise<void>): Promise<void> {
  await fontReady;
  bootDone('font');
  await bootPaint();
  bootDone('frame');
  if (!root) return;
  root.setAttribute('aria-hidden', 'true');
  root.classList.add('is-done');
  let removed = false;
  const remove = (): void => {
    if (removed) return;
    removed = true;
    root.remove();
  };
  root.addEventListener('transitionend', remove, { once: true });
  setTimeout(remove, 700);
}
