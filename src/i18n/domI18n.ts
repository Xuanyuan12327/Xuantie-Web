/**
 * domI18n：index.html 静态 DOM 三语水合与实时语言切换绑定（M4-01）。
 * 同步 `<html lang>`、`<title>` 与所有带 `data-i18n` / `data-i18n-aria` / `data-i18n-placeholder` / `data-i18n-title` 的节点。
 */
import { getLocale, onLocaleChange, t } from './index';

export function applyDomI18n(doc: Document = document): void {
  const loc = getLocale();
  if (doc.documentElement) {
    doc.documentElement.lang = loc === 'zh' ? 'zh-CN' : loc;
  }
  doc.title = t('app.title');

  for (const el of Array.from(doc.querySelectorAll<Element>('[data-i18n]'))) {
    const key = el.getAttribute('data-i18n');
    if (!key) continue;
    const val = t(key);
    if (el.textContent !== val) el.textContent = val;
  }
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-i18n-placeholder]'))) {
    const key = el.dataset.i18nPlaceholder;
    if (key) el.setAttribute('placeholder', t(key));
  }
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-i18n-aria]'))) {
    const key = el.dataset.i18nAria;
    if (key) el.setAttribute('aria-label', t(key));
  }
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-i18n-title]'))) {
    const key = el.dataset.i18nTitle;
    if (key) el.setAttribute('title', t(key));
  }
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-i18n-alt]'))) {
    const key = el.dataset.i18nAlt;
    if (key) el.setAttribute('alt', t(key));
  }
}

export function installDomI18n(doc: Document = document): () => void {
  applyDomI18n(doc);
  return onLocaleChange(() => applyDomI18n(doc));
}
