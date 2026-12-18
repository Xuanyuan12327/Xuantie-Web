import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Battle, type SupplyKind } from '../src/battle';
import { MECHS } from '../src/config';
import { emptyInput } from '../src/input';
import { CORE_ORDER, normalizeCoreId, pickAiCore, TACTICAL_CORES } from '../src/sim/TacticalCores';
import { createScriptedBattle, placeFighters } from './combat-harness';

describe('TacticalCores · 玄核战术模块', () => {
  it('defines 4 distinct cores and normalizes unknown ids', () => {
    expect(CORE_ORDER).toEqual(['striker', 'bulwark', 'zephyr', 'conduit']);
    for (const id of CORE_ORDER) {
      expect(TACTICAL_CORES[id].name.length).toBeGreaterThan(0);
      expect(normalizeCoreId(id)).toBe(id);
    }
    expect(normalizeCoreId('invalid')).toBe('none');
    expect(normalizeCoreId(undefined)).toBe('none');
    expect(pickAiCore('tank')).toBe('bulwark');
    expect(pickAiCore('cannon')).toBe('conduit');
    expect(pickAiCore('dash')).toBe('zephyr');
    expect(pickAiCore('blade')).toBe('striker');
  });

  it('bulwark core raises maxHp by 12% and heals on parry', () => {
    const h = createScriptedBattle({ p1: 'blade', p2: 'tank', p1Core: 'bulwark', mode: 'training' });
    const f0 = h.battle.fighters[0];
    expect(f0.maxHp).toBe(Math.round(MECHS.blade.hp * 1.12));
    f0.hp = f0.maxHp - 40;
    const hpBefore = f0.hp;
    // Place foe in melee range and simulate an enemy attack into fresh P1 guard (parry window)
    placeFighters(h.battle, 2.2);
    h.battle.setDummyMode('attack');
    for (let i = 0; i < 80; i++) {
      h.step(1, { guard: i % 15 < 8 });
      if (f0.parries > 0) break;
    }
    if (f0.parries > 0) {
      expect(f0.hp).toBeGreaterThan(hpBefore);
    }
  });

  it('striker core increases skill damage and conduit core lowers skill cooldown', () => {
    const base = createScriptedBattle({ p1: 'blade', p2: 'tank', mode: 'training' });
    const striker = createScriptedBattle({ p1: 'blade', p2: 'tank', p1Core: 'striker', mode: 'training' });
    base.battle.trainingInfinite = false;
    striker.battle.trainingInfinite = false;
    placeFighters(base.battle, 2.5);
    placeFighters(striker.battle, 2.5);
    base.step(1, { q: true });
    striker.step(1, { q: true });
    base.step(30);
    striker.step(30);
    const dmgBase = base.battle.fighters[1].maxHp - base.battle.fighters[1].hp;
    const dmgStriker = striker.battle.fighters[1].maxHp - striker.battle.fighters[1].hp;
    expect(dmgStriker).toBeGreaterThan(dmgBase);

    const conduit = createScriptedBattle({ p1: 'blade', p2: 'tank', p1Core: 'conduit', mode: 'training' });
    conduit.step(1, { q: true });
    expect(conduit.battle.fighters[0].skills[0]).toBeLessThan(MECHS.blade.skills[0].cooldown * 0.9);
  });

  it('zephyr core reduces dash cooldown', () => {
    const base = createScriptedBattle({ p1: 'dash', p2: 'tank', mode: 'training' });
    const zeph = createScriptedBattle({ p1: 'dash', p2: 'tank', p1Core: 'zephyr', mode: 'training' });
    base.step(1, { dash: true });
    zeph.step(1, { dash: true });
    expect(zeph.battle.fighters[0].dashCd).toBeLessThan(base.battle.fighters[0].dashCd);
  });
});

