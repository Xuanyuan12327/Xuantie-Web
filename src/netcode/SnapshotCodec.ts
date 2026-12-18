/**
 * SnapshotCodec：从 battle.ts 剥离的联机快照类型定义与编码/还原函数（S05）。
 * S07 将在此模块进一步扩展紧凑定点数组编码。
 */
import type { BattleResult, Fighter, FighterState, GameEvent, SupplyKind } from '../battle';

export const SNAP_STATE_LIST: FighterState[] = ['idle', 'attack', 'skill', 'dash', 'hurt', 'dead'];
export const SNAP_OBJ_STATES: ('idle' | 'warn' | 'active' | 'captured')[] = ['idle', 'warn', 'active', 'captured'];
export const SNAP_SUPPLY_STATES: ('idle' | 'falling' | 'ready')[] = ['idle', 'falling', 'ready'];
export const SNAP_SUPPLY_KINDS: SupplyKind[] = ['heal', 'charge', 'fury'];

export interface FighterSnap {
  x: number; z: number; yaw: number; hp: number; en: number;
  st: number; stT: number; aT: number; cs: number; cT: number; cst: number;
  sk: number[]; dcd: number; inv: number; sT: number; sM: number; fl: number;
  dr: number; sp: number; ft: number; al: number; dt: number; g: number; gb: number; dl: number; tk: number;
  y: number; vy: number; gr: number; gi: number; jc: number; adc: number; lt: number; ah: number;
  pr: number; ff: number; ad: number; hov: number; cm: number;
  od: number; odt: number; odu: number; bu: number; pt: number; pc: number; gcd: number; am: number;
  bc: number; pa: number; bl: number; gbk: number; aih: number; ek: number;
  dvU?: number; dvH?: number; dvT?: number; dvG?: number; dvB?: number; sa?: number; ab?: number;
  aax?: number; aaz?: number; aas?: number;
  hst?: number; hun?: number; ht?: number; mst?: number; mby?: number; hstk?: number;
  amC?: number; ohT?: number; fyT?: number;
  // M1 multi-actor optional metadata
  id?: number; tm?: number; rl?: string;
}

export interface ProjSnap {
  id: number; o: number; kind: 'bolt' | 'rail' | 'bomb';
  x: number; y: number; z: number; vx: number; vy: number; vz: number; gv: number; c: number; r: number;
  t: number; dur: number; sx: number; sz: number; tx: number; tz: number; y0: number; ty: number;
}

export interface AoeSnap {
  id: number; o: number; x: number; z: number; r: number; delay: number; t: number; c: number;
}

export interface Snapshot {
  tm: number; tl: number; over: number; winner: number; reason: string;
  fs: FighterSnap[];
  ps: ProjSnap[];
  as: AoeSnap[];
  ob: number[];
  ev: GameEvent[];
  rd: number; ws: [number, number]; mo: number; bo: number; re: number;
  sd?: number;
  oc?: number[];
  cc?: number;
  sup?: number[];
  res?: BattleResult;
}

