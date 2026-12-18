import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BGM_TRACKS } from '../src/audio';
import { RULE_CARDS, RULE_CORES, RELIC_CATALOG, EVENT_CATALOG } from '../src/pve/BuildCatalog';
import { ALL_BOSS_DEFS } from '../src/pve/boss/BossDefs';
import { STEAM_ACHIEVEMENTS } from '../src/platform/SteamworksClient';
import { migrateDemoSaveToFull } from '../src/platform/DemoConfig';

describe('S50 1.0 Release Candidate Final Regression Suite', () => {
  it('enforces offline zero-CDN index.html and full content inventory invariants', () => {
    const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/i);

    expect(RULE_CORES).toHaveLength(8);
    expect(RULE_CARDS).toHaveLength(170);
    expect(RELIC_CATALOG).toHaveLength(24);
    expect(EVENT_CATALOG).toHaveLength(16);
    expect(Object.keys(ALL_BOSS_DEFS)).toHaveLength(12);
    expect(BGM_TRACKS).toHaveLength(12);
    expect(STEAM_ACHIEVEMENTS.length).toBeGreaterThanOrEqual(36);
  });

  it('verifies trilingual key parity across zh/en/ja and lossless Demo -> 1.0 save transfer', () => {
    const localeDir = path.join(process.cwd(), 'src', 'i18n', 'locales');
    const zh = JSON.parse(fs.readFileSync(path.join(localeDir, 'zh.json'), 'utf8'));
    const en = JSON.parse(fs.readFileSync(path.join(localeDir, 'en.json'), 'utf8'));
    const ja = JSON.parse(fs.readFileSync(path.join(localeDir, 'ja.json'), 'utf8'));
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(zh).sort()).toEqual(Object.keys(ja).sort());

    const demoRaw = JSON.stringify({
      v: 1,
      name: 'RC_Hero',
      xp: 1200,
      coins: 999,
      seasonXp: 0,
      premium: true,
      mech: {},
      totals: {},
      pve: { bestWave: 4, runs: 3, kills: 42 },
      trials: [],
      titles: ['t_rookie'],
      avatars: ['core'],
      plates: ['standard'],
      equip: { title: 't_rookie', avatar: 'core', plate: 'standard' },
      tutorial: true,
      seasonClaims: [],
      dailyKey: '',
      weeklyKey: '',
      tasks: [],
    });
    const res = migrateDemoSaveToFull(demoRaw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.profile.coins).toBe(999);
      expect(res.profile.premium).toBe(false);
    }
  });
});
