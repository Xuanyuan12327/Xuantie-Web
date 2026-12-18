/**
 * TrainingRunner：从 battle.ts 剥离的训练场（Training Lab）逻辑与调试视效。
 * 包含木桩 AI（dummyInput）、状态存档序列化与 Hitbox / 扇区 / 瞄准线调试可视化。
 */
import * as THREE from 'three';
import { emptyInput, type InputState } from '../input';
import { MECH_MOBILITY, BODY_CENTER, type AirMobility } from '../physics/VerticalMovement';
import { unpackInput, type PackedInput } from '../meta/Replays';
import type { ArenaRuntime } from '../arena';
import type { Fighter } from '../battle';
import type { DummyMode, DummyState, DummyRecording } from './Training';

export interface DummyInputContext {
  foe: Fighter;
  dummy: Fighter;
  dummyState: DummyState;
  dummyMode: DummyMode;
  bounds: ArenaRuntime['bounds'];
  dt: number;
  canDash: (f: Fighter, mob: AirMobility) => boolean;
  recording: DummyRecording | null;
  playIdx: number;
  playStep: number;
}

export function computeDummyInput(ctx: DummyInputContext): { inp: InputState; playIdx: number; playStep: number } {
  const inp = emptyInput();
  const { foe, dummy: d, dummyState: st, dummyMode: mode, dt } = ctx;
  let playIdx = ctx.playIdx;
  let playStep = ctx.playStep;

  st.t += dt;
  if (mode === 'replay') {
    const rec = ctx.recording;
    if (rec && rec.frames.length) {
      let f = rec.frames[playIdx % rec.frames.length];
      playStep++;
      if (playStep >= Math.max(1, f.n)) {
        playStep = 0;
        playIdx = (playIdx + 1) % rec.frames.length;
        f = rec.frames[playIdx];
      }
      return { inp: unpackInput(f.i as unknown as PackedInput), playIdx, playStep };
    }
  }

  inp.aimX = foe.x;
  inp.aimZ = foe.z;
  inp.aimY = BODY_CENTER;
  const dx = foe.x - d.x;
  const dz = foe.z - d.z;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist;
  const nz = dz / dist;
  const toward = (v: number): void => { inp.mx = nx * v; inp.mz = nz * v; };

  if (mode === 'move') {
    if (st.t - st.aimT > 2.2) { st.aimT = st.t; st.dir = -st.dir || 1; }
    if (dist > 5.2) toward(1);
    else if (dist < 2.4) toward(-1);
    else { inp.mx = -nz * st.dir; inp.mz = nx * st.dir; }
  } else if (mode === 'guard') {
    inp.guard = (st.t % 2.2) < 1.2;
  } else if (mode === 'block') {
    inp.guard = true;
    if (dist > 4.6) toward(0.8);
  } else if (mode === 'attack') {
    const reach = d.def.basic.type === 'ranged' ? 11 : foe.radius + d.radius + 1.6;
    if (dist > reach) toward(1);
    st.attackCd -= dt;
    if (dist <= reach + 0.8 && st.attackCd <= 0) {
      st.attackCd = d.mech === 'tank' ? 1.15 : d.mech === 'cannon' ? 0.8 : 0.52;
      st.attackHold = 0.34;
    }
    if (st.attackHold > 0) {
      if (st.attackHold > 0.3) inp.basicPress = true;
      st.attackHold -= dt;
      inp.basic = true;
    }
  } else if (mode === 'jump') {
    st.jumpCd -= dt;
    if (st.jumpCd <= 0 && d.grounded) { st.jumpCd = 1.05; inp.jump = true; }
    if (!d.grounded && d.vy > 0 && d.jumpHoldT > 0) inp.jumpHeld = true;
  } else if (mode === 'airmove') {
    if (d.grounded) {
      st.jumpCd -= dt;
      if (st.jumpCd <= 0) { st.jumpCd = 0.9; inp.jump = true; }
    } else {
      if (st.t - st.aimT > 1.7) { st.aimT = st.t; st.dir = -st.dir || 1; }
      inp.mx = -nz * st.dir; inp.mz = nx * st.dir;
      st.dashCd -= dt;
      if (st.dashCd <= 0 && d.prop >= 20) { st.dashCd = 1.5; inp.dash = true; }
      if (d.vy > 0 && d.jumpHoldT > 0) inp.jumpHeld = true;
    }
  } else if (mode === 'tech') {
    if (!d.grounded && d.state === 'hurt' && d.airTechCd <= 0) inp.jump = true;
  } else if (mode === 'dodge') {
    st.dashCd = Math.max(0, st.dashCd - dt);
    const adist = Math.hypot(dx, dz);
    const facing = adist > 0.05 ? -(Math.sin(foe.yaw) * dx + Math.cos(foe.yaw) * dz) / adist : 1;
    const reach = foe.state === 'attack' ? 4.4 : foe.state === 'skill' ? 6.0 : 0;
    const threat = foe.alive && reach > 0 && dist <= reach && facing > 0.2;
    if (
      threat && st.dashCd <= 0 && d.alive && d.state === 'idle' && d.guardBreakT <= 0 &&
      d.dashCd <= 0 && ctx.canDash(d, MECH_MOBILITY[d.mech])
    ) {
      let ex = adist > 0.05 ? -dx / adist : -Math.sin(foe.yaw);
      let ez = adist > 0.05 ? -dz / adist : -Math.cos(foe.yaw);
      const b = ctx.bounds;
      const margin = d.radius + 0.4;
      const inside = (px: number, pz: number): boolean => b.type === 'circle'
        ? Math.hypot(px, pz) <= b.r - margin
        : Math.abs(px) <= b.hw - margin && Math.abs(pz) <= b.hd - margin;
      const span = 4.2;
      if (!inside(d.x + ex * span, d.z + ez * span)) {
        for (const turn of [0.55, -0.55, 1.1, -1.1, 1.65, -1.65]) {
          const c = Math.cos(turn), s = Math.sin(turn);
          const rx = ex * c - ez * s, rz = ex * s + ez * c;
          if (inside(d.x + rx * span, d.z + rz * span)) { ex = rx; ez = rz; break; }
        }
      }
      inp.mx = ex;
      inp.mz = ez;
      inp.dash = true;
      st.dashCd = 0.75;
    }
  }
  return { inp, playIdx, playStep };
}

