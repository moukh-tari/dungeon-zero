import Phaser from 'phaser';
import { SHORTSWORD, applyHit, createHealth, isDead, type Health, type WeaponDef } from '../combat/combat';
import { DEPTH, PLAYER } from '../config';
import { facingFromVelocity, inputToVelocity, type MoveInput } from './movement';

export interface PlayerKeys {
  up: Phaser.Input.Keyboard.Key[];
  down: Phaser.Input.Keyboard.Key[];
  left: Phaser.Input.Keyboard.Key[];
  right: Phaser.Input.Keyboard.Key[];
  attack: Phaser.Input.Keyboard.Key[];
}

/** A swing pressed this long before the cooldown ends still happens. */
const ATTACK_BUFFER_MS = 160;

/**
 * The hero. Owns input, movement, facing, the swing cooldown and health.
 * Deciding what a swing hits is the game scene's job (combat lives there).
 */
export class Player extends Phaser.Physics.Arcade.Sprite {
  readonly weapon: WeaponDef = SHORTSWORD;
  health: Health = createHealth(PLAYER.maxHp);
  /** Swing direction in radians; 0 is right. */
  facing = 0;
  private nextAttackAt = 0;
  private attackQueuedAt = Number.NEGATIVE_INFINITY;
  private knockbackUntil = 0;
  private readonly shadow: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'player', 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 0.75);
    const body = this.body as Phaser.Physics.Arcade.Body;
    // Feet-sized body: the head can overlap walls above, which reads right in 3/4 view.
    body.setSize(8, 6).setOffset(4, 9);
    body.setCollideWorldBounds(true);
    this.shadow = scene.add.image(x, y, 'shadow').setDepth(DEPTH.actors - 1);
  }

  get alive(): boolean {
    return !isDead(this.health);
  }

  /** Centre of the body, used for combat and AI distance checks. */
  get center(): { x: number; y: number } {
    const b = this.body as Phaser.Physics.Arcade.Body;
    return { x: b.center.x, y: b.center.y };
  }

  readMoveInput(keys: PlayerKeys): MoveInput {
    const down = (list: Phaser.Input.Keyboard.Key[]) => list.some((k) => k.isDown);
    return { up: down(keys.up), down: down(keys.down), left: down(keys.left), right: down(keys.right) };
  }

  /** Returns true when a swing starts this frame. */
  tick(time: number, keys: PlayerKeys): boolean {
    this.shadow.setPosition(this.x, this.y + 1);
    this.setDepth(DEPTH.actors + this.y);
    if (!this.alive) return false;

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (time >= this.knockbackUntil) {
      const v = inputToVelocity(this.readMoveInput(keys), PLAYER.speed);
      body.setVelocity(v.x, v.y);
      this.facing = facingFromVelocity(v, this.facing);
      if (v.x !== 0) this.setFlipX(v.x < 0);
      if (v.x !== 0 || v.y !== 0) this.anims.play('player-walk', true);
      else this.anims.play('player-idle', true);
    }

    // Blink while invulnerable after a hit.
    const invulnerable = time < this.health.invulnerableUntil;
    this.setAlpha(invulnerable && Math.floor(time / 70) % 2 === 0 ? 0.35 : 1);

    const queued = time - this.attackQueuedAt <= ATTACK_BUFFER_MS;
    if (queued && time >= this.nextAttackAt) {
      this.attackQueuedAt = Number.NEGATIVE_INFINITY;
      this.nextAttackAt = time + this.weapon.cooldownMs;
      return true;
    }
    return false;
  }

  /** Called from the attack key's down event. The next tick swings if the cooldown allows. */
  queueAttack(time: number): void {
    if (this.alive) this.attackQueuedAt = time;
  }

  /** Applies damage and knockback. Returns false if the hit was ignored (i-frames). */
  takeHit(amount: number, time: number, push: { x: number; y: number }): boolean {
    const result = applyHit(this.health, amount, time, PLAYER.invulnerableMs);
    if (!result.applied) return false;
    this.health = result.health;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(push.x, push.y);
    this.knockbackUntil = time + 140;
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.clearTint());
    if (result.died) {
      body.setVelocity(0, 0);
      this.anims.stop();
    }
    return true;
  }

  override destroy(fromScene?: boolean): void {
    this.shadow.destroy();
    super.destroy(fromScene);
  }
}
