// Research projection only: the packed schema describes shape and the packed
// normalizer supplies contextual defaults. No additional source of truth.
export function fields(schema, shape) {
  return Object.fromEntries(Object.entries(shape?.properties ?? {}).map(([name, value]) => {
    const ref = value.$ref?.match(/^#\/\$defs\/(\w+)$/)?.[1];
    const field = ref ? { ...schema.$defs[ref], ...value } : value;
    const hints = Object.fromEntries(
      ["type", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "enum", "const", "default"]
        .filter((key) => Object.hasOwn(field, key)).map((key) => [key, field[key]]),
    );
    return [name, hints];
  }));
}

export function capabilities(schema, normalize, version) {
  const result = {
    profile: "published-package",
    packageVersion: version,
    configurationVersion: normalize({ preset: schema.properties.preset.enum[0] }).version,
    shapeAuthority: "schema/config.schema.json",
    admissionAuthority: "normalizeConfig",
    shared: { playback: fields(schema, schema.$defs.playback), objectTrack: fields(schema, schema.$defs.blockObject) },
    cameraMotions: [],
    presets: {},
    experimentalCandidates: {
      note: "Research only; not supported by this package.",
      features: ["cameraTransition", "cameraInteraction", "palette", "opacity", "shading"],
    },
  };
  const track = result.shared.objectTrack;
  for (const key of ["gap", "halfEdge"]) delete track[key];
  // Object defaults differ by preset; the normalized preset entries carry them.
  for (const field of Object.values(track)) delete field.default;
  for (const p of schema.properties.preset.enum) {
    const objectBranch = schema.allOf.find((arm) => arm.if.properties.preset.const === p);
    if (!objectBranch) throw Error("Preset missing an object branch");
    const objectRef = objectBranch.then.properties.object.$ref.split("/").at(-1);
    const object = fields(schema, schema.$defs[objectRef]);
    for (const key of Object.keys(track)) delete object[key];
    const camera = objectBranch.then.properties.camera === false ? false : fields(schema, schema.$defs.camera);
    if (camera) delete camera.motion;
    const restrictions = p === "block"
      ? [{ id: "block-fixed-view", path: "/camera" }, { id: "block-repeat-gap", fields: ["/object/loop", "/object/gap"] }]
      : p === "orbit"
        ? [{ id: "orbit-geometry", note: schema.$defs[objectRef].description, fields: ["/object/count", "/object/radius", "/object/size"] }]
        : [];
    result.presets[p] = { object, camera, restrictions, defaults: normalize({ preset: p }) };
  }
  for (const arm of schema.$defs.camera.properties.motion.oneOf) {
    const names = arm.properties.type.enum ?? [arm.properties.type.const];
    for (const type of names) {
      const usable = fields(schema, arm);
      delete usable.type;
      if (Object.hasOwn(usable, "axis")) {
        const axis = schema.$defs.axis;
        usable.axis = { required: arm.required.includes("axis"), length: axis.minItems, component: axis.items, nonzero: Boolean(axis.contains) };
      }
      result.cameraMotions.push({
        type,
        fields: usable,
        defaults: normalize({ preset: "orbit", camera: { motion: type === "orbit" ? { type, axis: [0, 1, 0] } : { type } } }).camera.motion,
        ...(arm.description ? { conditionalDefaults: arm.description } : {}),
      });
    }
  }
  result.unsupported = [
    { feature: "appearance-overrides", path: "/material" },
    { feature: "block-camera", path: "/camera", preset: "block" },
    { feature: "camera-transition-or-interaction", phase: "research-only" },
  ];
  return result;
}

// A static lookup index is smaller than serializing all shared definitions
// for every consumer. Follow pointers into the already-shipped schema and
// call normalizeConfig for contextual defaults and final admission.
export function compactIndex(schema, expanded) {
  const presets = Object.fromEntries(schema.allOf.map((arm) => [
    arm.if.properties.preset.const,
    {
      object: arm.then.properties.object.$ref,
      camera: arm.then.properties.camera === false ? false : schema.properties.camera.$ref,
    },
  ]));
  return {
    profile: expanded.profile,
    packageVersion: expanded.packageVersion,
    configurationVersion: expanded.configurationVersion,
    shapeAuthority: expanded.shapeAuthority,
    admissionAuthority: expanded.admissionAuthority,
    playback: schema.properties.playback.$ref,
    cameraMotions: expanded.cameraMotions.map((motion) => motion.type),
    presets,
    unsupported: expanded.unsupported,
    experimentalCandidates: expanded.experimentalCandidates,
  };
}
