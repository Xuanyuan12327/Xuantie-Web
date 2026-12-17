import type { InputState } from './input';
import type { Snapshot } from './battle';
import {
  encodeEnvelope, freshNetStats, helloCompatible, makeHello, parseEnvelope, sanitizeInput,
  validHello, validSignalId, validateSnapshot, validateStartControl,
  type HelloPayload, type NetEnvelope, type NetHandshakeState, type NetMsgType, type NetStats, type StartControl,
} from './netcode/protocol';
import { NET_PROTOCOL_VERSION } from './sim/Version';

export type NetRole = 'host' | 'join';
export type NetStatusKind = 'ok' | 'err' | null;

export interface NetHandlers {
  onInput(inp: InputState): void;
  onSnapshot(snap: Snapshot): void;
  onStatus(text: string, kind: NetStatusKind): void;
  onOpen(role: NetRole): void;
  onClose(): void;
  onPing(ms: number, extra?: { jitter: number }): void;
  onControl?(msg: { t: string; [k: string]: unknown }): void;
}

/** Quick tactical callouts sent over the control channel (G opens the wheel during online battles). */
export interface SignalDef { id: string; label: string; desc: string; key: string }
export const SIGNALS: SignalDef[] = [
  { id: 'push', label: '进攻核心', desc: '一起争夺中立核心', key: '1' },
  { id: 'retreat', label: '撤退重整', desc: '拉开距离，回复状态', key: '2' },
  { id: 'focus', label: '集火目标', desc: '集中火力压制对手', key: '3' },
  { id: 'hazard', label: '注意机关', desc: '留意场地机关与掩体', key: '4' },
  { id: 'help', label: '请求支援', desc: '我被压制，需要帮助', key: '5' },
];
const SIGNAL_IDS = SIGNALS.map(s => s.id);

export function signalLabel(id: string): string {
  const s = SIGNALS.find(x => x.id === id);
  return s ? s.label : id;
}

/**
 * 默认 STUN 列表（国内可达性见 ONLINE_PLAY_DEPLOY_PLAN.md §4.5，上线前需实测）。
 * 可用构建期环境变量 `VITE_STUN_URLS`（逗号分隔）整体覆盖。
 */
export const DEFAULT_STUN_URLS: readonly string[] = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun.miwifi.com:3478',
  'stun:stun.qq.com:3478',
];

export type IceEnvRecord = Record<string, string | undefined>;

function readIceEnv(): IceEnvRecord {
  try {
    const meta = import.meta as unknown as { env?: IceEnvRecord };
    return meta.env ?? {};
  } catch {
    return {};
  }
}

function splitUrls(raw: string | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const u = part.trim();
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}

/**
 * 构建 RTCPeerConnection 的 iceServers（纯函数，可注入 env 便于单测；调用时才读取 env）。
 * - STUN：`VITE_STUN_URLS` 逗号分隔，未设置用 `DEFAULT_STUN_URLS`。
 * - TURN：`VITE_TURN_URL`（可多条逗号分隔）+ `VITE_TURN_USER` + `VITE_TURN_CRED`
 *   三者齐备才注入（不硬编码密钥，不写 credentialType 以保持通用）。
 */
export function buildIceServers(env: IceEnvRecord = readIceEnv()): RTCIceServer[] {
  const servers: RTCIceServer[] = [];
  const customStun = splitUrls(env.VITE_STUN_URLS);
  const stuns = customStun.length ? customStun : [...DEFAULT_STUN_URLS];
  for (const urls of stuns) servers.push({ urls });
  const turnUrls = splitUrls(env.VITE_TURN_URL);
  const username = String(env.VITE_TURN_USER ?? '').trim();
  const credential = String(env.VITE_TURN_CRED ?? '').trim();
  if (turnUrls.length && username && credential) {
    for (const urls of turnUrls) servers.push({ urls, username, credential });
  }
  return servers;
}

const SIGNAL_VERSION = NET_PROTOCOL_VERSION;

