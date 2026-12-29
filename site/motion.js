// The ray traced clips, the tube that shows the progress, and the pause button. Clips load shortly before they are in view and play only there.

const button = document.querySelector('.pause');
const clips = [...document.querySelectorAll('[data-clip]')];
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
const listeners = [];
const inView = new Set(); // What moves on the screen right now
let paused = false;

export const isPaused = () => paused;
export const onPause = (listener) => listeners.push(listener);

export function setPaused(value) {
  paused = value;
  document.documentElement.toggleAttribute('data-calm', paused); // blood.js looks at it.
  button.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
  button.classList.toggle('paused', paused);
  clips.forEach(update);
  for (const listener of listeners) listener(paused);
}

// The button is only there while something can move.
export function moves(what, yes) {
  if (yes) inView.add(what);
  else inView.delete(what);
  button.hidden = false;
  button.classList.toggle('away', (!inView.size || lessMotion.matches) && document.activeElement !== button);
}

function update(clip) {
  const video = clip.querySelector('video');
  if (!video) return;
  if (inView.has(clip) && !paused && !lessMotion.matches) video.play().catch(() => {}); // The picture stays if the browser says no.
  else video.pause();
}

function load(clip) {
  if (lessMotion.matches || clip.querySelector('video')) return;
  const video = document.createElement('video');
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto' });
  video.setAttribute('aria-hidden', 'true'); // The picture below it has the description.
  const small = innerWidth * Math.min(2, devicePixelRatio) < 1000 ? '-small' : '';
  for (const [type, end] of [['video/webm; codecs="av01.0.05M.08"', 'webm'], ['video/mp4', 'mp4']]) {
    const source = document.createElement('source');
    Object.assign(source, { type, src: `img/3d/${clip.dataset.clip}${small}.${end}` });
    video.append(source);
  }
  video.addEventListener('playing', () => clip.classList.add('plays'), { once: true });
  clip.append(video);
  update(clip);
}

const near = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) load(target);
}, { rootMargin: '60% 0px' });
const visible = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) load(target);
    moves(target, isIntersecting);
    update(target);
  }
}, { threshold: 0.2 });
for (const clip of clips) {
  near.observe(clip);
  visible.observe(clip);
}

// The blood runs into the tube once.
new IntersectionObserver(([entry], self) => {
  if (!entry.isIntersecting) return;
  self.disconnect();
  if (!paused && !lessMotion.matches) entry.target.classList.add('runs');
}, { threshold: 1 }).observe(document.querySelector('.tube'));

button.addEventListener('click', () => setPaused(!paused));
button.addEventListener('blur', () => moves(null, false));
document.addEventListener('visibilitychange', () => { if (!document.hidden) clips.forEach(update); });
lessMotion.addEventListener('change', () => {
  for (const clip of clips) {
    if (lessMotion.matches) {
      clip.querySelector('video')?.remove();
      clip.classList.remove('plays');
    } else if (inView.has(clip)) load(clip);
  }
  moves(null, false);
});
