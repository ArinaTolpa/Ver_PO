
/** Reusable click cooldown used by the UI gesture handler. */
export class ClickCooldown {
  private lastAcceptedAt = Number.NEGATIVE_INFINITY;
  private readonly intervalMs: number;

  constructor(intervalMs = 700) {
    this.intervalMs = intervalMs;

    if (!Number.isFinite(intervalMs) || intervalMs < 0) {
      throw new RangeError('intervalMs must be non-negative');
    }
  }

  tryAcquire(now: number): boolean {
    if (!Number.isFinite(now)) return false;
    if (now - this.lastAcceptedAt < this.intervalMs) return false;

    this.lastAcceptedAt = now;
    return true;
  }

  reset(): void {
    this.lastAcceptedAt = Number.NEGATIVE_INFINITY;
  }
}
