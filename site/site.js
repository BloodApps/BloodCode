// The switches of the start page. Without this file the page is complete: it follows the light or dark mode of the
// system and shows all apps. Nothing is stored in the browser, as the privacy policy says.

const root = document.documentElement;
const all = (selector) => [...document.querySelectorAll(selector)];

// The buttons need this script, so they are hidden until now.
for (const part of all('.modes, .seg')) part.hidden = false;

/** Light and dark, until the page is closed. */
const dark = matchMedia('(prefers-color-scheme: dark)');
const bars = all('meta[name=theme-color]'), colours = bars.map((bar) => bar.content); // light, dark
document.querySelector('[data-switch-mode]').addEventListener('click', () => {
  const now = root.dataset.mode ?? (dark.matches ? 'dark' : 'light');
  root.dataset.mode = now === 'dark' ? 'light' : 'dark';
  for (const bar of bars) bar.content = colours[root.dataset.mode === 'dark' ? 1 : 0];
});

/** Paper is white, so a page is never printed in the dark mode of the switch. */
let chosen;
addEventListener('beforeprint', () => { chosen = root.dataset.mode; if (chosen) root.dataset.mode = 'light'; });
addEventListener('afterprint', () => { if (chosen) root.dataset.mode = chosen; });

/** bloody/bloody-web.js stops Bloody and marks the button as pressed. data-calm stops the blood of blood.js as well. */
const pause = document.querySelector('[data-bloody-pause]');
new MutationObserver(() => root.toggleAttribute('data-calm', pause.getAttribute('aria-pressed') === 'true'))
  .observe(pause, { attributeFilter: ['aria-pressed'] });

/** The filter above the list of apps. */
const buttons = all('.seg button'), rows = all('.row');
for (const button of buttons) {
  button.addEventListener('click', () => {
    for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    for (const row of rows) row.hidden = button.dataset.f !== '' && row.dataset.kind !== button.dataset.f;
    const shown = rows.filter((row) => !row.hidden);
    for (const row of rows) { // The round corners and the lines belong to what is left.
      row.classList.toggle('first', row === shown[0]);
      row.classList.toggle('last', row === shown.at(-1));
    }
  });
}

/** Marks the part of the page that is being read in the side bar. */
const links = all('.side nav a').filter((link) => link.hash);
const seen = new IntersectionObserver((entries) => {
  const reached = entries.filter((entry) => entry.isIntersecting).map((entry) => `#${entry.target.id}`);
  if (!reached.length) return;
  for (const link of links) { // Two parts that stand side by side are both marked.
    if (reached.includes(link.hash)) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}, { rootMargin: '-20% 0px -70%' });
for (const link of links) seen.observe(document.querySelector(link.hash));
