// The liquid blood in the lower part of the page: the surface where the plasma ends, and the blood in the tube that shows
// how much of the rewrite is done. liquid.js draws both. Without WebGL2 the drawn surface and the plain tube stay.

import { liquid } from './liquid.js';
import { isPaused, moves, onPause } from './motion.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const calm = () => still.matches || isPaused();
const pools = [];
let sharp = 2; // Most canvas pixels for each CSS pixel
let flowed = 4; // How long the blood has been flowing, in seconds of an even flow
let running = 0;
let last = 0;
let slow = 0;

/** Puts a canvas into the page. part has measure(), move(seconds) and picture(), which returns what liquid.js draws. The class liquid on around says that it works. */
function show(parent, name, part, around = parent) {
  const canvas = document.createElement('canvas');
  canvas.className = name;
  canvas.setAttribute('aria-hidden', 'true');
  let painter = liquid(canvas);
  if (!painter) return;
  parent.prepend(canvas);
  around.classList.add('liquid');
  const pool = {
    ...part,
    canvas,
    seen: false,
    draw() {
      if (painter) painter.draw({ time: flowed * 0.35, ...part.picture(), scale: Math.min(devicePixelRatio || 1, sharp) });
    },
  };
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    painter = null;
    around.classList.remove('liquid');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    painter = liquid(canvas);
    around.classList.toggle('liquid', Boolean(painter));
    pool.draw();
  });
  pools.push(pool);
  new ResizeObserver(() => { part.measure(canvas); pool.draw(); }).observe(around);
  new IntersectionObserver(([entry]) => {
    pool.seen = entry.isIntersecting;
    moves(canvas, pool.seen);
    if (pool.seen) {
      pool.draw();
      wake();
    }
  }).observe(canvas);
}

function frame(now) {
  const real = last ? (now - last) / 1000 : 0.016;
  const passed = Math.min(0.05, real);
  last = now;
  running = 0;
  if (calm() || document.hidden) return;
  // The blood comes in gentle beats, as on bloodapps.org.
  flowed += passed * (0.72 + 0.75 * Math.exp(-(((flowed % 1.25) - 0.25) ** 2) / 0.03));
  let seen = false;
  for (const pool of pools) {
    if (!pool.seen) continue;
    seen = true;
    pool.move(passed);
    pool.draw();
  }
  slow = Math.max(0, slow + (real > 0.045 ? Math.min(real, 1) : -2 * real));
  if (slow > 1.5 && sharp > 1) [slow, sharp] = [0, 1]; // Fewer pixels for a slow computer. scene.js pauses the page if that is not enough.
  if (seen) running = requestAnimationFrame(frame);
}
function wake() {
  if (running || calm()) return;
  last = 0;
  running = requestAnimationFrame(frame);
}

/* ---------- The surface ---------- */

const POINTS = 48;
const ABOVE = 150; // How far the canvas reaches over the surface, for the drops
const DROPS = 48;
const below = document.querySelector('.cells');
const high = new Float32Array(POINTS + 1);
const fast = new Float32Array(POINTS + 1);
const level = new Float32Array(POINTS + 1); // The far edge of the surface, which is seen slightly from above
const near = new Float32Array(POINTS + 1); // Its front edge
const splash = new Float32Array(DROPS * 6);
let drops = [];
let wide = 0, deep = 0, band = 0;

function throwDrop(x, power) {
  if (drops.length >= DROPS) drops.shift();
  drops.push({ x, y: ABOVE - 8, vx: (Math.random() - 0.5) * 150, vy: -(140 + power * (0.5 + Math.random())), r: 3.5 + Math.random() ** 2 * 10 });
}
const push = (x, force) => { fast[clamp(Math.round((x / wide) * POINTS), 0, POINTS)] += force; };
/** Writes one ball for liquid.js. It is longer in the direction in which it flies. */
function ball(list, i, x, y, r, vx, vy) {
  const speed = Math.hypot(vx, vy) || 1;
  list.set([x, y, r, 1 + Math.min(0.5, speed / 1500), vx / speed, vy / speed], i * 6);
}

