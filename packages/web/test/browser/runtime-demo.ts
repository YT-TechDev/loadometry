import type {
  MotionConfig,
  NormalizedCamera,
  NormalizedConfig,
  NormalizedTrack,
  Preset,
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
  helix: {
    default: { preset: "helix" },
    motion: {
      preset: "helix",
      object: { durationMs: 2300 },
      camera: { motion: { type: "swing", durationMs: 5600 } },
    },
    custom: {
      preset: "helix",
      object: { count: 18, turns: 2.5, radius: 0.75, height: 3 },
    },
  },
  crystal: {
    default: { preset: "crystal" },
    motion: {
      preset: "crystal",
      object: { durationMs: 2400 },
      camera: { motion: { type: "up", durationMs: 7100 } },
    },
    custom: { preset: "crystal", object: { size: 1.5, pulse: 0.4 } },
  },
  wave: {
    default: { preset: "wave" },
    motion: {
      preset: "wave",
      object: { durationMs: 1800 },
      camera: { motion: { type: "swing", durationMs: 5900 } },
    },
    custom: {
      preset: "wave",
      object: { count: 15, amplitude: 1.25, wavelength: 6 },
    },
  },
  particle: {
    default: { preset: "particle" },
    motion: {
      preset: "particle",
      object: { durationMs: 3000 },
      camera: { motion: { type: "diagonalLeft", durationMs: 6800 } },
    },
    custom: {
      preset: "particle",
      object: { count: 48, radius: 2, seed: 2026 },
    },
  },
} as const satisfies Record<
  Preset,
  Record<"default" | "motion" | "custom", MotionConfig>
>;

type GeometryField = Readonly<{
  label: string;
  min: number;
  max: number;
  integer?: true;
}>;

type GeometryFields = {
  [P in Preset]: Record<
    Exclude<
      keyof Extract<NormalizedConfig, { preset: P }>["object"],
      keyof NormalizedTrack
    >,
    GeometryField
  >;
};

const geometry: GeometryFields = {
  block: {
    halfEdge: { label: "Half edge", min: 1 / 1024, max: 1 },
    gap: { label: "Gap", min: 0, max: 4 },
  },
  orbit: {
    count: { label: "Count", min: 1, max: 32, integer: true },
    radius: { label: "Ring radius", min: 0.25, max: 3 },
    size: { label: "Sphere radius", min: 0.05, max: 0.5 },
  },
  helix: {
    count: { label: "Count", min: 2, max: 32, integer: true },
    turns: { label: "Turns", min: 1, max: 4 },
    radius: { label: "Helix radius", min: 0.25, max: 3 },
    height: { label: "Height", min: 0.25, max: 4 },
  },
  crystal: {
    size: { label: "Size", min: 0.25, max: 2 },
    pulse: { label: "Pulse", min: 0, max: 0.5 },
  },
  wave: {
    count: { label: "Count", min: 2, max: 32, integer: true },
    amplitude: { label: "Amplitude", min: 0, max: 2 },
    wavelength: { label: "Wavelength (element spacings)", min: 2, max: 16 },
  },
  particle: {
    count: { label: "Count", min: 1, max: 64, integer: true },
    radius: { label: "Cloud radius", min: 0.25, max: 3 },
    seed: { label: "Seed", min: 0, max: 4294967295, integer: true },
  },
};

const presets = Object.keys(configurations) as Preset[];
const cameraTrackDefaults = {
  durationMs: 5000,
  rate: 1,
  phase: 0,
  easing: "linear",
  loop: "repeat",
} as const;

type CreateLoader = (options: LoaderOptions) => Loader;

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
  const geometryControls = find<HTMLElement>(".geometry-fields");
  const fields = Object.entries<GeometryField>(geometry[preset]);

  cameraControls.hidden = preset === "block";
  find<HTMLElement>(".block-note").hidden = preset !== "block";
  find<HTMLElement>(".orbit-note").hidden = preset !== "orbit";
  for (const [name, { label, min, max, integer }] of fields) {
    const control = document.createElement("input");
    control.type = "number";
    control.name = name;
    control.min = String(min);
    control.max = String(max);
    control.step = integer ? "1" : "any";
    const caption = document.createElement("label");
    caption.append(label, control);
    geometryControls.append(caption);
  }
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

  function writeCamera(camera: NormalizedCamera) {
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

  function readCamera(): NormalizedCamera {
    const type = read("cameraType") as NormalizedCamera["motion"]["type"];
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
      const values: Readonly<Record<string, number | string>> = config.object;
      for (const [name] of fields) set(name, values[name]);
      if (config.preset !== "block") writeCamera(config.camera);
    }
    const motion = config.preset !== "block" && config.camera.motion;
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
    const shape = Object.fromEntries(
      fields.map(([name]) => [name, number(name)]),
    );
    function editConfig<T extends NormalizedConfig>(snapshot: T): T {
      const edited = {
        ...snapshot,
        playback,
        object: { ...snapshot.object, ...track, ...shape },
      };
      return snapshot.preset === "block"
        ? edited
        : { ...edited, camera: readCamera() };
    }
    loader.configure(editConfig(config));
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
              typeof imported.preset === "string" &&
              Object.hasOwn(configurations, imported.preset) &&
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

function mountCatalog(createLoader: CreateLoader) {
  const catalog = document.querySelector<HTMLElement>(".catalog");
  const cards = catalog?.querySelector<HTMLElement>(".catalog-cards");
  const size = catalog?.querySelector<HTMLSelectElement>(
    "[name=comparisonSize]",
  );
  const motion = catalog?.querySelector<HTMLSelectElement>(
    "[name=comparisonMotion]",
  );
  const editorGroup = document.getElementById("preset-editors");
  if (!catalog || !cards || !size || !motion || !editorGroup) return;

  const editors = new Set<Preset>(["block", "orbit"]);
  const previews = new Map<
    Preset,
    { button: HTMLButtonElement; loader: Loader }
  >();

  const select = (preset: Preset) => {
    editorGroup.dataset.selected = preset;
    for (const [name, { button }] of previews) {
      const selected = name === preset;
      button.ariaExpanded = String(selected);
      const editor = document.getElementById(name);
      if (editor) editor.hidden = !selected;
    }
    if (!editors.has(preset)) {
      mountPanel(preset, createLoader);
      editors.add(preset);
    }
  };

  for (const preset of presets) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.preset = preset;
    button.ariaExpanded = String(editors.has(preset));
    const slot = document.createElement("div");
    slot.className = "catalog-slot";
    button.textContent =
      document.getElementById(`${preset}-title`)?.textContent ?? preset;
    const card = document.createElement("div");
    card.className = "catalog-card";
    card.append(slot, button);
    cards.append(card);
    const loader = createLoader({
      container: slot,
      config: configurations[preset].default,
    });
    previews.set(preset, { button, loader });
    button.addEventListener("click", () => select(preset));
    loader.show();
  }

  size.addEventListener("change", () => {
    catalog.style.setProperty("--comparison-size", `${size.value}px`);
  });
  motion.addEventListener("change", () => {
    for (const { loader } of previews.values()) {
      if (motion.value === "hold") {
        loader.pause();
        loader.reset();
      } else loader.resume();
    }
  });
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
  mountCatalog(createLoader);
}
