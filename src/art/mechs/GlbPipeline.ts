/**
 * GLB asset metadata validation & provenance helpers (§10.4).
 * Pure synchronous data checks — no loader, DOM, network or crypto dependencies.
 */

export type GlbAssetKind = 'mech' | 'weapon' | 'map' | 'prop' | 'animation';
export type GlbUnit = 'm' | 'cm' | 'mm';
export type GlbForward = '+z' | '-z' | '+x' | '-x';
export type GlbLod = 'high' | 'mid' | 'low';
export type GlbTextureChannel = 'color' | 'normal' | 'orm' | 'emissive';
export type GlbTextureFormat = 'ktx2' | 'png' | 'jpg' | (string & {});

export interface GlbTextureEntry {
  channel: GlbTextureChannel;
  path: string;
  format: GlbTextureFormat;
  exists?: boolean;
  bytes?: number;
}

export interface GlbAssetSource {
  origin: string;
  author: string;
  license: string;
  originalFile?: string;
  compression?: string;
  sha256?: string;
  version?: string;
}

export interface GlbAssetMeta {
  id: string;
  kind: GlbAssetKind;
  file: string;
  bytes: number;
  unit?: GlbUnit;
  forward?: GlbForward;
  lods?: GlbLod[];
  sockets?: string[];
  textures?: GlbTextureEntry[];
  source?: GlbAssetSource;
}

export type GlbIssueCode =
  | 'missing_texture' | 'oversize' | 'duplicate' | 'unlicensed'
  | 'unit' | 'forward' | 'lod' | 'socket' | 'provenance';

export interface GlbValidationIssue {
  code: GlbIssueCode;
  message: string;
}

export const GLB_LIMITS = {
  maxFileBytes: 8 * 1024 * 1024,
  maxTextureBytes: 2 * 1024 * 1024,
} as const;

export const SOCKET_NAME_PATTERN = /^Socket\.[A-Za-z]+(\.[A-Za-z]+)?$/;

const ACCEPTED_FORWARDS: readonly GlbForward[] = ['-z', '+z'];
const ALL_LODS: readonly GlbLod[] = ['high', 'mid', 'low'];
const REQUIRED_LODS: readonly GlbLod[] = ['high', 'low'];
const REJECTED_LICENSES = new Set(['', 'unknown', 'unlicensed', 'none']);
const SHA256_PATTERN = /^[0-9a-fA-F]{64}$/;

function requiredSocketIssues(kind: GlbAssetKind, sockets: string[]): GlbValidationIssue[] {
  const valid = sockets.filter((s) => SOCKET_NAME_PATTERN.test(s));
  const issues: GlbValidationIssue[] = [];
  const has = (name: string): boolean => valid.some((s) => s === name || s.startsWith(`${name}.`));
  if (kind === 'mech') {
    if (!has('Socket.Impact')) issues.push({ code: 'socket', message: '机甲缺少必需 socket: Socket.Impact' });
    if (!has('Socket.Aura')) issues.push({ code: 'socket', message: '机甲缺少必需 socket: Socket.Aura' });
    if (!valid.some((s) => s.startsWith('Socket.Thruster.'))) {
      issues.push({ code: 'socket', message: '机甲缺少必需 socket: Socket.Thruster.*' });
    }
    if (!valid.some((s) => s.startsWith('Socket.BladeTrail.') || s.startsWith('Socket.Muzzle.'))) {
      issues.push({ code: 'socket', message: '机甲缺少必需 socket: Socket.BladeTrail.* 或 Socket.Muzzle.*' });
    }
  } else if (kind === 'weapon' || kind === 'map') {
    if (valid.length === 0) {
      issues.push({ code: 'socket', message: `${kind === 'weapon' ? '武器' : '地图'}资产至少需要一个命名 socket` });
    }
  }
  return issues;
}

