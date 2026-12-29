// The blood in the buttons in 3D: a glass body with a liquid that has weight. It sloshes when someone points, presses or
// scrolls, and the button leans a little towards the pointer. buttons.css is the base and stays when WebGL2 is missing.
//
// This file is the same on bloodapps.org and bloodrunner.bloodapps.org, so change it in both. One WebGL picture draws all
// buttons one after the other, because a page may have only a few of them. How high the blood stands comes from --rise.

const STEP = 5; // Pixels between two points of the surface
const MOST = 128; // Points, as in the shader
const root = document.documentElement;
const slow = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => slow.matches || 'calm' in root.dataset;

const VERTEX = `#version 300 es
in vec2 aAt; out vec2 vAt; uniform vec2 uSize;
void main() { vAt = vec2(aAt.x * 0.5 + 0.5, 0.5 - aAt.y * 0.5) * uSize; gl_Position = vec4(aAt, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt; out vec4 color;
uniform vec2 uSize;         // Inside of the button in CSS pixels
uniform float uRound, uTime, uPixel, uLast, uFull;
uniform float uLine[${MOST}]; // The surface, from the top

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float line(float x) {
  float at = clamp(x / uSize.x, 0.0, 1.0) * uLast;
  int i = int(min(floor(at), uLast - 1.0));
  float f = at - float(i), a = uLine[max(i - 1, 0)], b = uLine[i], c = uLine[i + 1], d = uLine[min(i + 2, int(uLast))];
  return b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a)));
}
float box(vec2 p) {
  vec2 q = abs(p - uSize * 0.5) - uSize * 0.5 + uRound;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRound;
}
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }

void main() {
  float edge = box(vAt);
  float inside = smoothstep(0.5, -0.5, edge * uPixel);
  if (inside <= 0.0) { color = vec4(0.0); return; }

  // The glass is thick and round at the edge. It bends what is behind it. Both directions are added, so the corners are soft.
  float wide = min(uSize.y * 0.36, 18.0);
  vec2 off = vAt - uSize * 0.5, near = 1.0 - clamp((uSize * 0.5 - abs(off)) / wide, 0.0, 1.0);
  near *= near;
  float bend = 1.0 - (1.0 - near.x) * (1.0 - near.y);
  vec2 way = sign(off) * near;
  vec3 n = normalize(vec3(way * 1.5, 1.0));
  vec2 p = vAt - way * wide * 0.4;

  // We look down a little: behind the front line one sees the top of the liquid up to the line at the back.
  float front = line(p.x);
  float slope = (line(p.x + 2.0) - line(p.x - 2.0)) / 4.0;
  float room = mix(6.0, 4.0, uFull);
  float back = line(uSize.x * 0.5 + (p.x - uSize.x * 0.5) * 0.94 + 5.0) * 0.55 + front * 0.45 - room;
  // At the glass the liquid is drawn up.
  float climb = 2.5 * exp((abs(off.x) - uSize.x * 0.5) / 3.0);
  front -= climb; back -= climb * 0.5;

  vec4 all = vec4(vec3(1.0, 0.96, 0.92) * 0.10, 0.10) * (0.35 + bend); // Empty glass
  float deep = p.y - front;
  float body = smoothstep(-0.6, 0.6, deep * uPixel);
  float top = smoothstep(-0.6, 0.6, (p.y - back) * uPixel);

  if (top > 0.0) {
    // The top of the liquid, a tilted mirror
    float far = clamp((front - p.y) / max(front - back, 0.5), 0.0, 1.0);
    vec3 lid = mix(vec3(0.62, 0.03, 0.09), vec3(0.93, 0.20, 0.24), far * far);
    float glint = smoothstep(0.35, 0.95, noise(vec2(p.x * 0.045 - uTime * 0.5, uTime * 0.35)) + slope * 1.6);
    lid += vec3(1.0, 0.72, 0.66) * glint * (0.15 + 0.55 * far);
    all = over(vec4(lid, 1.0) * top, all);
  }
  if (body > 0.0) {
    float down = clamp(deep / uSize.y, 0.0, 1.0);
    // Light comes in from above and gets lost in the blood. Slow clouds in it show that it moves.
    vec2 q = p / uSize.y;
    float cloud = noise(q * vec2(1.6, 2.4) + vec2(uTime * 0.16 + noise(q * 2.0 + uTime * 0.1) * 1.4, -uTime * 0.09));
    vec3 blood = mix(vec3(0.80, 0.055, 0.15), vec3(0.40, 0.022, 0.075), smoothstep(0.0, 0.85, down + (cloud - 0.5) * 0.5));
    // It shines through where the body is thin: at the round bottom.
    blood += vec3(0.42, 0.03, 0.05) * bend * smoothstep(0.35, 1.0, vAt.y / uSize.y);
    blood *= 1.0 - 0.45 * bend * smoothstep(0.5, 0.0, vAt.y / uSize.y);
    // The edge of the surface: a bright line, and below it a dark one
    blood *= 1.0 - 0.30 * exp(-pow((deep - 4.0) / 2.2, 2.0));
    blood += vec3(1.0, 0.55, 0.50) * exp(-pow((deep - 0.9) / 0.9, 2.0)) * (0.55 + clamp(slope * 2.5, -0.4, 0.45));
    // Bubbles rise.
    for (int i = 0; i < 4; i++) {
      float k = float(i), seed = hash(vec2(k, 7.0)), life = fract(uTime * (0.10 + 0.08 * seed) + seed * 9.0);
      vec2 at = vec2((0.06 + 0.88 * hash(vec2(k, 3.0))) * uSize.x + 3.0 * sin(uTime * 1.7 + k * 2.0), uSize.y * (1.0 - life) + 3.0);
      float r = 0.9 + 1.1 * hash(vec2(k, 5.0)), d = length(p - at) / r;
      float seen = 0.6 * smoothstep(1.0, 4.0, at.y - line(at.x)) * smoothstep(0.35, 0.05, bend);
      blood += seen * (vec3(0.65, 0.16, 0.18) * smoothstep(0.45, 0.9, d) * smoothstep(1.15, 0.9, d) + vec3(0.9, 0.6, 0.6) * smoothstep(0.42, 0.0, length((p - at) / r + vec2(0.35, 0.4))));
    }
    all = over(vec4(blood, 1.0) * body, all);
  }

  // Light on the glass: a long window at the top, a small one below, and the bright rim
  float high = vAt.y / uSize.y;
  float window = smoothstep(uSize.y * 0.07, uSize.y * 0.11, vAt.y) * smoothstep(uSize.y * 0.32, uSize.y * 0.14, vAt.y) * smoothstep(-wide * 0.2, -wide * 0.75, abs(off.x) - uSize.x * 0.5);
  float lamp = pow(max(dot(n, normalize(vec3(-0.42, -0.62, 0.66))), 0.0), 34.0);
  float under = pow(max(dot(n, normalize(vec3(0.35, 0.72, 0.60))), 0.0), 18.0);
  float light = window * (0.16 + 0.16 * smoothstep(uSize.x, 0.0, vAt.x)) + lamp * 0.85 + under * 0.14;
  float shade = bend * 0.20 * smoothstep(0.2, 1.0, high);
  all = over(vec4(0.10, 0.0, 0.02, 1.0) * shade, all);
  color = over(vec4(1.0, 0.95, 0.92, 1.0) * min(light, 0.95), all) * inside;
}`;