export function encodeFighterSnap(f: Fighter): FighterSnap {
  return {
    id: f.id, tm: f.team, rl: f.role,
    x: +f.x.toFixed(3), z: +f.z.toFixed(3), yaw: +f.yaw.toFixed(3),
    hp: Math.round(f.hp), en: Math.round(f.energy),
    st: SNAP_STATE_LIST.indexOf(f.state), stT: +f.stateT.toFixed(3),
    aT: +f.attackT.toFixed(3), cs: f.castSkill, cT: +f.castT.toFixed(3), cst: f.castStage,
    sk: f.skills.map((s) => +s.toFixed(2)),
    dcd: +f.dashCd.toFixed(2), inv: +f.invuln.toFixed(2),
    sT: +f.slowT.toFixed(2), sM: +f.slowMul.toFixed(2), fl: +f.hitFlash.toFixed(2),
    dr: +f.drT.toFixed(2), sp: +f.speedT.toFixed(2), ft: +f.fortT.toFixed(2),
    al: f.alive ? 1 : 0, dt: +f.deadT.toFixed(2), g: f.guard ? 1 : 0, gb: +f.guardBreakT.toFixed(2),
    dl: Math.round(f.dealt), tk: Math.round(f.taken),
    y: +f.y.toFixed(2), vy: +f.vy.toFixed(1), gr: f.grounded ? 1 : 0, gi: f.groundId,
    jc: f.jumpCount, adc: f.airDashCount, lt: +f.landingT.toFixed(2), ah: +f.airHitstun.toFixed(2),
    pr: Math.round(f.prop), ff: f.fastFall ? 1 : 0, ad: f.airDash ? 1 : 0, hov: f.hovering ? 1 : 0, cm: f.comboHits,
    od: Math.round(f.od), odt: +f.odT.toFixed(2), odu: f.odUsed ? 1 : 0, bu: f.burstUsed ? 1 : 0,
    pt: +f.parryT.toFixed(2), pc: +f.parryCounterT.toFixed(2), gcd: +f.grabCd.toFixed(2), am: f.attackMove,
    bc: f.bestCombo, pa: f.parries, bl: f.blocks, gbk: f.guardBreaks, aih: f.airHits, ek: f.envKills,
    dvU: f.diveUsed ? 1 : 0, dvH: f.diveHit ? 1 : 0, dvT: +f.diveStartT.toFixed(3), dvG: f.diveTargetId,
    dvB: +f.diveBuf.toFixed(2), sa: +f.slamArmor.toFixed(2), ab: f.actionBlocked ? 1 : 0,
    aax: +f.atkAimX.toFixed(2), aaz: +f.atkAimZ.toFixed(2), aas: f.atkAssist ? 1 : 0,
    hst: +f.hasteT.toFixed(2), hun: +f.huntT.toFixed(2), ht: Math.round(f.heat),
    mst: f.markSt, mby: f.markBy, hstk: f.huntSt,
    amC: +f.ammo.toFixed(2), ohT: +f.overheatT.toFixed(2), fyT: +f.furyT.toFixed(2),
  };
}

export function applyFighterSnap(
  f: Fighter,
  d: FighterSnap,
  forceSnap: boolean,
  onLandingImpact: (x: number, y: number, z: number, color: number) => void,
): void {
  f.netX = d.x; f.netZ = d.z; f.netY = d.y; f.netYaw = d.yaw;
  if (forceSnap || Math.abs(f.x - d.x) > 3 || Math.abs(f.z - d.z) > 3 || Math.abs(f.y - d.y) > 2.5) {
    f.x = d.x; f.z = d.z; f.y = d.y; f.yaw = d.yaw;
  }
  if (f.hp !== d.hp) f.hitFlash = Math.max(f.hitFlash, 0.9);
  f.hp = d.hp; f.energy = d.en;
  const prevLanding = f.landingT;
  f.state = SNAP_STATE_LIST[d.st] ?? 'idle';
  f.stateT = d.stT; f.attackT = d.aT; f.castSkill = d.cs; f.castT = d.cT; f.castStage = d.cst;
  f.skills[0] = d.sk[0] ?? 0; f.skills[1] = d.sk[1] ?? 0; f.skills[2] = d.sk[2] ?? 0;
  f.dashCd = d.dcd; f.invuln = d.inv;
  f.slowT = d.sT; f.slowMul = d.sM;
  f.drT = d.dr; f.speedT = d.sp; f.fortT = d.ft;
  f.alive = d.al === 1; f.deadT = d.dt;
  f.guard = d.g === 1; f.guardBreakT = d.gb;
  f.dealt = d.dl; f.taken = d.tk;
  f.radius = f.def.radius;
  f.vy = d.vy; f.grounded = d.gr === 1; f.groundId = d.gi;
  f.jumpCount = d.jc; f.airDashCount = d.adc;
  if (prevLanding <= 0.01 && d.lt > 0.02) onLandingImpact(f.x, d.y, f.z, f.def.accent);
  f.landingT = d.lt; f.airHitstun = d.ah; f.prop = d.pr;
  f.fastFall = d.ff === 1; f.airDash = d.ad === 1; f.hovering = d.hov === 1;
  f.comboHits = d.cm;
  f.od = d.od; f.odT = d.odt; f.odUsed = d.odu === 1; f.burstUsed = d.bu === 1;
  f.parryT = d.pt; f.parryCounterT = d.pc; f.grabCd = d.gcd; f.attackMove = d.am;
  f.bestCombo = d.bc; f.parries = d.pa; f.blocks = d.bl; f.guardBreaks = d.gbk; f.airHits = d.aih; f.envKills = d.ek ?? 0;
  f.diveUsed = d.dvU === 1; f.diveHit = d.dvH === 1; f.diveStartT = d.dvT ?? 0; f.diveTargetId = d.dvG ?? -1;
  f.diveBuf = d.dvB ?? 0; f.slamArmor = d.sa ?? 0; f.actionBlocked = d.ab === 1;
  f.atkAimX = d.aax ?? d.x; f.atkAimZ = d.aaz ?? d.z; f.atkAssist = d.aas === 1;
  f.hasteT = d.hst ?? 0; f.huntT = d.hun ?? 0; f.heat = d.ht ?? 0;
  f.markSt = d.mst ?? 0; f.markBy = d.mby ?? -1; f.huntSt = d.hstk ?? 0;
  if (d.amC !== undefined) f.ammo = d.amC;
  if (d.ohT !== undefined) f.overheatT = d.ohT;
  if (d.fyT !== undefined) f.furyT = d.fyT;
}

