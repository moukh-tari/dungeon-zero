import type { Vec2 } from '../core/vec';

export interface MoveInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

/** Eight-way movement with diagonals normalised, so running diagonally is not faster. */
export function inputToVelocity(input: MoveInput, speed: number): Vec2 {
  const x = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const y = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (x === 0 && y === 0) return { x: 0, y: 0 };
  const len = Math.hypot(x, y);
  return { x: (x / len) * speed, y: (y / len) * speed };
}

/** Swing direction in radians. Keeps the previous facing when there is no input. */
export function facingFromVelocity(v: Vec2, previous: number): number {
  if (v.x === 0 && v.y === 0) return previous;
  return Math.atan2(v.y, v.x);
}
