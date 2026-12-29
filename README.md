<p align="center">
  <img src="app/ui/logo.svg" width="112" alt="BloodRunner logo">
</p>

<h1 align="center">BloodRunner</h1>

<p align="center">
  A free desktop app that runs large Mixture-of-Experts AI models on your own computer, built for graphics cards with 8 GB of memory.
</p>

<p align="center">
  <a href="https://github.com/jonathansigg/BloodRunner/actions/workflows/ci.yml"><img src="https://github.com/jonathansigg/BloodRunner/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
</p>

<p align="center">
  <a href="https://jonathansigg.github.io/BloodRunner/">Website</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="https://github.com/jonathansigg/BloodRunner/discussions">Discussions</a>
</p>

![The chat in BloodRunner](assets/screens/chat.png)

BloodRunner is an independent project based on [LocalMaxxer](https://github.com/LocalMaxxer/LocalMaxxer) 0.3.0. It adds a local API for other programs, a terminal command and support for your own model files.

## Project status

BloodRunner is young. Please read this before you install it.

- **There is no release yet.** Ready installers do not exist. You have to [build it from source](#install). The first release will be 0.4.0.
- **The new features need testing.** The local API with tool calls, GGUF import, the uncensored builds, the opencode button, `lmx` and the IQ1 formats have automated tests. They have not been fully verified with real models. `lmx` is untested on Windows and macOS.
- **The speed numbers are not ours.** The LocalMaxxer project measured them for its version 0.3.0. We have not repeated the measurements.

Reports from real hardware help a lot, including reports that something works. Share them in [Discussions](https://github.com/jonathansigg/BloodRunner/discussions).

## Features

- **Chat** with Qwen 4 35B-A3B, DeepSeek V4.1 Flash or LFM2.5 8B-A1B, with attachments, voice typing and [skills](docs/features.md#skills).
- **Agent tools** that read and write files, run commands, use a browser and search the web.
- **PC Runner**: Qwen 4 opens apps, clicks and types on your computer while you watch.
- **Images** with Qwen-Image-2.1 Turbo, and **videos** that Qwen 4 writes as code and the app renders to MP4.
- **Jobs** that run a prompt on a schedule.
- **App lock**: chats and jobs encrypted on disk with a key made from your PIN.
- **No account and no cloud.** After a model is downloaded, chatting works offline. See [when the app goes online](docs/faq.md#does-bloodrunner-send-my-data-anywhere).

New in BloodRunner:

- **[Local API](docs/local-api.md)**: an OpenAI-compatible API with tool calls, for programs on the same computer.
- **[`lmx`](docs/lmx.md)**: models, settings and the local API from a terminal.
- **[opencode](docs/local-api.md#opencode)**: one button or one command adds your models to the opencode coding agent.
- **[Your own model files](docs/models.md#your-own-gguf-files)**: import Qwen 4 GGUF files that are already on your disk.
- **[Uncensored Qwen 4 builds](docs/models.md#uncensored-qwen-4-builds)** as downloads, and support for the IQ1_S and IQ1_M formats.

The engine is written in Rust and uses Vulkan. It needs no CUDA, no ROCm and no Python. [How it works](docs/how-it-works.md) explains how a model that is larger than your graphics memory can still run at a useful speed.

## Requirements

| | Windows and Linux | Mac |
|---|---|---|
| **Graphics** | NVIDIA or AMD with 4 GB and Vulkan 1.3 drivers. Better: 8 GB | Apple Silicon, M1 or newer |
| **Memory** | 8 GB of RAM. Better: 32 GB | 8 GB of unified memory |
| **System** | Windows 10 or 11, or x64 Linux with glibc 2.35 or newer (Ubuntu 22.04+, Debian 12+, Fedora 36+) | macOS 13 or newer |
| **CPU** | With AVX2: Intel Core 4th gen or newer, or any AMD Ryzen | Included |
| **Storage** | SSD with 5 to 49 GB for LFM2.5 or Qwen 4, 236 GB for DeepSeek | SSD with 5 to 49 GB |
| **DeepSeek** | 8 GB graphics card, 16 GB of RAM, NVMe drive | Not available |

[Which model fits my computer?](docs/models.md#which-model-fits)

## Install

There is no release yet, so every way to install BloodRunner builds it from source.

### Linux

You need `curl`, `unzip` and a C compiler (Ubuntu and Debian: `sudo apt install unzip build-essential`). The script fetches Rust, Node.js and glslang if they are missing, builds the app and installs it for your user.

```sh
curl -fsSL https://github.com/jonathansigg/BloodRunner/raw/main/install.sh | LMX_FROM_SOURCE=1 sh
```

Then open BloodRunner from the app menu, or run `bloodrunner`.

### Windows

Install [Rust](https://rustup.rs), [Node.js](https://nodejs.org) and the [Vulkan SDK](https://vulkan.lunarg.com/sdk/home#windows). Then open PowerShell in a copy of the source:

```powershell
powershell -ep bypass -file scripts\package-windows.ps1
$env:LMX_ZIP = "$PWD\release\BloodRunner-windows-x64.zip"
powershell -ep bypass -file install.ps1
```

### macOS

Install Rust, Node.js and glslang 16.6.0. Then, in a copy of the source:

```sh
LMX_GLSLANG=/path/to/glslang bash scripts/package-macos.sh
LMX_DMG="$PWD/release/BloodRunner-macos-arm64.dmg" sh install.sh
```

[Building from source](docs/building.md) has the details, the options and how to uninstall.

## Quick start

### The app

1. Open BloodRunner. On the first start it measures your hardware and marks the model that fits best.
2. Download that model. The smallest one is 5.2 GB.
3. Write a message. The first answer takes longer, because the model has to load.

Agent tools are off until you turn them on. **When they are on, the default permission mode is Bypass: the AI edits files and runs commands without asking.** Choose **Ask first** in the permissions menu under the message box if you want to approve each action. Read more in [Agent tools](docs/features.md#agent-tools).

### The local API

Turn on **Settings > Model & memory > Allow local API**, or run `lmx launch`. Then:

```sh
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model": "qwen4-35b-a3b", "messages": [{"role": "user", "content": "Say hello."}]}'
```

The API listens on `127.0.0.1` only and has no password. [Local API](docs/local-api.md) lists the options and limits.

### The terminal

```sh
lmx models                                  # what is there and what is installed
lmx models download qwen4-35b-a3b q4_k_m    # 32.9 GB, Ctrl+C pauses
lmx launch                                  # asks for model, context size and port
lmx doctor                                  # checks the engine, folders, port and graphics card
```

### opencode

With the API running:

```sh
lmx connect opencode
```

It shows what it will write and asks first. Restart opencode and pick the model with `/models`.

## Coming from LocalMaxxer

BloodRunner has its own folders, so you can have both apps installed. It does not pick up LocalMaxxer's settings, chats or models by itself.

You can keep your downloaded models. Choose the old folder under **Settings > Storage > Model files folder**, or use `lmx`:

| System | Command |
|---|---|
| Linux | `lmx settings set modelsDir ~/.local/share/LocalMaxxer/models` |
| macOS | `lmx settings set modelsDir ~/Library/Application\ Support/LocalMaxxer/models` |
| Windows (PowerShell) | `lmx settings set modelsDir "$env:LOCALAPPDATA\LocalMaxxer\models"` |

Two things to know:

- Both apps then share one folder, so deleted models are gone for both. This happens when you delete a model, when you use **Erase everything**, after three wrong PINs, and when you uninstall and agree to delete the models. To be safe, copy the folder instead.
- Chats and settings cannot be imported. "PC Maxxer" is now called "PC Runner".

## Documentation

| Page | What is in it |
|---|---|
| [Features](docs/features.md) | Chat, tools, PC Runner, video, images, jobs, app lock |
| [Models](docs/models.md) | Models, sizes, which one fits, your own files |
| [Local API](docs/local-api.md) | Setup, options, opencode, limits |
| [lmx](docs/lmx.md) | All terminal commands and settings |
| [How it works](docs/how-it-works.md) | The engine, Turbo, speed numbers and tips |
| [FAQ](docs/faq.md) | Short answers, folders, privacy |
| [Building](docs/building.md) | All platforms, development setup, uninstall |
| [Architecture](docs/architecture.md) | For contributors: how the parts fit together |
| [Releasing](docs/releasing.md) | For the maintainer |
| [Changelog](CHANGELOG.md) | What changed |

## Contributing

Bug reports, tests on real hardware, documentation and code are all welcome. Please open or pick an issue before you start on anything larger than a typo. [CONTRIBUTING.md](CONTRIBUTING.md) explains the rules and how to set up the project. A good place to start is the label [good first issue](https://github.com/jonathansigg/BloodRunner/labels/good%20first%20issue).

- Questions: [SUPPORT.md](SUPPORT.md)
- Security problems: [SECURITY.md](SECURITY.md). Please do not open a public issue for them.
- Behavior: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

## Credits

BloodRunner is built on [LocalMaxxer](https://github.com/LocalMaxxer/LocalMaxxer) 0.3.0, released under the MIT license. The engine, the app and most features come from that project. Thank you to its author. BloodRunner is not affiliated with LocalMaxxer, so please report BloodRunner problems here and not there.

Thanks also to the people who make and publish the models: Qwen, DeepSeek, Liquid AI, ggml-org, Unsloth, RadixArk, SC117, Abiray, whisper.cpp and Kokoro. Each model has its own license.

## License

[MIT](LICENSE)
