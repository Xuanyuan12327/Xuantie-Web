/**
 * HudWarmup：在载入遮罩后把 HUD 的动态皮肤各预绘一次。
 *
 * Chrome 的 DOM 栅格跑在 GPU 进程的 Skia Graphite 上：某种绘制配置第一次出现时管线现场编译
 * （辉光 box-shadow、渐变流光、drop-shadow、模糊 text-shadow 单次可达 40–300ms），与 WebGL
 * 着色器首次链接同源。把超载就绪、暴击数字、受击弧等状态在载入阶段先画一遍，战斗中的状态
 * 切换就只剩合成层的开关。调用方负责让 HUD 保持可见（被遮罩盖住）；返回前节点恢复原样。
 */

/** 等到这一帧真正完成栅格：首个 rAF 只代表「开始渲染」，本帧的绘制发生在它返回之后。 */
const nextFrame = (): Promise<void> => new Promise((res) => {
  requestAnimationFrame(() => { requestAnimationFrame(() => { res(); }); });
});

interface Snap {
  cls: string | null;
  style: string | null;
  text: string | null;
  html: string | null;
}

const byId = (id: string): HTMLElement | null => document.getElementById(id);

export async function warmHudPaint(): Promise<void> {
  const hud = byId('hud');
  if (!hud) return;

  const snaps = new Map<HTMLElement, Snap>();
  const trash: HTMLElement[] = [];
  const snapOf = (el: HTMLElement): Snap => {
    let s = snaps.get(el);
    if (!s) {
      s = { cls: el.getAttribute('class'), style: el.getAttribute('style'), text: null, html: null };
      snaps.set(el, s);
    }
    return s;
  };
  const cls = (el: HTMLElement | null, add: string, del = ''): void => {
    if (!el) return;
    snapOf(el);
    if (del) el.classList.remove(...del.split(' '));
    if (add) el.classList.add(...add.split(' '));
  };
  const text = (el: HTMLElement | null, v: string): void => {
    if (!el) return;
    const s = snapOf(el);
    if (s.text === null) s.text = el.textContent ?? '';
    el.textContent = v;
  };
  const html = (el: HTMLElement | null, v: string): void => {
    if (!el) return;
    const s = snapOf(el);
    if (s.html === null) s.html = el.innerHTML;
    el.innerHTML = v;
  };
  const css = (el: HTMLElement | null, prop: string, v: string): void => {
    if (!el) return;
    snapOf(el);
    el.style.setProperty(prop, v);
  };
  const spawn = (parent: HTMLElement | null, className: string, props: Record<string, string>, label?: string): void => {
    if (!parent) return;
    const el = document.createElement('div');
    el.className = className;
    for (const [k, v] of Object.entries(props)) el.style.setProperty(k, v);
    if (label !== undefined) el.textContent = label;
    parent.appendChild(el);
    trash.push(el);
  };

  const panels = [byId('hud-p1'), byId('hud-p2')];
  const odWraps = [byId('p1-od-wrap'), byId('p2-od-wrap')];
  const odTags = [byId('p1-od-tag'), byId('p2-od-tag')];
  const odFills = [byId('p1-od'), byId('p2-od')];
  const hpFills = [byId('p1-hp'), byId('p2-hp')];
  const ghosts = [byId('p1-ghost'), byId('p2-ghost')];
  const enFills = [byId('p1-en'), byId('p2-en')];
  const propFills = [byId('p1-prop'), byId('p2-prop')];
  const timer = byId('hud-timer');
  const rp = [byId('rp-p1'), byId('rp-p2')];
  const vignette = byId('vignette');
  const skillBar = byId('skill-bar');
  const slots = skillBar ? Array.from(skillBar.querySelectorAll<HTMLElement>('.skill-slot')) : [];
  const comboTag = byId('air-combo');
  const comboN = byId('air-combo-n');
  const lockTag = byId('lock-tag');
  const adBox = byId('p1-ad');
  const announcer = byId('announcer');
  const hint = byId('hint-bar');
  const hintText = byId('hint-text');
  const feed = byId('feed');
  const dmgLayer = byId('damage-layer');
  const hitLayer = byId('hit-dirs');
  const flash = byId('flash');
  const fieldHud = byId('field-hud');
  const chips = ['obj-chip', 'ctrl-chip', 'sudden-chip', 'pve-chip', 'rule-chip'].map(byId);

  /** cd / label / charge 传 null 表示该相位不改。 */
  const setSlot = (slot: HTMLElement, add: string, del: string, cd: string | null, label: string | null, charge: string | null = null): void => {
    cls(slot, add, del);
    if (cd !== null) css(slot.querySelector<HTMLElement>('.sk-cd'), 'transform', `scaleY(${cd})`);
    if (label !== null) text(slot.querySelector<HTMLElement>('.sk-cd-t'), label);
    if (charge !== null) css(slot.querySelector<HTMLElement>('.sk-charge'), 'transform', `scaleY(${charge})`);
  };

  try {
    // 流光伪元素在动画首帧位于裁剪区外（translateX(-100%)），会被栅格器跳过；
    // 预热相位里钉在静止位置，让渐变层真正落一次纹理。
    const style = document.createElement('style');
    style.textContent = '#hud.warm-sheen .od-wrap.ready .bar.od .bar-fill::after, #hud.warm-sheen .skill-slot.od.ready .sk-charge::after { animation: none !important; transform: none !important; }';
    document.head.appendChild(style);
    cls(hud, 'warm-sheen');
    trash.push(style);

    // ── 1. 就绪 / 辉光 / 瞬时元素（伤害数字、受击弧、事件流、通报、提示条、目标 chips） ──
    for (let i = 0; i < 2; i++) {
      cls(odWraps[i], 'ready', 'active spent');
      text(odTags[i], '超载就绪 · 按 X');
      css(odFills[i], 'width', '100%');
      css(hpFills[i], 'width', '100%');
      css(ghosts[i], 'width', '100%');
      css(enFills[i], 'width', '100%');
      css(propFills[i], 'width', '100%');
    }
    cls(panels[0], 'low en-low', 'guard parry broken');
    cls(panels[1], 'parry', 'low guard broken en-low');
    const pips = '<i class="rp-pip won"></i><i class="rp-pip cur"></i><i class="rp-pip todo"></i><span class="rp-tag">赛点</span>';
    for (let i = 0; i < 2; i++) { html(rp[i], pips); cls(rp[i], 'mp'); }
    cls(comboTag, 'hot', 'hidden'); css(comboTag, 'animation', 'none'); text(comboN, '5');
    cls(lockTag, '', 'hidden'); css(lockTag, 'animation', 'none');
    // 事件标签（PARRY / COUNTER / BREAK / PERFECT DODGE）的四种色调皮肤
    const flagsHost = comboTag?.parentElement ?? null;
    for (const [k, ico] of [['parry', 'var(--vanta-cyan)'], ['counter', 'var(--vanta-amber)'], ['break', 'var(--vanta-danger)'], ['dodge', 'var(--vanta-success)']] as const) {
      spawn(flagsHost, 'event-tag', { animation: 'none', opacity: '1', '--ev-c': ico, '--ev-dur': '720ms' }, k === 'parry' ? 'PARRY 弹反' : k === 'break' ? 'BREAK 破防' : k === 'counter' ? 'COUNTER 反击' : 'PERFECT DODGE 完美闪避');
    }
    cls(timer, 'low sudden'); text(timer, '9');
    cls(vignette, 'on');
    cls(skillBar, 'broken');
    for (const s of slots) setSlot(s, 'ready', 'busy locked od-run used', '0', '', s.classList.contains('od') ? '1' : null);
    html(adBox, '<i></i><i></i>');
    html(announcer, '<span class="ann-main">GO!</span><span class="ann-sub">第 1 回合</span>');
    cls(announcer, 'show go has-sub');
    css(announcer, 'animation', 'none'); css(announcer, 'opacity', '1');
    cls(hint, 'cooldown', 'hidden resource guard info'); css(hint, 'animation', 'none'); css(hint, 'opacity', '1'); text(hintText, '技能冷却中');
    spawn(feed, 'feed-item', { animation: 'none' }, '破防');
    spawn(feed, 'feed-item amber', { animation: 'none' }, '超载就绪');
    spawn(feed, 'feed-item danger', { animation: 'none' }, '低血量');
    spawn(feed, 'feed-item ok', { animation: 'none' }, '占领完成');
    const dpos = { left: '50%', top: '50%', '--dx': '10px', '--dy': '-24px' };
    spawn(dmgLayer, 'dmg-num', dpos, '123');
    spawn(dmgLayer, 'dmg-num crit', dpos, '456');
    spawn(dmgLayer, 'dmg-num block', dpos, '格挡');
    spawn(dmgLayer, 'dmg-num heal', dpos, '+24');
    spawn(dmgLayer, 'dmg-num dot', dpos, '12');
    spawn(dmgLayer, 'dmg-num info', dpos, '破防');
    const hpos = { left: '50%', top: '50%', animation: 'none', opacity: '1' };
    spawn(hitLayer, 'hit-dir', hpos);
    spawn(hitLayer, 'hit-dir blocked', hpos);
    spawn(hitLayer, 'hit-dir heavy', hpos);
    spawn(hitLayer, 'hit-dir heavy blocked', hpos);
    css(flash, 'background', '#fff4d8'); css(flash, 'opacity', '.25');
    cls(fieldHud, '', 'hidden');
    for (const chip of chips) { cls(chip, '', 'hidden'); css(chip, 'animation', 'none'); }
    cls(chips[0], 'success p1 accent');
    cls(chips[1], 'p2');
    cls(chips[3], 'p1');
    text(byId('obj-text'), '核心即将刷新'); text(byId('ctrl-text'), '结构 60 / 80');
    text(byId('sudden-text'), '突然死亡 · 10s'); text(byId('pve-text'), '第 1 波 · 已破 0 阵 · 试炼'); text(byId('rule-text'), '无职业限制');
    css(byId('obj-fill'), 'width', '60%'); css(byId('ctrl-fill'), 'width', '60%');
    await nextFrame();

    // ── 2. 超载中 / 冷却遮罩与读秒 / 破防 / 防御 / 受击保护 / 锁定 ──
    cls(odWraps[0], 'active', 'ready spent'); text(odTags[0], '超载中 5.4s'); css(odFills[0], 'width', '85%');
    cls(odWraps[1], 'spent', 'ready active'); text(odTags[1], ''); css(odFills[1], 'width', '0%');
    cls(panels[0], 'guard', 'low parry broken en-low');
    cls(panels[1], 'broken', 'low guard parry en-low');
    cls(timer, '', 'low sudden'); text(timer, '45');
    cls(vignette, '', 'on');
    cls(skillBar, '', 'broken');
    if (slots[0]) setSlot(slots[0], 'ready', 'busy locked', '0', '');
    if (slots[1]) setSlot(slots[1], 'busy', 'ready locked', '0.5', '0.9');
    if (slots[2]) setSlot(slots[2], 'busy', 'ready locked', '0.7', '3');
    if (slots[3]) setSlot(slots[3], 'busy locked', 'ready', '0.4', '1.2');
    if (slots[4]) setSlot(slots[4], 'ready', 'busy locked', '0', '');
    if (slots[5]) setSlot(slots[5], 'od-run', 'ready busy used', '0.8', '5.4', '1');
    html(announcer, '<span class="ann-main">ROUND 2</span><span class="ann-sub">第 2 回合</span>');
    cls(announcer, 'show round has-sub', 'go');
    cls(hint, 'resource', 'cooldown guard info'); text(hintText, '能量不足');
    css(flash, 'background', '#ff4d5e'); css(flash, 'opacity', '.15');
    for (let i = 0; i < 2; i++) { html(rp[i], '<i class="rp-pip won"></i><i class="rp-pip won"></i>'); cls(rp[i], '', 'mp'); }
    html(adBox, '<i class="off"></i><i class="off"></i>');
    await nextFrame();

    // ── 3. K.O. 大字 / 弹反 + 对手低血 / 超载耗尽 ──
    html(announcer, '<span class="ann-main">K.O.</span><span class="ann-sub">赤刃 获胜</span>');
    cls(announcer, 'show ko has-sub', 'round');
    cls(panels[0], 'parry', 'low guard broken en-low');
    cls(panels[1], 'low', 'guard parry broken en-low');
    cls(odWraps[0], '', 'ready active spent'); text(odTags[0], ''); css(odFills[0], 'width', '0%');
    cls(odWraps[1], 'ready', 'active spent'); text(odTags[1], '超载就绪 · 按 X'); css(odFills[1], 'width', '100%');
    if (slots[5]) setSlot(slots[5], 'used', 'ready busy od-run', '1', '—', '0');
    if (slots[1]) setSlot(slots[1], 'ready', 'busy locked', '0', '');
    if (slots[2]) setSlot(slots[2], 'ready', 'busy locked', '0', '');
    if (slots[3]) setSlot(slots[3], 'ready', 'busy locked', '0', '');
    cls(hint, 'guard', 'cooldown resource info'); text(hintText, '防御中');
    await nextFrame();

    // ── 3b. 超载就绪槽（第 1 阶段的 ready 只画一次不够稳：面板与槽各再落一次） ──
    if (slots[5]) setSlot(slots[5], 'ready', 'busy locked used od-run', '0', '', '1');
    cls(odWraps[0], 'ready', 'active spent'); text(odTags[0], '超载就绪 · 按 X'); css(odFills[0], 'width', '100%');
    await nextFrame();

    // ── 4. TIME UP / 双方低血 / 计时器读秒 ──
    html(announcer, '<span class="ann-main">TIME UP</span>');
    cls(announcer, 'show timeup', 'ko has-sub');
    cls(panels[0], 'low', 'guard parry broken en-low');
    cls(panels[1], 'low', 'guard parry broken en-low');
    cls(timer, 'low sudden'); text(timer, '10');
    cls(hint, 'info', 'cooldown resource guard'); text(hintText, '回合结束');
    await nextFrame();

    // ── 5. 赛点 ──
    html(announcer, '<span class="ann-main">赛点！</span><span class="ann-sub">再胜一回合夺冠</span>');
    cls(announcer, 'show mp has-sub', 'timeup');
    cls(panels[0], 'guard', 'low parry broken en-low');
    cls(panels[1], '', 'low guard parry broken en-low');
    cls(timer, '', 'low sudden'); text(timer, '30');
    await nextFrame();

    // ── 6. 倒计时数字 / 面板回到常态 ──
    html(announcer, '<span class="ann-main">3</span>');
    cls(announcer, 'show count', 'mp has-sub');
    cls(panels[0], '', 'low guard parry broken en-low');
    await nextFrame();
  } finally {
    for (const n of trash) n.remove();
    for (const [el, s] of snaps) {
      if (s.cls === null) el.removeAttribute('class'); else el.setAttribute('class', s.cls);
      if (s.style === null) el.removeAttribute('style'); else el.setAttribute('style', s.style);
      if (s.text !== null) el.textContent = s.text;
      if (s.html !== null) el.innerHTML = s.html;
    }
  }
}
