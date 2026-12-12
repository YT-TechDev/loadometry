const TAU = 2 * Math.PI;
const VIEW = 200;
const CAMERA_Z = 5.7;
const FOCAL_SCALE = 55;

export const presets = {
  block: {
    name: "Block", description: "Eight cubes assemble into one and separate along three axes.",
    detail: "Assembly & separation", period: 3,
    defaults: { variant: "reference", amplitude: 1, easing: "sine" },
  },
  orbit: {
    name: "Orbit", description: "Spheres pass in front of and behind one another on inclined paths.",
    detail: "Inclined planes", period: 5.2,
    defaults: { primary: "#a184f7", secondary: "#e3d1ff", count: 7, guides: true, amplitude: 0.85 },
  },
  helix: {
    name: "Helix", description: "Phase-shifted beads trace a column that turns in depth.",
    detail: "Twisted strands", period: 4.6,
    defaults: { primary: "#ad89f5", secondary: "#e4c8f9", count: 8, variant: "double", amplitude: 0.9 },
  },
  crystal: {
    name: "Crystal", description: "A breathing polyhedron turns on multiple axes, exposing different facets.",
    detail: "Lit facets", period: 5.4,
    defaults: { primary: "#986dee", secondary: "#e2c7ff", count: 6, variant: "opaque", amplitude: 0.85 },
  },
  wave: {
    name: "Wave", description: "Raised cells carry a traveling crest through a spatial grid.",
    detail: "Traveling grid", period: 3.5,
    defaults: { primary: "#9878ef", secondary: "#dac9ff", count: 5, wavelength: 1.35, variant: "grid", amplitude: 0.85 },
  },
  particle: {
    name: "Particle", description: "A deterministic constellation converges, disperses and circulates.",
    detail: "Circulating field", period: 6.2,
    defaults: { primary: "#b291fa", secondary: "#ead5ff", count: 55, variant: "sphere", amplitude: 0.9 },
  },
};

export function defaultsFor(preset) {
  return {
    primary: "#a892ff", secondary: "#e0caff", palette: "violet",
    speed: 1, amplitude: 1, axis: "y", easing: "linear",
    scale: 1, opacity: 1, lighting: 0.85, background: "dark",
    ...presets[preset].defaults,
  };
}

export function isReference(preset, settings) {
  return preset === "block" && settings.variant === "reference";
}

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

function rgb(hex) {
  return [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function mix(first, second, weight) {
  return first.map((value, index) => value + (second[index] - value) * weight);
}

function color(rgb) {
  return "rgb(" + rgb.map(value => Math.round(clamp(value, 0, 255))).join(",") + ")";
}

function rotate(point, axis, angle) {
  const [x, y, z] = point;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === "x") return [x, y * c - z * s, y * s + z * c];
  if (axis === "z") return [x * c - y * s, x * s + y * c, z];
  return [x * c + z * s, y, z * c - x * s];
}

const add = (a, b) => a.map((v, i) => v + b[i]);
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const multiply = (point, factor) => point.map(v => v * factor);
const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);

function cross([x, y, z], [a, b, c]) {
  return [y * c - z * b, z * a - x * c, x * b - y * a];
}

function unit(point) {
  return multiply(point, 1 / Math.hypot(...point));
}

function midpoint(points) {
  return multiply(points.reduce(add, [0, 0, 0]), 1 / points.length);
}

function project([x, y, z]) {
  const factor = FOCAL_SCALE * CAMERA_Z / (CAMERA_Z - z);
  return [VIEW / 2 + x * factor, VIEW / 2 - y * factor, factor];
}

function outline(points, closed = false) {
  return points.map((point, index) => {
    const [x, y] = project(point);
    return (index ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2);
  }).join("") + (closed ? "Z" : "");
}

const boxFaces = [
  [0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1],
  [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0],
];
const lightVector = unit([-0.48, 0.72, 1.12]);

function box(center, half, transform) {
  const [x, y, z] = half;
  const local = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  return local.map(point => transform(add(center, point)));
}

