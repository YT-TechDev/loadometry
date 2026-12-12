import { spatialFrame } from "./geometry.mjs";
import { cameraView, objectSample, worldLight } from "./camera.mjs";

const BUFFER = 768;
const radii = { block: 1.47, orbit: 1.76, helix: 1.69, crystal: 1.82, wave: 1.73, particle: 1.89 };
const NEAR = 0.18;
const FAR = 32;
const DEPTH = [(FAR + NEAR) / (FAR - NEAR), -2 * FAR * NEAR / (FAR - NEAR)];
const PROJECT = `
  uniform mat3 uView;
  uniform vec3 uTarget;
  uniform vec2 uScale;
  uniform vec2 uDepth;
  uniform float uDistance;
  vec3 eye(vec3 world) {
    return uView * (world - uTarget) - vec3(0., 0., uDistance);
  }
  vec4 projection(vec3 p) {
    return vec4(p.xy * uScale, -uDepth.x * p.z + uDepth.y, -p.z);
  }
`;
const LIGHT = `
  uniform vec3 uLight;
  uniform vec2 uEnergy;
  uniform bool uShading;
  vec3 illuminate(vec3 base, vec3 normal) {
    if (!uShading || dot(normal, normal) < 0.1) return base;
    float diffuse = max(0., dot(normalize(normal), uLight));
    float energy = 0.16 + 0.70*uEnergy.x + 0.61*uEnergy.y*diffuse;
    float highlight = 0.10*uEnergy.y*pow(diffuse, 9.);
    return clamp(base*energy + highlight,0.,1.);
  }
`;
const MESH_VERTEX = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPosition;
  layout(location=1) in vec3 aNormal;
  layout(location=2) in vec4 aColor;
  out vec3 vNormal;
  out vec4 vColor;
  ${PROJECT}
  void main() {
    vNormal = uView*aNormal;
    vColor = aColor;
    gl_Position = projection(eye(aPosition));
  }
`;
const MESH_FRAGMENT = `#version 300 es
  precision highp float;
  in vec3 vNormal;
  in vec4 vColor;
  out vec4 pixel;
  ${LIGHT}
  void main() { pixel = vec4(illuminate(vColor.rgb,vNormal)*vColor.a,vColor.a); }
`;
const SPHERE_VERTEX = `#version 300 es
  precision highp float;
  layout(location=0) in vec4 aSphere;
  layout(location=1) in vec4 aColor;
  flat out vec4 vSphere;
  flat out vec4 vColor;
  out vec2 vScreen;
  ${PROJECT}
  void main() {
    vec3 point = eye(aSphere.xyz);
    float radius = aSphere.w;
    vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1))*2.-1.;
    float distance = max(0.02,-point.z);
    vec2 margin = uScale*radius*(1.+abs(point.xy)/distance)/max(0.02,distance-radius);
    vScreen = point.xy*uScale/distance + margin*corner;
    vSphere = vec4(point,radius);
    vColor = aColor;
    gl_Position = vec4(vScreen,0.,1.);
  }
`;
const SPHERE_FRAGMENT = `#version 300 es
  precision highp float;
  in vec2 vScreen;
  flat in vec4 vSphere;
  flat in vec4 vColor;
  out vec4 pixel;
  uniform vec2 uScale;
  uniform vec2 uDepth;
  uniform bool uMist;
  uniform float uDistance;
  ${LIGHT}
  void main() {
    vec3 ray = normalize(vec3(vScreen/uScale,-1.));
    float center = dot(vSphere.xyz, ray);
    float squared = vSphere.w*vSphere.w + center*center - dot(vSphere.xyz,vSphere.xyz);
    float coverage = smoothstep(0., max(fwidth(squared)*0.82,0.000001), squared);
    if (squared <= 0.) discard;
    float travel = center-sqrt(squared);
    if (travel <= 0.) discard;
    vec3 point = ray*travel;
    vec3 normal = (point-vSphere.xyz)/vSphere.w;
    gl_FragDepth = 0.5*(uDepth.x+uDepth.y/(-point.z))+0.5;
    float depthTint = clamp(0.5+(uDistance+vSphere.z)*0.28,0.,1.);
    float alpha = vColor.a*coverage*(uMist?mix(0.48,1.,depthTint):1.);
    vec3 painted = illuminate(vColor.rgb,normal);
    pixel = vec4(painted*alpha,alpha);
  }
