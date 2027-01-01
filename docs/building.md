# Building from source

There is no release yet, so building is the only way to get BloodCode. The builds run on the system they are for: Linux builds on Linux, Windows builds on Windows, Mac builds on a Mac.

| System | You get | How well tested |
|---|---|---|
| Linux x64 | An installed app, or a `.run` file and a `.tar.gz` | CI builds and tests the engine and tests the app code |
| Windows x64 | A `.zip`, and an installer if Inno Setup 6 is there | CI builds and tests the engine only |
| macOS, Apple Silicon | A `.dmg` | [Not checked by CI for now](https://github.com/BloodApps/BloodApps.github.io/issues/44) |

## Get the source

```sh
git clone https://github.com/BloodApps/BloodCode.git
cd BloodCode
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
curl -fsSL https://github.com/BloodApps/BloodCode/raw/main/install.sh | BLOOD_FROM_SOURCE=1 sh
```

Or from your clone, with your own changes:

```sh
BLOOD_FROM_SOURCE=1 BLOOD_SRC="$PWD" sh install.sh
```

The script installs Rust with rustup if `cargo` is missing. If Node.js 18 or newer or glslang are missing, it downloads them for this build only. On systems that block app sandboxes through AppArmor, it asks before it adds a rule with `sudo`.

The app goes to `~/.local/share/BloodCode/app`, and the command `bloodcode` goes to `~/.local/bin`.

To build the installer files without installing, you need Rust, Node.js and glslang 16.6.0:

```sh
BLOOD_GLSLANG=/path/to/glslang bash scripts/package-linux.sh
```

They land in `release/`: `BloodCode-linux-x64.run`, `BloodCode-linux-x64.tar.gz` and a checksum.

## Windows

1. Install [Rust](https://rustup.rs), [Node.js](https://nodejs.org) and the [Vulkan SDK](https://vulkan.lunarg.com/sdk/home#windows). The build takes glslang from the SDK. If that version fails to compile the shaders, see [glslang](#glslang).
2. Optional: install [Inno Setup 6](https://jrsoftware.org/isinfo.php) to also get an installer.
3. Open PowerShell in the source folder and run:

```powershell
powershell -ep bypass -file scripts\package-windows.ps1
```

The files land in `release\`: `BloodCode-windows-x64.zip`, with Inno Setup also `BloodCode-Win64-Setup.exe`, and a checksum for each.

Run the setup file, or install the zip like this:

```powershell
$env:BLOOD_ZIP = "$PWD\release\BloodCode-windows-x64.zip"
powershell -ep bypass -file install.ps1
```

The app goes to `%LOCALAPPDATA%\Programs\BloodCode`. No administrator rights are needed.

## macOS

You need a Mac with Apple Silicon, macOS 13 or newer, Rust, Node.js, Apple's command line tools (`xcode-select --install`) and glslang 16.6.0.

```sh
BLOOD_GLSLANG=/path/to/glslang bash scripts/package-macos.sh
BLOOD_DMG="$PWD/release/BloodCode-macos-arm64.dmg" sh install.sh
```

The first command builds `release/BloodCode-macos-arm64.dmg`, the second one installs it to `/Applications` and adds `bloodcode`. Without a certificate the app gets an ad hoc signature.

## glslang

The engine compiles its shaders with [glslang 16.6.0](https://github.com/KhronosGroup/glslang/releases/tag/16.6.0). Older versions, such as the 15.1 package in Ubuntu, fail. Point `BLOOD_GLSLANG` at the binary. CI and the Linux installer use the same version.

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
export BLOOD_GLSLANG=/path/to/glslang
cargo build --release --locked
cargo test --locked
```

`npm test` builds the app and tests the control socket, `bloodcode` and the opencode config. The tests need no model and no graphics card.

You can run `bloodcode` straight from the checkout after `npm run build`. Set `BLOOD_PROFILE` to a scratch folder so that it does not touch your real settings:

```sh
BLOOD_PROFILE=/tmp/bloodcode-dev node app/dist/main/cli.js status
```

In a checkout, `bloodcode` uses the engine in `engine/target/release/` and the models in `models/`, unless you set `BLOOD_ENGINE` or `BLOOD_MODELS`.

Electron is not an npm dependency. The packaging scripts download a pinned version and check its checksum. To see a change in the real app, build a package and install it.

## Blood code

BloodCode will be rewritten step by step in [Blood](https://blood-lang.org/) ([source](https://github.com/anomalyco/blood)). The folder `blood/` is the start of that. The released app does not use it yet, and you do not need it to build BloodCode. Another language is also called Blood (`jkindrix/blood`), and its documentation does not apply here.

Install this first:

| System | What you need |
|---|---|
| Linux x64 | A CPU with AVX2, `git`, `curl`, `unzip`, Clang 19 or newer with lld, a Vulkan driver, and the packages below |
| macOS 15 or newer, Apple Silicon | Apple's command line tools (`xcode-select --install`), version 16.3 or newer |
| Windows x64, experimental | A CPU with AVX2, [Git for Windows](https://git-scm.com/downloads/win), [LLVM](https://github.com/llvm/llvm-project/releases) 16 or newer, and the [Visual Studio Build Tools](https://visualstudio.microsoft.com/downloads/) with the C++ desktop workload and a Windows SDK |

On Linux, the window needs these packages. The names for Arch were checked on CachyOS:

| Distribution | Command |
|---|---|
| Ubuntu 24.04 | `sudo apt install git curl unzip pkg-config clang-19 lld-19 mesa-vulkan-drivers libwayland-dev libxcb1-dev libxcb-randr0-dev libxcb-imdkit-dev libxkbcommon-dev libfreetype-dev libharfbuzz-dev libfontconfig-dev libfribidi-dev` |
| Arch, CachyOS | `sudo pacman -S --needed git curl unzip pkgconf clang lld wayland libxcb xcb-imdkit libxkbcommon freetype2 harfbuzz fontconfig fribidi`, and the Vulkan driver for your card |

If one of the development packages is missing, the scripts print the command and stop. Only `xcb-imdkit` may be missing: then the window has no input methods on X11. Only in CI (`CI=true`) do they install packages themselves. To see all languages and emoji you also need fonts, on Ubuntu `fonts-noto-core`, `fonts-noto-cjk` and `fonts-noto-color-emoji`.

You also need the [Rust](https://rustup.rs/) toolchain, because the checks compare the Blood code with the Rust engine.

Blood finds Clang itself. To use another one, set `BLOOD_CC` to its path. On Linux, set `BLOOD_WINDOW_CC` instead, because `blood/check.sh` sets `BLOOD_CC` itself. On Windows, run all commands of this section in Git Bash, and keep the path of your clone short: some files of the compiler have long paths.

Run all checks, the same ones as in CI:

```sh
blood/check.sh
```

It also opens the [window](window.md), types and sends a text, and closes it. On Linux with `xvfb`, `weston`, `xdotool` and `xclip` installed, this happens on two hidden desktops, X11 and Wayland, and the script also types, copies and pastes in the window. Otherwise the window shows up on your desktop for a moment.

The first run downloads the compiler and, for the comparison, about 30 MB of vocabulary files of real models to `blood/build/`, and checks their SHA-256. It also downloads Blood's window library `ui` at a fixed commit and applies our [patch](window.md#the-patch), and on Linux the library `wgpu-native`, with a checksum. Blood also keeps a cache outside the repository, in `~/.cache/blood` or on Windows in `%LOCALAPPDATA%\blood\cache`. There it puts the packages that `blood/package.lock` names, among them AWS-LC, the TLS library that is built into the engine, which it downloads from `anoma.ly`.

The Blood engine is not shipped yet. Before it is, the licence and notice files of AWS-LC must ship with it. They are in Blood's cache, in the folder `licenses` of the AWS-LC package under `pkgs/native`.

To call `blood` yourself, add it to the `PATH` of your terminal and go to the `blood/` folder:

```sh
export PATH="$(blood/setup.sh):$PATH"
cd blood
export BLOOD_CC="$PWD/build/cc/clang"   # only on Linux
blood check engine
blood test engine
blood test engine -k "adds up"
blood run cli.main
```

On Linux, `blood/setup.sh` writes `build/cc/clang`. It calls Clang and tells it where `wgpu-native` is. Name the packages you work on, as above. Without names, Blood also looks at `ui`.

`-k` runs only the tests with this text in their name. `blood test --list` shows all names, and `blood guide` explains the language.

### Languages of the window

The window is in German if the system language is German, otherwise in English. It reads the language once at the start:

1. `LC_ALL`, `LC_MESSAGES` and `LANG` decide if one of them is set, with `LANGUAGE` before them unless the locale is "C" or "POSIX". Some terminals set `LANG` themselves, for example Terminal on macOS, and then it counts.
2. If none is set, Windows and macOS are asked for their display language, by the C code in `blood/catalogue/system.c`. `LANGUAGE` goes before it.

On macOS this has not been tried yet. To try German on Linux:

```sh
LANG=de_CH.UTF-8 blood/build/bin/window
```

### Compare the messages with the Rust engine

The Blood engine must answer the app like the Rust engine does. `engine.compare` in `blood/engine/compare.blood` checks two things:

- Both engines get the same input. They must write the same bytes and end with the same exit code.
- The Rust engine gets messages that only it can answer so far. The Blood types must be able to read each answer and write the same bytes again.

`blood/check.sh` runs it if there is a Rust engine. Build one first, see [Development setup](#development-setup):

```sh
(cd engine && cargo build --locked)
blood/check.sh
```

To use another Rust engine, set `BLOOD_RUST_ENGINE` to its full path. Without any, `blood/check.sh` says that it skipped the comparison. In CI it fails instead. The comparison needs no model and no graphics card, and ignores the models on your PC.

The Blood engine is stricter with input that the app never sends, and the comparison leaves that out: it answers a field with the wrong type with an error, where Rust uses the default, and refuses numbers like `01`.

When the Blood engine learns a message, move it from `questions` to `cases` in `compare.blood`. Leave it in `questions` if the answer changes from run to run, such as the free memory.

### Compare how files and texts are read

`blood/compare-files.sh`, which `blood/check.sh` also runs, gives the same files to the Rust code of the engine and to the Blood code. Both must print the same. `blood/compare_files/reference/main.rs` includes the original Rust files and writes the test files, thousands of damaged ones among them. `blood/compare_files` is the Blood side. The texts for the tokenizers are in `blood/compare_files/reference/texts.rs`.

To compare something new, add a command with the same output to both programs, and call it at the end of `blood/compare-files.sh`.

`characters` tests every Unicode character. That needs the same version of Unicode on both sides, so the script skips it with a message if your Rust has another one. When Blood moves to a new version of Unicode, write `blood/tokenizer/letter_cases.blood` again: use a Rust with the same version, and run this in the folder `blood/` after `compare-files.sh` has built the program:

```sh
build/bin/reference cases > tokenizer/letter_cases.blood
```

### Start the app with the Blood engine

`blood/check.sh` builds the engine to `blood/build/bin/engine`, on Windows `engine.exe`. Set `BLOOD_ENGINE` to its full path before you start the app or `bloodcode`:

```sh
BLOOD_ENGINE="$PWD/blood/build/bin/engine" BLOOD_PROFILE=/tmp/bloodcode-dev bloodcode
```

`BLOOD_PROFILE` keeps your real settings out of it. The Blood engine can only greet the app and set the idle time so far. It answers requests for anything else with an error. The first start measures your PC, which it cannot do, so finish the first start once without `BLOOD_ENGINE` and with the same `BLOOD_PROFILE`.

### Packages

| Package | What it is for | `caps` |
|---|---|---|
| `blood/engine` | The engine. Speaks the messages of the app, but cannot run a model yet. Has an example that calls C | `[.Env, .Process, .Stdio]` |
| `blood/cli` | The command | `[.Stdio]` |
| `blood/window` | The window, a [test](window.md) so far | `[.Env, .Stdio]` |
| `blood/catalogue` | The texts of the window in [English and German](#languages-of-the-window). Calls C to ask Windows and macOS for their language | `[]` |
| `blood/quant` | The number formats of the models | `[]` |
| `blood/kernels` | The math on the CPU | `[]` |
| `blood/kernels/bench` | Tests and speed measurements for it | `[.Stdio, .Scheduler, .Env, .Fs]` |
| `blood/vulkan` | Graphics cards: memory, shaders and commands. The only package that may use raw memory (`std.Unsafe`); `blood/check.sh` refuses it elsewhere | `[]` |
| `blood/compare` | Runs shaders in Blood and compares the output with the Rust engine | `[.Env, .Fs, .Stdio]` |
| `blood/gguf` | Reads GGUF model files | `[.Fs]` |
| `blood/tokenizer` | Turns text into the tokens of a model and back | `[.Fs, .Random]` |
| `blood/compare_files` | Prints what the Blood code reads, for the comparison with the engine | `[.Fs, .Stdio, .Env, .Random]` |

`caps` in `package.blood` lists what a package may access, such as files (`.Fs`), the network (`.Net`), the arguments of the program (`.Env`) or the terminal (`.Stdio`). `[]` means nothing. `caps` does not limit C code, or access that a caller passes in. Every package must state its own `caps`: without the line it may access everything, and `blood/check.sh` fails.

The window takes `ui` from `blood/build/deps/`, where `blood/ui.sh` puts it. `allow_ffi: true` in its `package.blood` allows the C code in `ui`.

Add each new package to `members` in `blood/workspace.blood`. Otherwise `blood check` and `blood test` skip it without a message. `blood/check.sh` fails in that case, and also for a Blood file outside any package.

To call C, declare the functions in an `extern service`, and list the C files and the allowed function names under `ffi` in `package.blood`. `blood/engine` shows how, and `blood guide ffi` has the details.

### CPU math

On Linux, `blood/kernels` is compiled twice: as part of the program for CPUs with AVX2, and as a library for CPUs with AVX-512 and VNNI. The program picks one when it runs. `blood/kernels/avx512/build.sh` makes the library. Run it before you build or test something that uses the kernels, and again after a change in `blood/kernels/core`. On Windows and Mac there is no second library.

`blood/golden` is a small Rust program that writes the tables and the expected test results from the code in `engine/`. Run it after you change it:

```sh
cargo run --release --locked --manifest-path blood/golden/Cargo.toml
```

`blood/kernels/bench/run.sh` compares the speed with the Rust engine. This takes some minutes.

### Compare the shaders with the Rust engine

`blood/compare.sh` runs five shaders of the engine twice: with the engine's own Rust code and with `blood/vulkan`. Both use the same compiled shaders and the same input. The output must be the same, bit by bit. CI runs this, too, with llvmpipe, a Vulkan driver that computes on the processor.

You need what `blood/check.sh` needs, and also:

- [Rust](https://rustup.rs/)
- a Vulkan driver. For llvmpipe on Ubuntu: `sudo apt install libvulkan1 mesa-vulkan-drivers`
- [glslang 16.6.0](https://github.com/KhronosGroup/glslang/releases/tag/16.6.0), and its full path in `BLOOD_GLSLANG`

```sh
export BLOOD_GLSLANG=/full/path/to/glslang
blood/compare.sh
```

The script fails if there is no Vulkan driver. We have run it only on Linux so far. To add a shader, give it the same sizes in `blood/compare/reference/src/main.rs` and `blood/compare/cases.blood`.

### Move to a new Blood release

The version is pinned because new releases come often and can break our code. Blood refuses to run in this workspace with another version.

Do these steps on Linux or macOS, because `blood rewrite --to` does not work on Windows. The example moves from 0.0.29 to 0.0.30. If you skip releases, preview and write the changes (steps 5 to 7) once for each release in between.

1. Set `toolchain` in `blood/workspace.blood` to the new version. Replace the three checksums in `blood/setup.sh` with the ones from `SHA256SUMS.txt` in the [release](https://github.com/anomalyco/blood/releases).
2. Set `commit` in `blood/ui.sh` to the commit of the same release. This command prints it:

   ```sh
   git ls-remote https://github.com/anomalyco/blood refs/tags/v0.0.30
   ```

   If the README of `ui` names another version of `wgpu-native`, change `wgpu` and `wgpu_sha256` too.
3. Run `blood/setup.sh`. If it says that `ui.patch` does not fit, repair the patch (see below).
4. Commit this. `blood rewrite --apply` needs a clean Git tree.
5. Install the new version and preview the changes to our code. If `blood/package.lock` exists, run `blood pkg update` before `blood rewrite` and commit the result:

   ```sh
   export PATH="$(blood/setup.sh):$PATH"
   cd blood
   blood rewrite --to 0.0.30 --from 0.0.29
   ```

   Always pass the old version with `--from`. The pin already names the new one, so without `--from` the command finds nothing to change and reports no error.
6. Write the changes:

   ```sh
   blood rewrite --to 0.0.30 --from 0.0.29 --apply
   ```

7. Read `blood/build/0.0.30/share/migrations/UPGRADE.md`, and the `UPGRADE.md` of each release you skipped, attached to it on [GitHub](https://github.com/anomalyco/blood/releases). `blood rewrite` cannot make every change, so do the rest by hand.
8. Run `blood/check.sh` from the root of the repository and commit.

[BloodTheme](https://github.com/BloodApps/BloodTheme) carries the same changes to `ui`, plus some of its own. If it has moved to the new release already, its `ui-patch/` shows how.

When the patch does not fit, the new source of `ui` stays in `blood/build/ui-src`. Apply what still fits:

```sh
cd blood/build/ui-src
git apply --reject --directory=pkg/ui ../../ui-patch/ui.patch
```

The parts that failed are in files ending in `.rej`. Make these changes by hand, then write the new patch and try again:

```sh
git diff --relative=pkg/ui > ../../ui-patch/ui.patch
cd ../../..
blood/check.sh
```

Do not run `blood/setup.sh` before the new patch is written. It deletes `blood/build/ui-src`.

## Script options

These environment variables change what the scripts do:

| Variable | Used by | What it does |
|---|---|---|
| `BLOOD_FROM_SOURCE=1` | `install.sh` on Linux | Build instead of downloading a release |
| `BLOOD_SRC` | `install.sh` on Linux | Build this source folder |
| `BLOOD_BRANCH` | `install.sh` on Linux | Build this branch instead of `main` |
| `BLOOD_REPO` | `install.sh`, `install.ps1` | Use this GitHub repository, for example your fork |
| `BLOOD_TARBALL`, `BLOOD_DMG`, `BLOOD_ZIP` | the installers on Linux, macOS, Windows | Install this local file |
| `BLOOD_INSTALL_DIR` | the installers | Install to this folder |
| `BLOOD_NO_LAUNCH=1` | the installers | Do not open the app at the end |
| `BLOOD_NO_SUDO=1` | `install.sh` on Linux | Do not offer the AppArmor rule |
| `BLOOD_GLSLANG` | all builds | Path of glslang |
| `BLOOD_OUT` | `package-linux.sh`, `package-macos.sh` | Output folder, `release/` by default |
| `BLOOD_SKIP_BUILD=1` | `package-linux.sh`, `package-macos.sh` | Package what is already built |

## Uninstall

| System | How |
|---|---|
| Linux | `sh ~/.local/share/BloodCode/app/uninstall.sh` |
| macOS | `bash /Applications/BloodCode.app/Contents/Resources/uninstall.sh` |
| Windows | Windows Settings > Apps > BloodCode > **Uninstall** |

It asks before it deletes your models, chats and settings, and keeps them by default. If you share a models folder with LocalMaxxer, keep them.