function mesh(faces, vertices, indices, center, base, secondary, settings, options = {}) {
  for (const face of indices) {
    let corners = face.map(index => vertices[index]);
    let middle = midpoint(corners);
    let normal = unit(cross(subtract(corners[1], corners[0]), subtract(corners[2], corners[0])));
    const reverse = dot(normal, subtract(middle, center)) < 0;
    if (reverse) normal = multiply(normal, -1);
    if (options.fragment) {
      const shift = multiply(normal, options.fragment);
      corners = corners.map(point => add(point, shift));
      middle = add(middle, shift);
    }
    if (settings.spatial) {
      const pigment = mix(base, secondary, 0.28 + 0.24 * (normal[1] + 1) / 2);
      faces.push({ points: reverse ? corners.reverse() : corners, normal, pigment, center: middle,
        alpha: options.glass ? 0.36 : 1 });
      continue;
    }
    const front = dot(normal, subtract([0, 0, CAMERA_Z], middle)) > 0;
    if (!front && !options.glass) continue;
    const incidence = clamp(dot(normal, lightVector), -1, 1);
    const light = 0.44 + 0.56 * settings.lighting;
    const facing = clamp(0.46 + incidence * 0.36 + normal[2] * 0.13);
    const pigment = mix(base, secondary, facing * 0.72);
    const fill = color(multiply(pigment, clamp(0.8 + (facing - 0.42) * light, 0.43, 1.2)));
    faces.push({
      d: outline(corners, true), fill, z: middle[2],
      stroke: options.stroke ? color(mix(pigment, secondary, 0.45)) : fill,
      strokeWidth: options.stroke ? 0.72 : 0.30,
      strokeOpacity: options.stroke ? (front ? 0.48 : 0.18) : 1,
      opacity: options.glass ? (front ? 0.55 + 0.22 * facing : 0.13) : 1,
    });
  }
}

function guide(points, tint, opacity, width = 0.7, spatial = false) {
  if (spatial) return { points, pigment: tint.match(/[0-9]+/g).map(Number), alpha: opacity };
  return { d: outline(points), stroke: tint, opacity, width };
}

function bead(point, radius, tone = 0, opacity = 1, spatial = false) {
  if (spatial) return { point, radius, tone, opacity };
  const [x, y, factor] = project(point);
  const depth = clamp((point[2] + 1.5) / 3);
  return { x, y, r: radius * factor, tone, opacity: opacity * (0.64 + 0.36 * depth), z: point[2] };
}

function rotatedBlock(phase, settings, base, accent) {
  const leg = 1 - Math.abs(2 * phase - 1);
  const travel = settings.spatial ? settings.gap
    : settings.easing === "sine" ? (1 - Math.cos(Math.PI * leg)) / 2 : leg;
  const h = 0.42;
  const gap = 0.62 * settings.amplitude * travel;
  const fit = 0.83 / (2 * h + 0.62 * settings.amplitude);
  const rotation = settings.spatial && settings.variant === "assembly" ? 0 : TAU * phase;
  const transform = point => rotate(
    rotate(rotate(multiply(point, fit), settings.axis, rotation), "y", -0.58),
    "x", 0.50,
  );
  const faces = [];
  if (gap < 1e-7) {
    mesh(faces, box([0, 0, 0], [2 * h, 2 * h, 2 * h], transform),
      boxFaces, [0, 0, 0], base, accent, settings);
  } else {
    const offset = h + gap;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const center = [sx * offset, sy * offset, sz * offset];
      mesh(faces, box(center, [h, h, h], transform), boxFaces, transform(center), base, accent, settings);
    }
  }
  return { faces };
}

