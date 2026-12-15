import { Tile, TILE_SIZE } from './dungeon';
import type { Vec2 } from '../core/vec';

/**
 * Line of sight between two world positions. Walks the tiles on the segment
 * (sampled at quarter-tile steps) and fails on the first wall, void or closed door.
 */
export function hasLineOfSight(tiles: Tile[][], from: Vec2, to: Vec2): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / (TILE_SIZE / 4)));
  for (let i = 0; i <= steps; i++) {
    const x = from.x + (dx * i) / steps;
    const y = from.y + (dy * i) / steps;
    const t = tiles[Math.floor(y / TILE_SIZE)]?.[Math.floor(x / TILE_SIZE)];
    if (t !== Tile.Floor) return false;
  }
  return true;
}
