/**
 * EditorScreen：自定义工坊（规则参数 / 校验与分享）。
 * 纯数值规则变体，支持保存、试玩、分享码生成 / 导入与本地列表管理。
 */
import { MAPS, MAP_ORDER, type MapId } from '../../config';
import {
  encodeCustomMap, decodeCustomMap, validateCustomMap, sanitizeCustomMap, listCustomMaps,
  saveCustomMap, deleteCustomMap, customMapRuleSummary, defaultDraft, newCustomMapId,
  MAX_CUSTOM_MAPS, type CustomMapData, type CustomMapDraft, type ValidationResult,
} from '../../editor/CustomMap';
import { $, $$, esc, toggleCls } from '../core/dom';
import { Tabs } from '../components/Tabs';
import { showToast } from '../components/Toast';

export interface EditorCallbacks {
  onBackToTitle(): void;
  onEditorPlay(data: CustomMapData): void;
}

type EditorTab = 'basic' | 'publish';

export class EditorScreen {
  private readonly tabs: Tabs<EditorTab>;
  private readonly panes: HTMLElement[];
  private editingId: string | null = null;
  private draft: CustomMapDraft = defaultDraft();

  constructor(private readonly cb: EditorCallbacks) {
    const root = $('screen-editor').querySelector<HTMLElement>('.rec-tabs');
    if (!root) throw new Error('missing editor tabs');
    this.panes = $$<HTMLElement>('.ed-pane', $('screen-editor'));
    this.tabs = new Tabs<EditorTab>(root, 'data-etab', 'basic', (v) => this.showPane(v));
    this.showPane('basic');
    this.bind();
  }

  private showPane(tab: EditorTab): void {
    for (const p of this.panes) toggleCls(p, 'hidden', p.dataset.epane !== tab);
  }

  open(): void {
    if (!this.editingId) this.draft = defaultDraft();
    this.render();
  }

  private draftToData(): CustomMapData {
    const id = this.editingId ?? newCustomMapId();
    return sanitizeCustomMap(this.draft as Partial<CustomMapData> & Partial<CustomMapDraft>, id);
  }

  private render(): void {
    const d = this.draft;
    $<HTMLInputElement>('ed-name').value = d.name;
    $<HTMLInputElement>('ed-desc').value = d.desc;
    for (const b of $$<HTMLButtonElement>('#ed-base button')) toggleCls(b, 'on', b.dataset.base === d.base);
    for (const b of $$<HTMLButtonElement>('#ed-hazard button')) toggleCls(b, 'on', (b.dataset.v === '1') === !d.rule.noHazard);
    for (const b of $$<HTMLButtonElement>('#ed-bo button')) toggleCls(b, 'on', Number(b.dataset.bo) === d.bestOf);
    const setSlider = (id: string, valId: string, v: number): void => {
      $<HTMLInputElement>(id).value = String(Math.round(v * 100));
      $(valId).textContent = `×${v.toFixed(2)}`;
    };
    setSlider('ed-hp', 'ed-hp-v', d.hpMul);
    setSlider('ed-dmg', 'ed-dmg-v', d.rule.dmgMul);
    setSlider('ed-cd', 'ed-cd-v', d.rule.cdMul);
    setSlider('ed-energy', 'ed-energy-v', d.rule.energyMul);
    $<HTMLInputElement>('ed-seed').value = String(d.seed);
    this.updateChecks();
    this.renderList();
  }

  private readInputs(): void {
    const d = this.draft;
    d.name = $<HTMLInputElement>('ed-name').value;
    d.desc = $<HTMLInputElement>('ed-desc').value;
    d.hpMul = Number($<HTMLInputElement>('ed-hp').value) / 100;
    d.rule.dmgMul = Number($<HTMLInputElement>('ed-dmg').value) / 100;
    d.rule.cdMul = Number($<HTMLInputElement>('ed-cd').value) / 100;
    d.rule.energyMul = Number($<HTMLInputElement>('ed-energy').value) / 100;
    const seed = Math.floor(Number($<HTMLInputElement>('ed-seed').value));
    d.seed = Number.isFinite(seed) && seed > 0 ? Math.min(4294967295, seed) : 1;
    $('ed-hp-v').textContent = `×${d.hpMul.toFixed(2)}`;
    $('ed-dmg-v').textContent = `×${d.rule.dmgMul.toFixed(2)}`;
    $('ed-cd-v').textContent = `×${d.rule.cdMul.toFixed(2)}`;
    $('ed-energy-v').textContent = `×${d.rule.energyMul.toFixed(2)}`;
  }

