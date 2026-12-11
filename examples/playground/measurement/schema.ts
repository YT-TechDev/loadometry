import schemaV1 from "./evidence-v1.schema.json" with { type: "json" };

type Schema = boolean | {
  $ref?: string;
  type?: "object" | "array" | "number" | "integer" | "boolean" | "string" | "null";
  const?: unknown;
  enum?: readonly unknown[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  pattern?: string;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  contains?: Schema;
  required?: readonly string[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean;
  anyOf?: readonly Schema[];
  oneOf?: readonly Schema[];
  allOf?: readonly Schema[];
  not?: Schema;
  if?: Schema;
  then?: Schema;
};

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function equalJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => equalJson(item, right[index]));
  }
  if (isObject(left) && isObject(right)) {
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length &&
      keys.every((key) => Object.hasOwn(right, key) && equalJson(left[key], right[key]));
  }
  return false;
}

// Evaluate the keywords used by the bundled v1 schema. References are local.
const schema = schemaV1 as Schema;
const definitions = schemaV1.$defs as Record<string, Schema>;

function check(value: unknown, rule: Schema, path: string): string | undefined {
  const issue = (message: string) => `${path} ${message}`;
  if (rule === false) return issue("is forbidden");
  if (rule === true) return;
  if (rule.$ref) {
    const definition = definitions[rule.$ref.slice("#/$defs/".length)];
    if (!rule.$ref.startsWith("#/$defs/") || !definition) throw new Error(`Invalid schema reference ${rule.$ref}`);
    const error = check(value, definition, path);
    if (error) return error;
  }
  const type = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  if (rule.type && (rule.type === "integer" ? !Number.isInteger(value) : type !== rule.type)) {
    return issue(`must have type ${rule.type}`);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return issue("must be finite");
    if ((rule.minimum !== undefined && value < rule.minimum) ||
        (rule.maximum !== undefined && value > rule.maximum) ||
        (rule.exclusiveMinimum !== undefined && value <= rule.exclusiveMinimum) ||
        (rule.exclusiveMaximum !== undefined && value >= rule.exclusiveMaximum)) {
      return issue("is outside the numeric bounds");
    }
  }
  if (Object.hasOwn(rule, "const") && !equalJson(value, rule.const)) return issue("has an unexpected value");
  if (rule.enum && !rule.enum.some((candidate) => equalJson(value, candidate))) return issue("is outside the allowed values");
  if (typeof value === "string" && rule.pattern && !new RegExp(rule.pattern).test(value)) {
    return issue("does not match the expected format");
  }
  if (Array.isArray(value)) {
    if ((rule.minItems !== undefined && value.length < rule.minItems) ||
        (rule.maxItems !== undefined && value.length > rule.maxItems)) return issue("has an invalid length");
    if (rule.contains !== undefined && !value.some((item) => !check(item, rule.contains!, path))) {
      return issue("is missing a required array item");
    }
    const items = rule.items;
    if (items !== undefined) {
      for (const [index, item] of value.entries()) {
        const error = check(item, items, `${path}[${index}]`);
        if (error) return error;
      }
    }
  }
  if (isObject(value)) {
    for (const key of rule.required ?? []) {
      if (!Object.hasOwn(value, key)) return issue(`is missing ${key}`);
    }
    for (const [key, item] of Object.entries(value)) {
      const property = rule.properties && Object.hasOwn(rule.properties, key) ? rule.properties[key] : undefined;
      const error = check(item, property ?? rule.additionalProperties ?? true, `${path}.${key}`);
      if (error) return error;
    }
  }
  const matches = (candidate: Schema) => !check(value, candidate, path);
  if (rule.anyOf && !rule.anyOf.some(matches)) return issue("does not match any allowed shape");
  if (rule.oneOf && rule.oneOf.filter(matches).length !== 1) return issue("must match exactly one allowed shape");
  if (rule.not !== undefined && matches(rule.not)) return issue("matches a forbidden shape");
  for (const candidate of rule.allOf ?? []) {
    const error = check(value, candidate, path);
    if (error) return error;
  }
  if (rule.if !== undefined && rule.then !== undefined && matches(rule.if)) return check(value, rule.then, path);
}

export function evidenceSchemaIssue(value: unknown): string | undefined {
  if (!isObject(value) || value.recordVersion !== 1) return "$.recordVersion must be the supported version 1";
  return check(value, schema, "$");
}
