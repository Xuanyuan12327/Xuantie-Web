#!/usr/bin/env node
/**
 * Browser end-to-end smoke test for Xuantie-Web.
 *
 * Starts the Vite dev server, launches headless Chrome/Chromium over CDP (no extra
 * npm dependencies), drives the golden path with real input events, audits HUD layout
 * across key resolutions, checks audio arming, replay v2 persistence, focus trapping,
 * GPU leak probe, and writes screenshots + report under artifacts/e2e/.
 *
 * Usage: npm run test:e2e        (set CHROME_PATH to override browser binary)
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const OUT = join(ROOT, 'artifacts', 'e2e');
const SHOTS = join(OUT, 'screens');
const PORT = Number(process.env.E2E_PORT || 4177);
const DBG_PORT = Number(process.env.E2E_DBG_PORT || 9611);
const BASE = `http://127.0.0.1:${PORT}/`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// CI 的 ubuntu runner 没有 GPU，无头 Chrome 走 SwiftShader 软渲染，实测只有 ~1 fps（单帧 ~0.85s）。
// 而战斗/VS 的状态切换依赖 rAF 双帧、着色器预热与逐帧计时（dt 上限 0.05s），固定 sleep 和
// 十几秒级超时在慢机上会产生假失败。条件等待一律放宽上限（条件满足即刻返回，不影响本地耗时）。
const STEP_TIMEOUT = Number(process.env.E2E_STEP_TIMEOUT || 60000);
const E2E_QUALITY = process.env.E2E_QUALITY || (process.argv.includes('--high') ? 'high' : 'low');
const ART_REVIEW = process.env.E2E_ART_REVIEW === '1';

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
  for (let i = 0; i < 100; i++) {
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
    await this.setViewport(w, h);
  }
  async setViewport(w, h) {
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
    return join(SHOTS, `${name}.png`);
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
  async realClick(sel) {
    const pt = await this.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!pt) throw new Error('realClick: not found ' + sel);
    await this.clickAt(Math.round(pt.x), Math.round(pt.y));
  }
  async clickSel(sel) {
    const ok = await this.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
    if (!ok) throw new Error('clickSel: not found ' + sel);
    await sleep(200);
  }
  async waitFor(expr, ms = STEP_TIMEOUT, label = expr) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try {
        if (await this.eval(expr)) return true;
      } catch { /* navigating */ }
      await sleep(120);
    }
    throw new Error('waitFor timeout: ' + label);
  }
  async waitState(want, ms = STEP_TIMEOUT) {
    try {
      return await this.waitFor(`typeof __vanta !== 'undefined' && __vanta.getState() === ${JSON.stringify(want)}`, ms, 'state=' + want);
    } catch (e) {
      let detail = '';
      try {
        detail = ` actual=${await this.eval(`typeof __vanta !== 'undefined' ? __vanta.getState() : 'no-api'`)}`;
        const veil = await this.eval(`(() => { const v = document.querySelector('#arena-loading'); return v ? v.className : 'no-veil'; })()`);
        detail += ` veil=${JSON.stringify(veil)}`;
      } catch { /* page gone */ }
      throw new Error(e.message + detail);
    }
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
  const profile = join(os.tmpdir(), `xuantie-e2e-profile-${Date.now()}`);
  mkdirSync(profile, { recursive: true });
  let stderrBuf = '';
  const proc = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${DBG_PORT}`,
    `--user-data-dir=${profile}`,
    `--window-size=${w},${h}`,
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu-sandbox',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion',
    '--enable-unsafe-swiftshader',
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  proc.stderr?.on('data', (chunk) => {
    stderrBuf = (stderrBuf + String(chunk)).slice(-1200);
  });
  let page = null;
  for (let i = 0; i < 160; i++) {
    await sleep(250);
    if (proc.exitCode !== null) break;
    try {
      const j = await (await fetch(`http://127.0.0.1:${DBG_PORT}/json/list`)).json();
      page = j.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) || j.find((t) => t.webSocketDebuggerUrl) || null;
      if (page) break;
    } catch { /* starting */ }
  }
  if (!page) {
    try { proc.kill(); } catch { /* ignore */ }
    throw new Error(`Chrome did not expose a debugging target (exit=${proc.exitCode}): ${stderrBuf}`);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const s = new Cdp(ws, proc);
  s.profileDir = profile;
  return s;
}

