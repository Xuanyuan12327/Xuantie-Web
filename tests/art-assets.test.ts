import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MECHS, MECH_ORDER, MAP_ORDER, type MechId } from '../src/config';
import {
  MechRig, ANIM_STATES, MECH_NODE_NAMES, MECH_SOCKET_NAMES,
  animStateForRigState, type RigAnim,
} from '../src/models';
import {
  GLB_LIMITS, buildAssetEntry, createProvenanceRecord, summarizeGlbIssues,
  validateGlbAssetMeta, validateProvenance, type GlbAssetMeta, type GlbLod,
} from '../src/art/mechs/GlbPipeline';
import {
  BIOME_ART_SPECS, FUNCTIONAL_SHAPES, FUNCTIONAL_SHAPE_SPECS,
  MAP_VERTICAL_SCALE, hasSingleCenterDevice,
} from '../src/maps/shared/FunctionalShapes';

function makeRig(id: MechId): MechRig {
  return new MechRig(MECHS[id], true);
}

const VALID_SHA = 'a'.repeat(64);

function validMeta(overrides: Partial<GlbAssetMeta> = {}): GlbAssetMeta {
  return {
    id: 'mech-blade',
    kind: 'mech',
    file: 'assets/mechs/blade.glb',
    bytes: 1024 * 1024,
    unit: 'm',
    forward: '-z',
    lods: ['high', 'mid', 'low'],
    sockets: [
      'Socket.Muzzle.R', 'Socket.BladeTrail.R', 'Socket.Thruster.L',
      'Socket.Thruster.R', 'Socket.Impact', 'Socket.Aura',
    ],
    textures: [
      { channel: 'color', path: 'assets/mechs/blade_color.ktx2', format: 'ktx2', exists: true, bytes: 256 * 1024 },
      { channel: 'normal', path: 'assets/mechs/blade_normal.ktx2', format: 'ktx2', exists: true, bytes: 256 * 1024 },
    ],
    source: {
      origin: 'in-house', author: 'vanta-art', license: 'CC-BY-4.0',
      originalFile: 'blade.blend', compression: 'gltfpack -cc', sha256: VALID_SHA, version: '2.1.0',
    },
    ...overrides,
  };
}

