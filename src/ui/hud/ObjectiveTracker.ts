/**
 * ObjectiveTracker：地图目标 / 控制台 / 突然死亡 / PvE 波次 / 规则 chips。
 * 原则：只在地图机制处于“激活/异常”状态时出现；无内容或训练模式下整块 #field-hud 隐藏，
 * 不再常驻「控制台 完好 80/80」这类空信息面板。
 */
import { $, clamp, setStyle, setText, toggleCls } from '../core/dom';

export interface FieldInfo {
  sudden: number;
  obj: { state: string; prog: number; owner: number; t: number } | null;
  ctrl: { alive: boolean; hp: number; maxHp: number; respawnT: number } | null;
}

export interface PveInfo {
  wave: number;
  kills: number;
  risk: number;
}

const RISK_NAMES = ['试探', '淬火', '炼狱'] as const;

export class ObjectiveTracker {
  private readonly root: HTMLElement;
  private readonly objChip: HTMLElement;
  private readonly objText: HTMLElement;
  private readonly objFill: HTMLElement;
  private readonly ctrlChip: HTMLElement;
  private readonly ctrlText: HTMLElement;
  private readonly ctrlFill: HTMLElement;
  private readonly suddenChip: HTMLElement;
  private readonly suddenText: HTMLElement;
  private readonly pveChip: HTMLElement;
  private readonly pveText: HTMLElement;
  private readonly ruleChip: HTMLElement;
  private readonly ruleText: HTMLElement;
  private readonly timerEl: HTMLElement;

  constructor() {
    this.root = $('field-hud');
    this.objChip = $('obj-chip');
    this.objText = $('obj-text');
    this.objFill = $('obj-fill');
    this.ctrlChip = $('ctrl-chip');
    this.ctrlText = $('ctrl-text');
    this.ctrlFill = $('ctrl-fill');
    this.suddenChip = $('sudden-chip');
    this.suddenText = $('sudden-text');
    this.pveChip = $('pve-chip');
    this.pveText = $('pve-text');
    this.ruleChip = $('rule-chip');
    this.ruleText = $('rule-text');
    this.timerEl = $('hud-timer');
  }

  update(field: FieldInfo | null, pve: PveInfo | null, ruleText: string | null): void {
    let any = false;

    // ---- 核心争夺 ----
    const obj = field?.obj ?? null;
    const st = obj?.state ?? 'idle';
    const objOn = !!obj && (st === 'warn' || st === 'active' || st === 'captured');
    toggleCls(this.objChip, 'hidden', !objOn);
    if (obj && objOn) {
      any = true;
      let text = '核心即将刷新';
      let fill = 0;
      let p1 = false;
      let p2 = false;
      let success = false;
      let accent = true;
      if (st === 'warn') {
        text = '核心即将刷新';
      } else if (st === 'active') {
        if (obj.prog > 0.02) { text = '我方占领中'; fill = obj.prog * 100; p1 = true; }
        else if (obj.prog < -0.02) { text = '对手占领中'; fill = -obj.prog * 100; p2 = true; }
        else { text = '核心已刷新 · 待争夺'; }
      } else {
        fill = 100;
        accent = false;
        if (obj.owner === 0) { text = '我方已占领'; success = true; p1 = true; }
        else { text = '对手已占领'; p2 = true; }
      }
      setText(this.objText, text);
      setStyle(this.objFill, 'width', `${clamp(fill, 0, 100).toFixed(0)}%`);
      toggleCls(this.objChip, 'p1', p1);
      toggleCls(this.objChip, 'p2', p2);
      toggleCls(this.objChip, 'success', success);
      toggleCls(this.objChip, 'accent', accent);
    }

    // ---- 控制台：仅损坏 / 重启中显示 ----
    const ctrl = field?.ctrl ?? null;
    const ctrlOn = !!ctrl && (!ctrl.alive || ctrl.respawnT > 0 || ctrl.hp < ctrl.maxHp);
    toggleCls(this.ctrlChip, 'hidden', !ctrlOn);
    if (ctrl && ctrlOn) {
      any = true;
      const dead = !ctrl.alive || ctrl.respawnT > 0;
      let text: string;
      if (dead) {
        text = ctrl.respawnT > 0 ? `重启 ${Math.ceil(ctrl.respawnT)}s` : '已过载';
      } else {
        text = `结构 ${Math.ceil(Math.max(0, ctrl.hp))}/${ctrl.maxHp}`;
      }
      setText(this.ctrlText, text);
      const pct = dead ? 0 : clamp(ctrl.hp / Math.max(1, ctrl.maxHp), 0, 1) * 100;
      setStyle(this.ctrlFill, 'width', `${pct.toFixed(0)}%`);
      toggleCls(this.ctrlChip, 'danger', dead);
    }

    // ---- 突然死亡 ----
    const sud = field?.sudden ?? 0;
    const sudOn = sud > 0;
    toggleCls(this.suddenChip, 'hidden', !sudOn);
    // 计时器同步进入强警示态（更快的脉冲 + 危险色），与缩圈 chip 双通道提示
    toggleCls(this.timerEl, 'sudden', sudOn);
    if (sudOn) {
      any = true;
      setText(this.suddenText, `突然死亡 · ${Math.ceil(sud)}s`);
    }

    // ---- PvE 波次 ----
    const pveOn = !!pve;
    toggleCls(this.pveChip, 'hidden', !pveOn);
    if (pve) {
      any = true;
      const risk = RISK_NAMES[pve.risk] ?? RISK_NAMES[0];
      setText(this.pveText, `第 ${pve.wave} 波 · 已破 ${pve.kills} 阵 · ${risk}`);
    }

    // ---- 自定义规则 ----
    const ruleOn = !!ruleText;
    toggleCls(this.ruleChip, 'hidden', !ruleOn);
    if (ruleText) {
      any = true;
      setText(this.ruleText, ruleText);
    }

    const inTraining = document.body.classList.contains('training-mode');
    toggleCls(this.root, 'hidden', !any || inTraining);
  }
}
