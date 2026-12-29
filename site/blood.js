// Blood between the pages of BloodApps. A click on the way to another page of ours fills the window with blood, and the
// next page starts in the same color and lets it drain. Back and forward do that too, but only on arrival, because a
// browser gives a page no time to do something before it goes there.
//
// This file is the same on bloodapps.org and bloodrunner.bloodapps.org, so change it in both. It needs liquid.js and the
// lines about blood in the head of the page, which cover it before the first paint. Without them, links are plain links.
//
// history.state remembers for each step of the history: `blood`, if someone came or left through blood here, and `away`,
// if a link to another website was used after that. Then coming back has nothing to do with our pages.

import { liquid } from './liquid.js';

const PAGES = ['https://bloodapps.org/', 'https://bloodrunner.bloodapps.org/'];
const FULL = '#a80a20'; // The color of the full window, also in the head of each page
const FILL = 1500; // Milliseconds
const DRAIN = 2100;
const POINTS = 96;
const root = document.documentElement;
const slow = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => slow.matches || 'calm' in root.dataset;
let canvas, painter;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const note = (more) => history.replaceState({ ...history.state, ...more }, '');

/** The same numbers every time. */
function dice(seed) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** Works out where the blood is while it rises. `part` runs from 0 (empty window) to 1 (full). */
function flood(wide, tall) {
  const next = dice(77);
  const unit = Math.min(190, Math.max(95, wide / 7));
  const line = new Float32Array(POINTS + 1);
  const waves = Math.ceil(wide / 260) + 1;
  const surges = Array.from({ length: waves }, (_, i) => ({
    x: ((i + 0.15 + next() * 0.7) / waves) * wide, wide: unit * (0.9 + next() * 0.9), high: tall * (0.07 + next() * 0.17), phase: next() * 6.28,
  }));
  const height = (x, t) => {
    const s = t / (FILL / 1000);
    const rise = 0.2 * s + 0.8 * s * s * (2.6 - 1.6 * s);
    let y = tall + 70 - rise * (tall + 230);
    for (const g of surges) y -= g.high * Math.exp(-(((x - g.x) / g.wide) ** 2)) * Math.sin(Math.min(Math.PI, s * 3.4)) * (0.75 + 0.35 * Math.sin(t * 5 + g.phase));
    return y + 9 * Math.sin(x / unit * 2.1 + t * 6) + 5 * Math.sin(x / unit * 4.7 - t * 8);
  };

  // Strings of blood that are thrown up. Their front is faster than their end, so they get thin and tear into beads.
  const gravity = tall * 3.6;
  const LINKS = 22;
  const strings = [];
  const throwOne = (x, when, power) => {
    const lean = (next() - 0.5) * wide * 0.16 + (x / wide - 0.5) * 60;
    const thick = unit * (0.05 + next() ** 2 * 0.085) * (0.8 + power * 0.4);
    strings.push({ x, when, lean, thick, speed: tall * (1.5 + power * 1.75), bend: (next() - 0.5) * unit * 0.5, bead: 0.75 + next() * 0.8, seed: next() * 6.28,
      links: Array.from({ length: LINKS }, () => [next() < 0.5 ? next() * 0.35 : 0.7 + next() * 1.3, next() - 0.5, next() - 0.5]) });
  };
  for (const g of surges) {
    const many = 4 + Math.floor(next() * 4);
    for (let i = 0; i < many; i++) throwOne(g.x + (next() - 0.5) * g.wide * 1.9, next() ** 1.3 * 0.75, next());
  }
  const balls = new Float32Array(strings.length * LINKS * 6);

  const at = (part) => {
    const t = part * FILL / 1000;
    for (let i = 0; i <= POINTS; i++) line[i] = height((i / POINTS) * wide, t);
    let count = 0;
    for (const s of strings) {
      const age = t - s.when;
      if (age <= 0) continue;
      const from = height(s.x, s.when) + unit * 0.12;
      for (let i = 0; i < LINKS; i++) {
        const u = i / (LINKS - 1);
        const [large, aside, ahead] = s.links[i];
        const v = s.speed * (0.42 + 0.58 * u + ahead * 0.03);
        const y = from - v * age + (gravity * age * age) / 2;
        const x = s.x + s.lean * age * (0.3 + u) + s.bend * Math.sin(u * 3 + s.seed) * age * 2 + aside * age * age * unit * 0.5;
        const under = (y - height(x, t)) / unit;
        if (under > 0.35) continue;
        // Thick at the foot, thin above, a bead at the tip. Later the string gathers in some beads, and the rest is gone.
        const thin = 1 / (1 + age * 1.5);
        const torn = smooth(0.08, 0.42, age);
        const beads = 1 - torn + torn * large;
        let r = s.thick * ((1 - u) ** 2 * 1.9 + 0.42 * beads) * thin;
        if (i === LINKS - 1) r = s.thick * s.bead;
        r *= 1 - 0.7 * smooth(-0.05, 0.35, under); // What is back in the blood gets lost in it.
        const vy = -v + gravity * age, vx = s.lean;
        const long = Math.hypot(vx, vy) || 1;
        balls.set([x, y, r, 1 + Math.min(0.9, long / tall * 0.35) * (i === LINKS - 1 ? 0.35 : 1), vx / long, vy / long], count++ * 6);
      }
    }
    const flat = smooth(0.8, 0.98, part);
    return { line, balls, count, time: 3 + t * 1.3, unit, soft: unit * 0.2, top: height(wide / 2, t), calm: [tall * 0.75, tall * 1.5, flat], shadow: 1 - flat };
  };
  return at;
}

