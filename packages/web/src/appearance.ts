import type { Preset } from "./config.js";
import { freeze, uncurry } from "./intrinsics.js";

/**
 * ADR-0011 appearance roles. Signed weights in hundredths, per preset, in the
 * order of the existing source-owned role slots. Provisional coefficients,
 * pending Owner visual approval.
 */
const weights = freeze({
  block: freeze([0, 26, -30]),
  orbit: freeze([54, 26, 0, -27, -45]),
  helix: freeze([-26, -10, 12, 32]),
  crystal: freeze([-35, 0, 22, -12, 44, 9]),
  wave: freeze([-25, -8, 22, 10]),
  particle: freeze([-30, -12, 20, 6]),
} as const);

/** The number of explicit roles each preset's surface accepts. */
export const roleCount = (preset: Preset): number => weights[preset].length;

const digits = "0123456789ABCDEF";
const floor = Math.floor;
const abs = Math.abs;
const isArray = Array.isArray;
const NativeError = Error;
const sliceString = uncurry(String.prototype.slice);

/** One canonical uppercase `#RRGGBB` string; operators and indexing only. */
export function canonicalColor(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 7 || value[0] !== "#")
    return false;
  for (let index = 1; index < 7; index++) {
    const c = value[index];
    if (!((c >= "0" && c <= "9") || (c >= "A" && c <= "F"))) return false;
  }
  return true;
}

function digit(c: string): number {
  let value = 0;
  while (value < 16 && digits[value] !== c) value++;
  if (value === 16) throw new NativeError("Noncanonical base color");
  return value;
}

function byte(value: number): string {
  return digits[value >> 4] + digits[value & 15];
}

/**
 * Integer sRGB byte mixing of one canonical base with white (+m) or black
 * (−m), per channel: floor(((100 − m)·c + m·anchor + 50) / 100).
 */
export function mix(base: string, weight: number): string {
  const m = abs(weight);
  const anchor = weight > 0 ? 255 : 0;
  let out = "#";
  for (let channel = 0; channel < 3; channel++) {
    const c = digit(base[1 + 2 * channel]) * 16 + digit(base[2 + 2 * channel]);
    out += byte(floor(((100 - m) * c + m * anchor + 50) / 100));
  }
  return out;
}

/**
 * A bounded role table for one effective color, with the staging suffix the
 * surfaces decode: `,["#RRGGBB",…]` appended to a frame's staging array.
 */
export type RoleTable = Readonly<{
  preset: Preset;
  baseColor: string;
  roles: readonly string[];
  staging: string;
}>;

export function roleTable(preset: Preset, baseColor: string): RoleTable {
  const table = weights[preset];
  const roles: string[] = [];
  let staging = ",[";
  for (let index = 0; index < table.length; index++) {
    const role = mix(baseColor, table[index]);
    roles[index] = role;
    staging += `${index ? "," : ""}"${role}"`;
  }
  return freeze({
    preset,
    baseColor,
    roles: freeze(roles),
    staging: `${staging}]`,
  });
}

/**
 * Appends the role table to one frame's staging array. The omitted
 * appearance path returns the original staging unchanged.
 */
export function stageRoles(staging: string, table: RoleTable | undefined) {
  return table ? `${sliceString(staging, 0, -1)}${table.staging}]` : staging;
}

/**
 * Splits a decoded staging array into the legacy data and an optional
 * explicit role table. A trailing array whose first entry is a string is a
 * role table; it must hold exactly `count` canonical colors. No legacy
 * staging ends in such an array.
 */
export function takeRoles(
  data: unknown[],
  count: number,
): readonly string[] | undefined {
  const last: unknown = data[data.length - 1];
  if (!isArray(last) || typeof last[0] !== "string") return undefined;
  if (last.length !== count)
    throw new NativeError("Unexpected role table shape");
  for (let index = 0; index < count; index++)
    if (!canonicalColor(last[index]))
      throw new NativeError("Invalid role color");
  data.length--;
  return last as string[];
}
