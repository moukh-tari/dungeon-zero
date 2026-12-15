import { Rng } from '../core/rng';
import type { EnemyKind } from '../enemies/types';

export const TILE_SIZE = 16;

export enum Tile {
  Void = 0,
  Floor = 1,
  Wall = 2,
  Door = 3,
}

export interface Room {
  id: number;
  /** Top-left floor tile. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TilePoint {
  tx: number;
  ty: number;
}

export interface EnemySpawn extends TilePoint {
  kind: EnemyKind;
}

export interface Dungeon {
  seed: number;
  width: number;
  height: number;
  /** Row-major: tiles[ty][tx]. */
  tiles: Tile[][];
  rooms: Room[];
  startRoom: number;
  vaultRoom: number;
  keyRoom: number;
  playerStart: TilePoint;
  portal: TilePoint;
  key: TilePoint;
  doors: TilePoint[];
  enemies: EnemySpawn[];
  coins: TilePoint[];
  /** Wall tiles that carry a torch. Each sits directly above a floor tile. */
  torches: TilePoint[];
}

export interface DungeonOptions {
  width?: number;
  height?: number;
  roomCount?: number;
  minRoom?: number;
  maxRoom?: number;
}

const DEFAULTS: Required<DungeonOptions> = {
  width: 64,
  height: 44,
  roomCount: 8,
  minRoom: 6,
  maxRoom: 10,
};

const MAX_ATTEMPTS = 80;

/**
 * Builds a dungeon from a seed. The same seed always gives the same layout.
 * Layouts that break a rule (vault reachable without the key, a room cut off,
 * too few rooms) are thrown away and regenerated from the next sub-seed.
 */
export function generateDungeon(seed: number, options: DungeonOptions = {}): Dungeon {
  const opts = { ...DEFAULTS, ...options };
  const rng = new Rng(seed);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const dungeon = tryGenerate(seed, new Rng(rng.int(0, 0xffffffff)), opts);
    if (dungeon) return dungeon;
  }
  throw new Error(`Could not build a valid dungeon from seed ${seed}`);
}

function tryGenerate(seed: number, rng: Rng, opts: Required<DungeonOptions>): Dungeon | null {
  const { width, height } = opts;
  const tiles: Tile[][] = Array.from({ length: height }, () => Array<Tile>(width).fill(Tile.Void));

  const rooms = placeRooms(rng, opts);
  if (rooms.length < 5) return null;
  for (const r of rooms) carveRect(tiles, r.x, r.y, r.w, r.h);

  // Connect rooms with a minimum spanning tree so everything is reachable.
  const edges = spanningTree(rooms);
  const degree = new Array<number>(rooms.length).fill(0);
  for (const [a, b] of edges) {
    degree[a]++;
    degree[b]++;
  }

  const startRoom = 0;
  const treeDist = bfsRoomDistances(rooms.length, edges, startRoom);
  // The vault is the farthest dead-end room, so its door is the only way in.
  const leaves = rooms.map((r) => r.id).filter((id) => id !== startRoom && degree[id] === 1);
  if (leaves.length === 0) return null;
  const vaultRoom = leaves.reduce((best, id) => (treeDist[id] > treeDist[best] ? id : best), leaves[0]);

  // A couple of extra corridors make loops so fights can be kited. Never into the vault.
  const extra = rng.int(1, 2);
  for (let i = 0; i < extra; i++) {
    const a = rng.int(0, rooms.length - 1);
    const b = rng.int(0, rooms.length - 1);
    if (a === b || a === vaultRoom || b === vaultRoom) continue;
    if (edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) continue;
    edges.push([a, b]);
  }

  for (const [a, b] of edges) carveCorridor(tiles, rng, center(rooms[a]), center(rooms[b]));
  buildWalls(tiles);

  // Every floor tile touching the vault from outside becomes part of the door.
  const vault = rooms[vaultRoom];
  const doors = vaultEntrance(tiles, vault);
  if (doors.length < 1 || doors.length > 4) return null;
  for (const d of doors) tiles[d.ty][d.tx] = Tile.Door;

  const playerStart = centerTile(rooms[startRoom]);
  const portal = centerTile(vault);

  // The vault must be sealed, and every other room must be open.
  const reach = floodFill(tiles, playerStart);
  if (reach[portal.ty][portal.tx]) return null;
  for (const r of rooms) {
    if (r.id === vaultRoom) continue;
    const c = centerTile(r);
    if (!reach[c.ty][c.tx]) return null;
  }
  // ...and once the door is open the portal must be reachable.
  const opened = tiles.map((row) => row.map((t) => (t === Tile.Door ? Tile.Floor : t)));
  if (!floodFill(opened, playerStart)[portal.ty][portal.tx]) return null;

  // The key goes in the room that is far from both the start and the vault,
  // so the player has to cross the dungeon twice.
  const fromStart = bfsTileDistances(tiles, playerStart);
  const fromVault = bfsTileDistances(opened, portal);
  const keyScore = (r: Room) => Math.min(tileDist(fromStart, centerTile(r)), tileDist(fromVault, centerTile(r)));
  const candidates = rooms.filter((r) => r.id !== startRoom && r.id !== vaultRoom);
  const keyRoom = candidates.reduce((best, r) => (keyScore(r) > keyScore(best) ? r : best), candidates[0]).id;
  const key = centerTile(rooms[keyRoom]);

  const occupied = new Set<string>([keyOf(playerStart), keyOf(portal), keyOf(key)]);
  const enemies = placeEnemies(rng, rooms, startRoom, vaultRoom, keyRoom, occupied);
  const coins = placeCoins(rng, rooms, vaultRoom, occupied);
  const torches = placeTorches(rng, tiles, rooms);

  return {
    seed,
    width: opts.width,
    height: opts.height,
    tiles,
    rooms,
    startRoom,
    vaultRoom,
    keyRoom,
    playerStart,
    portal,
    key,
    doors,
    enemies,
    coins,
    torches,
  };
}

