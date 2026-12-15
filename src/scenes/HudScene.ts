import Phaser from 'phaser';
import { COLOR } from '../art/palette';
import { sfx } from '../audio/sfx';
import { DEPTH, EVENTS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { drawPanel, pixelText, type PixelText } from '../ui/widgets';

interface HudData {
  maxHp: number;
}

/**
 * Heads-up display drawn in its own scene so it never scrolls or zooms with
 * the world. Listens to events from the game scene.
 */
export class HudScene extends Phaser.Scene {
  private hearts: Phaser.GameObjects.Image[] = [];
  private coinText!: PixelText;
  private keyIcon!: Phaser.GameObjects.Image;
  private toastBox!: Phaser.GameObjects.Container;
  private toastText!: PixelText;
  private toastBg!: Phaser.GameObjects.Graphics;
  private toastTimer?: Phaser.Time.TimerEvent;
  private muteText!: PixelText;
  private maxHp = 6;

  constructor() {
    super('Hud');
  }

  create(data: HudData): void {
    this.maxHp = data.maxHp;
    const hearts = Math.ceil(this.maxHp / 2);
    const panelW = 10 + hearts * 9 + 36 + 14;
    const g = this.add.graphics();
    drawPanel(g, 3, 3, panelW, 16);

    this.hearts = [];
    for (let i = 0; i < hearts; i++) this.hearts.push(this.add.image(9 + i * 9, 7, 'heart', 0).setOrigin(0));

    const coinX = 9 + hearts * 9 + 4;
    this.add.image(coinX, 7, 'coinIcon').setOrigin(0);
    this.coinText = pixelText(this, coinX + 9, 8, '0', { color: COLOR.gold });

    this.add.image(panelW - 9, 7, 'keySlot').setOrigin(0);
    this.keyIcon = this.add.image(panelW - 9, 7, 'keyIcon').setOrigin(0).setVisible(false);

    this.muteText = pixelText(this, GAME_WIDTH - 5, 6, 'Muted', { color: COLOR.stone300, originX: 1 });
    this.muteText.container.setVisible(sfx.muted);

    this.toastBg = this.add.graphics();
    this.toastText = pixelText(this, 0, 0, '', { originX: 0.5 });
    this.toastBox = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT - 22, [this.toastBg, this.toastText.container]);
    this.toastBox.setAlpha(0).setDepth(DEPTH.ui);

    const game = this.scene.get('Game');
    const onHp = (hp: number) => this.setHp(hp);
    const onCoins = (n: number) => this.setCoins(n);
    const onKey = (has: boolean) => this.setKey(has);
    const onToast = (msg: string) => this.showToast(msg);
    game.events.on(EVENTS.hp, onHp);
    game.events.on(EVENTS.coins, onCoins);
    game.events.on(EVENTS.key, onKey);
    game.events.on(EVENTS.toast, onToast);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      game.events.off(EVENTS.hp, onHp);
      game.events.off(EVENTS.coins, onCoins);
      game.events.off(EVENTS.key, onKey);
      game.events.off(EVENTS.toast, onToast);
    });
  }

  private setHp(hp: number): void {
    this.hearts.forEach((heart, i) => {
      const left = hp - i * 2;
      const frame = left >= 2 ? 0 : left === 1 ? 1 : 2;
      if (Number(heart.frame.name) !== frame && frame > 0) {
        // Losing a heart: a quick pop so the eye catches it.
        this.tweens.add({ targets: heart, y: 5, yoyo: true, duration: 80 });
      }
      heart.setFrame(frame);
    });
  }

  private setCoins(n: number): void {
    this.coinText.setText(String(n));
    if (n > 0) {
      this.tweens.add({ targets: this.coinText.container, y: 6, yoyo: true, duration: 70 });
    }
  }

  private setKey(has: boolean): void {
    this.keyIcon.setVisible(has);
    if (has) this.tweens.add({ targets: this.keyIcon, scale: { from: 2, to: 1 }, duration: 260, ease: 'Back.out' });
  }

  private showToast(message: string): void {
    this.muteText.container.setVisible(sfx.muted);
    this.toastText.setText(message);
    const w = message.length * 6 + 16;
    this.toastBg.clear();
    drawPanel(this.toastBg, -w / 2, -6, w, 18);
    this.toastText.container.setPosition(0, -1);
    this.toastTimer?.remove();
    this.tweens.killTweensOf(this.toastBox);
    this.toastBox.setAlpha(1);
    this.toastTimer = this.time.delayedCall(2600, () => {
      this.tweens.add({ targets: this.toastBox, alpha: 0, duration: 300 });
    });
  }
}
