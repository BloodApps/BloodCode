# Architecture

This page is for contributors. It explains how the parts fit together and which rules a change must not break.

## Overview

BloodCode has two programs and one command:

- **The app** (`app/`): an Electron app in TypeScript. It has the window, the chats, settings, downloads, pulses (`jobs` in the code) and the agent's browser.
- **The engine** (`engine/`): `blood-engine`, a Rust program that loads the models and computes the answers on the GPU and CPU.
- **`bloodcode`**: a command line that runs the app's code without a window.

```
 window (renderer) <-- IPC --> app (main process) <-- frames on stdin/stdout --> blood-engine serve
                                      |
                                      |-- starts --> blood-engine api        <-- HTTP -- other programs
                                      |-- starts --> blood-engine download
                                      |
                                control socket
                                      |
                                  bloodcode  (without the app, it does the work and starts the engine itself)
```

## Folders

| Path | What is in it |
|---|---|
| `app/src/main/` | Electron main process and `bloodcode` |
| `app/src/renderer/` | The window: chat, settings, pulses, images, video |
| `app/ui/` | HTML, CSS and the logo |
| `app/test/` | Tests for `bloodcode`, the control socket, the opencode config and parts of the window |
| `engine/src/` | The engine |
| `engine/shaders/` | Vulkan compute shaders, compiled by `engine/build.rs` |
| `scripts/` | Packaging for each system and the progress of the rewrite that the website shows |
| `install.*`, `uninstall*` | Installers and uninstallers |
| `assets/` | Pictures for the README and the docs |
| `site/` | The texts and pictures of the website, https://bloodcode.bloodapps.org/, in English and in German (`de/`). `site/build.sh` adds the menu, footer, theme, fonts, Bloody and the blood between the pages from `web/` in BloodTheme, at the commit it pins. Try it with `sh site/build.sh _site`. Cloudflare puts it online with `wrangler.jsonc`. |
| `site-old/` | The page that forwards from the old address of the website on GitHub Pages |
| `.github/` | CI, release builds, labels, issue forms, branch rules |

### Important files in the app

| File | Job |
|---|---|
| `main.ts` | Starts everything and answers the window |
| `control.ts` | The operations that change settings, models and the API, and the control socket |
| `controlTypes.ts` | The list of operations, their arguments and results |
| `settings.ts` | All settings with types, limits and defaults, and the folders |
| `downloads.ts` | The model list with pinned files, and the downloads |
| `knownBuilds.ts` | The uncensored builds |
| `localModels.ts`, `gguf.ts` | Import of GGUF files |
| `engine.ts` | The engine process for the chat |
| `apiServer.ts` | The engine process for the local API |
| `cli.ts`, `cli*.ts` | `bloodcode` |
| `opencode.ts` | Changes the opencode config |
| `vault.ts` | PIN and encryption |
| `migrate.ts` | Takes over the folders of BloodRunner, the old name of the app |
| `agentBrowser.ts` | The browser the AI uses |
| `pcOverlay.ts` | The floating window of PC Runner |
| `renderer/cells.ts` | The 3D blood cells of the loading bars. They must not use WebGL, because the model needs the graphics card |

### Important files in the engine

| File | Job |
|---|---|
| `main.rs` | Commands of the engine and the messages of `serve` |
| `api.rs` | The local HTTP API |
| `ipc.rs` | Frames on stdin and stdout |
| `runtime.rs`, `model.rs`, `gmodel.rs` | Loading models and writing answers |
| `deepseek/` | DeepSeek V4.1 Flash |
| `gpu.rs`, `kernels.rs` | Vulkan, and the math on the CPU |
| `gguf.rs`, `quant.rs`, `local.rs` | GGUF files, number formats, checks for imported files |
| `tools.rs` | The agent's tools and when they need approval |
| `desktop*.rs` | PC Runner on each system |
| `fetch.rs` | Downloads |
| `image.rs`, `whisper.rs`, `tts.rs` | Images, speech to text, text to speech |

## How the parts talk

### App and engine

