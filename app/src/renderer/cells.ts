import { h } from './dom.js';

// Blood cells in 3D for loading bars. The model needs the graphics card, so there is no WebGL here: small pictures of
// a turning cell are calculated once on the CPU, and then only copied into 2D canvases that stay in normal memory.

type Vec = [number, number, number];

const FRAMES = 24; // Pictures for one turn
const AXES = 2; // Two ways to tumble
const TONES = 3; // Far, near, glowing
const FAR = 0;
const NEAR = 1;
const GLOW = 2;
const FPS = 24;
const FPS_BUSY = 12; // While the engine works
const LIGHT = unit([-0.45, 0.8, 0.6]);
const BACK = unit([0.8, 0.1, -0.35]);
const HALF = unit([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
const BASE: Vec[] = [[0.42, 0.02, 0.065], [0.86, 0.06, 0.16], [1, 0.87, 0.62]];

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function unit(v: Vec): Vec {
  const n = Math.hypot(...v) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

// Always the same numbers, so a bar that is built again looks the same.
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Half the thickness of a red blood cell with radius 1 (profile after Evans and Fung, 1972).
const thick = (r: number) => (r >= 1 ? 0 : 0.62 * Math.sqrt(1 - r * r) * (0.207 + 2.003 * r * r - 1.123 * r ** 4));

// The way a cell faces in a picture. Half a turn is enough, because both sides look the same.
function facing(axis: number, frame: number): Vec {
  const a = (frame / FRAMES) * Math.PI;
  return axis ? unit([Math.cos(a), 0.45, Math.sin(a)]) : unit([0.35, Math.cos(a), Math.sin(a)]);
}

// Looks along z at a point of the cell and returns the direction of its surface there, or null next to the cell.
export function surface(n: Vec, x: number, y: number): Vec | null {
  if (x * x + y * y > 1) return null;
  const inside = (z: number) => {
    const s = x * n[0] + y * n[1] + z * n[2];
    return Math.abs(s) < thick(Math.sqrt(Math.max(0, x * x + y * y + z * z - s * s)));
  };
  const step = 0.07;
  let z = 1;
  while (z > -1 && !inside(z)) z -= step;
  if (z <= -1) return null;
  let [low, high] = [z, z + step];
  for (let i = 0; i < 4; i++) {
    const mid = (low + high) / 2;
    if (inside(mid)) low = mid;
    else high = mid;
  }
  const p: Vec = [x, y, low];
  const s = dot(p, n);
  const r = Math.sqrt(Math.max(1e-6, dot(p, p) - s * s));
  const slope = r > 0.97 ? -30 : (thick(r + 0.01) - thick(Math.max(0, r - 0.01))) / 0.02;
  const side = s < 0 ? -1 : 1;
  return unit([0, 1, 2].map((i) => side * n[i] - (slope * (p[i] - s * n[i])) / r) as Vec);
}

function shade(tone: number, normal: Vec): Vec {
  const base = BASE[tone];
  if (tone === GLOW) return base.map((c) => c * (0.72 + 0.36 * Math.max(0, normal[2]))) as Vec;
  const wrap = Math.max(0, (dot(normal, LIGHT) + 0.35) / 1.35);
  const back = Math.max(0, dot(normal, BACK));
  const shine = Math.max(0, dot(normal, HALF)) ** 46 * (tone === NEAR ? 0.6 : 0.25);
  const edge = (1 - Math.max(0, normal[2])) ** 3 * 0.24;
  const add: Vec = [shine + edge, 0.86 * shine + 0.16 * edge, 0.8 * shine + 0.2 * edge];
  return base.map((c, i) => c * (0.3 + wrap * 1.05 + back * 0.7) + add[i]) as Vec;
}

// Every picture in every tone as pixels: one row per axis and tone, one column per frame.
export function cellPixels(size: number): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } {
  const width = size * FRAMES;
  const height = size * AXES * TONES;
  const data = new Uint8ClampedArray(width * height * 4);
  const radius = size / 2 - 0.5;
  for (let axis = 0; axis < AXES; axis++) for (let frame = 0; frame < FRAMES; frame++) {
    const n = facing(axis, frame);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const hits: Vec[] = [];
      for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const hit = surface(n, (x + a - size / 2) / radius, (size / 2 - y - b) / radius);
        if (hit) hits.push(hit);
      }
      if (!hits.length) continue;
      for (let tone = 0; tone < TONES; tone++) {
        const at = (((axis * TONES + tone) * size + y) * width + frame * size + x) * 4;
        const colors = hits.map((hit) => shade(tone, hit));
        for (let i = 0; i < 3; i++) data[at + i] = (255 * colors.reduce((sum, c) => sum + c[i], 0)) / hits.length;
        data[at + 3] = (255 * hits.length) / 4;
      }
    }
  }
  return { width, height, data };
}

