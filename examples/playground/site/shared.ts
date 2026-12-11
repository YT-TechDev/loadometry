import schema from "loadometry-schema";
import artifactManifest from "../published-artifact.json";
import { LoaderError, type Preset } from "loadometry";

export { schema };
// Keep the version 1 evidence fields while attributing new records to the release.
const { baseline, tree, version, sha256 } = artifactManifest;
export const artifact = { baseline, tree, version, sha256 };

export function readPreset(value: string): Preset {
  switch (value) {
    case "block": case "orbit": case "helix": case "crystal": case "wave": case "particle":
      return value;
    default:
      throw new LoaderError("invalid-config", `Unknown preset: ${value}`);
  }
}

export const presets = schema.properties.preset.enum.map(readPreset);

export function $<T extends HTMLElement>(id: string, type: abstract new (...args: never[]) => T): T;
export function $(id: string): HTMLElement;
export function $(id: string, type: abstract new (...args: never[]) => HTMLElement = HTMLElement): HTMLElement {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Expected ${type.name} for #${id}`);
  return element;
}
export const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");

export function title(value: string) {
  const labels: Record<string, string | undefined> = { durationMs: "Duration (ms)", yawDeg: "Yaw (°)", pitchDeg: "Pitch (°)",
    rollDeg: "Roll (°)", angleDeg: "Angle (°)", halfEdge: "Half edge" };
  return labels[value] ?? value.replace(/^[a-z]/, (letter) => letter.toUpperCase())
    .replace(/[A-Z]/g, (letter, index) => index ? ` ${letter.toLowerCase()}` : letter);
}

export function addOptions(select: HTMLSelectElement, values: readonly string[]) {
  for (const value of values) select.add(new Option(title(value), value));
}

export function errorText(error: unknown) {
  if (error instanceof LoaderError) return `${error.code} · ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

export function download(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function observeMotion(output: HTMLElement) {
  const update = () => { output.textContent = motionPreference.matches ? "Reduced motion" : "Motion enabled"; };
  update();
  motionPreference.addEventListener("change", update);
  addEventListener("pageshow", update);
}
