import Phaser from 'phaser';
import { applyHit, createHealth, isDead, type Health } from '../combat/combat';
import { DEPTH, ENEMY_INVULNERABLE_MS } from '../config';
import type { Rng } from '../core/rng';
import { EnemyBrain, type BrainInput, type BrainOutput } from './brain';
import type { EnemyDef } from './types';

/**
 * Phaser side of an enemy: sprite, physics body and visual telegraphs.
 * Decisions come from EnemyBrain; this class only applies them.
 */
export class Enemy extends Phaser.Physics.Arcade.Sprite {
  readonly brain: EnemyBrain;
  health: Health;
  private readonly shadow: Phaser.GameObjects.Image;
  private lastState = '';

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly def: EnemyDef,
    rng: Rng,
  ) {
    super(scene, x, y, def.kind, 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.brain = new EnemyBrain(def, rng);
    this.health = createHealth(def.maxHp);
    this.setOrigin(0.5, 0.75);
    const body = this.body as Phaser.Physics.Arcade.Body;
    const size = def.radius * 2;
    body.setSize(size, size - 2).setOffset(8 - def.radius, 14 - size);
    body.setCollideWorldBounds(true);
    body.setDrag(def.kind === 'bat' ? 260 : 420);
    this.shadow = scene.add.image(x, y, 'shadow').setDepth(DEPTH.actors - 1);
    if (def.kind === 'bat') this.shadow.setScale(0.7).setAlpha(0.6);
    this.anims.play(`${def.kind}-move`);
  }

  get alive(): boolean {
    return !isDead(this.health);
  }

  get center(): { x: number; y: number } {
    const b = this.body as Phaser.Physics.Arcade.Body;
    return { x: b.center.x, y: b.center.y };
  }

  think(input: Omit<BrainInput, 'self'>): BrainOutput {
    const out = this.brain.update({ ...input, self: this.center });
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (out.velocity) body.setVelocity(out.velocity.x, out.velocity.y);

    // Face the player while fighting, otherwise face the direction of travel.
    const dx = out.state === 'wander' ? body.velocity.x : input.player.x - this.center.x;
    if (Math.abs(dx) > 1) this.setFlipX(dx < 0);
    this.applyStateVisuals(out.state, input.now);

    this.setDepth(DEPTH.actors + this.y);
    const hover = this.def.kind === 'bat' ? Math.sin(input.now / 140 + this.x) * 2 - 3 : 0;
    this.setDisplayOrigin(8, 12 - hover);
    this.shadow.setPosition(this.x, this.y + 1);
    return out;
  }

  private applyStateVisuals(state: string, now: number): void {
    if (state === this.lastState && state !== 'windup') return;
    this.lastState = state;
    switch (state) {
      case 'windup':
        // Telegraph: a pulsing pale tint so the player can read the incoming attack.
        if (Math.floor(now / 80) % 2 === 0) this.setTint(0xfff3b0);
        else this.clearTint();
        if (this.def.kind === 'archer') {
          this.anims.stop();
          this.setFrame(1);
        }
        if (this.def.kind === 'slime') this.setScale(1.12, 0.86);
        break;
      case 'attack':
        this.clearTint();
        this.setScale(1, 1);
        if (this.def.kind === 'slime') this.setScale(0.9, 1.12);
        break;
      case 'hurt':
        break;
      case 'dead':
        break;
      default:
        this.clearTint();
        this.setScale(1, 1);
        if (!this.anims.isPlaying) this.anims.play(`${this.def.kind}-move`);
    }
  }

  /** Returns 'ignored', 'hit' or 'killed'. */
  takeHit(amount: number, now: number, push: { x: number; y: number }): 'ignored' | 'hit' | 'killed' {
    const result = applyHit(this.health, amount, now, ENEMY_INVULNERABLE_MS);
    if (!result.applied) return 'ignored';
    this.health = result.health;
    const body = this.body as Phaser.Physics.Arcade.Body;
    const poised = this.brain.hasPoise && !result.died;
    // A committed attack shrugs off knockback; otherwise the hit shoves the enemy back.
    if (!poised) {
      body.setVelocity(push.x, push.y);
      this.setScale(1, 1);
    }
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(90, () => {
      if (this.active) this.clearTint();
    });
    if (result.died) {
      this.brain.onDeath(now);
      return 'killed';
    }
    if (this.brain.onHit(now)) this.lastState = 'hurt';
    return 'hit';
  }

  override destroy(fromScene?: boolean): void {
    this.shadow.destroy();
    super.destroy(fromScene);
  }
}
