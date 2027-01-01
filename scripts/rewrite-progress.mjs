// Writes into site/index.html how much of the rewrite in Blood is done. It runs before the website goes online.
//
//   node scripts/rewrite-progress.mjs
//
// The tasks are the list in issue #21. A task counts when its issue is closed as completed.
// If GitHub does not answer, the page keeps its last numbers.
import { readFile, writeFile } from 'node:fs/promises';

const PLAN = 21;
const PAGE = new URL('../site/index.html', import.meta.url);
const { GITHUB_API_URL: api = 'https://api.github.com', GITHUB_REPOSITORY: repo = 'BloodApps/BloodCode', GITHUB_TOKEN: token } = process.env;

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

function block({ done, all }) {
  const percent = `${Math.floor((done / all) * 1000) / 10}%`;
  return {
    percent,
    html: `<!-- rewrite: written by scripts/rewrite-progress.mjs -->
      <div class="rewrite">
        <h3 id="rewrite-title">How much of the rewrite is done</h3>
        <p class="share">${percent}</p>
        <div class="tube" role="progressbar" aria-labelledby="rewrite-title" aria-valuemin="0" aria-valuemax="${all}" aria-valuenow="${done}" aria-valuetext="${percent}, ${done} of ${all} tasks" style="--done: ${percent}; --all: ${all}"><i></i></div>
        <p>${done} of ${all} tasks ${done === 1 ? 'is' : 'are'} done. The number follows <a href="https://github.com/BloodApps/BloodCode/issues/${PLAN}">the plan on GitHub</a>.</p>
      </div>
      <!-- /rewrite -->`,
  };
}

try {
  const numbers = await count();
  const { percent, html } = block(numbers);
  const old = await readFile(PAGE, 'utf8');
  const page = old
    .replace(/<!-- rewrite: [^]*?<!-- \/rewrite -->/, () => html)
    .replace(/(<span data-rewrite>)[^<]*/g, (_, tag) => tag + percent)
    .replace(/(<i data-rewrite-bar style="width:)[^"]*/g, (_, tag) => tag + percent);
  if (!page.includes(html)) throw new Error('The place for the numbers is missing in site/index.html');
  if (page !== old) await writeFile(PAGE, page);
  console.log(`Rewrite in Blood: ${numbers.done} of ${numbers.all} tasks, ${percent}`);
} catch (error) {
  console.warn(`The page keeps its last numbers. ${error.message}`);
}
