// The 3D scene: Qwen 4 as 10,240 blood cells, one for each of its experts (40 layers with 256 experts).
// First they form the drop. While you scroll, they move to the graphics card, the RAM and the SSD.
// Each token lights 8 cells in every layer, from the first layer to the last.
// Plain WebGL2 without a library. The page is complete without this file.

const LAYERS = 40;
const EXPERTS = 256;
const ACTIVE = 8;
const CELLS = LAYERS * EXPERTS;
const ON_GPU = 48; // Example split per layer: 48 on the GPU, 144 in RAM, 64 on the SSD.
const IN_RAM = 144;
const TOKEN_EVERY = 2.2; // Seconds
const TOKEN_TIME = 1.1; // Seconds until a token has passed all layers
const STREAM_CELLS = 3000;
const FLOW_TIME = 6; // Seconds a cell needs to cross the screen in the speed display

const root = document.documentElement;
const dropBox = document.querySelector('.drop');
const tierBoxes = [...document.querySelectorAll('.tier-stage')];
const streamBox = document.querySelector('.vessel');
const flowBox = document.querySelector('.flow');
const pauseButton = document.querySelector('.pause');
const texts = [...document.querySelectorAll('.hero-text > *, .figure .only-3d, .how-intro h2, .how-intro .lead, .tier-text')];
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

function buildCells() {
  const { points, outline, gap } = fillDrop();
  const drop = new Float32Array(CELLS * 4); // Position, depth below the surface
  const face = new Float32Array(CELLS * 3); // Direction of the surface next to the cell
  const place = new Float32Array(CELLS * 4); // Position on the hardware, which hardware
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
      if (rank < ON_GPU) {
        place.set([layer - 19.5, 0, rank - 23.5, 0], i * 4);
      } else if (rank < ON_GPU + IN_RAM) {
        // Four memory modules. A layer takes two columns with 18 cells on each.
        const r = rank - ON_GPU;
        const stick = Math.floor(r / 36);
        const s = r % 36;
        place.set([layer * 2 + (s % 2) - 39.5, Math.floor(s / 2) - 8.5, (stick - 1.5) * 13, 1], i * 4);
      } else {
        const r = rank - ON_GPU - IN_RAM;
        place.set([layer * 2 + (r % 2) - 39.5, 0, Math.floor(r / 2) - 15.5, 2], i * 4);
      }
    }
    byRank.push(cellOfRank);
  }
  return { drop, face, place, chance, layerOf, byRank, gap };
}

