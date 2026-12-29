# Building from source

There is no release yet, so building is the only way to get BloodRunner. The builds run on the system they are for: Linux builds on Linux, Windows builds on Windows, Mac builds on a Mac.

| System | You get | How well tested |
|---|---|---|
| Linux x64 | An installed app, or a `.run` file and a `.tar.gz` | CI builds and tests the engine and tests the app code |
| Windows x64 | A `.zip`, and an installer if Inno Setup 6 is there | CI builds and tests the engine only |
| macOS, Apple Silicon | A `.dmg` | CI builds and tests the engine only |

## Get the source

```sh
git clone https://github.com/jonathansigg/BloodRunner.git
cd BloodRunner
```

## Linux

You need x64 Linux with glibc 2.35 or newer, a CPU with AVX2, `curl`, `unzip` and a C compiler.

| Distribution | Command |
|---|---|
| Ubuntu, Debian | `sudo apt install curl unzip build-essential` |
| Fedora | `sudo dnf install curl unzip gcc` |
| Arch | `sudo pacman -S curl unzip base-devel` |

Build and install in one step, without a clone:

```sh
curl -fsSL https://github.com/jonathansigg/BloodRunner/raw/main/install.sh | LMX_FROM_SOURCE=1 sh
```

Or from your clone, with your own changes:

```sh
LMX_FROM_SOURCE=1 LMX_SRC="$PWD" sh install.sh
```

The script installs Rust with rustup if `cargo` is missing. If Node.js 18 or newer or glslang are missing, it downloads them for this build only. On systems that block app sandboxes through AppArmor, it asks before it adds a rule with `sudo`.

The app goes to `~/.local/share/BloodRunner/app`, and the commands `bloodrunner` and `lmx` go to `~/.local/bin`.

To build the installer files without installing, you need Rust, Node.js and glslang 16.6.0:

```sh
LMX_GLSLANG=/path/to/glslang bash scripts/package-linux.sh
```

They land in `release/`: `BloodRunner-linux-x64.run`, `BloodRunner-linux-x64.tar.gz` and a checksum.

## Windows

1. Install [Rust](https://rustup.rs), [Node.js](https://nodejs.org) and the [Vulkan SDK](https://vulkan.lunarg.com/sdk/home#windows). The build takes glslang from the SDK. If that version fails to compile the shaders, see [glslang](#glslang).
2. Optional: install [Inno Setup 6](https://jrsoftware.org/isinfo.php) to also get an installer.
3. Open PowerShell in the source folder and run:

```powershell
powershell -ep bypass -file scripts\package-windows.ps1
```

The files land in `release\`: `BloodRunner-windows-x64.zip`, with Inno Setup also `BloodRunner-Win64-Setup.exe`, and a checksum for each.

Run the setup file, or install the zip like this:

```powershell
$env:LMX_ZIP = "$PWD\release\BloodRunner-windows-x64.zip"
powershell -ep bypass -file install.ps1
```

The app goes to `%LOCALAPPDATA%\Programs\BloodRunner`. No administrator rights are needed.

## macOS

You need a Mac with Apple Silicon, macOS 13 or newer, Rust, Node.js, Apple's command line tools (`xcode-select --install`) and glslang 16.6.0.

```sh
LMX_GLSLANG=/path/to/glslang bash scripts/package-macos.sh
LMX_DMG="$PWD/release/BloodRunner-macos-arm64.dmg" sh install.sh
```

The first command builds `release/BloodRunner-macos-arm64.dmg`, the second one installs it to `/Applications` and adds `lmx`. Without a certificate the app gets an ad hoc signature.

## glslang

The engine compiles its shaders with [glslang 16.6.0](https://github.com/KhronosGroup/glslang/releases/tag/16.6.0). Older versions, such as the 15.1 package in Ubuntu, fail. Point `LMX_GLSLANG` at the binary. CI and the Linux installer use the same version.

## Development setup

App (TypeScript, Electron):

```sh
cd app
npm ci --ignore-scripts
npm run typecheck
npm test
```

Engine (Rust, Vulkan):

```sh
cd engine
export LMX_GLSLANG=/path/to/glslang
cargo build --release --locked
cargo test --locked
```

`npm test` builds the app and tests the control socket, `lmx` and the opencode config. The tests need no model and no graphics card.

You can run `lmx` straight from the checkout after `npm run build`. Set `LMX_PROFILE` to a scratch folder so that it does not touch your real settings:

```sh
LMX_PROFILE=/tmp/bloodrunner-dev node app/dist/main/cli.js status
```

In a checkout, `lmx` uses the engine in `engine/target/release/` and the models in `models/`, unless you set `LMX_ENGINE` or `LMX_MODELS`.

Electron is not an npm dependency. The packaging scripts download a pinned version and check its checksum. To see a change in the real app, build a package and install it.

## Script options

These environment variables change what the scripts do:

| Variable | Used by | What it does |
|---|---|---|
| `LMX_FROM_SOURCE=1` | `install.sh` on Linux | Build instead of downloading a release |
| `LMX_SRC` | `install.sh` on Linux | Build this source folder |
| `LMX_BRANCH` | `install.sh` on Linux | Build this branch instead of `main` |
| `LMX_REPO` | `install.sh`, `install.ps1` | Use this GitHub repository, for example your fork |
| `LMX_TARBALL`, `LMX_DMG`, `LMX_ZIP` | the installers on Linux, macOS, Windows | Install this local file |
| `LMX_INSTALL_DIR` | the installers | Install to this folder |
| `LMX_NO_LAUNCH=1` | the installers | Do not open the app at the end |
| `LMX_NO_SUDO=1` | `install.sh` on Linux | Do not offer the AppArmor rule |
| `LMX_GLSLANG` | all builds | Path of glslang |
| `LMX_OUT` | `package-linux.sh`, `package-macos.sh` | Output folder, `release/` by default |
| `LMX_SKIP_BUILD=1` | `package-linux.sh`, `package-macos.sh` | Package what is already built |

## Uninstall

| System | How |
|---|---|
| Linux | `sh ~/.local/share/BloodRunner/app/uninstall.sh` |
| macOS | `bash /Applications/BloodRunner.app/Contents/Resources/uninstall.sh` |
| Windows | Windows Settings > Apps > BloodRunner > **Uninstall** |

It asks before it deletes your models, chats and settings, and keeps them by default. If you share a models folder with LocalMaxxer, keep them.