/** One WebGL picture for all buttons. Null if this browser cannot do it. */
function studio() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return console.warn(gl.getProgramInfoLog(program)), null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'aAt');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const place = Object.fromEntries(['uSize', 'uRound', 'uTime', 'uPixel', 'uLast', 'uFull', 'uLine'].map((name) => [name, gl.getUniformLocation(program, name)]));
  return { canvas, gl, place };
}

const pens = studio();
const tanks = new Map();
let running = false, before = 0;

/** The liquid in one button: a row of columns that pull on each other. */
class Tank {
  constructor(button) {
    this.button = button;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.className = 'blood-tank';
    this.pen = this.canvas.getContext('2d');
    this.seed = Math.random() * 60;
    this.level = null;
    this.lean = [0, 0]; // How far the button leans, and where it wants to
    this.aim = [0, 0];
    this.seen = false;
    this.until = 0; // It is busy until then.
    button.prepend(this.canvas);
    button.classList.add('has-tank');
    this.measure();
    this.listen();
  }

  measure() {
    const { button, canvas } = this;
    this.style = getComputedStyle(button);
    this.wide = button.clientWidth + 2; // One pixel lies on the border, so that no gap shows.
    this.tall = button.clientHeight + 2;
    const corner = this.style.borderTopLeftRadius;
    const round = parseFloat(corner) * (corner.includes('%') ? button.offsetWidth / 100 : 1);
    this.round = Math.min(this.wide / 2, this.tall / 2, Math.max(0, round - parseFloat(this.style.borderTopWidth) + 1));
    this.pixel = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(this.wide * this.pixel));
    canvas.height = Math.max(1, Math.round(this.tall * this.pixel));
    const points = Math.min(MOST, Math.max(4, Math.round(this.wide / STEP) + 1));
    if (points !== this.high?.length) {
      this.high = new Float32Array(points); // Above the level
      this.speed = new Float32Array(points);
      this.line = new Float32Array(points);
    }
  }

  listen() {
    const { button } = this;
    const wake = (time) => { this.until = Math.max(this.until, performance.now() + time); start(); };
    const where = (event) => { const box = button.getBoundingClientRect(); return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]; };
    let last = null;
    button.addEventListener('pointerenter', (event) => {
      const [x] = where(event);
      last = [event.clientX, event.clientY];
      this.push(x, x < 0.5 ? 60 : -60, 0);
      wake(900);
    });
    button.addEventListener('pointermove', (event) => {
      const [x, y] = where(event);
      if (event.pointerType === 'mouse') this.aim = [(x - 0.5) * 2, (y - 0.5) * 2];
      if (last) this.push(x, (event.clientX - last[0]) * 9, (event.clientY - last[1]) * 7);
      last = [event.clientX, event.clientY];
      wake(900);
    });
    button.addEventListener('pointerleave', () => { this.aim = [0, 0]; last = null; wake(2500); });
    button.addEventListener('pointerdown', (event) => { this.push(where(event)[0], 0, 190); wake(2500); });
    button.addEventListener('focus', () => wake(1500));
    button.addEventListener('blur', () => wake(1500));
  }

  /** Someone pushes the liquid at `x` (0 to 1), sideways and down. */
  push(x, aside, down) {
    if (still()) return;
    const near = 22 / this.wide;
    this.speed.forEach((_, i) => {
      const away = (i / (this.speed.length - 1) - x) / near;
      const hill = Math.exp(-away * away);
      this.speed[i] += Math.max(-220, Math.min(220, aside)) * away * hill - Math.max(-200, Math.min(200, down)) * hill;
    });
  }

  /** Lets `seconds` pass. */
  move(seconds, time) {
    const { high, speed, lean, aim } = this;
    // With @property the browser gives pixels, also in between. Others say em.
    const rise = this.style.getPropertyValue('--rise');
    const goal = Math.min(this.tall * 0.87, parseFloat(rise) * (rise.includes('em') ? parseFloat(this.style.fontSize) : 1) || 0);
    if (this.level !== null && !still()) this.push(0.5, 0, (this.level - goal) * 0.4);
    this.level = goal;
    if (still()) {
      high.fill(0);
      speed.fill(0);
      lean.fill(0);
    } else {
      const ease = 1 - Math.exp(-seconds * 9);
      lean[0] += (aim[0] - lean[0]) * ease;
      lean[1] += (aim[1] - lean[1]) * ease;
      const last = high.length - 1, step = this.wide / last;
      const wave = (330 / step) ** 2; // Waves run 330 pixels in a second.
      const tilt = (lean[0] * 0.05 + 0.034 * Math.sin(time * 1.7 + this.seed) + 0.02 * Math.sin(time * 2.9 + this.seed * 2)) * Math.min(1, 220 / this.wide);
      const turns = Math.max(1, Math.ceil(seconds * 240)), dt = seconds / turns, tired = Math.exp(-dt * 1.7);
      for (let turn = 0; turn < turns; turn++) {
        for (let i = 0; i <= last; i++) {
          const bow = high[Math.max(0, i - 1)] + high[Math.min(last, i + 1)] - 2 * high[i];
          const rest = tilt * (i - last / 2) * step;
          speed[i] = (speed[i] + (wave * bow + 60 * (rest - high[i])) * dt) * tired;
        }
        let sum = 0;
        for (let i = 0; i <= last; i++) sum += high[i] += speed[i] * dt;
        for (let i = 0; i <= last; i++) high[i] -= sum / (last + 1); // Nothing gets lost.
      }
    }
    const most = Math.min(this.tall * 0.22, this.level * 0.75 + 1); // Waves stay off the text.
    const small = still() ? 0 : 0.9;
    this.line.forEach((_, i) => {
      const ripple = Math.sin(i * STEP * 0.075 - time * 2.6 + this.seed) + 0.6 * Math.sin(i * STEP * 0.13 + time * 3.4);
      this.line[i] = this.tall - this.level - most * Math.tanh((high[i] + small * ripple) / most);
    });
  }

  draw(time) {
    const { gl, place, canvas } = pens, { width, height } = this.canvas;
    if (canvas.width < width || canvas.height < height) {
      canvas.width = Math.max(canvas.width, width);
      canvas.height = Math.max(canvas.height, height);
    }
    gl.viewport(0, canvas.height - height, width, height);
    gl.uniform2f(place.uSize, this.wide, this.tall);
    gl.uniform1f(place.uRound, this.round);
    gl.uniform1f(place.uPixel, this.pixel);
    gl.uniform1f(place.uTime, still() ? this.seed : time + this.seed);
    gl.uniform1f(place.uLast, this.line.length - 1);
    gl.uniform1f(place.uFull, this.level / this.tall);
    gl.uniform1fv(place.uLine, this.line);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.pen.clearRect(0, 0, width, height);
    this.pen.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
    const [x, y] = this.lean, flat = Math.abs(x) + Math.abs(y) < 0.004;
    this.button.style.setProperty('--lean', flat ? 'none' : `perspective(30em) rotateX(${(-y * 9).toFixed(2)}deg) rotateY(${(x * Math.min(8, 1400 / this.wide)).toFixed(2)}deg)`);
  }
}

