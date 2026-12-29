const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// A stand-in for the few things of the window that the cells use. The tests run its clock by hand.
const timers = [];
const observers = {};
const less = { matches: false, addEventListener: (_, run) => (less.change = run) };
let pictures = 0;
const brush = new Proxy({}, { get: (_, key) => (key === 'drawImage' ? () => pictures++ : /Gradient$/.test(String(key)) ? () => ({ addColorStop: () => {} }) : () => {}), set: () => true });

class Element {
  constructor() {
    this.attributes = {};
    this.style = { setProperty: () => {} };
    this.clientWidth = 200;
    this.clientHeight = 14;
  }
  setAttribute(key, value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
  appendChild() {}
  getContext(kind, options) {
    assert.equal(kind, '2d');
    assert.equal(options.willReadFrequently, true);
    return brush;
  }
}
const observer = (name) => class {
  constructor(tell) { observers[name] = tell; }
  observe() {}
};

globalThis.window = { blood: { platform: 'linux' }, devicePixelRatio: 1, matchMedia: () => less, setTimeout: (run, ms) => timers.push({ run, ms }) };
globalThis.document = { createElement: () => new Element(), createTextNode: () => ({}) };
globalThis.requestAnimationFrame = (run) => run((now += 50));
globalThis.IntersectionObserver = observer('seen');
globalThis.ResizeObserver = observer('sized');
globalThis.ImageData = class {};
let now = 0;

const cells = import(pathToFileURL(path.join(__dirname, '..', 'ui', 'js', 'cells.js')).href);
const show = (el, isIntersecting = true) => observers.seen([{ target: el, isIntersecting }]);

/** Runs the clock once. Returns the wait in milliseconds, or null if it stands still. */
function tick() {
  assert.ok(timers.length <= 1, 'there is one clock');
  const timer = timers.shift();
  timer?.run();
  return timer?.ms ?? null;
}

test('a cell is a flat disc with a dent', async () => {
  const { surface } = await cells;
  const front = [0, 0, 1];
  assert.deepEqual(surface(front, 0, 0).map(Math.round), [0, 0, 1]);
  assert.ok(surface(front, 0.35, 0)[0] < -0.1, 'the dent leans to the middle');
  assert.ok(surface(front, 0.9, 0)[0] > 0.1, 'the rim leans outwards');
  assert.equal(surface(front, 1.01, 0), null);
  assert.ok(surface([1, 0, 0], 0, 0.9), 'from the side it is as high as before');
  assert.equal(surface([1, 0, 0], 0.5, 0), null, 'but thin');
});

test('every picture of the turning cell has something on it', async () => {
  const { cellPixels } = await cells;
  const size = 12;
  const { width, height, data } = cellPixels(size);
  assert.equal(data.length, width * height * 4);
  for (let top = 0; top < height; top += size) for (let left = 0; left < width; left += size) {
    let solid = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[((top + y) * width + left + x) * 4 + 3] === 255) solid++;
    assert.ok(solid > size, `${left} ${top}`);
  }
});

test('the drop fills from the bottom to the tip', async () => {
  const { dropCells } = await cells;
  const list = dropCells();
  assert.equal(list.length, 1100);
  list.forEach((c, i) => {
    assert.ok(Number.isFinite(c.x + c.y + c.z) && Math.abs(c.x) < 0.6 && c.y >= 0 && c.y <= 1);
    assert.ok(!i || c.y <= list[i - 1].y);
  });
});

test('the clock only runs for bars that are visible and move, and slows down for the engine', async () => {
  const { cellsYieldTo, vessel } = await cells;
  const bar = vessel('Download');
  bar.set(0.5);
  assert.equal(tick(), null, 'not on the screen yet');
  show(bar.el);
  const free = tick();
  assert.ok(free > 30);
  cellsYieldTo(() => true);
  tick();
  assert.ok(tick() >= 1000 / 12, 'at most 12 pictures per second');
  cellsYieldTo(() => false);
  bar.set(0.5, false);
  tick();
  assert.equal(tick(), null, 'paused');
  bar.set(0.6);
  show(bar.el, false);
  tick();
  assert.equal(tick(), null, 'scrolled away');
});

test('the bar of the hardware check only draws when the progress changes', async () => {
  const { vessel } = await cells;
  const bar = vessel('Hardware check', { still: true });
  show(bar.el);
  const before = pictures;
  bar.set(0.4);
  assert.ok(pictures > before);
  assert.equal(tick(), null);
  show(bar.el, false);
});

test('reduced motion stops the clock, and the progress still shows', async () => {
  const { bloodDrop, vessel } = await cells;
  less.matches = true;
  for (const make of [vessel, bloodDrop]) {
    const it = make('Download');
    show(it.el);
    const before = pictures;
    it.set(0.7);
    assert.ok(pictures > before);
    assert.equal(tick(), null);
    show(it.el, false);
  }
  less.matches = false;
});

test('reduced motion can be turned on while a bar moves', async () => {
  const { vessel } = await cells;
  const bar = vessel('Download');
  bar.set(0.2);
  show(bar.el);
  bar.set(0.9);
  tick();
  less.matches = true;
  const before = pictures;
  less.change();
  assert.ok(pictures > before, 'it goes to its place at once');
  tick();
  assert.equal(tick(), null);
  less.matches = false;
  less.change();
  assert.ok(tick() > 0, 'and moves again later');
  show(bar.el, false);
  tick();
});

test('nothing is drawn while a bar is out of sight, and it is up to date when it comes back', async () => {
  const { bloodDrop, vessel } = await cells;
  for (const make of [vessel, bloodDrop]) {
    const it = make('Download');
    it.set(0.2);
    const before = pictures;
    it.set(0.6, false);
    assert.equal(pictures, before);
    assert.equal(tick(), null);
    show(it.el);
    assert.ok(pictures > before);
    show(it.el, false);
    tick();
  }
});

test('the clock of the drop stops when all cells have landed, also after a step back', async () => {
  const { bloodDrop } = await cells;
  const drop = bloodDrop('Image');
  show(drop.el);
  drop.set(0.5);
  for (let i = 0; i < 8; i++) tick();
  drop.set(0.3);
  let left = 100;
  while (tick() !== null && left) left--;
  assert.ok(left > 0);
  show(drop.el, false);
});

test('screen readers get the progress', async () => {
  const { vessel } = await cells;
  const { el, set } = vessel('Download');
  assert.equal(el.attributes.role, 'progressbar');
  assert.equal(el.attributes['aria-label'], 'Download');
  set(0.426);
  assert.equal(el.attributes['aria-valuenow'], '42');
  set(null);
  assert.equal('aria-valuenow' in el.attributes, false);
  set(Number.NaN);
  assert.equal(el.attributes['aria-valuenow'], '0');
});