const shore = document.createElement('div'); // It has a place of its own, because .cells must stay below the live scene.
shore.className = 'shore';
below.querySelector('.surface').after(shore);
show(shore, 'pool', {
  measure(canvas) {
    wide = below.clientWidth;
    deep = clamp(wide * 0.26, 220, 420);
    band = clamp(wide * 0.035, 26, 58);
    Object.assign(canvas.style, { top: `${-ABOVE}px`, height: `${deep + ABOVE}px` });
  },
  move(passed) {
    for (let part = 0; part < 4; part++) {
      const dt = passed / 4;
      for (let i = 0; i <= POINTS; i++) {
        const pull = (high[Math.max(0, i - 1)] + high[Math.min(POINTS, i + 1)]) / 2 - high[i];
        fast[i] += (pull * 420 - high[i] * 9 - fast[i] * 1.3) * dt;
      }
      for (let i = 0; i <= POINTS; i++) high[i] = clamp(high[i] + fast[i] * dt, -18, 18);
    }
    drops = drops.filter((d) => {
      d.vy += 1100 * passed;
      d.x += d.vx * passed;
      d.y += d.vy * passed;
      if (d.y < ABOVE + 14 || d.vy < 0) return true;
      push(d.x, d.r * 6);
      return false;
    });
  },
  picture() {
    for (let i = 0; i <= POINTS; i++) {
      const x = (i / POINTS) * wide;
      level[i] = ABOVE - 15 + high[i] * 0.45 + 1.6 * Math.sin(x * 0.012 + flowed * 0.9);
      near[i] = ABOVE - 15 + band + high[i] + 4 * Math.sin(x * 0.007 + flowed * 1.1) + 2 * Math.sin(x * 0.017 - flowed * 1.6);
    }
    drops.forEach((d, i) => ball(splash, i, d.x, d.y, d.r, d.vx, d.vy));
    // Down to the red of the page (--blood)
    return {
      width: wide, height: deep + ABOVE, line: level, front: near, balls: splash, count: drops.length,
      unit: clamp(wide / 7, 90, 190), soft: 20, top: ABOVE - 15, plain: [0.8157, 0.0667, 0.1686], calm: [deep * 0.3, deep * 0.97, 0],
    };
  },
}, below);

/* ---------- The tube of the rewrite ---------- */

const tube = document.querySelector('.tube');
const share = tube.getAttribute('aria-valuenow') / tube.getAttribute('aria-valuemax');
const STEP = 4; // Pixels between two points of the line
const beads = Array.from({ length: 7 }, (_, i) => ({ after: 0.1 + i * 0.09, size: 0.2 - i * 0.017, x: 0, v: 0 }));
const spots = new Float32Array(beads.length * 6);
let size = { width: 0, height: 0 };
let line = new Float32Array(2);
let goal = 0; // Where the front of the blood comes to rest
let front = 0, speed = 0, lean = 0, turn = 0;
let begun = false, since = 0;

