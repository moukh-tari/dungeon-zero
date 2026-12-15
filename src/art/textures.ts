import Phaser from 'phaser';
import { Rng } from '../core/rng';
import { FONT_CHARS, GLYPH_H, GLYPH_W, glyphRows } from './font';
import { PALETTE } from './palette';
import { SPRITES, type SpriteFrames } from './sprites';

/** Frame indexes inside the generated 'tiles' texture. */
export const TileFrame = {
  Void: 0,
  Floor: 1, // 1..4 are plain floor variants
  FloorMoss: 5,
  FloorCrack: 6,
  WallTop: 7,
  WallFace: 8,
  WallFaceAlt: 9,
  Door: 10,
  FloorShadow: 11, // floor directly under a wall face
} as const;
const TILE_FRAMES = 12;
const T = 16;

export const FONT_KEY = 'pixel';

/**
 * Draws every texture the game uses onto canvases and registers them with
 * Phaser. Nothing is loaded from disk, so the game has no external art.
 */
export function buildTextures(scene: Phaser.Scene): void {
  for (const [key, frames] of Object.entries(SPRITES)) addSheet(scene, key, frames);
  addTiles(scene);
  addFont(scene);
  addLight(scene);
  addPortal(scene);
  addSlash(scene);
  addPixel(scene, 'px', 2);
  addPixel(scene, 'px1', 1);
  addShadow(scene);
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function drawRows(ctx: CanvasRenderingContext2D, rows: string[], ox: number, oy: number): void {
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      ctx.fillStyle = PALETTE[ch];
      ctx.fillRect(ox + x, oy + y, 1, 1);
    });
  });
}

/** Adds a canvas texture and slices it into numbered frames left to right. */
function registerFrames(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement, fw: number, fh: number, count: number) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.addCanvas(key, canvas);
  if (!tex) throw new Error(`Could not create texture ${key}`);
  for (let i = 0; i < count; i++) tex.add(i, 0, i * fw, 0, fw, fh);
}

function addSheet(scene: Phaser.Scene, key: string, frames: SpriteFrames): void {
  const fh = frames[0].length;
  const fw = frames[0][0].length;
  const [canvas, ctx] = makeCanvas(fw * frames.length, fh);
  frames.forEach((rows, i) => drawRows(ctx, rows, i * fw, 0));
  registerFrames(scene, key, canvas, fw, fh, frames.length);
}

function px(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = PALETTE[color] ?? color;
  ctx.fillRect(x, y, w, h);
}

function addTiles(scene: Phaser.Scene): void {
  const [canvas, ctx] = makeCanvas(T * TILE_FRAMES, T);
  const rng = new Rng(7);

  const floor = (ox: number, variant: number) => {
    px(ctx, 'f', ox, 0, T, T);
    // Two rows of flagstones with offset joints.
    const split = variant % 2 === 0 ? 7 : 8;
    px(ctx, 's', ox, split, T, 1);
    px(ctx, 's', ox, 15, T, 1);
    const j1 = 3 + variant * 2;
    const j2 = (j1 + 8) % 16;
    px(ctx, 's', ox + j1, 0, 1, split);
    px(ctx, 's', ox + j2, split + 1, 1, 15 - split - 1);
    // Light top edges on each slab, dark specks.
    px(ctx, 'l', ox, split + 1, T, 1);
    px(ctx, 'l', ox + j1 + 1, 0, 3, 1);
    for (let i = 0; i < 6; i++) px(ctx, rng.chance(0.5) ? 's' : 'l', ox + rng.int(0, 15), rng.int(0, 15));
  };

  px(ctx, 'k', 0, 0, T, T); // void
  for (let v = 0; v < 4; v++) floor(T * (TileFrame.Floor + v), v);

  floor(T * TileFrame.FloorMoss, 1);
  for (let i = 0; i < 18; i++) {
    const x = rng.int(1, 9) + rng.int(0, 5);
    const y = rng.int(4, 14);
    px(ctx, rng.chance(0.6) ? 'n' : 'm', T * TileFrame.FloorMoss + x, y);
  }

  floor(T * TileFrame.FloorCrack, 2);
  const cx = T * TileFrame.FloorCrack;
  [[3, 3], [4, 4], [5, 4], [6, 5], [6, 6], [7, 7], [8, 7], [9, 8], [9, 9], [10, 10], [6, 4], [5, 3]].forEach(([x, y]) =>
    px(ctx, 'd', cx + x, y),
  );

  // Wall top: what you see of rock from above. Dark, with faint texture.
  const wt = T * TileFrame.WallTop;
  px(ctx, 'd', wt, 0, T, T);
  for (let i = 0; i < 10; i++) px(ctx, rng.chance(0.5) ? 's' : 'k', wt + rng.int(0, 15), rng.int(0, 15));

  // Wall face: brick courses facing the camera.
  const face = (ox: number, alt: boolean) => {
    px(ctx, 's', ox, 0, T, T);
    px(ctx, 'l', ox, 0, T, 1); // lip catching torch light
    for (let row = 0; row < 4; row++) {
      const y = 1 + row * 4;
      px(ctx, 'k', ox, y + 3, T, 1);
      const offset = (row + (alt ? 1 : 0)) % 2 === 0 ? 0 : 4;
      for (let x = offset; x < T; x += 8) px(ctx, 'k', ox + x, y, 1, 3);
      for (let x = offset + 1; x < T; x += 8) px(ctx, 'f', ox + x, y, 6, 1);
    }
    px(ctx, 'k', ox, 15, T, 1);
    if (alt) {
      px(ctx, 'n', ox + 2, 12, 3, 1);
      px(ctx, 'm', ox + 3, 11, 1, 1);
    }
  };
  face(T * TileFrame.WallFace, false);
  face(T * TileFrame.WallFaceAlt, true);

  // Vault door: dark planks with iron bands and a keyhole.
  const dx = T * TileFrame.Door;
  px(ctx, 'k', dx, 0, T, T);
  px(ctx, 'E', dx + 1, 1, 14, 15);
  for (let x = 1; x < 15; x += 3) px(ctx, 'e', dx + x, 1, 2, 15);
  px(ctx, 'i', dx + 1, 3, 14, 2);
  px(ctx, 'i', dx + 1, 11, 14, 2);
  px(ctx, 'I', dx + 1, 3, 14, 1);
  px(ctx, 'I', dx + 1, 11, 14, 1);
  for (const y of [4, 12]) {
    px(ctx, 'k', dx + 2, y, 1, 1);
    px(ctx, 'k', dx + 13, y, 1, 1);
  }

  // Floor with the shadow a wall face casts on it.
  floor(T * TileFrame.FloorShadow, 0);
  ctx.fillStyle = 'rgba(13,11,20,0.55)';
  ctx.fillRect(T * TileFrame.FloorShadow, 0, T, 4);
  ctx.fillStyle = 'rgba(13,11,20,0.3)';
  ctx.fillRect(T * TileFrame.FloorShadow, 4, T, 2);

  registerFrames(scene, 'tiles', canvas, T, T, TILE_FRAMES);
}

