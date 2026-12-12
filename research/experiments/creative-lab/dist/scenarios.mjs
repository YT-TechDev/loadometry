import { defaultsFor, presets } from "./geometry.mjs";

const scenarios = [
  {
    id: "transition", title: "Page transition", preset: "orbit", ms: 1650,
    progress: "Simulating a route change", completion: "Reports view loaded",
    markup: `
      <div class="mock-menu"><span class="scenario-summary">Overview</span>
        <button class="button button-quiet scenario-action" data-start type="button">Open reports</button></div>
      <div class="scenario-row"><div><h4>Studio analytics</h4><output data-result>Overview is open.</output></div>
        <span class="motion-box scenario-motion" data-loader hidden aria-hidden="true"></span></div>`,
    result: () => "Reports are ready to explore.",
  },
  {
    id: "api", title: "API request button", preset: "block", ms: 1400,
    progress: "Simulating a request", completion: "Sample response received",
    markup: `
      <div><h4>Inventory API</h4><code>GET /api/items</code></div>
      <button class="button button-primary scenario-action" data-start type="button">
        <span class="motion-box scenario-motion" data-loader hidden aria-hidden="true"></span>
        <span>Send request</span></button>
      <output data-result aria-label="Response">No request sent.</output>`,
    result: () => "200 OK · 3 demo items returned.",
  },
  {
    id: "ai", title: "AI generation panel", preset: "helix", ms: 2200,
    progress: "Simulating draft generation", completion: "Demo draft is ready",
    markup: `
      <label class="scenario-summary" for="demo-prompt">Prompt</label>
      <textarea class="scenario-text" id="demo-prompt" rows="2">A quiet design studio at dusk</textarea>
      <div class="scenario-row"><button class="button button-quiet scenario-action" data-start type="button">Generate draft</button>
        <span class="motion-box scenario-motion" data-loader hidden aria-hidden="true"></span></div>
      <output data-result>Draft output appears here.</output>`,
    result: card => {
      const prompt = card.querySelector("textarea").value.trim().slice(0, 70);
      return prompt ? "Demo draft for “" + prompt + "”" : "Demo draft ready.";
    },
  },
  {
    id: "splash", title: "Application splash", preset: "crystal", ms: 1750,
    progress: "Simulating an application launch", completion: "Workspace opened",
    markup: `
      <div class="scenario-row"><div><h4>Forma Studio</h4><output data-result>Workspace closed.</output></div>
        <span class="motion-box scenario-motion" data-loader hidden aria-hidden="true"></span></div>
      <button class="button button-quiet scenario-action" data-start type="button">Simulate launch</button>`,
    result: () => "Design workspace is open.",
  },
  {
    id: "audio", title: "Audio processing", preset: "wave", ms: 1900,
    progress: "Simulating audio processing", completion: "Demo preview ready",
    markup: `
      <div><h4>Field recording.wav</h4><p class="scenario-summary">Sample processing queue</p></div>
      <div class="scenario-row"><button class="button button-quiet scenario-action" data-start type="button">Process audio</button>
        <span class="motion-box scenario-motion" data-loader hidden aria-hidden="true"></span></div>
      <output data-result>Waiting to process the sample.</output>`,
    result: () => "Demo preview generated.",
  },
  {
    id: "workspace", title: "Generative workspace", preset: "particle", ms: 2050,
    progress: "Simulating a new variation", completion: "Variation added",
    markup: `
      <div class="scenario-row"><div><h4>Orbital studies</h4><output data-result>Original study selected.</output></div>
        <span class="motion-box scenario-motion" data-loader hidden aria-hidden="true"></span></div>
      <button class="button button-quiet scenario-action" data-start type="button">Create variation</button>`,
    result: () => "A demo variation was added to the workspace.",
  },
];

export function mountScenarios(container, hub) {
  const timeouts = new Set();
  for (const scenario of scenarios) {
    const card = document.createElement("article");
    card.className = "panel scenario";
    card.id = "scenario-" + scenario.id;
    card.innerHTML = `
      <header class="scenario-title"><h3>${scenario.title}</h3><span>${presets[scenario.preset].name}</span></header>
      <div class="scenario-window">${scenario.markup}</div>
      <p class="scenario-status" role="status" data-status>Ready</p>`;
    container.append(card);
    const target = card.querySelector("[data-loader]");
    const start = card.querySelector("[data-start]");
    const status = card.querySelector("[data-status]");
    const result = card.querySelector("[data-result]");
    const settings = defaultsFor(scenario.preset);
    if (scenario.id === "audio") settings.variant = "ribbon";
    if (scenario.id === "workspace") settings.variant = "vortex";
    let motion;
    let busy = false;

    start.addEventListener("click", () => {
      if (busy) return;
      busy = true;
      const nextResult = scenario.result(card);
      start.setAttribute("aria-disabled", "true");
      result.setAttribute("aria-busy", "true");
      target.hidden = false;
      motion = hub.make(target, scenario.preset, settings, { small: scenario.id === "api" });
      status.dataset.busy = "true";
      status.textContent = scenario.progress;
      const id = setTimeout(() => {
        timeouts.delete(id);
        motion.destroy();
        motion = undefined;
        target.hidden = true;
        result.textContent = nextResult;
        result.removeAttribute("aria-busy");
        delete status.dataset.busy;
        status.textContent = scenario.completion;
        start.removeAttribute("aria-disabled");
        busy = false;
      }, scenario.ms);
      timeouts.add(id);
    });
  }
  return () => {
    for (const id of timeouts) clearTimeout(id);
    timeouts.clear();
  };
}