function orbit(phase, settings, base, accent) {
  const guides = [];
  const dots = [];
  const angle = TAU * phase;
  const transform = point => rotate(rotate(point, settings.axis, 0.32 * Math.sin(angle)), "z", -0.24);
  const planes = [
    { yaw: 0.85, tilt: 0.70, radius: 1.21 },
    { yaw: 2.29, tilt: 1.15, radius: 1.34 },
    { yaw: 3.76, tilt: 0.54, radius: 1.15 },
  ];
  const orbitalPoint = (plane, theta) => {
    const radius = plane.radius * (0.79 + 0.24 * settings.amplitude);
    const local = [radius * Math.cos(theta), 0, radius * Math.sin(theta)];
    return transform(rotate(rotate(local, "x", plane.tilt), "y", plane.yaw));
  };
  if (settings.guides) {
    for (const plane of planes) {
      const arcs = 6;
      const steps = 6;
      for (let index = 0; index < arcs; index += 1) {
        const points = Array.from({ length: steps + 1 }, (_, step) =>
          orbitalPoint(plane, TAU * (index + step / steps) / arcs));
        const depth = clamp((points[3][2] + 1.25) / 2.5);
        guides.push(guide(points, color(mix(base, accent, depth)),
          0.19 + depth * 0.31, 0.80 + depth * 0.24, settings.spatial));
      }
    }
  }
  dots.push(bead([0, 0, 0], 0.27, 1, 1, settings.spatial));
  for (let index = 0; index < settings.count; index += 1) {
    const plane = planes[index % planes.length];
    const direction = index % 2 === 0 ? 1 : -1;
    const theta = angle * direction + index * 2.399963 + 0.22 * Math.sin(angle + index);
    const radius = index % 3 === 0 ? 0.19 : 0.145;
    dots.push(bead(orbitalPoint(plane, theta), radius, index % 3 === 0 ? 1 : 0, 1, settings.spatial));
  }
  return { guides, dots };
}

function helix(phase, settings, base, accent, small) {
  const guides = [];
  const dots = [];
  const angle = TAU * phase;
  const arms = settings.variant === "double" ? 2 : 1;
  const levels = small ? Math.min(settings.count, 7) : settings.count;
  const strands = [];
  for (let arm = 0; arm < arms; arm += 1) {
    const strand = [];
    for (let index = 0; index < levels; index += 1) {
      const position = index / (levels - 1);
      const theta = angle + position * TAU * 1.22 + arm * Math.PI;
      const radius = (0.44 + settings.amplitude * 0.25) * (0.82 + 0.18 * Math.sin(Math.PI * position));
      const local = [radius * Math.cos(theta), (position - 0.5) * 2.53, radius * Math.sin(theta)];
      const tiltAxis = settings.axis === "y" ? "x" : settings.axis;
      const point = rotate(rotate(local, tiltAxis, 0.18 + 0.25 * Math.sin(angle)), "z", -0.14);
      strand.push(point);
      dots.push(bead(point, small ? 0.138 : 0.105, arm, 1, settings.spatial));
    }
    guides.push(guide(strand, color(arm ? accent : base), 0.57, small ? 1.9 : 1.3, settings.spatial));
    strands.push(strand);
  }
  if (arms === 2 && !small) {
    for (let index = 0; index < levels; index += 1) {
      guides.push(guide([strands[0][index], strands[1][index]], color(accent), 0.25, 0.7, settings.spatial));
    }
  }
  return { guides, dots };
}

function crystal(phase, settings, base, accent) {
  const sides = settings.count;
  const angle = TAU * phase;
  const swell = 1 + settings.amplitude * (0.09 * Math.sin(angle));
  const spin = point => rotate(
    rotate(rotate(multiply(point, swell), settings.axis, angle - 0.34), "x", 0.42 + 0.27 * Math.sin(angle)),
    "z", 0.15 + 0.15 * Math.cos(angle),
  );
  const vertices = [spin([0, 1.34, 0])];
  const rings = [
    [0.61, 0.71, 0],
    [0, 1.0, Math.PI / sides],
    [-0.57, 0.68, 0],
  ];
  for (const [height, radius, offset] of rings) {
    for (let index = 0; index < sides; index += 1) {
      const theta = offset + TAU * index / sides;
      vertices.push(spin([radius * Math.cos(theta), height, radius * Math.sin(theta)]));
    }
  }
  const tip = vertices.push(spin([0, -1.27, 0])) - 1;
  const indices = [];
  for (let index = 0; index < sides; index += 1) {
    const next = (index + 1) % sides;
    indices.push([0, 1 + index, 1 + next], [tip, 1 + 2 * sides + next, 1 + 2 * sides + index]);
    for (let level = 0; level < 2; level += 1) {
      const left = 1 + level * sides + index;
      const right = 1 + level * sides + next;
      indices.push([left, right, left + sides], [right, right + sides, left + sides]);
    }
  }
  const faces = [];
  mesh(faces, vertices, indices, [0, 0, 0], base, accent, settings, {
    stroke: true,
    glass: settings.variant === "glass",
    fragment: settings.variant === "fragments" ? settings.amplitude * (1 - Math.cos(angle)) * 0.12 : 0,
  });
  return { faces };
}