function addFont(scene: Phaser.Scene): void {
  const cw = GLYPH_W + 1;
  const ch = GLYPH_H + 1;
  const [canvas, ctx] = makeCanvas(cw * FONT_CHARS.length, ch);
  ctx.fillStyle = '#ffffff';
  [...FONT_CHARS].forEach((c, i) => {
    glyphRows(c).forEach((row, y) => {
      [...row].forEach((bit, x) => {
        if (bit === '#') ctx.fillRect(i * cw + x, y, 1, 1);
      });
    });
  });
  if (scene.textures.exists(FONT_KEY)) scene.textures.remove(FONT_KEY);
  scene.textures.addCanvas(FONT_KEY, canvas);
  const data = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: FONT_KEY,
    width: cw,
    height: ch,
    chars: FONT_CHARS,
    charsPerRow: FONT_CHARS.length,
    'spacing.x': 0,
    'spacing.y': 0,
    'offset.x': 0,
    'offset.y': 0,
    lineSpacing: 2,
  });
  scene.cache.bitmapFont.add(FONT_KEY, data);
}

/** Soft radial falloff used to cut light out of the darkness layer. */
function addLight(scene: Phaser.Scene): void {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  if (scene.textures.exists('light')) scene.textures.remove('light');
  scene.textures.addCanvas('light', canvas);
}

/** Four frames of a swirling ring, stepped by pixel so it stays crisp. */
function addPortal(scene: Phaser.Scene): void {
  const s = 24;
  const frames = 4;
  const [canvas, ctx] = makeCanvas(s * frames, s);
  for (let f = 0; f < frames; f++) {
    const ox = f * s;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const dx = (x + 0.5 - s / 2) / (s / 2);
        const dy = (y + 0.5 - s / 2) / (s / 2.4);
        const r = Math.hypot(dx, dy);
        if (r > 1) continue;
        const a = Math.atan2(dy, dx);
        const swirl = Math.sin(a * 3 + r * 7 - (f * Math.PI) / 2);
        let color: string;
        if (r > 0.86) color = 'k';
        else if (r < 0.3) color = swirl > 0 ? 'C' : 'w';
        else if (swirl > 0.35) color = 'C';
        else if (swirl > -0.4) color = 'c';
        else color = '#2a7f86';
        px(ctx, color, ox + x, y);
      }
    }
  }
  registerFrames(scene, 'portal', canvas, s, s, frames);
}

/** A crescent used for the sword swing; rotated to face the swing direction. */
function addSlash(scene: Phaser.Scene): void {
  const s = 32;
  const frames = 3;
  const [canvas, ctx] = makeCanvas(s * frames, s);
  for (let f = 0; f < frames; f++) {
    const ox = f * s;
    const sweep = [0.45, 1, 0.8][f];
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const dx = x + 0.5 - s / 2;
        const dy = y + 0.5 - s / 2;
        const r = Math.hypot(dx, dy);
        const a = Math.atan2(dy, dx);
        // Arc from -60deg to +60deg around +x, revealed over frames.
        const start = -Math.PI / 3;
        const end = start + (Math.PI * 2 * sweep) / 3;
        if (a < start || a > end) continue;
        const inner = f === 2 ? 11 : 9;
        if (r < inner || r > 15) continue;
        const edge = r > 13.5;
        px(ctx, edge ? 'w' : f === 2 ? 'B' : 'I', ox + x, y);
      }
    }
  }
  registerFrames(scene, 'slash', canvas, s, s, frames);
}

function addPixel(scene: Phaser.Scene, key: string, size: number): void {
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
}

function addShadow(scene: Phaser.Scene): void {
  const [canvas, ctx] = makeCanvas(12, 4);
  ctx.fillStyle = 'rgba(13,11,20,0.55)';
  ctx.fillRect(2, 0, 8, 4);
  ctx.fillRect(0, 1, 12, 2);
  if (scene.textures.exists('shadow')) scene.textures.remove('shadow');
  scene.textures.addCanvas('shadow', canvas);
}
