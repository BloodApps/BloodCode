# Blood vocabulary

BloodRunner has its own names for its features. This page says what each one means, and which names stay plain.

| Name | What it is | Where |
|---|---|---|
| **Adrenaline** | Faster answers: a small drafter guesses tokens ahead and the big model checks them. Also called speculative decoding. | Lightning button under the message box, setting `adrenaline` |
| **Bleed out** | Erases everything: models, chats, pulses, settings | Settings > Privacy & security |
| **Blood bank** | The models you can download and the ones you have | Settings > Blood bank |
| **Blood seal** | The app lock: a PIN that encrypts your chats and pulses | Settings > Privacy & security |
| **Bloodline** | The local API that connects other programs to your models | Settings > Model & memory, `bloodrunner launch` |
| **Fresh blood** | A new version of the app | Settings > Version & Updates |
| **Flatlined** | The engine is not running | Status in the top bar |
| **High pressure** | Maximum speed: the whole computer works on the answer | Settings > Model & memory, setting `maxSpeed` |
| **PC Runner** | Qwen 4 uses apps on your computer | Under the message box and in the top bar |
| **Pulse** | A task that the AI repeats on a schedule | Tab **Pulse** |
| **Raw blood** | Uncensored builds of Qwen 4 | Settings > Blood bank |
| **Transfusion** | Your own model files, imported from your disk | Settings > Blood bank |
| **Vitals** | Your hardware and its measured speed | First start, and Settings > Vitals |

## Names in the code

| Name | What it is |
|---|---|
| `bloodrunner` | The app and the terminal command |
| `blood-engine` | The engine program |
| `BLOOD_*` | Environment variables |
| `window.blood`, `blood:*` | The bridge between the window and the main process |
| `turbo` | Adrenaline. The name is also the folder and the download id of the drafter, so it stays |
| `job` | A pulse |

The terminal command is not called `blood`, because there is already an npm package with that name.

## Rules for new names

1. **The plain word stays next to the blood word** wherever someone sees it for the first time, as in "Blood seal (app lock)".
2. **Warnings, errors, permissions and anything that deletes data use plain words.** "Erase everything" stays on the button.
3. **Names from outside stay as they are:** models such as Qwen 4 or Whisper Large v3 Turbo, formats such as GGUF, products such as opencode, and standards such as skills or the OpenAI API.
4. **One name for one thing.** Add a new name to this page in the same pull request.
