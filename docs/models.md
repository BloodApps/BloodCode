# Models

## Chat models

| Model | Model ID | Version | Version ID | Download |
|---|---|---|---|---|
| **Qwen 4 35B-A3B** | `qwen4-35b-a3b` | Compact 2-bit | `ud_iq2_xxs` | 23.4 GB |
| | | Standard 4-bit | `q4_k_m` | 32.9 GB |
| | | High 5-bit | `ud_q5_k_m` | 42.4 GB |
| | | Near-lossless 8-bit | `q8_0` | 49.0 GB |
| **DeepSeek V4.1 Flash (1214)** | `deepseek-v4.1-flash` | UD-IQ1_S | `ud_iq1_s` | 235.9 GB |
| **LFM2.5 8B-A1B** | `lfm2.5-8b-a1b` | 4-bit | `LiquidAI-Q4_K_M` | 5.2 GB |

The IDs are the names that [`bloodrunner`](cli.md) uses. `bloodrunner models` shows the current list. The [local API](local-api.md) uses the model IDs.

Qwen 4 also gets its Adrenaline drafter (`turbo`, 790 MB). For DeepSeek, Adrenaline is part of the download. DeepSeek does not run on a Mac.

## Which model fits

| Your memory | Model |
|---|---|
| 8 GB | LFM2.5 |
| 16 GB | Qwen 4 Compact 2-bit |
| 24 GB | Qwen 4 Standard 4-bit |
| 32 GB | Qwen 4 Standard 4-bit or High 5-bit |
| 64 GB | Qwen 4, any version |
| 16 GB plus an 8 GB graphics card and an NVMe drive | DeepSeek V4.1 Flash (Windows and Linux) |

The app measures your hardware on the first start and marks the model that fits best. You can change it at any time.

![The welcome screen on the first start, with the button Scan my hardware](../assets/screens/onboarding.png)

![Models in the settings](../assets/screens/settings-models.png)

## Other models

| Used for | Model | Version ID | Download |
|---|---|---|---|
| Images | Qwen-Image-2.1 Turbo, 4-bit, for 8 GB graphics cards | `dit` | 9.9 GB in total |
| Images | Qwen-Image-2.1 Turbo, 8-bit, for 12 GB graphics cards | `dit-q8` | 13.3 GB in total |
| Voice typing | Whisper Base | `base` | 148 MB |
| Voice typing | Whisper Small | `small` | 488 MB |
| Voice typing | Whisper Large v3 Turbo | `turbo` | 574 MB |
| Voices in videos | Kokoro | `v1` | 342 MB |

The image totals include the prompt reader (`te`) and the image decoder (`vae`), which are shared.

## Where the files come from

The built-in downloads come from Hugging Face, except two sets of small files:

- Three helper files for DeepSeek come from the GitHub release of LocalMaxxer 0.3.0, which hosts them.
- Four word lists for the video voices come from the GitHub repository of the misaki project.

Every built-in file is pinned to an exact version and checked with SHA-256. Downloads can be paused and continued, and they go on when you close the app.

In the app you can also open a list of further versions of a model from Hugging Face. They are checked with the checksum that Hugging Face gives. This list is not available in `bloodrunner`.

## Your own GGUF files

> New in BloodRunner. Covered by automated tests, not yet fully verified with real models.

You can use a Qwen 4 GGUF file that is already on your disk:

- In the app: **Settings > Blood bank > Transfusion: your own models > Import model**.
- In a terminal: `bloodrunner models import PATH`, with `--name NAME` if you like. `bloodrunner models rename ID NAME` changes the name later.

What to know:

- Only Qwen 4 models (GGUF architecture `qwen4exp`) can be imported. The file has to be complete, including the PLE table (`per_layer_token_embd`).
- If a model has several parts, put all of them in one folder, keep their original names, and choose the first one.
- The file stays where it is. Removing the model from the list does not delete it.
- If BloodRunner knows the build, it can check the file against the published checksum. If it does not know the build, it says so, and you can still import it.
- Files in the folder of a model that BloodRunner downloaded itself cannot be imported. Move them first.
- Imported models run without Adrenaline. PC Runner and the local API cannot use them yet.

## Raw blood: uncensored Qwen 4 builds

> New in BloodRunner. Covered by automated tests, not yet fully verified with real models.

These are builds that other people made from Qwen 4 to refuse fewer requests. You find them under **Settings > Blood bank > Raw blood**. All of them are listed as Apache-2.0.

| Version ID | Made by | Download |
|---|---|---|
| `abiray-gsq-iq2_s` | Abiray | 25.3 GB |
| `sc117-ud-iq4_xs` | SC117 | 32.0 GB |
| `sc117-gsq-iq2_s` | SC117 | 35.1 GB |
| `sc117-ud-q4_k_m` | SC117 | 35.2 GB |
| `abiray-i1-q4_k_m` | Abiray | 36.0 GB |
| `sc117-ud-q5_k_xl` | SC117 | 43.2 GB |

BloodRunner did not make these models and does not check what they say. You are responsible for how you use them.

Some of these builds store experts in the formats IQ1_S or IQ1_M. The engine can run both formats on the GPU.

## Ask for another model

The engine is written for specific model architectures, so support for a new one is real work. Open a [model support request](https://github.com/jonathansigg/BloodRunner/issues/new?template=model_support.yml).
