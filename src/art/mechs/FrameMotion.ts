import * as THREE from 'three';
import type { RigAnim } from '../../models';
import type { FrameInstance } from './MechKit';

interface Channel {
  node: THREE.Object3D;
  translate: boolean;
  sampler: THREE.Interpolant;
  prevQ: THREE.Quaternion;
  prevP: THREE.Vector3;
}
interface Clip { name: string; seconds: number; channels: Channel[] }

const AIR = new Set(['fall','hover','dive','air_dash','jump','launched','dead']);
const clamp = THREE.MathUtils.clamp;
const follow = (speed: number, dt: number) => 1 - Math.exp(-speed * dt);

/** A mesh-independent evaluator for the authored GLB curves. The simulation
 * owns world displacement and attack timing, clips supply the movement of the
 * pelvis relative to the collision body. Time dilation also affects blending. */
export class FrameMotion {
  private clips = new Map<string, Clip>();
  private current?: Clip;
  private phase = 0;
  private elapsed = 0;
  private transition = 0;
  private moving = false;
  private stepT = 999;
  private previousYaw?: number;
  private turn = 0;
  private dir = 0;
  private knock = 0;
  private spin = 0;
  private orbit = 0;
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private p = new THREE.Vector3();
  private end = new THREE.Vector3();
  private footChains: [THREE.Object3D, THREE.Object3D, THREE.Object3D][];
  private root: THREE.Object3D;
  private torso: THREE.Object3D;
  private head: THREE.Object3D;
  private get(name: string) { return this.frame.pivots.get(name)!; }

  constructor(private frame: FrameInstance) {
    this.root = this.get('J_Hip');
    this.torso = this.get('J_Torso');
    this.head = this.get('J_Head');
    this.footChains = ['L','R'].map(s => [this.get('J_Leg'+s), this.get('J_Shin'+s), this.get('J_Foot'+s)]);
    for (const clip of frame.clips) {
      const channels: Channel[] = [];
      for (const track of clip.tracks) {
        const [name, property] = track.name.split('.');
        const node = this.get(name);
        if (!node) continue;
        const translate = property === 'position';
        const sampler = translate ? new THREE.LinearInterpolant(track.times, track.values, 3) :
          new THREE.QuaternionLinearInterpolant(track.times, track.values, 4);
        channels.push({ node, translate, sampler, prevP: new THREE.Vector3(), prevQ: new THREE.Quaternion() });
      }
      this.clips.set(clip.name, { name: clip.name, seconds: clip.duration, channels });
    }
  }

  private choose(a: RigAnim, dt: number): Clip {
    const moving = a.moveAmt > (this.moving ? 0.06 : 0.15);
    if (moving !== this.moving) {
      this.stepT = 0;
      this.moving = moving;
    }
    this.stepT += dt;
    let name: string = a.clip;
    if (name === 'idle') {
      if (a.showcase) name = 'inspect';
      else if (moving) name = this.stepT < 0.13 ? 'start' : a.moveAmt > 0.61 ? 'run' : 'walk';
      else if (this.stepT < 0.17 && this.current) name = 'stop';
      else if (Math.abs(this.turn) > 0.31) name = 'turn';
    } else if (a.clip === 'attack' && a.combo) name = a.combo === 1 ? 'attack_2' : 'attack_3';
    else if (a.clip === 'skill') name = a.castSkill === 2 ? 'skill_r' : a.castSkill === 1 ? 'skill_e' : 'skill_q';
    else if (a.clip === 'guard' && a.parry) name = 'parry';
    else if (a.clip === 'hurt' && a.staggered) name = 'staggered';
    else if (a.clip === 'fall') name = a.hover ? 'hover' : a.fastFall ? 'dive' : 'fall';
    return this.clips.get(name) ?? this.clips.get('idle')!;
  }

