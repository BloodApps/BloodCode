# Contributing to BloodRunner

Thank you for helping. You do not have to write code: a clear bug report, a test on your hardware or a better sentence in the docs helps too.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Contributions are released under the [MIT license](LICENSE). The [guidelines for every BloodApps app](https://github.com/BloodApps/BloodApps.github.io/blob/main/GUIDELINES.md) hold here too.

## In short

1. [Open or pick an issue](#issue-first) before anything larger than a typo.
2. Make a branch called `issue-<number>-<short-name>`.
3. Change one thing, and [run the tests](#tests).
4. Open a pull request against `main` with `Closes #<number>`.

## Your first contribution

1. Look for an issue with the label [good first issue](https://github.com/BloodApps/BloodRunner/labels/good%20first%20issue) or [help wanted](https://github.com/BloodApps/BloodRunner/labels/help%20wanted).
2. Write a comment that you want to work on it, so that nobody does the same work twice.
3. Fork the repository and [set it up](#set-up).
4. If you get stuck, ask in the issue. Unfinished work is fine: open a draft pull request.

If you stop working on an issue, please say so. That is no problem at all.

## Issue first

Every change larger than a typo starts with an issue. This way we can agree on what to do before you spend time on it. A pull request without an issue may be closed with a request to open one.

You need no issue for typos, broken links and small wording fixes.

For larger changes, wait until the issue has the status **Todo**. It means that the maintainer agrees with the idea.

## Issue rules

Search the [open and closed issues](https://github.com/BloodApps/BloodRunner/issues?q=is%3Aissue) first. If yours is there, add your information or a thumbs-up instead of opening a new one.

- One problem or one idea per issue.
- Use the form that fits. Blank issues are turned off.
- Questions belong in [Discussions](https://github.com/BloodApps/BloodRunner/discussions).
- **Never report a security problem in an issue.** See [SECURITY.md](SECURITY.md).

**A good bug report** has:

- the version or commit, your system, graphics card with its memory, RAM and the model
- numbered steps that lead to the problem
- what you expected, and what happened instead
- the output of `bloodrunner doctor`

Remove private paths, names and chat text before you post logs or screenshots.

**A good feature request** has:

- the problem you have, before the solution you want
- an example of how you would use it
- other ways you have thought of or tried

### Types, status and labels

Every issue has a type and a status, which GitHub shows next to the text:

- **Epic:** a large goal with several issues below it
- **Story:** something people get from the app
- **Task:** necessary work that people do not see
- **Bug:** something does not work as it should
- **Subtask:** one step of a story, task or bug
- **Idea:** recorded, but not decided

What an issue waits for is under "Relationships" as "Blocked by". The priority and the expected effort are fields of the issue.

The maintainer sets all of these and the labels. The full list is in [.github/labels.yml](.github/labels.yml). Most of them are the same in every BloodApps repository.

| Group | Labels | Meaning |
|---|---|---|
| Type | `bug`, `enhancement`, `documentation`, `question`, `idea` | What it is. An `idea` is recorded, but not decided |
| Area | `area: app`, `area: engine`, `area: cli`, `area: api`, `area: installer`, `area: website`, `area: tools` | Which part it is about |
| Platform | `platform: windows`, `platform: macos`, `platform: linux` | Only happens on this system |
| Topic | `security`, `accessibility`, `breaking change`, `dependencies` | What to watch out for |
| Help | `good first issue`, `help wanted` | Contributors are welcome |
| Closed without work | `duplicate`, `wontfix` | |

### Triage

1. A new issue starts with the status **Backlog**.
2. The maintainer checks it, sets type, area and priority, and closes duplicates.
3. If something is missing, the maintainer asks in a comment. An issue without an answer may be closed after 30 days. It can be opened again when the information is there.
4. When it is clear and accepted, and nothing blocks it, it gets the status **Todo**. Anyone may work on it.
5. While somebody works on it, it is **In progress**, and with an open pull request **In review**.
6. `wontfix` comes with a reason.

This is a small project, so an answer can take some time.

## Set up

First install the hooks, once per clone. They stop a push that contains private data, and check the format of commit messages:

```sh
sh .githooks/install.sh
```

The [guidelines](https://github.com/BloodApps/BloodApps.github.io/blob/main/GUIDELINES.md#private-data) say what the check finds, what it cannot find and how to make an exception. CI runs it again, but then the data is public already.

The app (Electron and TypeScript) is in `app/`, the engine (Rust and Vulkan) is in `engine/`.

```sh
cd app
npm ci --ignore-scripts
npm run typecheck
npm run build
```

The engine compiles its shaders with glslang 16.6.0. Older versions, such as the 15.1 package in Ubuntu, fail to compile them. Point `BLOOD_GLSLANG` at the binary:

```sh
cd engine
BLOOD_GLSLANG=/path/to/glslang cargo build --release --locked
```

[Building from source](docs/building.md) covers complete packages for all systems. Read [Architecture](docs/architecture.md) before you change code. Its section [Rules to keep](docs/architecture.md#rules-to-keep) is binding. New names in the app follow the [blood vocabulary](docs/vocabulary.md).

## Tests

Run the tests of every part you changed:

| Part | Folder | Command |
|---|---|---|
| App and `bloodrunner` | `app/` | `npm test` |
| Engine | `engine/` | `BLOOD_GLSLANG=/path/to/glslang cargo test --locked` |

CI runs both, with the engine on Linux and Windows. macOS is [left out of CI for now](https://github.com/BloodApps/BloodApps.github.io/issues/44). Add a test for a bug you fix or a feature you add, where that is possible.

The tests do not run a real model. If your change affects answers, speed or memory, try it with a real model and name the model and the hardware in the pull request. If you cannot, say so.

## Texts in two languages

The [Blood window](docs/window.md) speaks English and German. Its texts are in `blood/catalogue`, not in the code that draws them. **Every new text needs both languages:** add a name to `Text` and the English and the German text to `Text.both`. Add new names at the end and point `TEXTS` at the last one, or the tests skip it. German uses Swiss spelling (ss, no ß) and says "du". Names of models and the names in the [blood vocabulary](docs/vocabulary.md) stay as they are. Put values into a text as `{name}`, the same ones in both languages. The tests fail for an empty text or different placeholders.

Command line output and logs stay English. The Electron app in `app/` is not translated.

## Branches

Name the branch `issue-<number>-<short-name>`, for example `issue-42-api-port`. Branch from the current `main`.

## Commits

Commit messages follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):

```
<type>(<scope>): <description>

<body: what changed and why>
```

| Type | Use for |
|---|---|
| `feat` | a new feature |
| `fix` | a bug fix |
| `perf` | a change that makes something faster or smaller |
| `refactor` | a code change that neither adds a feature nor fixes a bug |
| `docs` | documentation only |
| `test` | tests only |
| `build` | packaging, installers, dependencies |
| `ci` | GitHub workflows |
| `style` | formatting only |
| `revert` | taking back an earlier commit |
| `chore` | anything else |

The scope is optional: `app`, `engine`, `installer` or `site`. Write the description in the imperative, start it in lower case, leave out the final period and keep the whole line within 72 characters. A hook checks the format.

A breaking change gets a `!` after the type or scope and a `BREAKING CHANGE:` footer.

```
feat(engine): load Qwen 4 GGUF files from a path
fix(app): keep the API setting when the port is busy
```

## Pull requests

- One topic per pull request, based on `main`.
- Link the issue with `Closes #<number>`.
- The title follows the same format as a commit message, because it becomes the commit message on `main`.
- Say what changed, why, how you checked it and what you could not test. Name the hardware if you ran a model.
- Update the docs if you change what they describe.
- Add a line to the changelog, see below.
- Do not add model files, build output, secrets or private data.

CI must pass and all review comments must be resolved. **Only the maintainer merges**, always as a squash merge.

### AI-assisted contributions

You may use AI tools. You are the author, so:

- read and understand every line before you open the pull request
- run the tests and try the change yourself
- say in the pull request that you used AI, and for what

Pull requests and issues that nobody has read or tested will be closed.

## Changelog

[CHANGELOG.md](CHANGELOG.md) follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). A pull request that changes what a user sees adds a line under `Unreleased`, in the group `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` or `Security`. Write it for users, not for developers.

For a release, `Unreleased` becomes a section with the version and date, and a new empty `Unreleased` goes above it. Versions follow [Semantic Versioning](https://semver.org/) and match `app/package.json` and `engine/Cargo.toml`. [Releasing](docs/releasing.md) has all the steps.
