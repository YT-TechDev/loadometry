import type {
  MotionConfig,
  NormalizedConfig,
  NormalizedTrack,
} from "../../src/config.js";
import type { Loader, LoaderOptions } from "../../src/loader.js";

const configurations = {
  block: {
    default: { preset: "block" },
    motion: {
      preset: "block",
      object: { durationMs: 1200, easing: "easeInOutCubic" },
    },
    custom: {
      preset: "block",
      object: { halfEdge: 0.65, gap: 1.35, durationMs: 1100, easing: "linear" },
    },
  },
  orbit: {
    default: { preset: "orbit" },
    motion: {
      preset: "orbit",
      object: { durationMs: 1600 },
      camera: { motion: { type: "diagonalRight", durationMs: 5300 } },
    },
    custom: {
      preset: "orbit",
      object: { count: 5, radius: 1.2, size: 0.4, durationMs: 2200 },
      camera: { motion: { type: "swing", durationMs: 3600 } },
    },
  },
} as const satisfies Record<
  string,
  Record<"default" | "motion" | "custom", MotionConfig>
>;

const cameraTrackDefaults = {
  durationMs: 5000,
  rate: 1,
  phase: 0,
  easing: "linear",
  loop: "repeat",
} as const;

type CreateLoader = (options: LoaderOptions) => Loader;
type Preset = keyof typeof configurations;
type Orbit = Extract<NormalizedConfig, { preset: "orbit" }>;
type Camera = Orbit["camera"];