interface Sheet {
  size: number;
  image: HTMLCanvasElement;
}
const sheets = new Map<number, Sheet>();

function paper(w: number, hgt: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(hgt));
  // This option keeps the canvas in normal memory and draws on the CPU.
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function sheet(radius: number): Sheet {
  const size = clamp(Math.ceil(radius) * 2 + 2, 6, 40);
  let made = sheets.get(size);
  if (!made) {
    const { width, height, data } = cellPixels(size);
    const [image, g] = paper(width, height);
    g.putImageData(new ImageData(data, width, height), 0, 0);
    made = { size, image };
    sheets.set(size, made);
  }
  return made;
}

function stamp(g: CanvasRenderingContext2D, s: Sheet, axis: number, turn: number, tone: number, x: number, y: number, radius: number): void {
  const frame = Math.floor((turn - Math.floor(turn)) * FRAMES) % FRAMES;
  const d = radius * 2 + 1;
  g.drawImage(s.image, frame * s.size, (axis * TONES + tone) * s.size, s.size, s.size, x - d / 2, y - d / 2, d, d);
}

// One clock for all moving pictures. It only runs while one of them is on the screen and has something to move.
interface Moving {
  el: Element;
  moves: () => boolean;
  draw: (step: number) => void; // Seconds since the last picture, 0 to jump to the current state
}
const less = window.matchMedia('(prefers-reduced-motion: reduce)');
const known = new WeakMap<Element, Moving>();
const visible = new Set<Moving>();
let working: () => boolean = () => false;
let queued = false;
let before = 0;

// The app says here when the engine works, so that the cells slow down.
export function cellsYieldTo(busy: () => boolean): void {
  working = busy;
}

function wake(): void {
  if (queued || less.matches || ![...visible].some((m) => m.moves())) return;
  queued = true;
  window.setTimeout(() => requestAnimationFrame((now) => {
    queued = false;
    const step = Math.min(0.2, (now - before) / 1000);
    before = now;
    for (const m of visible) if (m.moves()) m.draw(step);
    wake();
  }), working() ? 1000 / FPS_BUSY : 1000 / FPS - 6);
}

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const m = known.get(e.target);
    if (!m) continue;
    if (!e.isIntersecting) visible.delete(m);
    else if (!visible.has(m)) {
      visible.add(m);
      m.draw(0); // It may have changed while nobody saw it.
    }
  }
  wake();
});
const sized = new ResizeObserver((entries) => {
  for (const e of entries) known.get(e.target)?.draw(0);
});
less.addEventListener('change', () => {
  for (const m of visible) m.draw(0);
  wake();
});

function join(m: Moving): void {
  known.set(m.el, m);
  seen.observe(m.el);
  sized.observe(m.el);
}

function fit(canvas: HTMLCanvasElement, el: Element): { w: number; hgt: number; ratio: number } | null {
  const [w, hgt] = [el.clientWidth, el.clientHeight];
  if (!w || !hgt) return null;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const [cw, ch] = [Math.round(w * ratio), Math.round(hgt * ratio)];
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  return { w: cw, hgt: ch, ratio };
}

export interface Vessel {
  el: HTMLElement;
  /** Progress from 0 to 1, or null while nobody knows how long it takes. */
  set: (progress: number | null, moving?: boolean) => void;
}

