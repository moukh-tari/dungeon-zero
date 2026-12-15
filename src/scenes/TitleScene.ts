import Phaser from 'phaser';
import { COLOR } from '../art/palette';
import { sfx } from '../audio/sfx';
import { GAME_HEIGHT, GAME_WIDTH, prefersReducedMotion } from '../config';
import { Lighting } from '../fx/lighting';
import { Particles } from '../fx/particles';
import { pixelText } from '../ui/widgets';

export class TitleScene extends Phaser.Scene {
  private lighting?: Lighting;
  private starting = false;

  constructor() {
    super('Title');
  }

  create(): void {
    this.starting = false;
    const cx = GAME_WIDTH / 2;
    this.cameras.main.setBackgroundColor(COLOR.void);

    // A strip of wall and floor so the torches have something to light.
    for (let x = 0; x < GAME_WIDTH; x += 16) {
      for (let y = 0; y < GAME_HEIGHT; y += 16) {
        const frame = y < 80 ? 7 : y < 96 ? 8 + ((x / 16) % 2) : y === 96 ? 11 : 1 + ((x / 16 + y / 16) % 4);
        this.add.image(x, y, 'tiles', frame).setOrigin(0);
      }
    }

    const density = prefersReducedMotion() ? 0.5 : 1;
    const particles = new Particles(this, density);
    particles.follow(cx, GAME_HEIGHT / 2);
    this.lighting = new Lighting(this, 0.9);

    for (const tx of [56, GAME_WIDTH - 56]) {
      this.add.sprite(tx, 86, 'torch').setOrigin(0.5, 0.5).play('torch-burn');
      this.lighting.add({ x: tx, y: 82, radius: 74, intensity: 1, tint: COLOR.torch, flicker: 0.14, phase: tx });
      particles.embers(tx, 80);
    }

    const portal = this.add.sprite(cx, 122, 'portal').setScale(2).play('portal-swirl');
    this.lighting.add({ x: cx, y: 122, radius: 90, intensity: 1, tint: COLOR.portal, flicker: 0.05 });
    particles.portalMotes(cx, 122);
    this.tweens.add({ targets: portal, scaleX: 2.1, scaleY: 2.1, yoyo: true, repeat: -1, duration: 1400, ease: 'Sine.inOut' });

    pixelText(this, cx, 22, 'Dungeon', { scale: 3, originX: 0.5 }).container.setDepth(9000);
    pixelText(this, cx, 48, 'Zero', { scale: 3, originX: 0.5 }).container.setDepth(9000);

    const prompt = pixelText(this, cx, 150, 'Press Enter to descend', { color: COLOR.torch, originX: 0.5 });
    prompt.container.setDepth(9000);
    this.tweens.add({ targets: prompt.container, alpha: 0.35, yoyo: true, repeat: -1, duration: 900, ease: 'Sine.inOut' });

    pixelText(this, cx, 166, 'Move: WASD or arrows   Swing: Space or J   Mute: M', {
      color: COLOR.stone300,
      originX: 0.5,
    }).container.setDepth(9000);

    const kb = this.input.keyboard!;
    kb.on('keydown', () => sfx.unlock());
    kb.once('keydown-ENTER', () => this.begin());
    kb.once('keydown-SPACE', () => this.begin());
    kb.on('keydown-M', () => sfx.toggleMute());
    this.input.once('pointerdown', () => this.begin());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.lighting?.destroy();
      kb.removeAllListeners();
    });
  }

  override update(time: number): void {
    this.lighting?.update(time);
  }

  private begin(): void {
    if (this.starting) return;
    this.starting = true;
    sfx.unlock();
    sfx.play('portal');
    this.cameras.main.fadeOut(400, 13, 11, 20);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Game'));
  }
}
