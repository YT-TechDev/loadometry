// Build-time projection of the active MotionConfig schema. References and
// oneOf branches here follow its local $defs / preset discriminator layout.
function settings(schema, properties) {
  const enums = {};
  for (const [key, field] of Object.entries(properties)) {
    const value = field.$ref ? schema.$defs[field.$ref.split("/").at(-1)] : field;
    if (value.enum) enums[key] = value.enum;
    else if (Object.hasOwn(value, "const")) enums[key] = [value.const];
  }
  return { keys: Object.keys(properties), enums };
}

// Reviewed notes keyed by stable IDs. References resolve beside the index.
// Only normalizeConfig decides admission, including on binary64 boundaries.
const restrictions = {
  "plain-data": {
    rule: "Plain enumerable own data only. Undefined means omitted only on allowed optional keys.",
    ref: "api-reference.md#schema-scope",
  },
  "no-material": {
    rule: "Any own material key is unsupported.",
    ref: "presets.md#shared-controls",
  },
  "block-camera": {
    rule: "No camera commands or own camera key, even undefined.",
    ref: "api-reference.md#camera-commands",
  },
  "block-repeat": {
    rule: "Object repeat requires gap 0.",
    ref: "presets.md#geometry",
  },
  "orbit-spacing": {
    rule: "size <= radius/2 and, from count 6, size strictly below the binary64 half-chord cutoff. Check effective defaults too.",
    ref: "presets.md#geometry",
  },
  "camera-path": {
    rule: "Custom orbit requires a nonzero axis. Only closing angles (0 or 360 degrees) allow repeat. Partial angles and swing require pingPong.",
    ref: "presets.md#camera",
  },
};

export function capabilities(packageVersion, schema, normalizeConfig) {
  const { playback, camera, appearance } = schema.$defs;
  const presets = {};
  for (const preset of schema.properties.preset.enum) {
    const branch = schema.allOf.find((item) => item.if.properties.preset.const === preset);
    const fields = { ...schema.properties, ...branch.then.properties };
    const object = schema.$defs[fields.object.$ref.split("/").at(-1)];
    presets[preset] = {
      keys: Object.keys(fields).filter((key) => fields[key] !== false),
      object: settings(schema, object.properties),
      camera: Boolean(fields.camera),
      appearance: Boolean(fields.appearance),
      defaults: normalizeConfig({ preset }),
      restrictions: [
        "plain-data",
        "no-material",
        ...(fields.camera ? ["camera-path"] : ["block-camera", "block-repeat"]),
        ...(preset === "orbit" ? ["orbit-spacing"] : []),
      ],
    };
  }
  return (
    JSON.stringify({
      formatVersion: 1,
      packageVersion,
      configVersions: [schema.properties.version.const],
      authority: "Descriptive only. Use normalizeConfig for configuration admission.",
      playback: settings(schema, playback.properties),
      camera: {
        keys: Object.keys(camera.properties),
        motion: camera.properties.motion.oneOf.map(({ properties }) =>
          settings(schema, properties),
        ),
      },
      appearance: settings(schema, appearance.properties),
      presets,
      restrictions,
      runtime: {
        environment:
          "WebAssembly, closed shadow DOM, ResizeObserver, matchMedia, AbortController, animation frames, performance.now and DOM/CSSOM. No legacy MutationEvent. CSP must permit Wasm.",
        enrollment:
          "One trusted copy per realm. First valid creation captures operations. Use an exclusive connected HTMLElement in that document. Revocation is terminal.",
        activation:
          "Give the container nonzero size. Call show before commands. Acceptance does not certify presentation. Hide clears overrides.",
        reducedMotion:
          "Reduced or unknown preference uses static motion and snaps finite commands to target.",
        refs: [
          "integration.md#environment",
          "api-reference.md#lifecycle",
          "api-reference.md#camera-commands",
        ],
      },
    }) + "\n"
  );
}

export function checkDocuments(version, guide, json) {
  if (guide.match(/^`loadometry` \*\*([^*]+)\*\* is /m)?.[1] !== version)
    throw new Error("agent guide version mismatch");
  if (Buffer.byteLength(json) > 8192) throw new Error("capabilities exceed 8192 bytes");
  const index = JSON.parse(json);
  if (index.packageVersion !== version) throw new Error("capability version mismatch");
  if (json !== JSON.stringify(index) + "\n") throw new Error("noncanonical capability encoding");
}
