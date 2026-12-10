import schema from "loadometry-schema";
import { LoaderError } from "loadometry";

export { schema };
export const presets = schema.properties.preset.enum;
export const $ = (id) => document.getElementById(id);
export const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");

export function title(value) {
  const labels = { durationMs: "Duration (ms)", yawDeg: "Yaw (°)", pitchDeg: "Pitch (°)",
    rollDeg: "Roll (°)", angleDeg: "Angle (°)", halfEdge: "Half edge" };
  return labels[value] ?? value.replace(/^[a-z]/, (letter) => letter.toUpperCase())
    .replace(/[A-Z]/g, (letter, index) => index ? ` ${letter.toLowerCase()}` : letter);
}

export function addOptions(select, values) {
  for (const value of values) select.add(new Option(title(value), value));
}

export function errorText(error) {
  if (error instanceof LoaderError) return `${error.code} · ${error.message}`;
  return error.message;
}

export function download(name, value) {
  const blob = new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function observeMotion(output) {
  const update = () => { output.textContent = motionPreference.matches ? "Reduced motion" : "Motion enabled"; };
  update();
  motionPreference.addEventListener("change", update);
  addEventListener("pageshow", update);
}
