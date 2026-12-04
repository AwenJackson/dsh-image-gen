# dsh-image-gen

Image generation inside a DeepSeek Harness conversation. Flip one switch in the composer, ask in plain language ("画一只趴在窗台上的橘猫"), and the picture lands in the same reply — the file on disk, the cost line, and nothing else to wire up.

The plugin talks to any **OpenAI Images compatible** endpoint (`POST {baseURL}/images/generations`), so ModelGo, Volcengine Ark Seedream, OpenAI and self-hosted gateways all work by changing four fields in the settings page. Keys already configured under **Settings → 模型** are reused, so a machine that can chat with Seedream can generate with it too.

- **A per-session switch, not a global one.** The pill in the composer is scoped to the conversation it sits in; the host refuses `generate_image` in any session where it is off.
- **Images in the reply itself.** The tool returns a DSH image content block plus a ready-to-copy markdown line, so the picture renders inline instead of leaving a file path to click.
- **Files land in the workspace.** `<workspace>/dsh-images/` by default, or any directory the user names — the model passes it through `path`.
- **Costs are counted.** A built-in price table for the Seedream and gpt-image families, a per-image override for anything else, and a running total in the settings page.
- **No watermark by default.** Requests go out with `watermark: false`; if a provider rejects the unknown field the plugin retries without it rather than failing.

## Requirements

- DeepSeek Harness `>= 0.2.2-rc.5 < 0.3.0` (`engines.dsh`), Node.js `>= 20`.
- One OpenAI Images compatible endpoint and a key for it.
- No build step, no extra runtime dependency — `index.js` and `client.js` are shipped as-is.

## Installation

From the plugin market, search for **生图 / Image Gen**. Or install from this repository:

```sh
dsh plugin --profile web add github:AwenJackson/dsh-image-gen
```

Replace `web` with your profile name if you use a different one (`~/.dsh/profiles/<name>`). A prebuilt package is attached to every release, which is what the market card installs:

```sh
dsh plugin --profile web add -w https://github.com/AwenJackson/dsh-image-gen/releases/latest/download/dsh-image-gen.tgz
```

Restart DSH afterwards — the host half is a cordis row, so it loads at startup.

## Setup

**Settings → 生图 (Image generation)** is one page:

