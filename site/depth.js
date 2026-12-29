// Depth while the page scrolls: things with data-depth move a little faster or slower than the text around them.
// Drops of blood with their own depth float beside the pictures. Nothing moves with reduced motion or after a pause.

import { isPaused, onPause } from './motion.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => still.matches || isPaused();

// Where the drops are, in percent of the part of the page. A large depth is near the viewer.
const FLOAT = {
  '.feature:nth-of-type(1)': [['bead', 96, -4, 3.4, 0.5], ['tear', 35, 88, 1.6, -0.35]],
  '.feature:nth-of-type(2)': [['twin', 37, 4, 2.6, -0.3], ['soft', 103, 82, 8.5, 1.1]],
  '.feature:nth-of-type(3)': [['tear', 98, 6, 2.8, 0.45], ['bead', 38, 86, 1.7, -0.4]],
  '.feature:nth-of-type(4)': [['bead', 36, 8, 2.2, -0.25], ['twin', 99, 80, 3.6, 0.6]],
  '.pulse': [['soft', 92, -3, 9, 1.1], ['tear', 58, 12, 2.4, -0.3]],
};
for (const [place, drops] of Object.entries(FLOAT)) {
  const part = document.querySelector(place);
  for (const [name, x, y, size, depth] of part ? drops : []) {
    const drop = new Image();
    Object.assign(drop, { className: x > 10 && x < 90 ? 'float between' : 'float', src: `img/3d/${name}.webp`, alt: '', decoding: 'async', loading: 'lazy', width: 256, height: 256 });
    drop.dataset.depth = depth;
    drop.style.cssText = `left:${x}%;top:${y}%;width:${size}rem`;
    drop.addEventListener('error', () => drop.remove());
    part.append(drop);
  }
}

// The text of the features moves a little against its picture.
for (const text of document.querySelectorAll('.feature:not(.pulse) > div:first-child')) text.dataset.depth = -0.1;

const things = [...document.querySelectorAll('[data-depth]')].map((element) => ({ element, depth: Number(element.dataset.depth), at: 0, tall: 0, now: 0, near: false }));
let tall = 0, reach = 0, running = 0, last = 0;

function measure() {
  tall = innerHeight;
  reach = Math.min(1, innerWidth / 1000) * 190; // Pixels for a depth of 1 from the middle to the edge of the window
  for (const thing of things) {
    const box = thing.element.getBoundingClientRect();
    thing.at = box.top + scrollY - thing.now + box.height / 2;
    thing.tall = box.height;
  }
  wake();
}

function frame(now) {
  const passed = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
  last = now;
  running = 0;
  const ease = 1 - Math.exp(-passed * 9); // Things follow a little late, as if they were floating.
  let moving = false;
  for (const thing of things) {
    const away = (thing.at - scrollY - tall / 2) / (tall / 2);
    if (Math.abs(away) > 1.6 + thing.tall / tall && !still.matches) continue;
    const goal = still.matches ? 0 : Math.max(-1.6, Math.min(1.6, away)) * thing.depth * reach;
    const rest = goal - thing.now;
    if (Math.abs(rest) < 0.1) continue;
    thing.now += still.matches ? rest : rest * ease;
    thing.element.style.translate = `0 ${thing.now.toFixed(2)}px`;
    moving = true;
  }
  if (moving) running = requestAnimationFrame(frame);
}
function wake() {
  if (running || (calm() && !still.matches)) return;
  last = 0;
  running = requestAnimationFrame(frame);
}

addEventListener('scroll', wake, { passive: true });
addEventListener('resize', measure);
new ResizeObserver(measure).observe(document.body);
still.addEventListener('change', wake);
onPause(wake);
