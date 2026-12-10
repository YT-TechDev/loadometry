export class ClockError extends Error {}

export class MonotonicClock {
  #last = -Infinity;

  read(now: () => number): number {
    const reading = now();
    if (!Number.isFinite(reading) || reading < this.#last) {
      throw new ClockError("Nonfinite or regressing monotonic sample");
    }
    this.#last = reading;
    return reading;
  }
}

export class Timeline {
  #established = false;
  #paused = false;
  #frozen = false;
  #origin: number | undefined;
  #held = 0;

  get established(): boolean {
    return this.#established;
  }

  get paused(): boolean {
    return this.#paused;
  }

  tick(now: number): number {
    if (this.#origin === undefined) return this.#held;
    const delta = now - this.#origin;
    const whole = Math.floor(delta * 1_000);
    if (
      delta < 0 ||
      !Number.isSafeInteger(whole) ||
      whole > Number.MAX_SAFE_INTEGER - this.#held
    ) {
      throw new ClockError("Elapsed microseconds are outside the safe range");
    }
    return this.#held + whole;
  }

  commit(now: number): void {
    if (this.#established) return;
    this.#established = true;
    if (!this.#paused && !this.#frozen) this.#origin = now;
  }

  setPaused(paused: boolean, now: () => number): void {
    if (paused === this.#paused) return;
    if (this.#established) {
      const reading = now();
      if (paused) {
        this.#held = this.tick(reading);
        this.#origin = undefined;
      } else if (!this.#frozen) {
        this.#origin = reading;
      }
    }
    this.#paused = paused;
  }

  /**
   * BF-1: a persisted pagehide holds the elapsed time of a running, established
   * timeline. Held ticks of a paused timeline are unchanged.
   */
  freeze(now: number): void {
    if (this.#frozen) return;
    if (this.#origin !== undefined) {
      this.#held = this.tick(now);
      this.#origin = undefined;
    }
    this.#frozen = true;
  }

  /** BF-1: the restore sample re-anchors, so the frozen interval adds no time. */
  thaw(now: number): void {
    if (!this.#frozen) return;
    this.#frozen = false;
    if (this.#established && !this.#paused) this.#origin = now;
  }
}
