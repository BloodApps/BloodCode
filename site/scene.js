// The 3D scene: Qwen 4 as 10,240 blood cells, one for each of its experts (40 layers with 256 experts).
// First they form the drop. While you scroll, they fall into the graphics card, the RAM and the SSD and fill them with blood.
// Each token lights 8 cells in every layer, from the first layer to the last.
// The look of the cells and the hardware comes from ray traced pictures, made with scripts/site-3d.
// Plain WebGL2 without a library. The page is complete without this file.

import { isPaused, moves, onPause, setPaused } from './motion.js';

const LAYERS = 40;
const EXPERTS = 256;
const ACTIVE = 8;
const CELLS = LAYERS * EXPERTS;
const ON_GPU = 48; // Example split per layer: 48 on the GPU, 144 in RAM, 64 on the SSD.
const IN_RAM = 144;
const TOKEN_EVERY = 2.2; // Seconds
const TOKEN_TIME = 1.1; // Seconds until a token has passed all layers
const STREAM_CELLS = 1500;
const PARTS = ['gpu', 'ram', 'ssd'];
const LAND_FROM = 0.1; // Part of the scroll way in which the cells land in the hardware, as in kit.py
const LAND_TO = 0.38;
const STILL_AT = 0.62; // Place on the scroll way that people see who want less motion
const ATLAS = 16; // Pictures per side in cells.avif, each with a cell that lies in another direction
const FLOW_TIME = 6; // Seconds a cell needs to cross the screen in the speed display

const root = document.documentElement;
const dropBox = document.querySelector('.drop');
const tierBoxes = [...document.querySelectorAll('.tier-stage')];
const streamBox = document.querySelector('.vessel');
const flowBox = document.querySelector('.flow');
const texts = [...document.querySelectorAll('.hero-text > *, .figure figcaption, .how-intro h2, .how-intro .lead, .tier-text')];
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// The same numbers on every visit, so the drop always looks the same.
let seed = 7;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Left and right edge of the logo drop for each height. Turned around its bent axis, they make the 3D drop.
function dropOutline() {
  const steps = 200;
  const left = new Float32Array(steps + 1).fill(NaN);
  const right = new Float32Array(steps + 1).fill(NaN);
  const top = 10;
  const bottom = 52.5;
  const put = (side, x, y) => {
    const i = Math.round(((y - top) / (bottom - top)) * steps);
    if (i >= 0 && i <= steps) side[i] = x;
  };
  const curve = (side, p) => {
    for (let k = 0; k <= 3000; k++) {
      const t = k / 3000;
      const u = 1 - t;
      const at = (a) => u * u * u * p[a] + 3 * u * u * t * p[a + 2] + 3 * u * t * t * p[a + 4] + t * t * t * p[a + 6];
      put(side, at(0), at(1));
    }
  };
  curve(right, [46, 10, 49, 20, 53, 28, 53, 36.5]);
  curve(left, [22, 37.5, 22, 27, 38, 21, 46, 10]);
  for (let k = 0; k <= 3000; k++) {
    const a = (k / 3000) * Math.PI;
    put(Math.cos(a) > 0 ? right : left, 37.5 + 15.5 * Math.cos(a), 37 + 15.5 * Math.sin(a));
  }
  // Close the small gaps where two curves meet.
  for (const side of [left, right]) {
    for (let i = 1; i <= steps; i++) if (Number.isNaN(side[i])) side[i] = side[i - 1];
  }
  const size = bottom - top;
  return (y) => {
    // y runs from 0 (tip) to 1 (bottom)
    const f = clamp(y) * steps;
    const i = Math.min(steps - 1, Math.floor(f));
    const l = left[i] + (left[i + 1] - left[i]) * (f - i);
    const r = right[i] + (right[i + 1] - right[i]) * (f - i);
    return { middle: ((l + r) / 2 - 37.5) / size, radius: Math.max(0, (r - l) / 2 / size) };
  };
}

// Fills the drop with cells that keep a distance from each other.
function fillDrop() {
  const outline = dropOutline();
  let gap = 0.02246; // Just small enough for all cells
  for (;;) {
    const grid = new Map();
    const points = [];
    const key = (x, y, z) => (x + 64) * 16384 + (y + 64) * 128 + z + 64;
    for (let tries = 0; tries < 420000 && points.length < CELLS; tries++) {
      const y = random();
      const { middle, radius } = outline(y);
      const x = (random() - 0.5) * 0.74;
      const z = (random() - 0.5) * 0.74;
      const away = Math.hypot(x, z);
      if (away > radius) continue;
      const gx = Math.floor(x / gap);
      const gy = Math.floor(y / gap);
      const gz = Math.floor(z / gap);
      let free = true;
      for (let a = -1; a <= 1 && free; a++)
        for (let b = -1; b <= 1 && free; b++)
          for (let c = -1; c <= 1 && free; c++) {
            const other = grid.get(key(gx + a, gy + b, gz + c));
            if (other && (other[0] - x) ** 2 + (other[1] - y) ** 2 + (other[2] - z) ** 2 < gap * gap) free = false;
          }
      if (!free) continue;
      const point = [x, y, z, middle, radius, away];
      grid.set(key(gx, gy, gz), point);
      points.push(point);
    }
    if (points.length === CELLS) {
      points.sort((a, b) => a[1] - b[1]);
      return { points, outline, gap };
    }
    gap *= 0.97;
  }
}