describe('MechRig nodes, sockets & animation states (§10.1/§10.3)', () => {
  it('all seven mechs expose MechRoot and every §10.1 named node', () => {
    for (const id of MECH_ORDER) {
      const rig = makeRig(id);
      expect(rig.group.name).toBe('MechRoot');
      expect(rig.getNode('MechRoot')).toBe(rig.group);
      for (const name of MECH_NODE_NAMES) {
        const node = rig.getNode(name);
        expect(node instanceof THREE.Object3D).toBe(true);
        expect(node?.name).toBe(name);
      }
      expect(rig.nodeNames).toEqual(expect.arrayContaining([...MECH_NODE_NAMES]));
      expect(rig.getNode('Missing.Node')).toBeNull();
      rig.dispose();
    }
  }, 20000);

  it('named node hierarchy chains match the rig structure', () => {
    const rig = makeRig('blade');
    const parentOf = (name: string): string | undefined => rig.getNode(name)?.parent?.name;
    expect(parentOf('Hip')).toBe('mech');
    expect(parentOf('Spine')).toBe('Hip');
    expect(parentOf('Chest')).toBe('Spine');
    expect(parentOf('Head')).toBe('Chest');
    expect(parentOf('BackPack')).toBe('Chest');
    expect(parentOf('Shoulder.L')).toBe('Hip');
    expect(parentOf('UpperArm.L')).toBe('Shoulder.L');
    expect(parentOf('LowerArm.L')).toBe('UpperArm.L');
    expect(parentOf('Hand.L')).toBe('LowerArm.L');
    expect(parentOf('WeaponMount.L')).toBe('Hand.L');
    expect(parentOf('Shoulder.R')).toBe('Hip');
    expect(parentOf('UpperArm.R')).toBe('Shoulder.R');
    expect(parentOf('LowerArm.R')).toBe('UpperArm.R');
    expect(parentOf('Hand.R')).toBe('LowerArm.R');
    expect(parentOf('WeaponMount.R')).toBe('Hand.R');
    expect(parentOf('UpperLeg.L')).toBe('Hip');
    expect(parentOf('UpperLeg.R')).toBe('Hip');
    expect(parentOf('LowerLeg.L')).toBe('UpperLeg.L');
    expect(parentOf('LowerLeg.R')).toBe('UpperLeg.R');
    expect(parentOf('Foot.L')).toBe('LowerLeg.L');
    expect(parentOf('Foot.R')).toBe('LowerLeg.R');
    // legacy 'mech' subtree must stay intact for TitleStageDirector bounds lookup
    expect(rig.group.getObjectByName('mech')).toBe(rig.getNode('Hip')?.parent);
    rig.dispose();
  });

  it('added pivots keep the procedural rig world transforms intact', () => {
    const rig = makeRig('blade');
    rig.group.updateMatrixWorld(true);
    const wp = (name: string): THREE.Vector3 => rig.getNode(name)!.getWorldPosition(new THREE.Vector3());
    const head = wp('Head');
    expect(head.x).toBeCloseTo(0, 5);
    expect(head.y).toBeCloseTo(1.98, 5);
    expect(head.z).toBeCloseTo(0.03, 5);
    const armL = wp('UpperArm.L');
    expect(armL.x).toBeCloseTo(-0.46, 5);
    expect(armL.y).toBeCloseTo(1.82, 5);
    expect(armL.z).toBeCloseTo(0, 5);
    expect(wp('Foot.L').y).toBeCloseTo(0.02, 5);

    // arm root offset moved onto Shoulder.L; the UpperArm/LowerArm chain itself is unchanged
    const upper = rig.getNode('UpperArm.L')!;
    const lower = rig.getNode('LowerArm.L')!;
    expect(upper.position.length()).toBeCloseTo(0, 6);
    expect(lower.position.x).toBeCloseTo(0, 6);
    expect(lower.position.y).toBeCloseTo(-0.5, 6);
    expect(lower.position.z).toBeCloseTo(0, 6);
    upper.rotation.set(0, 0, 0);
    rig.group.updateMatrixWorld(true);
    const shoulderL = wp('Shoulder.L');
    const lowerL = wp('LowerArm.L');
    expect(lowerL.x).toBeCloseTo(shoulderL.x + lower.position.x, 5);
    expect(lowerL.y).toBeCloseTo(shoulderL.y + lower.position.y, 5);
    expect(lowerL.z).toBeCloseTo(shoulderL.z + lower.position.z, 5);

    // arm rotation still pivots around the shoulder joint after inserting Shoulder.L
    upper.rotation.x = 0.5;
    rig.group.updateMatrixWorld(true);
    expect(wp('LowerArm.L').y).toBeCloseTo(1.82 - 0.5 * Math.cos(0.5), 4);
    rig.dispose();
  });

  it('every mech exposes all eight named sockets with finite positions', () => {
    for (const id of MECH_ORDER) {
      const rig = makeRig(id);
      rig.group.updateMatrixWorld(true);
      expect(rig.socketNames).toEqual(expect.arrayContaining([...MECH_SOCKET_NAMES]));
      for (const name of MECH_SOCKET_NAMES) {
        const socket = rig.getSocket(name);
        expect(socket instanceof THREE.Object3D).toBe(true);
        expect(socket?.name).toBe(name);
        expect(socket?.parent).not.toBeNull();
        const local = socket!.position;
        expect([local.x, local.y, local.z].every(Number.isFinite)).toBe(true);
        const world = socket!.getWorldPosition(new THREE.Vector3());
        expect([world.x, world.y, world.z].every(Number.isFinite)).toBe(true);
      }
      expect(rig.getSocket('Socket.Unknown')).toBeNull();
      rig.dispose();
    }
  });

  it('melee mechs carry BladeTrail sockets and ranged mechs carry Muzzle sockets', () => {
    for (const id of MECH_ORDER) {
      const rig = makeRig(id);
      rig.group.updateMatrixWorld(true);
      expect(rig.getSocket('Socket.Impact') instanceof THREE.Object3D).toBe(true);
      expect(rig.getSocket('Socket.Aura') instanceof THREE.Object3D).toBe(true);
      expect(rig.getSocket('Socket.Thruster.L') instanceof THREE.Object3D).toBe(true);
      expect(rig.getSocket('Socket.Thruster.R') instanceof THREE.Object3D).toBe(true);
      if (MECHS[id].basic.type === 'melee') {
        expect(rig.getSocket('Socket.BladeTrail.L')).not.toBeNull();
        expect(rig.getSocket('Socket.BladeTrail.R')).not.toBeNull();
      } else {
        expect(rig.getSocket('Socket.Muzzle.L')).not.toBeNull();
        expect(rig.getSocket('Socket.Muzzle.R')).not.toBeNull();
      }
      // muzzle socket stays anchored to the legacy muzzle_r mount
      const muzzle = rig.getSocket('Socket.Muzzle.R')!;
      const mountWorld = rig.mountWorld('muzzle_r', new THREE.Vector3());
      const socketWorld = muzzle.getWorldPosition(new THREE.Vector3());
      expect(mountWorld).not.toBeNull();
      expect(socketWorld.distanceTo(mountWorld!)).toBeLessThan(1e-6);
      rig.dispose();
    }
  });

  it('setAnimState tracks animState across canonical states', () => {
    const rig = makeRig('blade');
    expect(rig.animState).toBe('idle');
    for (const state of ANIM_STATES) {
      rig.setAnimState(state);
      expect(rig.animState).toBe(state);
    }
    rig.setAnimState('attack_2');
    expect(rig.animState).toBe('attack_2');
    rig.dispose();
  });

  it('ANIM_STATES lists the 25 canonical animation states', () => {
    const expected = [
      'idle', 'move', 'dash', 'jump', 'fall', 'land',
      'attack_1', 'skill_q', 'skill_e', 'skill_r',
      'guard_start', 'guard_hold', 'parry', 'hit', 'blockstun',
      'launch', 'air_combo', 'knockdown', 'getup', 'tech',
      'grab', 'throw', 'overdrive', 'death', 'victory',
    ];
    expect(ANIM_STATES).toHaveLength(25);
    expect([...ANIM_STATES]).toEqual(expected);
  });

  it('animStateForRigState maps simplified states to canonical names', () => {
    expect(animStateForRigState('idle')).toBe('idle');
    expect(animStateForRigState('move')).toBe('move');
    expect(animStateForRigState('dash')).toBe('dash');
    expect(animStateForRigState('jump')).toBe('jump');
    expect(animStateForRigState('fall')).toBe('fall');
    expect(animStateForRigState('land')).toBe('land');
    expect(animStateForRigState('landing')).toBe('land');
    expect(animStateForRigState('attack')).toBe('attack_1');
    expect(animStateForRigState('attack', { step: 3 })).toBe('attack_3');
    expect(animStateForRigState('skill')).toBe('skill_q');
    expect(animStateForRigState('skill', { slot: 'E' })).toBe('skill_e');
    expect(animStateForRigState('skill', { slot: 2 })).toBe('skill_r');
    expect(animStateForRigState('guard')).toBe('guard_start');
    expect(animStateForRigState('guard', { hold: true })).toBe('guard_hold');
    expect(animStateForRigState('guard_hold')).toBe('guard_hold');
    expect(animStateForRigState('parry')).toBe('parry');
    expect(animStateForRigState('hurt')).toBe('hit');
    expect(animStateForRigState('blockstun')).toBe('blockstun');
    expect(animStateForRigState('launch')).toBe('launch');
    expect(animStateForRigState('air_combo')).toBe('air_combo');
    expect(animStateForRigState('knockdown')).toBe('knockdown');
    expect(animStateForRigState('getup')).toBe('getup');
    expect(animStateForRigState('tech')).toBe('tech');
    expect(animStateForRigState('grab')).toBe('grab');
    expect(animStateForRigState('throw')).toBe('throw');
    expect(animStateForRigState('overdrive')).toBe('overdrive');
    expect(animStateForRigState('dead')).toBe('death');
    expect(animStateForRigState('victory')).toBe('victory');
    expect(animStateForRigState('unknown-state')).toBe('idle');
  });

  it('existing rig driver API keeps working (setTeam/setDetail/update/dispose)', () => {
    for (const id of MECH_ORDER) {
      const rig = makeRig(id);
      const parent = new THREE.Group();
      parent.add(rig.group);
      rig.setTeam(1);
      expect(rig.team).toBe(1);
      rig.setTeam(0);
      expect(rig.team).toBe(0);
      rig.setDetail('low');
      rig.setDetail('mid');
      rig.setDetail('high');
      rig.setEnergyBoost(0.5);
      rig.setFlash(0.4);
      rig.setGroundContact(0, 1.5);
      const anim: RigAnim = { clip: 'idle', stateT: 0, moveAmt: 0, speed: 0 };
      const clips = ['idle', 'attack', 'skill', 'dash', 'guard', 'hurt', 'dead', 'jump', 'fall', 'air_dash', 'landing', 'launched'] as const;
      for (const clip of clips) rig.update(1 / 60, { ...anim, clip });
      const out = new THREE.Vector3();
      expect(rig.mountWorld('muzzle_r', out)).not.toBeNull();
      expect([out.x, out.y, out.z].every(Number.isFinite)).toBe(true);
      rig.dispose();
      expect(rig.group.parent).toBeNull();
    }
  });
});

