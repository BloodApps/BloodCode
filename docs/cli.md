# The bloodcode command

`bloodcode` does from a terminal what the app does for models, settings and the local API. Without words behind it, it opens the app. It works while the app is running, and without it.

> New in BloodCode. It has automated tests, which run on Linux. It is untested on Windows and macOS.

## Get it

The installers add `bloodcode` on Linux and Windows. Open a new terminal after installing. On a Mac, `install.sh` adds it too and says where.

If you dragged the app from a `.dmg` to Applications, run this once and open a new terminal:

```sh
mkdir -p ~/.local/bin && ln -s /Applications/BloodCode.app/Contents/Resources/bin/bloodcode ~/.local/bin/bloodcode && echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
```

If another program called `bloodcode` comes first on your PATH, the installer prints the full path of this one.

## Commands

| Command | What it does |
|---|---|
| `bloodcode launch` | Asks for a model, context size and port, downloads the model if needed and starts the [local API](local-api.md) |
| `bloodcode launch --model M --variant V --context 64k --port 9000` | The same without questions |
| `bloodcode launch --status`, `bloodcode launch --stop` | Show or stop the local API |
| `bloodcode connect` | List the programs it can set up |
| `bloodcode connect opencode` | Add BloodCode to opencode. It shows what it will write and asks first |
| `bloodcode models` | List the models and versions. `*` marks the one in use |
| `bloodcode models use M [V]` | Choose the chat model |
| `bloodcode models download M [V]` | Download. Ctrl+C pauses, `--background` returns at once |
| `bloodcode models pause M [V]` | Pause a download |
| `bloodcode models remove M [V]` | Delete a model. It asks first, `--yes` skips the question |
| `bloodcode models import PATH` | Add a [model file of your own](models.md#your-own-gguf-files). `--name NAME` sets its name |
| `bloodcode models rename ID NAME` | Rename an imported model |
| `bloodcode downloads` | Show unfinished downloads |
| `bloodcode settings` | Show all settings |
| `bloodcode settings get KEY` | Show one setting |
| `bloodcode settings set KEY VALUE` | Change a setting |
| `bloodcode settings reset KEY` | Go back to the default |
| `bloodcode status` | Show the app, the model, the API and the folders |
| `bloodcode doctor` | Check the engine, the models folder, the port and the graphics card |
| `bloodcode help [COMMAND]`, `bloodcode --version` | Help and version |

`M` is a model and `V` a version, as `bloodcode models` shows them, in any case. See [Models](models.md).

All commands take `--output json`. The exit code is 0 for done, 1 for failed, 2 for wrong usage and 130 for interrupted.

### More options

| Command | Option | What it does |
|---|---|---|
| `launch` | `--idle MIN` | Unload the model after this many minutes without requests, 0 for never |
| `launch` | `--yes` | Ask nothing, and allow a download |
| `launch` | `--no-tui` | Ask nothing |
| `launch` | `--plan` | Show what would happen and change nothing |
| `connect opencode` | `--write` | Write without asking |
| `connect opencode` | `--check` | Send the running API one test request with a tool |

### Example

```sh
bloodcode models download qwen4-35b-a3b q4_k_m
bloodcode settings set localApiPort 9000
bloodcode launch --model qwen4-35b-a3b --variant q4_k_m --context 64k
bloodcode connect opencode
bloodcode launch --status
bloodcode launch --stop
```

## Where the API runs

- **The app is running:** `launch` starts the API inside the app and turns **Bloodline (local API)** on. The API ends when you quit the app.
- **The app is not running:** `bloodcode` starts the API on its own. It keeps running after `bloodcode` ends, also when you open and quit the app, until `bloodcode launch --stop`.

`launch` uses your `context`, `idleMins` and `localApiPort` settings unless you pass `--context`, `--idle` or `--port`. When it asks its questions, the model you pick also becomes the chat model of the app.

## Settings

`bloodcode settings` shows the current values and a short help text.

| Key | Values | Default |
|---|---|---|
| `modelsDir` | an existing folder | [depends on the system](faq.md#where-are-my-models-and-chats) |
| `maxSpeed` | on, off | on |
| `localApi` | on, off | off |
| `localApiPort` | 1 to 65535 | 8787 |
| `agentBrowser` | hidden, visible | hidden |
| `agentSearch` | duckduckgo, bing, brave | duckduckgo |
| `agentWorkspace` | read-only in `bloodcode` | `BloodCode` in your documents folder |
| `model` | a model ID | none |
| `context` | 4096 to 1048576 in fixed steps, also as `64k` | 32768 |
| `idleMins` | 0, 5, 15, 30, 60 | 15 |
| `adrenaline` | on, off | on |
| `effort` | off, low, high, xhigh | off |
| `thinkLimit` | short, medium, long, none | medium |
| `researchLimit` | quick, balanced, deep | balanced |
| `voice` | off, base, small, turbo | off |
| `voiceLang` | auto or a language code such as `de` | auto |
| `theme` | dark, light | dark |
| `videoFormat` | tiktok, youtube, square | tiktok |
| `videoLength` | auto, or 1 to 300 seconds | 5 |
| `videoVoice` | off, us-male, us-female, uk-male, uk-female | off |
| `videoSound` | on, off | on |

Pause your downloads before you change `modelsDir`. The files are not moved.

## In scripts

Without a terminal, `bloodcode` never asks. `launch` takes the options and your settings, `models remove` needs `--yes`, and `connect opencode` needs `--write`.

## What it does not do

Chats, skills, the PIN and erasing everything, the agent's permission mode and its folder, the list of further versions on Hugging Face, app updates and the choice of microphone are only in the app. For the permission mode and the folder this is [on purpose](architecture.md#rules-to-keep).

An in-app update on a Mac, or of a Windows install from the zip, does not add `bloodcode` to your PATH. On a Mac, run the line [above](#get-it). On Windows, run the installer again.
