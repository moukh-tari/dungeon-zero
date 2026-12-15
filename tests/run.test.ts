import { describe, expect, it } from 'vitest';
import { RunState, formatTime } from '../src/core/run';
import { facingFromVelocity, inputToVelocity } from '../src/player/movement';

describe('RunState', () => {
  it('only opens the door with the key, and only once', () => {
    const run = new RunState(1, 5, 0);
    expect(run.tryOpenDoor()).toBe(false);
    run.pickUpKey();
    expect(run.tryOpenDoor()).toBe(true);
    expect(run.tryOpenDoor()).toBe(false);
  });

  it('counts coins and kills, capping kills at the enemy total', () => {
    const run = new RunState(1, 2, 0);
    run.addCoins(3);
    run.addCoins(-4);
    for (let i = 0; i < 5; i++) run.recordKill();
    expect(run.coins).toBe(3);
    expect(run.kills).toBe(2);
  });

  it('freezes the clock and stats when the run ends', () => {
    const run = new RunState(9, 3, 1000);
    run.addCoins(2);
    const first = run.finish('escaped', 61_000);
    run.addCoins(10);
    const again = run.finish('escaped', 90_000);
    expect(first).toEqual({ outcome: 'escaped', seed: 9, coins: 2, kills: 0, totalEnemies: 3, timeMs: 60_000 });
    expect(again.timeMs).toBe(60_000);
    expect(again.coins).toBe(2);
  });
});

describe('formatTime', () => {
  it.each([
    [0, '0:00'],
    [9_999, '0:09'],
    [83_456, '1:23'],
    [600_000, '10:00'],
    [-50, '0:00'],
  ])('%i ms -> %s', (ms, text) => expect(formatTime(ms)).toBe(text));
});

describe('player movement', () => {
  it('moves at full speed in a straight line', () => {
    expect(inputToVelocity({ left: false, right: true, up: false, down: false }, 80)).toEqual({ x: 80, y: 0 });
  });

  it('does not move faster diagonally', () => {
    const v = inputToVelocity({ left: false, right: true, up: true, down: false }, 80);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(80);
  });

  it('cancels opposite keys', () => {
    expect(inputToVelocity({ left: true, right: true, up: true, down: true }, 80)).toEqual({ x: 0, y: 0 });
  });

  it('keeps the last facing when standing still', () => {
    expect(facingFromVelocity({ x: 0, y: 0 }, 1.5)).toBe(1.5);
    expect(facingFromVelocity({ x: 0, y: -10 }, 0)).toBeCloseTo(-Math.PI / 2);
  });
});
