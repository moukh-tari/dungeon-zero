import Phaser from 'phaser';
import { buildTextures } from '../art/textures';

/** Draws all textures and registers animations, then shows the title. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    buildTextures(this);
    const anim = (key: string, texture: string, frames: number[], frameRate: number, repeat = -1) => {
      if (this.anims.exists(key)) return;
      this.anims.create({
        key,
        frames: frames.map((frame) => ({ key: texture, frame })),
        frameRate,
        repeat,
      });
    };
    anim('player-idle', 'player', [0], 1);
    anim('player-walk', 'player', [1, 0, 2, 0], 10);
    anim('slime-move', 'slime', [0, 1], 4);
    anim('bat-move', 'bat', [0, 1], 9);
    anim('archer-move', 'archer', [0], 1);
    anim('coin-spin', 'coin', [0, 1, 2, 3], 8);
    anim('torch-burn', 'torch', [0, 1, 2, 1], 7);
    anim('portal-swirl', 'portal', [0, 1, 2, 3], 8);
    anim('slash', 'slash', [0, 1, 2, 2], 22, 0);

    const params = new URLSearchParams(window.location.search);
    const seed = params.get('seed');
    if (params.has('play')) this.scene.start('Game', { seed: seed ? Number(seed) : undefined });
    else this.scene.start('Title');
  }
}