The app starts `blood-engine serve` and exchanges JSON messages with it over stdin and stdout. Each message is a frame: 4 bytes with the length (little endian), then the JSON as UTF-8, at most 16 MB. If the engine ends unexpectedly, the app starts it again, up to five times.

### Local API

The API is a second engine process, `blood-engine api`, with its own copy of the model. It listens on `127.0.0.1` only. If the app starts it, it ends with the app. If `bloodcode` starts it, it runs on its own, and `api.json` in the settings folder records it so that the app and later `bloodcode` calls find it.

### Downloads

Each download is its own process, `blood-engine download`, with a job file in the folder `downloader` of the settings folder. It goes on when the app closes.

The engine that is being rewritten in [Blood](building.md#blood-code) keeps these files, so each can resume what the other started. It transfers them with Blood's own HTTP client and TLS 1.3, where the released Rust engine starts `curl` or `wget`. So for the Blood engine:

- The server's certificate and the name in it are checked against the certificates that the system trusts, and no setting turns this off. `SSL_CERT_FILE` and `CURL_CA_BUNDLE` are not read: a certificate authority of your own must be installed in the system.
- A server that offers only TLS 1.2 or older is not reached.
- There is no proxy support: `HTTPS_PROXY` and the proxy settings of the system are not read.
- Redirects are followed only to HTTPS addresses. A request carries no cookie, password or token.

### App and terminal command

`bloodcode` connects to the control socket: `control.sock` in the settings folder, or a named pipe on Windows. Messages are JSON, one per line.

- **The app is running:** it answers, and does the work itself.
- **The app is not running:** `bloodcode` does the work with the same code. It holds the socket only while it changes something.

Both sides build the same objects with `createCore()` and run the same operations in the class `Control`.

## Rules to keep

These rules prevent lost settings, broken downloads and security problems. A pull request that breaks one of them will not be merged.

1. **One writer.** `settings.json`, `catalog.json`, `local-models.json` and the download jobs have exactly one writer: the process that holds the control socket in `control.ts`. Do not write these files from anywhere else. Add an operation to `Control` instead.
2. **`bloodcode` must not change the agent's permission mode or its folder.** Any program can run `bloodcode`, so it must not be able to give the AI more rights. That is why `agentWorkspace` is read-only in `settings.ts` and the permission mode is not a setting there.
3. **The API stays local.** It listens on `127.0.0.1` and refuses requests from web pages. The engine never runs the tool calls that it returns.
4. **The control socket stays private.** Only the user's own account may open it. See `readyFolder` and `mustBePrivate` in `control.ts`.
5. **Built-in downloads are pinned.** Each file has an exact revision, its size and its SHA-256.
6. **Old names that stay.** The app was called BloodRunner. The control socket greeting and pipe name, the PIN check value, the note of a pending wipe, the macOS bundle id and an existing opencode entry keep that name, because stored data or a running old app depend on them. `migrate.ts` moves the old folders.
7. **Names.** After the first release, `bloodcode`, `blood-engine` and the `BLOOD_*` environment variables keep their names, because scripts of users depend on them. New features follow the [blood vocabulary](vocabulary.md).

## Adding things

**A setting:** add it to `SPECS` in `settings.ts` with a type, limits, a default and a help text. `bloodcode settings` then shows it. Add the control in the window and a row in [cli.md](cli.md#settings).

**An operation for `bloodcode`:** add it to `Ops` in `controlTypes.ts`, to `SHAPES` and `Control` in `control.ts`, then call it in `cli.ts`. Add a test in `app/test/`.

**A download of a supported model:** add the version to `downloads.ts` or `knownBuilds.ts` with its revision, sizes and checksums, and to the table in [models.md](models.md).

**A new model architecture:** this needs work in the engine. Open a model support request first, so that we can talk about it.

## Tests

| Command | Folder | What it covers |
|---|---|---|
| `npm test` | `app/` | Type check, build, `bloodcode`, control socket, opencode config |
| `cargo test --locked` | `engine/` | API, GGUF import, number formats and more |

They run without a model. They do not show whether a real model gives good answers, so say in your pull request what you tried on real hardware. [Building](building.md#development-setup) explains the setup.