interface Cell {
  x: number;
  angle: number;
  out: number;
  speed: number;
  turn: number;
  spin: number;
  axis: number;
  glow: boolean;
}

// A blood vessel as a loading bar. The blood reaches as far as the progress.
// `still` is for the hardware check: it only draws when the progress changes.
export function vessel(label: string, opts: { cls?: string; still?: boolean } = {}): Vessel {
  const [canvas, g] = paper(1, 1);
  const el = h('span', { class: `vessel ${opts.cls ?? ''}`, role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100 }, canvas);
  let goal: number | null = 0;
  let shown = 0;
  let flows = false;
  let fresh = true;
  let time = 0;
  let cells: Cell[] = [];
  let made = '';

  const fill = (w: number, hgt: number) => {
    const key = `${w}|${hgt}`;
    if (made === key) return;
    made = key;
    const roll = dice(11);
    const count = Math.round((w / hgt) * 8);
    cells = Array.from({ length: count }, (_, i) => {
      const out = Math.sqrt(roll());
      return { x: (i + roll()) / count, angle: roll() * Math.PI * 2, out, speed: 1.35 - 0.75 * out * out + 0.2 * roll(), turn: roll(), spin: (0.12 + 0.3 * roll()) * (roll() < 0.5 ? -1 : 1), axis: roll() < 0.5 ? 0 : 1, glow: roll() < 0.07 };
    }).sort((a, b) => Math.cos(a.angle) * a.out - Math.cos(b.angle) * b.out);
  };

  const draw = (step: number) => {
    const box = fit(canvas, el);
    if (!box) return;
    const { w, hgt } = box;
    fill(w, hgt);
    if (flows) time += step;
    if (goal !== null) shown = !step || Math.abs(goal - shown) < 0.0005 ? goal : shown + (goal - shown) * Math.min(1, step * 7);
    g.clearRect(0, 0, w, hgt);
    // An unknown time shows as a wave of blood that runs through the vessel.
    const wave = w * 0.34 + hgt;
    const from = goal === null ? (flows && !less.matches ? ((time / 1.9) % 1) * (w + wave) - wave : 0) : 0;
    const to = goal === null ? from + wave : shown * w;
    if (to <= 0.5) return;
    g.save();
    g.beginPath();
    g.roundRect(from, 0, to - from, hgt, hgt / 2);
    g.clip();
    const plasma = g.createLinearGradient(0, 0, 0, hgt);
    plasma.addColorStop(0, '#5c0716');
    plasma.addColorStop(0.45, '#a50f27');
    plasma.addColorStop(1, '#43040f');
    g.fillStyle = plasma;
    g.fillRect(from, 0, to - from, hgt);
    const radius = hgt * 0.27;
    const s = sheet(radius);
    const span = w + hgt * 2;
    for (const c of cells) {
      const x = ((c.x * span + time * c.speed * hgt * 1.5) % span) - hgt;
      if (x < from - radius || x > to + radius) continue;
      const depth = Math.cos(c.angle) * c.out;
      const y = hgt / 2 + Math.sin(c.angle) * c.out * hgt * 0.34;
      stamp(g, s, c.axis, c.turn + time * c.spin, c.glow ? GLOW : depth < -0.15 ? FAR : NEAR, x, y, radius * (1 + depth * 0.16));
    }
    const glass = g.createLinearGradient(0, 0, 0, hgt);
    glass.addColorStop(0, 'rgba(255,255,255,0.05)');
    glass.addColorStop(0.2, 'rgba(255,255,255,0.3)');
    glass.addColorStop(0.36, 'rgba(255,255,255,0)');
    glass.addColorStop(0.7, 'rgba(20,0,4,0)');
    glass.addColorStop(1, 'rgba(20,0,4,0.5)');
    g.fillStyle = glass;
    g.fillRect(from, 0, to - from, hgt);
    g.restore();
  };

  const me: Moving = { el, moves: () => flows && !opts.still, draw };
  join(me);
  return {
    el,
    set: (progress, moving = true) => {
      const next = progress === null ? null : clamp(progress || 0);
      const same = next === goal && moving === flows;
      if (same && !fresh) return;
      goal = next;
      flows = moving;
      if (next === null) shown = 0;
      if (next === null) el.removeAttribute('aria-valuenow');
      else el.setAttribute('aria-valuenow', String(Math.floor(next * 100)));
      // Without a running clock, the bar goes to its new place at once.
      if (fresh || (visible.has(me) && (!me.moves() || less.matches))) draw(0);
      fresh = false;
      wake();
    },
  };
}

