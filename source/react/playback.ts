/** Frame timestamps and input events share the performance time origin. */
export class PlaybackClock {
  private pausedAt: number | undefined;
  private elapsedPause = 0;
  private last = 0;

  get paused() {
    return this.pausedAt !== undefined;
  }

  read(now: number) {
    // An input can run just before a frame with an earlier timestamp.
    this.last = Math.max(this.last, (this.pausedAt ?? now) - this.elapsedPause);
    return this.last;
  }

  pause(now: number) {
    this.pausedAt ??= now;
  }

  resume(now: number) {
    if (this.pausedAt === undefined) return;
    this.elapsedPause += now - this.pausedAt;
    this.pausedAt = undefined;
  }
}