/** Source/licence/sha256 checks; also used by validateGlbAssetMeta. */
export function validateProvenance(meta: GlbAssetMeta): GlbValidationIssue[] {
  const issues: GlbValidationIssue[] = [];
  const src = meta.source;
  if (!src) {
    issues.push({ code: 'provenance', message: '缺少来源信息 (source)' });
    return issues;
  }
  const missing: string[] = [];
  if (!src.origin || !src.origin.trim()) missing.push('origin');
  if (!src.author || !src.author.trim()) missing.push('author');
  if (missing.length) issues.push({ code: 'provenance', message: `来源信息缺少字段: ${missing.join(', ')}` });
  const license = typeof src.license === 'string' ? src.license.trim().toLowerCase() : '';
  if (REJECTED_LICENSES.has(license)) {
    issues.push({ code: 'unlicensed', message: `许可无效或缺失: ${src.license ?? ''}` });
  }
  if (src.sha256 !== undefined && !SHA256_PATTERN.test(src.sha256)) {
    issues.push({ code: 'provenance', message: 'sha256 必须为 64 位十六进制字符' });
  }
  return issues;
}

/**
 * Validate one GLB asset entry. Rules (deterministic order):
 * 1. unit must be 'm'.
 * 2. forward must be '-z' or '+z'.
 * 3. lods required, distinct, valid values, must include 'high' and 'low'.
 * 4. socket names match SOCKET_NAME_PATTERN; mech needs Impact + Aura + Thruster.* + (BladeTrail.*|Muzzle.*);
 *    weapon/map need at least one valid socket; prop/animation impose none.
 * 5. per texture: non-empty path, format 'ktx2', exists !== false, bytes <= maxTextureBytes, unique path.
 * 6. file bytes <= maxFileBytes.
 * 7. id must not repeat in seenIds (first occurrence is recorded).
 * 8. provenance: origin/author/license non-empty, license not unknown/unlicensed/none/empty, sha256 64 hex when present.
 */
export function validateGlbAssetMeta(meta: GlbAssetMeta, seenIds?: Set<string>): GlbValidationIssue[] {
  const issues: GlbValidationIssue[] = [];

  if (meta.unit !== 'm') {
    issues.push({ code: 'unit', message: `单位必须为米 (m)，当前: ${meta.unit ?? '未设置'}` });
  }

  if (!meta.forward || !ACCEPTED_FORWARDS.includes(meta.forward)) {
    issues.push({ code: 'forward', message: `朝向必须为 -z 或 +z，当前: ${meta.forward ?? '未设置'}` });
  }

  const lods = meta.lods;
  if (!lods || lods.length === 0) {
    issues.push({ code: 'lod', message: '缺少 LOD 列表（至少需要 high + low）' });
  } else {
    if (lods.some((l) => !ALL_LODS.includes(l))) {
      issues.push({ code: 'lod', message: `LOD 值无效: ${lods.join(', ')}` });
    }
    if (new Set(lods).size !== lods.length) {
      issues.push({ code: 'lod', message: 'LOD 列表不得包含重复项' });
    }
    const missingLods = REQUIRED_LODS.filter((l) => !lods.includes(l));
    if (missingLods.length) {
      issues.push({ code: 'lod', message: `LOD 缺少必需级别: ${missingLods.join(', ')}` });
    }
  }

  const sockets = meta.sockets ?? [];
  for (const socket of sockets) {
    if (!SOCKET_NAME_PATTERN.test(socket)) {
      issues.push({ code: 'socket', message: `socket 命名无效: ${socket}` });
    }
  }
  issues.push(...requiredSocketIssues(meta.kind, sockets));

  const texturePaths = new Set<string>();
  for (const tex of meta.textures ?? []) {
    if (!tex.path || !tex.path.trim()) {
      issues.push({ code: 'missing_texture', message: '贴图路径为空' });
    }
    if (String(tex.format).toLowerCase() !== 'ktx2') {
      issues.push({ code: 'missing_texture', message: `贴图必须为 KTX2: ${tex.path} (当前 ${tex.format})` });
    }
    if (tex.exists === false) {
      issues.push({ code: 'missing_texture', message: `缺失贴图: ${tex.path}` });
    }
    if (tex.bytes !== undefined && tex.bytes > GLB_LIMITS.maxTextureBytes) {
      issues.push({
        code: 'oversize',
        message: `贴图超出大小上限: ${tex.path} (${tex.bytes} > ${GLB_LIMITS.maxTextureBytes})`,
      });
    }
    if (tex.path && texturePaths.has(tex.path)) {
      issues.push({ code: 'duplicate', message: `重复贴图路径: ${tex.path}` });
    }
    texturePaths.add(tex.path);
  }

  if (meta.bytes > GLB_LIMITS.maxFileBytes) {
    issues.push({
      code: 'oversize',
      message: `模型文件超出大小上限: ${meta.bytes} > ${GLB_LIMITS.maxFileBytes}`,
    });
  }

  if (seenIds) {
    if (seenIds.has(meta.id)) {
      issues.push({ code: 'duplicate', message: `资源 id 重复: ${meta.id}` });
    } else {
      seenIds.add(meta.id);
    }
  }

  issues.push(...validateProvenance(meta));
  return issues;
}

