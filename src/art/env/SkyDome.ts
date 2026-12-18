/**
 * SkyDome：4 大主战场 + Risk 6 终幕变体的远景穹顶与巨构剪影生成器（S36）。
 * 消灭黑盒死空背景，同时每座穹顶严格控制在 <= 4,000 三角面内并支持完整 dispose。
 */
import * as THREE from 'three';
import type { MapId } from '../../config';
import { countObjectTris } from '../mechs/builders/Minions';

export type SkyDomeBiome = MapId | 'armillary_finale';

export interface SkyDomeBuild {
  biome: SkyDomeBiome;
  group: THREE.Group;
  tris: number;
  dispose(): void;
}

const DOME_COLORS: Record<SkyDomeBiome, { sky: number; silhouette: number; accent: number }> = {
  dojo: { sky: 0x1e2538, silhouette: 0x111622, accent: 0xf4a261 },
  deepsea: { sky: 0x09192b, silhouette: 0x050e19, accent: 0x24d8ff },
  cyber: { sky: 0x160e2a, silhouette: 0x0d091a, accent: 0xd64dff },
  lava: { sky: 0x240f0c, silhouette: 0x140806, accent: 0xff5a22 },
  armillary_finale: { sky: 0x141224, silhouette: 0x0b0a16, accent: 0xf6cf65 },
};

export function createBiomeSkyDome(biome: SkyDomeBiome): SkyDomeBuild {
  const g = new THREE.Group();
  g.name = `skydome_${biome}`;
  const palette = DOME_COLORS[biome];

  const domeGeo = new THREE.SphereGeometry(110, 20, 14);
  const domeMat = new THREE.MeshBasicMaterial({ color: palette.sky, side: THREE.BackSide });
  g.add(new THREE.Mesh(domeGeo, domeMat));

  const silMat = new THREE.MeshStandardMaterial({ color: palette.silhouette, roughness: 0.9, metalness: 0.25 });
  const glowMat = new THREE.MeshBasicMaterial({ color: palette.accent });

  const addSil = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    g.add(m);
  };

  if (biome === 'dojo') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addSil(new THREE.ConeGeometry(16, 36, 8), silMat, Math.cos(a) * 78, 8, Math.sin(a) * 78);
    }
    // Giant distant mountain gate arch
    addSil(new THREE.BoxGeometry(34, 4, 4), silMat, 0, 24, -72);
    addSil(new THREE.BoxGeometry(4, 30, 4), silMat, -12, 10, -72);
    addSil(new THREE.BoxGeometry(4, 30, 4), silMat, 12, 10, -72);
    addSil(new THREE.TorusGeometry(14, 0.5, 6, 20), glowMat, 0, 32, -74);
  } else if (biome === 'deepsea') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      addSil(new THREE.TorusGeometry(28, 1.4, 8, 24), silMat, Math.cos(a) * 58, 14, Math.sin(a) * 58, Math.PI / 2, a);
    }
    addSil(new THREE.TorusGeometry(36, 0.6, 6, 28), glowMat, 0, 34, 0, Math.PI / 2);
  } else if (biome === 'cyber') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const h = 38 + (i % 3) * 14;
      addSil(new THREE.BoxGeometry(10, h, 10), silMat, Math.cos(a) * 76, h * 0.4, Math.sin(a) * 76);
      addSil(new THREE.BoxGeometry(10.4, 1.2, 10.4), glowMat, Math.cos(a) * 76, h * 0.72, Math.sin(a) * 76);
    }
  } else if (biome === 'lava') {
    addSil(new THREE.TorusGeometry(56, 3.2, 8, 28), silMat, 0, 18, 0, Math.PI / 2);
    addSil(new THREE.TorusGeometry(42, 0.8, 6, 24), glowMat, 0, 26, 0, 0.35, 0.4);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      addSil(new THREE.CylinderGeometry(4, 7, 44, 10), silMat, Math.cos(a) * 68, 16, Math.sin(a) * 68);
    }
  } else {
    // armillary_finale: concentric rotating brass armillary sphere silhouettes
    addSil(new THREE.TorusGeometry(48, 1.4, 8, 28), glowMat, 0, 24, 0, 0.4, 0.2);
    addSil(new THREE.TorusGeometry(56, 1.6, 8, 28), silMat, 0, 24, 0, -0.5, 0.6);
    addSil(new THREE.TorusGeometry(64, 1.0, 6, 28), glowMat, 0, 24, 0, Math.PI / 2, 0.3);
  }

  const tris = countObjectTris(g);
  return {
    biome,
    group: g,
    tris,
    dispose(): void {
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) mat.dispose();
      });
      g.clear();
    },
  };
}