function buildCells(places) {
  const { points, outline, gap } = fillDrop();
  const drop = new Float32Array(CELLS * 4); // Position, depth below the surface
  const face = new Float32Array(CELLS * 3); // Direction of the surface next to the cell
  const place = new Float32Array(CELLS * 4); // Position in the hardware, which hardware and when it lands there
  const chance = new Float32Array(CELLS * 4);
  const layerOf = new Float32Array(CELLS);
  const byRank = [];
  for (let layer = 0; layer < LAYERS; layer++) {
    const ranks = Array.from({ length: EXPERTS }, (_, i) => i);
    for (let i = EXPERTS - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [ranks[i], ranks[j]] = [ranks[j], ranks[i]];
    }
    const cellOfRank = new Uint16Array(EXPERTS);
    for (let e = 0; e < EXPERTS; e++) {
      const i = layer * EXPERTS + e;
      const [x, y, z, middle, radius, away] = points[i];
      const slope = (outline(y + 0.01).radius - outline(y - 0.01).radius) / 0.02;
      const inside = Math.min(radius - away, 1 - y);
      drop.set([x + middle, 0.5 - y, z, inside], i * 4);
      const n = [x / (away || 1), y > 0.97 ? -1.5 : slope, z / (away || 1)];
      const length = Math.hypot(...n);
      face.set(n.map((v) => v / length), i * 3);
      chance.set([random(), random(), random(), random()], i * 4);
      layerOf[i] = layer / (LAYERS - 1);
      const rank = ranks[e];
      cellOfRank[rank] = i;
    }
    for (let rank = 0; rank < EXPERTS; rank++) {
      const tier = rank < ON_GPU ? 0 : rank < ON_GPU + IN_RAM ? 1 : 2;
      const [first, count] = [[0, ON_GPU], [ON_GPU, IN_RAM], [ON_GPU + IN_RAM, EXPERTS - ON_GPU - IN_RAM]][tier];
      const at = (LAYERS * first + layer * count + rank - first) * 4;
      const [x, y, z, order] = places.subarray(at, at + 4);
      place.set([x, y, z, tier * 2 + order], cellOfRank[rank] * 4);
    }
    byRank.push(cellOfRank);
  }
  return { drop, face, place, chance, layerOf, byRank, gap };
}

// A red blood cell: a disc with a dent on both sides (profile after Evans and Fung, 1972).
function cellMesh(around) {
  const rings = [0, 0.45, 0.8, 0.95, 1];
  const height = (r) => 0.5 * Math.sqrt(Math.max(0, 1 - r * r)) * (0.207 + 2.003 * r * r - 1.123 * r ** 4);
  const vertices = [];
  const index = [];
  const loops = [...rings.map((r) => [r, 1]), ...rings.slice(0, -1).reverse().map((r) => [r, -1])];
  for (const [r, side] of loops) {
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      vertices.push(r * Math.cos(a), r * Math.sin(a), side * height(r));
    }
  }
  for (let l = 0; l < loops.length - 1; l++)
    for (let k = 0; k < around; k++) {
      const a = l * around + k;
      const b = l * around + ((k + 1) % around);
      index.push(a, a + around, b, b, a + around, b + around);
    }
  return { vertices: new Float32Array(vertices), index: new Uint16Array(index) };
}

const COMMON = `#version 300 es
precision highp float;
uniform mat4 uView;
uniform mat4 uDrop;
uniform mat4 uPart[3]; // From the 3D model of the hardware to its picture
uniform vec4 uStage[3]; // Where the picture is: middle, half width, half height
uniform vec4 uWay[3]; // Place on the scroll way now, where it was when the drop left, radius of a cell, is the picture there
uniform vec3 uEye;
uniform float uTime;
uniform vec4 uPointer; // x, y, strength
uniform float uStream; // 0 drop and hardware, 1 bloodline, 2 speed display
uniform float uOnly; // Draws only the cells for this part of the hardware, -1 for all
uniform vec4 uVessel; // Middle y, width, height
`;

