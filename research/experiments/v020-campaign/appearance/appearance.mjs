export const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
export const sizes = [24, 48, 96, 160, 288];
const hexColor = /^#[0-9a-f]{6}$/i;
const token = /#[0-9a-f]{6}\b|rgb\(\d+,\s*\d+,\s*\d+\)/gi;
const canonical = value => value.startsWith("#") ? value.toLowerCase()
  : toHex(value.match(/\d+/g).map(Number));
const svg = "http://www.w3.org/2000/svg";

function channels(hex) {
  if (!hexColor.test(hex)) throw new TypeError("Expected opaque #RRGGBB");
  return [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
}
function toHex(values) {
  return "#" + values.map(value => Math.round(value).toString(16).padStart(2, "0")).join("");
}
export function mix(hex, target, factor) {
  if (!(factor >= 0 && factor <= 1)) throw new RangeError("Expected a mix fraction");
  const to = channels(target);
  return toHex(channels(hex).map((value, index) => value + (to[index] - value) * factor));
}
export function derive(base, count) {
  channels(base);
  if (count === 1) return [base.toLowerCase()];
  return Array.from({length: count}, (_, index) => {
    const tone = 2 * index / (count - 1) - 1;
    return mix(base, tone < 0 ? "#000000" : "#ffffff", Math.abs(tone) * (tone < 0 ? 0.48 : 0.58));
  });
}

// Fixture-only opaque token rewrite. Do not use on arbitrary markup or package-private nodes.
export function createMirror(snapshot, parent) {
  const direct = ["#462671", "#713c8b", "#a358a0", "#d276aa", "#ef9db8", "#ffd0cf"];
  const tones = new Set();
  function collect(node) {
    for (const [key, value] of [...node.attrs, ...node.styles]) {
      if (["fill","background-color","background-image"].includes(key))
        for (const match of value.matchAll(token)) tones.add(canonical(match[0]));
    }
    for (const child of node.children) collect(child);
  }
  collect(snapshot);
  const luminance = hex => channels(hex).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ordered = [...tones].sort((a,b) => luminance(a) - luminance(b));
  const paints = [];
  function paint({mode = "default", base = "#007da8", opacity = 1, intensity = 1} = {}) {
    if (!["default", "base", "direct"].includes(mode)) throw new TypeError("Unknown palette mode");
    if (!(opacity >= 0 && opacity <= 1 && intensity >= 0 && intensity <= 1))
      throw new RangeError("Expected opacity and intensity in [0,1]");
    const colors = mode === "base" ? derive(base, ordered.length)
      : mode === "direct" ? direct.slice(0, ordered.length) : ordered;
    if (colors.length !== ordered.length) throw new RangeError("Unexpected tone count");
    const indexed = new Map(ordered.map((color, i) => [color, colors[i]]));
    const middle = colors[Math.floor(colors.length / 2)];
    for (const [element, key, value, style] of paints) {
      const next = value.replace(token, match => {
        const selected = indexed.get(canonical(match));
        return intensity === 1 && mode === "default" ? match
          : intensity === 1 ? selected : mix(middle, selected, intensity);
      });
      if (style) {
        if (element.style.getPropertyValue(key) !== next) element.style.setProperty(key, next);
      } else if (element.getAttribute(key)!==next) element.setAttribute(key,next);
    }
    // One compositing boundary; children stay opaque and retain order.
    if (opacity===1) outer.style.removeProperty("opacity");
    else if (outer.style.opacity!==String(opacity)) outer.style.setProperty("opacity",String(opacity));
  }
  function mount(node) {
    const element = node.tag === "div" || node.tag === "span"
      ? document.createElement(node.tag) : document.createElementNS(svg, node.tag);
    for (const [key, value] of node.attrs) {
      element.setAttribute(key,value);
      if (key==="fill") paints.push([element,key,value,false]);
    }
    for (const [key, value] of node.styles) {
      element.style.setProperty(key,value);
      if (key==="background-color"||key==="background-image") paints.push([element,key,value,true]);
    }
    const children = node.shadow ? element.attachShadow({mode:"open"}) : element;
    for (const child of node.children) children.append(mount(child));
    return element;
  }
  const outer = mount(snapshot);
  parent.replaceChildren(outer);
  return {root:outer,paint};
}
export function makeMirror(snapshot,parent,options) {
  const mirror=createMirror(snapshot,parent);
  mirror.paint(options);
  return mirror.root;
}
