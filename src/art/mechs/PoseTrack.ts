/**
 * PoseTrack：数据驱动姿态关键帧引擎（S15 + M2-02 全 7 机 10 态完整覆盖）。
 * 将硬编码欧拉角升级为多帧关键帧轨道（蓄力 → 爆发 → 顿帧 → 回弹），支持缓动曲线与次级摆动。
 */

export type PoseEase = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'snap';

export interface PoseSample {
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  armRX: number;
  armRZ: number;
  armLX: number;
  armLZ: number;
  elbowRX: number;
  elbowLX: number;
  bodyY: number;
  bodyZ: number;
}

export interface PoseKeyframe extends Partial<PoseSample> {
  t: number; // seconds from action start
  ease?: PoseEase;
}

export interface PoseTrack {
  id: string;
  duration: number;
  keyframes: PoseKeyframe[];
  secondarySwayAmp?: number;
  secondarySwayFreq?: number;
}

const ZERO_POSE: PoseSample = {
  torsoX: 0, torsoY: 0, torsoZ: 0,
  armRX: 0, armRZ: 0, armLX: 0, armLZ: 0,
  elbowRX: 0, elbowLX: 0, bodyY: 0, bodyZ: 0,
};

function applyEase(u: number, ease: PoseEase = 'easeInOut'): number {
  const x = u <= 0 ? 0 : u >= 1 ? 1 : u;
  switch (ease) {
    case 'linear': return x;
    case 'easeIn': return x * x;
    case 'easeOut': return 1 - (1 - x) * (1 - x);
    case 'snap': return x >= 0.9 ? 1 : x * x * x;
    case 'easeInOut':
    default:
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }
}

export function evaluatePoseTrack(track: PoseTrack, t: number): PoseSample {
  const frames = track.keyframes;
  if (!frames.length) return { ...ZERO_POSE };
  const clampedT = Math.max(0, Math.min(track.duration, t));
  let a = frames[0];
  let b = frames[frames.length - 1];
  for (let i = 0; i < frames.length - 1; i++) {
    if (clampedT >= frames[i].t && clampedT <= frames[i + 1].t) {
      a = frames[i];
      b = frames[i + 1];
      break;
    }
  }
  if (clampedT <= frames[0].t) { a = frames[0]; b = frames[0]; }
  if (clampedT >= frames[frames.length - 1].t) { a = frames[frames.length - 1]; b = frames[frames.length - 1]; }

  const span = Math.max(1e-4, b.t - a.t);
  const rawU = a === b ? 1 : (clampedT - a.t) / span;
  const k = applyEase(rawU, b.ease ?? 'easeInOut');

  const out: PoseSample = { ...ZERO_POSE };
  for (const key of Object.keys(ZERO_POSE) as (keyof PoseSample)[]) {
    const va = a[key] ?? 0;
    const vb = b[key] ?? 0;
    out[key] = va + (vb - va) * k;
  }

  if (track.secondarySwayAmp && track.secondarySwayFreq) {
    const sway = Math.sin(clampedT * track.secondarySwayFreq) * track.secondarySwayAmp;
    out.torsoZ += sway;
    out.armLZ += sway * 0.7;
  }
  return out;
}

export const ALL_M2_POSE_CLIP_KEYS = [
  'attack', 'skill_q', 'skill_e', 'skill_r',
  'parry', 'staggered', 'hurt', 'jump', 'landing', 'dash',
] as const;

export type M2PoseClipKey = (typeof ALL_M2_POSE_CLIP_KEYS)[number];

