# Changelog

All notable changes to BloodCode are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

The first BloodCode release will be 0.4.0. It is based on LocalMaxxer 0.3.0.

### Added

- The window that is being rebuilt in Blood, which is not yet the app you run, is in German if your system language is German and in English otherwise.
- An OpenAI-compatible API for programs on the same computer, with streaming, token counts and tool calls. It is called Bloodline in Settings.
- `bloodcode`, a terminal command for models, settings and the local API.
- An "Add to opencode" button and `bloodcode connect opencode`, which add your models to the opencode coding agent.
- Import of Qwen 4 GGUF files that are already on your disk. You manage them under Settings > Blood bank.
- Downloads for uncensored Qwen 4 builds, pinned to a version and checked with SHA-256.
- Support for the expert formats IQ1_S and IQ1_M on the GPU, which some of these builds use.
- Loading bars are blood vessels with 3D blood cells, and a drop fills with cells while an image is made. The cells are drawn on the processor, move slower while a model works and stand still if your system asks for reduced motion.

### Changed

- The website is at bloodcode.bloodapps.org. The old address forwards there.
- The website is also in German, and it has the same menu and footer as the other websites of BloodApps.
- The website has a new, calm look, light and dark, with Bloody, our mascot.
- **Breaking:** BloodRunner is now called BloodCode, and the command `bloodrunner` is now `bloodcode`. Settings, chats and models of BloodRunner move to the new folders at the first start, and the installers replace the old app. `blood-engine` and the `BLOOD_*` variables keep their names.
- The default permission mode is now **Ask first**: the AI asks before it edits files or runs commands. If you have chosen a mode before, it stays.
- **Breaking:** the project is now called BloodCode. It has its own folders, app ID, icon and red theme, and can be installed next to LocalMaxxer. Settings, chats and models of LocalMaxxer are not picked up by themselves. To keep your models, choose the old folder in Settings.
- **Breaking:** the features have [new names](docs/vocabulary.md): Turbo is Adrenaline, jobs are Pulse, the app lock is the blood seal, and more. The setting `deepTurbo` is now `adrenaline`, environment variables start with `BLOOD_` and the engine program is `blood-engine`.
- `bloodcode` opens the app, and with words behind it, such as `bloodcode launch`, it is the terminal command.
- "PC Maxxer" is now called "PC Runner".
- Installers and updates come from the BloodCode repository.
- If the port of the local API is busy, the app picks a free one.
- The engine that is being rebuilt in Blood, which is not yet the one you run, downloads models itself instead of starting `curl` or `wget`. It needs servers with TLS 1.3 and does not use a proxy.

## Before BloodRunner

The versions below are releases of [LocalMaxxer](https://github.com/LocalMaxxer/LocalMaxxer), the project that BloodRunner is based on. They are listed for history only. They are not BloodRunner releases, and their speed numbers were measured by LocalMaxxer.

### LocalMaxxer 0.3.0 - 2026-12-26

- Added: DeepSeek V4.1 Flash on an 8 GB graphics card.
- Added: Mac support on Apple Silicon, including PC Maxxer.
- Changed: Qwen 4 is faster, with up to 100 tokens per second on an 8 GB graphics card.

### LocalMaxxer 0.2.0 - 2026-12-20

- Added: PC Maxxer, with which Qwen 4 can use your computer.
- Added: an Image tab that runs Qwen-Image-2.1 Turbo on your GPU.
- Added: a Video tab, where Qwen 4 writes an animation and the app renders an MP4.

### LocalMaxxer 0.1.0 - 2026-12-15

- Added: first public release for Windows and Linux.

[Unreleased]: https://github.com/BloodApps/BloodRunner/commits/main
