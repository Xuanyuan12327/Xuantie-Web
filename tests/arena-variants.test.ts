import { describe, expect, it } from 'vitest';
import { MAP_ORDER } from '../src/config';
import { createArena, type ArenaLayoutVariant } from '../src/arena';

const VARIANTS: readonly ArenaLayoutVariant[] = ['atrium', 'highways', 'pillars'];

describe('M3-01 Expanded Arenas, Modular Variants & Boss Variants', () => {
  it('widens all 4 biome arenas horizontally (~1.55x) while keeping platform heights reachable & clean disposal', () => {
    for (const mapId of MAP_ORDER) {
      const baseArena = createArena(mapId);
      const baseSpan = baseArena.bounds.type === 'circle' ? baseArena.bounds.r : baseArena.bounds.hw;
      baseArena.dispose();

      for (const variant of VARIANTS) {
        const expanded = createArena(mapId, { variant, bossArena: true, horizontalMul: 1.55 });
        const expSpan = expanded.bounds.type === 'circle' ? expanded.bounds.r : expanded.bounds.hw;
        expect(expSpan).toBeGreaterThanOrEqual(baseSpan * 1.5);
        expect(expanded.platforms.length).toBeGreaterThan(0);
        for (const plat of expanded.platforms) {
          expect(plat.y).toBeLessThanOrEqual(8.5);
        }
        expanded.dispose();
        expect(expanded.group.children).toHaveLength(0);
      }
    }
  });
});