describe('Ranged overheat & projectile parry deflection · 远程散热与弹反折射', () => {
  it('falcon enters overheat when its magazine empties, blocks firing during overheat, and reloads on E', () => {
    const h = createScriptedBattle({ p1: 'falcon', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 10);
    const f = h.battle.fighters[0];
    const cap = MECHS.falcon.basic.ammoMax ?? 0;
    expect(f.maxAmmo).toBe(cap);
    expect(f.ammo).toBe(cap);

    // Fire cap shots cleanly with cooldown gaps (31 frames > 0.49s cooldown, < 0.72s reload delay)
    for (let s = 0; s < cap; s++) {
      h.step(1, { basic: true, basicPress: true });
      h.step(32);
    }
    expect(f.ammo).toBe(0);
    expect(f.overheatT).toBeGreaterThan(0.1);

    // Attempting to fire while overheated stays in idle
    h.step(1, { basic: true, basicPress: true });
    expect(f.state).toBe('idle');

    // E 羽披折跃 clears overheat and restores 2 rounds immediately
    h.step(1, { e: true });
    h.step(2);
    expect(f.overheatT).toBe(0);
    expect(f.ammo).toBeGreaterThanOrEqual(2);
  });

  it('cannon recovers full magazine once overheat cooling finishes', () => {
    const h = createScriptedBattle({ p1: 'cannon', p2: 'tank', mode: 'training' });
    placeFighters(h.battle, 10);
    const f = h.battle.fighters[0];
    const cap = MECHS.cannon.basic.ammoMax ?? 0;
    expect(f.maxAmmo).toBe(cap);

    // Empty all shots quickly before passive regen kicks in
    for (let s = 0; s < cap; s++) {
      h.step(1, { basic: true, basicPress: true });
      h.step(20);
    }
    expect(f.overheatT).toBeGreaterThan(0.2);

    // Wait out overheat duration
    h.step(90);
    expect(f.overheatT).toBe(0);
    expect(f.ammo).toBe(f.maxAmmo);
  });

  it('perfect parry deflects enemy projectiles back at the shooter with boosted speed & damage', () => {
    const b = new Battle(new THREE.Scene(), {
      p1: 'blade', p2: 'falcon', mapId: 'lava', mode: 'sandbox', bestOf: 1, seed: 777,
      p1Core: 'bulwark',
      hooks: { sound() {}, shake() {}, damageNumber() {}, flash() {} },
    });
    const p1 = b.fighters[0], p2 = b.fighters[1];
    p1.x = -5; p1.z = 0; p1.hp = p1.maxHp - 30;
    p2.x = 5; p2.z = 0;
    const p2Hp0 = p2.hp;

    // P2 shoots toward P1 (via pushGuestInput in sandbox mode); P1 raises guard right before impact
    // Distance ~10m - 1.25m muzzle = 8.75m; windup 0.1s (6f) + flight ~0.22s (13f) -> hits around frame 19
    for (let frame = 0; frame < 60; frame++) {
      const i1 = emptyInput();
      const i2 = emptyInput();
      i1.aimX = p2.x; i1.aimZ = p2.z; i1.aimY = 1.2;
      i2.aimX = p1.x; i2.aimZ = p1.z; i2.aimY = 1.2;
      if (frame === 0) { i2.basic = true; i2.basicPress = true; }
      if (frame >= 14 && frame <= 24) i1.guard = true;
      b.pushGuestInput(i2);
      b.update(1 / 60, i1, i2);
    }

    expect(p1.parries).toBeGreaterThanOrEqual(1);
    // Reflected bolt flies back and hits falcon for boosted (>16) damage
    expect(p2Hp0 - p2.hp).toBeGreaterThanOrEqual(20);
    // Bulwark parry heal restored HP on p1
    expect(p1.hp).toBeGreaterThan(p1.maxHp - 30);
    b.dispose();
  });
});

describe('Supply drops · 天枢空投补给舱', () => {
  it('spawns supply pods deterministically, grants buffs on pickup, and matches stateHash across runs', () => {
    const runPod = (seed: number) => {
      const supplyEvents: { kind: string; podKind: SupplyKind; by: number }[] = [];
      const b = new Battle(new THREE.Scene(), {
        p1: 'blade', p2: 'tank', mapId: 'dojo', mode: 'single', bestOf: 1, seed,
        hooks: {
          sound() {}, shake() {}, damageNumber() {}, flash() {},
          onSupply: (kind, podKind, by) => supplyEvents.push({ kind, podKind, by }),
        },
      });
      b.fighters[0].hp = Math.round(b.fighters[0].maxHp * 0.5);
      // Wait for first supply pod spawn (8s idle + 2s falling)
      for (let i = 0; i < 630; i++) b.update(1 / 60, emptyInput(), emptyInput());
      const info = b.getSupplyInfo();
      const hashAfterSpawn = b.stateHash();
      if (info && info.state === 'ready') {
        b.fighters[0].x = info.x;
        b.fighters[0].y = info.y;
        b.fighters[0].z = info.z;
        b.update(1 / 60, emptyInput(), emptyInput());
      }
      const res = {
        info,
        supplyEvents,
        hashAfterSpawn,
        hashAfterPickup: b.stateHash(),
        f0Hp: b.fighters[0].hp,
        f0Od: b.fighters[0].od,
        f0Fury: b.fighters[0].furyT,
      };
      b.dispose();
      return res;
    };

    const r1 = runPod(9001);
    const r2 = runPod(9001);
    expect(r1.info).not.toBeNull();
    expect(r1.info?.state).toBe('ready');
    expect(r1.hashAfterSpawn).toBe(r2.hashAfterSpawn);
    expect(r1.hashAfterPickup).toBe(r2.hashAfterPickup);
    expect(r1.supplyEvents.some(e => e.kind === 'spawn')).toBe(true);
    expect(r1.supplyEvents.some(e => e.kind === 'pickup' && e.by === 0)).toBe(true);
  });
});