function wave(phase, settings, base, accent) {
  const faces = [];
  const angle = TAU * phase;
  const rows = settings.variant === "ribbon" ? 1 : 3;
  const columns = settings.count;
  const transform = point => rotate(rotate(point, "y", -0.47), "x", 0.57);
  for (let row = 0; row < rows; row += 1) {
    const z = (row - (rows - 1) / 2) * 0.53;
    for (let column = 0; column < columns; column += 1) {
      const fraction = column / (columns - 1);
      const x = (fraction - 0.5) * 2.54;
      const theta = TAU * (fraction / settings.wavelength + row * 0.13) - angle;
      const height = 0.11 + settings.amplitude * (0.19 + 0.64 * (0.5 + 0.5 * Math.sin(theta)));
      const center = [x, -0.74 + height / 2, z];
      const half = [0.89 / columns, height / 2, 0.17];
      const tint = mix(base, accent, 0.12 + 0.33 * fraction + 0.10 * row);
      mesh(faces, box(center, half, transform), boxFaces, transform(center), tint, accent, settings);
    }
  }
  return { faces };
}

function particle(phase, settings, base, accent, small) {
  const dots = [];
  const angle = TAU * phase;
  const vortex = settings.variant === "vortex";
  const count = small ? Math.max(16, Math.round(settings.count * 0.55)) : settings.count;
  for (let index = 0; index < count; index += 1) {
    const y = 1 - 2 * (index + 0.5) / count;
    const azimuth = index * 2.399963;
    const envelope = 0.89 + settings.amplitude * (0.13 - 0.25 * Math.cos(angle));
    const band = vortex ? 0.55 + 0.33 * Math.abs(y) : Math.sqrt(1 - y * y);
    const radius = band * envelope * (1 + 0.16 * Math.sin(2 * angle + azimuth));
    const theta = azimuth + angle + (vortex ? 2.3 * y : 0) + 0.18 * Math.sin(angle + 1.7 * y);
    const local = [radius * Math.cos(theta), y * envelope * (vortex ? 1.21 : 0.98), radius * Math.sin(theta)];
    const point = rotate(rotate(local, settings.axis, 0.32 * Math.cos(angle)), "z", -0.21);
    const depth = clamp((point[2] + 1.2) / 2.4);
    const tint = color(mix(base, accent, 0.18 + 0.72 * depth * settings.lighting));
    const radiusAtDepth = (small ? 0.065 : 0.047) + 0.048 * depth + 0.012 * (index % 3);
    if (settings.spatial) {
      const pigment = mix(base, accent, 0.23 + 0.55 * (index % 5) / 4);
      dots.push({ ...bead(point, radiusAtDepth, 0, 1, true), pigment });
    } else {
      dots.push({ ...bead(point, radiusAtDepth, 0, 0.55 + 0.45 * depth), fill: tint });
    }
  }
  return { dots };
}

const renderers = { block: rotatedBlock, orbit, helix, crystal, wave, particle };

