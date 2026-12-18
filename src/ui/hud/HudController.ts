/**
 * HudController：HUD 总控。组合 PlayerHud / SkillDeck / ObjectiveTracker / TrainingHud / CombatFeed，
 * 对外暴露 UI 门面与 main.ts 需要的更新接口；逐帧只做缓存 diff 写入。
 */
import type { MechId } from '../../config';
import type { InputDeviceMode, KeyMap } from '../../input';
import { $, setText, toggleCls } from '../core/dom';
import { CombatFeed, type FeedKind } from './CombatFeed';
import { ObjectiveTracker, type FieldInfo, type PveInfo } from './ObjectiveTracker';
import { PlayerHud } from './PlayerHud';
import { SkillDeck } from './SkillDeck';
import { TrainingHud } from './TrainingHud';
import type { HudData } from '../../ui';

export class HudController {
  readonly player = new PlayerHud();
  readonly deck = new SkillDeck();
  readonly objective = new ObjectiveTracker();
  readonly training = new TrainingHud();
  readonly feed = new CombatFeed();
  private readonly pingEl: HTMLElement;

  constructor() {
    this.pingEl = $('ping');
  }

  setMechs(p1: MechId, p2: MechId, p2Tag: string, km: KeyMap): void {
    this.player.setMechs(p1, p2, p2Tag);
    this.deck.setMechs(p1, km);
  }

  update(h: HudData, km: KeyMap): void {
    this.player.update(h, km);
    this.deck.update(h, km);
    this.training.update(h);
  }

  updateField(field: FieldInfo | null, pve: PveInfo | null, ruleText: string | null): void {
    this.objective.update(field, pve, ruleText);
  }

  /** 键位或设备变更后刷新技能栏键帽（主代理在设置应用后调用 ui.refreshKeyHints） */
  refreshKeyHints(km: KeyMap, device: InputDeviceMode = 'kbm'): void {
    this.deck.refreshKeys(km, device);
  }

  setPing(ms: number | null, extra?: { jitter?: number }): void {
    const el = this.pingEl;
    if (ms === null) {
      toggleCls(el, 'hidden', true);
      return;
    }
    toggleCls(el, 'hidden', false);
    const j = extra?.jitter != null && Number.isFinite(extra.jitter)
      ? ` · ±${Math.max(0, Math.round(extra.jitter))}` : '';
    setText(el, `PING ${Math.round(ms)} ms${j}`);
    toggleCls(el, 'mid', ms > 80 && ms <= 160);
    toggleCls(el, 'bad', ms > 160);
  }

  pushFeed(text: string, kind: FeedKind = 'info'): void {
    this.feed.pushFeed(text, kind);
  }
}
