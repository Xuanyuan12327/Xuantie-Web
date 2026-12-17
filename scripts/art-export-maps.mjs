#!/usr/bin/env node
/**
 * Render cinematic architectural postcard banners of the 4 REAL in-game 3D arenas
 * (using the game's actual Three.js arena builders, shaders, BiomeLighting, and bloom)
 * into public/art/ui/maps/ui_map_<id>.png (640x320 PNG).
 *
 * Usage: node scripts/art-export-maps.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'art', 'ui', 'maps');
const PROFILE = join(ROOT, 'artifacts', 'art', '.chrome-profile-maps');
const PORT = Number(process.env.ART_PORT || 4189);
const DBG = Number(process.env.ART_DBG_PORT || 9634);
const BASE = `http://127.0.0.1:${PORT}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const c = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium', '/usr/bin/google-chrome',
  ].filter(Boolean);
  for (const p of c) if (existsSync(p)) return p;
  throw new Error('Chrome not found; set CHROME_PATH');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(PROFILE, { recursive: true });
  const vite = spawn(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  let chrome;
  try {
    for (let i = 0; i < 120; i++) { await sleep(250); try { if ((await fetch(BASE)).ok) break; } catch { /* booting */ } }
    chrome = spawn(findChrome(), [
      '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${PROFILE}`,
      '--no-first-run', '--no-default-browser-check', '--disable-breakpad', '--disable-crash-reporter',
      '--no-sandbox', '--enable-unsafe-swiftshader', 'about:blank',
    ], { stdio: 'ignore' });
    let page = null;
    for (let i = 0; i < 100 && !page; i++) {
      await sleep(150);
      try { page = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* booting */ }
    }
    if (!page) throw new Error('no chrome target');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(JSON.stringify(m.error))); else p.res(m.result); }
    };
    const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Page.enable');
    await send('Page.navigate', { url: BASE + 'art-export.html' });
    for (let i = 0; i < 200; i++) { await sleep(150); try { if (await evalJs('!!window.__artReady')) break; } catch { /* loading */ } }
    for (const mapId of ['lava', 'deepsea', 'cyber', 'dojo']) {
      const b64 = await evalJs(`window.__renderArena(${JSON.stringify(mapId)})`);
      const buf = Buffer.from(b64, 'base64');
      const file = join(OUT, `ui_map_${mapId}.png`);
      writeFileSync(file, buf);
      console.log(`[art-maps] ${file} (${Math.round(buf.length / 1024)} KB)`);
    }
    ws.close();
  } finally {
    try { chrome?.kill(); } catch { /* ignore */ }
    vite.kill();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
