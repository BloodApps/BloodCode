// Draws thick, shiny blood: a body with a moving surface, and drops and strings that melt into it. WebGL2, without a library.
// Everything is first added up as soft balls. Where the sum is high enough there is blood, and the slope of the sum
// tells how the surface catches the light.

const FULL = 'precision highp float;';
// Height and slope of a line, smoothed. Its first row is the surface, the second the front edge of a pool.
const SPLINE = `uniform highp sampler2D uLine;
vec2 spline(float at, int row) {
  float n = float(textureSize(uLine, 0).x);
  float x = clamp(at / uSize.x, 0.0, 1.0) * (n - 1.0);
  int i = int(clamp(floor(x), 0.0, n - 2.0)), last = int(n) - 1;
  float f = x - float(i);
  float a = texelFetch(uLine, ivec2(max(i - 1, 0), row), 0).r, b = texelFetch(uLine, ivec2(i, row), 0).r;
  float c = texelFetch(uLine, ivec2(i + 1, row), 0).r, d = texelFetch(uLine, ivec2(min(i + 2, last), row), 0).r;
  // A cubic B-spline
  float g = 1.0 - f;
  float high = (g * g * g * a + (3.0 * f * f * f - 6.0 * f * f + 4.0) * b + (3.0 * g * g * g - 6.0 * g * g + 4.0) * c + f * f * f * d) / 6.0;
  float slope = (-g * g * a + (3.0 * f * f - 4.0 * f) * b + (4.0 * g - 3.0 * g * g) * c + f * f * d) * 0.5 / (uSize.x / (n - 1.0));
  return vec2(high, slope);
}`;

// The body and the balls are drawn one after the other into a picture of heights.
const BODY = [`#version 300 es
in vec2 aAt; out vec2 vAt; uniform vec2 uSize;
void main() { vAt = (aAt * 0.5 + 0.5) * uSize; gl_Position = vec4(aAt.x, -aAt.y, 0.0, 1.0); }`, `#version 300 es
${FULL}
in vec2 vAt; out vec4 sum;
uniform vec2 uSize; uniform float uSoft;
${SPLINE}
void main() {
  vec2 at = spline(vAt.x, 0);
  float high = at.x, slope = at.y;
  float deep = (vAt.y - high) / sqrt(1.0 + slope * slope);
  sum = vec4(smoothstep(-uSoft, uSoft, deep) , 0.0, 0.0, 1.0);
}`];

const BALL = [`#version 300 es
in vec2 aAt; in vec4 aBall; in vec2 aWay; out vec2 vAt; uniform vec2 uSize;
void main() {
  // A ball is longer in the direction in which it flies.
  vAt = aAt;
  vec2 way = aWay, side = vec2(-way.y, way.x);
  vec2 at = aBall.xy + (way * aAt.x * aBall.w + side * aAt.y) * aBall.z * 2.0;
  gl_Position = vec4(at.x / uSize.x * 2.0 - 1.0, 1.0 - at.y / uSize.y * 2.0, 0.0, 1.0);
}`, `#version 300 es
${FULL}
in vec2 vAt; out vec4 sum;
void main() { float d = 1.0 - min(1.0, dot(vAt, vAt)); sum = vec4(d * d * d * 1.19, 0.0, 0.0, 1.0); }`];