export function frameFor(preset, phase, settings, small = false) {
  const adjusted = settings.easing === "sine" && preset !== "block"
    ? phase - 0.58 * Math.sin(phase * TAU) / TAU : phase;
  const frame = renderers[preset](adjusted, settings, rgb(settings.primary), rgb(settings.secondary), small);
  if (frame.faces) frame.faces.sort((a, b) => a.z - b.z);
  if (frame.dots) frame.dots.sort((a, b) => a.z - b.z);
  return frame;
}

export function spatialFrame(preset, sample, settings, material, small = false) {
  const base = rgb(material.primary);
  const accent = rgb(material.secondary);
  const frame = renderers[preset](sample.progress,
    { ...settings, gap: sample.gap, spatial: true, lighting: 1 }, base, accent, small);
  for (const bead of frame.dots ?? []) bead.pigment ??= bead.tone ? accent : base;
  return frame;
}

const SVG_NS = "http://www.w3.org/2000/svg";
let serial = 0;
function element(tag, values) {
  const node = document.createElementNS(SVG_NS, tag);
  if (values) attributes(node, values);
  return node;
}

function attributes(node, values) {
  for (const [name, value] of Object.entries(values)) {
    const next = String(value);
    if (node.getAttribute(name) !== next) node.setAttribute(name, next);
  }
}

function layer(svg, tag) {
  const group = element("g");
  svg.append(group);
  return (values, update) => {
    for (let index = values.length; index < group.children.length; index += 1) {
      attributes(group.children[index], { display: "none" });
    }
    for (const [index, value] of values.entries()) {
      let node = group.children[index];
      if (!node) { node = element(tag); group.append(node); }
      if (node.hasAttribute("display")) node.removeAttribute("display");
      update(node, value);
    }
  };
}

export function createScene(slot, preset) {
  const id = "geometry-" + (++serial) + "-";
  const svg = element("svg", { viewBox: "0 0 200 200", "aria-hidden": "true", focusable: "false" });
  const defs = element("defs");
  svg.append(defs);
  const gradients = [0, 1].map(index => {
    const gradient = element("radialGradient", { id: id + index, cx: "34%", cy: "27%", r: "74%" });
    defs.append(gradient);
    return ["0%", "40%", "100%"].map(offset => {
      const stop = element("stop", { offset });
      gradient.append(stop);
      return stop;
    });
  });
  const drawGuides = layer(svg, "path");
  const drawFaces = layer(svg, "path");
  const drawDots = layer(svg, "circle");
  slot.replaceChildren(svg);
  let previousLight;
  return {
    paint(phase, settings, small) {
      const key = [settings.primary, settings.secondary, settings.lighting].join(":");
      if (key !== previousLight && (preset === "orbit" || preset === "helix")) {
        previousLight = key;
        for (const [index, strokes] of gradients.entries()) {
          const pigment = rgb(index ? settings.secondary : settings.primary);
          const l = settings.lighting;
          const tones = [mix(pigment, [255, 248, 255], 0.22 + l * 0.57), pigment, multiply(pigment, 0.79 - 0.39 * l)];
          for (const [stop, tone] of strokes.entries()) attributes(tone, { "stop-color": color(tones[stop]) });
        }
      }
      const frame = frameFor(preset, phase, settings, small);
      drawGuides(frame.guides ?? [], (node, item) => {
        attributes(node, { d: item.d, fill: "none", stroke: item.stroke, opacity: item.opacity, "stroke-width": item.width, "stroke-linecap": "round" });
      });
      drawFaces(frame.faces ?? [], (node, item) => {
        attributes(node, { d: item.d, fill: item.fill, stroke: item.stroke, opacity: item.opacity, "stroke-width": item.strokeWidth, "stroke-opacity": item.strokeOpacity, "stroke-linejoin": "round" });
      });
      drawDots(frame.dots ?? [], (node, item) => {
        attributes(node, { cx: item.x.toFixed(2), cy: item.y.toFixed(2), r: item.r.toFixed(2), fill: item.fill ?? "url(#" + id + item.tone + ")", opacity: item.opacity.toFixed(3) });
      });
    },
    destroy() { svg.remove(); },
  };
}
