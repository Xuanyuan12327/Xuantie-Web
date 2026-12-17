/**
 * Boot overlay driver. The overlay markup + inline styles live in index.html so it paints
 * before the module loads; this file advances it through the real init milestones (renderer,
 * menu scene, systems, typeface, first rendered frame) and fades it out afterwards.
 */

export type BootStep = 'renderer' | 'menu' | 'systems' | 'font' | 'frame';

interface StepDef {
  id: BootStep;
  label: string;
  en: string;
  weight: number;
}

const STEPS: StepDef[] = [
  { id: 'renderer', label: '初始化渲染管线', en: '天枢灵枢 · 渲染管线校验', weight: 22 },
  { id: 'menu', label: '构建演武机库场景', en: '玄铁秘境 · 场景载入', weight: 30 },
  { id: 'systems', label: '初始化御机输入与界面', en: '灵脉神经 · 操控校准', weight: 16 },
  { id: 'font', label: '载入碑铭篆刻字体', en: '东方古篆 · 铭文显影', weight: 10 },
  { id: 'frame', label: '渲染首帧画面', en: '太虚映现 · 首帧输出', weight: 22 },
];

/** 最短展示时长（自页面导航起算）：避免实际初始化过快时启动序列一闪而过，完整看到一次开机自检。 */
const MIN_BOOT_MS = 820;
const FADE_MS = 420;

const root = document.getElementById('boot');
const fill = document.getElementById('boot-fill');
const pctEl = document.getElementById('boot-pct');
const corePctEl = document.getElementById('boot-core-pct');
const labelEl = document.getElementById('boot-label');
const labelEnEl = document.getElementById('boot-label-en');
const logCountEl = document.getElementById('boot-log-count');

const stepEls = new Map<BootStep, HTMLElement>();
const stepStates = new Map<BootStep, HTMLElement>();
for (const s of STEPS) {
  const el = root?.querySelector<HTMLElement>(`.boot-step[data-step="${s.id}"]`);
  if (!el) continue;
  stepEls.set(s.id, el);
  const st = el.querySelector<HTMLElement>('.bs-state');
  if (st) stepStates.set(s.id, st);
}

const done = new Set<BootStep>();
let shownPct = 0;
let targetPct = 0;
let tweenRaf = 0;

const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function paintPct(): void {
  if (pctEl) pctEl.textContent = String(Math.round(shownPct));
  if (corePctEl) corePctEl.textContent = `${String(Math.round(shownPct)).padStart(3, '0')}%`;
}

function tweenPct(): void {
  tweenRaf = 0;
  const diff = targetPct - shownPct;
  if (prefersReducedMotion() || Math.abs(diff) < 0.4) {
    shownPct = targetPct;
    paintPct();
    return;
  }
  shownPct += diff * 0.24;
  paintPct();
  tweenRaf = requestAnimationFrame(tweenPct);
}

function render(): void {
  if (!root) return;
  const next = STEPS.find((s) => !done.has(s.id));
  const ready = !next;
  targetPct = STEPS.reduce((sum, s) => sum + (done.has(s.id) ? s.weight : 0), 0);

  if (fill) fill.style.width = `${targetPct}%`;
  if (labelEl) labelEl.textContent = next ? next.label : '灵枢就绪';
  if (labelEnEl) labelEnEl.textContent = next ? next.en : '玄铁核心 · 全系统联动正常';
  if (logCountEl) {
    logCountEl.textContent = `${String(done.size).padStart(2, '0')} / ${String(STEPS.length).padStart(2, '0')}`;
  }

  for (const s of STEPS) {
    const el = stepEls.get(s.id);
    if (!el) continue;
    const state = done.has(s.id) ? 'done' : s === next ? 'active' : 'pending';
    el.dataset.state = state;
    const st = stepStates.get(s.id);
    if (st) st.textContent = state === 'done' ? '完成' : state === 'active' ? '载入中' : '待机';
  }

  root.classList.toggle('is-ready', ready);
  if (ready) targetPct = 100;
  if (!tweenRaf) tweenRaf = requestAnimationFrame(tweenPct);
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
  return document.fonts.load('12px "FusionPixel"', '玄铁 天枢重工 灵枢启阵').then(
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

  // 启动序列已全部完成：留出最短展示时间让“系统就绪”状态被看见，再退场。
  const remain = MIN_BOOT_MS - performance.now();
  if (remain > 0) await new Promise<void>((resolve) => setTimeout(resolve, remain));
  if (tweenRaf) {
    cancelAnimationFrame(tweenRaf);
    tweenRaf = 0;
  }
  shownPct = 100;
  paintPct();

  root.setAttribute('aria-hidden', 'true');
  root.classList.add('is-done');
  let removed = false;
  const remove = (): void => {
    if (removed) return;
    removed = true;
    root.removeEventListener('transitionend', onEnd);
    root.remove();
  };
  const onEnd = (ev: TransitionEvent): void => {
    // 只认外层遮罩自身的淡出结束；子元素（进度条宽度、状态色）的 transitionend 会冒泡上来，不能提前移除。
    if (ev.target !== root || ev.propertyName !== 'opacity') return;
    remove();
  };
  root.addEventListener('transitionend', onEnd);
  setTimeout(remove, FADE_MS + 320);
}