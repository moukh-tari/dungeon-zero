/** Bookkeeping for one attempt at the dungeon. No Phaser, so it is easy to test. */
export interface RunSummary {
  outcome: 'escaped' | 'died';
  seed: number;
  coins: number;
  kills: number;
  totalEnemies: number;
  timeMs: number;
}

export class RunState {
  coins = 0;
  kills = 0;
  hasKey = false;
  doorOpen = false;
  private endedAt: number | null = null;

  constructor(
    readonly seed: number,
    readonly totalEnemies: number,
    readonly startedAt: number,
  ) {}

  get ended(): boolean {
    return this.endedAt !== null;
  }

  addCoins(n: number): void {
    if (this.ended) return;
    this.coins += Math.max(0, Math.floor(n));
  }

  recordKill(): void {
    if (this.ended) return;
    this.kills = Math.min(this.totalEnemies, this.kills + 1);
  }

  pickUpKey(): void {
    this.hasKey = true;
  }

  /** Opens the door if the player holds the key. Returns true only on the opening touch. */
  tryOpenDoor(): boolean {
    if (this.doorOpen || !this.hasKey) return false;
    this.doorOpen = true;
    return true;
  }

  finish(outcome: RunSummary['outcome'], now: number): RunSummary {
    if (this.endedAt === null) this.endedAt = now;
    return {
      outcome,
      seed: this.seed,
      coins: this.coins,
      kills: this.kills,
      totalEnemies: this.totalEnemies,
      timeMs: this.endedAt - this.startedAt,
    };
  }
}

/** 83_456 ms -> "1:23". */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
