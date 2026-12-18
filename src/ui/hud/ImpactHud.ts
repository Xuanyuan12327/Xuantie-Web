/**
 * ImpactHud：打击感 DOM 层（与 3D/后处理同帧触发）。
 *  - 连击计数器：右侧大号斜体数字 + 连击评语（好 / 妙 / 绝 / 无双），每击冲压弹跳、计时条衰减
 *  - 大招切入（cut-in）：斜向色带 + 立绘 + 技能名书法字 + 速度线，左右按释放方区分
 *  - 低画质兜底：无后处理时用 CSS 集中线 / 冲击帧遮罩替代
 */
import { publicUrl } from '../../assetUrl';
import type { MechId } from '../../config';

const COMBO_WINDOW_MS = 1150;

function rank(n: number): string {
  if (n >= 30) return '无双';
  if (n >= 20) return '绝';
  if (n >= 12) return '妙';
  if (n >= 6) return '好';
  return '';
}

function hexCss(c: number): string {
  return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
}

export interface ThreatArcSpec {
  /** Relative horizontal angle in radians from camera forward (0 = ahead, +PI/2 = right, PI = behind). */
  angleRad: number;
  urgent: boolean;
  intensity: number;
}

export class ImpactHud {
  private readonly root: HTMLDivElement;
  private readonly combo: HTMLDivElement;
  private readonly comboNum: HTMLElement;
  private readonly comboRank: HTMLElement;
  private readonly comboDmgEl: HTMLElement;
  private readonly comboBar: HTMLElement;
  private readonly cutin: HTMLDivElement;
  private readonly lines: HTMLDivElement;
  private readonly ink: HTMLDivElement;
  private readonly threatArcs: HTMLDivElement[];
  private comboN = 0;
  private comboAt = 0;
  private comboDmg = 0;
  private lastRank = '';
  private cutinTimer = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'impact-hud';
    this.root.innerHTML = `
      <div class="ih-lines"></div>
      <div class="ih-ink"></div>
      <div class="ih-threat-layer" aria-hidden="true">
        <div class="ih-threat-arc"></div>
        <div class="ih-threat-arc"></div>
        <div class="ih-threat-arc"></div>
        <div class="ih-threat-arc"></div>
      </div>
      <div class="ih-combo" aria-hidden="true">
        <div class="ih-combo-main"><b class="ih-combo-n">0</b><span class="ih-combo-hits">HITS</span></div>
        <div class="ih-combo-sub"><span class="ih-combo-cn">连击</span><span class="ih-combo-dmg"></span><em class="ih-combo-rank"></em></div>
        <div class="ih-combo-bar"><i></i></div>
      </div>
      <div class="ih-cutin" aria-hidden="true">
        <div class="ih-band"><div class="ih-band-lines"></div></div>
        <div class="ih-portrait"><img alt="" draggable="false"></div>
        <div class="ih-text"><div class="ih-skill"></div><div class="ih-mech"></div></div>
      </div>`;
    document.body.appendChild(this.root);
    this.combo = this.root.querySelector('.ih-combo')!;
    this.comboNum = this.root.querySelector('.ih-combo-n')!;
    this.comboRank = this.root.querySelector('.ih-combo-rank')!;
    this.comboDmgEl = this.root.querySelector('.ih-combo-dmg')!;
    this.comboBar = this.root.querySelector('.ih-combo-bar i')!;
    this.cutin = this.root.querySelector('.ih-cutin')!;
    this.lines = this.root.querySelector('.ih-lines')!;
    this.ink = this.root.querySelector('.ih-ink')!;
    this.threatArcs = Array.from(this.root.querySelectorAll('.ih-threat-arc'));
  }

  setVisible(on: boolean): void {
    this.root.classList.toggle('on', on);
    if (!on) {
      this.resetCombo();
      this.updateThreatArcs([]);
    }
  }

  /** M3-03: render up to 4 radial off-screen threat arcs around the reticle. */
  updateThreatArcs(arcs: readonly ThreatArcSpec[]): void {
    for (let i = 0; i < this.threatArcs.length; i++) {
      const el = this.threatArcs[i];
      const spec = arcs[i];
      if (!spec) {
        el.classList.remove('on', 'urgent');
        el.style.opacity = '0';
        continue;
      }
      const deg = (spec.angleRad * 180) / Math.PI;
      el.classList.add('on');
      el.classList.toggle('urgent', spec.urgent);
      el.style.opacity = String(Math.max(0.25, Math.min(1, spec.intensity)).toFixed(2));
      el.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg) translateY(-195px)`;
    }
  }

  /** Own hit landed: `n` is the defender's combo count (1 = first hit). */
  comboHit(n: number, dmg: number, color: number): void {
    const now = performance.now();
    if (n <= 1) { this.comboDmg = 0; }
    this.comboN = n;
    this.comboAt = now;
    this.comboDmg += dmg;
    if (n < 2) return;
    const el = this.combo;
    el.style.setProperty('--ih-accent', hexCss(color));
    this.comboNum.textContent = String(n);
    this.comboDmgEl.textContent = `${Math.round(this.comboDmg)} 伤`;
    const r = rank(n);
    if (r !== this.lastRank) {
      this.lastRank = r;
      this.comboRank.textContent = r ? `${r}!` : '';
      if (r) {
        this.comboRank.classList.remove('pop');
        void this.comboRank.offsetWidth;
        this.comboRank.classList.add('pop');
      }
    }
    el.classList.toggle('hot', n >= 6);
    el.classList.toggle('blaze', n >= 12);
    el.classList.add('show');
    el.classList.remove('punch');
    void el.offsetWidth;
    el.classList.add('punch');
  }

  resetCombo(): void {
    this.comboN = 0;
    this.comboDmg = 0;
    this.lastRank = '';
    this.comboRank.textContent = '';
    this.comboDmgEl.textContent = '';
    this.combo.classList.remove('show', 'hot', 'blaze', 'punch');
  }

  /** Ultimate cut-in banner. side 0 = left (P1), 1 = right (P2). */
  cutIn(side: 0 | 1, mech: MechId, mechName: string, skillName: string, color: number, accent: number): void {
    const el = this.cutin;
    el.style.setProperty('--ih-c1', hexCss(color));
    el.style.setProperty('--ih-c2', hexCss(accent));
    const img = el.querySelector('img')!;
    img.src = publicUrl(`/art/ui/mechs/ui_portrait_${mech}.png`);
    (el.querySelector('.ih-skill') as HTMLElement).textContent = skillName;
    (el.querySelector('.ih-mech') as HTMLElement).textContent = mechName;
    el.classList.remove('show', 'left', 'right');
    void el.offsetWidth;
    el.classList.add('show', side === 0 ? 'left' : 'right');
    window.clearTimeout(this.cutinTimer);
    this.cutinTimer = window.setTimeout(() => el.classList.remove('show'), 760);
  }

  /** Per-frame: combo decay + low-quality fallback overlays. */
  update(fallbackLines: number, fallbackInk: number, useFallback: boolean): void {
    if (this.comboN > 0) {
      const k = 1 - (performance.now() - this.comboAt) / COMBO_WINDOW_MS;
      if (k <= 0) this.resetCombo();
      else this.comboBar.style.transform = `scaleX(${k.toFixed(3)})`;
    }
    if (useFallback) {
      this.lines.style.opacity = fallbackLines > 0.01 ? String(Math.min(1, fallbackLines) * 0.85) : '0';
      this.ink.style.opacity = fallbackInk > 0.01 ? String(fallbackInk) : '0';
    } else {
      if (this.lines.style.opacity !== '0') this.lines.style.opacity = '0';
      if (this.ink.style.opacity !== '0') this.ink.style.opacity = '0';
    }
  }
}