  private updateChecks(): void {
    this.readInputs();
    const data = this.draftToData();
    const res: ValidationResult = validateCustomMap(data);
    $('ed-checks').innerHTML =
      `<div class="ed-checks-head ${res.ok ? 'ok' : 'bad'}">${res.ok ? '校验通过 · 可保存 / 试玩' : `校验未通过 · ${res.errors.length} 项需修正`}</div>` +
      res.checks.map(c => `<div class="ed-check ${c.ok ? 'on' : 'off'}"><i></i><b>${esc(c.label)}</b><span>${esc(c.note)}</span></div>`).join('') +
      res.warnings.map(w => `<div class="ed-warn">⚠ ${esc(w)}</div>`).join('');
  }

  private renderList(): void {
    const list = listCustomMaps();
    $('ed-count').textContent = `${list.length} / ${MAX_CUSTOM_MAPS} 条规则`;
    const box = $('ed-list');
    if (!list.length) {
      box.innerHTML = '<div class="rec-empty">还没有保存的规则。调整左侧参数后点击「保存」或「试玩」。</div>';
      return;
    }
    box.innerHTML = list.map((m) =>
      `<div class="ed-item${m.id === this.editingId ? ' on' : ''}">
        <div class="ed-item-top"><b>${esc(m.name)}</b><span>${esc(MAPS[m.base]?.name ?? m.base)}</span></div>
        <div class="ed-item-rule">${esc(customMapRuleSummary(m))}</div>
        ${m.desc ? `<div class="ed-item-desc">${esc(m.desc)}</div>` : ''}
        <div class="ed-item-btns">
          <button type="button" class="ghost-btn tiny" data-ed-act="load" data-ed-id="${esc(m.id)}">载入</button>
          <button type="button" class="ghost-btn tiny" data-ed-act="play" data-ed-id="${esc(m.id)}">试玩</button>
          <button type="button" class="ghost-btn tiny" data-ed-act="code" data-ed-id="${esc(m.id)}">分享码</button>
          <button type="button" class="ghost-btn tiny danger" data-ed-act="del" data-ed-id="${esc(m.id)}">删除</button>
        </div>
      </div>`).join('');
  }