export function serializeTrainingFighter(f: Fighter): Record<string, number> {
  return {
    x: f.x, z: f.z, yaw: f.yaw, y: f.y, vy: f.vy, vx: f.vx, vz: f.vz,
    hp: f.hp, maxHp: f.maxHp, energy: f.energy, od: f.od, prop: f.prop,
    grounded: f.grounded ? 1 : 0, jumpCount: f.jumpCount, airDashCount: f.airDashCount,
    s0: f.skills[0], s1: f.skills[1], s2: f.skills[2], dashCd: f.dashCd, basicCd: f.basicCd,
  };
}

export function applyTrainingFighter(
  f: Fighter,
  d: Record<string, number>,
  resetFighter: (target: Fighter) => void,
): void {
  resetFighter(f);
  f.x = d.x; f.z = d.z; f.yaw = d.yaw; f.y = d.y; f.vy = d.vy; f.vx = d.vx; f.vz = d.vz;
  f.maxHp = d.maxHp; f.hp = Math.max(1, Math.min(d.maxHp, d.hp));
  f.energy = d.energy; f.od = d.od; f.prop = d.prop;
  f.grounded = d.grounded === 1; f.jumpCount = d.jumpCount; f.airDashCount = d.airDashCount;
  f.skills[0] = d.s0; f.skills[1] = d.s1; f.skills[2] = d.s2;
  f.dashCd = d.dashCd; f.basicCd = d.basicCd;
  f.lastX = f.x; f.lastZ = f.z;
}

export interface HitArcDebug {
  x: number; z: number; yaw: number; range: number; arc: number; until: number; y: number;
}

export class TrainingDebugOverlay {
  group: THREE.Group | null = null;
  private foeRing: THREE.Mesh | null = null;
  private playerRing: THREE.Mesh | null = null;
  private arc: THREE.Mesh | null = null;
  private arcPivot: THREE.Object3D | null = null;
  private arcKey = '';
  private aimLine: THREE.Line | null = null;

  ensure(root: THREE.Group, visible: boolean): void {
    if (this.group) {
      this.group.visible = visible;
      return;
    }
    const g = new THREE.Group();
    const mkRing = (color: number): THREE.Mesh => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.93, 1.0, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      g.add(m);
      return m;
    };
    this.foeRing = mkRing(0xff5a5a);
    this.playerRing = mkRing(0x6aff9a);
    const pivot = new THREE.Object3D();
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xffe27a, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const arc = new THREE.Mesh(new THREE.CircleGeometry(1, 24, Math.PI / 2 - 0.5, 1), arcMat);
    arc.rotation.x = Math.PI / 2;
    arc.visible = false;
    pivot.add(arc);
    g.add(pivot);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0.75 }));
    line.frustumCulled = false;
    g.add(line);
    g.visible = visible;
    this.group = g;
    this.arcPivot = pivot;
    this.arc = arc;
    this.aimLine = line;
    root.add(g);
  }

  setVisible(root: THREE.Group, on: boolean): void {
    if (on) this.ensure(root, true);
    else if (this.group) this.group.visible = false;
  }

  update(root: THREE.Group, hitboxesOn: boolean, player: Fighter, foe: Fighter, time: number, hd: HitArcDebug | null): void {
    if (!hitboxesOn) {
      if (this.group) this.group.visible = false;
      return;
    }
    this.ensure(root, true);
    if (this.foeRing) {
      this.foeRing.visible = foe.alive;
      this.foeRing.position.set(foe.x, foe.y + 0.09, foe.z);
      this.foeRing.scale.setScalar(foe.radius + 0.03);
    }
    if (this.playerRing) {
      this.playerRing.visible = player.alive;
      this.playerRing.position.set(player.x, player.y + 0.09, player.z);
      this.playerRing.scale.setScalar(player.radius + 0.03);
      const m = this.playerRing.material as THREE.MeshBasicMaterial;
      m.color.setHex(player.invuln > 0 ? 0x4fd8ff : 0x6aff9a);
    }
    if (hd && time <= hd.until && this.arc && this.arcPivot) {
      const key = `${hd.range.toFixed(2)}|${hd.arc.toFixed(0)}`;
      if (key !== this.arcKey) {
        this.arcKey = key;
        this.arc.geometry.dispose();
        const arc = Math.min(2 * Math.PI, (hd.arc * Math.PI) / 180);
        this.arc.geometry = new THREE.CircleGeometry(1, 28, Math.PI / 2 - arc / 2, arc);
      }
      this.arcPivot.position.set(hd.x, hd.y, hd.z);
      this.arcPivot.rotation.y = hd.yaw;
      this.arc.scale.setScalar(hd.range);
      this.arc.visible = true;
    } else if (this.arc) {
      this.arc.visible = false;
    }
    if (this.aimLine) {
      const pos = this.aimLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setXYZ(0, player.x, player.y + 1.0, player.z);
      pos.setXYZ(1, player.aimX, player.aimY, player.aimZ);
      pos.needsUpdate = true;
    }
  }
}
