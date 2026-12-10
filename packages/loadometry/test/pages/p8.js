// P-8 admission matrix (docs/phase-5b-plan.md) as fresh inputs per call.
export function matrix() {
  const reads = { accessor: 0, option: 0 };
  const cycle = { preset: "orbit", object: {} };
  cycle.object.self = cycle;
  const accepted = [
    [
      "orbit count undefined",
      { preset: "orbit", object: { count: undefined } },
    ],
    ["version undefined", { version: undefined, preset: "orbit" }],
    ["playback undefined", { preset: "orbit", playback: undefined }],
    ["object undefined", { preset: "orbit", object: undefined }],
    ["camera undefined", { preset: "orbit", camera: undefined }],
    [
      "playback.speed undefined",
      { preset: "orbit", playback: { speed: undefined } },
    ],
    [
      "camera.motion undefined",
      { preset: "orbit", camera: { motion: undefined } },
    ],
    [
      "angleDeg undefined",
      {
        preset: "orbit",
        camera: {
          motion: { type: "orbit", axis: [0, 1, 0], angleDeg: undefined },
        },
      },
    ],
    [
      "block track undefined",
      {
        preset: "block",
        object: { durationMs: undefined, gap: undefined, easing: undefined },
      },
    ],
  ];
  const rejected = [
    [
      "unknown key undefined",
      { preset: "orbit", extra: undefined },
      "invalid-config",
    ],
    [
      "foreign geometry undefined",
      { preset: "orbit", object: { amplitude: undefined } },
      "invalid-config",
    ],
    [
      "block camera undefined",
      { preset: "block", camera: undefined },
      "unsupported-config",
    ],
    ["block camera {}", { preset: "block", camera: {} }, "unsupported-config"],
    [
      "material undefined",
      { preset: "orbit", material: undefined },
      "unsupported-config",
    ],
    ["material {}", { preset: "orbit", material: {} }, "unsupported-config"],
    ["preset undefined", { preset: undefined }, "invalid-config"],
    ["preset missing", {}, "invalid-config"],
    [
      "orbit axis undefined",
      {
        preset: "orbit",
        camera: { motion: { type: "orbit", axis: undefined } },
      },
      "invalid-config",
    ],
    [
      "fixed durationMs undefined",
      {
        preset: "orbit",
        camera: { motion: { type: "fixed", durationMs: undefined } },
      },
      "invalid-config",
    ],
    [
      "fixed durationMs 1",
      { preset: "orbit", camera: { motion: { type: "fixed", durationMs: 1 } } },
      "invalid-config",
    ],
    [
      "accessor returning undefined",
      Object.defineProperty({ preset: "orbit" }, "object", {
        get: () => {
          reads.accessor++;
          return undefined;
        },
        enumerable: true,
      }),
      "invalid-config",
    ],
    [
      "accessor returning valid data",
      Object.defineProperty({ preset: "orbit" }, "object", {
        get: () => {
          reads.accessor++;
          return {};
        },
        enumerable: true,
      }),
      "invalid-config",
    ],
    [
      "inherited settings",
      { preset: "orbit", object: Object.create({ count: 3 }) },
      "invalid-config",
    ],
    ["symbol key", { preset: "orbit", [Symbol("x")]: 1 }, "invalid-config"],
    ["cycle", cycle, "invalid-config"],
    [
      "non-JSON value",
      { preset: "orbit", object: { count: 3n } },
      "invalid-config",
    ],
    ["config undefined", undefined, "invalid-config"],
  ];
  const options = (container) => {
    const config = { preset: "orbit" };
    return [
      [
        "delayMs undefined",
        { container, config, delayMs: undefined },
        "accepted",
      ],
      ["unknown option", { container, config, extra: 1 }, "invalid-config"],
      [
        "unknown option undefined",
        { container, config, extra: undefined },
        "invalid-config",
      ],
      [
        "option accessor",
        Object.defineProperty({ container, config }, "delayMs", {
          get: () => {
            reads.option++;
            return 0;
          },
          enumerable: true,
        }),
        "invalid-config",
      ],
      ["config undefined", { container, config: undefined }, "invalid-config"],
      ["config missing", { container }, "invalid-config"],
      [
        "container undefined",
        { container: undefined, config },
        "invalid-container",
      ],
    ];
  };
  return { accepted, rejected, options, reads };
}

export function containsUndefined(value) {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null) return false;
  return Object.keys(value).some((key) => containsUndefined(value[key]));
}

export function code(call) {
  try {
    call();
    return "accepted";
  } catch (error) {
    if (error?.name === "LoaderError" && typeof error.code === "string")
      return error.code;
    return `other:${error?.name}:${error?.message}`;
  }
}