function placeRooms(rng: Rng, opts: Required<DungeonOptions>): Room[] {
  const rooms: Room[] = [];
  for (let tries = 0; tries < 400 && rooms.length < opts.roomCount; tries++) {
    const w = rng.int(opts.minRoom, opts.maxRoom);
    const h = rng.int(opts.minRoom - 1, opts.maxRoom - 2);
    const x = rng.int(2, opts.width - w - 3);
    const y = rng.int(3, opts.height - h - 3);
    const candidate: Room = { id: rooms.length, x, y, w, h };
    // Keep at least 3 tiles of rock between rooms so walls and corridors read clearly.
    if (rooms.some((r) => overlaps(r, candidate, 3))) continue;
    rooms.push(candidate);
  }
  return rooms;
}

function overlaps(a: Room, b: Room, pad: number): boolean {
  return a.x - pad < b.x + b.w && a.x + a.w + pad > b.x && a.y - pad < b.y + b.h && a.y + a.h + pad > b.y;
}

function carveRect(tiles: Tile[][], x: number, y: number, w: number, h: number): void {
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) tiles[ty][tx] = Tile.Floor;
}

export function center(r: Room): { x: number; y: number } {
  return { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
}

export function centerTile(r: Room): TilePoint {
  const c = center(r);
  return { tx: c.x, ty: c.y };
}

/** Prim's algorithm over room centres, Manhattan distance. */
function spanningTree(rooms: Room[]): [number, number][] {
  const inTree = new Set<number>([0]);
  const edges: [number, number][] = [];
  while (inTree.size < rooms.length) {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (const a of inTree) {
      for (const r of rooms) {
        if (inTree.has(r.id)) continue;
        const ca = center(rooms[a]);
        const cb = center(r);
        const d = Math.abs(ca.x - cb.x) + Math.abs(ca.y - cb.y);
        if (d < bestD) {
          bestD = d;
          best = [a, r.id];
        }
      }
    }
    if (!best) break;
    edges.push(best);
    inTree.add(best[1]);
  }
  return edges;
}

function bfsRoomDistances(count: number, edges: [number, number][], from: number): number[] {
  const dist = new Array<number>(count).fill(Infinity);
  dist[from] = 0;
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const [a, b] of edges) {
      const next = a === cur ? b : b === cur ? a : -1;
      if (next >= 0 && dist[next] === Infinity) {
        dist[next] = dist[cur] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/** Two-tile-wide L-shaped corridor. The bend direction is random. */
function carveCorridor(tiles: Tile[][], rng: Rng, a: { x: number; y: number }, b: { x: number; y: number }): void {
  const horizontalFirst = rng.chance(0.5);
  const corner = horizontalFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
  carveLine(tiles, a, corner);
  carveLine(tiles, corner, b);
}

function carveLine(tiles: Tile[][], a: { x: number; y: number }, b: { x: number; y: number }): void {
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  let x = a.x;
  let y = a.y;
  for (;;) {
    for (let oy = 0; oy < 2; oy++) for (let ox = 0; ox < 2; ox++) setFloor(tiles, x + ox, y + oy);
    if (x === b.x && y === b.y) break;
    x += dx;
    y += dy;
  }
}

function setFloor(tiles: Tile[][], x: number, y: number): void {
  if (y > 1 && y < tiles.length - 1 && x > 0 && x < tiles[0].length - 1) tiles[y][x] = Tile.Floor;
}

/** Any void tile next to floor (8 neighbours) becomes wall. */
function buildWalls(tiles: Tile[][]): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (tiles[y][x] !== Tile.Void) continue;
      let nearFloor = false;
      for (let oy = -1; oy <= 1 && !nearFloor; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const t = tiles[y + oy]?.[x + ox];
          if (t === Tile.Floor) {
            nearFloor = true;
            break;
          }
        }
      }
      if (nearFloor) tiles[y][x] = Tile.Wall;
    }
  }
}