function mountPanel(preset: Preset, createLoader: CreateLoader) {
  const panel = document.getElementById(preset);
  const title = panel?.querySelector("h2");
  const template =
    document.querySelector<HTMLTemplateElement>("#panel-template");
  if (!panel || !title || !template) return;
  const contents = template.content.cloneNode(true) as DocumentFragment;
  const heading = document.createElement("div");
  heading.className = "heading";
  const example = contents.querySelector("label");
  if (!example) return;
  heading.append(title, example);
  panel.prepend(heading);
  panel.append(contents);

  function find<T extends Element>(selector: string): T {
    const element = panel?.querySelector<T>(selector);
    if (!element) throw new Error(`Missing playground control ${selector}`);
    return element;
  }

  type Field = HTMLInputElement | HTMLSelectElement;
  const field = (name: string) => find<Field>(`[name="${name}"]`);
  const read = (name: string) => field(name).value;
  const number = (name: string) =>
    find<HTMLInputElement>(`input[name="${name}"]`).valueAsNumber;
  const set = (name: string, value: string | number) => {
    field(name).value = String(value);
  };

  const slot = find<HTMLElement>(".slot");
  const summary = find<HTMLElement>(".cycle-summary");
  const status = find<HTMLOutputElement>("output");
  const json = find<HTMLTextAreaElement>("textarea");
  const transport = panel.querySelectorAll<HTMLButtonElement>(
    "button[data-action]",
  );
  const cameraControls = find<HTMLFieldSetElement>(".camera");
  const cameraTrack = find<HTMLElement>(".camera-track");
  const customAxis = find<HTMLElement>(".custom-axis");
  const cameraNote = find<HTMLElement>(".camera-note");

  cameraControls.hidden = preset === "block";
  find<HTMLElement>(".block-note").hidden = preset === "orbit";
  let loader: Loader | undefined;
  let current: MotionConfig = configurations[preset].motion;

  function report(message: string, error = false) {
    if (error) status.dataset.error = "";
    else delete status.dataset.error;
    status.value = message;
  }

  function controlsEnabled(enabled: boolean) {
    for (const button of transport) {
      button.disabled =
        button.dataset.action === "remount" ? enabled : !enabled;
    }
    for (const group of panel?.querySelectorAll<HTMLFieldSetElement>(
      "fieldset.settings",
    ) ?? []) {
      group.disabled = !enabled;
    }
    field("example").disabled = !enabled;
  }

  function guard(operation: () => void) {
    try {
      operation();
    } catch (error) {
      const code =
        error instanceof Error && "code" in error ? `${error.code} · ` : "";
      const message = error instanceof Error ? error.message : "Update failed";
      report(`${code}${message}`, true);
    }
  }

  function writeTrack(prefix: "object" | "camera", track: NormalizedTrack) {
    set(`${prefix}Duration`, track.durationMs);
    set(`${prefix}Rate`, track.rate);
    set(`${prefix}Phase`, track.phase);
    set(`${prefix}Easing`, track.easing);
    set(`${prefix}Loop`, track.loop);
  }

  function readTrack(prefix: "object" | "camera"): NormalizedTrack {
    return {
      durationMs: number(`${prefix}Duration`),
      rate: number(`${prefix}Rate`),
      phase: number(`${prefix}Phase`),
      easing: read(`${prefix}Easing`) as NormalizedTrack["easing"],
      loop: read(`${prefix}Loop`) as NormalizedTrack["loop"],
    };
  }

  function showPathFields(type: string) {
    cameraTrack.hidden = type === "fixed";
    customAxis.hidden = type !== "orbit";
    cameraNote.textContent =
      type === "swing"
        ? "Swing requires ping-pong."
        : type === "orbit"
          ? "Repeat requires a 360° rotation or a static 0° angle."
          : "";
    cameraNote.hidden = cameraNote.textContent === "";
  }

  function writeCamera(camera: Camera) {
    set("yaw", camera.yawDeg);
    set("pitch", camera.pitchDeg);
    set("roll", camera.rollDeg);
    set("zoom", camera.zoom);
    const motion = camera.motion;
    set("cameraType", motion.type);
    showPathFields(motion.type);
    writeTrack(
      "camera",
      motion.type === "fixed" ? cameraTrackDefaults : motion,
    );
    const axis = motion.type === "orbit" ? motion.axis : [-1, 1, 0];
    set("axisX", axis[0]);
    set("axisY", axis[1]);
    set("axisZ", axis[2]);
    set("angle", motion.type === "orbit" ? motion.angleDeg : 360);
  }

  function readCamera(): Camera {
    const type = read("cameraType") as Camera["motion"]["type"];
    const view = {
      yawDeg: number("yaw"),
      pitchDeg: number("pitch"),
      rollDeg: number("roll"),
      zoom: number("zoom"),
    };
    if (type === "fixed") return { ...view, motion: { type } };
    const track = readTrack("camera");
    if (type === "orbit") {
      const axis = [number("axisX"), number("axisY"), number("axisZ")] as const;
      return {
        ...view,
        motion: { ...track, type, axis, angleDeg: number("angle") },
      };
    }
    return { ...view, motion: { ...track, type } };
  }

  function reflect(config: NormalizedConfig, writeFields: boolean) {
    current = config;
    if (writeFields) {
      set("speed", config.playback.speed);
      set("direction", config.playback.direction);
      writeTrack("object", config.object);
      if (config.preset === "orbit") writeCamera(config.camera);
    }
    const motion = config.preset === "orbit" && config.camera.motion;
    const cameraMs = motion && motion.type !== "fixed" ? motion.durationMs : 0;
    summary.textContent =
      `Object ${config.object.durationMs.toLocaleString("en")} ms` +
      (cameraMs
        ? ` · Camera ${cameraMs.toLocaleString("en")} ms`
        : " · Fixed view");
  }

  function exportJson(config: NormalizedConfig) {
    json.value = JSON.stringify(config, null, 2);
  }

  function apply(config: MotionConfig, message: string) {
    if (!loader) return;
    loader.configure(config);
    const normalized = loader.getConfig();
    reflect(normalized, true);
    exportJson(normalized);
    report(message);
  }

  function editControls() {
    const config = loader?.getConfig();
    if (!config || !loader) return;
    const playback = {
      speed: number("speed"),
      direction: read("direction") as NormalizedConfig["playback"]["direction"],
    };
    const track = readTrack("object");
    const proposal =
      config.preset === "orbit"
        ? {
            ...config,
            playback,
            object: { ...config.object, ...track },
            camera: readCamera(),
          }
        : { ...config, playback, object: { ...config.object, ...track } };
    loader.configure(proposal);
    reflect(loader.getConfig(), false);
    set("example", "");
    report("Configuration applied.");
  }

  function mount() {
    const created = createLoader({ container: slot, config: current });
    loader = created;
    controlsEnabled(true);
    const normalized = created.getConfig();
    reflect(normalized, true);
    exportJson(normalized);
    created.show();
    report("Show requested.");
  }

  panel.addEventListener("input", (event) => {
    if (event.target instanceof HTMLInputElement) guard(editControls);
  });

  panel.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const { name, value } = event.target;
    guard(() => {
      if (name === "previewSize") {
        const size = value === "auto" ? "" : `${value}px`;
        slot.style.width = size;
        slot.style.height = size;
        if (size) slot.dataset.sized = "";
        else delete slot.dataset.sized;
        return;
      }
      if (name === "example") {
        const variant =
          value === "custom" || value === "default" ? value : "motion";
        apply(configurations[preset][variant], "Configuration applied.");
        return;
      }
      if (name === "cameraType") {
        showPathFields(value);
        set(
          "cameraLoop",
          value === "swing" ||
            (value === "orbit" && number("angle") > 0 && number("angle") < 360)
            ? "pingPong"
            : "repeat",
        );
      }
      editControls();
    });
  });

  for (const button of transport) {
    button.addEventListener("click", () =>
      guard(() => {
        switch (button.dataset.action) {
          case "show":
            loader?.show();
            report("Show requested.");
            break;
          case "hide":
            loader?.hide();
            report("Hidden.");
            break;
          case "pause":
            loader?.pause();
            report("Paused.");
            break;
          case "resume":
            loader?.resume();
            report("Resumed.");
            break;
          case "reset":
            loader?.reset();
            report("Initial phases restored.");
            break;
          case "destroy":
            loader?.destroy();
            loader = undefined;
            controlsEnabled(false);
            report("Destroyed.");
            break;
          case "remount":
            mount();
            break;
          case "import": {
            const imported: unknown = JSON.parse(json.value);
            if (
              typeof imported === "object" &&
              imported !== null &&
              "preset" in imported &&
              (imported.preset === "block" || imported.preset === "orbit") &&
              imported.preset !== preset
            ) {
              report(
                `unsupported-config · This preview accepts ${preset} configurations.`,
                true,
              );
              break;
            }
            apply(imported as MotionConfig, "Configuration imported.");
            set("example", "");
            break;
          }
          case "export":
            if (loader) exportJson(loader.getConfig());
            report("Current configuration exported.");
            break;
        }
      }),
    );
  }
  guard(mount);
}

export function run(createLoader: CreateLoader) {
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const motion = document.getElementById("motion");
  const updatePreference = () => {
    if (motion) {
      motion.textContent = preference.matches
        ? "Reduced motion · static previews"
        : "Motion enabled · follows system preference";
    }
  };
  preference.addEventListener("change", updatePreference);
  updatePreference();
  mountPanel("block", createLoader);
  mountPanel("orbit", createLoader);
}
