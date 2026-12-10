"use client";
// Caller-owned state: configuration snapshot, visibility and mounting.
import type { LoaderError, MotionConfig } from "loadometry";
import Link from "next/link";
import { useState } from "react";
import { Spinner } from "./spinner";
import { fixture } from "./track";

export function Demo({ initial }: { initial: MotionConfig }) {
  const [config, setConfig] = useState(initial);
  const [busy, setBusy] = useState(true);
  const [mounted, setMounted] = useState(true);
  const report = (error: LoaderError) =>
    fixture().errors.push(`${error.name}:${error.code}`);
  return (
    <main>
      <p role="status">{busy ? "Loading…" : "Ready"}</p>
      <div id="slot">
        {mounted ? (
          <Spinner busy={busy} config={config} onError={report} />
        ) : null}
      </div>
      <button
        type="button"
        id="wave"
        onClick={() => setConfig({ preset: "wave", playback: { speed: 2 } })}
      >
        Wave
      </button>
      <button
        type="button"
        id="invalid"
        onClick={() => setConfig({ preset: "wave", object: { count: 0 } })}
      >
        Invalid
      </button>
      <button
        type="button"
        id="busy"
        onClick={() => setBusy((value) => !value)}
      >
        Toggle busy
      </button>
      <button
        type="button"
        id="mount"
        onClick={() => setMounted((value) => !value)}
      >
        Toggle mount
      </button>
      <Link id="other" href="/other">
        Other page
      </Link>
    </main>
  );
}
