export interface ShadowParams {
  scale: number;
  opacity: number;
  localY: number;
}

/**
 * Height-aware contact shadow parameters. The rig's shadow blob is a child of the
 * mech group at world Y = f.y; we project it back down to the supporting surface,
 * making it larger and fainter the higher the mech flies.
 */
export function heightShadowParams(bulk: number, worldY: number, groundY: number, dead = false): ShadowParams {
  const h = Math.max(0, worldY - groundY);
  const scale = bulk * (1.25 + h * 0.085);
  const opacity = dead ? 0.24 : Math.max(0.065, 0.44 * (1 - h / 14));
  return { scale, opacity, localY: groundY - worldY + 0.02 };
}
