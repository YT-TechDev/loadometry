const owners = new WeakMap();
export const EDGE = 320;
export const MAX_SLOTS = 32;

const vertexSource = `#version 300 es
layout(location = 0) in vec3 corner;
layout(location = 1) in float face;
uniform vec3 center;
uniform float halfEdge;
uniform vec3 objectAngles;
uniform vec3 cameraAngles;
uniform vec2 fit;
uniform vec3 tint;
out vec3 color;
vec3 rotate(vec3 p, vec3 a) {
  vec3 c = cos(a), s = sin(a);
  p.yz = mat2(c.x, s.x, -s.x, c.x) * p.yz;
  p.zx = mat2(c.y, s.y, -s.y, c.y) * p.zx;
  p.xy = mat2(c.z, s.z, -s.z, c.z) * p.xy;
  return p;
}
void main() {
  vec3 p = rotate(rotate(center + corner * halfEdge, objectAngles), cameraAngles);
  gl_Position = vec4(p.xy * fit, -p.z / 4.0, 1.0);
  color = tint * face;
}`;
const fragmentSource = `#version 300 es
precision mediump float;
in vec3 color;
out vec4 rgba;
void main() { rgba = vec4(color, 1); }`;

function cubeVertices() {
  const faces = [
    [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]],
    [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]],
    [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]],
    [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
    [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
    [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]],
  ];
  const shades = [0.79, 0.62, 1, 0.58, 0.91, 0.69];
  return new Float32Array(faces.flatMap((face, i) =>
    [0, 1, 2, 0, 2, 3].flatMap(corner => [...face[corner], shades[i]])));
}

const signs = [-1, 1].flatMap(x =>
  [-1, 1].flatMap(y => [-1, 1].map(z => [x, y, z])));
const blue = [0.23, 0.60, 1];
const coral = [1, 0.43, 0.34];
const mint = [0.25, 0.94, 0.70];

function drawMotif(kind, t, phase, cube) {
  if (kind === "Block") {
    const h = 0.42;
    const rho = h + 0.45 * (1 - Math.cos(t * 2 + phase)) / 2;
    if (rho === h) {
      cube(0, 0, 0, 2 * h, blue);
    } else {
      for (const [x, y, z] of signs) cube(x * rho, y * rho, z * rho, h, blue);
    }
  } else if (kind === "Orbit") {
    cube(0, 0, 0, 0.28, coral);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + t * 1.6 + phase;
      const x = Math.cos(a) * 1.65;
      const y = Math.sin(a) * 1.65;
      cube(x, y * 0.92, y * 0.39, 0.11, coral);
      cube(y * 0.39, x, y * 0.92, 0.09, mint);
    }
  } else {
    for (let i = 0; i < 32; i++) {
      const y = 1 - (i + 0.5) / 16;
      const a = i * 2.399963 + t * 0.7 + phase;
      const radius = 1.35 + 0.30 * Math.sin(t * 2 + i + phase);
      const ring = Math.sqrt(1 - y * y) * radius;
      cube(Math.cos(a) * ring, y * radius, Math.sin(a) * ring, 0.09, mint);
    }
  }
}