show(tube, 'inside', {
  measure(canvas) {
    size = { width: canvas.clientWidth, height: canvas.clientHeight };
    line = new Float32Array(Math.max(2, Math.ceil(size.width / STEP) + 1));
    goal = share && Math.max(size.height * 0.7, share * size.width);
    if (!begun && !calm()) return;
    front = goal;
    for (const bead of beads) bead.x = goal;
  },
  move(passed) {
    if (!begun) return;
    since += passed;
    for (let part = 0; part < 4; part++) {
      const dt = passed / 4;
      // The front is on a soft spring, and the surface leans against the push.
      const force = (goal - front) * 14 - speed * 3.4;
      speed += force * dt;
      front = Math.max(0, front + speed * dt);
      turn += (-(lean - clamp(force * 0.00012, -0.16, 0.16)) * 60 - turn * 2.2) * dt;
      lean = clamp(lean + turn * dt, -0.3, 0.3);
      // Some drops run ahead and are pulled back.
      for (const bead of beads) {
        if (since < bead.after) continue;
        bead.v += ((front - size.height * 0.7 - bead.x) * 5 - bead.v * 1.7) * dt;
        bead.x += bead.v * dt;
      }
    }
  },
  picture() {
    const { width, height } = size;
    const top = height * 0.24, round = Math.min(height * 0.5, front * 0.6 + 1);
    for (let i = 0; i < line.length; i++) {
      const x = i * STEP;
      const over = clamp((x - (front - round)) / round, 0, 1);
      const wave = height * (0.045 * Math.sin(x * 0.05 - flowed * 2.6) + 0.025 * Math.sin(x * 0.11 + flowed * 3.7)) + lean * clamp(x - front / 2, -height, height);
      const surface = Math.max(height * 0.08, top + wave);
      line[i] = x > front ? height + 30 : surface + (height - surface) * (1 - Math.sqrt(1 - over * over));
    }
    let count = 0;
    for (const bead of beads) {
      const r = height * bead.size;
      if (bead.x < front - round * 0.4 || bead.x + r > width) continue; // Inside the blood
      ball(spots, count++, bead.x, height - r * 0.9, r, bead.v, 0);
    }
    return { width, height, line, balls: spots, count, unit: height, soft: height * 0.12, top, shadow: 0 };
  },
});

// The blood runs in when the tube is in view for the first time.
new IntersectionObserver(([entry], self) => {
  if (!entry.isIntersecting) return;
  self.disconnect();
  begun = true;
  if (calm()) {
    front = goal;
    for (const pool of pools) pool.draw();
    return;
  }
  speed = goal * 2.5 + size.width * 0.35;
  for (const [i, bead] of beads.entries()) bead.v = size.width * (0.5 + 0.34 * i);
  wake();
}, { threshold: 1 }).observe(tube);

/* ---------- What moves the blood ---------- */

const has = (name) => pools.find((pool) => pool.canvas.className === name && pool.seen);

addEventListener('pointermove', (event) => {
  if (calm()) return;
  const across = clamp(event.movementX || 0, -30, 30), up = clamp(event.movementY || 0, -30, 30);
  const pool = has('pool');
  if (pool) {
    const y = event.clientY - pool.canvas.getBoundingClientRect().top - ABOVE;
    if (Math.abs(y) < 80) {
      push(event.clientX, clamp(up * 4 + Math.abs(across) * 2, -60, 60));
      const force = Math.abs(across) + Math.abs(up);
      if (force > 7 && Math.random() < 0.5) throwDrop(event.clientX + (Math.random() - 0.5) * 30, force * 8);
    }
  }
  if (tube.contains(event.target)) {
    speed += across * 6;
    turn += across * 0.03;
  }
  wake();
}, { passive: true });

let scrolled = scrollY;
addEventListener('scroll', () => {
  const by = clamp(scrollY - scrolled, -80, 80);
  scrolled = scrollY;
  if (calm()) return;
  if (has('pool')) {
    for (let i = 0; i <= POINTS; i++) fast[i] += by * 0.4 * Math.sin(i * 0.32 + scrollY * 0.004);
    if (Math.abs(by) > 28 && Math.random() < 0.35) throwDrop(Math.random() * wide, Math.abs(by) * 3);
  }
  if (begun && has('inside')) turn += by * 0.012;
}, { passive: true });

onPause(wake);
document.addEventListener('visibilitychange', wake);
still.addEventListener('change', () => {
  if (still.matches) {
    high.fill(0);
    drops = [];
    [front, speed, lean, turn] = [goal, 0, 0, 0];
    for (const bead of beads) bead.x = goal * 0.5;
    for (const pool of pools) pool.draw();
  }
  wake();
});