`;

function programFor(gl, vertex, fragment) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error("The experimental shader could not compile. " + log);
    }
    return shader;
  };
  const program = gl.createProgram();
  const shaders = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
  for (const shader of shaders) gl.attachShader(program, shader);
  gl.linkProgram(program);
  for (const shader of shaders) gl.deleteShader(shader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("The experimental renderer could not link.");
  return { program, at: Object.fromEntries(
    ["View","Target","Scale","Depth","Distance","Light","Energy","Shading","Mist"].map(name => [name, gl.getUniformLocation(program,"u"+name)])),
  };
}

function batch(gl, parts, instance) {
  const vertexArray = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vertexArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const stride = 4 * parts.reduce((sum, size) => sum + size, 0);
  let offset = 0;
  for (const [index, size] of parts.entries()) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset);
    if (instance) gl.vertexAttribDivisor(index, 1);
    offset += size * 4;
  }
  return {
    load(data) {
      gl.bindVertexArray(vertexArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    },
    destroy() { gl.deleteVertexArray(vertexArray); gl.deleteBuffer(buffer); },
  };
}

const blackNormal = [0,0,0];
const unitColor = values => values.map(value => value / 255);
function meshVertices(faces) {
  const data = [];
  for (const face of faces) {
    const rgb = unitColor(face.pigment);
    for (let index = 1; index < face.points.length - 1; index += 1)
      for (const point of [face.points[0],face.points[index],face.points[index+1]])
        data.push(...point, ...face.normal, ...rgb, face.alpha);
  }
  return data;
}
function lineVertices(guides) {
  const data = [];
  for (const guide of guides) {
    const rgb = unitColor(guide.pigment);
    for (let index = 1; index < guide.points.length; index += 1)
      for (const point of [guide.points[index-1],guide.points[index]])
        data.push(...point,...blackNormal,...rgb,guide.alpha);
  }
  return data;
}
const sphereVertices = spheres => spheres.flatMap(sphere =>
  [...sphere.point, sphere.radius, ...unitColor(sphere.pigment), sphere.opacity]);

function centerDepth(view, point) { return view[2]*point[0] + view[5]*point[1] + view[8]*point[2]; }

export function createSpatialRenderer(onLost) {
  // One drawing buffer is reused by all active views. Each view has a 2D presentation canvas.
  const source = document.createElement("canvas");
  source.width = source.height = BUFFER;
  const gl = source.getContext("webgl2", { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL 2 is unavailable. The fixed-view SVG presets remain available.");
  const meshes = programFor(gl,MESH_VERTEX,MESH_FRAGMENT);
  const spheres = programFor(gl,SPHERE_VERTEX,SPHERE_FRAGMENT);
  const meshBatch = batch(gl,[3,3,4],false);
  const sphereBatch = batch(gl,[4,4],true);
  const disabled = () => onLost?.("The preview graphics context was lost. Reload to re-open the experimental renderer.");
  source.addEventListener("webglcontextlost",disabled);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.SCISSOR_TEST);
  gl.cullFace(gl.BACK);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);

  function canvasFor(target) {
    const canvas = document.createElement("canvas");
    canvas.className = "spatial-canvas";
    canvas.setAttribute("aria-hidden","true");
    target.append(canvas);
    return { canvas, context: canvas.getContext("2d") };
  }

  function paint(target, widthCss, heightCss, config, timeline, frameCache, cameraOverride) {
    if (gl.isContextLost() || !target.context || widthCss < 1 || heightCss < 1) return;
    const dpr = Math.min(devicePixelRatio || 1, 2, BUFFER / Math.max(widthCss, heightCss));
    const width = Math.max(1,Math.round(widthCss*dpr));
    const height = Math.max(1,Math.round(heightCss*dpr));
    if (target.canvas.width !== width || target.canvas.height !== height) {
      target.canvas.width = width;
      target.canvas.height = height;
    }
    const small = Math.min(widthCss,heightCss) <= 36;
    let frame = frameCache.get(small);
    if (!frame) {
      frame = spatialFrame(config.preset,objectSample(config.preset,config.object,timeline.object),
        config.object,config.material,small);
      frameCache.set(small,frame);
    }
    const view = cameraOverride?.view ?? cameraView(config.camera,config.cameraMotion,timeline.camera);
    const light = worldLight(config.lighting,view);
    const distance = config.camera.fit === "auto" ? radii[config.preset] * 3.9 : 6.1;
    const cameraScale = 3.23*(cameraOverride?.zoom ?? config.camera.zoom)*Math.min(width,height);

    function bind(shader) {
      gl.useProgram(shader.program);
      const { at } = shader;
      gl.uniformMatrix3fv(at.View,false,view);
      gl.uniform3fv(at.Target,config.camera.target);
      gl.uniform2f(at.Scale,cameraScale/width,cameraScale/height);
      gl.uniform2fv(at.Depth,DEPTH);
      gl.uniform1f(at.Distance,distance);
      gl.uniform3fv(at.Light,light);
      gl.uniform2f(at.Energy,config.lighting.ambient,config.lighting.directional);
      gl.uniform1i(at.Shading,config.material.shading ? 1 : 0);
    }
    function mesh(data,type) {
      if (!data.length) return;
      bind(meshes);
      meshBatch.load(data);
      gl.drawArrays(type,0,data.length/10);
    }
    function dots(data,mist) {
      if (!data.length) return;
      bind(spheres);
      gl.uniform1i(spheres.at.Mist,mist ? 1 : 0);
      sphereBatch.load(sphereVertices(data));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,data.length);
    }

    gl.viewport(0,0,width,height);
    gl.scissor(0,0,width,height);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    const faces = frame.faces ?? [];
    mesh(meshVertices(faces.filter(face => face.alpha === 1)),gl.TRIANGLES);

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    if (config.preset !== "particle") dots(frame.dots ?? [],false);

    gl.depthMask(false);
    const glass = faces.filter(face => face.alpha < 1).sort((a,b) => centerDepth(view,a.center) - centerDepth(view,b.center));
    mesh(meshVertices(glass),gl.TRIANGLES);
    mesh(lineVertices(frame.guides ?? []),gl.LINES);
    if (config.preset === "particle") {
      const sorted = [...frame.dots].sort((a,b) => centerDepth(view,a.point) - centerDepth(view,b.point));
      dots(sorted,true);
    }
    gl.depthMask(true);

    target.context.clearRect(0,0,width,height);
    target.context.drawImage(source,0,BUFFER-height,width,height,0,0,width,height);
    target.canvas.style.opacity = config.material.opacity;
  }

  return {
    canvasFor, paint,
    destroy() {
      source.removeEventListener("webglcontextlost",disabled);
      meshBatch.destroy();
      sphereBatch.destroy();
      gl.deleteProgram(meshes.program);
      gl.deleteProgram(spheres.program);
    },
  };
}
