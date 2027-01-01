// Writes into the start pages of the website how much of the rewrite in Blood is done. It runs before the website goes online.
//
//   node scripts/rewrite-progress.mjs
//
// The tasks are the list in issue #21. A task counts when its issue is closed as completed.
// If GitHub does not answer, the page keeps its last numbers.
import { readFile, writeFile } from 'node:fs/promises';

const PLAN = 21;
const { GITHUB_API_URL: api = 'https://api.github.com', GITHUB_REPOSITORY: repo = 'BloodApps/BloodCode', GITHUB_TOKEN: token } = process.env;

const PLAN_URL = `https://github.com/BloodApps/BloodCode/issues/${PLAN}`;

async function get(path) {
  for (let tries = 1; ; tries++) {
    const answer = await fetch(`${api}/repos/${repo}/issues${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(15000) });
    if (answer.ok) return answer.json();
    if (tries === 3) throw new Error(`GitHub answered ${answer.status}`);
    await new Promise((done) => setTimeout(done, 3000 * tries));
  }
}

async function count() {
  const { body } = await get(`/${PLAN}`);
  const tasks = new Set([...body.matchAll(/^\s*- \[[ x]\] #(\d+)/gm)].map((m) => Number(m[1])));
  if (!tasks.size) throw new Error(`Issue #${PLAN} has no list of tasks`);
  let done = 0;
  for (let page = 1; ; page++) {
    const closed = await get(`?state=closed&per_page=100&page=${page}`);
    done += closed.filter((issue) => tasks.has(issue.number) && issue.state_reason === 'completed').length;
    if (closed.length < 100) return { done, all: tasks.size };
  }
}

const PAGES = [
  {
    file: 'site/index.html',
    share: (percent) => `${percent}%`,
    title: 'How much of the rewrite is done',
    text: (percent, done, all) => `${percent}, ${done} of ${all} tasks`,
    line: (done, all) => `${done} of ${all} tasks ${done === 1 ? 'is' : 'are'} done. The number follows <a href="${PLAN_URL}">the plan on GitHub</a>.`,
  },
  {
    file: 'site/de/index.html',
    share: (percent) => `${String(percent).replace('.', ',')} %`,
    title: 'Wie weit die Neufassung ist',
    text: (percent, done, all) => `${percent}, ${done} von ${all} Aufgaben`,
    line: (done, all) => `${done} von ${all} Aufgaben ${done === 1 ? 'ist' : 'sind'} erledigt. Die Zahl folgt <a href="${PLAN_URL}">dem Plan auf GitHub</a>.`,
  },
];

/** The page with the new numbers. */
function fill(old, { done, all }, words) {
  const percent = Math.floor((done / all) * 1000) / 10;
  const share = words.share(percent);
  const width = `${percent}%`;
  const html = `<!-- rewrite: written by scripts/rewrite-progress.mjs -->
      <div class="rewrite">
        <h3 id="rewrite-title">${words.title}</h3>
        <p class="share">${share}</p>
        <div class="tube" role="progressbar" aria-labelledby="rewrite-title" aria-valuemin="0" aria-valuemax="${all}" aria-valuenow="${done}" aria-valuetext="${words.text(share, done, all)}" style="--done: ${width}; --all: ${all}"><i></i></div>
        <p>${words.line(done, all)}</p>
      </div>
      <!-- /rewrite -->`;
  const page = old
    .replace(/<!-- rewrite: [^]*?<!-- \/rewrite -->/, () => html)
    .replace(/(<span data-rewrite>)[^<]*/g, (_, tag) => tag + share)
    .replace(/(<i data-rewrite-bar style="width:)[^"]*/g, (_, tag) => tag + width);
  if (!page.includes(html)) throw new Error(`The place for the numbers is missing in ${words.file}`);
  return page;
}

try {
  const numbers = await count();
  for (const words of PAGES) {
    const file = new URL(`../${words.file}`, import.meta.url);
    const old = await readFile(file, 'utf8');
    const page = fill(old, numbers, words);
    if (page !== old) await writeFile(file, page);
  }
  console.log(`Rewrite in Blood: ${numbers.done} of ${numbers.all} tasks`);
} catch (error) {
  console.warn(`The page keeps its last numbers. ${error.message}`);
}