| Field | What it does |
| --- | --- |
| Provider | Preset that fills the next three fields: ModelGo (default), 火山 Seedream, OpenAI, Custom |
| baseURL | Endpoint root, without `/images/generations` — e.g. `https://api.modelgo.ai/v1` |
| Model | Any image model name. The dropdown lists models from your **Settings → 模型** providers; typing a name is fine too |
| API key variable | Name of the credential to read, e.g. `MODE_GO_API_KEY` — resolves in this order: process environment → `$DSH_HOME/.credentials.yaml` |
| Direct API key | Optional, wins over the variable. Saved in plain text in the plugin's `config.json` — prefer the variable |
| Default size | `1024x1024` (default), `1024x1536`, `1536x1024`, or empty to let the model decide |
| Price per image (¥) | Fallback unit price used when the model is not in the built-in price table. Default `0.20` |
| Remove AI watermark | On by default — sends `watermark: false` |
| Where the image shows | `both` (default), `conversation`, `thinking`, `none` — see [Display modes](#display-modes) |

**Test connection** probes `GET {baseURL}/models` with the key and reports latency plus whether the configured model name is in the returned list. It never generates an image, so it costs nothing.

Defaults point at ModelGo with `doubao-seedream-5.0-flash`. Volcengine Ark works too, but the account must first open the model in the Ark console (**模型广场**); until then the API answers `ModelNotOpen` and the plugin says so in the error.

## Usage

1. Click the **生图** pill at the bottom-left of the composer. Green dot = on.
2. Ask normally: "画一张水彩风格的猫", "给这篇文章配一张头图，存到 D:\blog\assets".
3. The image appears in the reply, the file is written, and the reply carries a cost line.

The switch is per conversation and lives in memory: reopening a session starts with it off.

### The `generate_image` tool

| Parameter | Type | Notes |
| --- | --- | --- |
| `prompt` | string, required | Subject, style, composition, colour, mood — the more specific, the better |
| `size` | string, optional | `1024x1024`, `1024x1536`, `1536x1024`; falls back to the settings default |
| `model` | string, optional | Overrides the configured model for this call |
| `path` | string, optional | A directory or a file path. Relative paths resolve against the session's working directory; default `<workspace>/dsh-images/` |
| `keepWatermark` | boolean, optional | `true` keeps the watermark for this call even when the setting is off |

It returns `paths` (absolute), `relativePaths`, `size`, `model`, `provider`, `billing`, `pricePerImage`, `cost`, an `image` attachment reference, and a `urls` entry when the provider returns a remote URL. One call generates one image; asking for four pictures means four calls.

## Pricing

Prices are a snapshot of the provider's published rates (ModelGo, 2026-11). They are estimates for the running total, not a bill — the provider console is authoritative.

| Model | Billing | Unit price used |
| --- | --- | --- |
| `doubao-seedream-5.5` | per image | ¥0.20 |
| `doubao-seedream-5.0-pro` | per image | ¥0.23 small / ¥0.46 large |
| `doubao-seedream-5.0-lite` | per image | ¥0.17 |
| `doubao-seedream-4.0` | per image | ¥0.15 |
| `doubao-seedream-5.0-flash*` | per image | ¥0.15 (estimate — ModelGo does not publish an exact rate) |
| `gpt-image-*` | per token | not counted; the reply says "provider console" |
| `gemini-*-image` | per token | not counted; same |

Anything else falls back to **每张单价**, so no number is invented. Every generated image appends a line to `usage.jsonl` (time, session, model, size, unit price, cost, file); the settings page shows the all-time total and the per-session total.

## Display modes

| Value | Settings label | Effect |
| --- | --- | --- |
| `both` | 会话正文 + 思考里都显示大图 | Inline image in the reply **and** the tool card (default) |
| `conversation` | 仅在会话正文显示 | Inline in the reply only |
| `thinking` | 仅在思考（已调用工具）里显示 | Tool card only |
| `none` | 不显示大图（只留悬停预览） | No large image; DSH's own hover preview still works |

How the inline image happens: the tool result carries a markdown line (`![生成的图片](<absolute path>)`) that the client renders as an image. In `thinking` / `none` that line is omitted, so the assistant replies with text only.

## How the switch is enforced

The pill writes a session grant to the host (`POST /dsh-image-gen/state`). `tools.guard` then checks every `generate_image` call against the grant for that session and rejects it with a readable message when the switch is off:

> 「生图」开关未打开。请先在输入框下方点亮「生图」按钮（变绿），再让我生成图片。

That is a guard, not a prompt: turning the switch off stops the call even if the model decides to try.

## Data and security

| Path | Contents |
| --- | --- |
| `$DSH_HOME/plugin-data/dsh-image-gen/config.json` | Settings, including a key pasted into the direct-key field |
| `$DSH_HOME/plugin-data/dsh-image-gen/usage.jsonl` | One JSON line per generation |
| `$DSH_HOME/plugin-data/dsh-image-gen/images/` | Images from past manual tests; not the default output |
| `<workspace>/dsh-images/` | Default output location for new images |

- **Keys are read, not copied.** A key referenced by variable name is read from the process environment or `$DSH_HOME/.credentials.yaml` at request time; the plugin never writes it anywhere. Only the optional direct-key field is stored, in `config.json`.
- **The settings routes require the DSH window.** `POST /dsh-image-gen/{state,config,test}` reject requests that do not come from an authenticated DSH browser session.
- **`GET /dsh-image-gen/image` is unauthenticated by design.** `?name=` is restricted to the plugin's own images directory and a strict filename pattern; `?path=` serves any local `.png/.jpg/.jpeg/.webp` under 40MB by absolute path, because that is how the tool card renders an image saved outside the plugin directory. It is only reachable on the DSH web server's own port — do not expose that port to a network you do not trust.
- The plugin never uploads anything except the prompt and settings to the endpoint you configured.

## Limitations

- **One image per call**, and no image editing / `img2img` / masks — prompt-to-image only.
- **Sizes must be supported by the provider.** An unsupported `size` is passed through and rejected by the endpoint.
- **Watermark removal is a request field** (`watermark: false`), not post-processing. Resolution and sharpness are untouched, but a provider that ignores the field still returns a watermarked image.
- **Per-token models are not counted** in the running total; only per-image billing is summed.
- **The interface is Chinese-only** in this version — the pill, settings page, tool card and error messages.
- The session switch is in memory: restarting DSH or reopening a session starts with it off.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Tool call rejected: 「生图」开关未打开 | The pill is off for this session. Click it (it turns green) and retry |
| `HTTP 403 … ModelNotOpen` | The Ark account has not opened that Seedream model. Open it in the Ark console (模型广场), or switch the provider to ModelGo |
| `找不到 API Key` | The variable name is empty, or that name is not in the environment or `.credentials.yaml`. Fill the direct-key field or add the variable |
| `生图 API 调用失败（HTTP 400）… watermark` | Handled automatically — the plugin retries once without the `watermark` field. If it still fails, the provider rejects another field; check the model name |
| Image in the tool card but not in the reply | `displayMode` is `thinking` or `none`. Set it to `both` |
| Model dropdown is empty | No provider is configured under **Settings → 模型**; type a model name by hand |
| `图片超过 40MB 上限` | The endpoint returned an oversized image; ask for a smaller size |

## Development

```text
dsh-image-gen/
├── index.js          # Host: generate_image tool, session grants + guard, HTTP routes, pricing, usage log
├── client.js         # Client: composer pill, settings page, tool card (loaded by DSH's module loader)
├── cordis.patch.yml  # Plugin row inserted into the profile
├── test/             # Offline tests (no network, no DSH needed)
└── package.json
```

Editing `client.js` takes effect after refreshing the DSH page; editing `index.js` needs a DSH restart or a plugin reload.

```sh
node --check index.js
node --check client.js
npm test
```

`npm test` runs four offline suites: the settings page renders all four display modes; the tool emits a DSH-shaped image block and never inline base64; the tool card renders running / settled / error states; `displayMode` controls the inline-image hint. Each test loads the real plugin file with stubbed `window` / `document` / `fetch`.

## License

MIT
