import type { Rng } from '../core/rng';
import { distance, normalize, type Vec2 } from '../core/vec';
import type { EnemyDef } from './types';

/**
 * Enemy behaviour as a small state machine, kept free of Phaser so it can be
 * unit tested. The game feeds it positions every frame and applies the
 * velocity and actions it returns.
 *
 *   wander ──sees player──▶ chase ──in range──▶ windup ──▶ attack ──▶ recover ─┐
 *     ▲                       │  ▲                                             │
 *     └──lost player / leash──┘  └─────────────────────────────────────────────┘
 *   any state ──hit──▶ hurt ──▶ chase          any state ──hp 0──▶ dead
 */
export type BrainState = 'wander' | 'chase' | 'windup' | 'attack' | 'recover' | 'hurt' | 'dead';

export interface BrainInput {
  now: number;
  self: Vec2;
  player: Vec2;
  /** True when nothing solid sits between the enemy and the player. */
  canSeePlayer: boolean;
  playerAlive: boolean;
}

export interface ShootAction {
  type: 'shoot';
  direction: Vec2;
}

export interface BrainOutput {
  state: BrainState;
  /** Desired velocity in px/s. `null` means leave the body's velocity alone (knockback). */
  velocity: Vec2 | null;
  action: ShootAction | null;
}

/** How long a chasing enemy keeps hunting without seeing the player. */
export const LOSE_SIGHT_MS = 2500;
const WANDER_SPEED_FACTOR = 0.35;
const SLIME_HOP_MOVE_MS = 360;
const SLIME_HOP_REST_MS = 240;

const ZERO: Vec2 = { x: 0, y: 0 };

export class EnemyBrain {
  private _state: BrainState = 'wander';
  private stateStartedAt = 0;
  private lastSeenAt = Number.NEGATIVE_INFINITY;
  private wanderDir: Vec2 = ZERO;
  private wanderUntil = 0;
  private attackDir: Vec2 = { x: 1, y: 0 };
  private firedThisAttack = false;

  constructor(
    readonly def: EnemyDef,
    private readonly rng: Rng,
  ) {}

  get state(): BrainState {
    return this._state;
  }

  /**
   * Called when a weapon lands. Staggers the enemy unless it is mid-attack:
   * windups and attacks have poise, so the player cannot stun-lock an enemy
   * and has to dodge the telegraphed attack instead. Returns true on stagger.
   */
  onHit(now: number): boolean {
    if (this._state === 'dead') return false;
    this.lastSeenAt = now; // getting hit tells you where the player is
    if (this.hasPoise) return false;
    this.enter('hurt', now);
    return true;
  }

  /** True while an attack is committed and cannot be interrupted. */
  get hasPoise(): boolean {
    return this._state === 'windup' || this._state === 'attack';
  }

  onDeath(now: number): void {
    this.enter('dead', now);
  }

