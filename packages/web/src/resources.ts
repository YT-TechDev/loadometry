import { add, forEach, remove } from "./intrinsics.js";

const NativeSet = Set;

export interface Lease<T> {
  /** Holds this acquisition for exactly the synchronous call and its unwind. */
  use<R>(call: (resource: T) => R): R;
}

export interface Acquisitions {
  acquire<T>(
    stage: string,
    create: () => T,
    release: (value: T) => void,
  ): Lease<T>;
  acquireAsync<T>(
    stage: string,
    create: () => Promise<T>,
    release: (value: T) => void,
  ): Promise<Lease<T>>;
}

interface Entry {
  readonly stage: string;
  uses: number;
  release: (() => void) | undefined;
}

export class Ledger implements Acquisitions {
  #retired = false;
  #draining = false;
  #entries = new NativeSet<Entry>();

  constructor(
    private readonly report: (stage: string, cause: unknown) => void,
  ) {}

  acquire<T>(
    stage: string,
    create: () => T,
    release: (value: T) => void,
  ): Lease<T> {
    const entry = this.#reserve(stage);
    try {
      return this.#install(entry, create(), release);
    } finally {
      this.#endUse(entry);
    }
  }

  async acquireAsync<T>(
    stage: string,
    create: () => Promise<T>,
    release: (value: T) => void,
  ): Promise<Lease<T>> {
    const entry = this.#reserve(stage);
    try {
      return this.#install(entry, await create(), release);
    } finally {
      this.#endUse(entry);
    }
  }

  retire(): void {
    this.#retired = true;
  }

  drain(): void {
    this.#draining = true;
    forEach(this.#entries, (entry: Entry) => this.#releaseIfIdle(entry));
  }

  #reserve(stage: string): Entry {
    if (this.#retired) throw new Error("Acquisition owner has retired");
    const entry = { stage, uses: 1, release: undefined };
    add(this.#entries, entry);
    return entry;
  }

  #install<T>(entry: Entry, value: T, release: (value: T) => void): Lease<T> {
    entry.release = () => release(value);
    return {
      use: (call) => {
        if (this.#retired) throw new Error("Resource owner has retired");
        entry.uses++;
        try {
          return call(value);
        } finally {
          this.#endUse(entry);
        }
      },
    };
  }

  #endUse(entry: Entry): void {
    entry.uses--;
    if (entry.uses === 0 && entry.release === undefined)
      remove(this.#entries, entry);
    this.#releaseIfIdle(entry);
  }

  #releaseIfIdle(entry: Entry): void {
    if (!this.#draining || entry.uses !== 0 || !remove(this.#entries, entry))
      return;
    const release = entry.release;
    entry.release = undefined;
    try {
      release?.();
    } catch (cause) {
      this.report(entry.stage, cause);
    }
  }
}
