// What only the page of BloodCode does besides the menu (shell.js): the colour of the browser bar follows the switch,
// printing is always light, and the list of parts marks the one that is being read. The page works without it.
"use strict";
{
  const root = document.documentElement;
  const all = (selector) => [...document.querySelectorAll(selector)];

  const dark = matchMedia('(prefers-color-scheme: dark)');
  const bars = all('meta[name=theme-color]'), colours = bars.map((bar) => bar.content); // light, dark
  new MutationObserver(() => {
    for (const bar of bars) bar.content = colours[(root.dataset.mode ?? (dark.matches ? 'dark' : 'light')) === 'dark' ? 1 : 0];
  }).observe(root, { attributeFilter: ['data-mode'] });

  // Paper is white, so a page is never printed in the dark mode of the switch.
  let chosen;
  addEventListener('beforeprint', () => { chosen = root.dataset.mode; if (chosen) root.dataset.mode = 'light'; });
  addEventListener('afterprint', () => { if (chosen) root.dataset.mode = chosen; });

  const links = all('.toc a');
  const seen = new IntersectionObserver((entries) => {
    const reached = entries.filter((entry) => entry.isIntersecting).map((entry) => `#${entry.target.id}`);
    if (!reached.length) return;
    for (const link of links) { // Two parts that stand side by side are both marked.
      if (reached.includes(link.hash)) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }, { rootMargin: '-20% 0px -70%' });
  for (const link of links) seen.observe(document.querySelector(link.hash));
}
