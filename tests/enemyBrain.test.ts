import { describe, expect, it } from 'vitest';
import { EnemyBrain, LOSE_SIGHT_MS, type BrainInput } from '../src/enemies/brain';
import { ENEMIES, type EnemyKind } from '../src/enemies/types';
import { Rng } from '../src/core/rng';

const brain = (kind: EnemyKind) => new EnemyBrain(ENEMIES[kind], new Rng(1));

function input(overrides: Partial<BrainInput> = {}): BrainInput {
  return {
    now: 0,
    self: { x: 0, y: 0 },
    player: { x: 60, y: 0 },
    canSeePlayer: true,
    playerAlive: true,
    ...overrides,
  };
}

const speedOf = (v: { x: number; y: number } | null) => (v ? Math.hypot(v.x, v.y) : NaN);

describe('EnemyBrain: noticing the player', () => {
  it('starts out wandering', () => {
    expect(brain('slime').state).toBe('wander');
  });

  it('chases a visible player inside its sense range', () => {
    const b = brain('slime');
    const out = b.update(input({ player: { x: 60, y: 0 } }));
    expect(out.state).toBe('chase');
    expect(out.velocity!.x).toBeGreaterThan(0);
  });

  it('ignores a player hidden behind a wall', () => {
    const b = brain('slime');
    expect(b.update(input({ canSeePlayer: false })).state).toBe('wander');
  });

  it('ignores a visible player beyond sense range', () => {
    const b = brain('slime');
    expect(b.update(input({ player: { x: ENEMIES.slime.senseRange + 5, y: 0 } })).state).toBe('wander');
  });

  it('ignores a dead player', () => {
    expect(brain('bat').update(input({ playerAlive: false })).state).toBe('wander');
  });
});

describe('EnemyBrain: giving up', () => {
  it('returns to wandering when the player runs past the leash range', () => {
    const b = brain('slime');
    b.update(input());
    expect(b.update(input({ now: 100, player: { x: ENEMIES.slime.leashRange + 1, y: 0 } })).state).toBe('wander');
  });

  it('keeps hunting briefly after losing sight, then gives up', () => {
    const b = brain('slime');
    b.update(input({ now: 0 }));
    expect(b.update(input({ now: LOSE_SIGHT_MS - 100, canSeePlayer: false })).state).toBe('chase');
    expect(b.update(input({ now: LOSE_SIGHT_MS + 100, canSeePlayer: false })).state).toBe('wander');
  });
});

describe('EnemyBrain: melee attack cycle (slime)', () => {
  const close = { x: 20, y: 0 };

  it('winds up before attacking and stands still while doing it', () => {
    const b = brain('slime');
    b.update(input({ player: { x: 60, y: 0 } }));
    const out = b.update(input({ now: 10, player: close }));
    expect(out.state).toBe('windup');
    expect(out.velocity).toEqual({ x: 0, y: 0 });
  });

  it('lunges toward where the player was when the windup ended', () => {
    const b = brain('slime');
    b.update(input({ player: close }));
    b.update(input({ now: 10, player: close }));
    const out = b.update(input({ now: 10 + ENEMIES.slime.windupMs, player: { x: 0, y: 20 } }));
    expect(out.state).toBe('attack');
    expect(out.velocity!.y).toBeGreaterThan(0);
    expect(speedOf(out.velocity)).toBeCloseTo(ENEMIES.slime.speed * ENEMIES.slime.attackSpeedMultiplier);
  });

  it('recovers after the attack, then chases again', () => {
    const b = brain('slime');
    const s = ENEMIES.slime;
    b.update(input({ player: close }));
    b.update(input({ now: 0, player: close }));
    let t = s.windupMs;
    b.update(input({ now: t, player: close }));
    t += s.attackMs;
    expect(b.update(input({ now: t, player: { x: 80, y: 0 } })).state).toBe('recover');
    t += s.recoverMs;
    expect(b.update(input({ now: t, player: { x: 80, y: 0 } })).state).toBe('chase');
  });

  it('moves in hops: some chase frames have zero velocity', () => {
    const b = brain('slime');
    const far = { x: 80, y: 0 };
    const speeds: number[] = [];
    for (let t = 0; t < 1200; t += 50) speeds.push(speedOf(b.update(input({ now: t, player: far })).velocity));
    expect(speeds.some((s) => s === 0)).toBe(true);
    expect(speeds.some((s) => s > 0)).toBe(true);
  });
});