export function summarizeGlbIssues(issues: GlbValidationIssue[]): {
  ok: boolean;
  errors: number;
  byCode: Record<string, number>;
} {
  const byCode: Record<string, number> = {};
  for (const issue of issues) byCode[issue.code] = (byCode[issue.code] ?? 0) + 1;
  return { ok: issues.length === 0, errors: issues.length, byCode };
}

/** Deterministic 64-hex placeholder fingerprint (4 x 64-bit FNV-1a lanes; not cryptographic). */
function fingerprint64(input: string): string {
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  let out = '';
  for (const lane of ['a', 'b', 'c', 'd']) {
    let hash = 0xcbf29ce484222325n;
    const data = `${lane}:${input}`;
    for (let i = 0; i < data.length; i++) {
      hash ^= BigInt(data.charCodeAt(i));
      hash = (hash * prime) & mask;
    }
    out += hash.toString(16).padStart(16, '0');
  }
  return out;
}

export interface GlbProvenanceRecord {
  id: string;
  source: GlbAssetSource & { sha256: string };
  sha256: string;
}

/**
 * Provenance manifest row. Uses `source.sha256` (normalised to lowercase) when provided;
 * otherwise derives a deterministic 64-hex placeholder from stable metadata fields.
 */
export function createProvenanceRecord(meta: GlbAssetMeta): GlbProvenanceRecord {
  const src = meta.source;
  const provided = src?.sha256?.trim();
  const fallbackKey = [meta.id, meta.kind, meta.file, String(meta.bytes), src?.origin ?? '', src?.author ?? ''].join('|');
  const sha256 = provided ? provided.toLowerCase() : fingerprint64(fallbackKey);
  const source: GlbAssetSource & { sha256: string } = {
    origin: src?.origin ?? '',
    author: src?.author ?? '',
    license: src?.license ?? '',
    originalFile: src?.originalFile,
    compression: src?.compression,
    sha256,
    version: src?.version,
  };
  return { id: meta.id, source, sha256 };
}

export interface GlbAssetEntry {
  id: string;
  kind: GlbAssetKind;
  file: string;
  bytes: number;
  unit?: GlbUnit;
  forward?: GlbForward;
  lods: GlbLod[];
  sockets: string[];
  textures: GlbTextureEntry[];
  source: GlbAssetSource & { sha256: string };
  sha256: string;
  issues: GlbValidationIssue[];
  ok: boolean;
}

/** Build a manifest entry (copies arrays, attaches validation snapshot). */
export function buildAssetEntry(meta: GlbAssetMeta): GlbAssetEntry {
  const provenance = createProvenanceRecord(meta);
  const issues = validateGlbAssetMeta(meta);
  return {
    id: meta.id,
    kind: meta.kind,
    file: meta.file,
    bytes: meta.bytes,
    unit: meta.unit,
    forward: meta.forward,
    lods: [...(meta.lods ?? [])],
    sockets: [...(meta.sockets ?? [])],
    textures: (meta.textures ?? []).map((t) => ({ ...t })),
    source: provenance.source,
    sha256: provenance.sha256,
    issues,
    ok: issues.length === 0,
  };
}
