export type EnemyKind = 'slime' | 'bat' | 'archer';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  maxHp: number;
  armor: number;
  /** Damage dealt on touch or by projectile. */
  damage: number;
  /** Normal movement speed, px/s. */
  speed: number;
  /** How far away the enemy notices the player (needs line of sight). */
  senseRange: number;
  /** Past this distance a chasing enemy gives up. */
  leashRange: number;
  /** Distance at which the enemy starts its attack windup. */
  attackRange: number;
  windupMs: number;
  attackMs: number;
  recoverMs: number;
  /** Multiplier on speed while attacking (lunges and dives). */
  attackSpeedMultiplier: number;
  /** Ranged enemies back off when the player is closer than this. */
  keepAwayRange?: number;
  hurtMs: number;
  radius: number;
  coins: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  slime: {
    kind: 'slime',
    name: 'Bog slime',
    maxHp: 4,
    armor: 0,
    damage: 1,
    speed: 34,
    senseRange: 86,
    leashRange: 150,
    attackRange: 26,
    windupMs: 420,
    attackMs: 260,
    recoverMs: 520,
    attackSpeedMultiplier: 4,
    hurtMs: 260,
    radius: 6,
    coins: 1,
  },
  bat: {
    kind: 'bat',
    name: 'Cave bat',
    maxHp: 2,
    armor: 0,
    damage: 1,
    speed: 62,
    senseRange: 100,
    leashRange: 170,
    attackRange: 44,
    windupMs: 300,
    attackMs: 340,
    recoverMs: 700,
    attackSpeedMultiplier: 3,
    hurtMs: 220,
    radius: 5,
    coins: 1,
  },
  archer: {
    kind: 'archer',
    name: 'Bone archer',
    maxHp: 3,
    armor: 1,
    damage: 1,
    speed: 30,
    senseRange: 128,
    leashRange: 190,
    attackRange: 104,
    windupMs: 620,
    attackMs: 120,
    recoverMs: 1100,
    attackSpeedMultiplier: 0,
    keepAwayRange: 46,
    hurtMs: 300,
    radius: 6,
    coins: 3,
  },
};

export const ARROW_SPEED = 130;