describe('GLB asset pipeline validation (§10.4)', () => {
  it('valid asset metadata passes with no issues', () => {
    expect(validateGlbAssetMeta(validMeta())).toEqual([]);
    expect(validateProvenance(validMeta())).toEqual([]);
    expect(validateGlbAssetMeta(validMeta({ kind: 'weapon', id: 'weapon-katana', sockets: ['Socket.Muzzle.R'] }))).toEqual([]);
    expect(validateGlbAssetMeta(validMeta({ kind: 'map', id: 'map-lava', sockets: ['Socket.Impact'] }))).toEqual([]);
    expect(validateGlbAssetMeta(validMeta({ kind: 'prop', id: 'prop-crate', sockets: undefined }))).toEqual([]);
  });

  it('unit and forward rules flag non-metre or unknown orientation', () => {
    expect(validateGlbAssetMeta(validMeta({ unit: 'cm' })).map((i) => i.code)).toEqual(['unit']);
    expect(validateGlbAssetMeta(validMeta({ forward: '+x' })).map((i) => i.code)).toEqual(['forward']);
    const missing = validMeta();
    delete missing.unit;
    delete missing.forward;
    expect(validateGlbAssetMeta(missing).map((i) => i.code)).toEqual(['unit', 'forward']);
    // +z is also a documented valid forward
    expect(validateGlbAssetMeta(validMeta({ forward: '+z' }))).toEqual([]);
  });

  it('LOD rules require high+low, distinct and known levels', () => {
    expect(validateGlbAssetMeta(validMeta({ lods: undefined })).map((i) => i.code)).toEqual(['lod']);
    expect(validateGlbAssetMeta(validMeta({ lods: ['high'] })).map((i) => i.code)).toEqual(['lod']);
    expect(validateGlbAssetMeta(validMeta({ lods: ['mid'] })).map((i) => i.code)).toEqual(['lod']);
    expect(validateGlbAssetMeta(validMeta({ lods: ['high', 'low', 'low'] })).map((i) => i.code)).toEqual(['lod']);
    expect(validateGlbAssetMeta(validMeta({ lods: ['high', 'ultra', 'low'] as unknown as GlbLod[] })).map((i) => i.code)).toEqual(['lod']);
    expect(validateGlbAssetMeta(validMeta({ lods: ['high', 'low'] }))).toEqual([]);
  });

  it('socket naming and kind requirements produce socket issues', () => {
    const badName = [...validMeta().sockets!, 'Muzzle.R'];
    expect(validateGlbAssetMeta(validMeta({ sockets: badName })).map((i) => i.code)).toEqual(['socket']);
    const few = validateGlbAssetMeta(validMeta({ sockets: ['Socket.Impact'] }));
    expect(few.map((i) => i.code)).toEqual(['socket', 'socket', 'socket']);
    const none = validateGlbAssetMeta(validMeta({ sockets: undefined }));
    expect(none.map((i) => i.code)).toEqual(['socket', 'socket', 'socket', 'socket']);
    expect(validateGlbAssetMeta(validMeta({ kind: 'weapon', sockets: [] })).map((i) => i.code)).toEqual(['socket']);
    expect(validateGlbAssetMeta(validMeta({ kind: 'map', sockets: [] })).map((i) => i.code)).toEqual(['socket']);
    expect(validateGlbAssetMeta(validMeta({ kind: 'animation', id: 'anim-dash', sockets: undefined }))).toEqual([]);
  });

  it('texture rules reject non-KTX2 and missing textures', () => {
    const png = validMeta({
      textures: [{ channel: 'color', path: 'assets/mechs/blade_color.png', format: 'png' }],
    });
    expect(validateGlbAssetMeta(png).map((i) => i.code)).toEqual(['missing_texture']);
    const absent = validMeta({
      textures: [{ channel: 'normal', path: 'assets/mechs/blade_normal.ktx2', format: 'ktx2', exists: false }],
    });
    expect(validateGlbAssetMeta(absent).map((i) => i.code)).toEqual(['missing_texture']);
  });

  it('oversize file and texture are flagged', () => {
    expect(validateGlbAssetMeta(validMeta({ bytes: GLB_LIMITS.maxFileBytes + 1 })).map((i) => i.code)).toEqual(['oversize']);
    const bigTex = validMeta({
      textures: [{
        channel: 'emissive', path: 'assets/mechs/blade_emissive.ktx2', format: 'ktx2',
        exists: true, bytes: GLB_LIMITS.maxTextureBytes + 1,
      }],
    });
    expect(validateGlbAssetMeta(bigTex).map((i) => i.code)).toEqual(['oversize']);
    const both = validMeta({
      bytes: GLB_LIMITS.maxFileBytes + 1,
      textures: [{
        channel: 'orm', path: 'assets/mechs/blade_orm.ktx2', format: 'ktx2',
        bytes: GLB_LIMITS.maxTextureBytes + 1,
      }],
    });
    expect(validateGlbAssetMeta(both).filter((i) => i.code === 'oversize')).toHaveLength(2);
  });

  it('duplicate id and duplicate texture path are flagged', () => {
    const seen = new Set<string>();
    expect(validateGlbAssetMeta(validMeta(), seen)).toEqual([]);
    expect(seen.has('mech-blade')).toBe(true);
    expect(validateGlbAssetMeta(validMeta(), seen).map((i) => i.code)).toEqual(['duplicate']);

    const dupTex = validMeta({
      textures: [
        { channel: 'color', path: 'assets/mechs/shared.ktx2', format: 'ktx2', bytes: 1024 },
        { channel: 'normal', path: 'assets/mechs/shared.ktx2', format: 'ktx2', bytes: 1024 },
      ],
    });
    expect(validateGlbAssetMeta(dupTex).map((i) => i.code)).toEqual(['duplicate']);
  });

  it('provenance rules cover missing fields, bad sha256 and rejected licenses', () => {
    const noSource = validMeta();
    delete noSource.source;
    expect(validateGlbAssetMeta(noSource).map((i) => i.code)).toEqual(['provenance']);

    const missingFields = validMeta({
      source: { origin: ' ', author: '', license: 'MIT', sha256: VALID_SHA },
    });
    const fieldIssues = validateGlbAssetMeta(missingFields);
    expect(fieldIssues.map((i) => i.code)).toEqual(['provenance']);
    expect(fieldIssues[0].message).toContain('origin');
    expect(fieldIssues[0].message).toContain('author');

    for (const license of ['unknown', 'Unlicensed', 'NONE', '']) {
      const bad = validMeta({ source: { origin: 'in-house', author: 'vanta-art', license, sha256: VALID_SHA } });
      expect(validateGlbAssetMeta(bad).map((i) => i.code)).toEqual(['unlicensed']);
    }

    const badSha = validMeta({
      source: { origin: 'in-house', author: 'vanta-art', license: 'CC-BY-4.0', sha256: 'not-a-sha' },
    });
    expect(validateGlbAssetMeta(badSha).map((i) => i.code)).toEqual(['provenance']);
    const shortSha = validMeta({
      source: { origin: 'in-house', author: 'vanta-art', license: 'CC-BY-4.0', sha256: 'a'.repeat(63) },
    });
    expect(validateGlbAssetMeta(shortSha).map((i) => i.code)).toEqual(['provenance']);
    const upperSha = validMeta({
      source: { origin: 'in-house', author: 'vanta-art', license: 'CC-BY-4.0', sha256: 'A'.repeat(64) },
    });
    expect(validateGlbAssetMeta(upperSha)).toEqual([]);
    const noSha = validMeta({ source: { origin: 'in-house', author: 'vanta-art', license: 'CC-BY-4.0' } });
    expect(validateGlbAssetMeta(noSha)).toEqual([]);
  });

  it('summarizeGlbIssues counts errors per code', () => {
    expect(summarizeGlbIssues([])).toEqual({ ok: true, errors: 0, byCode: {} });
    const combined = validMeta({
      unit: 'cm',
      bytes: GLB_LIMITS.maxFileBytes + 1,
      textures: [{
        channel: 'color', path: 'assets/mechs/huge.ktx2', format: 'ktx2',
        bytes: GLB_LIMITS.maxTextureBytes + 1,
      }],
    });
    const summary = summarizeGlbIssues(validateGlbAssetMeta(combined));
    expect(summary.ok).toBe(false);
    expect(summary.errors).toBe(3);
    expect(summary.byCode).toEqual({ unit: 1, oversize: 2 });
  });

  it('createProvenanceRecord/buildAssetEntry yield deterministic 64-hex provenance', () => {
    const rec = createProvenanceRecord(validMeta());
    expect(rec.id).toBe('mech-blade');
    expect(rec.sha256).toBe(VALID_SHA);
    expect(rec.source.origin).toBe('in-house');
    expect(rec.source.author).toBe('vanta-art');
    expect(rec.source.license).toBe('CC-BY-4.0');

    const upper = createProvenanceRecord(validMeta({
      source: { origin: 'in-house', author: 'vanta-art', license: 'MIT', sha256: 'B'.repeat(64) },
    }));
    expect(upper.sha256).toBe('b'.repeat(64));

    const noSha = validMeta({ source: { origin: 'in-house', author: 'vanta-art', license: 'CC-BY-4.0' } });
    const r1 = createProvenanceRecord(noSha);
    const r2 = createProvenanceRecord(noSha);
    expect(r1.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r1.sha256).toBe(r2.sha256);
    expect(r1.source.sha256).toBe(r1.sha256);

    const entry = buildAssetEntry(validMeta());
    expect(entry.ok).toBe(true);
    expect(entry.issues).toEqual([]);
    expect(entry.sha256).toBe(VALID_SHA);
    expect(entry.sockets).toContain('Socket.Impact');
    expect(entry.textures).toHaveLength(2);
  });
});