/** Works out where the blood is while it drains. `part` runs from 0 (full) to 1 (empty window). */
function ebb(wide, tall) {
  const unit = Math.min(190, Math.max(95, wide / 7));
  const line = new Float32Array(Math.round(Math.min(480, wide / 4)) + 1);
  // Blood clings to the window in a few places and runs down later there.
  const LINKS = 18;
  const streaks = [];
  for (let x = unit * (0.2 + Math.random() * 0.5); x < wide; x += unit * (0.45 + Math.random() * 1.1)) {
    streaks.push({ x, thick: unit * (0.028 + Math.random() ** 2 * 0.05), late: 0.1 + Math.random() * 0.36, bend: Math.random() * 6.28, beads: Array.from({ length: LINKS }, () => 0.7 + Math.random() ** 3 * 1.1) });
  }
  // Some drops stay behind and follow alone.
  const drops = Array.from({ length: Math.round(8 + wide / 90) }, () => ({
    x: Math.random() * wide, y: Math.random() ** 0.8 * tall * 0.9, r: unit * (0.035 + Math.random() ** 2 * 0.075), wait: Math.random() * 0.3, pull: 0.7 + Math.random() * 0.8,
  }));
  const balls = new Float32Array((drops.length + streaks.length * LINKS) * 6);

  // It starts slowly, like a drain that opens.
  const fall = (t) => -unit * 0.7 + (tall + unit * 2.2) * (0.16 * t + 0.62 * t * t);
  const waves = (x, t) => 0.09 * unit * Math.sin(x / unit * 1.7 + t * 5) + 0.05 * unit * Math.sin(x / unit * 4.1 - t * 7);

  return (part) => {
    const t = part * DRAIN / 1000;
    const last = line.length - 1;
    for (let i = 0; i <= last; i++) {
      const x = i / last * wide;
      let y = fall(t) + waves(x, t);
      // The blood is pulled up a little where a streak ends in it.
      for (const s of streaks) {
        const away = (x - s.x) / (s.thick * 5);
        if (away > -3 && away < 3) y -= s.thick * 3.2 * Math.exp(-(away ** 2)) * smooth(0, unit, y + unit * 0.5);
      }
      line[i] = y;
    }
    let count = 0;
    for (const s of streaks) {
      const from = fall(Math.max(0, t - s.late)), to = fall(t) + waves(s.x, t);
      if (to < -unit * 0.2) continue;
      for (let i = 0; i < LINKS; i++) {
        const u = i / (LINKS - 1);
        const y = from + (to - from) * u;
        if (y > tall + unit) break;
        // Thin above, thick below, and not quite straight
        const x = s.x + unit * 0.05 * Math.sin(y / unit * 1.3 + s.bend) + unit * 0.02 * Math.sin(y / unit * 3.7 + s.bend * 2);
        const r = s.thick * (i ? (0.42 + 0.7 * u) * s.beads[i] : 0.95);
        const gap = (to - from) / LINKS;
        balls.set([x, y, r, Math.min(3.4, Math.max(1, gap / r * 0.75)), 0, 1], count++ * 6);
      }
    }
    for (const d of drops) {
      // A drop is there as soon as the surface has passed it.
      const level = fall(t) + waves(d.x, t);
      if (level < d.y) continue;
      d.free ??= t;
      const age = Math.max(0, t - d.free - d.wait);
      const y = d.y + tall * d.pull * (0.05 * age + 1.5 * age * age);
      if (y > tall + unit) continue;
      balls.set([d.x, y, d.r * (1 - 0.25 * smooth(0, 1, age)), 1 + Math.min(0.9, age * 1.6), 0, 1], count++ * 6);
    }
    const flat = 1 - smooth(0.02, 0.4, t);
    return { line, balls, count, time: 5 + t * 1.3, unit, soft: unit * 0.1, top: fall(t), calm: [tall * 0.75, tall * 1.5, flat], shadow: 1 - flat };
  };
}

