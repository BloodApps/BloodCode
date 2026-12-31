# Features

The names are explained in the [blood vocabulary](vocabulary.md).

Most of these features come from LocalMaxxer 0.3.0. The [local API](local-api.md), [`bloodrunner`](cli.md) and [model import](models.md#your-own-gguf-files) are new in BloodRunner.

## Chat

| Feature | Details |
|---|---|
| **Live stats** | Tokens per second, time to first token and a context ring on every reply |
| **Context** | From 4K to 1M tokens, as far as your memory and the model allow |
| **Thinking** | Off, Low, High or Extra high, with a limit you choose |
| **Code** | Highlighting for C, C++, C#, Java, JavaScript, TypeScript, Rust, Go, Kotlin, Swift, PHP, Python, SQL, HTML, CSS and more |
| **Copy, edit, retry** | On any message, at any point in the chat |
| **Attachments** | PDF, Word, Excel, PowerPoint, OpenDocument and text or code files |
| **Search** | Every chat and command with Ctrl+K (⌘K on a Mac) |

## Agent tools

Turn on **Tools** and the AI can do things instead of only answering. Tools are off by default.

| Tool | What it does |
|---|---|
| **Files** | Read, write, edit, list and search |
| **Terminal** | Run commands, also long ones in the background, and read their output |
| **Browser** | Open pages, click through them and read them |
| **Web search** | DuckDuckGo, Bing or Brave, with sources. Quick, Balanced or Deep |
| **Preview** | Pages, games and 3D scenes it builds open next to the chat |

### Permissions

The permissions menu is under the message box.

| Mode | What it means |
|---|---|
| **Ask first** (default) | The AI asks before it edits files, runs commands, reads files outside the chat's folder, or clicks and types in web pages. |
| **Bypass** | The AI acts without asking. Only uploading a file to a web page still asks. |

The chat's folder is where the AI works. It is **not a sandbox**. In Bypass mode the AI can reach every file that your user account can reach. Use Ask first when you are not sure, and keep backups.

## Skills

A skill is a text file that teaches the AI how to do something, such as reviewing code the way your team does. Click the book under the message box and switch on the skills you want for that chat.

- **Write your own:** put the instructions in a `.md` file and click **Import skill**, or drop it in.
- **Download one:** for example a `SKILL.md` from [ClawHub](https://clawhub.ai) or from [Anthropic's skills collection](https://github.com/anthropics/skills).

A skill tells the AI what to do. Only import files from people you trust.

## PC Runner

![PC Runner: you ask out loud, and Qwen 4 opens Notepad and writes down how to make pizza dough](../assets/pc-runner.png)

Tell Qwen 4 what you want, and it opens apps, clicks, types and fills things in while you watch.

- **PC Runner (Text):** switch it on under the message box, then type the task. The answer lands in your chat.
- **PC Runner (Voice):** click the button in the top bar and talk. It answers in short captions on your screen. Voice sessions are not saved.

**How it works.** The engine reads the window you are using as a list of buttons, fields and text. Qwen 4 picks the next step, the engine clicks or types it, and then it reads the window again. It takes no screenshots.

**Safety.** Press **Esc** to stop it at any time, or hover over the floating logo and click **Stop**. The model is told to ask you before anything that deletes, sends, posts, buys or installs. The engine also refuses some risky steps until you have confirmed them, such as typing into a command window, and it does not type into password fields. These checks can miss something, so stay at the computer.

**What it needs.** One of the Qwen 4 downloads, on Windows 10 or 11, Linux or macOS. It does not work with imported model files.

- On a Mac, allow BloodRunner under **Accessibility**, and under **Microphone** for voice. The app shows you where. **Input Monitoring** is optional and lets the Esc key stop it.
- On Linux it uses the accessibility bus that GNOME and KDE already run.
- The voice version needs a microphone and a Whisper model (**Settings > Voice**).

## Video

![You ask for a video, Qwen 4 writes it as code, BloodRunner draws every frame and saves an MP4 with voice and music](../assets/video-code.png)

Qwen 4 writes the video as a program, and the app renders it. Open the **Video** tab, describe what you want, and change it by asking, for example "make it 7 seconds" or "slow motion on the jump".

| | Details |
|---|---|
| **Formats** | YouTube 1920×1080, Shorts, TikTok and Reels 1080×1920, square 1080×1080 |
| **Length** | Up to 5 minutes, saved as an H.264 MP4 with sound |
| **Characters** | Poses, moods, talking and blinking, outfits, hairstyles, glasses, hats |
| **Places and props** | Stages, rooms, cities, oceans, skies, laptops, phones, planes, icons |
| **Explainers** | Titles, captions, numbered steps, callouts, charts, chat bubbles |
| **Camera** | Push-ins, parallax, shake, slow motion, whip, zoom, slide and wipe cuts |
| **Sound** | Music in 16 styles, sound effects and four narrator voices, all made on your computer |
| **Self-checks** | Looks for text off the frame, text over faces and cut-off heads, then fixes them |

## Images

Open the **Image** tab, describe a picture and click **Make image**. Qwen-Image-2.1 Turbo runs on your graphics card. You can go on from a picture:

- **Small tweak** keeps the picture almost exactly and changes details.
- **New take** draws it again from a new start.

## Pulse

A pulse is a task that comes back like a heartbeat. Give BloodRunner a prompt and a schedule, and it does the work on time while the app is running. A pulse can research and write, make a video or make a picture.

| When | Example |
|---|---|
| Weekdays at 8:00 | Summarize the new files in my Downloads folder |
| Every day at 18:00 | Write a changelog from today's notes |
| Every 2 hours | Turn new CSV files into an HTML report with charts |
| Once, Friday at 9:00 | Draft next week's blog post from my outline |

Each pulse has its own permission mode. A new pulse gets the mode of your chats, which is Ask first unless you chose Bypass. A pulse in Ask first mode waits for your approval. A pulse in Bypass mode works without anyone watching, so choose its folder and task with care.

## Blood seal and privacy

| Feature | Details |
|---|---|
| **Blood seal** | The app lock. Off by default. Set a PIN with 4 to 8 digits under **Settings > Privacy & security**. Chats and pulses are then encrypted on disk with AES-256-GCM. The key is made from your PIN with scrypt. |
| **Three wrong PINs** | Erase everything. There is no way to recover a forgotten PIN. |
| **Bleed out** | "Bleed out: erase everything" in the same section deletes models, chats, pulses, the profile of the agent's browser and all settings. Files the AI made in your folders stay. |
| **Checked downloads** | Built-in model files are pinned to an exact version and checked with SHA-256. |

A short PIN protects against a curious person, not against someone who copies your disk and tries every PIN. Use the disk encryption of your system for that.

The [local API](local-api.md) keeps answering while the app is locked. It has no access to your chats.

## Voice typing

Whisper turns your speech into text on your computer. Choose the Base, Small or Large v3 Turbo model under **Settings > Voice**, then press the microphone in the message box.

## Updates and appearance

- **Updates:** **Settings > Version & Updates** checks GitHub when you click the button, and one more click installs the new version. Nothing runs in the background. There is no release yet, so the check finds nothing today.
- **Appearance:** dark and light, a sidebar that folds away, and a side panel with Tasks, Terminal, Browser and Context.
