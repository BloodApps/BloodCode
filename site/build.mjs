// Puts the website together, called by build.sh:
//
//   node site/build.mjs <checkout of BloodTheme> <output folder>
//
// The pages in this folder hold the texts of BloodCode and marks where the shared parts of all BloodApps websites go.
// Those come from web/ of BloodTheme.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const site = dirname(fileURLToPath(import.meta.url));
const [template, out] = process.argv.slice(2);
if (!template || !out) {
  console.error('usage: node site/build.mjs <checkout of BloodTheme> <output folder>');
  process.exit(2);
}
const web = resolve(template, 'web');
const load = (name) => import(pathToFileURL(join(web, name)).href);
const { connect, footer, menu, skip } = await load('shell.mjs');
const { veinCss } = await load('theme.mjs');

// Shared files that are copied as they are.
const SHARED = ['shell.css', 'shell.js', 'blood.js', 'blood-in.js', 'blood-logos.js', 'sites.js', '_headers', 'bloody', 'fonts', 'logos'];
const PAGES = [
  { file: 'index.html', lang: 'en', other: { href: '/de/', name: 'Deutsch', lang: 'de' } },
  { file: 'de/index.html', lang: 'de', other: { href: '/', name: 'English', lang: 'en' } },
  { file: '404.html', lang: 'en', other: { href: '/de/', name: 'Deutsch', lang: 'de' } },
];
const SOURCE = 'https://github.com/BloodApps/BloodCode';
const CREDIT = {
  en: ['BloodCode is an independent project, based on', 'MIT license'],
  de: ['BloodCode ist ein eigenständiges Projekt auf der Grundlage von', 'MIT-Lizenz'],
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(site, out, { recursive: true, filter: (from) => !['build.sh', 'build.mjs'].includes(basename(from)) });
for (const name of SHARED) cpSync(join(web, name), join(out, name), { recursive: true });
writeFileSync(join(out, 'theme.css'), veinCss(readFileSync(resolve(template, 'stylesheet/themes.css'), 'utf8')));

for (const { file, lang, other } of PAGES) {
  const [credit, license] = CREDIT[lang];
  const extra = [
    `<a href="${SOURCE}">BloodApps/BloodCode</a>`,
    `<a href="${SOURCE}/blob/main/docs/faq.md">FAQ</a>`,
    `<a href="${SOURCE}/blob/main/LICENSE">${license}</a>`,
    `<span>${credit} <a href="https://github.com/LocalMaxxer/LocalMaxxer">LocalMaxxer</a> 0.3.0.</span>`,
  ].join('\n    ');
  const parts = {
    '<!-- skip -->': skip({ lang }),
    '<!-- menu -->': menu({ current: 'BloodCode', lang, language: other }),
    '<!-- footer -->': footer({ lang, extra }),
  };
  let page = readFileSync(join(site, file), 'utf8').replaceAll('__CONNECT__', connect());
  for (const [mark, html] of Object.entries(parts)) {
    if (!page.includes(mark)) throw new Error(`site/${file} has no ${mark}`);
    page = page.replace(mark, () => html);
  }
  writeFileSync(join(out, file), page);
}