/** Lays a canvas over the window. False if this browser cannot draw the blood. */
function cover() {
  clear();
  canvas = document.createElement('canvas');
  painter = liquid(canvas);
  if (!painter) return canvas = null, false;
  canvas.className = 'flood';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position: fixed; inset: 0; z-index: 99; width: 100%; height: 100%';
  document.body.append(canvas);
  return true;
}

function clear() {
  painter?.end();
  canvas?.remove();
  canvas = painter = null;
}

/** Draws what `make` works out for `time` milliseconds. `done` is not called when something else has started. */
function play(make, time, done) {
  const own = canvas;
  const width = innerWidth, height = innerHeight;
  const at = make(width, height);
  const scale = Math.min(devicePixelRatio || 1, 1.5, 1600 / width);
  let first = -1;
  const draw = (now) => {
    if (canvas !== own) return;
    // The first picture takes longer, because the graphics card gets ready. The clock starts after it.
    if (first <= 0) first = first ? 0 : now;
    const part = first ? Math.min(1, (now - first) / time) : 0;
    painter.draw({ width, height, scale, ...at(part) });
    root.classList.remove('blood-in'); // From here on, the canvas covers the page.
    if (part < 1) requestAnimationFrame(draw);
    else done();
  };
  requestAnimationFrame(draw);
}

function leave(address) {
  if (!cover()) return false;
  const own = canvas; // After coming back, the timers below run on, but this canvas is gone.
  let gone = false;
  const go = () => {
    if (gone || canvas !== own) return;
    gone = true;
    note({ blood: true, away: false });
    location.href = `${address}#blood-in`;
    setTimeout(() => canvas === own && clear(), 8000); // If the next page does not come, this one is needed again.
  };
  play(flood, FILL, () => {
    canvas.style.background = FULL;
    requestAnimationFrame(go); // The full window has to be visible once.
  });
  setTimeout(go, FILL + 800); // Also when the browser draws nothing
  return true;
}

async function arrive() {
  // The blood uncovers a finished page, but nobody waits long for it.
  const loaded = document.readyState === 'complete' || new Promise((done) => addEventListener('load', done, { once: true }));
  await Promise.race([Promise.all([loaded, document.fonts.ready]), wait(900)]);
  // On a slow connection the red cover has already left. Then nobody wants to see red again.
  if (getComputedStyle(root, '::after').visibility === 'hidden') return root.classList.remove('blood-in');
  if (cover()) {
    canvas.style.pointerEvents = 'none';
    return play(ebb, DRAIN, clear);
  }
  root.classList.add('fades'); // Then the red cover just fades.
  await wait(400);
  root.classList.remove('fades', 'blood-in');
}

document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[href]');
  if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (link.target === '_blank' || !link.protocol.startsWith('http')) return;
  if (link.origin === location.origin && link.pathname === location.pathname) return;
  if (!PAGES.includes(link.href) || still() || !leave(link.href)) return note({ away: true });
  event.preventDefault();
});

// Loads the next page as soon as someone is about to go there.
for (const link of document.querySelectorAll('a[href]')) {
  if (!PAGES.includes(link.href) || link.origin === location.origin) continue;
  const prepare = () => {
    if (document.querySelector('link[rel=prefetch]')) return;
    const early = document.createElement('link');
    early.rel = 'prefetch';
    early.href = link.href;
    document.head.append(early);
  };
  link.addEventListener('pointerenter', prepare);
  link.addEventListener('focus', prepare);
}

// Browsers keep a page as it was left and show it again on back and forward. So it is covered while it goes.
addEventListener('pagehide', () => {
  const { blood, away } = history.state ?? {};
  if (blood && !away && !still()) root.classList.add('blood-in');
});
addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  clear();
  if (history.state?.away) note({ away: false });
  if (!root.classList.contains('blood-in')) return;
  // Starts the time of the cover again. It may have run on while the page was away.
  root.classList.remove('blood-in');
  void root.offsetWidth;
  root.classList.add('blood-in');
  arrive();
});

if (root.classList.contains('blood-in')) arrive();