  update(input: BrainInput): BrainOutput {
    const { now } = input;
    const dist = distance(input.self, input.player);
    const sees = input.playerAlive && input.canSeePlayer;
    if (sees && dist <= this.def.leashRange) this.lastSeenAt = now;
    const elapsed = now - this.stateStartedAt;

    switch (this._state) {
      case 'dead':
        return this.out(ZERO);

      case 'hurt':
        if (elapsed >= this.def.hurtMs) {
          this.enter(input.playerAlive ? 'chase' : 'wander', now);
          return this.update(input);
        }
        return this.out(null);

      case 'wander':
        if (sees && dist <= this.def.senseRange) {
          this.enter('chase', now);
          return this.update(input);
        }
        return this.out(this.wander(now));

      case 'chase': {
        if (!input.playerAlive || dist > this.def.leashRange || now - this.lastSeenAt > LOSE_SIGHT_MS) {
          this.enter('wander', now);
          return this.out(ZERO);
        }
        if (sees && dist <= this.def.attackRange && this.tooCloseForArcher(dist) === false) {
          this.enter('windup', now);
          return this.out(ZERO);
        }
        return this.out(this.chaseVelocity(input, dist, elapsed));
      }

      case 'windup':
        // Keep aiming during the windup; the direction locks when the attack starts.
        this.attackDir = normalize({ x: input.player.x - input.self.x, y: input.player.y - input.self.y });
        if (elapsed >= this.def.windupMs) {
          this.enter('attack', now);
          return this.update(input);
        }
        return this.out(ZERO);

      case 'attack': {
        if (elapsed >= this.def.attackMs) {
          this.enter('recover', now);
          return this.update(input);
        }
        if (this.def.kind === 'archer') {
          if (!this.firedThisAttack) {
            this.firedThisAttack = true;
            return this.out(ZERO, { type: 'shoot', direction: this.attackDir });
          }
          return this.out(ZERO);
        }
        const speed = this.def.speed * this.def.attackSpeedMultiplier;
        return this.out({ x: this.attackDir.x * speed, y: this.attackDir.y * speed });
      }

      case 'recover':
        if (elapsed >= this.def.recoverMs) {
          this.enter('chase', now);
          return this.out(ZERO);
        }
        if (this.def.kind === 'bat') {
          // Bats peel away after a dive so the player gets a window to swing.
          const away = normalize({ x: input.self.x - input.player.x, y: input.self.y - input.player.y });
          return this.out({ x: away.x * this.def.speed * 0.8, y: away.y * this.def.speed * 0.8 });
        }
        return this.out(ZERO);
    }
  }

  private enter(state: BrainState, now: number): void {
    this._state = state;
    this.stateStartedAt = now;
    if (state === 'attack') this.firedThisAttack = false;
    if (state === 'wander') this.wanderUntil = 0;
  }

  private out(velocity: Vec2 | null, action: ShootAction | null = null): BrainOutput {
    return { state: this._state, velocity, action };
  }

  /** Archers only start drawing once they have backed off far enough. */
  private tooCloseForArcher(dist: number): boolean {
    return this.def.keepAwayRange !== undefined && dist < this.def.keepAwayRange;
  }

  private wander(now: number): Vec2 {
    if (now >= this.wanderUntil) {
      const resting = this.rng.chance(0.4);
      if (resting) {
        this.wanderDir = ZERO;
      } else {
        const a = this.rng.range(0, Math.PI * 2);
        this.wanderDir = { x: Math.cos(a), y: Math.sin(a) };
      }
      this.wanderUntil = now + this.rng.range(600, 1500);
    }
    const s = this.def.speed * WANDER_SPEED_FACTOR;
    return { x: this.wanderDir.x * s, y: this.wanderDir.y * s };
  }

  private chaseVelocity(input: BrainInput, dist: number, elapsed: number): Vec2 {
    const toward = normalize({ x: input.player.x - input.self.x, y: input.player.y - input.self.y });
    const s = this.def.speed;

    switch (this.def.kind) {
      case 'slime': {
        // Slimes move in hops: a burst of movement, then a short rest.
        const phase = elapsed % (SLIME_HOP_MOVE_MS + SLIME_HOP_REST_MS);
        if (phase >= SLIME_HOP_MOVE_MS) return ZERO;
        return { x: toward.x * s, y: toward.y * s };
      }
      case 'bat': {
        // Bats weave sideways while closing in, which makes them harder to line up.
        const wobble = Math.sin(elapsed / 120) * 0.9;
        const dir = normalize({ x: toward.x - toward.y * wobble, y: toward.y + toward.x * wobble });
        return { x: dir.x * s, y: dir.y * s };
      }
      case 'archer': {
        const keepAway = this.def.keepAwayRange ?? 0;
        if (dist < keepAway) return { x: -toward.x * s, y: -toward.y * s };
        if (dist > this.def.attackRange * 0.8) return { x: toward.x * s, y: toward.y * s };
        return ZERO;
      }
    }
  }
}