// A red blood cell: a disc with a dent on both sides (profile after Evans and Fung, 1972).
function cellMesh(around) {
  const rings = [0, 0.42, 0.72, 0.93, 1];
  const height = (r) => 0.62 * Math.sqrt(Math.max(0, 1 - r * r)) * (0.207 + 2.003 * r * r - 1.123 * r ** 4);
  const vertices = [];
  const index = [];
  const loops = [...rings.map((r) => [r, 1]), ...rings.slice(0, -1).reverse().map((r) => [r, -1])];
  for (const [r, side] of loops) {
    const slope = r > 0.99 ? -1e3 : (height(Math.min(1, r + 0.01)) - height(Math.max(0, r - 0.01))) / (r < 0.01 ? 1e9 : 0.02);
    const length = Math.hypot(slope, 1);
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      vertices.push(r * Math.cos(a), r * Math.sin(a), side * height(r), (-slope / length) * Math.cos(a), (-slope / length) * Math.sin(a), side / length);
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

function boxMesh() {
  const vertices = [];
  for (let axis = 0; axis < 3; axis++)
    for (const side of [-1, 1]) {
      const corner = (u, v) => {
        const p = [0, 0, 0];
        const n = [0, 0, 0];
        p[axis] = side / 2;
        n[axis] = side;
        p[(axis + 1) % 3] = u / 2;
        p[(axis + 2) % 3] = v / 2;
        return [...p, ...n];
      };
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) vertices.push(...corner(u, v));
    }
  return new Float32Array(vertices);
}

// The boards below the cells: hardware, x, y, z, width, height, depth, kind (0 board, 1 contact, 2 chip).
function boards() {
  const list = [];
  const add = (...box) => list.push(...box);
  add(0, 0, -2.2, 0, 56, 1.6, 64, 0);
  add(0, 0, -1, 0, 43, 1, 51, 2);
  for (let k = 0; k < 13; k++) {
    add(0, -24 + k * 4, -2.2, 33.5, 2, 0.9, 3, 1);
    add(0, -24 + k * 4, -2.2, -33.5, 2, 0.9, 3, 1);
  }
  for (let stick = 0; stick < 4; stick++) {
    const z = (stick - 1.5) * 13;
    add(1, 0, -1, z - 1, 86, 24, 1.1, 0);
    for (let k = 0; k < 26; k++) if (k !== 14) add(1, -40 + k * 3.2, -14.2, z - 1, 2, 3, 0.9, 1);
  }
  add(2, 1, -1.3, 0, 90, 1.4, 38, 0);
  for (let k = 0; k < 11; k++) if (k !== 7) add(2, 47.5, -1.3, -15 + k * 3, 3.4, 0.9, 1.8, 1);
  return new Float32Array(list);
}

const COMMON = `#version 300 es
precision highp float;
uniform mat4 uView;
uniform mat4 uDrop;
uniform mat4 uTier[3];
uniform vec3 uArrived;
uniform float uTime;
uniform vec4 uPointer; // x, y, strength
uniform float uStream; // 0 drop and hardware, 1 bloodline, 2 speed display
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
  int tier = int(aPlace.w);
  // The bottom of the drop drains first.
  float wait = (1.0 - aLayer) * 0.55 + aChance.x * 0.12;
  float t = clamp((uArrived[tier] - wait) / 0.33, 0.0, 1.0);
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
  vec3 to = (uTier[tier] * vec4(aPlace.xyz, 1.0)).xyz;
  float tierSize = length(uTier[tier][0].xyz);

  float flight = sin(t * 3.14159);
  position = mix(from, to, eased);
  position += flight * wild * dropSize * vec3(0.17, 0.12, 0.2);
  position.x += flight * sin(position.y * 0.006 + uTime * 0.6) * dropSize * 0.07;

  // Cells make room for the pointer.
  vec2 off = position.xy - uPointer.xy;
  float near = exp(-dot(off, off) / (dropSize * dropSize * 0.018)) * uPointer.z * (1.0 - eased);
  position.xy += normalize(off + 1e-3) * near * dropSize * 0.09;
  position.z += near * dropSize * 0.1;

  size = mix(uGap * 0.74 * dropSize, 0.5 * tierSize, eased);
  vec3 home = tier == 1 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 rest = normalize(surface + wild * 0.85);
  float turn = uTime * 2.0 + aChance.w * 6.28;
  vec3 tumble = vec3(sin(turn), cos(turn * 0.8), sin(turn * 1.3)) * flight * 1.4;
  facing = normalize(mix(rest, normalize(mat3(uTier[tier]) * home), eased) + tumble + 1e-4);
}
`;

const CELL_VERTEX = `${COMMON}
#define CELL_ID float(gl_InstanceID)
layout(location = 0) in vec3 aVertex;
layout(location = 1) in vec3 aNormal;
${CELL_PLACE}
out vec3 vNormal;
out vec3 vSurface;
out vec3 vAt;
out float vHeat;
out float vDeep;
out float vMoved;
out float vTone;
void main() {
  vec3 position, facing, surface;
  float size, moved;
  placeCell(position, size, facing, moved, surface);
  vHeat = heat();
  size *= 1.0 + vHeat * 0.25;
  vec3 side = normalize(cross(facing, abs(facing.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  mat3 turn = mat3(side, cross(facing, side), facing);
  vNormal = turn * aNormal;
  vSurface = surface;
  vDeep = smoothstep(0.0, 0.07, aDrop.w) * (1.0 - moved);
  vMoved = moved;
  vTone = aChance.y;
  vAt = position + turn * aVertex * size;
  gl_Position = uView * vec4(vAt, 1.0);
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
}
uniform vec3 uEye;
vec3 shade(vec3 base, vec3 normal, vec3 at, float gloss) {
  vec3 eye = normalize(uEye - at);
  vec3 key = normalize(vec3(-0.45, 0.8, 0.6));
  vec3 back = normalize(vec3(0.8, 0.1, -0.35));
  float wrap = max(0.0, (dot(normal, key) + 0.35) / 1.35);
  float shine = pow(max(0.0, dot(normal, normalize(key + eye))), 46.0);
  float edge = pow(1.0 - max(0.0, dot(normal, eye)), 3.0);
  return base * (0.3 + wrap * 1.05)
    + base * max(0.0, dot(normal, back)) * 0.7
    + vec3(1.0, 0.86, 0.8) * shine * gloss
    + vec3(1.0, 0.16, 0.2) * edge * 0.28;
}`;

const CELL_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vSurface;
in vec3 vAt;
in float vHeat;
in float vDeep;
in float vMoved;
in float vTone;
uniform float uStream;
out vec4 color;
${LIGHT}
void main() {
  vec3 normal = normalize(vNormal);
  vec3 dark = mix(vec3(0.32, 0.015, 0.05), vec3(0.5, 0.025, 0.075), vTone);
  vec3 red = mix(vec3(0.66, 0.03, 0.1), vec3(0.88, 0.07, 0.17), vTone);
  vec3 base = mix(dark, red, vMoved);
  // In the drop, cells also follow the light on the whole drop.
  float whole = max(0.0, dot(normalize(vSurface), normalize(vec3(-0.45, 0.8, 0.6))));
  vec3 lit = shade(base, normal, vAt, 0.55);
  lit *= mix(mix(0.72 + whole * 1.0, 0.2, vDeep), 1.0, vMoved * (1.0 - 0.35 * min(uStream, 1.0)));
  vec3 plasma = vec3(1.0, 0.87, 0.62) * (0.8 + 0.3 * max(0.0, dot(normal, normalize(uEye - vAt))));
  color = vec4(mix(lit, plasma, clamp(vHeat * 1.15, 0.0, 1.0)), 1.0) * clearText();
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

const BOARD_VERTEX = `${COMMON}
layout(location = 0) in vec3 aVertex;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aBox;
layout(location = 3) in vec4 aSize;
out vec3 vNormal;
out vec3 vAt;
flat out float vKind;
void main() {
  int tier = int(aBox.x);
  float grown = smoothstep(0.35, 0.75, uArrived[tier]);
  vec4 at = uTier[tier] * vec4(aBox.yzw + aVertex * aSize.xyz * mix(0.6, 1.0, grown), 1.0);
  vNormal = normalize(mat3(uTier[tier]) * aNormal);
  vAt = at.xyz;
  vKind = aSize.w;
  gl_Position = grown > 0.0 ? uView * at : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const BOARD_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vAt;
flat in float vKind;
out vec4 color;
${LIGHT}
void main() {
  vec3 base = vKind > 1.5 ? vec3(0.1, 0.02, 0.035) : vKind > 0.5 ? vec3(0.72, 0.52, 0.33) : vec3(0.3, 0.05, 0.09);
  color = vec4(shade(base, normalize(vNormal), vAt, 0.2), 1.0) * clearText();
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

function start() {
  const canvas = document.createElement('canvas');
  canvas.className = 'scene';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return;

  const cells = buildCells();
  const cellProgram = program(gl, CELL_VERTEX, CELL_FRAGMENT);
  const glowProgram = program(gl, GLOW_VERTEX, GLOW_FRAGMENT);
  const boardProgram = program(gl, BOARD_VERTEX, BOARD_FRAGMENT);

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

  const mesh = cellMesh(innerWidth < 700 ? 8 : 12);
  const cellArray = gl.createVertexArray();
  gl.bindVertexArray(cellArray);
  const meshBuffer = buffer(mesh.vertices);
  attribute(meshBuffer, 0, 3, 6, 0);
  attribute(meshBuffer, 1, 3, 6, 3);
  cellAttributes(1);
  buffer(mesh.index, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);

  const glowArray = gl.createVertexArray();
  gl.bindVertexArray(glowArray);
  cellAttributes(0);

  const boardArray = gl.createVertexArray();
  gl.bindVertexArray(boardArray);
  const boxBuffer = buffer(boxMesh());
  attribute(boxBuffer, 0, 3, 6, 0);
  attribute(boxBuffer, 1, 3, 6, 3);
  const boardList = boards();
  const boardBuffer = buffer(boardList);
  attribute(boardBuffer, 2, 4, 8, 0, 1);
  attribute(boardBuffer, 3, 4, 8, 4, 1);
  gl.bindVertexArray(null);

  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let time = 1;
  let last = 0;
  let tokenAt = -10;
  let frame = 0;
  let paused = false;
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
    pauseButton.classList.toggle('away', (!visible || still()) && document.activeElement !== pauseButton);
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

    const arrived = [];
    const poses = tierRects.flatMap((r, i) => {
      const [x, y] = middle(r);
      // The journey starts when the drop leaves the screen, and ends when the hardware is well in view.
      const startAt = dropRect.top + scrollY - h * 0.12;
      const endAt = r.top + scrollY + r.height / 2 - h * 0.62;
      const p = clamp((scrollY - Math.max(0, startAt)) / Math.max(1, endAt - Math.max(0, startAt)));
      arrived.push(still() ? Number(p > 0.5) : p);
      const units = [78, 98, 108][i];
      const scale = Math.min(r.width / units, r.height / [56, 54, 48][i]);
      const drift = still() ? 0 : Math.sin(time * 0.3 + i) * 0.06;
      return pose(x, y, 0, scale, [0.72, 0.42, 0.7][i] + pointer.tiltY * 0.08, [-0.62, 0.5, -0.45][i] + drift + pointer.tiltX * 0.12);
    });

    const textRects = texts.flatMap((text) => {
      const r = text.getBoundingClientRect();
      return [r.left, h - r.bottom, r.right, h - r.top].map((v) => v * ratio);
    });
    const set = ({ p, uniforms: u }, mode, box = streamRect) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uView, false, view);
      gl.uniformMatrix4fv(u.uDrop ?? null, false, dropPose);
      gl.uniformMatrix4fv(u.uTier ?? null, false, poses);
      gl.uniform3fv(u.uArrived ?? null, arrived);
      gl.uniform1f(u.uTime ?? null, time);
      gl.uniform4f(u.uPointer ?? null, pointer.x - w / 2, h / 2 - pointer.y, still() ? 0 : pointer.strength, 0);
      gl.uniform1f(u.uStream ?? null, mode);
      gl.uniform4f(u.uVessel ?? null, middle(box)[1], w, box.height, 0);
      gl.uniform1f(u.uGap ?? null, cells.gap);
      gl.uniform1f(u.uToken ?? null, time - tokenAt);
      gl.uniform1f(u.uStill ?? null, Number(still()));
      gl.uniform3f(u.uEye ?? null, 0, 0, eye);
      gl.uniform1f(u.uPixels ?? null, ratio);
      gl.uniform4fv(u.uText, textRects);
      gl.uniform1f(u.uSoft, 26 * ratio);
    };

    if (journey) {
      set(boardProgram, 0);
      gl.bindVertexArray(boardArray);
      gl.disable(gl.CULL_FACE);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, boardList.length / 8);
      gl.enable(gl.CULL_FACE);
    }
    // On a tall screen, several groups can be in view together.
    const groups = [];
    if (journey) groups.push([0, CELLS]);
    if (flow) groups.push([2, Math.round(rate * FLOW_TIME), flowRect]);
    if (stream) groups.push([1, STREAM_CELLS, streamRect]);
    gl.bindVertexArray(cellArray);
    for (const [mode, count, box] of groups) {
      set(cellProgram, mode, box);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.index.length, gl.UNSIGNED_SHORT, 0, count);
    }
    gl.bindVertexArray(glowArray);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    for (const [mode, count, box] of groups) {
      set(glowProgram, mode, box);
      gl.drawArrays(gl.POINTS, 0, count);
    }
    gl.disable(gl.BLEND);
    return true;
  }

  function tick(now) {
    frame = 0;
    const step = Math.min(0.05, (now - last) / 1000 || 0);
    // On a slow computer, draw fewer pixels first and then stop the idle motion.
    if (last && now - last < 1000 && now - last > 45) slow++;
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

  const moving = () => !paused && !still();
  const ask = () => {
    if (!lost) frame ||= requestAnimationFrame(tick);
  };

  function setPaused(value) {
    paused = value;
    pauseButton.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
    pauseButton.classList.toggle('paused', paused);
    ask();
  }

  pauseButton.addEventListener('click', () => {
    wantsMotion = paused;
    setPaused(!paused);
  });
  pauseButton.addEventListener('blur', ask);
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
    pauseButton.hidden = true;
    canvas.remove();
    root.classList.remove('has-3d');
    dispatchEvent(new Event('scene'));
  });

  document.body.prepend(canvas);
  root.classList.add('has-3d');
  pauseButton.hidden = false;
  dispatchEvent(new Event('scene'));
  nextToken();
  ask();
}

if (dropBox && streamBox && flowBox && tierBoxes.length === 3) {
  try {
    start();
  } catch (error) {
    // The flat drawing stays on the page.
    console.warn(error);
  }
}
