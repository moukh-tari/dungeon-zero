import type { Rng } from '../core/rng';
import { angleDelta, distance, normalize, type Vec2 } from '../core/vec';

/** Everything the game needs to know about the single weapon. */
export interface WeaponDef {
  name: string;
  damage: number;
  /** Distance from the wielder's centre to the tip of the blade, px. */
  reach: number;
  /** Full width of the swing arc, radians. */
  arc: number;
  cooldownMs: number;
  /** Speed (px/s) given to whatever the blade hits. */
  knockback: number;
  critChance: number;
  critMultiplier: number;
}

export const SHORTSWORD: WeaponDef = {
  name: 'Notched shortsword',
  damage: 2,
  reach: 20,
  arc: (120 * Math.PI) / 180,
  cooldownMs: 360,
  knockback: 190,
  critChance: 0.12,
  critMultiplier: 2,
};

export interface DamageRoll {
  amount: number;
  crit: boolean;
}

export interface AttackStats {
  damage: number;
  critChance?: number;
  critMultiplier?: number;
}

/**
 * Final damage for one hit. Armor is subtracted after crits are applied, and
 * a landed hit always does at least 1 damage so nothing is unkillable.
 */
export function rollDamage(attack: AttackStats, armor: number, rng: Rng): DamageRoll {
  const critChance = attack.critChance ?? 0;
  const crit = critChance > 0 && rng.next() < critChance;
  const raw = crit ? attack.damage * (attack.critMultiplier ?? 1) : attack.damage;
  const amount = Math.max(1, Math.round(raw) - Math.max(0, armor));
  return { amount, crit };
}

/**
 * Does a swing starting at `origin`, aimed at `facing` (radians), touch a
 * circular target? The target counts as hit if any part of it lies inside
 * the reach and its centre lies within the arc (widened by the target's
 * angular size so big targets at the edge still get clipped).
 */
export function isInSwingArc(
  origin: Vec2,
  facing: number,
  target: Vec2,
  targetRadius: number,
  weapon: Pick<WeaponDef, 'reach' | 'arc'>,
): boolean {
  const dist = distance(origin, target);
  if (dist - targetRadius > weapon.reach) return false;
  if (dist <= targetRadius) return true; // overlapping the wielder
  const angleTo = Math.atan2(target.y - origin.y, target.x - origin.x);
  const angularRadius = Math.asin(Math.min(1, targetRadius / dist));
  return Math.abs(angleDelta(facing, angleTo)) <= weapon.arc / 2 + angularRadius;
}

/**
 * Velocity pushing `target` away from `source`. When the two sit on the same
 * point, `fallback` (usually the attacker's facing direction) decides.
 */
export function knockbackVector(source: Vec2, target: Vec2, force: number, fallback: Vec2 = { x: 1, y: 0 }): Vec2 {
  let dir = normalize({ x: target.x - source.x, y: target.y - source.y });
  if (dir.x === 0 && dir.y === 0) dir = normalize(fallback);
  if (dir.x === 0 && dir.y === 0) dir = { x: 1, y: 0 };
  return { x: dir.x * force, y: dir.y * force };
}

export interface Health {
  hp: number;
  max: number;
  /** Timestamp (ms) until which new hits are ignored. */
  invulnerableUntil: number;
}

export interface HitResult {
  health: Health;
  /** False when the hit was ignored because of invulnerability or death. */
  applied: boolean;
  died: boolean;
}

export function createHealth(max: number): Health {
  if (!Number.isFinite(max) || max <= 0) throw new Error(`Health max must be positive, got ${max}`);
  return { hp: max, max, invulnerableUntil: 0 };
}

export function isDead(health: Health): boolean {
  return health.hp <= 0;
}

/** Applies a hit and starts the invulnerability window. Returns a new object. */
export function applyHit(health: Health, amount: number, now: number, invulnerableMs: number): HitResult {
  if (isDead(health) || now < health.invulnerableUntil || amount <= 0) {
    return { health, applied: false, died: false };
  }
  const hp = Math.max(0, health.hp - amount);
  return {
    health: { ...health, hp, invulnerableUntil: now + invulnerableMs },
    applied: true,
    died: hp === 0,
  };
}

export function heal(health: Health, amount: number): Health {
  if (isDead(health)) return health;
  return { ...health, hp: Math.min(health.max, health.hp + Math.max(0, amount)) };
}

/** Coins dropped by a defeated enemy: base value plus a small random bonus. */
export function coinDrop(base: number, rng: Rng): number {
  return base + (rng.chance(0.35) ? 1 : 0);
}
