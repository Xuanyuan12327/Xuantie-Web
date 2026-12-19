#!/usr/bin/env node
/**
 * V3.0 肉鸽主流程 Chrome E2E（`npm run test:e2e:roguelike`）。
 *
 * 启动 Vite dev server + 无头 Chrome/Chromium（原生 CDP，无额外依赖），以“真实玩家”路径驱动 v3.0 全链路：
 *   标题页（隐私同意弹窗 → 标题栏 → 三语切换 → 军械库弹窗）→ 天劫仪 → 分支地图（Esc 退回）
 *   → 固定种子四幕战役：选节点 → 实机 3D 战斗（真实 WASD 移动 / J 普攻 / 天空穹顶 / 敌人编成）
 *     → Boss 战（战前对话暂停冻结 → 跳过 → BossHud）→ 胜利结算 → 三选一规则卡 → 分支图
 *     → 幕间整备站（购买消耗品）→ 下一幕 → 第四幕 Boss → 结局页 → 返回标题
 *   → 每日种子入口 → 返回标题；全程零 console error。
 *
 * 产出：artifacts/e2e-roguelike/screens/*.png + artifacts/e2e-roguelike/report.json
 * 用法：npm run test:e2e:roguelike   （CHROME_PATH 可覆盖浏览器路径；E2E_QUALITY=high 可切换画质）
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const OUT = join(ROOT, 'artifacts', 'e2e-roguelike');
const SHOTS = join(OUT, 'screens');
const PORT = Number(process.env.E2E_RL_PORT || 4178);
const DBG_PORT = Number(process.env.E2E_RL_DBG_PORT || 9612);
const BASE = `http://127.0.0.1:${PORT}/`;
const STEP_TIMEOUT = Number(process.env.E2E_STEP_TIMEOUT || 60000);
const E2E_QUALITY = process.env.E2E_QUALITY || 'low';
/** Fixed seed for the deterministic Act 1 → Act 2 → Act 4 ending traversal. */
const RUN_SEED = 20260401;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const env = process.env.CHROME_PATH;
  const candidates = [
    env,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH.');
}

async function startDevServer() {
  const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(viteBin)) throw new Error('vite is not installed — run npm ci first');
  const proc = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT, stdio: 'ignore',
  });
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    try {
      const r = await fetch(BASE);
      if (r.ok) return proc;
    } catch { /* not ready yet */ }
  }
  proc.kill();
  throw new Error('dev server did not start');
}

class Cdp {
  constructor(ws, proc) {
    this.ws = ws;
    this.proc = proc;
    this.id = 0;
    this.pending = new Map();
    this.errors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p.rej(new Error(JSON.stringify(m.error)));
        else p.res(m.result);
      } else if (m.method === 'Runtime.consoleAPICalled') {
        const txt = (m.params.args || []).map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type)).join(' ');
        if (m.params.type === 'error') this.errors.push(`[console.error] ${txt}`);
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        this.errors.push(`[exception] ${d.exception?.description || d.text}`);
      } else if (m.method === 'Log.entryAdded') {
        const e = m.params.entry;
        if (e.level === 'error') this.errors.push(`[log.error] ${e.text} ${e.url || ''}`);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          rej(new Error('CDP timeout: ' + method));
        }
      }, 30000);
    });
  }
  async init(w, h) {
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  }
  async goto(url) {
    await this.send('Page.navigate', { url });
    await sleep(500);
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  }
  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(r.data, 'base64'));
  }
  async key(code, key, vk, down) {
    await this.send('Input.dispatchKeyEvent', {
      type: down ? 'keyDown' : 'keyUp', code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
    });
  }
  async press(code, key, vk, holdMs = 70) {
    await this.key(code, key, vk, true);
    await sleep(holdMs);
    await this.key(code, key, vk, false);
  }
  async clickAt(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(40);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }
  /** Real mouse click at the element's on-screen center (no synthetic el.click()). Scrolls it into view first. */
  async realClick(sel) {
    const locate = () => this.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2, vw: window.innerWidth, vh: window.innerHeight, top: document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)) === e || e.contains(document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))) }; })()`);
    let pt = await locate();
    if (!pt) throw new Error('realClick: not found / not visible ' + sel);
    if (pt.y < 0 || pt.y > pt.vh || pt.x < 0 || pt.x > pt.vw || !pt.top) {
      await this.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center', inline: 'center' }); return 1; })()`);
      await sleep(120);
      pt = await locate();
    }
    if (!pt) throw new Error('realClick: not found after scroll ' + sel);
    await this.clickAt(Math.round(pt.x), Math.round(pt.y));
  }
  async waitFor(expr, ms = STEP_TIMEOUT, label = expr) {
    const t0 = Date.now();
    let lastErr = '';
    while (Date.now() - t0 < ms) {
      try {
        if (await this.eval(expr)) return true;
      } catch (e) { lastErr = String(e.message || e); }
      await sleep(120);
    }
    throw new Error(`waitFor timeout: ${label}${lastErr ? ` (${lastErr})` : ''}`);
  }
  async waitState(want, ms = STEP_TIMEOUT) {
    return this.waitFor(`typeof __vanta !== 'undefined' && __vanta.getState() === ${JSON.stringify(want)}`, ms, 'state=' + want);
  }
  async close() {
    try { await this.send('Browser.close'); } catch { /* ignore */ }
    try { this.ws.close(); } catch { /* ignore */ }
    await sleep(250);
    try { this.proc.kill(); } catch { /* ignore */ }
  }
}

async function launchChrome(w, h) {
  const chrome = findChrome();
  const profile = join(os.tmpdir(), `xuantie-e2e-rl-profile-${Date.now()}`);
  mkdirSync(profile, { recursive: true });
  const proc = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${DBG_PORT}`,
    `--user-data-dir=${profile}`,
    `--window-size=${w},${h}`,
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion',
    '--enable-unsafe-swiftshader',
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    'about:blank',
  ], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try {
      const j = await (await fetch(`http://127.0.0.1:${DBG_PORT}/json/list`)).json();
      page = j.find((t) => t.type === 'page');
      if (page) break;
    } catch { /* starting */ }
  }
  if (!page) { proc.kill(); throw new Error('Chrome did not expose a debugging target'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return new Cdp(ws, proc);
}

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
  if (!ok) process.exitCode = 1;
}

const SCREEN = (id) => `#ui-root [data-screen-id="${id}"]`;