const LAYOUT_PROBE = `(() => {
  const W = window.innerWidth, H = window.innerHeight;
  const out = { W, H, overflowX: document.documentElement.scrollWidth - W, overflowY: document.documentElement.scrollHeight - H, panels: [] };
  const roots = ['#hud', '#screen-title', '#screen-select', '#screen-map', '#screen-result', '#train-panel', '#field-hud', '.field-hud'];
  // Full-screen pointer-events:none layers and stacked bar fills are intentional overlays, not panels.
  const skip = new Set(['hit-dirs', 'p1-ghost', 'p2-ghost', 'p1-hp', 'p2-hp']);
  // 根选择器可能嵌套（如 #field-hud 位于 #hud 内），同一元素会被多个根重复采集，
  // 进而在重叠检测里与自己配对；按元素去重。
  const seenEls = new Set();
  for (const r of roots) {
    const root = document.querySelector(r);
    if (!root) continue;
    const st = getComputedStyle(root);
    if (st.display === 'none' || st.visibility === 'hidden') continue;
    const ids = root.querySelectorAll('[id]');
    for (const e of ids) {
      if (seenEls.has(e)) continue;
      seenEls.add(e);
      if (skip.has(e.id)) continue;
      const es = getComputedStyle(e);
      if (es.display === 'none' || es.visibility === 'hidden' || +es.opacity === 0) continue;
      const rc = e.getBoundingClientRect();
      if (rc.width < 2 || rc.height < 2) continue;
      let wrapper = false;
      for (const c of ids) {
        if (c !== e && e.contains(c)) {
          const cs = getComputedStyle(c);
          if (cs.display !== 'none') { wrapper = true; break; }
        }
      }
      if (wrapper) continue;
      out.panels.push({ id: e.id, x: Math.round(rc.left), y: Math.round(rc.top), w: Math.round(rc.width), h: Math.round(rc.height),
        out: rc.left < -1 || rc.top < -1 || rc.right > W + 1 || rc.bottom > H + 1 });
    }
  }
  out.outOfViewport = out.panels.filter((p) => p.out).map((p) => p.id);
  const overlaps = [];
  for (let i = 0; i < out.panels.length; i++) {
    for (let j = i + 1; j < out.panels.length; j++) {
      const a = out.panels[i], b = out.panels[j];
      const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ix > 4 && iy > 4 && ix * iy > 160) overlaps.push({ a: a.id, b: b.id, area: ix * iy });
    }
  }
  out.overlaps = overlaps.slice(0, 12);
  return out;
})()`;

