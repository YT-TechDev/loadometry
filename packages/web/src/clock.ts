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
    if (!this.#paused) this.#origin = now;
  }

  setPaused(paused: boolean, now: () => number): void {
    if (paused === this.#paused) return;
    if (this.#established) {
      const reading = now();
      if (paused) {
        this.#held = this.tick(reading);
        this.#origin = undefined;
      } else {
        this.#origin = reading;
      }
    }
    this.#paused = paused;
  }
}
