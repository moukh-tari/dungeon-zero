import Phaser from 'phaser';
import { FONT_KEY } from '../art/textures';
import { toFontText } from '../art/font';
import { COLOR } from '../art/palette';

export interface TextOptions {
  color?: number;
  scale?: number;
  /** 0 = left, 0.5 = centre, 1 = right. */
  originX?: number;
  originY?: number;
  shadow?: boolean;
}

/**
 * Crisp pixel text in the game's own font. A one-pixel drop shadow keeps it
 * readable over the lit floor.
 */
export function pixelText(scene: Phaser.Scene, x: number, y: number, text: string, opts: TextOptions = {}) {
  const { color = COLOR.bone, scale = 1, originX = 0, originY = 0, shadow = true } = opts;
  const container = scene.add.container(x, y);
  const content = toFontText(text);
  if (shadow) {
    const s = scene.add.bitmapText(scale, scale, FONT_KEY, content).setScale(scale).setTint(COLOR.void);
    s.setOrigin(originX, originY);
    container.add(s);
  }
  const main = scene.add.bitmapText(0, 0, FONT_KEY, content).setScale(scale).setTint(color);
  main.setOrigin(originX, originY);
  container.add(main);
  return {
    container,
    setText(next: string) {
      const t = toFontText(next);
      container.each((child: Phaser.GameObjects.GameObject) => (child as Phaser.GameObjects.BitmapText).setText(t));
    },
    setColor(c: number) {
      main.setTint(c);
    },
  };
}

export type PixelText = ReturnType<typeof pixelText>;

/**
 * The retro RPG panel: void outline, two-tone torch border with notched
 * corners, and a dark stone fill.
 */
export function drawPanel(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, alpha = 0.94): void {
  g.fillStyle(COLOR.void, 1);
  g.fillRect(x + 1, y, w - 2, h);
  g.fillRect(x, y + 1, w, h - 2);
  g.fillStyle(0x8a5a22, 1); // torch, shaded
  g.fillRect(x + 2, y + 1, w - 4, h - 2);
  g.fillRect(x + 1, y + 2, w - 2, h - 4);
  g.fillStyle(COLOR.torch, 1);
  g.fillRect(x + 2, y + 1, w - 4, 1);
  g.fillRect(x + 1, y + 2, 1, h - 4);
  g.fillStyle(COLOR.void, 1);
  g.fillRect(x + 2, y + 2, w - 4, h - 4);
  g.fillStyle(0x17131f, alpha);
  g.fillRect(x + 3, y + 3, w - 6, h - 6);
  g.fillStyle(COLOR.stone700, alpha);
  g.fillRect(x + 3, y + 3, w - 6, 1);
}