// ---- S07 compact fixed-point tuple snapshot (< 4KB for 6 actors + 20 projectiles) ----

const COMPACT_ROLES = ['player', 'ally', 'minion', 'boss'] as const;
const COMPACT_PROJ_KINDS: ProjSnap['kind'][] = ['bolt', 'rail', 'bomb'];

/** [id, tm, rlIdx, x*100, y*100, z*100, yaw*100, hp, en, st, stT*100, al, g, vy*10, gr, sk0*10, sk1*10, sk2*10, dcd*10, inv*10, od, pr] */
export type CompactFighterTuple = [
  number, number, number, number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number, number, number, number, number,
];

/** [id, o, kindIdx, x*100, y*100, z*100, vx*10, vy*10, vz*10, gv*10, c, r*100, t*100, dur*100] */
export type CompactProjTuple = [
  number, number, number, number, number, number, number, number, number, number, number, number, number, number,
];

/** [id, o, x*100, z*100, r*100, delay*100, t*100, c] */
export type CompactAoeTuple = [number, number, number, number, number, number, number, number];

export interface CompactSnapshot {
  v: 4;
  tm: number;
  tl: number;
  over: number;
  winner: number;
  reason: string;
  rd: number;
  ws: [number, number];
  mo: number;
  bo: number;
  re: number;
  fs: CompactFighterTuple[];
  ps: CompactProjTuple[];
  as: CompactAoeTuple[];
  ob: number[];
  ev: GameEvent[];
  sd?: number;
  oc?: number[];
  cc?: number;
  sup?: number[];
  res?: BattleResult;
}

export function encodeCompactSnapshot(s: Snapshot): CompactSnapshot {
  const fs: CompactFighterTuple[] = s.fs.map((f, idx) => [
    f.id ?? idx + 1,
    f.tm ?? (idx === 0 ? 0 : 1),
    Math.max(0, COMPACT_ROLES.indexOf((f.rl as typeof COMPACT_ROLES[number]) ?? 'player')),
    Math.round(f.x * 100),
    Math.round(f.y * 100),
    Math.round(f.z * 100),
    Math.round(f.yaw * 100),
    Math.round(f.hp),
    Math.round(f.en),
    f.st,
    Math.round(f.stT * 100),
    f.al,
    f.g,
    Math.round(f.vy * 10),
    f.gr,
    Math.round((f.sk[0] ?? 0) * 10),
    Math.round((f.sk[1] ?? 0) * 10),
    Math.round((f.sk[2] ?? 0) * 10),
    Math.round(f.dcd * 10),
    Math.round(f.inv * 10),
    Math.round(f.od),
    Math.round(f.pr),
  ]);
  const ps: CompactProjTuple[] = s.ps.map((p) => [
    p.id,
    p.o,
    Math.max(0, COMPACT_PROJ_KINDS.indexOf(p.kind)),
    Math.round(p.x * 100),
    Math.round(p.y * 100),
    Math.round(p.z * 100),
    Math.round(p.vx * 10),
    Math.round(p.vy * 10),
    Math.round(p.vz * 10),
    Math.round(p.gv * 10),
    p.c,
    Math.round(p.r * 100),
    Math.round(p.t * 100),
    Math.round(p.dur * 100),
  ]);
  const as: CompactAoeTuple[] = s.as.map((a) => [
    a.id,
    a.o,
    Math.round(a.x * 100),
    Math.round(a.z * 100),
    Math.round(a.r * 100),
    Math.round(a.delay * 100),
    Math.round(a.t * 100),
    a.c,
  ]);
  return {
    v: 4,
    tm: Math.round(s.tm * 100),
    tl: Math.round(s.tl * 100),
    over: s.over,
    winner: s.winner,
    reason: s.reason,
    rd: s.rd,
    ws: s.ws,
    mo: s.mo,
    bo: s.bo,
    re: s.re,
    fs,
    ps,
    as,
    ob: s.ob,
    ev: s.ev,
    ...(s.sd !== undefined ? { sd: Math.round(s.sd * 100) } : {}),
    ...(s.oc !== undefined ? { oc: s.oc } : {}),
    ...(s.cc !== undefined ? { cc: s.cc } : {}),
    ...(s.sup !== undefined ? { sup: s.sup } : {}),
    ...(s.res !== undefined ? { res: s.res } : {}),
  };
}

