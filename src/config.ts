/** Native resolution. The canvas is scaled up to fit the window. */
export const GAME_WIDTH = 320;
export const GAME_HEIGHT = 180;

export const PLAYER = {
  maxHp: 6, // three hearts, two halves each
  speed: 78,
  invulnerableMs: 900,
  bodyRadius: 5,
  /** Light radius the hero carries, px. */
  lightRadius: 76,
} as const;

export const ENEMY_INVULNERABLE_MS = 120;
export const HIT_STOP_MS = 55;
/** Chance a slain enemy leaves a heart behind, and how much it heals. */
export const HEART_DROP = { chance: 0.2, heal: 2 } as const;

export const DEPTH = {
  floor: 0,
  decor: 1,
  pickups: 5,
  actors: 10, // actors add their y so lower ones draw in front
  fxOver: 5000,
  darkness: 8000,
  ui: 9000,
} as const;

export const EVENTS = {
  hp: 'hp-changed',
  coins: 'coins-changed',
  key: 'key-changed',
  toast: 'toast',
  runEnded: 'run-ended',
} as const;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}