// The drop of the logo, turned around its bent axis. y runs from 0 (tip) to 1 (bottom).
const OUTLINE = (() => {
  const steps = 120;
  const sides = [new Float32Array(steps + 1).fill(NaN), new Float32Array(steps + 1).fill(NaN)];
  const put = (side: number, x: number, y: number) => {
    const i = Math.round(((y - 10) / 42.5) * steps);
    if (i >= 0 && i <= steps) sides[side][i] = x;
  };
  const curve = (side: number, p: number[]) => {
    for (let k = 0; k <= 800; k++) {
      const t = k / 800;
      const u = 1 - t;
      const at = (a: number) => u * u * u * p[a] + 3 * u * u * t * p[a + 2] + 3 * u * t * t * p[a + 4] + t * t * t * p[a + 6];
      put(side, at(0), at(1));
    }
  };
  curve(1, [46, 10, 49, 20, 53, 28, 53, 36.5]);
  curve(0, [22, 37.5, 22, 27, 38, 21, 46, 10]);
  for (let k = 0; k <= 800; k++) {
    const a = (k / 800) * Math.PI;
    put(Math.cos(a) > 0 ? 1 : 0, 37.5 + 15.5 * Math.cos(a), 37 + 15.5 * Math.sin(a));
  }
  for (const side of sides) for (let i = 1; i <= steps; i++) if (Number.isNaN(side[i])) side[i] = side[i - 1];
  return (y: number) => {
    const i = Math.round(clamp(y) * steps);
    return { middle: ((sides[0][i] + sides[1][i]) / 2 - 37.5) / 42.5, radius: Math.max(0, (sides[1][i] - sides[0][i]) / 2 / 42.5) };
  };
})();

const DROP_CELLS = 1100;
const FALL = 0.55; // Seconds until a new cell has landed

interface Drop {
  x: number;
  y: number;
  z: number;
  turn: number;
  axis: number;
  tone: number;
}

// Cells for the whole drop, from the bottom to the tip.
export function dropCells(count = DROP_CELLS): Drop[] {
  const roll = dice(7);
  const list: Drop[] = [];
  let gap = 0.06;
  while (list.length < count) {
    for (let tries = 0; tries < count * 14 && list.length < count; tries++) {
      const y = roll();
      const { middle, radius } = OUTLINE(y);
      const x = (roll() - 0.5) * 0.74;
      const z = (roll() - 0.5) * 0.74;
      if (Math.hypot(x, z) > radius - 0.03 || y > 0.985) continue;
      if (list.some((o) => (o.x - x - middle) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 < gap * gap)) continue;
      list.push({ x: x + middle, y, z, turn: roll(), axis: roll() < 0.5 ? 0 : 1, tone: roll() < 0.03 ? GLOW : z < 0.02 ? FAR : NEAR });
    }
    gap *= 0.9;
  }
  return list.sort((a, b) => b.y - a.y);
}

