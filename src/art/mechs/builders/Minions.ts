/**
 * Minions：Act 1 切片 3 种低模杂兵构建器（S17）。
 * 每体严格控制在 3k–6k 三角面预算内，保障同屏 2 玩家 + 4 杂兵 + 1 Boss <= 180k tris。
 */
import * as THREE from 'three';

export type MinionKind = 'drone' | 'turret' | 'trooper' | 'shield_heavy' | 'caster';

export interface MinionMeshBuild {
  kind: MinionKind;
  group: THREE.Group;
  tris: number;
}

export function countObjectTris(obj: THREE.Object3D): number {
  let tris = 0;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const idx = m.geometry.index;
    const pos = m.geometry.attributes.position;
    if (idx) tris += idx.count / 3;
    else if (pos) tris += pos.count / 3;
  });
  return Math.round(tris);
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** 空中悬浮无人机（~3,400 tris） */
export function buildDroneMinion(accent = 0xff466e): MinionMeshBuild {
  const g = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0x262d3d, metalness: 0.72, roughness: 0.35 });
  const glow = new THREE.MeshBasicMaterial({ color: accent });

  addPart(g, new THREE.SphereGeometry(0.46, 24, 18), hull, 0, 1.45, 0);
  addPart(g, new THREE.CylinderGeometry(0.58, 0.44, 0.22, 24), hull, 0, 1.45, 0);
  addPart(g, new THREE.TorusGeometry(0.68, 0.06, 10, 28), glow, 0, 1.45, 0, Math.PI / 2);
  addPart(g, new THREE.CylinderGeometry(0.22, 0.22, 0.08, 18), hull, -0.78, 1.5, 0);
  addPart(g, new THREE.CylinderGeometry(0.22, 0.22, 0.08, 18), hull, 0.78, 1.5, 0);
  addPart(g, new THREE.SphereGeometry(0.14, 16, 12), glow, 0, 1.45, 0.42);
  addPart(g, new THREE.BoxGeometry(0.14, 0.14, 0.48), hull, -0.32, 1.24, 0.25);
  addPart(g, new THREE.BoxGeometry(0.14, 0.14, 0.48), hull, 0.32, 1.24, 0.25);

  return { kind: 'drone', group: g, tris: countObjectTris(g) };
}

/** 固定哨兵炮台（~3,800 tris） */
export function buildTurretMinion(accent = 0xff7b3a): MinionMeshBuild {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x20242c, metalness: 0.65, roughness: 0.45 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x3a4354, metalness: 0.75, roughness: 0.3 });
  const glow = new THREE.MeshBasicMaterial({ color: accent });

  addPart(g, new THREE.CylinderGeometry(0.62, 0.78, 0.48, 24), baseMat, 0, 0.24, 0);
  addPart(g, new THREE.CylinderGeometry(0.32, 0.4, 0.56, 20), baseMat, 0, 0.72, 0);
  addPart(g, new THREE.SphereGeometry(0.48, 22, 16), headMat, 0, 1.18, 0);
  addPart(g, new THREE.CylinderGeometry(0.08, 0.08, 0.92, 14), headMat, -0.18, 1.18, 0.55, Math.PI / 2);
  addPart(g, new THREE.CylinderGeometry(0.08, 0.08, 0.92, 14), headMat, 0.18, 1.18, 0.55, Math.PI / 2);
  addPart(g, new THREE.TorusGeometry(0.34, 0.045, 10, 24), glow, 0, 1.18, 0.36);

  return { kind: 'turret', group: g, tris: countObjectTris(g) };
}