export function decodeCompactSnapshot(c: CompactSnapshot): Snapshot {
  const fs: FighterSnap[] = c.fs.map((t) => ({
    id: t[0],
    tm: t[1],
    rl: COMPACT_ROLES[t[2]] ?? 'player',
    x: t[3] / 100,
    y: t[4] / 100,
    z: t[5] / 100,
    yaw: t[6] / 100,
    hp: t[7],
    en: t[8],
    st: t[9],
    stT: t[10] / 100,
    aT: 0, cs: -1, cT: 0, cst: 0,
    sk: [t[15] / 10, t[16] / 10, t[17] / 10],
    dcd: t[18] / 10,
    inv: t[19] / 10,
    sT: 0, sM: 1, fl: 0, dr: 0, sp: 0, ft: 0,
    al: t[11],
    dt: 0,
    g: t[12],
    gb: 0, dl: 0, tk: 0,
    vy: t[13] / 10,
    gr: t[14],
    gi: -1, jc: 0, adc: 0, lt: 0, ah: 0,
    pr: t[21],
    ff: 0, ad: 0, hov: 0, cm: 0,
    od: t[20],
    odt: 0, odu: 0, bu: 0, pt: 0, pc: 0, gcd: 0, am: 0,
    bc: 0, pa: 0, bl: 0, gbk: 0, aih: 0, ek: 0,
  }));
  const ps: ProjSnap[] = c.ps.map((p) => ({
    id: p[0],
    o: p[1],
    kind: COMPACT_PROJ_KINDS[p[2]] ?? 'bolt',
    x: p[3] / 100,
    y: p[4] / 100,
    z: p[5] / 100,
    vx: p[6] / 10,
    vy: p[7] / 10,
    vz: p[8] / 10,
    gv: p[9] / 10,
    c: p[10],
    r: p[11] / 100,
    t: p[12] / 100,
    dur: p[13] / 100,
    sx: p[3] / 100,
    sz: p[5] / 100,
    tx: p[3] / 100,
    tz: p[5] / 100,
    y0: p[4] / 100,
    ty: p[4] / 100,
  }));
  const as: AoeSnap[] = c.as.map((a) => ({
    id: a[0],
    o: a[1],
    x: a[2] / 100,
    z: a[3] / 100,
    r: a[4] / 100,
    delay: a[5] / 100,
    t: a[6] / 100,
    c: a[7],
  }));
  return {
    tm: c.tm / 100,
    tl: c.tl / 100,
    over: c.over,
    winner: c.winner,
    reason: c.reason,
    fs,
    ps,
    as,
    ob: c.ob,
    ev: c.ev,
    rd: c.rd,
    ws: c.ws,
    mo: c.mo,
    bo: c.bo,
    re: c.re,
    ...(c.sd !== undefined ? { sd: c.sd / 100 } : {}),
    ...(c.oc !== undefined ? { oc: c.oc } : {}),
    ...(c.cc !== undefined ? { cc: c.cc } : {}),
    ...(c.sup !== undefined ? { sup: c.sup } : {}),
    ...(c.res !== undefined ? { res: c.res } : {}),
  };
}