function vaultEntrance(tiles: Tile[][], vault: Room): TilePoint[] {
  const doors: TilePoint[] = [];
  for (let ty = vault.y - 1; ty <= vault.y + vault.h; ty++) {
    for (let tx = vault.x - 1; tx <= vault.x + vault.w; tx++) {
      const onRing = ty === vault.y - 1 || ty === vault.y + vault.h || tx === vault.x - 1 || tx === vault.x + vault.w;
      if (onRing && tiles[ty]?.[tx] === Tile.Floor) doors.push({ tx, ty });
    }
  }
  return doors;
}

export function isWalkable(t: Tile | undefined): boolean {
  return t === Tile.Floor;
}

/** Tiles reachable on foot from `from`, 4-way movement. */
export function floodFill(tiles: Tile[][], from: TilePoint): boolean[][] {
  const seen = tiles.map((row) => row.map(() => false));
  const stack: TilePoint[] = [from];
  while (stack.length) {
    const { tx, ty } = stack.pop()!;
    if (seen[ty]?.[tx] !== false || !isWalkable(tiles[ty][tx])) continue;
    seen[ty][tx] = true;
    stack.push({ tx: tx + 1, ty }, { tx: tx - 1, ty }, { tx, ty: ty + 1 }, { tx, ty: ty - 1 });
  }
  return seen;
}

function bfsTileDistances(tiles: Tile[][], from: TilePoint): number[][] {
  const dist = tiles.map((row) => row.map(() => Infinity));
  dist[from.ty][from.tx] = 0;
  const queue: TilePoint[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const { tx, ty } = queue[i];
    for (const [ox, oy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = tx + ox;
      const ny = ty + oy;
      if (isWalkable(tiles[ny]?.[nx]) && dist[ny][nx] === Infinity) {
        dist[ny][nx] = dist[ty][tx] + 1;
        queue.push({ tx: nx, ty: ny });
      }
    }
  }
  return dist;
}

function tileDist(dist: number[][], p: TilePoint): number {
  return dist[p.ty][p.tx];
}

const keyOf = (p: TilePoint) => `${p.tx},${p.ty}`;

function randomFreeTile(rng: Rng, room: Room, occupied: Set<string>, margin = 1): TilePoint | null {
  for (let i = 0; i < 30; i++) {
    const p = {
      tx: rng.int(room.x + margin, room.x + room.w - 1 - margin),
      ty: rng.int(room.y + margin, room.y + room.h - 1 - margin),
    };
    if (!occupied.has(keyOf(p))) {
      occupied.add(keyOf(p));
      return p;
    }
  }
  return null;
}

function placeEnemies(
  rng: Rng,
  rooms: Room[],
  startRoom: number,
  vaultRoom: number,
  keyRoom: number,
  occupied: Set<string>,
): EnemySpawn[] {
  const spawns: EnemySpawn[] = [];
  // Shuffle the three kinds first so each one shows up at least once per run.
  const guaranteed: EnemyKind[] = rng.shuffle<EnemyKind>(['slime', 'bat', 'archer']);
  const pool: EnemyKind[] = ['slime', 'slime', 'bat', 'bat', 'archer'];
  for (const room of rooms) {
    if (room.id === startRoom || room.id === vaultRoom) continue;
    const area = room.w * room.h;
    let count = area > 48 ? 2 : 1;
    if (room.id === keyRoom) count += 2; // the key is guarded
    for (let i = 0; i < count; i++) {
      const p = randomFreeTile(rng, room, occupied);
      if (!p) continue;
      const kind = guaranteed.shift() ?? rng.pick(pool);
      spawns.push({ ...p, kind });
    }
  }
  return spawns;
}

function placeCoins(rng: Rng, rooms: Room[], vaultRoom: number, occupied: Set<string>): TilePoint[] {
  const coins: TilePoint[] = [];
  for (const room of rooms) {
    if (room.id === vaultRoom) continue;
    const n = rng.int(2, 4);
    for (let i = 0; i < n; i++) {
      const p = randomFreeTile(rng, room, occupied, 0);
      if (p) coins.push(p);
    }
  }
  return coins;
}

function placeTorches(rng: Rng, tiles: Tile[][], rooms: Room[]): TilePoint[] {
  const torches: TilePoint[] = [];
  for (const room of rooms) {
    const ty = room.y - 1;
    const spots: number[] = [];
    for (let tx = room.x + 1; tx < room.x + room.w - 1; tx++) {
      if (tiles[ty][tx] === Tile.Wall && tiles[ty + 1][tx] === Tile.Floor) spots.push(tx);
    }
    rng.shuffle(spots);
    const wanted = room.w >= 8 ? 2 : 1;
    const chosen: number[] = [];
    for (const tx of spots) {
      if (chosen.length >= wanted) break;
      if (chosen.every((c) => Math.abs(c - tx) >= 3)) chosen.push(tx);
    }
    for (const tx of chosen) torches.push({ tx, ty });
  }
  return torches;
}