const RESOS = [
  [601, 623], [960, 540], [1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [2560, 1080],
];

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
  if (!ok) process.exitCode = 1;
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
      // quality 默认 'low' —— CI runner 无 GPU（SwiftShader 软渲染），high 档后处理 + 阴影只有 ~1 fps，
      // 整条冒烟链路会被拖到十分钟级并撞上各状态等待超时；low 档仍走完整战斗/回放/结算逻辑。
      // 本地需要看 high 档截图时可用 E2E_QUALITY=high 覆盖。
      source: `try {
        localStorage.setItem('vanta3d_settings_v1', JSON.stringify({ master: 0, music: 0, sfx: 0, quality: ${JSON.stringify(E2E_QUALITY)}, shake: true }));
        localStorage.setItem('vanta3d_tutorial_done', '1');
      } catch {}`,
    });
    await s.goto(`${BASE}?fp=0`);
    await s.waitFor(`typeof __vanta !== 'undefined' && !!__vanta.getState()`, STEP_TIMEOUT, 'boot');
    await s.waitState('title');
    await s.eval('document.fonts.ready.then(() => true)');
    await sleep(1200);

    // A. Audio is armed only after a real user gesture.
    const audioPre = await s.eval('__vanta.getAudio().stats()');
    check('audio: no AudioContext before gesture', audioPre.unlocked === false && audioPre.state === 'none', audioPre);

    // A2. v3.0 first-run telemetry consent modal sits on top of the title screen; decline it with a real click
    // so the rest of the smoke flow (onboarding, title, pause Esc) is interactive again.
    const consentShown = await s.eval(`!!document.querySelector('#ui-root [data-screen-id="telemetry-consent-modal"]')`);
    if (consentShown) {
      await s.realClick('#ui-root [data-action="telemetry-decline"]');
      await sleep(450);
      check('v3.0 consent modal dismissed (opted_out persisted)', await s.eval(`!document.querySelector('#ui-root [data-screen-id="telemetry-consent-modal"]') && localStorage.getItem('vanta3d_telemetry_consent_v1') === 'opted_out'`));
    }

    // B. Dismiss first-run onboarding with a real click (also unlocks audio), then title -> select.
    const onboard = await s.eval(`(() => { const e = document.querySelector('#onboard-skip'); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 2 && getComputedStyle(document.querySelector('#title-onboard')).display !== 'none'; })()`);
    if (onboard) { await s.realClick('#onboard-skip'); await sleep(500); }
    const audioPost = await s.eval('__vanta.getAudio().stats()');
    check('audio: unlocks after first gesture', audioPost.unlocked === true && audioPost.state !== 'none', audioPost);
    await s.shot('title');
    if (ART_REVIEW) {
      for (const [w, h] of [[601, 623], [390, 844], [844, 390], [1920, 1080]]) {
        await s.setViewport(w, h);
        await sleep(400);
        await s.shot(`title_${w}x${h}`);
      }
      await s.setViewport(1280, 720);
      await sleep(450);
    }
    await s.realClick('#title-inspect');
    await s.waitFor(`document.querySelector('#title-inspect').getAttribute('aria-pressed') === 'true'`);
    await sleep(1150);
    await s.shot('inspect');
    if (process.argv.includes('--guardians') || process.argv.includes('--liveries') || process.argv.includes('--sentries')) {
      const ids = process.argv.includes('--sentries') ? ['drone','turret','trooper','shield_heavy','caster'] : process.argv.includes('--guardians')
        ? ['zhenyue_remnant','yuantong_deep','lingshu_phantom','taixu_colossus','primordial_xuantie']
        : ['blade_obsidian','cannon_cobalt','tank_vermilion','dash_phantom','falcon_arctic','anvil_magma','wolf_bloodmoon','honor_primordial'];
      for (const id of ids) {
        const args = !process.argv.includes('--liveries') ? [id] : [id.startsWith('honor') ? 'blade' : id.split('_')[0], 'skin_'+id];
        await s.eval('__vanta.reviewFrame(...'+JSON.stringify(args)+')');
        await sleep(920);
        await s.shot('rig_'+id);
      }
      check('exhibits: no browser errors',s.errors.length===0,s.errors);
      return;
    }
    if (process.argv.includes('--roster')) {
      for (const id of ['blade', 'cannon', 'tank', 'dash', 'falcon', 'anvil', 'wolf']) {
        await s.realClick(`#title-roster [data-mech="${id}"]`);
        await sleep(1050);
        await s.shot('rig_' + id);
      }
      check('hangar: no errors while switching 3D rigs', s.errors.length === 0, s.errors);
      return;
    }
    await s.press('Escape', 'Escape', 27, 60);
    await sleep(500);
    check('hangar: Escape leaves 3D inspection', await s.eval(`document.querySelector('#title-inspect').getAttribute('aria-pressed') === 'false'`));
    await s.realClick('#screen-title [data-action="single"]');
    await s.waitState('select');
    await sleep(1050);
    await s.shot('select');
    if (ART_REVIEW) {
      for (const [w, h] of [[601, 623], [390, 844], [844, 390]]) {
        await s.setViewport(w, h);
        await sleep(560);
        await s.shot(`select_${w}x${h}`);
      }
      await s.setViewport(1280, 720);
      await sleep(650);
    }
    check('no legacy "local" mode button on title', await s.eval(`!document.querySelector('#screen-title [data-action="local"]')`));

    // C. Select both mechs, difficulty, map.
    await s.clickSel('.mech-card[data-idx="0"]');
    await s.clickSel('#select-confirm');
    await sleep(150);
    await s.clickSel('.mech-card[data-idx="2"]');
    await s.clickSel('#select-confirm');
    await sleep(150);
    await s.clickSel('.diff-card[data-idx="1"]');
    await s.clickSel('#select-confirm');
    await s.waitState('map');
    await sleep(400);
    await s.shot('map');
    await s.clickSel('.map-card[data-idx="0"]');
    await s.clickSel('#map-confirm');
    await s.waitFor('(() => { try { const b = __vanta.getBattle(); return !!(b && b.fighters && b.fighters.length === 2 && b.arena); } catch { return false; } })()', STEP_TIMEOUT, 'battle fields');
    // 冷启动（CI 软渲染 / 着色器并行编译 + HUD 预热）下进入 VS 可能耗时十几秒，
    // prewarmBattleScene 自身就有 8s 编译兜底，这里按 STEP_TIMEOUT 放宽等待。
    await s.waitState('vs');
    await s.shot('versus');
    await s.press('Enter', 'Enter', 13, 60);
    await sleep(300);
    await s.eval('(() => { const b = __vanta.getBattle(); if (b) b.frozen = false; return 1; })()');
    await s.waitState('battle');
    await s.eval(`(() => { const b = __vanta.getBattle(); const a = b.fighters[0], e = b.fighters[1]; a.x = -3.6; a.z = 1.3; e.x = 3.6; e.z = -1.3; a.yaw = Math.PI / 2; e.yaw = -Math.PI / 2; return 1; })()`);
    await sleep(900);

    // D. Real keyboard + mouse input reaches the simulation.
    await s.key('KeyD', 'd', 68, true);
    await s.key('KeyW', 'w', 87, true);
    // Sample by simulation clock, not wall time: stalls / low FPS cannot shrink the move window.
    const before = await s.eval('(() => { const b = __vanta.getBattle(); return { x: b.fighters[0].x, z: b.fighters[0].z, t: b.time }; })()');
    await s.waitFor(`(() => { const b = __vanta.getBattle(); return !!b && b.time >= ${before.t + 0.35}; })()`, STEP_TIMEOUT, 'battle clock advance');
    const afterInput = await s.eval('(() => { const b = __vanta.getBattle(); return { x: b.fighters[0].x, z: b.fighters[0].z, t: b.time }; })()');
    await s.key('KeyD', 'd', 68, false);
    await s.key('KeyW', 'w', 87, false);
    await s.key('KeyJ', 'j', 74, true);
    await sleep(120);
    await s.key('KeyJ', 'j', 74, false);
    await sleep(400);
    check('battle: keyboard input moves fighter', Math.hypot(afterInput.x - before.x, afterInput.z - before.z) > 0.2, { before, afterInput, simDt: +(afterInput.t - before.t).toFixed(3) });
    await s.shot('battle_lava');
    check('arena: panorama and material maps loaded', await s.eval(`(() => {
      const scene = __vanta.getScene();
      const sky = scene.getObjectByName('skydome_lava')?.children[0]?.material;
      const deck = scene.getObjectByName('arena-deck')?.material;
      return !!scene.environment && sky?.uniforms.uSky.value?.image?.width > 1024
        && deck?.map?.image?.width === 1024 && deck.normalMap?.image?.width === 512
        && deck.roughnessMap?.image?.width === 512;
    })()`));

    // E. HUD layout audit across resolutions.
    // 像素字体等可能在 HUD 首次显示时才触发加载，先等字体就绪再量布局，避免标签字宽竞态导致基线抖动。
    await s.eval('document.fonts ? document.fonts.ready : Promise.resolve()');
    await sleep(500);
    const layouts = [];
    for (const [w, h] of RESOS) {
      await s.setViewport(w, h);
      await sleep(350);
      const l = await s.eval(LAYOUT_PROBE);
      layouts.push(l);
      check(`layout ${w}x${h}: no scroll overflow`, l.overflowX <= 1 && l.overflowY <= 1, { ox: l.overflowX, oy: l.overflowY });
      check(`layout ${w}x${h}: panels inside viewport`, l.outOfViewport.length === 0, l.outOfViewport);
      check(`layout ${w}x${h}: no HUD overlap`, l.overlaps.length === 0, l.overlaps);
      if (w === 1920 || w === 601) await s.shot(`battle_${w}x${h}`);
    }
    await s.setViewport(1280, 720);
    await sleep(300);

    // F. Performance monitor sees frames.
    const perf = await s.eval('__vanta.getPerf().snapshot()');
    check('perf monitor: frames sampled', perf.frames >= 3 && perf.fps > 0, perf);

    // G. Finish the match -> result screen, replay v3 persisted.
    for (let attempt = 0; attempt < 4; attempt++) {
      const st = await s.eval('__vanta.getState()');
      if (st === 'result') break;
      await s.eval('(() => { const b = __vanta.getBattle(); if (b && !b.over && b.fighters && b.fighters[1] && b.fighters[1].alive) { try { b.kill(b.fighters[1]); } catch {} } return 1; })()');
      for (let k = 0; k < 70; k++) {
        if ((await s.eval('__vanta.getState()')) === 'result') break;
        await sleep(150);
      }
    }
    await s.waitState('result');
    await sleep(600);
    await s.shot('result');
    const replay = await s.eval(`(() => { try {
      const list = JSON.parse(localStorage.getItem('vanta3d_replays_v1') || '[]');
      const r = list[0];
      return r ? { v: r.v, frames: r.frames ? r.frames.length : 0, checkpoints: r.checkpoints ? r.checkpoints.length : 0, finalHash: r.finalHash, stepCount: r.stepCount, versions: !!r.versions } : null;
    } catch (e) { return { error: String(e) }; } })()`);
    check('replay: v3 entry saved with checkpoints + final hash', replay && replay.v === 3 && replay.frames > 0 && replay.versions === true && (replay.checkpoints > 0 || replay.stepCount < 600) && replay.finalHash !== 0, replay);

    // H. Restart and return to title.
    // 重开会重新进入载入遮罩并构建场景（软渲染下可达数秒），轮询状态而不是固定 sleep 后只采样一次。
    await s.clickSel('#result-again');
    await s.waitFor(`['vs','battle'].includes(__vanta.getState())`, STEP_TIMEOUT, 'restart -> vs|battle');
    const restarted = await s.eval('__vanta.getState()');
    check('result: 再来一局 restarts battle', restarted === 'vs' || restarted === 'battle', restarted);
    // From the restarted match (VS -> battle), open pause with Esc and return to title via the pause menu.
    if (restarted === 'vs') {
      // 用真实 Enter 立刻跳过 VS：VS 自动倒计时按帧推进（dt 上限 0.05s，1.6s 要 32 帧），
      // 软渲染下光倒计时就要二三十秒。
      await s.press('Enter', 'Enter', 13, 60);
      await sleep(300);
      await s.eval('(() => { const b = __vanta.getBattle(); if (b) b.frozen = false; return 1; })()');
    }
    await s.waitState('battle');
    await sleep(400);
    await s.press('Escape', 'Escape', 27, 60);
    await s.waitFor(`(() => { const m = document.querySelector('#modal-pause'); return !!m && !m.classList.contains('hidden'); })()`, STEP_TIMEOUT, 'pause modal');
    await sleep(250);
    await s.clickSel('#pause-title');
    await s.waitState('title');
    await sleep(500);
    check('flow: pause -> return to title', (await s.eval('__vanta.getState()')) === 'title');
    await sleep(500);

    // I. Modal focus trap: open settings with a real click, focus enters modal, Esc restores.
    await s.realClick('#screen-title [data-action="settings"]');
    await sleep(450);
    const trap = await s.eval(`(() => {
      const m = document.querySelector('#modal-settings');
      const a = document.activeElement;
      return { open: !!m && !m.classList.contains('hidden'), inside: !!a && !!m && m.contains(a), tag: a ? a.tagName : null };
    })()`);
    check('focus trap: focus moves into modal', trap.open && trap.inside, trap);
    await s.shot('settings');
    await s.press('Escape', 'Escape', 27, 60);
    await sleep(450);
    const afterEsc = await s.eval(`(() => {
      const m = document.querySelector('#modal-settings');
      const a = document.activeElement;
      return { closed: !!m && m.classList.contains('hidden'), restored: !!a && !(m && m.contains(a)), tag: a ? a.tagName : null };
    })()`);
    check('focus trap: Esc closes modal and restores focus', afterEsc.closed && afterEsc.restored, afterEsc);

    // J. GPU leak probe across arena create/destroy cycles.
    const leak = await s.eval(`(async () => {
      await new Promise(r => setTimeout(r, 300));
      return __vanta.leakProbe(3, 'lava');
    })()`);
    const first = leak.samples[0], lastS = leak.samples[leak.samples.length - 1];
    const gLimit = Math.max(4, Math.round(leak.before.g * 0.05));
    const tLimit = Math.max(4, Math.round(leak.before.t * 0.05));
    check('leak probe: geometries/textures stable', Math.abs(lastS.g) <= gLimit && Math.abs(lastS.t) <= tLimit, { before: leak.before, first, last: lastS });

    // K. Console errors must be empty.
    check('no console errors or exceptions', s.errors.length === 0, s.errors);

    // L. Save layout baseline for comparison / review.
    writeFileSync(join(OUT, 'layout.json'), JSON.stringify(layouts, null, 2));
    // Dynamic gauges (energy / propulsion / air dash / overdrive / announcer / HP digits) change size
    // with combat state; the layout baseline only pins structural panels so it stays deterministic.
    // 名称 / 标签的 x 会随像素字体 swap 的字宽变化（CI 软渲染下字体加载时序不稳定），
    // 结构几何由面板容器、血条、技能坞等节点保证，文本叶子节点不纳入基线。
    const BASELINE_VOLATILE = /^(p[12]-(en|prop|ad|od|hp-text|name|tag)|hud-timer(-label)?|announcer|combo|feed|.*-feed)$/;
    const baselineLayouts = layouts.map((l) => ({
      W: l.W, H: l.H,
      panels: l.panels.filter((p) => !BASELINE_VOLATILE.test(p.id)).map((p) => ({ id: p.id, x: p.x, y: p.y, w: p.w, h: p.h })),
    }));
    const baselinePath = join(ROOT, 'tests', 'e2e', 'layout-baseline.json');
    if (process.env.UPDATE_BASELINE === '1' || !existsSync(baselinePath)) {
      mkdirSync(dirname(baselinePath), { recursive: true });
      writeFileSync(baselinePath, JSON.stringify(baselineLayouts, null, 2));
      console.log('layout baseline written:', baselinePath);
    } else {
      const base = JSON.parse(readFileSync(baselinePath, 'utf8'));
      const diffItems = [];
      for (const l of baselineLayouts) {
        const b = base.find((x) => x.W === l.W && x.H === l.H);
        if (!b) continue;
        for (const p of l.panels) {
          const bp = b.panels.find((x) => x.id === p.id);
          if (!bp) continue;
          if (['x', 'y', 'w', 'h'].some((k) => Math.abs(bp[k] - p[k]) > 3)) {
            diffItems.push({ res: `${l.W}x${l.H}`, id: p.id, base: bp, got: p });
          }
        }
      }
      check('layout matches committed baseline (±3px)', diffItems.length === 0, {
        diffs: diffItems.length,
        items: diffItems.slice(0, 10),
      });
    }
  } finally {
    if (s) await s.close();
    server.kill();
  }
  const passed = checks.filter((c) => c.ok).length;
  writeFileSync(join(OUT, 'report.json'), JSON.stringify({ ranAt: new Date().toISOString(), passed, total: checks.length, checks }, null, 2));
  console.log(`\nE2E: ${passed}/${checks.length} checks passed`);
}

main().catch((e) => {
  console.error('E2E fatal:', e);
  process.exitCode = 1;
  process.exit(1);
});
