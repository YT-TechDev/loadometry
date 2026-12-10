// Consumer typecheck of the installed declarations under three resolutions.
import {
  createLoader,
  LoaderError,
  type MotionConfig,
  normalizeConfig,
} from "loadometry";

declare function applicationWork(): Promise<void>;
declare const element: HTMLElement;

const config: MotionConfig = {
  preset: "orbit",
  object: { count: 6, durationMs: 1800 },
  camera: { pitchDeg: 30, motion: { type: "swing" } },
};

export async function example(): Promise<void> {
  const loader = createLoader({ container: element, config });
  loader.show();
  try {
    await applicationWork();
  } finally {
    loader.hide();
  }
  loader.configure(loader.getConfig());
  const state = loader.getState();
  if (state.error) console.log(state.error.code satisfies string);
  loader.destroy();
}

export function load(json: string) {
  try {
    const normalized = normalizeConfig(JSON.parse(json));
    if (normalized.preset === "helix") return normalized.object.turns;
    return normalized.version;
  } catch (error) {
    if (error instanceof LoaderError && error.code === "invalid-config")
      return 0;
    throw error;
  }
}

// @ts-expect-error Block has no camera settings.
createLoader({ container: element, config: { preset: "block", camera: {} } });
// @ts-expect-error Unknown preset.
createLoader({ container: element, config: { preset: "cube" } });

const error: Error = new LoaderError("invalid-config", "Invalid input");
void error;

// @ts-expect-error The inherited Error-style constructor is unsupported.
new LoaderError("test");
// @ts-expect-error The message argument is required.
new LoaderError("invalid-config");
// @ts-expect-error The code must be a LoaderErrorCode.
new LoaderError("unknown", "test");
// @ts-expect-error The message argument must be a string.
new LoaderError("invalid-config", 42);
