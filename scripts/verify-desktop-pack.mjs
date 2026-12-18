/**
 * Desktop / Steamworks packaging verification (`npm run desktop:verify`).
 * Audits Electron main/preload/bridge syntax, Steamworks overlay/callback/fps fixes,
 * electron-builder config, and atomic temp-rename save guarantees.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = process.cwd();
const errors = [];

function assert(cond, msg) {
  if (!cond) errors.push(msg);
  else console.log(`  ✓ ${msg}`);
}

console.log('[desktop:verify] Checking Electron scripts & Steamworks bridge...');

for (const rel of ['electron/main.cjs', 'electron/preload.cjs', 'electron/steamworks-bridge.cjs']) {
  const full = path.join(root, rel);
  assert(fs.existsSync(full), `exists ${rel}`);
  execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' });
  console.log(`  ✓ syntax ok ${rel}`);
}

const mainSrc = fs.readFileSync(path.join(root, 'electron/main.cjs'), 'utf8');
assert(mainSrc.includes("'in-process-gpu'"), 'in-process-gpu switch enabled for Steam Overlay');
assert(mainSrc.includes('enableElectronOverlay()'), 'electronEnableSteamOverlay called before app.whenReady()');
assert(mainSrc.includes('setInterval(') && mainSrc.includes('runCallbacks()'), 'steamBridge.runCallbacks() pump active');
assert(!mainSrc.includes('setFrameRate('), 'removed invalid webContents.setFrameRate() call');
assert(mainSrc.includes('width: 1280') && mainSrc.includes('height: 800'), 'Steam Deck 16:10 default 1280x800 resolution');
assert(mainSrc.includes('desktop:atomicSaveProfile'), 'atomic profile save IPC registered');

const preloadSrc = fs.readFileSync(path.join(root, 'electron/preload.cjs'), 'utf8');
assert(preloadSrc.includes('atomicSaveProfile'), 'preload exposes atomicSaveProfile');
assert(preloadSrc.includes('showGamepadTextInput'), 'preload exposes Steam Deck soft keyboard');
assert(preloadSrc.includes('isSteamRunningOnSteamDeck'), 'preload exposes Steam Deck detector');

assert(fs.existsSync(path.join(root, 'electron-builder.yml')), 'electron-builder.yml present');
for (const vdf of ['steam/app_build_100.vdf', 'steam/depot_build_win.vdf', 'steam/depot_build_linux.vdf']) {
  assert(fs.existsSync(path.join(root, vdf)), `SteamPipe script ${vdf} present`);
}

const { createSteamworksBridge, atomicWriteFile, readFileSafe } = require(path.join(root, 'electron/steamworks-bridge.cjs'));
const bridge = createSteamworksBridge(480);
const initRes = bridge.init();
assert(typeof initRes.ok === 'boolean', 'bridge.init() degrades gracefully without crashing');
assert(bridge.isSteamRunningOnSteamDeck() === false, 'isSteamRunningOnSteamDeck returns boolean offline');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xuantie-desk-'));
try {
  const target = path.join(tmpDir, 'profile.json');
  atomicWriteFile(target, '{"v":3,"ok":true}');
  assert(readFileSafe(target) === '{"v":3,"ok":true}', 'atomicWriteFile + readFileSafe roundtrip');
  const leftoverTmps = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.tmp'));
  assert(leftoverTmps.length === 0, 'no lingering .tmp files after atomic rename');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

if (errors.length > 0) {
  console.error(`\n[desktop:verify] ✗ ${errors.length} failure(s):\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log('\n[desktop:verify] ✓ All Electron / Steamworks packaging checks passed.');
