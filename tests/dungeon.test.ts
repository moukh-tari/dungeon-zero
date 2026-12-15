import { describe, expect, it } from 'vitest';
import { Tile, TILE_SIZE, floodFill, generateDungeon, type Dungeon } from '../src/map/dungeon';
import { hasLineOfSight } from '../src/map/los';

const SEEDS = Array.from({ length: 60 }, (_, i) => 1000 + i * 7919);

const openDoors = (d: Dungeon) => d.tiles.map((row) => row.map((t) => (t === Tile.Door ? Tile.Floor : t)));

describe('generateDungeon', () => {
  it('is deterministic for a given seed', () => {
    expect(generateDungeon(1234)).toEqual(generateDungeon(1234));
  });

  it('gives different layouts for different seeds', () => {
    expect(generateDungeon(1).tiles).not.toEqual(generateDungeon(2).tiles);
  });

  it.each(SEEDS)('seed %i: vault is locked, everything else is reachable', (seed) => {
    const d = generateDungeon(seed);
    const reach = floodFill(d.tiles, d.playerStart);
    expect(reach[d.portal.ty][d.portal.tx]).toBe(false);
    expect(reach[d.key.ty][d.key.tx]).toBe(true);
    for (const c of d.coins) expect(reach[c.ty][c.tx]).toBe(true);
    for (const e of d.enemies) expect(reach[e.ty][e.tx]).toBe(true);
    expect(floodFill(openDoors(d), d.playerStart)[d.portal.ty][d.portal.tx]).toBe(true);
  });

  it.each(SEEDS.slice(0, 20))('seed %i: has all three enemy types and nothing in the start room', (seed) => {
    const d = generateDungeon(seed);
    expect(new Set(d.enemies.map((e) => e.kind))).toEqual(new Set(['slime', 'bat', 'archer']));
    const start = d.rooms[d.startRoom];
    for (const e of d.enemies) {
      const inStart = e.tx >= start.x && e.tx < start.x + start.w && e.ty >= start.y && e.ty < start.y + start.h;
      expect(inStart).toBe(false);
    }
  });

  it('places doors only on the vault ring and torches on walls above floor', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const d = generateDungeon(seed);
      expect(d.doors.length).toBeGreaterThan(0);
      for (const door of d.doors) expect(d.tiles[door.ty][door.tx]).toBe(Tile.Door);
      for (const t of d.torches) {
        expect(d.tiles[t.ty][t.tx]).toBe(Tile.Wall);
        expect(d.tiles[t.ty + 1][t.tx]).toBe(Tile.Floor);
      }
    }
  });

  it('never puts two things on the same tile', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const d = generateDungeon(seed);
      const keys = [d.playerStart, d.portal, d.key, ...d.enemies, ...d.coins].map((p) => `${p.tx},${p.ty}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('surrounds every floor tile with something (no holes into the void)', () => {
    const d = generateDungeon(99);
    for (let y = 0; y < d.height; y++) {
      for (let x = 0; x < d.width; x++) {
        if (d.tiles[y][x] !== Tile.Floor) continue;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(d.tiles[y + oy][x + ox]).not.toBe(Tile.Void);
      }
    }
  });
});

describe('hasLineOfSight', () => {
  const F = Tile.Floor;
  const W = Tile.Wall;
  const tiles = [
    [W, W, W, W, W],
    [W, F, F, F, W],
    [W, F, W, F, W],
    [W, F, F, F, W],
    [W, W, W, W, W],
  ];
  const at = (tx: number, ty: number) => ({ x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 });

  it('sees along an open row', () => {
    expect(hasLineOfSight(tiles, at(1, 1), at(3, 1))).toBe(true);
  });

  it('is blocked by a wall in between', () => {
    expect(hasLineOfSight(tiles, at(1, 2), at(3, 2))).toBe(false);
  });

  it('is blocked by a closed door', () => {
    const withDoor = tiles.map((r) => [...r]);
    withDoor[1][2] = Tile.Door;
    expect(hasLineOfSight(withDoor, at(1, 1), at(3, 1))).toBe(false);
  });
});
