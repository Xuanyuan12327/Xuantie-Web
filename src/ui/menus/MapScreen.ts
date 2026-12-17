/**
 * MapScreen：选图页大预览卡（预览渐变 + 缩略图 + 名称/英文/描述 + 机制标签）。
 */
import { MAPS, MAP_ORDER } from '../../config';
import { publicUrl } from '../../assetUrl';
import { $, esc, toggleCls } from '../core/dom';
import type { SelectHeader } from '../../ui';

export interface MapCallbacks {
  onMapCard(idx: number): void;
  onMapConfirm(): void;
}

export class MapScreen {
  private readonly wrap: HTMLElement;
  private readonly stepEl: HTMLElement;
  private built = false;

  constructor(private readonly cb: MapCallbacks) {
    this.wrap = $('map-cards');
    this.stepEl = $('map-step');
  }

  render(selected: number, step: SelectHeader | null): void {
    if (step) this.stepEl.textContent = `STEP ${String(step.cur).padStart(2, '0')} / ${String(step.total).padStart(2, '0')}`;
    if (!this.built) {
      this.built = true;
      this.wrap.innerHTML = MAP_ORDER.map((id, i) => {
        const m = MAPS[id];
        const col = '#' + m.accent.toString(16).padStart(6, '0');
        const col2 = '#' + m.accent2.toString(16).padStart(6, '0');
        return `<button type="button" class="map-card${i === selected ? ' sel' : ''}" data-idx="${i}" data-map="${id}" style="--mc:${col};--mc-2:${col2}">
          <div class="map-preview" style="background:${m.preview}">
            <img class="map-thumb" src="${publicUrl(`/art/ui/maps/ui_map_${id}.png`)}" alt="${esc(m.name)}" draggable="false">
            <div class="glow" style="background:linear-gradient(180deg, transparent 58%, ${col}44 100%)"></div>
            <div class="map-idx">ARENA 0${i + 1}</div>
          </div>
          <div class="map-meta">
            <div class="mn">${esc(m.name)}</div>
            <div class="me2" style="color:${col2}">${esc(m.en)}</div>
            <div class="md">${esc(m.desc)}</div>
            <div class="tags">${m.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
          </div>
        </button>`;
      }).join('');
      for (const el of Array.from(this.wrap.querySelectorAll<HTMLElement>('.map-card'))) {
        const idx = Number(el.dataset.idx);
        el.addEventListener('click', () => this.cb.onMapCard(idx));
        el.addEventListener('dblclick', () => { this.cb.onMapCard(idx); this.cb.onMapConfirm(); });
      }
    } else {
      for (const el of Array.from(this.wrap.querySelectorAll<HTMLElement>('.map-card'))) {
        toggleCls(el, 'sel', Number(el.dataset.idx) === selected);
      }
    }
  }
}
