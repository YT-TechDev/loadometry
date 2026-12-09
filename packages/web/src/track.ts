import type {
  Easing,
  Loop,
  NormalizedPlayback,
  NormalizedTrack,
} from "./config.js";
import type { Sample } from "./evaluator.js";

export type ComposedSample = Readonly<{
  kind: "composed";
  raw: bigint;
  loop: Loop;
  easing: Easing;
}>;

/** Bound to the portable reducer owned by the current activation. */
export type AdvanceTrack = (
  raw: bigint,
  elapsed: number,
  cycleUs: number,
  velocity: bigint,
) => bigint;

export const cycleUnits = 1n << 52n;
const toBigInt = BigInt;
const safe = Number.isSafeInteger;
const NativeError = RangeError;
const toNumber = Number;
const floor = Math.floor;
const round = Math.round;
const micros = 1_000;
const rateUnits = 1_000_000;

function initial(track: NormalizedTrack): bigint {
  return toBigInt(floor(track.phase * toNumber(cycleUnits)));
}

/** The Host stores a bounded anchor, never the result of the last rendered sample. */
export class TrackCursor {
  readonly #velocity: bigint;
  readonly #cycleUs: number;
  readonly #duration: number;

  constructor(
    readonly track: NormalizedTrack,
    readonly playback: NormalizedPlayback,
    readonly ticks = 0,
    readonly raw = initial(track),
  ) {
    if (!safe(ticks) || ticks < 0 || raw < 0n || raw >= cycleUnits)
      throw new NativeError("Invalid track anchor");
    this.#duration = track.durationMs * micros;
    const legs = track.loop === "pingPong" ? 2 : 1;
    this.#cycleUs = this.#duration * legs;
    const sign = playback.direction === "reverse" ? -1 : 1;
    this.#velocity =
      toBigInt(sign * round(playback.speed * rateUnits)) *
      toBigInt(round(track.rate * rateUnits));
  }

  #elapsed(ticks: number): number {
    if (!safe(ticks) || ticks < this.ticks)
      throw new NativeError("Invalid track time");
    return ticks - this.ticks;
  }

  position(ticks: number, advance?: AdvanceTrack): bigint {
    const elapsed = this.#elapsed(ticks);
    if (elapsed === 0) return this.raw;
    if (!advance) throw new NativeError("Missing active track reducer");
    return advance(this.raw, elapsed, this.#cycleUs, this.#velocity);
  }

  sample(
    ticks: number,
    legacyEasing: boolean,
    legacyLoop: Loop,
    advance?: AdvanceTrack,
  ): Sample | ComposedSample {
    if (
      legacyEasing &&
      this.track.loop === legacyLoop &&
      this.track.rate === 1 &&
      this.playback.speed === 1 &&
      this.playback.direction === "forward" &&
      this.raw === 0n
    )
      return {
        kind: "timed",
        ticks: this.#elapsed(ticks),
        duration: this.#duration,
      };

    return {
      kind: "composed",
      raw: this.position(ticks, advance),
      loop: this.track.loop,
      easing: this.track.easing,
    };
  }

  update(
    track: NormalizedTrack,
    playback: NormalizedPlayback,
    ticks: number,
    transfer: boolean,
    advance?: AdvanceTrack,
  ): TrackCursor {
    if (this.track.phase !== track.phase)
      return new TrackCursor(track, playback, transfer ? 0 : ticks);
    if (
      transfer ||
      this.track.durationMs !== track.durationMs ||
      this.track.loop !== track.loop ||
      this.track.rate !== track.rate ||
      this.playback.speed !== playback.speed ||
      this.playback.direction !== playback.direction
    )
      return new TrackCursor(
        track,
        playback,
        transfer ? 0 : ticks,
        this.position(ticks, advance),
      );

    return new TrackCursor(track, playback, this.ticks, this.raw);
  }
}