const CELL_PLACE = `
layout(location = 2) in vec4 aDrop;
layout(location = 3) in vec3 aFace;
layout(location = 4) in vec4 aPlace;
layout(location = 5) in vec4 aChance;
layout(location = 6) in float aLayer;
layout(location = 7) in float aLit;
uniform float uGap;
uniform float uToken; // Seconds since the current token started
uniform float uStill;

float heat() {
  if (uStream > 1.5) return 0.0;
  if (uStill > 0.5) return aLit > 0.0 ? 0.9 : 0.0;
  float t = uTime - aLit;
  if (aLit <= 0.0 || t < 0.0) return 0.0;
  return smoothstep(0.0, 0.07, t) * exp(-max(0.0, t - 0.25) * 2.6);
}

// Cells that have landed are part of the blood in the picture. Only the light of the active ones shines there.
float landed() {
  if (uStream > 0.5) return 0.0;
  int tier = int(aPlace.w * 0.5);
  float land = mix(${LAND_FROM}, ${LAND_TO}, aPlace.w - 2.0 * float(tier));
  return smoothstep(land - 0.012, land + 0.018, uWay[tier].x) * uWay[tier].w;
}

// Where the cell is, how big it is, and which way it faces.
void placeCell(out vec3 position, out float size, out vec3 facing, out float moved, out vec3 surface) {
  vec3 wild = normalize(aChance.xyz - 0.5 + 1e-4);
  if (uStream > 1.5) {
    // One cell is one token. All cells are equally fast, so the number of cells sets the tokens per second.
    float along = fract(CELL_ID * 0.61803399 + uTime / ${FLOW_TIME.toFixed(1)});
    float angle = aChance.z * 6.2832;
    float out2 = sqrt(aChance.w) * 0.34;
    position = vec3((along - 0.5) * uVessel.y * 1.1, uVessel.x + (sin(angle) * out2 + sin(along * 9.0) * 0.07) * uVessel.z, cos(angle) * out2 * uVessel.z);
    size = uVessel.z * 0.05;
    float roll = uTime * (0.6 + aChance.y) + aChance.w * 6.28;
    facing = normalize(wild + 0.9 * vec3(sin(roll), cos(roll), sin(roll * 0.7)));
    surface = vec3(0.0, sin(angle), cos(angle));
    moved = 1.0;
    return;
  }
  if (uStream > 0.5) {
    float speed = 0.55 + aChance.y * 0.6;
    float along = fract(aChance.x + uTime * speed * 0.045);
    float angle = aChance.z * 6.2832;
    float out1 = sqrt(aChance.w);
    float bend = sin(along * 7.0 + 0.6) * 0.16 + sin(along * 3.1) * 0.1;
    // Faster in the middle of the vessel, as in a real one.
    position = vec3((along - 0.5) * uVessel.y * 1.15, uVessel.x + (bend + sin(angle) * out1 * 0.27) * uVessel.z, cos(angle) * out1 * uVessel.z * 0.3);
    size = uVessel.z * 0.036;
    float spin = uTime * (0.4 + aChance.y) + aChance.w * 6.28;
    facing = normalize(wild + 0.9 * vec3(sin(spin), cos(spin), sin(spin * 0.7)));
    surface = vec3(0.0, sin(angle), cos(angle));
    moved = 1.0;
    return;
  }
  int tier = int(aPlace.w * 0.5);
  float land = mix(${LAND_FROM}, ${LAND_TO}, aPlace.w - 2.0 * float(tier));
  // The bottom of the drop drains first.
  float leave = mix(uWay[tier].y, ${LAND_FROM}, (1.0 - aLayer) * 0.6 + aChance.x * 0.12);
  float t = clamp((uWay[tier].x - leave) / (land - leave), 0.0, 1.0);
  float eased = t * t * (3.0 - 2.0 * t);
  moved = eased;

  surface = mat3(uDrop) * aFace;
  float dropSize = length(uDrop[0].xyz);
  surface = surface / dropSize;
  // Every token pushes a small pulse through the drop.
  float late = (uToken / ${TOKEN_TIME.toFixed(2)} - aLayer) * 7.0;
  float beat = exp(-late * late) * (1.0 - uStill);
  vec3 local = aDrop.xyz + aFace * beat * 0.012;
  local.x += sin(uTime * 1.1 + aDrop.y * 5.0) * 0.006 * (1.0 - uStill);
  vec3 from = (uDrop * vec4(local, 1.0)).xyz;
  // The same place in the picture of the hardware
  vec4 inPicture = uPart[tier] * vec4(aPlace.xyz, 1.0);
  float unit = length(vec3(uPart[tier][0].x, uPart[tier][1].x, uPart[tier][2].x)) * uStage[tier].z / inPicture.w;
  vec3 to = vec3(uStage[tier].xy + inPicture.xy / inPicture.w * uStage[tier].zw, (uPart[tier][3].w - inPicture.w) * unit);
  to.xy *= (uEye.z - to.z) / uEye.z;

  float flight = sin(t * 3.14159);
  position = mix(from, to, eased);
  position += flight * wild * dropSize * vec3(0.17, 0.12, 0.2);
  position.x += flight * sin(position.y * 0.006 + uTime * 0.6) * dropSize * 0.07;

  // Cells make room for the pointer.
  vec2 off = position.xy - uPointer.xy;
  float near = exp(-dot(off, off) / (dropSize * dropSize * 0.018)) * uPointer.z * (1.0 - eased);
  position.xy += normalize(off + 1e-3) * near * dropSize * 0.09;
  position.z += near * dropSize * 0.1;

  size = mix(uGap * 0.76 * dropSize, uWay[tier].z * unit, eased);
  if (uOnly >= 0.0 && float(tier) != uOnly) size = 0.0;
  vec3 rest = normalize(surface + wild * 0.85);
  float turn = uTime * 2.0 + aChance.w * 6.28;
  vec3 tumble = vec3(sin(turn), cos(turn * 0.8), sin(turn * 1.3)) * flight * 1.4;
  facing = normalize(rest + tumble + 1e-4);
}
`;

