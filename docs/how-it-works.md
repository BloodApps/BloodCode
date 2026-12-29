# How it works

## Many small experts

![A big model is made of many small experts. The GPU keeps the ones your chat uses most, and the CPU runs all the others at the same time.](../assets/how-it-works.png)

BloodRunner runs Mixture-of-Experts (MoE) models. Such a model splits each layer into many small "experts" and uses only a few of them for each token. Qwen 4 35B-A3B has 35 billion parameters, but a token needs only about 3 billion of them. It has 40 layers with 256 experts each. A token uses 8 experts per layer plus one shared expert.

So the computing work is small, but all the experts have to be stored somewhere. That is the problem the engine solves:

| Part | What it does |
|---|---|
| **Expert cache** | The most-used experts of every layer stay on the GPU, instead of whole layers. The cache is sized to the graphics memory you have. |
| **Per-chat ranking** | The cache ranks the experts again for each conversation. |
| **GPU and CPU together** | The CPU computes the other experts while the GPU works. |
| **PCIe streaming** | Long prompts stream experts to the GPU, which speeds up reading them. |
| **Adrenaline** | A small drafter guesses tokens ahead, and the big model checks them in one pass. |

The engine is written from scratch in Rust and uses Vulkan. On a Mac it runs on Metal through MoltenVK. There is no CUDA, no ROCm and no Python.

## From message to answer

![Your message goes to a small drafter that guesses 8 tokens, the big model checks them in one pass, and the answer comes out several tokens at once. The model runs on the GPU, the CPU with RAM, and the SSD.](../assets/architecture.png)

## Adrenaline

A small drafter model guesses several tokens ahead. The big model checks them all in one pass and keeps the ones that are right.

- **Qwen 4:** Adrenaline uses a drafter of 790 MB that is downloaded with the model. Imported model files run without it.
- **DeepSeek:** Adrenaline is much faster, but less accurate. The lightning button under the message box turns it off if you want the untouched model and have time.

## Compared with Ollama and LM Studio

![Ollama and LM Studio put whole layers on the GPU, and GPU and CPU take turns. BloodRunner keeps the most-used experts of every layer on the GPU, and GPU and CPU work at the same time.](../assets/compare.png)

Ollama and LM Studio are general-purpose apps that run many models on many kinds of hardware. BloodRunner supports only a few models and concentrates on MoE models on graphics cards with little memory. The picture comes from LocalMaxxer and shows the basic idea. It is not a benchmark.

![35 percent of gaming PCs have an 8 GB graphics card, more than any other size](../assets/gpu-memory.png)

## Speed

> **The LocalMaxxer project published all numbers on this page for its version 0.3.0. We have not measured them again.** Your speed depends on your hardware, the model version, the length of the chat and what else is running.

LocalMaxxer named these test devices: NVIDIA GeForce RTX 3060 with 8 GB (240 GB/s), AMD Radeon RX 6600 with 8 GB (224 GB/s) and a Mac mini M4 with 16 GB (120 GB/s).

### Qwen 4 with an 8 GB graphics card

| RAM | Model | Answer | Reading the prompt |
|---|---|---|---|
| 8 GB | LFM2.5 8B-A1B (5.2 GB) | 150 tok/s | not given |
| 16 GB | Qwen 4 Compact 2-bit (23.4 GB) | 100 tok/s | 120 tok/s |
| 24 GB | Qwen 4 Standard 4-bit (32.9 GB) | 100 tok/s | 240 tok/s |
| 32 GB | Qwen 4 Standard 4-bit or High 5-bit (42.4 GB) | 100 tok/s | 240 tok/s |
| 64 GB | Qwen 4, any version up to 8-bit (49 GB) | 100 tok/s | 240 tok/s |

### DeepSeek V4.1 Flash with an 8 GB graphics card

| Mode | Speed | Used for |
|---|---|---|
| Adrenaline, peak | 30 tok/s | Web pages and styling |
| Adrenaline, normal | 15 to 20 tok/s | Code and chat |
| Adrenaline off | 1 to 3 tok/s | The untouched model, on an NVMe drive |

### Qwen 4 on other hardware

LocalMaxxer did not list the devices below as tested, apart from the three named above. The numbers grow in line with memory bandwidth, so treat them as estimates.

<details>
<summary>Windows and Linux</summary>

| GPU | VRAM | Bandwidth | Chat (tok/s) | Agent (tok/s) | Prompt (tok/s) |
|---|---|---|---|---|---|
| RTX 3060 | 8 GB | 240 GB/s | 100 | 70 | 240 |
| RX 6600 | 8 GB | 224 GB/s | 100 | 70 | 240 |
| RTX 4060 | 8 GB | 272 GB/s | 115 | 80 | 270 |
| RX 7600 | 8 GB | 288 GB/s | 120 | 85 | 290 |
| RTX 3060 | 12 GB | 360 GB/s | 150 | 105 | 360 |
| RTX 5060 Ti | 16 GB | 448 GB/s | 185 | 130 | 450 |
| RX 7800 XT | 16 GB | 624 GB/s | 260 | 180 | 620 |
| RTX 5070 Ti | 16 GB | 896 GB/s | 375 | 265 | 900 |
| RTX 3090 | 24 GB | 936 GB/s | 390 | 275 | 940 |
| RX 7900 XTX | 24 GB | 960 GB/s | 400 | 280 | 960 |
| RTX 4090 | 24 GB | 1,008 GB/s | 420 | 295 | 1,010 |
| RTX 5090 | 32 GB | 1,792 GB/s | 745 | 520 | 1,790 |

</details>

<details>
<summary>Mac</summary>

| Chip | Bandwidth | Chat (tok/s) | Agent (tok/s) |
|---|---|---|---|
| M1 | 68 GB/s | 23 | 16 |
| M2, M3 | 100 GB/s | 33 | 23 |
| M4 | 120 GB/s | 40 | 28 |
| M5, M3 Pro | 150 GB/s | 50 | 35 |
| M1 Pro, M2 Pro | 200 GB/s | 65 | 45 |
| M4 Pro | 273 GB/s | 90 | 65 |
| M5 Pro | 307 GB/s | 100 | 70 |
| M1 Max, M2 Max | 400 GB/s | 135 | 95 |
| M4 Max | 546 GB/s | 180 | 125 |
| M5 Max | 614 GB/s | 205 | 145 |
| M1 Ultra, M2 Ultra, M3 Ultra | 800 GB/s | 265 | 185 |

</details>

### How LocalMaxxer got there

![Qwen 4 speed after each engine change in LocalMaxxer, from 1 to 100 tokens per second](../assets/speed-history.png)

In LocalMaxxer, Adrenaline was called Turbo.

## How to make it faster

1. **Keep the model on an internal NVMe drive.** It is read straight from the drive. This matters most for DeepSeek.
2. **Free up RAM.** Close browsers with many tabs, games and video editors.
3. **Leave Tools off when you only chat.**
4. **Use a smaller context.** 32K is enough for most chats. When a chat gets long, click the context ring and choose **Compact chat**.
5. **Wait about 2 minutes after switching models.** The new one keeps loading in the background.
6. **Keep the chat going.** The first reply is the slowest.
7. **Leave High pressure on** under **Settings > Model & memory**. Turning it off makes the computer quieter and cooler, but slower.