describe('EnemyBrain: getting hit', () => {
  it('is stunned while hurt and leaves velocity to the knockback', () => {
    const b = brain('slime');
    b.update(input());
    b.onHit(100);
    const out = b.update(input({ now: 150 }));
    expect(out.state).toBe('hurt');
    expect(out.velocity).toBeNull();
  });

  it('has poise during a windup: the hit lands but the attack still comes', () => {
    const b = brain('slime');
    const close = { x: 20, y: 0 };
    b.update(input({ player: close }));
    expect(b.state).toBe('windup');
    expect(b.onHit(20)).toBe(false);
    expect(b.update(input({ now: 30, player: close })).state).toBe('windup');
    expect(b.update(input({ now: ENEMIES.slime.windupMs + 1, player: close })).state).toBe('attack');
  });

  it('has poise during the attack itself', () => {
    const b = brain('bat');
    const close = { x: 30, y: 0 };
    b.update(input({ player: close }));
    b.update(input({ now: ENEMIES.bat.windupMs, player: close }));
    expect(b.state).toBe('attack');
    expect(b.onHit(ENEMIES.bat.windupMs + 10)).toBe(false);
    expect(b.state).toBe('attack');
  });

  it('can be staggered again once the attack is over', () => {
    const b = brain('slime');
    b.update(input({ player: { x: 80, y: 0 } }));
    expect(b.onHit(5)).toBe(true);
    expect(b.state).toBe('hurt');
  });

  it('chases after the stun even if it never saw the player', () => {
    const b = brain('slime');
    b.onHit(0);
    expect(b.update(input({ now: ENEMIES.slime.hurtMs + 1, canSeePlayer: false })).state).toBe('chase');
  });

  it('stays dead and still once dead', () => {
    const b = brain('bat');
    b.onDeath(0);
    b.onHit(10);
    const out = b.update(input({ now: 20 }));
    expect(out.state).toBe('dead');
    expect(out.velocity).toEqual({ x: 0, y: 0 });
  });
});

describe('EnemyBrain: archer', () => {
  const a = ENEMIES.archer;

  it('backs away from a player who gets too close', () => {
    const b = brain('archer');
    const out = b.update(input({ player: { x: a.keepAwayRange! - 10, y: 0 } }));
    expect(out.state).toBe('chase');
    expect(out.velocity!.x).toBeLessThan(0);
  });

  it('fires exactly one arrow per attack, aimed at the player', () => {
    const b = brain('archer');
    const player = { x: 80, y: 0 };
    b.update(input({ player }));
    expect(b.state).toBe('windup');
    const shots = [];
    for (let t = 0; t <= a.windupMs + a.attackMs; t += 16) {
      const out = b.update(input({ now: t, player }));
      if (out.action) shots.push(out.action);
    }
    expect(shots).toHaveLength(1);
    expect(shots[0].type).toBe('shoot');
    expect(shots[0].direction.x).toBeCloseTo(1);
  });

  it('waits through its recovery before drawing again', () => {
    const b = brain('archer');
    const player = { x: 80, y: 0 };
    b.update(input({ player }));
    let shots = 0;
    for (let t = 0; t < a.windupMs + a.attackMs + a.recoverMs - 50; t += 16) {
      if (b.update(input({ now: t, player })).action) shots++;
    }
    expect(shots).toBe(1);
  });

  it('closes distance when the player is out of bow range', () => {
    const b = brain('archer');
    b.update(input({ player: { x: 120, y: 0 } }));
    expect(b.state).toBe('chase');
    expect(b.update(input({ now: 16, player: { x: 120, y: 0 } })).velocity!.x).toBeGreaterThan(0);
  });
});

describe('EnemyBrain: bat', () => {
  it('weaves while chasing, so its direction is not always straight at the player', () => {
    const b = brain('bat');
    const player = { x: 90, y: 0 };
    const ys: number[] = [];
    for (let t = 0; t < 600; t += 40) ys.push(b.update(input({ now: t, player })).velocity!.y);
    expect(Math.max(...ys.map(Math.abs))).toBeGreaterThan(5);
  });

  it('flies away from the player while recovering from a dive', () => {
    const bat = ENEMIES.bat;
    const b = brain('bat');
    const player = { x: 30, y: 0 };
    b.update(input({ player }));
    b.update(input({ now: 0, player }));
    b.update(input({ now: bat.windupMs, player }));
    const out = b.update(input({ now: bat.windupMs + bat.attackMs, player }));
    expect(out.state).toBe('recover');
    expect(out.velocity!.x).toBeLessThan(0);
  });
});