const CELL_VERTEX = `${COMMON}
#define CELL_ID float(gl_InstanceID)
layout(location = 0) in vec3 aVertex;
${CELL_PLACE}
out vec3 vSurface;
out vec3 vOffset;
out float vHeat;
out float vDeep;
out float vMoved;
out float vTone;
flat out vec2 vDirection;
void main() {
  vec3 position, facing, surface;
  float size, moved;
  placeCell(position, size, facing, moved, surface);
  vHeat = heat();
  size *= (1.0 + vHeat * 0.25) * (1.0 - landed());
  vec3 side = normalize(cross(facing, abs(facing.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  mat3 turn = mat3(side, cross(facing, side), facing);
  vSurface = surface;
  vDeep = smoothstep(0.0, 0.07, aDrop.w) * (1.0 - moved);
  vMoved = moved;
  vTone = aChance.y;
  vOffset = turn * aVertex;
  // Which of the ray traced pictures fits: a cell looks the same from both sides.
  vec3 axis = facing * (facing.z < 0.0 ? -1.0 : 1.0);
  vec2 flat2 = axis.xy / (abs(axis.x) + abs(axis.y) + axis.z);
  vDirection = (vec2(flat2.x + flat2.y, flat2.x - flat2.y) * 0.5 + 0.5) * ${(ATLAS - 1).toFixed(1)};
  gl_Position = uView * vec4(position + vOffset * size, 1.0);
}`;

const LIGHT = `
uniform vec4 uText[${texts.length}]; // Text on the page: left, bottom, right, top
uniform float uSoft;
// Cells fade out behind text, so that it stays easy to read.
float clearText() {
  float show = 1.0;
  for (int i = 0; i < ${texts.length}; i++) {
    vec2 away = max(max(uText[i].xy - gl_FragCoord.xy, gl_FragCoord.xy - uText[i].zw), 0.0);
    show = min(show, smoothstep(0.0, 1.0, length(away) / uSoft));
  }
  return mix(0.08, 1.0, show);
}`;

const CELL_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vSurface;
in vec3 vOffset;
in float vHeat;
in float vDeep;
in float vMoved;
in float vTone;
flat in vec2 vDirection;
uniform float uStream;
uniform sampler2D uCells;
out vec4 color;
${LIGHT}
vec3 picture(vec2 tile, vec2 at, vec2 dx, vec2 dy) {
  return textureGrad(uCells, (min(tile, ${(ATLAS - 1).toFixed(1)}) + at) / ${ATLAS.toFixed(1)}, dx, dy).rgb;
}
void main() {
  vec2 at = 0.5 + vec2(vOffset.x, -vOffset.y) * ${(0.5 / 1.08).toFixed(4)};
  vec2 dx = dFdx(at) / ${ATLAS.toFixed(1)}, dy = dFdy(at) / ${ATLAS.toFixed(1)};
  vec2 tile = floor(vDirection);
  vec2 part = vDirection - tile;
  vec3 traced = mix(
    mix(picture(tile, at, dx, dy), picture(tile + vec2(1.0, 0.0), at, dx, dy), part.x),
    mix(picture(tile + vec2(0.0, 1.0), at, dx, dy), picture(tile + 1.0, at, dx, dy), part.x), part.y);
  // In the drop, cells follow the light on the whole drop, and they shade each other.
  vec3 surface = normalize(vSurface);
  float whole = max(0.0, dot(surface, normalize(vec3(-0.45, 0.75, 0.6))));
  float gap = mix(0.3, 1.0, smoothstep(-0.75, 0.55, dot(vOffset, surface)));
  float inDrop = (0.34 + whole * 0.98) * gap * mix(1.0, 0.18, vDeep);
  vec3 lit = traced * traced * mix(0.78, 1.18, vTone) * mix(inDrop, uStream > 0.5 ? 0.72 : 1.0, vMoved);
  vec3 plasma = vec3(1.0, 0.7, 0.28) * (0.42 + 1.15 * dot(traced * traced, vec3(0.7, 1.2, 0.6)));
  color = vec4(sqrt(min(mix(lit, plasma, clamp(vHeat * 1.15, 0.0, 1.0)), 1.0)), 1.0) * clearText();
}`;

// Pictures: the hardware, and large cells close to the viewer.
const PICTURE_VERTEX = `#version 300 es
layout(location = 0) in vec4 aBox; // Middle and half size, as a part of the screen
layout(location = 1) in vec4 aLook; // Step of the turn, blur, light, visible
out vec2 vAt;
flat out vec4 vLook;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vAt = corner;
  vLook = aLook;
  gl_Position = vec4(aBox.xy + corner * aBox.zw, 0.0, 1.0);
}`;

const HARDWARE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt;
flat in vec4 vLook;
uniform sampler2D uOne;
uniform sampler2D uTwo;
out vec4 color;
void main() {
  vec2 at = vec2(vAt.x, -vAt.y) * 0.5 + 0.5;
  color = mix(texture(uOne, at), texture(uTwo, at), vLook.x) * vLook.w;
}`;

