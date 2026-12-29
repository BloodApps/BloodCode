# Bloodline: the local API

Other programs on your computer can use your BloodRunner models through an OpenAI-style HTTP API.

> New in BloodRunner. Covered by automated tests, not yet fully verified with real models.

**Base URL:** `http://127.0.0.1:8787/v1`

It listens on this computer only, so other computers cannot reach it. No API key is needed.

## Turn it on

![The local API in the settings](../assets/screens/settings-api.png)

**In the app:** open **Settings > Model & memory** and switch on **Bloodline (local API)**. It is off by default. Once on, it starts with the app and stops when you quit the app or switch it off.

**In a terminal:** run `bloodrunner launch`. See [Where the API runs](cli.md#where-the-api-runs).

The API is its own process with its own copy of the model. Using it while you chat in the app can need twice the graphics memory and RAM.

### The port

If another program already uses port 8787, the app picks a free one, keeps it for later starts and shows it in the settings row. Use that address in place of the `8787` in the examples. After a port change, click **Add to opencode** again if you use it.

To choose a port yourself:

```sh
bloodrunner settings set localApiPort 9000
```

If you set the environment variable `BLOOD_API_PORT`, the app uses only that port and shows an error when it is taken.

## Requests

| Request | What it does |
|---|---|
| `GET /v1/models` | Lists the models. `downloaded` says which ones you can use. |
| `POST /v1/chat/completions` | Answers a chat, with or without streaming and tools |
| `GET /health` | Answers `{"status":"ok"}` |

The model IDs are `qwen4-35b-a3b`, `lfm2.5-8b-a1b` and `deepseek-v4.1-flash`. Download a model before you ask for it.

```sh
curl http://127.0.0.1:8787/v1/models

curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model": "qwen4-35b-a3b", "messages": [{"role": "user", "content": "Say hello."}]}'
```

The header `Content-Type: application/json` is required. Add `"stream": true` to get the answer as it is written, and `"stream_options": {"include_usage": true}` to get token counts at the end of the stream.

### Tool calls

Send `tools` as in the OpenAI API. Calls come back as `tool_calls` with the finish reason `tool_calls`. Your program runs them and sends the results back as messages with the role `tool`. The engine runs nothing itself.

`"tool_choice": "none"` turns the tools off. `required` or a named function is accepted, but treated like `auto`, because the engine cannot force a call.

## opencode

[opencode](https://opencode.ai) is a coding agent for the terminal.

While the API is running, click **Add to opencode** next to the switch, or run:

```sh
bloodrunner connect opencode
```

This adds BloodRunner and your downloaded models to your global opencode config, `~/.config/opencode/opencode.json` or `opencode.jsonc`. The path is the same on Windows. `OPENCODE_CONFIG_DIR` and `XDG_CONFIG_HOME` are respected. Your other settings and comments stay, and the old file is saved next to it with `.blood-backup` in its name. If no model is downloaded, nothing is written.

Restart opencode, then pick the model with `/models`.

To do it by hand, add this to `opencode.json` in your project or to the global file:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "bloodrunner": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "BloodRunner",
      "options": {
        "baseURL": "http://127.0.0.1:8787/v1"
      },
      "models": {
        "qwen4-35b-a3b": {
          "name": "Qwen 4 35B-A3B",
          "tool_call": true,
          "modalities": { "input": ["text"], "output": ["text"] },
          "limit": { "context": 32768, "output": 8192 }
        }
      }
    }
  }
}
```

opencode reads and edits your files with its own tools and its own permissions. Qwen 4 is the better choice for that. LFM2.5 may answer with an error when a tool argument contains an apostrophe.

## Run the engine yourself

You can start the API without the app and without `bloodrunner`. Set `BLOOD_MODELS` to your [models folder](faq.md#where-are-my-models-and-chats). Turn the switch in the app off first, because both want the same port. On Linux:

```sh
BLOOD_MODELS="$HOME/.local/share/BloodRunner/models" \
  "$HOME/.local/share/BloodRunner/app/resources/engine/blood-engine" api --port 8787
```

The engine is at `/Applications/BloodRunner.app/Contents/Resources/engine/blood-engine` on a Mac and at `%LOCALAPPDATA%\Programs\BloodRunner\resources\engine\blood-engine.exe` on Windows.

| Option | Environment variable | Default | What it does |
|---|---|---|---|
| `--port N` | `BLOOD_API_PORT` | `8787` | Port to listen on |
| `--model ID` | `BLOOD_API_MODEL` | none | Model for requests that do not name one. It must be downloaded, or the API does not start. |
| `--variant ID` | `BLOOD_API_VARIANT` | chosen by the engine | Version of that model, such as `q4_k_m`. Needs a model. |
| `--context N` | | `32768` | Context length in tokens, from 2048 to 1048576 |
| `--idle-mins N` | `BLOOD_API_IDLE_MINS` | `15` | Unload the model after this many minutes without requests. `0` keeps it loaded. |

The app passes these environment variables on if it is started with them. Without a model, a request that names none uses the model that is already loaded, and gets an error if there is none.

## Limits

- **One answer at a time.** Another request waits for up to 60 seconds, then gets HTTP 503.
- **The first request is slow**, because it loads the model. The model is unloaded after 15 minutes without requests. The setting **Turn the model off when idle** in the app applies to the chat only, but `bloodrunner launch` uses it.
- **Context.** The switch in the app gives 32,768 tokens. A longer conversation gets HTTP 400 with the code `context_length_exceeded`. Use `bloodrunner launch --context` for more. DeepSeek can get less than you ask for, down to 16,384 tokens, depending on your graphics memory.
- **Versions.** For your chat model, the API uses the version you chose. Restart the API after you choose another one. For any other model with several downloaded versions, the engine picks one.
- **No imported models.** The API serves the downloadable chat models only.
- **Text only.** A request with an image is rejected, and thinking is turned off.
- **Sampling.** `temperature`, `top_p` and `max_tokens` (or `max_completion_tokens`) are used. DeepSeek and LFM2.5 ignore `temperature` and `top_p`. `stop` is ignored. `n` above 1 and response formats other than text are rejected.
- **DeepSeek streams in one piece.** The whole answer arrives at the end.

## Security

- There is no password. Any program on your computer can use the API.
- Web pages cannot use it. A request with an `Origin` header, one that a browser marks as coming from a page, or one addressed to a host other than `127.0.0.1` or `localhost` gets HTTP 403.
- It keeps answering while the app is locked with your PIN. It has no access to your chats.

Please report a way around these rules [privately](../SECURITY.md).
