// JSON-text boundary only. Never inspect arbitrary caller objects or forward
// values, key names, parser messages or LoaderError messages to diagnostics.
const category = (value) => value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
const own = (obj, key) => obj !== null && typeof obj === "object" && Object.hasOwn(obj, key);
const detail = (code, rule, path, expected, rejectedCategory, conflicts = []) =>
  ({ code, rule, path, expected, rejectedCategory, conflicts });

export function validateText(text, normalize, schema, LoaderError) {
  if (typeof text !== "string") return { ok: false, detail: detail("invalid-json", "json-syntax", "", "json-text", category(text)) };
  let input;
  try { input = JSON.parse(text); }
  catch { return { ok: false, detail: detail("invalid-json", "json-syntax", "", "json-text", typeof text) }; }
  try { return { ok: true, config: normalize(input) }; }
  catch (err) {
    if (!(err instanceof LoaderError)) throw err;
    function oneChange(path, value, remove = false) {
      const draft = structuredClone(input);
      const parts = path.slice(1).split("/");
      const key = parts.pop();
      const object = parts.reduce((record, field) => record?.[field], draft);
      if (object === null || typeof object !== "object" || !own(object, key)) return false;
      if (remove) delete object[key]; else object[key] = value;
      try { normalize(draft); return true; }
      catch (cause) { if (!(cause instanceof LoaderError)) throw cause; return false; }
    }
    const code = err.code; // The packed normalizer makes the admission decision.
    if (input === null || typeof input !== "object" || Array.isArray(input))
      return { ok: false, detail: detail(code, "config-shape", "", "plain-record", category(input)) };
    if (own(input, "version") && input.version !== 1 && oneChange("/version", 1))
      return { ok: false, detail: detail(code, "configuration-version", "/version", "configuration-version-1", category(input.version)) };
    if (!schema.properties.preset.enum.includes(input.preset) && oneChange("/preset", "orbit"))
      return { ok: false, detail: detail(code, "preset", "/preset", "documented-preset", category(input.preset)) };
    if (own(input, "material") && oneChange("/material", null, true))
      return { ok: false, detail: detail(code, "appearance-unsupported", "/material", "omit-material", category(input.material)) };
    if (input.preset === "block" && own(input, "camera") && oneChange("/camera", null, true))
      return { ok: false, detail: detail(code, "block-fixed-view", "/camera", "omit-camera", category(input.camera)) };
    if (input.preset === "block" && input.object?.loop === "repeat" && (input.object.gap ?? normalize({ preset: "block" }).object.gap) !== 0 && oneChange("/object/loop", "pingPong"))
      return { ok: false, detail: detail(code, "block-repeat-gap", "/object/gap", "zero-gap-for-repeat", category(input.object.gap), ["/object/loop"]) };
    const motion = input.camera?.motion;
    const supportedPaths = schema.$defs.camera.properties.motion.oneOf.flatMap(({ properties }) => properties.type.enum ?? [properties.type.const]);
    if (typeof motion?.type === "string" && !supportedPaths.includes(motion.type) && oneChange("/camera/motion/type", "left"))
      return { ok: false, detail: detail(code, "camera-path", "/camera/motion/type", "documented-camera-path", "string") };
    if (motion?.type === "orbit" && Number.isFinite(motion.angleDeg) && motion.angleDeg > 0 && motion.angleDeg < 360 && motion.loop === "repeat" && oneChange("/camera/motion/loop", "pingPong"))
      return { ok: false, detail: detail(code, "partial-orbit-loop", "/camera/motion/loop", "pingPong-for-partial-orbit", "string", ["/camera/motion/angleDeg"]) };
    if (code === "invalid-config" && input.preset === "orbit" && schema.$defs.orbitObject.description && oneChange("/object", undefined, true))
      return { ok: false, detail: detail(code, "orbit-object", "/object", "orbit-object-domain-and-separation", category(input.object)) };
    if (code === "invalid-config" && own(input.camera, "zoom") && oneChange("/camera/zoom", null, true)) {
      const { minimum, maximum } = schema.$defs.camera.properties.zoom;
      return { ok: false, detail: detail(code, "camera-zoom", "/camera/zoom", { minimum, maximum }, category(input.camera.zoom)) };
    }
    // Conservative: do not associate unknown field names or multiple/fallback
    // cross-field failures with a guessed runtime path.
    return { ok: false, detail: detail(code, "unspecified", "", "consult-versioned-contract", "unknown") };
  }
}
