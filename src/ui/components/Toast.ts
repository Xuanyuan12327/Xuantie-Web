/**
 * Toast：全局轻提示（#toast），UI 门面与 Menus 共用同一计时器。
 */
let toastTimer = 0;

export function showToast(msg: string, ms = 2200): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), ms);
}
