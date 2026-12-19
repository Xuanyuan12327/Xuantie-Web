import { beforeAll, describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { MECHS, MECH_ORDER, type MechId } from '../src/config';
import {
  MechRig, MECH_NODE_NAMES, MECH_SOCKET_NAMES, type RigAnim,
} from '../src/models';
import type { MechDyn } from '../src/art/mechs/MechKit';
import {
  ALL_M2_POSE_CLIP_KEYS, evaluatePoseTrack, findM2PoseTrack,
} from '../src/art/mechs/PoseTrack';
import {
  parseMechGlb, hasMechAsset, resetMechAssets, mechTemplateStats, mechTemplateHasAoAndUv, preloadMechAssets,
} from '../src/art/mechs/GlbMech';

/** 原始零件经 npm run art:frames 展开、绑定、烘焙后进入 public/art/mechs。 */
async function loadAllGlbs(): Promise<void> {
  for (const id of MECH_ORDER) {
    const buf = fs.readFileSync(path.resolve('public/art/mechs', `mech_${id}.glb`));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    expect(await parseMechGlb(id, ab), `mech_${id}.glb 应可解析`).toBe(true);
  }
}

function dynOf(rig: MechRig): MechDyn {
  return (rig as unknown as { dyn: MechDyn }).dyn;
}

/** 组装四台机甲并合并模板较耗时，放宽单测超时（并发跑全量时 ~2–6s）。 */
const HEAVY = 30000;

describe('GLB 新机甲接入（Blender .blend → GLB → MechKit）', () => {
  beforeAll(async () => { await loadAllGlbs(); }, HEAVY);

  it('七台 GLB 资产存在且模板含全部关节/动态组/挂点/喷口', () => {
    for (const id of MECH_ORDER) {
      expect(hasMechAsset(id)).toBe(true);
      const st = mechTemplateStats(id);
      expect(st, `mech_${id} 模板`).not.toBeNull();
      // 11 个关节组 + 至少 3 个动态组（裙甲摆动 / 翅膀 / 盾 / 炮）
      expect(st!.groups).toBeGreaterThanOrEqual(14);
      expect(st!.mounts).toBeGreaterThanOrEqual(12);
      expect(st!.flames).toBeGreaterThanOrEqual(2);
      const aoUv = mechTemplateHasAoAndUv(id);
      expect(aoUv.hasTangent).toBe(true);
      expect(aoUv.hasWeights).toBe(true);
      expect(st!.triangles[2]).toBeLessThan(st!.triangles[1]);
      expect(st!.triangles[1]).toBeLessThan(st!.triangles[0]);
      expect(st!.parts).toBeLessThan(40);
      expect(st!.actions).toEqual(expect.arrayContaining(['idle','inspect','walk','run','turn','guard','start','stop','attack','attack_2','attack_3','hover','fall','dive','dead','victory',...ALL_M2_POSE_CLIP_KEYS]));
      expect(aoUv.hasUv, `mech_${id}.glb 应含 TEXCOORD_0 UV`).toBe(true);
      expect(aoUv.hasColor, `mech_${id}.glb 应含 COLOR_0 AO 顶点色`).toBe(true);
      expect(aoUv.minColor, `mech_${id}.glb AO 不应发黑`).toBeGreaterThanOrEqual(0.45);
      expect(aoUv.meanColor, `mech_${id}.glb AO 均值应在健康区间`).toBeGreaterThanOrEqual(0.65);
      expect(aoUv.meanColor).toBeLessThanOrEqual(1.0);
    }
  }, HEAVY);

  it('七台成品模型的材质贴图、攻击帧、绑定权重、步态与低档索引实际生效', () => {
    for (const id of MECH_ORDER) {
      const rig = new MechRig(MECHS[id],true);
      const data = fs.readFileSync(path.resolve('public/art/mechs','mech_' + id + '.glb'));
      const json = JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString());
      expect(json.images).toHaveLength(3);
      expect(json.skins[0].joints.length).toBeGreaterThanOrEqual(20);
      expect(json.animations.find((a:{name:string})=>a.name==='attack')?.extras.contact).toBe(MECHS[id].basic.windup);
      const meshes: THREE.SkinnedMesh[] = [];
      rig.group.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
      expect(meshes.length).toBeGreaterThan(5);
      expect(meshes.every(m => m.geometry.hasAttribute('tangent'))).toBe(true);
      expect(meshes.some(m => m.geometry.getAttribute('skinWeight').array.some(w => w>0 && w<255))).toBe(true);
      const armor = meshes.find(m=>m.name.endsWith(':armorPrimary'))!.material as THREE.MeshStandardMaterial;
      expect(armor.map && armor.normalMap && armor.roughnessMap).toBeTruthy();
      const count = () => meshes.reduce((n,m)=>n+(m.visible?m.geometry.index!.count:0),0);
      const original=count();
      rig.setDetail('low');
      expect(count()).toBeLessThan(original*0.55);
      rig.setDetail('high');
      expect(count()).toBe(original);
      const play = (moveAmt:number) => {
        for (let i=0;i<25;i++) rig.update(1/60,{clip:'idle',stateT:0,moveAmt,speed:moveAmt*6});
        rig.group.updateMatrixWorld(true);
        meshes[0].skeleton.update();
      };
      play(0);
      const knee = rig.getNode('LowerLeg.R')!;
      const rest=knee.quaternion.clone();
      play(1);
      expect(knee.quaternion.angleTo(rest)).toBeGreaterThan(0.002);
      expect(meshes[0].skeleton.boneMatrices.every(Number.isFinite)).toBe(true);
      rig.dispose();
    }
  }, HEAVY);

  it('装配后的 MechRig 暴露全部规范节点、挂点与插槽', () => {
    for (const id of MECH_ORDER) {
      const rig = new MechRig(MECHS[id], true);
      rig.group.updateMatrixWorld(true);
      expect(rig.nodeNames).toEqual(expect.arrayContaining([...MECH_NODE_NAMES]));
      for (const name of MECH_SOCKET_NAMES) {
        expect(rig.getSocket(name), `${id} socket ${name}`).not.toBeNull();
      }
      const out = new THREE.Vector3();
      for (const mount of ['muzzle_r', 'muzzle_l', 'weapon_tip_r', 'weapon_tip_l', 'hammer_head', 'shield_center', 'impact_center', 'thruster_l', 'thruster_r', 'thruster_back', 'back_thruster_l', 'back_thruster_r', 'foot_l', 'foot_r', 'landing_fx']) {
        expect(rig.mountWorld(mount, out), `${id} mount ${mount}`).not.toBeNull();
        expect([out.x, out.y, out.z].every(Number.isFinite)).toBe(true);
      }
      // 新模型的面数显著高于旧程序化机甲（blade≈38k / cannon≈38k / tank≈35k / dash≈55k / falcon≈37k / anvil≈38k / wolf≈27k）
      expect(rig.stats.tris, `${id} 应为 GLB 网格`).toBeGreaterThan(25000);
      rig.dispose();
    }
  }, HEAVY);

  it('每台机甲的动态组件（裙甲 / 翅膀 / 盾 / 炮 / 喷口）来自新模型', () => {
    const rigs = Object.fromEntries(MECH_ORDER.map((id) => [id, new MechRig(MECHS[id], true)] as const)) as Record<MechId, MechRig>;
    for (const id of MECH_ORDER) {
      const d = dynOf(rigs[id]);
      expect(d.swings.length, `${id} 裙甲摆动组`).toBeGreaterThanOrEqual(2);
      expect(d.flames.length, `${id} 喷口`).toBeGreaterThanOrEqual(2);
    }
    expect(dynOf(rigs.tank).shield, 'tank 塔盾 rig').toBeTruthy();
    expect(dynOf(rigs.tank).shield!.rings).toHaveLength(2);
    expect(dynOf(rigs.cannon).gun, 'cannon 转轮炮组').toBeTruthy();
    expect(dynOf(rigs.cannon).barrel, 'cannon 旋转炮管组').toBeTruthy();
    expect(dynOf(rigs.dash).wings, 'dash 六片折翼').toHaveLength(6);
    for (const id of MECH_ORDER) rigs[id].dispose();
  }, HEAVY);

  it('GLB 机甲驱动全部动画状态不产生 NaN，且队伍切换/细节档位可用', () => {
    const clips: RigAnim['clip'][] = ['idle', 'attack', 'skill', 'dash', 'guard', 'hurt', 'dead', 'jump', 'fall', 'air_dash', 'landing', 'launched'];
    for (const id of MECH_ORDER) {
      const rig = new MechRig(MECHS[id], false);
      for (const clip of clips) {
        for (let i = 0; i < 4; i++) rig.update(1 / 60, { clip, stateT: 0.1 * i, moveAmt: clip === 'dash' ? 1 : 0.4, speed: 3, castSkill: i % 3, spin: clip === 'skill' && i === 1 });
      }
      rig.setTeam(0);
      rig.setDetail('low');
      rig.setDetail('high');
      rig.group.updateMatrixWorld(true);
      rig.group.traverse((o) => {
        const v = o.position;
        expect([v.x, v.y, v.z].every(Number.isFinite), `${id} 节点 ${o.name} 位置有限`).toBe(true);
        const q = o.quaternion;
        expect([q.x, q.y, q.z, q.w].every(Number.isFinite)).toBe(true);
      });
      rig.dispose();
    }
  }, HEAVY);

  it('未加载 GLB 时回退到旧程序化模型（兜底路径保持可用）', () => {
    resetMechAssets();
    expect(hasMechAsset('blade')).toBe(false);
    const rig = new MechRig(MECHS.blade, true);
    rig.group.updateMatrixWorld(true);
    // 旧程序化赤刃约 1.1 万三角面
    expect(rig.stats.tris).toBeLessThan(20000);
    const armL = rig.getNode('UpperArm.L')!.getWorldPosition(new THREE.Vector3());
    expect(armL.x).toBeCloseTo(-0.46, 5);
    expect(armL.y).toBeCloseTo(1.82, 5);
    rig.dispose();
  });

  it('S11 首屏按需懒加载：preloadMechAssets(priorityId) 仅注册单个机甲不阻塞其余 6 台', async () => {
    resetMechAssets();
    const buf = fs.readFileSync(path.resolve('public/art/mechs/mech_blade.glb'));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    expect(await parseMechGlb('blade', ab)).toBe(true);
    await preloadMechAssets('blade');
    expect(hasMechAsset('blade')).toBe(true);
    expect(hasMechAsset('cannon')).toBe(false);
    expect(hasMechAsset('wolf')).toBe(false);
  });

  it('M2-02 PoseTrack 全 7 机覆盖全部 10 态动作关键帧且无 NaN', () => {
    for (const id of MECH_ORDER) {
      for (const clip of ALL_M2_POSE_CLIP_KEYS) {
        const track = findM2PoseTrack(id, clip);
        expect(track, `${id}.${clip} track`).not.toBeNull();
        expect(track!.keyframes.length).toBeGreaterThanOrEqual(2);
        for (const u of [0, 0.25, 0.5, 0.75, 1]) {
          const sample = evaluatePoseTrack(track!, track!.duration * u);
          for (const val of Object.values(sample)) {
            expect(Number.isFinite(val), `${id}.${clip}@${u}`).toBe(true);
          }
        }
      }
    }
  });
});