function graphics(gl) {
  const releases = [];
  function own(value, release) {
    if (!value) throw Error("WebGL2 allocation failed");
    releases.push(() => release.call(gl, value));
    return value;
  }
  function dispose() {
    // Loss invalidates all GL handles, including ones allocated before the event.
    if (gl.isContextLost()) {
      releases.length = 0;
    } else {
      gl.useProgram(null);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    while (releases.length) releases.pop()();
  }
  try {
    function compile(type, source) {
      const shader = own(gl.createShader(type), gl.deleteShader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw Error(gl.getShaderInfoLog(shader) || "Shader compilation failed");
      }
      return shader;
    }
    const program = own(gl.createProgram(), gl.deleteProgram);
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw Error(gl.getProgramInfoLog(program) || "Program link failed");
    }
    const vao = own(gl.createVertexArray(), gl.deleteVertexArray);
    const buffer = own(gl.createBuffer(), gl.deleteBuffer);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, cubeVertices(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.useProgram(program);
    gl.enable(gl.SCISSOR_TEST);
    gl.depthFunc(gl.LESS);
    gl.clearColor(0, 0, 0, 0);
    const uniforms = Object.fromEntries(
      ["center", "halfEdge", "objectAngles", "cameraAngles", "fit", "tint"].map(
        name => [name, gl.getUniformLocation(program, name)],
      ),
    );
    function cube(x, y, z, half, tint) {
      gl.uniform3f(uniforms.center, x, y, z);
      gl.uniform1f(uniforms.halfEdge, half);
      gl.uniform3fv(uniforms.tint, tint);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
    }
    function render(w, h, object, camera, draw, depth = true) {
      gl.viewport(0, 0, w, h);
      gl.scissor(0, 0, w, h);
      if (depth) gl.enable(gl.DEPTH_TEST);
      else gl.disable(gl.DEPTH_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const span = Math.min(w, h) * 0.43;
      gl.uniform2f(uniforms.fit, span / w, span / h);
      gl.uniform3fv(uniforms.objectAngles, object);
      gl.uniform3fv(uniforms.cameraAngles, camera);
      draw(cube);
    }
    return { render, dispose, resourceCount: () => releases.length };
  } catch (error) {
    dispose();
    throw error;
  }
}

function copyFrame(ctx, source, w, h) {
  ctx.drawImage(source, 0, EDGE - h, w, h, 0, 0, w, h);
}

// Test fixture only. One context allocation is allowed for the document's lifetime.
export function createRenderer(doc, { onBatch, beforeCommit, onError } = {}) {
  if (owners.has(doc)) throw Error("This document already allocated its PoC renderer");
  const win = doc.defaultView;
  const source = doc.createElement("canvas");
  source.width = source.height = EDGE;
  const gl = source.getContext("webgl2", {
    alpha: true, depth: true, antialias: false, preserveDrawingBuffer: false,
  });
  if (!gl) throw Error("WebGL2 unavailable");
  owners.set(doc, true);
  const loss = gl.getExtension("WEBGL_lose_context");
  let gpu;
  try {
    if (!gl.getContextAttributes()?.depth ||
        gl.drawingBufferWidth !== EDGE || gl.drawingBufferHeight !== EDGE) {
      throw Error("Required depth buffer or drawing-buffer size unavailable");
    }
    gpu = graphics(gl);
  } catch (error) {
    loss?.loseContext();
    source.width = source.height = 0;
    throw error;
  }
  const adapter = gl.getExtension("WEBGL_debug_renderer_info");
  const info = {
    renderer: gl.getParameter(adapter?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    version: gl.getParameter(gl.VERSION),
    forcedLoss: Boolean(loss),
  };
  const slots = new Map();
  const motion = win.matchMedia("(prefers-reduced-motion: reduce)");
  let resolution;
  let raf = null;
  let disposed = false;
  let contextLost = false;
  let commits = 0;
  let stale = 0;
  let batches = 0;
  const now = () => win.performance.now();
  const observer = new win.ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      const s = slots.get(target);
      if (!s) continue;
      s.width = contentRect.width;
      s.height = contentRect.height;
      invalidate(s);
    }
    schedule();
  });
  function eligible(s) {
    return !doc.hidden && s.slot.isConnected && s.slot.ownerDocument === doc &&
      s.width > 0 && s.height > 0;
  }
  function moving(s) {
    return !motion.matches && !s.paused && (s.objectMotion || s.cameraMotion);
  }
  function schedule() {
    if (!disposed && raf === null &&
        [...slots.values()].some(s => eligible(s) && (s.dirty || (!s.oversize && moving(s))))) {
      raf = win.requestAnimationFrame(batch);
    }
  }
  function invalidate(s) {
    s.revision++;
    s.dirty = true;
  }
  function refresh() {
    for (const s of slots.values()) invalidate(s);
    if (doc.hidden && raf !== null) {
      win.cancelAnimationFrame(raf);
      raf = null;
    }
    schedule();
  }
  function watchDpr() {
    resolution?.removeEventListener("change", watchDpr);
    resolution = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
    resolution.addEventListener("change", watchDpr);
    refresh();
  }
  function retire(s) {
    if (slots.get(s.slot) !== s) return;
    slots.delete(s.slot);
    observer.unobserve(s.slot);
    s.canvas.remove();
    s.canvas.width = s.canvas.height = 0;
    if (!slots.size && raf !== null) {
      win.cancelAnimationFrame(raf);
      raf = null;
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const s of slots.values()) retire(s);
    observer.disconnect();
    motion.removeEventListener("change", refresh);
    resolution?.removeEventListener("change", watchDpr);
    doc.removeEventListener("visibilitychange", refresh);
    source.removeEventListener("webglcontextlost", lost);
    gpu.dispose();
    if (!gl.isContextLost()) loss?.loseContext();
    source.width = source.height = 0;
  }
  function lost() {
    contextLost = true;
    dispose();
    onError?.("WebGL2 context lost. Reload the experiment to allocate a new context.");
  }
  function batch() {
    raf = null;
    if (disposed) return;
    const start = now();
    const dpr = win.devicePixelRatio;
    let render = 0;
    let transfer = 0;
    let frames = 0;
    let pixels = 0;
    batches++;
    try {
      for (const s of [...slots.values()]) {
        if (disposed || doc.hidden) break;
        if (slots.get(s.slot) !== s) continue;
        if (!s.slot.isConnected || s.slot.ownerDocument !== doc) {
          retire(s);
          continue;
        }
        if (!eligible(s) || (!s.dirty && (s.oversize || !moving(s)))) continue;
        const w = Math.round(s.width * dpr);
        const h = Math.round(s.height * dpr);
        if (!Number.isFinite(dpr) || dpr <= 0 || w < 1 || h < 1 || w > EDGE || h > EDGE) {
          s.canvas.width = s.canvas.height = 0;
          s.dirty = false;
          s.oversize = true;
          continue;
        }
        s.oversize = false;
        const ticket = s.revision;
        const reduced = motion.matches;
        const time = reduced ? 0 : (s.held + (s.paused ? 0 : start - s.anchor)) / 1000;
        const objectTime = s.objectMotion ? time : 0;
        const cameraTime = s.cameraMotion ? time : 0;
        const camera = s.angles.map((angle, i) => angle + cameraTime * [0.47, 0.63, 0.22][i]);
        const renderStart = now();
        gpu.render(w, h, [objectTime * 0.36, objectTime * 0.29, 0], camera,
          cube => drawMotif(s.kind, objectTime, reduced ? 0 : s.phase, cube));
        render += now() - renderStart;
        beforeCommit?.(s.slot);
        if (gl.isContextLost()) {
          if (!disposed) lost();
          break;
        }
        if (disposed || slots.get(s.slot) !== s || ticket !== s.revision ||
            !eligible(s) || reduced !== motion.matches || dpr !== win.devicePixelRatio) {
          stale++;
          continue;
        }
        const transferStart = now();
        if (s.canvas.width !== w) s.canvas.width = w;
        if (s.canvas.height !== h) s.canvas.height = h;
        s.ctx.globalCompositeOperation = "copy";
        copyFrame(s.ctx, source, w, h);
        transfer += now() - transferStart;
        s.dirty = false;
        s.commits++;
        commits++;
        frames++;
        pixels += w * h;
      }
    } catch (error) {
      dispose();
      onError?.(String(error));
    }
    onBatch?.({ start, render, transfer, total: now() - start, frames, pixels });
    schedule();
  }
  doc.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  source.addEventListener("webglcontextlost", lost);
  watchDpr();

  function mount(slot, kind, phase = 0) {
    if (disposed || !slot.isConnected || slot.ownerDocument !== doc ||
        slots.has(slot) || slots.size >= MAX_SLOTS ||
        !["Block", "Orbit", "Particle"].includes(kind)) {
      throw Error("Slot, motif or renderer capacity unavailable");
    }
    const canvas = doc.createElement("canvas");
    canvas.width = canvas.height = 0;
    canvas.style.cssText = "display:block;width:100%;height:100%;pointer-events:none";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw Error("Canvas 2D unavailable");
    const s = {
      slot, canvas, ctx, kind, phase, anchor: now(), held: 0, paused: false,
      objectMotion: true, cameraMotion: true, angles: [0.38, -0.58, 0],
      width: 0, height: 0, dirty: true, oversize: false, revision: 0, commits: 0,
    };
    slots.set(slot, s);
    slot.append(canvas);
    observer.observe(slot);
    return {
      pause(paused) {
        if (slots.get(slot) !== s || s.paused === paused) return;
        const time = now();
        if (paused) s.held += time - s.anchor;
        else s.anchor = time;
        s.paused = paused;
        invalidate(s);
        schedule();
      },
      motion(objectMotion, cameraMotion) {
        if (slots.get(slot) !== s) return;
        Object.assign(s, { objectMotion, cameraMotion });
        invalidate(s);
        schedule();
      },
      camera(angles) {
        if (slots.get(slot) !== s) return;
        if (angles.length !== 3 || !angles.every(Number.isFinite)) throw Error("Invalid camera");
        s.angles = [...angles];
        invalidate(s);
        schedule();
      },
      state: () => ({
        commits: s.commits, width: canvas.width, height: canvas.height,
        oversize: s.oversize,
      }),
      destroy: () => retire(s),
    };
  }

  // Compare a near/far pair along the current eye axis, in both draw orders.
  function depthPixel(angles, reverse, depth) {
    if (disposed) throw Error("Renderer disposed");
    const [x, y, z] = angles;
    // R^-1 * [0, 0, 1] for R = Rz * Ry * Rx.
    const eye = [-Math.sin(y), Math.sin(x) * Math.cos(y), Math.cos(x) * Math.cos(y)];
    const w = 48;
    const scratch = doc.createElement("canvas");
    scratch.width = scratch.height = w;
    const ctx = scratch.getContext("2d");
    try {
      gpu.render(w, w, [0, 0, 0], [x, y, z], cube => {
        const near = () => cube(...eye, 0.29, [1, 0, 0]);
        const far = () => cube(...eye.map(v => -v), 0.42, [0, 0, 1]);
        if (reverse) { far(); near(); } else { near(); far(); }
      }, depth);
      copyFrame(ctx, source, w, w);
      return Array.from(ctx.getImageData(24, 24, 1, 1).data);
    } finally {
      scratch.width = scratch.height = 0;
    }
  }

  return {
    mount, dispose, info, depthPixel,
    loseForTest: () => loss?.loseContext(),
    stats: () => ({
      webglContextsCreated: 1, activeSlots: slots.size, pending: raf !== null,
      gpuHandles: gpu.resourceCount(), disposed, contextLost, commits, stale, batches,
    }),
  };
}
