import { describe, expect, it } from 'vitest';
import {
  SHORTSWORD,
  applyHit,
  coinDrop,
  createHealth,
  heal,
  isDead,
  isInSwingArc,
  knockbackVector,
  rollDamage,
} from '../src/combat/combat';
import { Rng } from '../src/core/rng';

/** An Rng stand-in that always returns the same roll. */
const fixedRng = (value: number) => ({ next: () => value, chance: (p: number) => value < p }) as unknown as Rng;

describe('rollDamage', () => {
  it('deals base damage minus armor on a normal hit', () => {
    expect(rollDamage({ damage: 3, critChance: 0.1, critMultiplier: 2 }, 1, fixedRng(0.9))).toEqual({ amount: 2, crit: false });
  });

  it('multiplies before subtracting armor on a crit', () => {
    expect(rollDamage({ damage: 2, critChance: 0.5, critMultiplier: 2 }, 1, fixedRng(0.1))).toEqual({ amount: 3, crit: true });
  });

  it('never deals less than 1 damage, even through heavy armor', () => {
    expect(rollDamage({ damage: 1 }, 10, fixedRng(0)).amount).toBe(1);
  });

  it('treats negative armor as zero instead of adding damage', () => {
    expect(rollDamage({ damage: 2 }, -5, fixedRng(0)).amount).toBe(2);
  });

  it('cannot crit when crit chance is zero', () => {
    expect(rollDamage({ damage: 2, critChance: 0, critMultiplier: 5 }, 0, fixedRng(0)).crit).toBe(false);
  });

  it('crits at roughly the configured rate over many swings', () => {
    const rng = new Rng(42);
    let crits = 0;
    for (let i = 0; i < 10_000; i++) if (rollDamage(SHORTSWORD, 0, rng).crit) crits++;
    expect(crits / 10_000).toBeGreaterThan(SHORTSWORD.critChance - 0.02);
    expect(crits / 10_000).toBeLessThan(SHORTSWORD.critChance + 0.02);
  });

  it('kills each enemy type in a sensible number of normal hits', async () => {
    const { ENEMIES } = await import('../src/enemies/types');
    const hitsToKill = (hp: number, armor: number) => Math.ceil(hp / rollDamage(SHORTSWORD, armor, fixedRng(0.99)).amount);
    expect(hitsToKill(ENEMIES.bat.maxHp, ENEMIES.bat.armor)).toBe(1);
    expect(hitsToKill(ENEMIES.slime.maxHp, ENEMIES.slime.armor)).toBe(2);
    expect(hitsToKill(ENEMIES.archer.maxHp, ENEMIES.archer.armor)).toBe(3);
  });
});

describe('isInSwingArc', () => {
  const weapon = { reach: 20, arc: Math.PI / 2 }; // 90 degree swing
  const origin = { x: 0, y: 0 };

  it('hits a target straight ahead within reach', () => {
    expect(isInSwingArc(origin, 0, { x: 15, y: 0 }, 4, weapon)).toBe(true);
  });

  it('misses a target behind the attacker', () => {
    expect(isInSwingArc(origin, 0, { x: -15, y: 0 }, 4, weapon)).toBe(false);
  });

  it('misses a target beyond reach', () => {
    expect(isInSwingArc(origin, 0, { x: 30, y: 0 }, 4, weapon)).toBe(false);
  });

  it('counts the target body: a target whose edge is in reach is hit', () => {
    expect(isInSwingArc(origin, 0, { x: 23, y: 0 }, 4, weapon)).toBe(true);
  });

  it('respects the arc edges', () => {
    const at = (deg: number) => ({ x: Math.cos((deg * Math.PI) / 180) * 15, y: Math.sin((deg * Math.PI) / 180) * 15 });
    expect(isInSwingArc(origin, 0, at(40), 0.01, weapon)).toBe(true);
    expect(isInSwingArc(origin, 0, at(60), 0.01, weapon)).toBe(false);
  });

  it('wraps angles correctly around +/- PI', () => {
    expect(isInSwingArc(origin, Math.PI, { x: -15, y: 1 }, 2, weapon)).toBe(true);
    expect(isInSwingArc(origin, Math.PI, { x: -15, y: -1 }, 2, weapon)).toBe(true);
  });

  it('always hits a target overlapping the attacker', () => {
    expect(isInSwingArc(origin, 0, { x: -1, y: 0 }, 4, weapon)).toBe(true);
  });
});

describe('knockbackVector', () => {
  it('pushes the target directly away from the source at the given force', () => {
    const v = knockbackVector({ x: 0, y: 0 }, { x: 3, y: 4 }, 100);
    expect(v.x).toBeCloseTo(60);
    expect(v.y).toBeCloseTo(80);
  });

  it('uses the fallback direction when source and target overlap', () => {
    expect(knockbackVector({ x: 5, y: 5 }, { x: 5, y: 5 }, 10, { x: 0, y: -1 })).toEqual({ x: 0, y: -10 });
  });
});

describe('health', () => {
  it('rejects a non-positive max', () => {
    expect(() => createHealth(0)).toThrow();
  });

  it('applies damage and opens an invulnerability window', () => {
    const r = applyHit(createHealth(6), 2, 1000, 500);
    expect(r.applied).toBe(true);
    expect(r.health.hp).toBe(4);
    expect(r.health.invulnerableUntil).toBe(1500);
  });

  it('ignores hits during invulnerability', () => {
    const first = applyHit(createHealth(6), 1, 1000, 500);
    const second = applyHit(first.health, 1, 1200, 500);
    expect(second.applied).toBe(false);
    expect(second.health.hp).toBe(5);
    expect(applyHit(first.health, 1, 1500, 500).applied).toBe(true);
  });

  it('reports death once and clamps hp at zero', () => {
    const r = applyHit(createHealth(2), 5, 0, 0);
    expect(r.died).toBe(true);
    expect(r.health.hp).toBe(0);
    expect(isDead(r.health)).toBe(true);
    expect(applyHit(r.health, 1, 100, 0)).toMatchObject({ applied: false, died: false });
  });

  it('does not mutate the original health object', () => {
    const h = createHealth(3);
    applyHit(h, 1, 0, 100);
    expect(h.hp).toBe(3);
  });

  it('heals up to max but never revives', () => {
    expect(heal({ hp: 2, max: 6, invulnerableUntil: 0 }, 10).hp).toBe(6);
    expect(heal({ hp: 0, max: 6, invulnerableUntil: 0 }, 3).hp).toBe(0);
  });
});

describe('coinDrop', () => {
  it('drops the base amount or one more', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 200; i++) expect([3, 4]).toContain(coinDrop(3, rng));
  });
});
