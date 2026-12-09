// Standalone visual study. The private implementation evaluates the accepted
// curves and the camera in Rust instead of using this exploratory script.
const tau = Math.PI * 2;
const palettes = {
  Helix: ["#a13268", "#c94b7e", "#e46a97", "#f28aab"],
  Crystal: ["#095793", "#238ac7", "#57bfe7", "#1278b1", "#8fd9f0", "#3d9cd1"],
  Wave: ["#bb680e", "#d38713", "#efa924", "#e29a1d"],
  Particle: ["#47761c", "#638f20", "#9ab338", "#7ca127"],
};
const rotateX = ([x, y, z], a) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const rotateY = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
const view = (v) => rotateY(rotateX(v, -25 * Math.PI / 180), -20 * Math.PI / 180);
function seeded(seed, index, lane) {
  let x = (seed + Math.imul(index * 5 + lane + 1, 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function geometry(preset, q) {
  const theta = tau * q;
  switch (preset) {
    case "Helix": {
      const bound = Math.SQRT2;
      const marks = Array.from({ length: 12 }, (_, i) => {
        const u = i / 11;
        const a = tau * 2 * u + theta + Math.PI / 4;
        const r = bound * (0.132 + 0.038 * Math.cos(tau * (u - q)));
        return [[Math.cos(a), 2 * (u - 0.5), Math.sin(a)], r, r];
      });
      return { marks, bound: bound * 1.17 };
    }
    case "Crystal": {
      const scale = 1 + 0.15 * Math.sin(theta);
      const points = [
        ...Array.from({ length: 6 }, (_, i) => [0.77 * Math.cos(tau * i / 6), -0.12, 0.77 * Math.sin(tau * i / 6)]),
        [0, 1.29, 0], [0, -1.02, 0],
      ].map((v) => view(rotateY(rotateX(v, 0.21), theta).map((n) => n * scale)));
      const faces = Array.from({ length: 12 }, (_, i) => {
        const j = Math.floor(i / 2);
        const k = (j + 1) % 6;
        return (i % 2 === 0 ? [6, k, j] : [7, j, k]).map((index) => points[index]);
      });
      return { faces, bound: 1.29 * 1.25 * 1.15 };
    }
    case "Wave": {
      const marks = Array.from({ length: 9 }, (_, i) => {
        const a = tau * (i / 4 - q) + Math.PI / 4;
        return [[0.4 * (i - 4), 0.5 * Math.sin(a), 0.21 * Math.cos(a)], 0.146, 0.165 + 0.04 * (1 + Math.sin(a))];
      });
      return { marks, bound: Math.hypot(1.6, 0.5) + 0.245 };
    }
    case "Particle": {
      const marks = Array.from({ length: 32 }, (_, i) => {
        const draws = Array.from({ length: 5 }, (_, j) => seeded(0, i, j));
        const y = 2 * draws[0] - 1;
        const latitude = Math.sqrt(1 - y * y);
        const azimuth = tau * draws[1] + 0.54 * Math.sin(theta + tau * draws[3]);
        const radial = 1.5 * (0.46 + 0.54 * Math.cbrt(draws[2])) * (0.84 + 0.16 * Math.cos(theta - tau * draws[2] + Math.PI / 3));
        const r = 1.5 * (0.048 + 0.062 * draws[4]);
        return [[radial * latitude * Math.cos(azimuth), radial * y, radial * latitude * Math.sin(azimuth)], r, r];
      });
      return { marks, bound: 1.5 * 1.11 + 0.2 };
    }
  }
}
const sizes = [24, 48, 96, 160];
const phase = document.getElementById("phase");
const requested = Number(new URLSearchParams(location.search).get("phase"));
if (Number.isFinite(requested) && requested >= 0 && requested <= 1) phase.value = requested;
const cells = Object.keys(palettes).map((name) => {
  const row = document.querySelector("tbody").insertRow();
  const header = document.createElement("th");
  header.scope = "row";
  header.textContent = name;
  row.append(header);
  return [name, sizes.map(() => row.insertCell())];
});
function draw() {
  const q = Number(phase.value);
  document.querySelector("output").value = q.toFixed(2);
  for (const [name, outputs] of cells) {
    const { marks, faces, bound } = geometry(name, q === 1 ? 0 : q);
    const colors = palettes[name];
    const elements = marks
      ? marks.map(([center, rx, ry], i) => [view(center), rx, ry, i])
        .sort((a, b) => a[0][2] - b[0][2] || a[3] - b[3])
        .map(([[x, y], rx, ry, i]) => `<ellipse cx="${x}" cy="${-y}" rx="${rx}" ry="${ry}" fill="${colors[name === "Helix" ? Math.floor(4 * i / marks.length) : i % colors.length]}"/>`)
      : faces.flatMap((face, i) => {
        const [[ax, ay], [bx, by], [cx, cy]] = face;
        if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) <= 0) return [];
        return `<polygon points="${face.map(([x, y]) => `${x},${-y}`).join(" ")}" fill="${colors[i % colors.length]}"/>`;
      });
    const edge = bound / 0.9;
    outputs.forEach((cell, i) => {
      cell.innerHTML = `<svg width="${sizes[i]}" height="${sizes[i]}" viewBox="${-edge} ${-edge} ${2 * edge} ${2 * edge}">${elements.join("")}</svg>`;
    });
  }
}
phase.addEventListener("input", draw);
draw();
