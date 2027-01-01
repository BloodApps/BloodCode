// The moving pictures of the page: the experts of one layer, and the tokens that pass by. Both stop with the pause
// button, with reduced motion and while nobody can see them. The page is complete without this file.
{
  const root = document.documentElement;
  const slow = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => slow.matches || 'calm' in root.dataset;
  const seen = new Set();
  const watch = new IntersectionObserver((entries) => entries.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target))));

  // ---- Experts: every token lights eight of them
  const groups = [...document.querySelectorAll('.experts')].map((box) => {
    for (let i = 0; i < box.dataset.all; i++) box.append(document.createElement('i'));
    watch.observe(box);
    return { box, dots: [...box.children], lit: Number(box.dataset.lit) };
  });
  const token = () => {
    for (const { dots, lit } of groups) {
      const on = new Set();
      while (on.size < lit) on.add(Math.floor(Math.random() * dots.length));
      dots.forEach((dot, i) => dot.classList.toggle('on', on.has(i)));
    }
  };
  token();
  document.querySelector('.dots-note').hidden = false;
  setInterval(() => !still() && !document.hidden && groups.some(({ box }) => seen.has(box)) && token(), 900);

  // ---- Tokens: as many dots pass in a second as the model writes
  const flow = document.querySelector('.flow');
  const pen = flow.getContext('2d');
  flow.hidden = false;
  let way = 0, last = 0;
  const draw = () => {
    const { clientWidth: wide, clientHeight: high } = flow, scale = Math.min(devicePixelRatio || 1, 2);
    if (flow.width !== Math.round(wide * scale)) { flow.width = wide * scale; flow.height = high * scale; }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, wide, high);
    const rate = Number(flow.dataset.rate);
    if (!rate) return;
    const speed = 220, gap = speed / rate, size = rate > 300 ? 2.5 : 3.5;
    pen.fillStyle = getComputedStyle(flow).color;
    pen.beginPath();
    for (let n = Math.floor((-way - 10) / gap); n * gap + way < wide + 10; n++) {
      const x = n * gap + way, y = high / 2 + ((((n * 0.618034) % 1) + 1) % 1 - 0.5) * Math.min(high - 14, 18 + rate * 0.3);
      pen.moveTo(x + size, y);
      pen.arc(x, y, size, 0, 6.3);
    }
    pen.fill();
  };
  const step = (now) => {
    if (!still() && seen.has(flow)) { way += Math.min(0.05, (now - last) / 1000) * 220; draw(); }
    last = now;
    requestAnimationFrame(step);
  };
  watch.observe(flow);
  addEventListener('ratechange', draw);
  addEventListener('resize', draw);
  requestAnimationFrame(step);
}
