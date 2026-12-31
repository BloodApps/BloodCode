# FAQ

## Getting started

### Where can I download BloodRunner?

Nowhere yet. There is no release, so you have to [build it from source](building.md). The first release will be 0.4.0.

### Is it the same as LocalMaxxer?

No. BloodRunner is an independent project based on LocalMaxxer 0.3.0. It adds the local API, `bloodrunner`, model import and more. The two projects are not affiliated. You can install both at the same time.

### How do I keep my LocalMaxxer models?

Choose the old folder under **Settings > Storage > Model files folder**, or see [the commands in the README](../README.md#coming-from-localmaxxer). Both apps then share the folder: a model that one app deletes, also through **Bleed out: erase everything** or three wrong PINs, is gone for both. Chats and settings cannot be imported.

### Is it free?

Yes. It is open source under the MIT license, with no account, no subscription and no usage limit. The models have their own licenses.

## Hardware

### Can I run Qwen 4 with 8 GB of graphics memory?

Yes. The most-used experts stay on the graphics card and the CPU runs the others. LocalMaxxer measured 100 tokens per second with 0.3.0 on an RTX 3060 and an RX 6600 with 8 GB. We have not repeated that. See [Speed](how-it-works.md#speed).

### How much RAM do I need?

16 GB is enough for Qwen 4 Compact 2-bit, and 24 GB for Standard 4-bit. With 8 GB, use LFM2.5. See [Which model fits](models.md#which-model-fits).

### Can I run DeepSeek V4.1 Flash?

On Windows and Linux, with an 8 GB graphics card, 16 GB of RAM and 236 GB of free space, best on an NVMe drive. LocalMaxxer measured 15 to 20 tokens per second with Adrenaline, with peaks of 30. It does not run on a Mac.

### Does it work with NVIDIA and AMD?

Yes. The engine uses Vulkan, so it needs neither CUDA nor ROCm. You need a driver with Vulkan 1.3.

### Can I use a larger graphics card?

Yes. The expert cache is sized to the graphics memory you have.

### Which Macs work?

Macs with Apple Silicon (M1 or newer) and macOS 13 or newer. Intel Macs are not supported. 8 GB of memory runs LFM2.5, 16 GB runs Qwen 4 Compact 2-bit, and 24 GB or more runs Standard 4-bit.

### Why does my Mac say it can't verify BloodRunner?

macOS shows this for downloaded apps that are not signed through Apple's paid developer program. Click **Done**, open **System Settings > Privacy & Security**, scroll down and click **Open Anyway**. You do this once.

### Does it run on ARM Linux?

No. The engine needs an x86-64 CPU with AVX2 on Linux and Windows.

### How do I make it faster?

See [How to make it faster](how-it-works.md#how-to-make-it-faster).

## Models

### What is a Mixture-of-Experts model?

A model that splits each layer into many small experts and runs only a few of them for each token. It needs room for all of them, but does little work per token. See [How it works](how-it-works.md).

### What is Adrenaline?

A small drafter guesses several tokens ahead, and the big model checks them in one pass. For DeepSeek it is much faster but less accurate, and you can turn it off with the lightning button. See [Adrenaline](how-it-works.md#adrenaline).

### How much context can I use?

From 4K up to 1M tokens with Qwen 4, as far as your memory allows. LFM2.5 goes up to 128K.

### Can I use any GGUF file?

No. Only Qwen 4 files can be imported. See [Your own GGUF files](models.md#your-own-gguf-files).

## Privacy and safety

### Does BloodRunner send my data anywhere?

Your chats, files and pulses stay on your computer. The app goes online only for these things:

- downloading a model, from Hugging Face and for some files from GitHub
- showing further versions of a model from Hugging Face, when you open that list
- checking for and installing updates, when you click the button
- web tools you have turned on. Searches go straight to the search engine you chose
- whatever a page that the AI built for you loads from the web

### Can the AI damage my files?

With Tools on, it can. The default permission mode is **Ask first**: you approve each action. If you choose Bypass, the AI edits files and runs commands without asking. PC Runner acts without asking in every mode. See [Permissions](features.md#permissions).

### Does PC Runner take screenshots?

No. The engine asks the system for the buttons, fields and text of the window you are using and gives Qwen 4 that list as text. In voice mode, Whisper turns your speech into text on your computer.

### How do I stop PC Runner?

Press **Esc**, or hover over the floating logo and click **Stop**.

### I forgot my PIN. What now?

There is no way to recover it. Three wrong PINs erase everything, including your chats and the downloaded models, also when they are in a folder you share with LocalMaxxer.

## Files and maintenance

### Where are my models and chats?

| System | Models | Chats and settings |
|---|---|---|
| Windows | `%LOCALAPPDATA%\BloodRunner\models` | `%APPDATA%\BloodRunner` |
| macOS | `~/Library/Application Support/BloodRunner/models` | `~/Library/Application Support/BloodRunner` |
| Linux | `~/.local/share/BloodRunner/models` | `~/.config/BloodRunner` |

On Linux, `XDG_DATA_HOME` and `XDG_CONFIG_HOME` are respected. You can choose another folder for the models in Settings. Files the AI makes for you are in the `BloodRunner` folder in your documents, unless the chat has its own folder.

### How do I update?

Until the first release, build again from the latest source. Later, use **Settings > Version & Updates**. Your models, chats and settings are kept.

### How do I uninstall it?

See [Uninstall](building.md#uninstall).

### Something does not work. What now?

Run `bloodrunner doctor`. Then see [SUPPORT.md](../SUPPORT.md).