/** 量产轻型突击机甲（~4,200 tris） */
export function buildLightTrooperMinion(accent = 0xff5a6a): MinionMeshBuild {
  const g = new THREE.Group();
  const armor = new THREE.MeshStandardMaterial({ color: 0x303848, metalness: 0.68, roughness: 0.38 });
  const joint = new THREE.MeshStandardMaterial({ color: 0x1b1f27, metalness: 0.5, roughness: 0.6 });
  const glow = new THREE.MeshBasicMaterial({ color: accent });

  addPart(g, new THREE.BoxGeometry(0.56, 0.62, 0.36), armor, 0, 1.25, 0);
  addPart(g, new THREE.SphereGeometry(0.22, 18, 14), armor, 0, 1.78, 0);
  addPart(g, new THREE.BoxGeometry(0.28, 0.08, 0.12), glow, 0, 1.78, 0.19);
  addPart(g, new THREE.CylinderGeometry(0.11, 0.1, 0.52, 14), joint, -0.4, 1.2, 0);
  addPart(g, new THREE.CylinderGeometry(0.11, 0.1, 0.52, 14), joint, 0.4, 1.2, 0);
  addPart(g, new THREE.BoxGeometry(0.12, 0.12, 0.72), armor, 0.42, 1.05, 0.32);
  addPart(g, new THREE.CylinderGeometry(0.13, 0.11, 0.68, 14), armor, -0.18, 0.52, 0);
  addPart(g, new THREE.CylinderGeometry(0.13, 0.11, 0.68, 14), armor, 0.18, 0.52, 0);
  addPart(g, new THREE.TorusGeometry(0.26, 0.04, 10, 22), glow, 0, 1.28, -0.2);

  return { kind: 'trooper', group: g, tris: countObjectTris(g) };
}

/** 盾装重甲兵（~3,600 tris） */
export function buildShieldHeavyMinion(accent = 0x55b8ff): MinionMeshBuild {
  const g = new THREE.Group();
  const plate = new THREE.MeshStandardMaterial({ color: 0x2a3140, metalness: 0.78, roughness: 0.35 });
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0x1d2534, metalness: 0.82, roughness: 0.28 });
  const glow = new THREE.MeshBasicMaterial({ color: accent });

  addPart(g, new THREE.CylinderGeometry(0.46, 0.52, 0.86, 28), plate, 0, 1.25, 0);
  addPart(g, new THREE.SphereGeometry(0.32, 24, 18), plate, -0.58, 1.48, 0);
  addPart(g, new THREE.SphereGeometry(0.32, 24, 18), plate, 0.58, 1.48, 0);
  addPart(g, new THREE.SphereGeometry(0.24, 22, 16), plate, 0, 1.85, 0);
  addPart(g, new THREE.CylinderGeometry(0.18, 0.16, 0.72, 20), plate, -0.24, 0.48, 0);
  addPart(g, new THREE.CylinderGeometry(0.18, 0.16, 0.72, 20), plate, 0.24, 0.48, 0);
  // Tower shield with energy trim
  addPart(g, new THREE.BoxGeometry(0.84, 1.45, 0.14), shieldMat, -0.52, 1.1, 0.48);
  addPart(g, new THREE.TorusGeometry(0.34, 0.045, 12, 28), glow, -0.52, 1.15, 0.57);

  return { kind: 'shield_heavy', group: g, tris: countObjectTris(g) };
}

/** 远程术式机（~3,400 tris） */
export function buildCasterMinion(accent = 0xb86bff): MinionMeshBuild {
  const g = new THREE.Group();
  const robe = new THREE.MeshStandardMaterial({ color: 0x262038, metalness: 0.58, roughness: 0.4 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x9aa6c8, metalness: 0.8, roughness: 0.25 });
  const glow = new THREE.MeshBasicMaterial({ color: accent });

  addPart(g, new THREE.ConeGeometry(0.48, 1.15, 28), robe, 0, 0.9, 0);
  addPart(g, new THREE.SphereGeometry(0.26, 24, 18), trim, 0, 1.65, 0);
  addPart(g, new THREE.TorusGeometry(0.55, 0.04, 12, 32), glow, 0, 1.62, -0.28);
  addPart(g, new THREE.TorusGeometry(0.36, 0.035, 10, 28), glow, 0, 1.62, -0.32, 0.4, 0.4);
  addPart(g, new THREE.CylinderGeometry(0.06, 0.06, 1.55, 16), trim, 0.48, 1.18, 0.2);
  addPart(g, new THREE.SphereGeometry(0.18, 22, 16), glow, 0.48, 2.02, 0.2);

  return { kind: 'caster', group: g, tris: countObjectTris(g) };
}

export function buildMinionMesh(kind: MinionKind, accent?: number): MinionMeshBuild {
  if (kind === 'drone') return buildDroneMinion(accent);
  if (kind === 'turret') return buildTurretMinion(accent);
  if (kind === 'shield_heavy') return buildShieldHeavyMinion(accent);
  if (kind === 'caster') return buildCasterMinion(accent);
  return buildLightTrooperMinion(accent);
}
