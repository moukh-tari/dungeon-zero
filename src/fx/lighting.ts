import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, DEPTH } from '../config';

export interface LightSource {
  x: number;
  y: number;
  /** Radius in px at full strength. */
  radius: number;
  /** 0..1, how much darkness the light removes at its centre. */
  intensity: number;
  /** Colour of the additive glow drawn under the darkness; omit for none. */
  tint?: number;
  /** Per-light flicker. 0 for a steady light. */
  flicker?: number;
  /** Random phase so neighbouring torches do not pulse together. */
  phase?: number;
}

const LIGHT_TEX_SIZE = 128;

/**
 * Darkness layer with lights cut out of it. A screen-sized render texture is
 * filled with near-black every frame, then each visible light erases a soft
 * circle. Coloured glows are separate additive sprites in the world, so the
 * torch light reads warm and the portal reads cold.
 */
export class Lighting {
  private readonly darkness: Phaser.GameObjects.RenderTexture;
  private readonly stamp: Phaser.GameObjects.Image;
  private readonly lights = new Set<LightSource>();
  private readonly glows = new Map<LightSource, Phaser.GameObjects.Image>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly ambient = 0.93,
  ) {
    this.darkness = scene.add
      .renderTexture(0, 0, GAME_WIDTH, GAME_HEIGHT)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(DEPTH.darkness);
    this.stamp = scene.make.image({ key: 'light', add: false }).setOrigin(0.5);
  }

  add(light: LightSource): LightSource {
    this.lights.add(light);
    if (light.tint !== undefined) {
      const glow = this.scene.add
        .image(light.x, light.y, 'light')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(light.tint)
        .setAlpha(0.32)
        .setDepth(DEPTH.fxOver);
      this.glows.set(light, glow);
    }
    return light;
  }

  remove(light: LightSource): void {
    this.lights.delete(light);
    this.glows.get(light)?.destroy();
    this.glows.delete(light);
  }

  update(time: number): void {
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    this.darkness.clear();
    this.darkness.fill(0x07060c, this.ambient);

    for (const light of this.lights) {
      const flick = light.flicker
        ? 1 + Math.sin(time / 90 + (light.phase ?? 0)) * light.flicker * 0.5 + Math.sin(time / 37 + (light.phase ?? 0) * 3) * light.flicker * 0.3
        : 1;
      const r = light.radius * flick;
      const glow = this.glows.get(light);
      if (glow) {
        glow.setPosition(light.x, light.y).setScale((r * 2.2) / LIGHT_TEX_SIZE);
      }
      if (light.x + r < view.x || light.x - r > view.right || light.y + r < view.y || light.y - r > view.bottom) continue;
      this.stamp.setScale((r * 2) / LIGHT_TEX_SIZE).setAlpha(Math.min(1, light.intensity * (0.92 + (flick - 1))));
      this.darkness.erase(this.stamp, Math.round(light.x - view.x), Math.round(light.y - view.y));
    }
  }

  destroy(): void {
    this.darkness.destroy();
    this.stamp.destroy();
    for (const g of this.glows.values()) g.destroy();
    this.glows.clear();
    this.lights.clear();
  }
}