function start() {
  if (running) return;
  running = true;
  before = 0;
  requestAnimationFrame(frame);
}

// If the computer is too slow for this, only the button in use moves.
let lazy = false, late = 0, odd = false;

function frame(now) {
  const passed = before ? now - before : 16;
  before = now;
  late = Math.max(0, Math.min(60, late + (passed > 40 ? 2 : -1)));
  if (late >= 60) lazy = true;
  odd = !odd;
  running = false;
  const calm = still();
  for (const tank of tanks.values()) {
    tank.past = Math.min(0.05, (tank.past ?? 0) + passed / 1000);
    const busy = now < tank.until;
    if (!tank.seen || (!busy && tank.drawn && (calm || lazy))) { tank.past = 0; continue; }
    running = true;
    if (!busy && odd) continue; // At rest, half the pictures are enough.
    tank.move(tank.past, now / 1000);
    tank.past = 0;
    tank.draw(now / 1000);
    tank.drawn = true;
  }
  if (running) requestAnimationFrame(frame);
}

if (pens) {
  const sight = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) tanks.get(target).seen = isIntersecting;
    start();
  }, { rootMargin: '40px' });
  const size = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const tank = tanks.get(target);
      tank.measure();
      tank.drawn = false;
    }
    start();
  });
  for (const button of document.querySelectorAll('.btn, .bleeds')) {
    tanks.set(button, new Tank(button));
    sight.observe(button);
    size.observe(button);
  }

  // Scrolling shakes the page, and the blood in it.
  let from = scrollY, speed = 0;
  addEventListener('scroll', () => {
    const jump = scrollY - from - speed;
    speed = scrollY - from;
    from = scrollY;
    if (still()) return;
    for (const tank of tanks.values()) {
      if (!tank.seen || lazy) continue;
      const side = Math.sin(tank.seed) < 0 ? -1 : 1;
      tank.speed.forEach((_, i) => { tank.speed[i] += side * Math.max(-40, Math.min(40, jump)) * 1.5 * Math.cos(i / (tank.speed.length - 1) * Math.PI); });
    }
  }, { passive: true });

  const redraw = () => { for (const tank of tanks.values()) tank.drawn = false; start(); };
  slow.addEventListener('change', redraw);
  new MutationObserver(redraw).observe(root, { attributes: true, attributeFilter: ['data-calm'] });
  // Without the picture the simple blood of buttons.css comes back.
  pens.canvas.addEventListener('webglcontextlost', () => {
    for (const [button, tank] of tanks) {
      tank.canvas.remove();
      button.classList.remove('has-tank');
      button.style.removeProperty('--lean');
    }
    tanks.clear();
    sight.disconnect();
    size.disconnect();
  });
}
