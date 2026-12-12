import { createLoader, normalizeConfig, LoaderError, type MotionConfig } from "loadometry";
import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

const slot = document.querySelector<HTMLElement>("#vanilla")!;
const framework = document.querySelector<HTMLElement>("#react")!;
const status = document.querySelector<HTMLElement>("#status")!;
const receipt: Record<string, unknown> = {};

function configuredPreset(): MotionConfig {
  return normalizeConfig(JSON.parse('{"preset":"orbit"}'));
}

function Decorator() {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const loader = createLoader({ container: container.current!, config: { preset: "block" } });
    receipt.reactSetup = Number(receipt.reactSetup ?? 0) + 1;
    loader.show();
    return () => {
      loader.destroy();
      receipt.reactCleanup = Number(receipt.reactCleanup ?? 0) + 1;
    };
  }, []);
  return <div className="slot" ref={container} />;
}

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function waitFor(state: () => boolean) {
  for (let n = 0; n < 200; n++) {
    if (state()) return;
    await new Promise<void>((done) => setTimeout(done, 10));
  }
  throw new Error("fixture wait expired");
}

async function awaitCapture(stage: string) {
  if (!new URLSearchParams(location.search).has("capture")) return;
  document.body.dataset.stage = stage;
  await waitFor(() => document.body.dataset.proceed === stage);
}

async function run() {
  const config = configuredPreset();
  ensure(config.preset === "orbit", "normalization chose unexpected preset");
  receipt.normalizedPreset = config.preset;
  const loader = createLoader({ container: slot, config });
  status.textContent = "Loading…";
  try {
    loader.show();
    await waitFor(() => loader.getState().status === "submitted");
    const mount = slot.querySelector(":scope > [data-loadometry-orbit][aria-hidden=true]");
    ensure(mount, "no owned Orbit surface after submission");
    ensure(matchMedia("(prefers-reduced-motion: reduce)").matches, "fixture preference unavailable");
    await awaitCapture("orbit");
    receipt.orbitSubmitted = true;
    try {
      normalizeConfig({ preset: "block", camera: {} });
      throw new Error("unsupported configuration was accepted");
    } catch (error) {
      ensure(error instanceof LoaderError && error.code === "unsupported-config", "unexpected rejection");
      receipt.unsupported = error.code;
    }
    status.textContent = "Ready";
  } finally {
    loader.hide();
    ensure(slot.childElementCount === 0, "hide did not withdraw the Orbit host");
    loader.destroy();
    receipt.vanillaDestroyed = loader.getState().status === "destroyed";
    ensure(receipt.vanillaDestroyed, "vanilla destroy did not complete");
  }
  const root = createRoot(framework);
  let rendered = false;
  try {
    root.render(<StrictMode><Decorator /></StrictMode>);
    await waitFor(() => Boolean(framework.querySelector(".slot > [data-loadometry-svg][aria-hidden=true]")));
    ensure(Number(receipt.reactSetup) === 2, "StrictMode did not exercise remount");
    await awaitCapture("block");
    rendered = true;
  } finally {
    root.unmount();
  }
  receipt.reactRenderedAndUnmounted = rendered && !framework.firstChild && receipt.reactCleanup === 2;
  ensure(receipt.reactRenderedAndUnmounted, "React cleanup evidence missing");
  ensure(status.textContent === "Ready", "application-owned semantic status was lost");
}

void run().then(
  () => { document.querySelector("output")!.textContent = JSON.stringify({ ok: true, ...receipt }); },
  (error: Error) => { document.querySelector("output")!.textContent = JSON.stringify({ ok: false, error: error.message, ...receipt }); },
);