const LOOK = [BODY[0].replace('-aAt.y', 'aAt.y').replace('(aAt * 0.5 + 0.5)', 'vec2(aAt.x * 0.5 + 0.5, 0.5 - aAt.y * 0.5)'), `#version 300 es
${FULL}
in vec2 vAt; out vec4 color;
uniform sampler2D uSum;
uniform vec2 uSize;     // Size of the picture in CSS pixels
uniform float uUnit;    // Size of the waves in the blood
uniform float uTime, uPixel, uShadow;
uniform vec3 uPlain;    // The color of deep blood
uniform vec3 uCalm;     // From which depth to which depth the blood gets plain, and how plain it is everywhere
uniform float uTop;     // Middle height of the surface
uniform float uPool;    // 1: a pool, seen slightly from above, with its front cut open
${SPLINE}

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float sum(vec2 p) { return textureLod(uSum, vec2(p.x, uSize.y - p.y) / uSize, 0.0).r; }
// Height of the blood above the page: round at the edge, flat inside, with slow folds.
float folds(vec2 p) {
  p = vec2(p.x, p.y - uTop) / uUnit; // They rise and sink with the surface.
  vec2 bend = vec2(noise(p * 0.8 + vec2(0.0, uTime * 0.35)), noise(p * 0.8 + vec2(5.2, 1.3 - uTime * 0.3)));
  float a = noise(p * vec2(0.75, 1.0) + bend * 2.1 + vec2(uTime * 0.12, uTime * 0.4));
  float b = noise(p * 1.9 + bend * 2.6 - vec2(uTime * 0.2, 0.0));
  return a * 0.8 + b * 0.2;
}
float dome(float s) { return sqrt(max(0.0, 1.0 - exp(-2.6 * (s - 0.5)))); }

float pane(vec2 r, vec2 middle, vec2 half_, float soft) {
  vec2 q = abs(r - middle) - half_;
  return 1.0 - smoothstep(-soft, soft, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
}
// A dark room with a tall window on the left, a wide soft light above and a thin one on the right
vec3 room(vec3 r) {
  vec2 q = r.xy / (0.35 + abs(r.z));
  float light = pane(q, vec2(-0.72, 0.62), vec2(0.19, 0.34), 0.07) * 3.6;
  light += pane(q, vec2(0.35, 1.25), vec2(0.75, 0.13), 0.16) * 1.3;
  light += pane(q, vec2(1.25, 0.1), vec2(0.05, 0.6), 0.1) * 0.8;
  return vec3(1.0, 0.95, 0.92) * light + vec3(0.1, 0.06, 0.06) * smoothstep(-0.4, 1.0, r.y);
}

// The surface of a pool, from its far edge down to its front edge, and the blood below it
float swell(vec2 w) {
  float t = uTime;
  vec2 bend = vec2(noise(w * 0.35 + t * 0.15), noise(w * 0.35 + 9.0 - t * 0.12)) * 2.4;
  return noise(w * vec2(0.5, 0.75) + bend * 0.8 + vec2(t * 0.25, t * 0.5)) + 0.16 * noise(w * vec2(1.1, 1.5) + bend * 1.4 - vec2(t * 0.35, 0.0));
}
vec3 pool(vec2 p, float far, float front) {
  float deep = p.y - front;
  vec3 top = vec3(0.0);
  if (deep < 1.0) {
    float v = clamp((p.y - far) / (front - far), 0.0, 1.0);
    float away = 1.0 / (0.2 + 0.8 * v);  // 1 at the front edge, 5 at the far one
    vec2 w = vec2((p.x - uSize.x * 0.5) / uUnit * away, away * 1.7);
    vec2 e = vec2(0.05 * away, 0.0);
    float h = swell(w);
    vec2 slope = vec2(swell(w + e.xy) - h, swell(w + e.yx) - h) / e.x * 0.24 * smoothstep(0.0, 0.3, v);
    vec3 n = normalize(vec3(-slope.x, 1.0, slope.y));
    vec3 look = normalize(vec3((p.x / uSize.x - 0.5) * 0.7, -0.2 - 0.22 * v, -1.0));
    vec3 r = reflect(look, n);
    float fresnel = 0.04 + 0.96 * pow(1.0 - clamp(dot(-look, n), 0.0, 1.0), 5.0);
    // It mirrors the yellow plasma above, and one long, soft light.
    float up = r.y / max(length(r.xz), 0.01);
    vec3 sky = mix(vec3(0.86, 0.5, 0.3), vec3(0.5, 0.2, 0.15), smoothstep(0.0, 1.1, up)) * 0.75;
    sky += vec3(1.0, 0.93, 0.86) * (1.5 + 5.0 * v) * smoothstep(0.50, 0.62, up) * (1.0 - smoothstep(0.62, 0.8, up)) * smoothstep(0.0, 0.5, 0.62 + 0.6 * sin(r.x * 3.0 + 0.8));
    top = mix(vec3(0.34, 0.0, 0.025), vec3(0.56, 0.01, 0.045), clamp(h * 0.8, 0.0, 1.0)) + sky * fresnel;
  }

  // The cut: light falls in from above and gets lost on the way down.
  float glow = exp(-max(deep, 0.0) / (uUnit * 0.09));
  vec3 cut = mix(vec3(0.5, 0.0, 0.045), vec3(0.74, 0.02, 0.07), glow);
  cut = mix(cut, uPlain, smoothstep(uUnit * 0.1, uCalm.y, deep));
  vec3 c = mix(top, cut, smoothstep(-0.8, 0.8, deep));
  // The blood climbs a little at the front, and this rim catches the light.
  float rim = 0.45 + 0.55 * noise(vec2(p.x / uUnit * 1.3 + uTime * 0.2, 3.0));
  c += vec3(1.0, 0.55, 0.5) * rim * (0.55 * exp(-pow(deep / 1.3, 2.0)) + 0.16 * exp(-pow((deep + 3.0) / 4.0, 2.0)));
  return c;
}

void main() {
  vec2 p = vAt;
  float far = uPool > 0.0 ? spline(p.x, 0).x : 1e6;
  if (p.y > far + 3.0) { color = vec4(pool(p, far, spline(p.x, 1).x), 1.0); return; }
  float s = sum(p);
  float grain = max(uPixel, 1.0);
  vec2 e = vec2(grain * 1.5, 0.0);
  vec2 slope = vec2(sum(p + e.xy) - sum(p - e.xy), sum(p + e.yx) - sum(p - e.yx)) / (2.0 * e.x);
  // Shadow on the page behind
  float shade = uShadow * smoothstep(0.1, 0.75, sum(p - vec2(-5.0, 9.0)) * 0.6 + sum(p - vec2(-9.0, 16.0)) * 0.4) * 0.34;
  float cover = smoothstep(-0.7, 0.7, (s - 0.5) / max(length(slope) * uPixel, 0.004));
  if (cover <= 0.0) { color = vec4(vec3(0.16, 0.0, 0.02) * shade, shade); return; }

  float deep = p.y - uTop;
  float calm = max(uCalm.z, smoothstep(uCalm.x, uCalm.y, deep));
  float h = dome(s);
  // Small and large drops are equally round, so only the direction of the slope counts, not its size.
  float steep = length(slope);
  vec2 tilt = steep > 0.0 ? slope / steep * min(1.0, steep * uUnit * 0.3) * 1.5 * exp(-2.3 * (s - 0.5)) / max(h, 0.15) : vec2(0.0);
  float w = uUnit * 0.035;
  float f0 = folds(p), fx = folds(p + vec2(w, 0.0)), fy = folds(p + vec2(0.0, w));
  tilt += vec2(fx - f0, fy - f0) / w * uUnit * 0.6 * smoothstep(0.3, 0.85, h) * (1.0 - calm);
  vec3 n = normalize(vec3(-tilt.x, tilt.y, 1.0));

  vec3 look = vec3(0.0, 0.0, -1.0);
  vec3 r = reflect(look, n);
  float edge = pow(1.0 - n.z, 3.0);
  float fresnel = 0.05 + 0.95 * pow(1.0 - clamp(n.z, 0.0, 1.0), 5.0);

  // Thin blood is bright red, thick blood swallows nearly all light.
  float thick = h * (0.62 + 0.75 * f0 * (1.0 - calm));
  vec3 body = vec3(0.86, 0.045, 0.07) * exp(-vec3(1.15, 3.1, 2.4) * thick) + vec3(0.13, 0.0, 0.008);
  float sun = clamp(dot(n, normalize(vec3(-0.5, 0.75, 0.75))), 0.0, 1.0);
  body *= 0.42 + 0.85 * sun;
  body += vec3(0.4, 0.012, 0.03) * pow(clamp(dot(n, normalize(vec3(0.55, -0.7, 0.35))), 0.0, 1.0), 2.0) * 0.5; // Light that comes through
  body = mix(body, uPlain, calm);
  vec3 shine = room(r) * (0.24 + 1.4 * fresnel) * (1.0 - calm);
  shine *= mix(1.0, smoothstep(0.3, 0.75, noise(p / uUnit * 3.1 + 7.0)), 1.0 - smoothstep(0.55, 0.85, h)); // No even line along the edge
  vec3 c = body + shine;
  if (p.y > far - 3.0) c = mix(c, pool(p, far, spline(p.x, 1).x), smoothstep(-3.0, 3.0, p.y - far)); // Above it there are only drops.
  color = vec4(c * cover + vec3(0.16, 0.0, 0.02) * shade * (1.0 - cover), cover + shade * (1.0 - cover));
}`];