const LARGE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt;
flat in vec4 vLook;
uniform sampler2D uOne;
out vec4 color;
${LIGHT}
vec4 step1(float n, vec2 at) {
  vec2 inside = step(abs(at), vec2(0.995));
  n = mod(n, 72.0);
  vec2 tile = vec2(mod(n, 9.0), floor(n / 9.0));
  return textureLod(uOne, (tile + vec2(at.x, -at.y) * 0.5 + 0.5) / vec2(9.0, 8.0), min(3.0, vLook.y * 16.0)) * inside.x * inside.y;
}
vec4 both(vec2 at) {
  return mix(step1(floor(vLook.x), at), step1(floor(vLook.x) + 1.0, at), fract(vLook.x));
}
void main() {
  vec2 at = vAt * (1.0 + vLook.y);
  vec4 sum = both(at);
  // Out of focus: the average of a small disc
  if (vLook.y > 0.005) {
    for (int i = 0; i < 24; i++) {
      float a = float(i) * 2.4;
      sum += both(at + vec2(cos(a), sin(a)) * vLook.y * sqrt((float(i) + 0.5) / 24.0));
    }
    sum /= 25.0;
  }
  color = vec4(sum.rgb * vLook.z, sum.a) * vLook.w * clearText();
}`;

// A soft light around each active cell. It also shines through the cells in front of it.
const GLOW_VERTEX = `${COMMON}
#define CELL_ID float(gl_VertexID)
${CELL_PLACE}
uniform float uPixels;
out float vGlow;
void main() {
  vec3 position, facing, surface;
  float size, moved;
  placeCell(position, size, facing, moved, surface);
  float h = heat();
  vGlow = h * mix(0.5, 0.45, moved);
  gl_Position = h > 0.01 ? uView * vec4(position, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = size * uPixels * mix(5.5, 8.0, moved);
}`;

const GLOW_FRAGMENT = `#version 300 es
precision highp float;
in float vGlow;
out vec4 color;
${LIGHT}
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - r), 2.4) * vGlow;
  color = vec4(vec3(1.0, 0.66, 0.42) * a, a * 0.45) * clearText();
}`;

function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n');
    throw new Error(`Shader: ${logs} ${gl.getProgramInfoLog(p)}`);
  }
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    uniforms[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
  }
  return { p, uniforms };
}

// Column-major matrix that turns a group around its own axis, tilts it, scales it and moves it.
function pose(x, y, z, scale, pitch, yaw) {
  const [cx, sx, cy, sy] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw)];
  const turn = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy].map((v) => v * scale);
  return [...turn.slice(0, 3), 0, ...turn.slice(3, 6), 0, ...turn.slice(6), 0, x, y, z, 1];
}

const picture = async (blob) => createImageBitmap(blob, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
const file = async (name) => {
  const answer = await fetch(`img/3d/${name}`);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return answer;
};

// The pictures of one piece of hardware while it turns. They are loaded shortly before they are in view,
// and only the ones around the current place are kept decoded.
class Turning {
  constructor(gl, name, ask) {
    Object.assign(this, { gl, name, ask, shown: 0, loading: false, tries: 0, open: new Map(), busy: new Set(), broken: new Set() });
    this.textures = [0, 1].map(() => ({ texture: texture(gl), holds: -1 }));
  }

  async load() {
    if (this.loading) return;
    this.loading = true;
    try {
      // One file: the number of pictures, the size of each, then the pictures.
      const data = await (await file(`${this.name}-${innerWidth < 700 ? 'small' : 'large'}.bin`)).arrayBuffer();
      const count = new Uint32Array(data, 0, 1)[0];
      let at = 4 + count * 4;
      this.files = [...new Uint32Array(data, 4, count)].map((size) => new Blob([data.slice(at, (at += size))], { type: 'image/avif' }));
      this.ask();
    } catch (error) {
      console.warn(error);
      if (++this.tries < 4) setTimeout(() => { this.loading = false; this.ask(); }, 4000 * this.tries);
      else document.querySelector(`.${this.name} .tier-stage`).classList.add('plain'); // Shows the still picture.
    }
  }

  // Returns how the two pictures next to this place mix, or -1 if none is ready.
  at(way) {
    if (!this.files) return -1;
    const last = this.files.length - 1;
    const exact = clamp(way) * last;
    const near = (i) => Math.abs(i - exact);
    const wanted = [...this.files.keys()].filter((i) => !this.broken.has(i)).sort((a, b) => near(a) - near(b)).slice(0, 9);
    for (const i of wanted) {
      if (this.busy.size >= 3) break;
      if (this.open.has(i) || this.busy.has(i)) continue;
      this.busy.add(i);
      picture(this.files[i]).then((image) => this.open.set(i, image), () => this.broken.add(i)).finally(() => {
        this.busy.delete(i);
        this.ask();
      });
    }
    for (const [i, image] of this.open) {
      if (this.open.size > 12 && !wanted.includes(i)) {
        image.close();
        this.open.delete(i);
      }
    }
    if (!this.open.size) return this.textures[0].holds < 0 ? -1 : 0;
    const best = [...this.open.keys()].sort((a, b) => near(a) - near(b));
    const one = best[0];
    const two = this.open.has(one + (exact > one ? 1 : -1)) ? one + (exact > one ? 1 : -1) : one;
    // Keep a picture in its texture if it is already there.
    if (this.textures[0].holds === two || this.textures[1].holds === one) this.textures.reverse();
    [one, two].forEach((i, k) => {
      const t = this.textures[k];
      if (t.holds === i) return;
      this.gl.bindTexture(this.gl.TEXTURE_2D, t.texture);
      this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.open.get(i));
      t.holds = i;
    });
    return Math.min(1, near(one));
  }
}

function texture(gl, image, levels = 0) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  if (levels) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, levels);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  return t;
}

// Large cells around the drop: x, y and radius in heights of the drop, blur, light, start of the turn, speed.
// The first ones are behind the drop, the others in front of it.
const BEHIND = 4;
const LARGE = [
  [-0.4, 0.36, 0.05, 0.1, 0.8, 8, 0.9],
  [0.5, 0.3, 0.065, 0.06, 0.88, 30, -0.7],
  [0.47, -0.14, 0.045, 0.14, 0.75, 52, 1.1],
  [-0.5, -0.05, 0.04, 0.16, 0.75, 20, 0.8],
  [-0.38, 0.13, 0.085, 0, 1, 44, 0.55],
  [0.43, 0.08, 0.05, 0, 1, 12, -0.8],
  [0.4, -0.4, 0.115, 0, 1.03, 60, 0.45],
  [-0.43, -0.36, 0.06, 0, 1, 3, -0.6],
  [0.62, 0.47, 0.15, 0.13, 0.95, 25, 0.3],
];
const LARGE_IN_VESSEL = 26;

async function start() {
  const canvas = document.createElement('canvas');
  canvas.className = 'scene';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return;

  const [placeData, cellPicture, largePicture] = await Promise.all([
    file('places.bin').then((answer) => answer.arrayBuffer()),
    ...['cells.avif', 'cell.avif'].map((name) => file(name).then((answer) => answer.blob()).then(picture)),
  ]);
  // For each part: the number of views, the radius of a cell, a matrix for each view. Then the places of all cells.
  let from = 0;
  const views = PARTS.map(() => {
    const [count, radius] = new Float32Array(placeData, from, 2);
    const list = new Float32Array(placeData, from + 8, count * 16);
    from += 8 + count * 64;
    return { radius, list, last: count - 1 };
  });
  const cells = buildCells(new Float32Array(placeData, from, CELLS * 4));
  const cellProgram = program(gl, CELL_VERTEX, CELL_FRAGMENT);
  const glowProgram = program(gl, GLOW_VERTEX, GLOW_FRAGMENT);
  const hardwareProgram = program(gl, PICTURE_VERTEX, HARDWARE_FRAGMENT);
  const largeProgram = program(gl, PICTURE_VERTEX, LARGE_FRAGMENT);
  const cellTexture = texture(gl, cellPicture, 3);
  const largeTexture = texture(gl, largePicture, 5);
  const parts = PARTS.map((name) => new Turning(gl, name, () => ask()));

  const buffer = (data, usage = gl.STATIC_DRAW, target = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  const attribute = (b, location, size, stride = 0, offset = 0, divisor = 0) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  };

  const lit = new Float32Array(CELLS);
  const litBuffer = buffer(lit, gl.DYNAMIC_DRAW);
  const perCell = [[cells.drop, 4], [cells.face, 3], [cells.place, 4], [cells.chance, 4], [cells.layerOf, 1]].map(([data, size]) => [buffer(data), size]);
  const cellAttributes = (divisor) => {
    perCell.forEach(([b, size], i) => attribute(b, i + 2, size, 0, 0, divisor));
    attribute(litBuffer, 7, 1, 0, 0, divisor);
  };

  const mesh = cellMesh(innerWidth < 700 ? 10 : 16);
  const cellArray = gl.createVertexArray();
  gl.bindVertexArray(cellArray);
  const meshBuffer = buffer(mesh.vertices);
  attribute(meshBuffer, 0, 3);
  cellAttributes(1);
  buffer(mesh.index, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);

  const glowArray = gl.createVertexArray();
  gl.bindVertexArray(glowArray);
  cellAttributes(0);

  // Pictures: middle and half size on the screen, then how each one looks
  const pictureList = new Float32Array(8 * 40);
  const pictureArray = gl.createVertexArray();
  gl.bindVertexArray(pictureArray);
  const pictureBuffer = buffer(pictureList, gl.DYNAMIC_DRAW);
  attribute(pictureBuffer, 0, 4, 8, 0, 1);
  attribute(pictureBuffer, 1, 4, 8, 4, 1);
  gl.bindVertexArray(null);

  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let time = 1;
  let last = 0;
  let tokenAt = -10;
  let frame = 0;
  let wantsMotion = false; // Somebody pressed Play, so do not pause by itself
  let lost = false;
  let slow = 0;
  let detail = 2; // Highest pixel ratio
  let wasDrawn = false;
  const pointer = { x: 0, y: 0, tiltX: 0, tiltY: 0, strength: 0, wanted: 0 };

  // Picks 8 experts in every layer. Some experts are used more often, and those are on the GPU.
  function nextToken() {
    tokenAt = time;
    if (still()) lit.fill(0);
    for (let layer = 0; layer < LAYERS; layer++) {
      const chosen = new Set();
      while (chosen.size < ACTIVE) chosen.add(Math.floor(EXPERTS * Math.random() ** 2.2));
      for (const rank of chosen) lit[cells.byRank[layer][rank]] = time + (layer / LAYERS) * TOKEN_TIME;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, litBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lit);
  }

  const still = () => lessMotion.matches;

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, detail);
    const w = Math.round(canvas.clientWidth * ratio);
    const h = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return ratio;
  }

  function draw() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const seen = (r) => r.bottom > -h * 0.1 && r.top < h * 1.1 && r.width > 0;
    const dropRect = dropBox.getBoundingClientRect();
    const tierRects = tierBoxes.map((box) => box.getBoundingClientRect());
    const streamRect = streamBox.getBoundingClientRect();
    const stream = seen(streamRect);
    const journey = dropRect.top < h * 1.1 && tierRects.at(-1).bottom > -h * 0.1;
    const flowRect = flowBox.getBoundingClientRect();
    const rate = Number(flowBox.dataset.rate) || 0;
    const flow = rate > 0 && seen(flowRect);
    const visible = stream || journey || flow;
    moves(canvas, visible);
    if (!visible) {
      if (wasDrawn) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      wasDrawn = false;
      return false;
    }
    wasDrawn = true;
    const ratio = resize();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // One unit is one CSS pixel at depth 0, so the groups can follow elements of the page.
    const eye = Math.max(1100, h * 1.7);
    const near = eye * 0.2;
    const far = eye * 3;
    const view = [
      (2 * eye) / w, 0, 0, 0,
      0, (2 * eye) / h, 0, 0,
      0, 0, -(far + near) / (far - near), -1,
      0, 0, (eye * (far + near) - 2 * far * near) / (far - near), eye,
    ];
    const middle = (r) => [r.left + r.width / 2 - w / 2, h / 2 - r.top - r.height / 2];

    const sway = still() ? 0.35 : Math.sin(time * 0.4) * 0.45;
    const [dx, dy] = middle(dropRect);
    const dropScale = Math.min(dropRect.height * 0.98, dropRect.width * 1.3);
    const dropPose = pose(dx, dy, 0, dropScale, 0.12 + pointer.tiltY * 0.25, sway + pointer.tiltX * 0.5);

    // The hardware turns while its box moves through the window.
    const matrices = [];
    const stages = [];
    const ways = tierRects.flatMap((r, i) => {
      const place = (y) => (1.15 * h - y) / (1.3 * h);
      const center = r.top + r.height / 2;
      const { list, last, radius } = views[i];
      let now = place(center);
      const start = Math.min(-0.2, place(r.top + scrollY + r.height / 2 - Math.max(0, dropRect.top + scrollY - h * 0.12)));
      if (still()) now = center < h * 1.05 ? STILL_AT : start;
      const exact = clamp(now) * last;
      const a = Math.floor(exact) * 16;
      const b = Math.min(last, Math.floor(exact) + 1) * 16;
      // The renderer writes matrices row by row, WebGL wants them column by column.
      for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) {
        const k = l * 4 + c;
        matrices.push(list[a + k] + (list[b + k] - list[a + k]) * (exact % 1));
      }
      const half = Math.min(r.width / 2, (r.height / 2) * (4 / 3));
      stages.push(...middle(r), half, half * 0.75);
      const part = parts[i];
      if (r.top < h * (scrollY > 0 ? 2.5 : 1) && r.bottom > -h) part.load(); // Not before the reader scrolls: the first screen stays small.
      part.mix = r.top < h * 1.3 && r.bottom > -h * 0.3 ? part.at(now) : -1;
      part.shown = part.mix < 0 ? 0 : Math.min(1, part.shown + 0.12);
      if (part.shown > 0 && part.shown < 1) setTimeout(ask);
      return [now, start, radius, part.shown];
    });

    const textRects = texts.flatMap((text) => {
      const r = text.getBoundingClientRect();
      return [r.left, h - r.bottom, r.right, h - r.top].map((v) => v * ratio);
    });
    const set = ({ p, uniforms: u }, mode, box = streamRect, only = -1) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uView, false, view);
      gl.uniformMatrix4fv(u.uDrop ?? null, false, dropPose);
      gl.uniformMatrix4fv(u.uPart ?? null, false, matrices);
      gl.uniform4fv(u.uStage ?? null, stages);
      gl.uniform4fv(u.uWay ?? null, ways);
      gl.uniform1f(u.uTime ?? null, time);
      gl.uniform4f(u.uPointer ?? null, pointer.x - w / 2, h / 2 - pointer.y, still() ? 0 : pointer.strength, 0);
      gl.uniform1f(u.uStream ?? null, mode);
      gl.uniform1f(u.uOnly ?? null, only);
      gl.uniform4f(u.uVessel ?? null, middle(box)[1], w, box.height, 0);
      gl.uniform1f(u.uGap ?? null, cells.gap);
      gl.uniform1f(u.uToken ?? null, time - tokenAt);
      gl.uniform1f(u.uStill ?? null, Number(still()));
      gl.uniform3f(u.uEye ?? null, 0, 0, eye);
      gl.uniform1f(u.uPixels ?? null, ratio);
      gl.uniform4fv(u.uText ?? null, textRects);
      gl.uniform1f(u.uSoft ?? null, 26 * ratio);
    };
    const show = (use, list, textures) => {
      if (!list.length) return;
      set(use, 0);
      textures.forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(use.uniforms.uOne, 0);
      gl.uniform1i(use.uniforms.uTwo ?? null, 1);
      gl.bindVertexArray(pictureArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, pictureBuffer);
      pictureList.set(list.flat());
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pictureList, 0, list.length * 8);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
    };
    const large = (x, y, size, blur, light, turn, visible = 1) => {
      const reach = size * 1.08 * (1 + blur);
      return [(2 * x) / w, (2 * y) / h, (2 * reach) / w, (2 * reach) / h, turn, blur, light, visible];
    };
    const around = LARGE.map(([x, y, size, blur, light, turn, speed], i) => {
      const nearer = i < BEHIND ? -0.12 : 0.1 + size; // Things close to the viewer move more.
      const bob = still() ? 0 : Math.sin(time * 0.5 + i * 2.1) * 0.012;
      return large(
        dx + x * dropRect.height + pointer.tiltX * nearer * 60,
        dy + (y + bob) * dropRect.height + (dy - (h / 2 - (dropRect.top + scrollY) - dropRect.height / 2)) * nearer * 2 - pointer.tiltY * nearer * 40,
        size * dropRect.height, blur, light, (still() ? turn : turn + time * speed * 6 + 7200) % 72,
      );
    }).filter(([x, y, a, b]) => Math.abs(x) - a < 1 && Math.abs(y) - b < 1);

    const draw = (mode, count, box, only) => {
      gl.bindVertexArray(cellArray);
      gl.bindTexture(gl.TEXTURE_2D, cellTexture);
      set(cellProgram, mode, box, only);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.index.length, gl.UNSIGNED_SHORT, 0, count);
      gl.bindVertexArray(glowArray);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      set(glowProgram, mode, box, only);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    };
    if (journey) show(largeProgram, around.slice(0, BEHIND), [largeTexture]);
    if (journey && parts.some((part) => part.shown)) {
      // From the last to the first, so that cells on their way to the next part pass behind this one.
      for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i];
        const [x, y, a, b] = stages.slice(i * 4);
        if (part.shown) show(hardwareProgram, [[(2 * x) / w, (2 * y) / h, (2 * a) / w, (2 * b) / h, part.mix, 0, 1, part.shown]], part.textures.map((t) => t.texture));
        gl.clear(gl.DEPTH_BUFFER_BIT);
        draw(0, CELLS, streamRect, i);
      }
    } else if (journey) draw(0, CELLS, streamRect);
    // On a tall screen, several groups can be in view together.
    if (flow) draw(2, Math.round(rate * FLOW_TIME), flowRect);
    if (stream) draw(1, STREAM_CELLS, streamRect);
    if (journey) show(largeProgram, around.slice(BEHIND), [largeTexture]);
    if (stream) {
      const [, y] = middle(streamRect);
      show(largeProgram, Array.from({ length: LARGE_IN_VESSEL }, (_, i) => {
        const [a, b, c] = [0.618, 0.755, 0.57].map((k) => ((i + 1) * k) % 1);
        const depth = i / LARGE_IN_VESSEL; // 0 far, 1 near
        const size = streamRect.height * (0.07 + depth * depth * 0.24);
        const along = (a + time * 0.03 * (0.7 + depth + b * 0.4)) % 1;
        const bend = Math.sin(along * 7 + 0.6) * 0.1;
        const blur = depth > 0.8 ? (depth - 0.8) * 1.6 : Math.max(0, 0.3 - depth) * 0.3;
        return large((along - 0.5) * (w + size * 3), y + (bend + (c - 0.5) * 0.62) * streamRect.height, size, blur, 0.62 + depth * 0.4, (time * (4 + b * 7) + i * 17) % 72);
      }), [largeTexture]);
    }
    return true;
  }

  function tick(now) {
    frame = 0;
    const step = Math.min(0.05, (now - last) / 1000 || 0);
    // On a slow computer, draw fewer pixels first and then stop the idle motion.
    // While blood.js draws, everything is slower for a moment.
    if (document.querySelector('.flood')) slow = 0;
    else if (last && now - last < 1000 && now - last > 45) slow++;
    else if (slow) slow -= 0.5;
    if (slow > 25) {
      slow = 0;
      if (detail > 1) detail = 1;
      else if (!wantsMotion) setPaused(true);
    }
    last = now;
    if (moving()) time += step;
    if (moving() && time - tokenAt > TOKEN_EVERY) nextToken();
    pointer.strength += (pointer.wanted - pointer.strength) * Math.min(1, step * 6);
    if (draw() && moving() && !document.hidden) ask();
    else last = 0;
  }

  const moving = () => !isPaused() && !still();
  const ask = () => {
    if (!lost) frame ||= requestAnimationFrame(tick);
  };

  onPause((paused) => {
    wantsMotion = !paused;
    ask();
  });
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  addEventListener('ratechange', ask);
  document.addEventListener('visibilitychange', ask);
  lessMotion.addEventListener('change', () => {
    nextToken();
    ask();
  });
  addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || !moving()) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.tiltX += ((event.clientX / innerWidth) * 2 - 1 - pointer.tiltX) * 0.08;
    pointer.tiltY += ((event.clientY / innerHeight) * 2 - 1 - pointer.tiltY) * 0.08;
    pointer.wanted = 1;
  }, { passive: true });
  root.addEventListener('pointerleave', () => { pointer.wanted = 0; });
  new ResizeObserver(ask).observe(document.body);
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    cancelAnimationFrame(frame);
    moves(canvas, false);
    canvas.remove();
    root.classList.remove('has-3d');
    dispatchEvent(new Event('scene'));
  });

  document.body.prepend(canvas);
  root.classList.add('has-3d');
  dispatchEvent(new Event('scene'));
  nextToken();
  ask();
}

if (dropBox && streamBox && flowBox && tierBoxes.length === 3) {
  // If this fails, the still pictures stay on the page.
  start().catch((error) => console.warn(error));
}