describe('Map scale & functional-shape metadata (§11.1-§11.3)', () => {
  it('MAP_VERTICAL_SCALE matches VerticalKit scale factors', () => {
    expect(MAP_VERTICAL_SCALE.lava).toBe(1.67);
    expect(MAP_VERTICAL_SCALE.deepsea).toBe(1.6);
    expect(MAP_VERTICAL_SCALE.cyber).toBe(1.6);
    expect(MAP_VERTICAL_SCALE.dojo).toBe(1.6);
  });

  it('FUNCTIONAL_SHAPES covers nine shapes with specs', () => {
    const expected = [
      'main_ground', 'platform_edge', 'one_way_platform', 'jump_pad', 'wind_zone',
      'moving_platform', 'hazard_zone', 'cover', 'center_device',
    ];
    expect(FUNCTIONAL_SHAPES).toHaveLength(9);
    expect([...FUNCTIONAL_SHAPES]).toEqual(expected);
    for (const shape of FUNCTIONAL_SHAPES) {
      const spec = FUNCTIONAL_SHAPE_SPECS[shape];
      expect(spec).toBeTruthy();
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.shape.length).toBeGreaterThan(0);
      expect(spec.feedback.length).toBeGreaterThan(0);
    }
    expect(FUNCTIONAL_SHAPE_SPECS.jump_pad.shape).toContain('向上箭头');
    expect(FUNCTIONAL_SHAPE_SPECS.center_device.feedback).toContain('最亮交互物');
  });

  it('BIOME_ART_SPECS cover all four maps and declare a single centre device', () => {
    expect(MAP_ORDER).toHaveLength(4);
    for (const mapId of MAP_ORDER) {
      const spec = BIOME_ART_SPECS[mapId];
      expect(spec).toBeTruthy();
      expect(spec.structure.length).toBeGreaterThan(0);
      expect(spec.palette.length).toBeGreaterThan(0);
      expect(spec.forbidden.length).toBeGreaterThan(0);
      expect(spec.mainDevice.length).toBeGreaterThan(0);
      expect(hasSingleCenterDevice(mapId)).toBe(true);
    }
    expect(BIOME_ART_SPECS.lava.structure).toContain('玄武岩');
    expect(BIOME_ART_SPECS.lava.forbidden).toContain('多个等亮光柱');
    expect(BIOME_ART_SPECS.cyber.mainDevice).toContain('数据节点');
  });
});