/**
 * Makes a painter for one canvas, or returns null if the browser cannot do it.
 * draw({ width, height, scale, line, balls, count, time, unit, soft, plain, calm, top, shadow, front }):
 * `line` holds the heights of the surface from left to right (null: no body), `balls` six numbers for each ball:
 * x, y, radius, stretch, and the direction of the stretch. With `front`, a second line below the first, the blood is a
 * pool: its surface lies between the two lines. All lengths are CSS pixels.
 */
export function liquid(canvas) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl || gl.isContextLost() || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
  const make = ([vertex, fragment]) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    ['aAt', 'aBall', 'aWay'].forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'no shader');
    const place = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      place[name] = gl.getUniformLocation(program, name);
    }
    return { program, place };
  };
  let body, ball, look;
  try {
    [body, ball, look] = [BODY, BALL, LOOK].map(make);
  } catch (error) {
    console.warn('No liquid blood:', error.message);
    return null;
  }
  const square = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, square);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const many = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, many);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16);
  gl.vertexAttribDivisor(1, 1);
  gl.vertexAttribDivisor(2, 1);

  const heights = gl.createTexture(), sums = gl.createTexture(), target = gl.createFramebuffer();
  for (const [unit, texture, filter] of [[0, sums, gl.LINEAR], [1, heights, gl.NEAREST]]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, filter);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  }
  let wide = 0, tall = 0;

  return {
    draw({ width, height, scale, line, balls, count = 0, time = 0, unit = 120, soft = 16, plain = [0.659, 0.039, 0.125], calm = [1e6, 2e6, 0], top = 0, shadow = 1, front }) {
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.activeTexture(gl.TEXTURE0);
      if (wide !== w || tall !== h) {
        [wide, tall] = [w, h];
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sums, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      if (line) {
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, line.length, 2, 0, gl.RED, gl.FLOAT, Float32Array.of(...line, ...(front ?? line)));
        gl.useProgram(body.program);
        gl.uniform1i(body.place.uLine, 1);
        gl.uniform2f(body.place.uSize, width, height);
        gl.uniform1f(body.place.uSoft, soft);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (count) {
        gl.useProgram(ball.program);
        gl.uniform2f(ball.place.uSize, width, height);
        gl.bufferData(gl.ARRAY_BUFFER, balls.subarray(0, count * 6), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.enableVertexAttribArray(2);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        gl.disableVertexAttribArray(1);
        gl.disableVertexAttribArray(2);
      }
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(look.program);
      const { place } = look;
      gl.uniform1i(place.uSum, 0);
      gl.uniform1i(place.uLine, 1);
      gl.uniform1f(place.uPool, front ? 1 : 0);
      gl.uniform2f(place.uSize, width, height);
      gl.uniform1f(place.uUnit, unit);
      gl.uniform1f(place.uTime, time);
      gl.uniform1f(place.uPixel, 1 / scale);
      gl.uniform1f(place.uShadow, shadow);
      gl.uniform3f(place.uPlain, ...plain);
      gl.uniform3f(place.uCalm, ...calm);
      gl.uniform1f(place.uTop, top);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
