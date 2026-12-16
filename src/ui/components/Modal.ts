/**
 * Modal：轻量弹窗显隐工具（用于菜单侧自持弹窗 pve-risk / pve-upgrade / share 等）。
 */
import { maybe } from '../core/dom';

export function setModal(id: string, on: boolean): void {
  const el = maybe(id);
  if (!el) return;
  if (el.classList.contains('hidden') === on) el.classList.toggle('hidden', !on);
}

export function openModal(id: string): void { setModal(id, true); }
export function closeModal(id: string): void { setModal(id, false); }

export function isModalOpen(id: string): boolean {
  const el = maybe(id);
  return !!el && !el.classList.contains('hidden');
}

export function anyModalOpen(ids: readonly string[]): boolean {
  return ids.some(isModalOpen);
}