  update(dt: number, a: RigAnim, yaw: number): void {
    const delta = yaw - (this.previousYaw ?? yaw);
    this.previousYaw = yaw;
    this.turn = clamp(this.turn * Math.exp(-dt * 8) + Math.atan2(Math.sin(delta), Math.cos(delta)), -1, 1);
    this.dir += (clamp(a.lateral ?? 0, -1, 1) - this.dir) * follow(10,dt);
    if (a.clip === 'hurt' || a.clip === 'launched') {
      const side = a.hitSide ?? this.dir;
      if (Math.abs(side) > 0.02) this.knock = clamp(side, -1, 1);
    } else this.knock *= Math.exp(-12*dt);
    const clip = this.choose(a,dt);
    const strike = a.clip === 'attack' || a.clip === 'skill';
    const paced = a.clip === 'attack' || a.clip === 'skill' || a.clip === 'hurt' ||
      a.clip === 'landing' || a.clip === 'dash' || a.clip === 'dead';
    if (clip !== this.current) {
      for (const ch of clip.channels) {
        ch.prevP.copy(ch.node.position); ch.prevQ.copy(ch.node.quaternion);
      }
      this.transition = !this.current ? 0 : strike ? 0.042 : a.clip === 'hurt' ? 0.034 : 0.128;
      if (a.clip === 'idle' && this.current?.name.startsWith('attack')) this.transition = 0.091;
      this.elapsed = 0; this.current = clip;
    }
    this.elapsed += dt;
    const rate = clamp(0.68 + a.speed*0.105, 0.7, 1.96);
    const stride = clip.name === 'walk' || clip.name === 'run';
    if (stride) this.phase = (this.phase + dt*rate/clip.seconds) % 1;
    const local = stride ? this.phase*clip.seconds :
      paced ? Math.min(Math.max(0,a.stateT),clip.seconds) :
      AIR.has(clip.name) && clip.name !== 'hover' && clip.name !== 'fall' && clip.name !== 'dive'
        ? Math.min(this.elapsed,clip.seconds) : this.elapsed % clip.seconds;
    const k = this.transition === 0 ? 1 : THREE.MathUtils.smoothstep(this.elapsed,0,this.transition);
    for (const ch of clip.channels) {
      const sample = ch.sampler.evaluate(local);
      if (ch.translate) ch.node.position.lerpVectors(ch.prevP, this.v.fromArray(sample),k);
      else ch.node.quaternion.slerpQuaternions(ch.prevQ, this.q.fromArray(sample),k);
    }
    this.orbit += dt * (a.charging ? 2.1 : 0.35);
    for (let i=0;i<3;i++) {
      const ring = this.frame.pivots.get('D_Astrolabe'+i);
      if (ring) ring.rotation.set((i-1)*0.22,Math.sin(this.orbit*0.6+i)*0.18,this.orbit*(i===1?-1:0.47+i*0.11));
    }
    if (a.spin) {
      this.spin += dt*24;
      this.root.rotation.y += this.spin;
    } else this.spin = 0;
    this.head.rotation.y += clamp(this.turn*0.56,-0.39,0.39);
    this.torso.rotation.z -= this.dir*0.13*a.moveAmt;
    this.torso.rotation.y += this.turn*0.23;
    const recoil = this.knock*Math.max(0,1-a.stateT*3.2);
    this.torso.rotation.z += recoil*0.33;
    this.head.rotation.y += recoil*0.29;
    this.root.position.x += recoil*0.1;
    if (!AIR.has(clip.name)) this.plantFeet(a, stride);
  }

  /** Resolve sub-frame foot drift introduced by clip interpolation, directional
   * strafes and cross-fades. Solve only the loaded leg, leaving a lifted toe free. */
  private plantFeet(a: RigAnim, moving: boolean): void {
    for (let i=0;i<2;i++) {
      const [leg,knee,ankle] = this.footChains[i];
      const side = i === 0 ? 1 : -1;
      if (moving) {
        const crossing = Math.sin(this.phase*Math.PI*2)*side;
        leg.rotation.z += this.dir*crossing*0.32*a.moveAmt;
        leg.rotation.y += this.dir*0.28;
        ankle.rotation.z -= this.dir*crossing*0.32*a.moveAmt;
      }
      // The bind ankle is 13 cm above the deck on all seven frames.
      this.p.copy(knee.position).applyQuaternion(leg.quaternion);
      this.end.copy(ankle.position).applyQuaternion(knee.quaternion).applyQuaternion(leg.quaternion).add(this.p);
      const y = leg.position.y + this.root.position.y + this.end.y;
      if (y > 0.187) continue;
      const A = Math.hypot(knee.position.y,knee.position.z), B = Math.hypot(ankle.position.y,ankle.position.z);
      const offset = Math.atan2(knee.position.z,-knee.position.y);
      const h = leg.position.y + this.root.position.y - 0.131;
      const z = this.end.z;
      const length = clamp(Math.hypot(h,z), Math.abs(A-B)+0.0001, A+B-0.0001);
      const hip = offset - Math.atan2(z,h) - Math.acos((length*length+A*A-B*B)/(2*length*A));
      const flex = Math.acos((length*length-A*A-B*B)/(2*A*B))-offset;
      const weight = 1-THREE.MathUtils.smoothstep(y,0.141,0.187);
      leg.rotation.x += (hip-leg.rotation.x)*weight;
      knee.rotation.x += (flex-knee.rotation.x)*weight;
      ankle.rotation.x += (-hip-flex-ankle.rotation.x)*weight;
    }
  }
}