  private async copyText(text: string): Promise<void> {
    if (!text) { showToast('暂无可复制的内容'); return; }
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制到剪贴板');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast('已复制到剪贴板'); } catch { showToast('请手动复制'); }
      ta.remove();
    }
  }

  private bind(): void {
    $('editor-back').addEventListener('click', () => this.cb.onBackToTitle());

    const onEdit = (): void => this.updateChecks();
    $('ed-name').addEventListener('input', onEdit);
    $('ed-desc').addEventListener('input', onEdit);
    for (const id of ['ed-hp', 'ed-dmg', 'ed-cd', 'ed-energy']) $(id).addEventListener('input', onEdit);
    $('ed-seed').addEventListener('input', onEdit);
    $('ed-seed-rand').addEventListener('click', () => {
      this.draft.seed = Math.max(1, Math.floor(Math.random() * 4294967295));
      $<HTMLInputElement>('ed-seed').value = String(this.draft.seed);
      this.updateChecks();
    });

    $('ed-base').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-base]');
      if (!b?.dataset.base || !(MAP_ORDER as string[]).includes(b.dataset.base)) return;
      this.draft.base = b.dataset.base as MapId;
      this.render();
    });
    $('ed-hazard').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
      if (!b) return;
      this.draft.rule.noHazard = b.dataset.v === '0';
      this.render();
    });
    $('ed-bo').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-bo]');
      if (!b) return;
      const bo = Number(b.dataset.bo);
      this.draft.bestOf = bo === 1 || bo === 5 ? bo : 3;
      this.render();
    });

    $('ed-new').addEventListener('click', () => {
      this.editingId = null;
      this.draft = defaultDraft();
      $<HTMLTextAreaElement>('ed-code-out').value = '';
      this.render();
      showToast('已新建空白规则');
    });

    $('ed-save').addEventListener('click', () => {
      this.readInputs();
      const data = this.draftToData();
      const res = saveCustomMap(data);
      if (!res.ok || !res.map) { showToast(`保存失败：${res.error ?? '校验未通过'}`); return; }
      this.editingId = res.map.id;
      this.draft = {
        name: res.map.name, base: res.map.base, desc: res.map.desc, rule: { ...res.map.rule },
        hpMul: res.map.hpMul, bestOf: res.map.bestOf, seed: res.map.seed,
      };
      showToast(`已保存规则「${res.map.name}」`);
      this.render();
    });

    $('ed-play').addEventListener('click', () => {
      this.readInputs();
      const data = this.draftToData();
      const res = validateCustomMap(data);
      if (!res.ok) { showToast(`无法试玩：${res.errors[0] ?? '校验未通过'}`); return; }
      this.cb.onEditorPlay(data);
    });

    $('ed-code').addEventListener('click', () => {
      this.readInputs();
      const data = this.draftToData();
      const res = validateCustomMap(data);
      if (!res.ok) { showToast(`无法生成：${res.errors[0] ?? '校验未通过'}`); return; }
      const code = encodeCustomMap(data);
      $<HTMLTextAreaElement>('ed-code-out').value = code;
      this.tabs.select('publish', true);
      showToast('分享码已生成');
    });
    $('ed-code-copy').addEventListener('click', () => this.copyText($<HTMLTextAreaElement>('ed-code-out').value));
    $('ed-code-load').addEventListener('click', () => {
      const raw = $<HTMLTextAreaElement>('ed-code-in').value;
      const d = decodeCustomMap(raw);
      if (!d) { showToast('分享码无效或已损坏'); return; }
      this.editingId = null;
      this.draft = { name: d.name, base: d.base, desc: d.desc, rule: { ...d.rule }, hpMul: d.hpMul, bestOf: d.bestOf, seed: d.seed };
      $<HTMLTextAreaElement>('ed-code-in').value = '';
      this.render();
      showToast(`已载入分享码：${d.name}`);
    });

    $('ed-list').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-ed-act]');
      if (!btn) return;
      const id = btn.dataset.edId ?? '';
      const act = btn.dataset.edAct;
      const m = listCustomMaps().find(x => x.id === id);
      if (!m) return;
      if (act === 'load') {
        this.editingId = m.id;
        this.draft = { name: m.name, base: m.base, desc: m.desc, rule: { ...m.rule }, hpMul: m.hpMul, bestOf: m.bestOf, seed: m.seed };
        $<HTMLTextAreaElement>('ed-code-out').value = encodeCustomMap(m);
        this.render();
        showToast(`已载入「${m.name}」`);
      } else if (act === 'play') {
        const res = validateCustomMap(m);
        if (!res.ok) { showToast(`无法试玩：${res.errors[0] ?? '校验未通过'}`); return; }
        this.cb.onEditorPlay(m);
      } else if (act === 'code') {
        const code = encodeCustomMap(m);
        $<HTMLTextAreaElement>('ed-code-out').value = code;
        this.tabs.select('publish', true);
        this.copyText(code);
      } else if (act === 'del') {
        if (btn.dataset.armed === '1') {
          deleteCustomMap(id);
          if (this.editingId === id) this.editingId = null;
          showToast('已删除规则');
          this.renderList();
        } else {
          btn.dataset.armed = '1';
          btn.textContent = '再点确认';
          window.setTimeout(() => {
            if (btn.isConnected) { btn.dataset.armed = ''; btn.textContent = '删除'; }
          }, 3000);
        }
      }
    });
  }
}
