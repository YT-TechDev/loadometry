// Minimal vanilla consumer of the installed package: the six presets with default configurations.
import { createLoader, LoaderError } from "loadometry";

const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const stage = document.getElementById("stage");
const loaders = presets.map((preset) => {
  const container = document.createElement("div");
  container.style.cssText = "display:inline-block;width:64px;height:64px";
  stage.append(container);
  const loader = createLoader({ container, config: { preset } });
  loader.show();
  return { preset, container, loader };
});

let typed = false;
try {
  createLoader({ container: stage, config: { preset: "cube" } });
} catch (error) {
  typed = error instanceof LoaderError && error.code === "unsupported-config";
}

window.consumerReport = async () => {
  const settled = () =>
    loaders.every(({ loader }) =>
      ["submitted", "failed"].includes(loader.getState().status),
    );
  for (let i = 0; i < 500 && !settled(); i++)
    await new Promise((r) => setTimeout(r, 10));
  return {
    typedError: typed,
    presets: Object.fromEntries(
      loaders.map(({ preset, container, loader }) => [
        preset,
        `${loader.getState().status}${loader.getState().error ? `:${loader.getState().error.code}` : ""} children=${container.childElementCount}`,
      ]),
    ),
  };
};