/** Verify an overlay fits inside the 1280x720 viewport and is actually the top-most interactive layer. */
async function overlayFits(s, id) {
  const r = await s.eval(`(() => {
    const e = document.querySelector(${JSON.stringify(SCREEN(id))});
    if (!e) return null;
    const rc = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return { x: Math.round(rc.left), y: Math.round(rc.top), w: Math.round(rc.width), h: Math.round(rc.height),
      vw: window.innerWidth, vh: window.innerHeight, display: cs.display, pe: cs.pointerEvents };
  })()`);
  const ok = !!r && r.display !== 'none' && r.pe !== 'none' && r.w > 100 && r.h > 40
    && r.x >= -2 && r.y >= -2 && r.x + r.w <= r.vw + 2 && r.y + r.h <= r.vh + 2;
  return { ok, r };
}

async function waitForNewBattle(s, label) {
  await s.waitFor(
    `(() => {
      if (typeof __vanta === 'undefined' || __vanta.getState() !== 'battle') return false;
      const c = __vanta.getCampaign();
      const b = __vanta.getBattle();
      const cfg = __vanta.getBattleCfg();
      return !!(b && !b.__e2eSeen && !b.frozen && cfg && cfg.mode === 'campaign' && c.isInCombat());
    })()`,
    STEP_TIMEOUT,
    label || 'campaign battle ready',
  );
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(SHOTS, { recursive: true });
  const server = await startDevServer();
  let s;
  try {
    s = await launchChrome(1280, 720);
    await s.init(1280, 720);
    await s.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try {
        localStorage.setItem('vanta3d_settings_v1', JSON.stringify({ master: 0, music: 0, sfx: 0, quality: ${JSON.stringify(E2E_QUALITY)}, shake: true }));
        localStorage.setItem('vanta3d_tutorial_done', '1');
      } catch {}`,
    });
    await s.goto(`${BASE}?fp=0`);
    await s.waitFor(`typeof __vanta !== 'undefined' && !!__vanta.getState()`, STEP_TIMEOUT, 'boot');
    await s.waitState('title');
    await s.eval(`document.fonts.load(${JSON.stringify('10px FusionPixel')}, 'P1 0123456789').then(() => document.fonts.ready).catch(() => {})`);
    await sleep(900);

    // ================================================================
    // 1) 首次启动隐私同意弹窗（未选择前不得发起遥测；Decline 后永久记住）
    // ================================================================
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('telemetry-consent-modal'))})`, STEP_TIMEOUT, 'telemetry modal');
    const tel = await s.eval(`(() => {
      const m = document.querySelector(${JSON.stringify(SCREEN('telemetry-consent-modal'))});
      return { accept: !!m.querySelector('[data-action="telemetry-accept"]'), decline: !!m.querySelector('[data-action="telemetry-decline"]'), consent: localStorage.getItem('vanta3d_telemetry_consent_v1') };
    })()`);
    check('boot: telemetry consent modal shown on first run (2 choices)', tel.accept && tel.decline && tel.consent === null, tel);
    await s.shot('01_title_consent');
    await s.realClick('[data-action="telemetry-decline"]');
    await sleep(250);
    const telAfter = await s.eval(`({ gone: !document.querySelector(${JSON.stringify(SCREEN('telemetry-consent-modal'))}), consent: localStorage.getItem('vanta3d_telemetry_consent_v1') })`);
    check('boot: decline closes modal and persists opted_out', telAfter.gone && telAfter.consent === 'opted_out', telAfter);

    // ================================================================
    // 2) 标题栏：四幕战役 / Boss Rush / 每日种子 / 军械库 / 语言
    // ================================================================
    const tb = await s.eval(`(() => {
      const bar = document.querySelector('#ui-root [data-screen-id="title-bar"]');
      if (!bar) return null;
      const cs = getComputedStyle(bar);
      return { visible: bar.style.display !== 'none' && cs.display !== 'none', buttons: Array.from(bar.querySelectorAll('[data-tb]')).map(b => b.dataset.tb), demoBadge: !!bar.querySelector('[data-role="demo-badge"]') };
    })()`);
    check('title bar: mounted with 5 buttons (campaign/bossRush/daily/armory/lang)', !!tb && tb.visible && ['campaign', 'bossRush', 'daily', 'armory', 'lang'].every((k) => tb.buttons.includes(k)), tb);
    check('title bar: full build shows no Demo badge', !!tb && tb.demoBadge === false);
    const tbOverlap = await s.eval(`(() => {
      const bar = document.querySelector('#ui-root [data-screen-id="title-bar"]');
      const tools = document.querySelector('#screen-title .tb-tools');
      const set = document.querySelector('#screen-title [data-action="settings"]');
      if (!bar || !tools || !set) return null;
      const a = bar.getBoundingClientRect(), b = tools.getBoundingClientRect(), c = set.getBoundingClientRect();
      const hit = document.elementFromPoint(Math.round(c.left + c.width / 2), Math.round(c.top + c.height / 2));
      const overlap = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      return { overlap, hit: hit ? (hit.closest('[data-action]')?.dataset?.action || hit.tagName) : null, barTop: Math.round(a.top), barBottom: Math.round(a.bottom), toolsBottom: Math.round(b.bottom) };
    })()`);
    check('title bar: sits below the topbar — profile / settings / help stay clickable', !!tbOverlap && !tbOverlap.overlap && tbOverlap.hit === 'settings', tbOverlap);
    const titleFit = await s.eval(`(() => {
      const vh = window.innerHeight;
      const box = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) };
      };
      const roster = box('#title-roster');
      const cta = box('.title-cta');
      const quick = box('.title-quick');
      const ok = [roster, cta, quick].every((b) => b && b.h >= 24 && b.top >= 0 && b.bottom <= vh + 2);
      return { ok, vh, roster, cta, quick, onboardVisible: !document.getElementById('title-onboard')?.classList.contains('hidden') };
    })()`);
    check('title: roster / CTA / quick nav stay unclipped even while onboarding card is visible', !!titleFit && titleFit.ok && titleFit.onboardVisible, titleFit);
    const obstructed = await s.eval(`Array.from(document.querySelectorAll('#screen-title button, .sa-title-bar button'))
      .filter(button => {
        const r = button.getBoundingClientRect();
        return r.width && r.height && !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }).map(button => button.id || button.dataset.tb || button.dataset.action || button.dataset.mech)`);
    check('title: first-run actions are individually clickable', obstructed.length === 0, obstructed);
    await s.shot('02_title_bar');

    // ================================================================
    // 3) 运行时三语切换（动态 UI + 静态 DOM 全量重绘与 zero-CJK 校验）
    // ================================================================
    const label = () => s.eval(`document.querySelector('[data-tb="campaign"]').textContent`);
    await s.realClick('[data-tb="lang"]');
    await sleep(250);
    const lEn = await label();
    const enTitleStats = await s.eval(`(() => {
      const cjk = /[\\u4e00-\\u9fff]/;
      const bar = document.querySelector('#ui-root [data-screen-id="title-bar"]')?.innerText || '';
      const brand = document.querySelector('.title-brand')?.innerText || '';
      const mech = document.querySelector('#title-mech')?.innerText || '';
      const cta = document.querySelector('.title-cta')?.innerText || '';
      const quick = document.querySelector('.title-quick')?.innerText || '';
      const profile = document.querySelector('#title-profile')?.innerText || '';
      const docTitle = document.title;
      return {
        lang: document.documentElement.lang,
        docTitle,
        barCjk: cjk.test(bar),
        titleCjk: cjk.test(brand + mech + cta + quick + profile + docTitle),
        profileCjk: cjk.test(profile),
        brandSample: brand.slice(0, 60),
        mechName: document.querySelector('#title-mech-name')?.textContent || '',
      };
    })()`);
    check(
      'i18n EN title: html[lang]=en, zero CJK across title bar/brand/mech/CTA/nav/profile',
      enTitleStats.lang === 'en' && !enTitleStats.barCjk && !enTitleStats.titleCjk && !enTitleStats.profileCjk && enTitleStats.mechName === 'Crimson Blade',
      enTitleStats,
    );
    await s.shot('02b_title_en');

    // EN Armory + HeatPact + RunMap zero-CJK checks
    await s.realClick('[data-tb="armory"]');
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('armory-modal'))})`, STEP_TIMEOUT, 'EN armory modal');
    await sleep(250);
    const enArmory = await s.eval(`(() => {
      const m = document.querySelector(${JSON.stringify(SCREEN('armory-modal'))});
      const txt = m ? (m.innerText || m.textContent || '') : '';
      return { cjk: /[\\u4e00-\\u9fff]/.test(txt), hasTitle: txt.includes('Armory') };
    })()`);
    check('i18n EN armory: zero CJK in ArmoryModal', !enArmory.cjk && enArmory.hasTitle, enArmory);
    await s.shot('03b_armory_en');
    await s.realClick('[data-action="close-armory"]');
    await sleep(200);

    await s.realClick('[data-tb="campaign"]');
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('heat-pact-modal'))})`, STEP_TIMEOUT, 'EN heat pact');
    await sleep(200);
    const enHeat = await s.eval(`(() => {
      const m = document.querySelector(${JSON.stringify(SCREEN('heat-pact-modal'))});
      const txt = m ? (m.innerText || m.textContent || '') : '';
      return { cjk: /[\\u4e00-\\u9fff]/.test(txt), len: txt.length };
    })()`);
    check('i18n EN heat pact: zero CJK', !enHeat.cjk && enHeat.len > 20, enHeat);
    await s.realClick(`${SCREEN('heat-pact-modal')} [data-action="confirm-heat"]`);
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))})`, STEP_TIMEOUT, 'EN run map');
    await sleep(200);
    const enMap = await s.eval(`(() => {
      const m = document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))});
      const txt = m ? (m.innerText || m.textContent || '') : '';
      return { cjk: /[\\u4e00-\\u9fff]/.test(txt), hasAct: /Act\\s+1/i.test(txt) };
    })()`);
    check('i18n EN run map: zero CJK', !enMap.cjk && enMap.hasAct, enMap);
    await s.press('Escape', 'Escape', 27, 60);
    await sleep(250);

    // Switch to JA & back to ZH
    await s.realClick('[data-tb="lang"]');
    await sleep(250);
    const lJa = await label();
    const htmlLangJa = await s.eval('document.documentElement.lang');
    const jaMech = await s.eval(`document.querySelector('#title-mech-role')?.textContent || ''`);
    await s.realClick('[data-tb="lang"]');
    await sleep(250);
    const lZh = await label();
    const htmlLangZh = await s.eval('document.documentElement.lang');
    check(
      'i18n: title bar cycles 中文 → EN → 日本語 → 中文 with full DOM sync',
      lEn === 'Campaign' && lJa === '4幕キャンペーン' && htmlLangJa === 'ja' && jaMech === '近接バースト' && lZh === '四幕战役' && htmlLangZh === 'zh-CN',
      { lEn, lJa, htmlLangJa, jaMech, lZh, htmlLangZh },
    );

    // ================================================================
    // 4) 军械库·档案弹窗（3 容错天赋 / 10 军械条目 / 7 涂装 / 图鉴）
    // ================================================================
    await s.realClick('[data-tb="armory"]');
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('armory-modal'))})`, STEP_TIMEOUT, 'armory modal');
    await sleep(250);
    const armory = await s.eval(`(() => {
      const m = document.querySelector(${JSON.stringify(SCREEN('armory-modal'))});
      const onboard = document.querySelector('#title-onboard');
      if (!m) return null;
      const skinBtns = Array.from(m.querySelectorAll('[data-skin-preset]'));
      const lockedBtns = skinBtns.filter((b) => b.dataset.skinPreset !== 'default');
      return {
        talents: m.querySelectorAll('[data-talent-id]').length,
        items: m.querySelectorAll('[data-armory-item]').length,
        skins: skinBtns.length,
        allLockedDisabled: lockedBtns.length >= 7 && lockedBtns.every((b) => b.disabled === true),
        onboardHidden: !onboard || getComputedStyle(onboard).display === 'none',
        hasEnglishOwned: /\\[(OWNED|EQUIPPED)\\]|Coins|Milestones|Honors/.test(m.textContent || ''),
      };
    })()`);
    check('armory: 3 mercy talents + 14 armory items + locked skins + onboarding hidden + zero EN mix', !!armory && armory.talents === 3 && armory.items === 14 && armory.skins >= 8 && armory.allLockedDisabled && armory.onboardHidden && !armory.hasEnglishOwned, armory);
    await s.shot('03_armory');
    await s.realClick('[data-action="close-armory"]');
    await sleep(250);
    check('armory: close button unmounts modal', await s.eval(`!document.querySelector(${JSON.stringify(SCREEN('armory-modal'))})`));

    // ================================================================
    // 5) 标题栏「四幕战役」→ 天劫仪 → 确认 → 分支图 → Esc 放弃回标题
    // ================================================================
    await s.realClick('[data-tb="campaign"]');
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('heat-pact-modal'))})`, STEP_TIMEOUT, 'heat pact modal');
    await sleep(250);
    const HEAT_MOD = `${SCREEN('heat-pact-modal')} [data-mod-id]`;
    const hp1 = await s.eval(`(() => {
      const c = __vanta.getCampaign();
      const bar = document.querySelector('#ui-root [data-screen-id="title-bar"]');
      return { phase: c.phase, state: __vanta.getState(), titleBarHidden: !!bar && bar.style.display === 'none', mods: document.querySelectorAll(${JSON.stringify(HEAT_MOD)}).length };
    })()`);
    check('heat pact: opens from title bar, hides title bar, lists 12 modifiers', hp1.phase === 'heat_pact' && hp1.state === 'title' && hp1.titleBarHidden && hp1.mods === 12, hp1);
    const fitHeat = await overlayFits(s, 'heat-pact-modal');
    check('heat pact: overlay fits 1280x720 viewport', fitHeat.ok, fitHeat.r);
    await s.shot('04_heat_pact');
    // toggle the first modifier → heat risk must increase, toggle again → back to 0
    await s.realClick(HEAT_MOD);
    await sleep(200);
    const heatOn = await s.eval(`(() => { const c = __vanta.getCampaign(); return { risk: c.heat.riskLevel, selected: c.selectedHeatIds.length, active: document.querySelector(${JSON.stringify(HEAT_MOD)}).dataset.active }; })()`);
    check('heat pact: toggling a modifier raises Heat risk & marks active', heatOn.risk >= 1 && heatOn.selected === 1 && heatOn.active === 'true', heatOn);
    // toggle the same modifier back off → heat risk must return to 0
    const firstModId = await s.eval(`document.querySelector(${JSON.stringify(HEAT_MOD)}).dataset.modId`);
    await s.realClick(`${SCREEN('heat-pact-modal')} [data-mod-id="${firstModId}"]`);
    await sleep(200);
    check('heat pact: toggling back restores risk 0', (await s.eval('__vanta.getCampaign().heat.riskLevel')) === 0);
    await s.realClick(`${SCREEN('heat-pact-modal')} [data-action="confirm-heat"]`);
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}) && __vanta.getCampaign().phase === 'map'`, STEP_TIMEOUT, 'run map after heat confirm');
    await sleep(200);
    const mapInfo = await s.eval(`({ act: __vanta.getCampaign().graph.currentAct, selectable: document.querySelectorAll('.sa-node-btn[data-selectable="true"]').length, total: document.querySelectorAll('.sa-node-btn').length, layers: document.querySelectorAll('.sa-run-layer').length })`);
    check('run map: Act 1 5-layer branching graph rendered with selectable layer-0 nodes', mapInfo.act === 1 && mapInfo.selectable >= 2 && mapInfo.total >= 12 && mapInfo.layers >= 7, mapInfo);
    const fitMap = await overlayFits(s, 'run-map-screen');
    check('run map: overlay fits 1280x720 viewport', fitMap.ok, fitMap.r);
    await s.shot('05_run_map');
    await s.press('Escape', 'Escape', 27, 60);
    await sleep(350);
    const afterEsc = await s.eval(`({ state: __vanta.getState(), phase: __vanta.getCampaign().phase, map: !!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}), titleBar: (() => { const b = document.querySelector('#ui-root [data-screen-id="title-bar"]'); return !!b && b.style.display !== 'none'; })() })`);
    check('run map: Esc backs out of pre-battle run to title (overlay cleared, title bar restored)', afterEsc.state === 'title' && afterEsc.phase === 'idle' && !afterEsc.map && afterEsc.titleBar, afterEsc);

    // ================================================================
    // 6) 固定种子四幕战役：Act 1 全程（实机战斗 → 选牌 → Boss → 整备站 → Act 2）
    // ================================================================
    await s.eval(`__vanta.getCampaign().startCampaignFlow('blade', 'campaign', 'core_striker', ${RUN_SEED}); 1`);
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('heat-pact-modal'))}) && __vanta.getCampaign().phase === 'heat_pact'`, STEP_TIMEOUT, 'fixed-seed heat pact');
    await sleep(150);
    await s.realClick(`${SCREEN('heat-pact-modal')} [data-action="confirm-heat"]`);
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}) && __vanta.getCampaign().graph.currentAct === 1`, STEP_TIMEOUT, 'fixed-seed act 1 map');
    await sleep(200);
    check('campaign: seed fixed run enters Act 1 map at Risk 0', await s.eval(`__vanta.getCampaign().seed === ${RUN_SEED} && __vanta.getCampaign().heat.riskLevel === 0 && __vanta.getCampaign().graph.acts.length === 4`));
    // M2-03: BuildInspectModal opens from RunMap header button and closes cleanly
    await s.realClick(`${SCREEN('run-map-screen')} [data-action="inspect-build"]`);
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('build-inspect-modal'))})`, STEP_TIMEOUT, 'build inspect modal open');
    const buildInspect = await s.eval(`(() => {
      const m = document.querySelector(${JSON.stringify(SCREEN('build-inspect-modal'))});
      return { hasCore: !!(m && m.querySelector('.is-core')), svgs: m ? m.querySelectorAll('.sa-badge svg').length : 0 };
    })()`);
    check('build inspect: opens from run map with equipped core and SVG badges', buildInspect.hasCore && buildInspect.svgs >= 1, buildInspect);
    await s.realClick('[data-action="close-build-inspect"]');
    await s.waitFor(`!document.querySelector(${JSON.stringify(SCREEN('build-inspect-modal'))})`, STEP_TIMEOUT, 'build inspect modal closed');

    let battleTested = false;
    let rewardTested = false;
    let bossTested = false;
    let eventTested = false;
    let intermissionReached = false;
    let equippedAfterReward = 0;
    const ACT1_MAP = 'dojo';

    for (let iter = 0; iter < 18; iter++) {
      const ph = await s.eval('__vanta.getCampaign().phase');
      if (ph === 'intermission') { intermissionReached = true; break; }
      if (ph !== 'map') throw new Error(`unexpected campaign phase before node pick: ${ph}`);
      await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))})`, STEP_TIMEOUT, 'map overlay (traversal)');
      await sleep(120);
      const nodes = await s.eval(`Array.from(document.querySelectorAll('.sa-node-btn[data-selectable="true"]')).map(b => ({ id: b.dataset.nodeId, kind: b.dataset.nodeKind }))`);
      if (!nodes.length) throw new Error('no selectable node on run map (iter ' + iter + ')');
      // First: prefer a combat/challenge node to exercise the real 3D battle; otherwise boss; otherwise first.
      let pick = null;
      if (!battleTested) pick = nodes.find((n) => n.kind === 'combat' || n.kind === 'challenge') || nodes.find((n) => n.kind === 'elite' || n.kind === 'hidden_elite') || nodes.find((n) => n.kind === 'boss');
      if (!pick) pick = nodes.find((n) => n.kind === 'boss' && !bossTested) || nodes[0];
      console.log(`  → iter ${iter}: act=${await s.eval('__vanta.getCampaign().graph.currentAct')} pick ${pick.id} (${pick.kind}) from [${nodes.map((n) => n.kind).join(', ')}]`);

      await s.eval(`(() => { const b = __vanta.getBattle(); if (b) b.__e2eSeen = true; return 1; })()`);
      await s.realClick(`.sa-node-btn[data-node-id="${pick.id}"]`);

      if (pick.kind === 'combat' || pick.kind === 'elite' || pick.kind === 'challenge' || pick.kind === 'hidden_elite' || pick.kind === 'boss') {
        await waitForNewBattle(s, `battle ready after ${pick.id}`);
        await sleep(250);
        const st0 = await s.eval(`(() => {
          const b = __vanta.getBattle(); const c = __vanta.getCampaign(); const p = b.fighters[0];
          return {
            state: __vanta.getState(), mode: b.opts.mode, actors: b.actors.length, enemies: b.enemiesOf(p).length,
            p1Alive: p.alive, p2Alive: b.actors[1].alive, p1IsPlayer: b.actors[0].role === 'player',
            dome: __vanta.getSkyDome(), hasBoss: !!c.activeBossHandle, bossId: c.activeBossId,
            dialogue: !!document.querySelector(${JSON.stringify(SCREEN('boss-dialogue-overlay'))}),
            hud: !!document.querySelector(${JSON.stringify(SCREEN('boss-hud'))}),
            paused: b.paused, frozen: b.frozen, time: b.time, timeLeft: b.timeLeft,
            rules: b.rules.getEquipped(0).length, nodeKind: c.activeNode && c.activeNode.kind,
            world: __vanta.getBattleCfg() && __vanta.getBattleCfg().mapId,
          };
        })()`);
        check(`battle[${pick.kind}]: campaign mode real 3D battle live`, st0.state === 'battle' && st0.mode === 'campaign' && st0.p1IsPlayer && st0.p1Alive && st0.frozen === false && st0.nodeKind === pick.kind, st0);
        check(`battle[${pick.kind}]: biome sky dome matches map (${ACT1_MAP})`, !!st0.dome && st0.dome.biome === ACT1_MAP && st0.dome.tris > 0, st0.dome);
        check(`battle[${pick.kind}]: rule core equipped on player (>=1)`, st0.rules >= 1, st0.rules);
        if (pick.kind === 'combat') {
          const hudState = await s.eval(`(() => {
            const p2 = document.getElementById('hud-p2');
            const timerCol = document.getElementById('hud-timer')?.closest('.timer-col');
            return {
              p2Hidden: !p2 || getComputedStyle(p2).display === 'none',
              timerHidden: !timerCol || getComputedStyle(timerCol).display === 'none',
              fpDefault: __vanta.getFp().on === true,
            };
          })()`);
          check('battle[combat]: dummy duel slot hidden + 3-minion pack spawned', st0.p2Alive === false && st0.actors >= 5 && st0.enemies === 3 && st0.hasBoss === false && hudState.p2Hidden && hudState.timerHidden, { actors: st0.actors, enemies: st0.enemies, p2Alive: st0.p2Alive, ...hudState });
          // M1-05: KeyV must toggle ONLY between Third-Person (default) and First-Person (2 modes)
          await s.press('KeyV', 'v', 86, 60);
          await sleep(160);
          const cam1 = await s.eval('__vanta.getFp().on');
          await s.press('KeyV', 'v', 86, 60);
          await sleep(160);
          const cam2 = await s.eval('__vanta.getFp().on');
          check('camera: KeyV toggles strictly between Third-Person (default) and First-Person', hudState.fpDefault === false && cam1 === true && cam2 === false, { fpDefault: hudState.fpDefault, cam1, cam2 });
        } else if (pick.kind === 'elite') {
          check('battle[elite]: corrupted elite boss handle alive via campaign spawn', st0.hasBoss === true && st0.bossId !== null && st0.enemies >= 1 && st0.actors >= 2, { bossId: st0.bossId, enemies: st0.enemies, actors: st0.actors });
        }
        if (pick.kind === 'boss') {
          check('battle[boss]: boss is real fighter actor[1] with BossHud mounted', st0.actors >= 3 && st0.hasBoss && st0.hud && st0.bossId === 'zhenyue_remnant', { actors: st0.actors, bossId: st0.bossId, hud: st0.hud });
          if (st0.dialogue) {
            check('battle[boss]: pre-fight dialogue overlay pauses the simulation', st0.paused === true, { paused: st0.paused });
            const tBefore = await s.eval('__vanta.getBattle().time');
            await sleep(500);
            const tAfter = await s.eval('__vanta.getBattle().time');
            check('battle[boss]: simulation clock frozen while dialogue is open', Math.abs(tAfter - tBefore) < 0.001, { tBefore, tAfter });
            const portraitOk = await s.eval(`(() => {
              const img = document.querySelector(${JSON.stringify(`${SCREEN('boss-dialogue-overlay')} .sa-dialogue-portrait`)});
              return !!img && img.complete && img.naturalWidth > 0;
            })()`);
            check('battle[boss]: 2D Boss portrait loads inside dialogue overlay', portraitOk);
            await s.shot('07_boss_dialogue');
            await s.realClick('[data-action="dialogue-skip"]');
            await s.waitFor(`!document.querySelector(${JSON.stringify(SCREEN('boss-dialogue-overlay'))})`, STEP_TIMEOUT, 'dialogue dismissed');
            await s.waitFor(`(() => { const b = __vanta.getBattle(); return b && b.paused === false && b.time > ${tAfter + 0.12}; })()`, STEP_TIMEOUT, 'boss sim resumed after dialogue');
            check('battle[boss]: skipping dialogue resumes the real boss fight', true);
            await sleep(200);
            await s.shot('08_boss_battle');
          } else {
            check('battle[boss]: dialogue overlay shown for first-time boss', false, 'dialogue overlay missing');
          }
          bossTested = true;
        } else if (pick.kind === 'combat' && !battleTested) {
          // ----------------------------------------------------------------
          // Real-player input inside the campaign battle: WASD movement + J basic attack.
          // ----------------------------------------------------------------
          await s.shot('06_campaign_battle');
          const before = await s.eval(`(() => { const b = __vanta.getBattle(); const p = b.fighters[0]; return { x: p.x, z: p.z, t: b.time, dealt: p.dealt }; })()`);
          await s.key('KeyD', 'd', 68, true);
          await s.key('KeyW', 'w', 87, true);
          await s.waitFor(`(() => { const b = __vanta.getBattle(); return b && b.time >= ${before.t + 0.45}; })()`, STEP_TIMEOUT, 'campaign sim clock advance');
          await s.key('KeyD', 'd', 68, false);
          await s.key('KeyW', 'w', 87, false);
          const after = await s.eval(`(() => { const b = __vanta.getBattle(); const p = b.fighters[0]; return { x: p.x, z: p.z, t: b.time, dealt: p.dealt }; })()`);
          const moved = Math.hypot(after.x - before.x, after.z - before.z);
          check('battle[combat]: real WASD input moves the player fighter (TPS)', moved > 0.25, { moved: +moved.toFixed(3), before, after });

          // Toggle TPS target lock with the real T key, stand beside the nearest minion, then hold a real left click on the canvas.
          const canvasPt = await s.eval(`(() => {
            const c = document.querySelector('canvas'); if (!c) return null;
            const r = c.getBoundingClientRect();
            const cands = [[0.5, 0.5], [0.5, 0.62], [0.35, 0.5], [0.65, 0.5], [0.5, 0.4], [0.25, 0.65], [0.75, 0.65], [0.5, 0.8]];
            for (const [fx, fy] of cands) { const x = Math.round(r.left + r.width * fx), y = Math.round(r.top + r.height * fy); if (document.elementFromPoint(x, y) === c) return { x, y }; }
            return null;
          })()`);
          check('battle[combat]: canvas is the top-most hit target for real mouse input', !!canvasPt, canvasPt);
          await s.press('KeyT', 't', 84, 70);
          await sleep(160);
          let hit = false;
          let attempt = 0;
          let samples = [];
          let dealtBefore = null;
          while (!hit && attempt < 3) {
            attempt++;
            dealtBefore = await s.eval(`(() => {
              const b = __vanta.getBattle();
              const p = b.fighters[0];
              const e = b.enemiesOf(p).find((x) => x.alive && x.invuln <= 0);
              if (!e) return null;
              p.x = e.x - 1.25; p.z = e.z; p.y = e.y;
              p.vx = 0; p.vy = 0; p.vz = 0;
              p.grounded = e.grounded; p.landingT = 0;
              p.state = 'idle'; p.stateT = 0;
              p.knockdown = false; p.airHitstun = 0; p.invuln = 0.8;
              return { dealt: p.dealt, hp: e.hp, tStart: b.time };
            })()`);
            await sleep(80);
            samples = [];
            if (canvasPt && dealtBefore) {
              await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: canvasPt.x, y: canvasPt.y, button: 'none', buttons: 0 });
              await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: canvasPt.x, y: canvasPt.y, button: 'left', buttons: 1, clickCount: 1 });
              const wallStart = Date.now();
              while (!hit && Date.now() - wallStart < 3500) {
                await sleep(80);
                const cur = await s.eval(`(() => {
                  const b = __vanta.getBattle(); const p = b.fighters[0]; const e = b.enemiesOf(p)[0]; const i = __vanta.getInput();
                  return {
                    t: +b.time.toFixed(2), st: p.state, at: +(p.attackT || 0).toFixed(2), dealt: +p.dealt.toFixed(1),
                    cap: i.captureMode, lock: i.lockOn, btn: Array.from(i.mouseButtons || []),
                    cd: +(p.basicCd || 0).toFixed(2), lt: +(p.landingT || 0).toFixed(2), hs: +(b.hitstopT || 0).toFixed(2),
                    d: e ? +Math.hypot(e.x - p.x, e.z - p.z).toFixed(2) : -1,
                    hp: e ? +e.hp.toFixed(1) : -1, hpP1: +p.hp.toFixed(1), inv: e ? e.invuln : -1,
                  };
                })()`);
                samples.push(cur);
                if (cur && cur.dealt > dealtBefore.dealt + 0.5) { hit = true; break; }
                if (cur && cur.t >= dealtBefore.tStart + 0.65 && samples.length >= 4) break;
              }
              await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: canvasPt.x, y: canvasPt.y, button: 'left', buttons: 0, clickCount: 1 });
            }
            if (!hit) await sleep(150);
          }
          check('battle[combat]: real mouse left-click executes a basic attack that damages a minion', hit, { dealtBefore, attempts: attempt, s0: samples[0], s2: samples[2], last: samples[samples.length - 1] });
          if (!hit) console.log('    attack samples: ' + JSON.stringify(samples));
          await s.shot('06b_campaign_attack');
          battleTested = true;
        }

        // Jump to the next battle to check rule cards picked from rewards are equipped in real combat.
        if (rewardTested && equippedAfterReward === 0) {
          equippedAfterReward = st0.rules;
        }

        // Assisted clear (same shortcut e2e-smoke uses): destroy Wave 1, verify Wave 2 reinforcements on combat/challenge nodes, then clear Wave 2.
        await s.eval(`(() => { const b = __vanta.getBattle(); const p = b.fighters[0]; for (const e of [...b.enemiesOf(p)]) { e.hp = 0; b.kill(e); } return 1; })()`);
        if (pick.kind === 'combat' || pick.kind === 'challenge') {
          await s.waitFor(`(() => { const b = __vanta.getBattle(); const c = __vanta.getCampaign(); return !b || c.phase !== 'combat' || b.enemiesOf(b.fighters[0]).length >= 1; })()`, STEP_TIMEOUT, 'wave 2 reinforcements or victory');
          const wave2Count = await s.eval(`(() => { const b = __vanta.getBattle(); const c = __vanta.getCampaign(); return b && c.phase === 'combat' ? b.enemiesOf(b.fighters[0]).length : 0; })()`);
          check(`battle[${pick.kind}]: clearing Wave 1 spawns Wave 2 reinforcements`, wave2Count >= 1, { wave2Count });
          if (wave2Count > 0) {
            await s.eval(`(() => { const b = __vanta.getBattle(); const p = b.fighters[0]; for (const e of [...b.enemiesOf(p)]) { e.hp = 0; b.kill(e); } return 1; })()`);
          }
        }
        await s.waitFor(`(() => { const ph = __vanta.getCampaign().phase; return ph === 'reward' || ph === 'intermission' || ph === 'ending' || __vanta.getState() !== 'battle'; })()`, STEP_TIMEOUT, 'victory resolution after clearing enemies');
        const vphase = await s.eval('__vanta.getCampaign().phase');
        console.log(`    victory → phase=${vphase}`);
        if (vphase === 'reward') {
          await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('card-reward-screen'))})`, STEP_TIMEOUT, 'card reward screen');
          await sleep(200);
          const reward = await s.eval(`(() => {
            const e = document.querySelector(${JSON.stringify(SCREEN('card-reward-screen'))});
            const ih = document.getElementById('impact-hud');
            const text = e.textContent || '';
            const descs = Array.from(e.querySelectorAll('.sa-card-desc')).map((d) => (d.textContent || '').trim());
            return {
              choices: e.querySelectorAll('.sa-card-grid button[data-card-id]').length,
              skip: !!e.querySelector('[data-action="skip-reward"]'),
              cards: __vanta.getCampaign().economy.players[0].cards.length,
              hasRawKey: /\\[[a-z]+_[a-z_]+\\]|Rule Card/.test(text),
              allHaveDescs: descs.length === 3 && descs.every((d) => d.length >= 6),
              impactCleared: !ih || !ih.classList.contains('on'),
            };
          })()`);
          check('reward: 3 structured cards + skip + localized archetypes + descriptions + no lingering FX', reward.choices === 3 && reward.skip && !reward.hasRawKey && reward.allHaveDescs && reward.impactCleared, reward);
          const fitReward = await overlayFits(s, 'card-reward-screen');
          check('reward: overlay fits 1280x720 viewport', fitReward.ok, fitReward.r);
          if (!rewardTested) await s.shot('09_card_reward');
          await s.realClick('.sa-card-grid button[data-card-id]');
          await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}) && __vanta.getCampaign().phase === 'map'`, STEP_TIMEOUT, 'map after picking card');
          const cardsAfter = await s.eval('__vanta.getCampaign().economy.players[0].cards.length');
          check('reward: picked card is added to the run build', cardsAfter === reward.cards + 1, { before: reward.cards, after: cardsAfter });
          if (!rewardTested) {
            const snapCheck = await s.eval(`(() => {
              const raw = localStorage.getItem('xuantie_active_run_v1');
              if (!raw) return { ok: false };
              const p = JSON.parse(raw);
              return { ok: !!(p && p.payload && typeof p.checksum === 'number'), act: p?.payload?.graph?.currentAct, cards: p?.payload?.economy?.players?.[0]?.cards?.length };
            })()`);
            check('autosave: xuantie_active_run_v1 snapshot persisted cleanly after node reward', snapCheck.ok && snapCheck.act === 1 && snapCheck.cards >= 1, snapCheck);
          }
          rewardTested = true;
        } else if (vphase === 'intermission') {
          await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('intermission-screen'))})`, STEP_TIMEOUT, 'intermission screen');
          intermissionReached = true;
          break;
        }
      } else if (pick.kind === 'event') {
        await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('event-choice-screen'))})`, STEP_TIMEOUT, 'event choice screen');
        await sleep(200);
        const opts = await s.eval(`document.querySelectorAll('.sa-event-options button[data-option-id]').length`);
        check('event: 2 narrative choices rendered', opts === 2, opts);
        const fitEv = await overlayFits(s, 'event-choice-screen');
        check('event: overlay fits 1280x720 viewport', fitEv.ok, fitEv.r);
        if (!eventTested) await s.shot('10_event_choice');
        // choose the option that never costs shards (idx 0 or whichever affordable): pick first affordable via real click
        await s.realClick('.sa-event-options button[data-option-id]');
        await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}) && __vanta.getCampaign().phase === 'map'`, STEP_TIMEOUT, 'map after event');
        eventTested = true;
      } else if (pick.kind === 'supply' || pick.kind === 'black_market' || pick.kind === 'treasure' || pick.kind === 'forge') {
        await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('card-reward-screen'))})`, STEP_TIMEOUT, 'non-combat node reward');
        await sleep(150);
        await s.realClick(`${SCREEN('card-reward-screen')} [data-action="skip-reward"]`);
        await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}) && __vanta.getCampaign().phase === 'map'`, STEP_TIMEOUT, 'map after node reward');
      } else if (pick.kind === 'intermission') {
        await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('intermission-screen'))})`, STEP_TIMEOUT, 'intermission screen');
        intermissionReached = true;
        break;
      }
    }

    check('act 1: full traversal reached the intermission (boss cleared through real flow)', intermissionReached && bossTested && battleTested && rewardTested, { intermissionReached, bossTested, battleTested, rewardTested, eventTested });
    check('build: rule cards from rewards are equipped in the next real battle (core + card >= 2)', equippedAfterReward >= 2, { equippedAfterReward });

    // ================================================================
    // 7) 幕间整备站：购买消耗品 → 准备下一幕 → Act 2 分支图
    // ================================================================
    if (intermissionReached) {
      await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('intermission-screen'))})`, STEP_TIMEOUT, 'intermission screen visible');
      await sleep(250);
      const fitInter = await overlayFits(s, 'intermission-screen');
      check('intermission: overlay fits 1280x720 viewport', fitInter.ok, fitInter.r);
      await s.shot('11_intermission');
      const shopBefore = await s.eval(`(() => {
        const p = __vanta.getCampaign().economy.players[0];
        const scr = document.querySelector(${JSON.stringify(SCREEN('intermission-screen'))});
        const btn = document.querySelector('[data-action="buy-consumable"]');
        const hasRawCardId = /\\b(?:a1_[bctg]_|u_|b_|c_|t_|d_|f_|n_|w_)[a-z0-9_]+/.test(scr ? scr.textContent || '' : '');
        return { shards: p.shards, consumables: p.consumables.length, canBuy: !!btn && !btn.disabled, hasRawCardId };
      })()`);
      check('intermission: shop offers affordable consumable & hides raw internal card IDs', shopBefore.canBuy && shopBefore.shards >= 70 && !shopBefore.hasRawCardId, shopBefore);
      await s.realClick(`${SCREEN('intermission-screen')} [data-action="buy-consumable"]`);
      await sleep(250);
      const shopAfter = await s.eval(`(() => { const p = __vanta.getCampaign().economy.players[0]; const w = document.querySelector(${JSON.stringify(`${SCREEN('intermission-screen')} [data-role="shards"]`)}); return { shards: p.shards, consumables: p.consumables.length, wallet: w ? w.textContent : '' }; })()`);
      check('intermission: buying consumable deducts shards and adds item', shopAfter.consumables === shopBefore.consumables + 1 && shopAfter.shards === shopBefore.shards - 70, shopAfter);
      await s.realClick(`${SCREEN('intermission-screen')} [data-action="ready-next"]`);
      await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}) && __vanta.getCampaign().graph.currentAct === 2 && __vanta.getCampaign().phase === 'map'`, STEP_TIMEOUT, 'act 2 map after ready');
      await sleep(200);
      const act2 = await s.eval(`({ act: __vanta.getCampaign().graph.currentAct, selectable: document.querySelectorAll('.sa-node-btn[data-selectable="true"]').length, prevCleared: __vanta.getCampaign().graph.acts[0].nodes.find(n => n.id === 'a1_shop').cleared })`);
      check('intermission: ready advances the run into Act 2 map', act2.act === 2 && act2.selectable >= 2 && act2.prevCleared === true, act2);
      await s.shot('12_act2_map');
    }

    // ================================================================
    // 8) 跳至第四幕 Boss（测试捷径：直接把当前节点指向 Act 4 第 5 层）→ 结局页 → 返回标题
    // ================================================================
    await s.eval(`(() => { const c = __vanta.getCampaign(); c.graph.currentAct = 4; c.graph.currentNodeId = 'a4_l4_0'; c.openRunMap(); return 1; })()`);
    await s.waitFor(`!!document.querySelector('.sa-node-btn[data-node-id="a4_boss"][data-selectable="true"]')`, STEP_TIMEOUT, 'act 4 boss node selectable');
    await sleep(150);
    await s.eval(`(() => { const b = __vanta.getBattle(); if (b) b.__e2eSeen = true; return 1; })()`);
    await s.realClick('.sa-node-btn[data-node-id="a4_boss"]');
    await waitForNewBattle(s, 'act 4 boss battle ready');
    await sleep(250);
    const a4 = await s.eval(`(() => {
      const b = __vanta.getBattle(); const c = __vanta.getCampaign();
      return { bossId: c.activeBossId, dome: __vanta.getSkyDome() && __vanta.getSkyDome().biome, map: __vanta.getBattleCfg().mapId,
        dialogue: !!document.querySelector(${JSON.stringify(SCREEN('boss-dialogue-overlay'))}), hud: !!document.querySelector(${JSON.stringify(SCREEN('boss-hud'))}),
        bossAlive: b.actors[1].alive, actors: b.actors.length, enemies: b.enemiesOf(b.fighters[0]).length,
        finale: __vanta.getBattleCfg().campaignFinale };
    })()`);
    check('act 4 boss: Taixu Colossus spawns in lava biome with BossHud', a4.bossId === 'taixu_colossus' && a4.map === 'lava' && a4.dome === 'lava' && a4.hud && a4.bossAlive && a4.actors >= 3, a4);
    if (a4.dialogue) {
      await sleep(150);
      await s.shot('13_act4_boss_dialogue');
      await s.realClick('[data-action="dialogue-skip"]');
      await s.waitFor(`!document.querySelector(${JSON.stringify(SCREEN('boss-dialogue-overlay'))})`, STEP_TIMEOUT, 'act 4 dialogue dismissed');
      await sleep(250);
    }
    await s.shot('14_act4_boss_battle');
    const bossOverlap = await s.eval(`(() => {
      const hud = document.querySelector('#ui-root [data-screen-id="boss-hud"]');
      const ann = document.getElementById('announcer');
      if (!hud || !ann || getComputedStyle(ann).display === 'none') return { overlap: false, checked: false };
      const a = hud.getBoundingClientRect();
      const b = ann.getBoundingClientRect();
      const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return { overlap: ix > 4 && iy > 4, checked: true, hudBottom: Math.round(a.bottom), annTop: Math.round(b.top) };
    })()`);
    check('boss hud: never overlaps announcer banner', !bossOverlap.overlap, bossOverlap);
    await s.eval(`(() => { const b = __vanta.getBattle(); const p = b.fighters[0]; for (const e of [...b.enemiesOf(p)]) { e.hp = 0; b.kill(e); } return 1; })()`);
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('ending-screen'))}) && __vanta.getCampaign().phase === 'ending'`, STEP_TIMEOUT, 'ending screen after act 4 boss');
    await sleep(300);
    const ending = await s.eval(`(() => {
      const e = document.querySelector(${JSON.stringify(SCREEN('ending-screen'))});
      const ih = document.getElementById('impact-hud');
      const meta = __vanta.getMeta();
      return { type: e.dataset.endingType, impactCleared: !ih || !ih.classList.contains('on'), text: e.textContent.replace(/\\s+/g, ' ').slice(0, 260), artLoaded: !!(e.querySelector('.sa-ending-art') && e.querySelector('.sa-ending-art').complete && e.querySelector('.sa-ending-art').naturalWidth > 0), honor: meta.p.armory.unlockedHonors.includes('honor_normal_clear'), endingCodex: meta.p.armory.codexEndings.includes('normal'), bossCodex: meta.p.armory.codexBosses.includes('taixu_colossus'), share: !!e.querySelector('[data-action="export-share"]'), home: !!e.querySelector('[data-action="return-home"]') };
    })()`);
    check('ending: normal ending screen with key visual art + run summary + honor + codex recorded + no lingering FX', ending.type === 'normal' && ending.artLoaded && ending.impactCleared && ending.text.includes('赤刃') && ending.text.includes('破军玄核') && !ending.text.includes('core_striker') && ending.honor && ending.endingCodex && ending.bossCodex && ending.share && ending.home, ending);
    const fitEnd = await overlayFits(s, 'ending-screen');
    check('ending: overlay fits 1280x720 viewport', fitEnd.ok, fitEnd.r);
    await s.shot('15_ending');
    await s.realClick('[data-action="return-home"]');
    await s.waitFor(`__vanta.getState() === 'title' && __vanta.getCampaign().phase === 'idle' && !document.querySelector(${JSON.stringify(SCREEN('ending-screen'))})`, STEP_TIMEOUT, 'return home after ending');
    await sleep(300);
    const home = await s.eval(`(() => { const bar = document.querySelector('#ui-root [data-screen-id="title-bar"]'); return { state: __vanta.getState(), phase: __vanta.getCampaign().phase, battle: !!__vanta.getBattle(), titleBar: !!bar && bar.style.display !== 'none', clearedSnap: !localStorage.getItem('xuantie_active_run_v1') }; })()`);
    check('ending: return-home clears run + battle + autosave and restores the title bar', home.state === 'title' && home.phase === 'idle' && !home.battle && home.titleBar && home.clearedSnap, home);

    // ================================================================
    // 9) 每日种子入口（标题栏）→ 直接进入预设天劫的分支图 → Esc 退回标题
    // ================================================================
    await s.realClick('[data-tb="daily"]');
    await s.waitFor(`!!document.querySelector(${JSON.stringify(SCREEN('run-map-screen'))}) && __vanta.getCampaign().playMode === 'daily' && __vanta.getCampaign().phase === 'map'`, STEP_TIMEOUT, 'daily seed map');
    await sleep(200);
    const daily = await s.eval(`({ mode: __vanta.getCampaign().playMode, risk: __vanta.getCampaign().heat.riskLevel, daily: !!__vanta.getCampaign().dailyRunner, seed: __vanta.getCampaign().seed })`);
    check('daily seed: title-bar entry opens preset-modifier map directly', daily.mode === 'daily' && daily.risk >= 1 && daily.daily === true && daily.seed > 0, daily);
    await s.press('Escape', 'Escape', 27, 60);
    await sleep(300);
    check('daily seed: Esc returns to title with campaign idle', await s.eval(`__vanta.getState() === 'title' && __vanta.getCampaign().phase === 'idle'`));

    // ================================================================
    // 10) 全程零 console error / 未捕获异常
    // ================================================================
    check('no console errors or uncaught exceptions during the whole run', s.errors.length === 0, s.errors.slice(0, 8));
  } finally {
    if (s) await s.close();
    server.kill();
  }
  const passed = checks.filter((c) => c.ok).length;
  writeFileSync(join(OUT, 'report.json'), JSON.stringify({ ranAt: new Date().toISOString(), passed, total: checks.length, checks }, null, 2));
  console.log(`\nRoguelike E2E: ${passed}/${checks.length} checks passed`);
  if (passed !== checks.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error('Roguelike E2E fatal:', e);
  process.exitCode = 1;
  process.exit(1);
});