function b64enc(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64dec(b: string): string {
  const clean = b.replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

interface SignalPayload {
  v: number;
  t: 'offer' | 'answer';
  sdp: string;
}

function encodeSignal(p: SignalPayload): string {
  return (p.t === 'offer' ? 'VSO2.' : 'VSA2.') + b64enc(JSON.stringify(p));
}

function decodeSignal(code: string): SignalPayload {
  const raw = code.trim();
  const dot = raw.indexOf('.');
  if (dot < 0) throw new Error('无效的邀请码/应答码');
  const prefix = raw.slice(0, dot);
  if (prefix !== 'VSO2' && prefix !== 'VSA2') {
    throw new Error('邀请码/应答码版本过旧，请双方都刷新到最新版本后重新生成');
  }
  const payload = JSON.parse(b64dec(raw.slice(dot + 1))) as SignalPayload;
  if (!payload || !payload.sdp || (payload.t !== 'offer' && payload.t !== 'answer')) {
    throw new Error('无效的邀请码/应答码');
  }
  if (payload.v !== SIGNAL_VERSION) {
    throw new Error(`邀请码协议版本不匹配（v${payload.v} ≠ v${SIGNAL_VERSION}），请双方都刷新到最新版本`);
  }
  return payload;
}

export class NetSession {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private role: NetRole = 'host';
  private pingTimer: number | null = null;
  private handshakeTimer: number | null = null;
  private closedByUser = false;
  private pingSamples: number[] = [];
  private txSeq = 0;
  private lastSentInputSeq = 0;
  private lastSentSnapSeq = 0;
  private peer: HelloPayload | null = null;
  private handshake: NetHandshakeState = 'pending';
  private stats: NetStats = freshNetStats();

  constructor(private handlers: NetHandlers) {}

  get connected(): boolean {
    return !!this.dc && this.dc.readyState === 'open';
  }

  /** Data channel open AND protocol handshake completed. */
  get ready(): boolean {
    return this.connected && this.handshake === 'ok';
  }

  get handshakeState(): NetHandshakeState {
    return this.handshake;
  }

  getStats(): NetStats {
    const s = { ...this.stats };
    s.handshake = this.handshake;
    s.peerVersion = this.peer?.v ?? null;
    s.peerBuild = this.peer?.build ?? null;
    s.inputSeq = this.role === 'join' ? this.lastSentInputSeq : s.inputSeq;
    s.snapSeq = this.role === 'host' ? this.lastSentSnapSeq : s.snapSeq;
    return s;
  }

  private newPeer(role: NetRole): RTCPeerConnection {
    this.teardown();
    this.closedByUser = false;
    this.role = role;
    this.pingSamples = [];
    this.txSeq = 0;
    this.lastSentInputSeq = 0;
    this.lastSentSnapSeq = 0;
    this.peer = null;
    this.handshake = 'pending';
    this.stats = freshNetStats();
    const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
    this.pc = pc;
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed') {
        this.handlers.onStatus('连接失败：双方网络可能无法直连，请更换网络重试（或配置 TURN 中继）', 'err');
      } else if (st === 'disconnected') {
        this.handlers.onStatus('连接中断，正在尝试恢复…', 'err');
      } else if (st === 'connected') {
        if (!this.connected) this.handlers.onStatus('网络已连接，等待数据通道…', null);
      } else if (st === 'closed') {
        this.handlers.onStatus('连接已关闭', null);
      }
    };
    return pc;
  }

  private waitIce(pc: RTCPeerConnection, timeoutMs = 3500): Promise<void> {
    return new Promise<void>((resolve) => {
      if (pc.iceGatheringState === 'complete') { resolve(); return; }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        pc.removeEventListener('icegatheringstatechange', onChange);
        window.clearTimeout(timer);
        resolve();
      };
      const onChange = () => { if (pc.iceGatheringState === 'complete') finish(); };
      pc.addEventListener('icegatheringstatechange', onChange);
      const timer = window.setTimeout(finish, timeoutMs);
    });
  }

  private setupChannel(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.onopen = () => {
      this.handshake = 'pending';
      // Both peers announce protocol version; onOpen fires only after the handshake succeeds.
      this.rawSend('hello', makeHello());
      this.handshakeTimer = window.setTimeout(() => {
        this.handshakeTimer = null;
        if (this.handshake !== 'ok') this.failHandshake('联机握手超时：对方未响应协议协商');
      }, 4000);
    };
    dc.onclose = () => {
      this.stopPing();
      this.clearHandshakeTimer();
      if (!this.closedByUser) this.handlers.onClose();
    };
    dc.onerror = () => {
      if (!this.closedByUser) this.handlers.onStatus('数据通道错误', 'err');
    };
    dc.onmessage = (ev) => {
      const parsed = parseEnvelope(typeof ev.data === 'string' ? ev.data : String(ev.data));
      if (!parsed.ok) {
        if (parsed.error === 'oversize') this.stats.dropOversize++;
        else this.stats.dropInvalid++;
        return;
      }
      const msg = parsed.msg;
      this.stats.rxMsgs++;
      this.stats.rxBytes += typeof ev.data === 'string' ? ev.data.length : 0;
      if (msg.v !== NET_PROTOCOL_VERSION) {
        if (msg.t === 'hello') {
          const bad = { v: msg.v, build: '' };
          const reason = helloCompatible({ v: bad.v, build: 'unknown' }).reason;
          this.rawSend('hello-err', { reason }, undefined, msg.v);
          this.failHandshake(reason ?? '联机协议版本不匹配');
        } else {
          this.stats.protoErrors++;
        }
        return;
      }
      switch (msg.t) {
        case 'hello': this.handleHello(msg); return;
        case 'hello-ok': return;
        case 'hello-err': {
          const reason = typeof (msg.d as { reason?: unknown } | undefined)?.reason === 'string'
            ? String((msg.d as { reason: string }).reason)
            : '联机协议版本不匹配，无法联机';
          this.failHandshake(reason);
          return;
        }
        case 'ping': {
          const ts = (msg.d as { ts?: unknown } | undefined)?.ts;
          this.rawSend('pong', { ts: typeof ts === 'number' && Number.isFinite(ts) ? ts : msg.ts });
          return;
        }
        case 'pong': {
          const sent = (msg.d as { ts?: unknown } | undefined)?.ts;
          if (typeof sent !== 'number' || !Number.isFinite(sent)) { this.stats.dropInvalid++; return; }
          const rtt = Date.now() - sent;
          if (rtt >= 0 && rtt < 5000) {
            this.pingSamples.push(rtt);
            if (this.pingSamples.length > 8) this.pingSamples.shift();
            let jitter = 0;
            if (this.pingSamples.length >= 2) {
              let sum = 0;
              for (let i = 1; i < this.pingSamples.length; i++) sum += Math.abs(this.pingSamples[i] - this.pingSamples[i - 1]);
              jitter = sum / (this.pingSamples.length - 1);
            }
            this.handlers.onPing(rtt, { jitter });
          }
          return;
        }
        default: break;
      }
      if (this.handshake !== 'ok') { this.stats.protoErrors++; return; }
      if (msg.t === 'in') {
        const inp = sanitizeInput(msg.d);
        if (!inp) { this.stats.dropInvalid++; return; }
        if (msg.seq <= this.stats.lastInputSeq) { this.stats.dropOldInput++; return; }
        this.stats.lastInputSeq = msg.seq;
        this.handlers.onInput(inp);
      } else if (msg.t === 'snap') {
        if (!validateSnapshot(msg.d)) { this.stats.dropInvalid++; return; }
        if (msg.ack !== undefined) this.stats.lastAckSeq = Math.max(this.stats.lastAckSeq, msg.ack);
        if (msg.seq <= this.stats.lastSnapSeq) { this.stats.dropOldSnap++; return; }
        this.stats.lastSnapSeq = msg.seq;
        this.handlers.onSnapshot(msg.d);
      } else if (msg.t === 'start') {
        const sc = validateStartControl(msg.d);
        if (!sc) { this.stats.dropInvalid++; return; }
        const payload: { t: string; [k: string]: unknown } = { t: 'start', ...sc };
        if (sc.rule === undefined) delete payload.rule;
        this.handlers.onControl?.(payload);
      } else if (msg.t === 'again') {
        this.handlers.onControl?.({ t: 'again' });
      } else if (msg.t === 'signal') {
        const id = (msg.d as { id?: unknown } | undefined)?.id;
        if (!validSignalId(id, SIGNAL_IDS)) { this.stats.dropInvalid++; return; }
        this.handlers.onControl?.({ t: 'signal', id });
      }
    };
  }

  private handleHello(msg: NetEnvelope): void {
    if (!validHello(msg.d)) { this.stats.dropInvalid++; return; }
    const compat = helloCompatible(msg.d);
    if (!compat.ok) {
      this.rawSend('hello-err', { reason: compat.reason ?? '联机协议版本不匹配' });
      this.failHandshake(compat.reason ?? '联机协议版本不匹配');
      return;
    }
    if (this.handshake === 'ok') return;
    this.peer = { v: msg.d.v, build: msg.d.build };
    this.handshake = 'ok';
    this.clearHandshakeTimer();
    this.rawSend('hello-ok', makeHello());
    this.handlers.onOpen(this.role);
    this.startPing();
  }

  private failHandshake(reason: string): void {
    if (this.handshake === 'failed') return;
    this.handshake = 'failed';
    this.clearHandshakeTimer();
    this.handlers.onStatus(reason, 'err');
    // Suppress the generic "peer disconnected" toast: the actionable reason was just shown.
    this.closedByUser = true;
    this.stopPing();
    const dc = this.dc;
    if (dc) {
      try { dc.onclose = null; dc.close(); } catch { /* ignore */ }
      this.dc = null;
    }
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer !== null) { window.clearTimeout(this.handshakeTimer); this.handshakeTimer = null; }
  }

  // ---- host ----
  async createOffer(): Promise<string> {
    this.handlers.onStatus('正在生成邀请码…', null);
    const pc = this.newPeer('host');
    const dc = pc.createDataChannel('vanta', { ordered: true });
    this.setupChannel(dc);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.waitIce(pc);
    this.handlers.onStatus('邀请码已生成，发送给好友后粘贴对方的应答码', null);
    return encodeSignal({ v: SIGNAL_VERSION, t: 'offer', sdp: pc.localDescription?.sdp ?? '' });
  }

  async acceptAnswer(answerCode: string): Promise<void> {
    if (!this.pc) throw new Error('请先生成邀请码');
    const p = decodeSignal(answerCode);
    if (p.t !== 'answer') throw new Error('这不是应答码，请粘贴对方生成的应答码');
    this.handlers.onStatus('正在完成握手…', null);
    await this.pc.setRemoteDescription({ type: 'answer', sdp: p.sdp });
    this.handlers.onStatus('已接收应答，正在建立 P2P 连接…', null);
  }

  // ---- guest ----
  async createAnswer(offerCode: string): Promise<string> {
    const p = decodeSignal(offerCode);
    if (p.t !== 'offer') throw new Error('这不是邀请码，请粘贴房主生成的邀请码');
    this.handlers.onStatus('正在生成应答码…', null);
    const pc = this.newPeer('join');
    pc.ondatachannel = (ev) => this.setupChannel(ev.channel);
    await pc.setRemoteDescription({ type: 'offer', sdp: p.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.waitIce(pc);
    this.handlers.onStatus('应答码已生成，复制发回给房主后等待连接…', null);
    return encodeSignal({ v: SIGNAL_VERSION, t: 'answer', sdp: pc.localDescription?.sdp ?? '' });
  }

  // ---- data ----
  private rawSend(t: NetMsgType, d?: unknown, ack?: number, version = NET_PROTOCOL_VERSION): number {
    const dc = this.dc;
    if (!dc || dc.readyState !== 'open') return 0;
    const seq = ++this.txSeq;
    const enc = encodeEnvelope(t, seq, Date.now(), d, ack, version);
    if (!enc.ok) { this.stats.dropOversize++; return 0; }
    try {
      dc.send(enc.raw);
      this.stats.txMsgs++;
      this.stats.txBytes += enc.bytes;
      return seq;
    } catch { /* buffer full; drop */ return 0; }
  }

  sendInput(inp: InputState): void {
    if (this.handshake !== 'ok') return;
    const seq = this.rawSend('in', inp);
    if (seq > 0) this.lastSentInputSeq = seq;
  }

  sendSnapshot(snap: Snapshot): void {
    if (this.handshake !== 'ok') return;
    const seq = this.rawSend('snap', snap, this.stats.lastInputSeq);
    if (seq > 0) this.lastSentSnapSeq = seq;
  }

  sendControl(msg: { t: string; [k: string]: unknown }): void {
    if (this.handshake !== 'ok') return;
    if (msg.t === 'start') {
      const sc: StartControl | null = validateStartControl(msg);
      if (!sc) { this.stats.dropInvalid++; return; }
      const d: Record<string, unknown> = { p1: sc.p1, p2: sc.p2, mapId: sc.mapId, bestOf: sc.bestOf };
      if (sc.rule !== undefined) d.rule = sc.rule;
      this.rawSend('start', d);
    } else if (msg.t === 'again') {
      this.rawSend('again');
    } else if (msg.t === 'signal') {
      if (!validSignalId(msg.id, SIGNAL_IDS)) { this.stats.dropInvalid++; return; }
      this.rawSend('signal', { id: msg.id });
    }
  }

  private startPing(): void {
    this.stopPing();
    const tick = () => this.rawSend('ping', { ts: Date.now() });
    tick();
    this.pingTimer = window.setInterval(tick, 1500);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) { window.clearInterval(this.pingTimer); this.pingTimer = null; }
  }

  private teardown(): void {
    this.stopPing();
    this.clearHandshakeTimer();
    if (this.dc) {
      try { this.dc.onclose = null; this.dc.close(); } catch { /* ignore */ }
      this.dc = null;
    }
    if (this.pc) {
      try { this.pc.close(); } catch { /* ignore */ }
      this.pc = null;
    }
  }

  close(): void {
    this.closedByUser = true;
    this.teardown();
  }
}