/** Shared physical archetype tracks for hurt / jump / landing / dash / parry / staggered fallbacks. */
function makeAgileShared(mechId: string, weaponBaseX: number): Record<'hurt' | 'jump' | 'landing' | 'dash' | 'parry' | 'staggered', PoseTrack> {
  return {
    hurt: {
      id: `${mechId}_hurt`,
      duration: 0.28,
      keyframes: [
        { t: 0.0, torsoX: -0.32, armLX: 0.45, armRX: weaponBaseX - 0.35, bodyZ: -0.18, ease: 'snap' },
        { t: 0.14, torsoX: -0.22, armLX: 0.25, armRX: weaponBaseX - 0.2, bodyZ: -0.1, ease: 'easeOut' },
        { t: 0.28, torsoX: 0, armLX: 0, armRX: weaponBaseX, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    jump: {
      id: `${mechId}_jump`,
      duration: 0.36,
      keyframes: [
        { t: 0.0, torsoX: 0.14, bodyY: -0.06, armRX: weaponBaseX + 0.1, armLX: 0.2, ease: 'easeIn' },
        { t: 0.12, torsoX: -0.12, bodyY: 0.08, armRZ: -0.28, armLZ: 0.32, armRX: weaponBaseX - 0.22, armLX: -0.3, ease: 'snap' },
        { t: 0.36, torsoX: -0.08, bodyY: 0.05, armRZ: -0.22, armLZ: 0.26, armRX: weaponBaseX - 0.16, ease: 'easeOut' },
      ],
    },
    landing: {
      id: `${mechId}_landing`,
      duration: 0.2,
      keyframes: [
        { t: 0.0, torsoX: 0.24, bodyY: -0.18, armLX: -0.45, armLZ: 0.28, armRX: weaponBaseX + 0.2, armRZ: -0.24, ease: 'snap' },
        { t: 0.1, torsoX: 0.12, bodyY: -0.09, armLX: -0.2, armRX: weaponBaseX + 0.08, ease: 'easeOut' },
        { t: 0.2, torsoX: 0, bodyY: 0, armLX: 0, armRX: weaponBaseX, ease: 'easeOut' },
      ],
    },
    dash: {
      id: `${mechId}_dash`,
      duration: 0.24,
      keyframes: [
        { t: 0.0, torsoX: 0.44, bodyY: -0.1, bodyZ: 0.22, armLX: 0.95, armRX: -0.3, ease: 'snap' },
        { t: 0.16, torsoX: 0.38, bodyY: -0.06, bodyZ: 0.18, armLX: 0.85, armRX: -0.25, ease: 'linear' },
        { t: 0.24, torsoX: 0.08, bodyY: 0, bodyZ: 0.04, armLX: 0, armRX: weaponBaseX, ease: 'easeOut' },
      ],
    },
    parry: {
      id: `${mechId}_parry`,
      duration: 0.32,
      keyframes: [
        { t: 0.0, torsoY: -0.42, armRX: -1.45, armLX: -1.35, elbowRX: -0.6, elbowLX: -0.5, ease: 'snap' },
        { t: 0.16, torsoY: -0.32, armRX: -1.25, armLX: -1.2, ease: 'easeOut' },
        { t: 0.32, torsoY: 0, armRX: weaponBaseX, armLX: -0.5, ease: 'easeOut' },
      ],
    },
    staggered: {
      id: `${mechId}_staggered`,
      duration: 1.8,
      secondarySwayAmp: 0.025,
      secondarySwayFreq: 7,
      keyframes: [
        { t: 0.0, torsoX: 0.38, armRX: 0.4, armLX: 0.35, bodyY: -0.24, ease: 'snap' },
        { t: 1.4, torsoX: 0.44, armRX: 0.46, armLX: 0.4, bodyY: -0.28, ease: 'linear' },
        { t: 1.8, torsoX: 0, armRX: weaponBaseX, armLX: -0.5, bodyY: 0, ease: 'easeOut' },
      ],
    },
  };
}

function makeHeavyShared(mechId: string, weaponBaseX: number): Record<'hurt' | 'jump' | 'landing' | 'dash' | 'parry' | 'staggered', PoseTrack> {
  return {
    hurt: {
      id: `${mechId}_hurt`,
      duration: 0.32,
      keyframes: [
        { t: 0.0, torsoX: -0.22, armLX: 0.28, armRX: weaponBaseX - 0.22, bodyZ: -0.14, ease: 'snap' },
        { t: 0.16, torsoX: -0.14, bodyZ: -0.07, ease: 'easeOut' },
        { t: 0.32, torsoX: 0, armRX: weaponBaseX, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    jump: {
      id: `${mechId}_jump`,
      duration: 0.42,
      keyframes: [
        { t: 0.0, torsoX: 0.16, bodyY: -0.1, ease: 'easeIn' },
        { t: 0.16, torsoX: -0.08, bodyY: 0.06, armRZ: -0.2, armLZ: 0.22, armRX: weaponBaseX - 0.15, ease: 'snap' },
        { t: 0.42, torsoX: -0.04, bodyY: 0.04, armRZ: -0.14, armLZ: 0.16, ease: 'easeOut' },
      ],
    },
    landing: {
      id: `${mechId}_landing`,
      duration: 0.26,
      keyframes: [
        { t: 0.0, torsoX: 0.28, bodyY: -0.26, armLX: -0.4, armRX: weaponBaseX + 0.18, ease: 'snap' },
        { t: 0.14, torsoX: 0.16, bodyY: -0.14, ease: 'easeOut' },
        { t: 0.26, torsoX: 0, bodyY: 0, armRX: weaponBaseX, ease: 'easeOut' },
      ],
    },
    dash: {
      id: `${mechId}_dash`,
      duration: 0.26,
      keyframes: [
        { t: 0.0, torsoX: 0.34, bodyY: -0.12, bodyZ: 0.18, armLX: 0.72, armRX: -0.45, elbowRX: -0.5, ease: 'snap' },
        { t: 0.18, torsoX: 0.28, bodyY: -0.08, bodyZ: 0.14, armLX: 0.6, armRX: -0.38, ease: 'linear' },
        { t: 0.26, torsoX: 0, bodyY: 0, bodyZ: 0, armLX: 0, armRX: weaponBaseX, ease: 'easeOut' },
      ],
    },
    parry: {
      id: `${mechId}_parry`,
      duration: 0.36,
      keyframes: [
        { t: 0.0, torsoX: -0.08, torsoY: 0.3, armLX: -1.4, armLZ: -0.25, armRX: weaponBaseX - 0.3, elbowLX: -1.1, ease: 'snap' },
        { t: 0.2, torsoX: -0.05, armLX: -1.2, elbowLX: -0.95, ease: 'easeOut' },
        { t: 0.36, torsoX: 0, torsoY: 0, armRX: weaponBaseX, armLX: -0.7, ease: 'easeOut' },
      ],
    },
    staggered: {
      id: `${mechId}_staggered`,
      duration: 2.2,
      secondarySwayAmp: 0.02,
      secondarySwayFreq: 6,
      keyframes: [
        { t: 0.0, torsoX: 0.34, armRX: 0.38, armLX: 0.32, bodyY: -0.26, ease: 'snap' },
        { t: 1.75, torsoX: 0.4, armRX: 0.42, armLX: 0.36, bodyY: -0.3, ease: 'linear' },
        { t: 2.2, torsoX: 0, armRX: weaponBaseX, armLX: -0.8, bodyY: 0, ease: 'easeOut' },
      ],
    },
  };
}

export const M2_POSE_TRACKS: Record<string, Partial<Record<M2PoseClipKey, PoseTrack>>> = {
  blade: {
    ...makeAgileShared('blade', -0.7),
    attack: {
      id: 'blade_attack',
      duration: 0.34,
      secondarySwayAmp: 0.03,
      secondarySwayFreq: 22,
      keyframes: [
        { t: 0.0, torsoY: 0.9, armRX: -2.2, armRZ: -0.3, elbowRX: -0.35, armLX: -1.3, elbowLX: -0.4, ease: 'easeOut' },
        { t: 0.09, torsoY: 1.05, armRX: -2.45, armRZ: -0.4, elbowRX: -0.4, armLX: -1.4, bodyZ: -0.06, ease: 'easeIn' },
        { t: 0.16, torsoY: -0.62, armRX: 0.85, armRZ: -0.15, elbowRX: -0.15, armLX: -0.2, bodyZ: 0.14, ease: 'snap' },
        { t: 0.22, torsoY: -0.62, armRX: 0.85, armRZ: -0.15, elbowRX: -0.15, armLX: -0.2, bodyZ: 0.14, ease: 'linear' },
        { t: 0.34, torsoY: 0, armRX: -0.7, armRZ: -0.16, elbowRX: -0.55, armLX: -0.62, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_q: {
      id: 'blade_q',
      duration: 0.44,
      keyframes: [
        { t: 0.0, torsoX: 0.22, torsoY: 0.85, armRX: -2.3, armLX: -1.4, bodyZ: -0.1, ease: 'easeOut' },
        { t: 0.15, torsoX: 0.28, torsoY: -0.8, armRX: 0.95, armRZ: 0.2, elbowRX: -0.1, bodyZ: 0.24, ease: 'snap' },
        { t: 0.25, torsoX: 0.18, torsoY: -0.72, armRX: 0.78, armRZ: 0.12, bodyZ: 0.2, ease: 'linear' },
        { t: 0.44, torsoX: 0, torsoY: 0, armRX: -0.7, armLX: -0.62, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_e: {
      id: 'blade_e_crescent',
      duration: 0.48,
      keyframes: [
        { t: 0.0, torsoY: -0.75, armRX: -1.5, armRZ: 0.45, armLX: -1.2, ease: 'easeOut' },
        { t: 0.16, torsoY: 0.85, armRX: -1.2, armRZ: -0.85, bodyZ: 0.18, ease: 'snap' },
        { t: 0.48, torsoY: 0, armRX: -0.7, armRZ: -0.16, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_r: {
      id: 'blade_r_tempest',
      duration: 0.68,
      secondarySwayAmp: 0.04,
      secondarySwayFreq: 28,
      keyframes: [
        { t: 0.0, torsoX: 0.28, armRX: -2.4, armLX: -2.1, bodyY: 0.18, ease: 'easeOut' },
        { t: 0.22, torsoX: -0.18, torsoY: 1.2, armRX: 0.9, armRZ: 0.35, bodyY: 0.28, bodyZ: 0.26, ease: 'snap' },
        { t: 0.45, torsoX: 0.24, torsoY: -1.1, armRX: 0.85, armLX: 0.7, bodyY: -0.06, bodyZ: 0.3, ease: 'snap' },
        { t: 0.68, torsoX: 0, torsoY: 0, armRX: -0.7, armLX: -0.62, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
  },
  cannon: {
    ...makeHeavyShared('cannon', -1.5),
    attack: {
      id: 'cannon_attack',
      duration: 0.24,
      keyframes: [
        { t: 0.0, torsoX: -0.02, armRX: -1.5, elbowRX: -0.1, bodyZ: 0, ease: 'linear' },
        { t: 0.06, torsoX: -0.14, armRX: -1.85, elbowRX: -0.2, bodyZ: -0.16, ease: 'snap' },
        { t: 0.14, torsoX: -0.08, armRX: -1.68, bodyZ: -0.08, ease: 'easeOut' },
        { t: 0.24, torsoX: 0, armRX: -1.5, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_q: {
      id: 'cannon_q',
      duration: 0.62,
      keyframes: [
        { t: 0.0, torsoX: 0.12, armRX: -1.55, armLX: -1.1, elbowRX: 0.4, bodyZ: -0.05, ease: 'easeOut' },
        { t: 0.32, torsoX: 0.18, armRX: -1.65, armLX: -1.25, elbowRX: 0.75, bodyZ: -0.08, ease: 'easeIn' },
        { t: 0.37, torsoX: -0.24, armRX: -2.05, armLX: -0.9, elbowRX: 0.1, bodyZ: -0.26, ease: 'snap' },
        { t: 0.62, torsoX: 0, armRX: -1.5, armLX: -0.5, elbowRX: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_e: {
      id: 'cannon_e_barrage',
      duration: 0.56,
      keyframes: [
        { t: 0.0, torsoX: -0.1, armRX: -1.7, armLX: -1.4, bodyY: -0.08, ease: 'easeOut' },
        { t: 0.22, torsoX: -0.2, armRX: -1.95, armLX: -1.6, bodyZ: -0.14, ease: 'snap' },
        { t: 0.56, torsoX: 0, armRX: -1.5, armLX: -0.3, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_r: {
      id: 'cannon_r_orbital',
      duration: 0.76,
      keyframes: [
        { t: 0.0, torsoX: 0.14, bodyY: -0.14, armRX: -1.65, armLX: -1.55, ease: 'easeOut' },
        { t: 0.38, torsoX: -0.32, bodyZ: -0.34, armRX: -2.2, armLX: -1.7, elbowRX: -0.1, ease: 'snap' },
        { t: 0.76, torsoX: 0, bodyY: 0, bodyZ: 0, armRX: -1.5, armLX: -0.3, ease: 'easeOut' },
      ],
    },
  },
  tank: {
    ...makeHeavyShared('tank', -0.45),
    attack: {
      id: 'tank_attack',
      duration: 0.42,
      keyframes: [
        { t: 0.0, torsoX: -0.15, torsoY: 0.45, armRX: -2.25, armLX: -1.0, elbowRX: -0.35, ease: 'easeOut' },
        { t: 0.14, torsoX: -0.22, torsoY: 0.6, armRX: -2.55, armLX: -1.15, bodyY: 0.06, ease: 'easeIn' },
        { t: 0.23, torsoX: 0.28, torsoY: -0.45, armRX: 0.65, armLX: -0.8, bodyY: -0.08, bodyZ: 0.14, ease: 'snap' },
        { t: 0.42, torsoX: 0, torsoY: 0, armRX: -0.45, armLX: -0.9, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_q: {
      id: 'tank_q',
      duration: 0.72,
      keyframes: [
        { t: 0.0, torsoX: -0.16, armRX: -2.4, armLX: -2.0, bodyY: 0.05, ease: 'easeOut' },
        { t: 0.26, torsoX: -0.22, armRX: -2.65, armLX: -2.2, bodyY: 0.12, ease: 'easeIn' },
        { t: 0.36, torsoX: 0.34, armRX: 0.38, armLX: 0.2, bodyY: -0.14, bodyZ: 0.18, ease: 'snap' },
        { t: 0.52, torsoX: 0.26, armRX: 0.3, armLX: 0.15, bodyY: -0.1, ease: 'linear' },
        { t: 0.72, torsoX: 0, armRX: -0.45, armLX: -0.9, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_e: {
      id: 'tank_e_bash',
      duration: 0.52,
      keyframes: [
        { t: 0.0, torsoY: 0.45, armLX: -1.45, elbowLX: -1.1, armRX: -0.5, bodyZ: -0.06, ease: 'easeOut' },
        { t: 0.22, torsoY: -0.55, armLX: -1.65, armLZ: 0.25, bodyZ: 0.26, ease: 'snap' },
        { t: 0.52, torsoY: 0, armLX: -0.9, armLZ: 0, armRX: -0.45, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_r: {
      id: 'tank_r_bastion',
      duration: 0.8,
      keyframes: [
        { t: 0.0, torsoX: -0.2, bodyY: 0.12, armLX: -1.9, armRX: -2.2, ease: 'easeOut' },
        { t: 0.36, torsoX: 0.32, bodyY: -0.2, armLX: 0.1, armRX: 0.4, bodyZ: 0.16, ease: 'snap' },
        { t: 0.8, torsoX: 0, bodyY: 0, armLX: -0.9, armRX: -0.45, bodyZ: 0, ease: 'easeOut' },
      ],
    },
  },
  dash: {
    ...makeAgileShared('dash', -0.5),
    attack: {
      id: 'dash_attack',
      duration: 0.28,
      secondarySwayAmp: 0.04,
      secondarySwayFreq: 26,
      keyframes: [
        { t: 0.0, torsoX: 0.25, torsoY: 0.55, armRX: -1.9, armLX: -0.9, bodyZ: -0.05, ease: 'easeOut' },
        { t: 0.08, torsoX: 0.34, torsoY: -0.7, armRX: 0.75, armRZ: 0.35, bodyZ: 0.26, ease: 'snap' },
        { t: 0.16, torsoX: 0.2, torsoY: -0.45, armLX: 0.65, armLZ: -0.35, bodyZ: 0.2, ease: 'linear' },
        { t: 0.28, torsoX: 0, torsoY: 0, armRX: -0.5, armLX: -0.5, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_q: {
      id: 'dash_q_afterimage',
      duration: 0.38,
      keyframes: [
        { t: 0.0, torsoX: 0.42, armRX: 0.55, armLX: 0.55, bodyY: -0.14, bodyZ: -0.12, ease: 'easeIn' },
        { t: 0.12, torsoX: 0.48, torsoY: -1.0, armRX: -1.2, armRZ: -0.45, bodyZ: 0.42, ease: 'snap' },
        { t: 0.24, torsoX: 0.24, torsoY: 0.65, armLX: -1.1, armLZ: 0.45, bodyZ: 0.22, ease: 'linear' },
        { t: 0.38, torsoX: 0, torsoY: 0, armRX: -0.5, armLX: -0.5, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_e: {
      id: 'dash_e_evade',
      duration: 0.32,
      keyframes: [
        { t: 0.0, torsoZ: -0.35, bodyY: 0.08, ease: 'snap' },
        { t: 0.14, torsoZ: 0.28, bodyZ: -0.25, armRX: -0.9, ease: 'easeOut' },
        { t: 0.32, torsoZ: 0, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_r: {
      id: 'dash_r_mirage',
      duration: 0.6,
      keyframes: [
        { t: 0.0, torsoX: 0.4, armLX: -1.6, armRX: -1.6, bodyY: 0.2, ease: 'easeOut' },
        { t: 0.2, torsoY: 1.25, armRX: 0.8, armLX: -0.8, bodyZ: 0.38, ease: 'snap' },
        { t: 0.4, torsoY: -1.25, armRX: -0.8, armLX: 0.8, bodyZ: 0.38, ease: 'snap' },
        { t: 0.6, torsoX: 0, torsoY: 0, armRX: -0.5, armLX: -0.5, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    parry: {
      id: 'dash_parry',
      duration: 0.3,
      keyframes: [
        { t: 0.0, torsoY: -0.45, armRX: -1.4, armLX: -1.3, elbowRX: -0.6, ease: 'snap' },
        { t: 0.16, torsoY: -0.35, armRX: -1.2, armLX: -1.2, ease: 'easeOut' },
        { t: 0.3, torsoY: 0, armRX: -0.5, armLX: -0.5, ease: 'easeOut' },
      ],
    },
  },
  falcon: {
    ...makeAgileShared('falcon', -1.45),
    attack: {
      id: 'falcon_attack_rail',
      duration: 0.32,
      keyframes: [
        { t: 0.0, torsoX: -0.05, armRX: -1.52, armLX: -1.25, bodyY: 0.04, ease: 'easeOut' },
        { t: 0.1, torsoX: -0.1, armRX: -1.62, armLX: -1.3, bodyZ: -0.06, ease: 'easeIn' },
        { t: 0.15, torsoX: -0.22, armRX: -1.9, armLX: -1.1, bodyZ: -0.2, ease: 'snap' },
        { t: 0.32, torsoX: 0, armRX: -1.45, armLX: -0.8, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_q: {
      id: 'falcon_q_snipe_brace',
      duration: 0.56,
      keyframes: [
        { t: 0.0, torsoX: 0.1, torsoY: -0.35, armRX: -1.55, armLX: -1.4, bodyY: 0.18, ease: 'easeOut' },
        { t: 0.28, torsoX: 0.12, torsoY: -0.4, armRX: -1.6, armLX: -1.45, bodyY: 0.22, ease: 'easeIn' },
        { t: 0.34, torsoX: -0.28, torsoY: -0.2, armRX: -2.05, armLX: -1.2, bodyZ: -0.28, ease: 'snap' },
        { t: 0.56, torsoX: 0, torsoY: 0, armRX: -1.45, armLX: -0.8, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_e: {
      id: 'falcon_e_backstep',
      duration: 0.42,
      keyframes: [
        { t: 0.0, torsoX: 0.18, bodyY: 0.14, armRX: -1.5, armLX: -1.2, ease: 'snap' },
        { t: 0.18, torsoX: -0.14, bodyY: 0.22, bodyZ: -0.28, armRX: -1.85, ease: 'easeOut' },
        { t: 0.42, torsoX: 0, bodyY: 0, bodyZ: 0, armRX: -1.45, ease: 'easeOut' },
      ],
    },
    skill_r: {
      id: 'falcon_r_pierce',
      duration: 0.65,
      keyframes: [
        { t: 0.0, bodyY: 0.28, torsoX: -0.18, armRX: -1.65, armLX: -1.65, ease: 'easeOut' },
        { t: 0.32, bodyY: 0.34, torsoX: -0.24, armRX: -1.75, armLX: -1.75, ease: 'easeIn' },
        { t: 0.4, bodyY: 0.3, torsoX: -0.34, armRX: -2.15, bodyZ: -0.32, ease: 'snap' },
        { t: 0.65, bodyY: 0, torsoX: 0, armRX: -1.45, armLX: -0.8, bodyZ: 0, ease: 'easeOut' },
      ],
    },
  },
  anvil: {
    ...makeHeavyShared('anvil', -0.5),
    attack: {
      id: 'anvil_attack_forge',
      duration: 0.46,
      keyframes: [
        { t: 0.0, torsoX: -0.2, torsoY: 0.55, armRX: -2.4, armLX: -1.6, bodyY: 0.05, ease: 'easeOut' },
        { t: 0.16, torsoX: -0.3, torsoY: 0.72, armRX: -2.75, armLX: -1.9, bodyY: 0.12, ease: 'easeIn' },
        { t: 0.26, torsoX: 0.36, torsoY: -0.55, armRX: 0.7, armLX: 0.45, bodyY: -0.12, bodyZ: 0.18, ease: 'snap' },
        { t: 0.46, torsoX: 0, torsoY: 0, armRX: -0.5, armLX: -0.85, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_q: {
      id: 'anvil_q_overheat_slam',
      duration: 0.74,
      secondarySwayAmp: 0.02,
      secondarySwayFreq: 16,
      keyframes: [
        { t: 0.0, torsoX: -0.25, armRX: -2.5, armLX: -2.5, bodyY: 0.16, ease: 'easeOut' },
        { t: 0.3, torsoX: -0.35, armRX: -2.85, armLX: -2.85, bodyY: 0.28, ease: 'easeIn' },
        { t: 0.4, torsoX: 0.44, armRX: 0.52, armLX: 0.52, bodyY: -0.2, bodyZ: 0.24, ease: 'snap' },
        { t: 0.56, torsoX: 0.36, armRX: 0.4, armLX: 0.4, bodyY: -0.14, ease: 'linear' },
        { t: 0.74, torsoX: 0, armRX: -0.5, armLX: -0.85, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_e: {
      id: 'anvil_e_uppercut',
      duration: 0.54,
      keyframes: [
        { t: 0.0, torsoX: 0.25, bodyY: -0.14, armLX: 0.3, armRX: 0.4, ease: 'easeIn' },
        { t: 0.22, torsoX: -0.32, bodyY: 0.24, armRX: -2.7, armLX: -1.4, bodyZ: 0.22, ease: 'snap' },
        { t: 0.54, torsoX: 0, bodyY: 0, armRX: -0.5, armLX: -0.85, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_r: {
      id: 'anvil_r_meteor_hammer',
      duration: 0.82,
      keyframes: [
        { t: 0.0, torsoX: -0.28, armRX: -2.7, armLX: -2.5, bodyY: 0.24, ease: 'easeOut' },
        { t: 0.42, torsoX: 0.48, armRX: 0.65, armLX: 0.55, bodyY: -0.24, bodyZ: 0.28, ease: 'snap' },
        { t: 0.82, torsoX: 0, armRX: -0.5, armLX: -0.85, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    staggered: {
      id: 'anvil_overheat_vent',
      duration: 1.1,
      keyframes: [
        { t: 0.0, torsoX: 0.25, armRX: 0.3, armLX: 0.3, bodyY: -0.16, ease: 'snap' },
        { t: 0.65, torsoX: 0.32, armRX: 0.35, armLX: 0.35, bodyY: -0.2, ease: 'linear' },
        { t: 1.1, torsoX: 0, armRX: -0.5, armLX: -0.85, bodyY: 0, ease: 'easeOut' },
      ],
    },
  },
  wolf: {
    ...makeAgileShared('wolf', -0.75),
    attack: {
      id: 'wolf_attack_claw',
      duration: 0.3,
      secondarySwayAmp: 0.035,
      secondarySwayFreq: 24,
      keyframes: [
        { t: 0.0, torsoX: 0.32, torsoY: 0.6, armRX: -1.9, armRZ: -0.45, armLX: -1.4, bodyY: -0.1, ease: 'easeOut' },
        { t: 0.1, torsoX: 0.42, torsoY: -0.75, armRX: 0.9, armRZ: 0.35, armLX: -0.2, bodyY: -0.06, bodyZ: 0.22, ease: 'snap' },
        { t: 0.19, torsoX: 0.38, torsoY: 0.7, armRX: -0.4, armLX: 0.9, armLZ: -0.35, bodyZ: 0.28, ease: 'snap' },
        { t: 0.3, torsoX: 0.12, torsoY: 0, armRX: -0.75, armLX: -0.75, bodyY: -0.04, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_q: {
      id: 'wolf_q_pounce',
      duration: 0.52,
      keyframes: [
        { t: 0.0, torsoX: 0.48, armRX: 0.4, armLX: 0.4, bodyY: -0.24, bodyZ: -0.14, ease: 'easeIn' },
        { t: 0.18, torsoX: 0.22, armRX: -2.2, armLX: -2.2, bodyY: 0.34, bodyZ: 0.35, ease: 'snap' },
        { t: 0.32, torsoX: 0.44, armRX: 0.95, armLX: 0.95, bodyY: -0.12, bodyZ: 0.42, ease: 'snap' },
        { t: 0.52, torsoX: 0.12, armRX: -0.75, armLX: -0.75, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_e: {
      id: 'wolf_e_cross_rend',
      duration: 0.42,
      keyframes: [
        { t: 0.0, torsoX: 0.36, armRX: -1.7, armRZ: 0.6, armLX: -1.7, armLZ: -0.6, ease: 'easeOut' },
        { t: 0.16, torsoX: 0.46, armRX: 0.85, armRZ: -0.4, armLX: 0.85, armLZ: 0.4, bodyZ: 0.28, ease: 'snap' },
        { t: 0.42, torsoX: 0.12, armRX: -0.75, armRZ: 0, armLX: -0.75, armLZ: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    skill_r: {
      id: 'wolf_r_feral_frenzy',
      duration: 0.66,
      secondarySwayAmp: 0.045,
      secondarySwayFreq: 30,
      keyframes: [
        { t: 0.0, torsoX: 0.5, bodyY: -0.22, armRX: 0.5, armLX: 0.5, ease: 'easeIn' },
        { t: 0.18, torsoX: 0.35, torsoY: -0.9, armRX: 0.95, armLX: -1.4, bodyY: 0.18, bodyZ: 0.36, ease: 'snap' },
        { t: 0.38, torsoX: 0.38, torsoY: 0.95, armRX: -1.4, armLX: 0.95, bodyY: 0.12, bodyZ: 0.4, ease: 'snap' },
        { t: 0.66, torsoX: 0.12, torsoY: 0, armRX: -0.75, armLX: -0.75, bodyY: 0, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    parry: {
      id: 'wolf_parry_cross',
      duration: 0.32,
      keyframes: [
        { t: 0.0, torsoX: -0.12, armRX: -1.6, armRZ: 0.5, armLX: -1.6, armLZ: -0.5, ease: 'snap' },
        { t: 0.18, torsoX: -0.08, armRX: -1.45, armLX: -1.45, ease: 'easeOut' },
        { t: 0.32, torsoX: 0.12, armRX: -0.75, armRZ: 0, armLX: -0.75, armLZ: 0, ease: 'easeOut' },
      ],
    },
  },
  zhenyue: {
    ...makeHeavyShared('zhenyue', -0.45),
    parry: {
      id: 'zhenyue_parry',
      duration: 0.55,
      keyframes: [
        { t: 0.0, torsoX: -0.28, torsoY: 0.4, armRX: -1.8, armRZ: -0.5, armLX: -1.4, bodyZ: -0.18, ease: 'snap' },
        { t: 0.22, torsoX: -0.35, torsoY: 0.5, armRX: -1.9, armRZ: -0.6, bodyZ: -0.22, ease: 'easeOut' },
        { t: 0.55, torsoX: 0, torsoY: 0, armRX: -0.45, armRZ: 0, armLX: -0.9, bodyZ: 0, ease: 'easeOut' },
      ],
    },
    staggered: {
      id: 'zhenyue_staggered',
      duration: 3.5,
      secondarySwayAmp: 0.025,
      secondarySwayFreq: 6,
      keyframes: [
        { t: 0.0, torsoX: 0.36, armRX: 0.45, armLX: 0.35, bodyY: -0.26, ease: 'snap' },
        { t: 0.4, torsoX: 0.44, armRX: 0.5, armLX: 0.42, bodyY: -0.32, ease: 'easeOut' },
        { t: 3.1, torsoX: 0.42, armRX: 0.48, armLX: 0.4, bodyY: -0.3, ease: 'linear' },
        { t: 3.5, torsoX: 0, armRX: -0.45, armLX: -0.9, bodyY: 0, ease: 'easeOut' },
      ],
    },
  },
};

export function findM2PoseTrack(mechId: string, clip: M2PoseClipKey): PoseTrack | null {
  return M2_POSE_TRACKS[mechId]?.[clip] ?? null;
}

export function getMechPoseTrack(mechId: string, clip: M2PoseClipKey): PoseTrack | null {
  return M2_POSE_TRACKS[mechId]?.[clip] ?? null;
}