// The drop that fills with cells while something is made. Cells that have landed are kept as one picture.
export function bloodDrop(label: string): Vessel {
  const [canvas, g] = paper(1, 1);
  const [rest, r] = paper(1, 1);
  const el = h('span', { class: 'blood-drop', role: 'progressbar', 'aria-label': label, 'aria-valuenow': 0, 'aria-valuemin': 0, 'aria-valuemax': 100 }, canvas);
  const cells = dropCells();
  let goal = 0;
  let landed = 0; // Cells in the resting picture
  let falling: { cell: Drop; at: number }[] = [];
  let time = 0;
  let owed = 0;
  let resting = '';

  const spot = (c: Drop, w: number, hgt: number): [number, number] => [w / 2 + (c.x + 0.02) * hgt * 0.94, hgt * (0.03 + c.y * 0.94)];
  const size = (hgt: number, c: Drop) => hgt * 0.037 * (1 + c.z * 0.35);

  const settle = (w: number, hgt: number) => {
    const key = `${w}|${hgt}|${landed}`;
    if (resting === key) return;
    resting = key;
    rest.width = w;
    rest.height = hgt;
    const s = sheet(hgt * 0.037);
    // From the back to the front
    for (const c of cells.slice(0, landed).sort((a, b) => a.z - b.z)) stamp(r, s, c.axis, c.turn, c.tone, ...spot(c, w, hgt), size(hgt, c));
    // Light on the drop as a whole, only where something is painted
    const light = r.createRadialGradient(w * 0.36, hgt * 0.56, hgt * 0.06, w * 0.46, hgt * 0.62, hgt * 0.46);
    light.addColorStop(0, 'rgba(30, 0, 6, 0)');
    light.addColorStop(0.45, 'rgba(30, 0, 6, 0.12)');
    light.addColorStop(1, 'rgba(30, 0, 6, 0.78)');
    r.globalCompositeOperation = 'source-atop';
    r.fillStyle = light;
    r.fillRect(0, 0, w, hgt);
    // The empty drop behind the cells shows how much is missing.
    r.beginPath();
    for (let i = 0; i <= 240; i++) {
      const y = i <= 120 ? i / 120 : (240 - i) / 120;
      const { middle, radius } = OUTLINE(y);
      r.lineTo(w / 2 + (middle + (i <= 120 ? radius : -radius) + 0.02) * hgt * 0.94, hgt * (0.03 + y * 0.94));
    }
    r.fillStyle = 'rgba(224, 30, 55, 0.12)';
    r.globalCompositeOperation = 'destination-over';
    r.fill();
    r.globalCompositeOperation = 'source-over';
  };

  const draw = (step: number) => {
    const box = fit(canvas, el);
    if (!box) return;
    const { w, hgt } = box;
    const want = Math.round(goal * cells.length);
    time += step;
    if (!step || want < landed + falling.length) {
      landed = want;
      falling = [];
      owed = 0;
    } else {
      // Spread the new cells over a second, so that they rain in instead of jumping in.
      const open = want - landed - falling.length;
      if (open > 0) {
        owed += Math.max(open, 6) * step;
        const each = step / owed;
        // The starting times are spread too, or the cells would fall in rows.
        for (let i = 1; owed >= 1 && landed + falling.length < want; owed--, i++) falling.push({ cell: cells[landed + falling.length], at: Math.min(time, time - step + i * each) });
      } else owed = 0;
      while (falling.length && time - falling[0].at >= FALL) {
        falling.shift();
        landed++;
      }
    }
    settle(w, hgt);
    g.clearRect(0, 0, w, hgt);
    g.drawImage(rest, 0, 0);
    const s = sheet(hgt * 0.037);
    for (const f of falling) {
      const k = clamp((time - f.at) / FALL);
      const [x, y] = spot(f.cell, w, hgt);
      const tipX = w / 2 + (OUTLINE(0.05).middle + 0.02) * hgt * 0.94;
      const tipY = hgt * 0.04;
      stamp(g, s, f.cell.axis, f.cell.turn + (1 - k) * 0.9, f.cell.tone, tipX + (x - tipX) * k, tipY + (y - tipY) * k * k, size(hgt, f.cell));
    }
  };

  const me: Moving = { el, moves: () => falling.length > 0 || landed !== Math.round(goal * cells.length), draw };
  join(me);
  return {
    el,
    set: (progress) => {
      const next = clamp(progress || 0);
      if (next === goal) return;
      goal = next;
      el.setAttribute('aria-valuenow', String(Math.floor(goal * 100)));
      if (less.matches && visible.has(me)) draw(0);
      wake();
    },
  };
}
