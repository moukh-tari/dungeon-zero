import Phaser from 'phaser';
import { COLOR } from '../art/palette';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { formatTime, type RunSummary } from '../core/run';
import { drawPanel, pixelText } from '../ui/widgets';

/** Death and victory card, drawn over the frozen dungeon. */
export class EndScene extends Phaser.Scene {
  private leaving = false;

  constructor() {
    super('End');
  }

  create(summary: RunSummary): void {
    this.leaving = false;
    const escaped = summary.outcome === 'escaped';
    const cx = GAME_WIDTH / 2;

    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, COLOR.void, 0).setOrigin(0);
    this.tweens.add({ targets: shade, fillAlpha: 0.6, duration: 400 });

    const w = 200;
    const h = 118;
    const x = cx - w / 2;
    const y = (GAME_HEIGHT - h) / 2;
    const card = this.add.container(0, 0);
    const g = this.add.graphics();
    drawPanel(g, x, y, w, h);
    card.add(g);

    const title = pixelText(this, cx, y + 12, escaped ? 'You escaped' : 'You died', {
      scale: 2,
      originX: 0.5,
      color: escaped ? COLOR.portal : COLOR.blood,
    });
    const subtitle = pixelText(
      this,
      cx,
      y + 32,
      escaped ? 'The portal closes behind you.' : 'The dungeon keeps its key a while longer.',
      { originX: 0.5, color: COLOR.boneShade },
    );
    card.add([title.container, subtitle.container]);

    const rows: [string, string][] = [
      ['Time', formatTime(summary.timeMs)],
      ['Coins', String(summary.coins)],
      ['Monsters slain', `${summary.kills} / ${summary.totalEnemies}`],
      ['Dungeon seed', String(summary.seed)],
    ];
    rows.forEach(([label, value], i) => {
      const ry = y + 50 + i * 11;
      card.add(pixelText(this, x + 16, ry, label, { color: COLOR.stone300 }).container);
      card.add(pixelText(this, x + w - 16, ry, value, { originX: 1 }).container);
    });

    const prompt = pixelText(this, cx, y + h - 18, 'R: new dungeon    T: title', { originX: 0.5, color: COLOR.torch });
    card.add(prompt.container);
    this.tweens.add({ targets: prompt.container, alpha: 0.4, yoyo: true, repeat: -1, duration: 900, delay: 600 });

    card.setAlpha(0).setY(8);
    this.tweens.add({ targets: card, alpha: 1, y: 0, duration: 350, delay: 150, ease: 'Quad.out' });

    const kb = this.input.keyboard!;
    kb.once('keydown-R', () => this.leave('Game'));
    kb.once('keydown-ENTER', () => this.leave('Game'));
    kb.once('keydown-T', () => this.leave('Title'));
    this.input.once('pointerdown', () => this.leave('Game'));
  }

  private leave(target: 'Game' | 'Title'): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.stop('Game');
    this.scene.start(target);
  }
}
