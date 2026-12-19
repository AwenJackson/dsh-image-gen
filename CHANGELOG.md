# Changelog

All notable changes to `dsh-image-gen` are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- **Capability-aware model pickers.** `/remote-models` now returns a `caps` list (`t2i` / `i2i` / `t2v` / `i2v` / `v2v`) derived from the provider's `input_modalities` / `output_modalities` (falling back to model-name heuristics when the API has no modality metadata). The workbench image/video model fields and the settings page turn into dropdowns that list only the models supporting the active mode; when the list cannot be fetched the field stays a text input.
- **Result areas.** After generating, the image tab shows a result card (preview, model, size, cost, prompt) with "继续修改这张图" / "做成视频" / "查看详情" / "打开位置"; the video tab shows the latest result next to the task queue, and every task has "查看详情".
- **Task and asset details.** Detail modals show the full prompt (no line clamp), model, parameters, references, task id, cost and media; "复用这条任务的参数" / "复用提示词和参数" fills the values back into the matching form.
- **Duration presets.** 5 / 8 / 10 / 15 / 30 s buttons next to the video duration field, which also accepts a custom value (1–60 s).

### Fixed
- The asset detail modal clipped the prompt to one line because the flex container shrank it; `.dmg-detail-prompt` / `.dmg-detail-media` no longer shrink.
- Cancelling a task whose upstream has no DELETE endpoint (ModelGo `400 endpoint not supported by provider`) used to fail with a raw HTTP error every time. The task is now flagged `cancelUnsupported`, the response explains 该模型不支持取消任务…, and the workbench hides 取消 and shows 该模型不支持取消 for it.

## [0.2.0] - 2026-12-19

### Added
- **Image-to-image.** `generate_image` accepts `referenceImages` (1–8 local paths, asset ids or http(s) URLs) and sends them as the Seedream `image` field; a single reference, multi-reference, and the `image` array payload shape are supported.
- **Video generation.** New `generate_video` tool (text-to-video, image-to-video with first / last frame and reference images, video-to-video with reference video / audio) over the ModelGo generic content-generation task protocol: submit, poll, download to disk, cancel.
- **Media workbench** (sidebar page, `sidebar.panellist` + `main` slots): image tab (t2i / i2i), video tab (t2v / i2v / v2v with a task queue, progress and cancel), library tab.
- **Asset library.** `assets.json` index with prompt, model, size, folder, archive flag and source; legacy `usage.jsonl` entries are imported; `list_media_assets` tool exposes the library to the model.
- **Folders.** Create / rename / delete folders, move assets between them, filter the library by folder; deleting a folder falls back to 未分类.
- **Archive box.** Archive and restore assets from the card or the lightbox; archived items are hidden from the normal library, filters and pickers.
- **Image lightbox.** Click an image to preview at full size: previous / next, zoom 1x–3x (click the image toggles 1x ↔ 2x), original, reveal, archive / restore, close; Esc / ← / → and clicking anywhere outside the image also close it.
- **Uploads & references.** Upload local files as references (`/upload`, `/upload-file`), pick references from the library, reuse an asset as "图生图" / "做成视频" input.
- **Settings.** `videoModel`, `videoResolution`, `videoDuration`, `videoRatio`, `outputDir`; the settings page shows video totals (count only, video cost is not estimated).
- **New routes**: `/assets`, `/assets/delete`, `/assets/reveal`, `/assets/move`, `/assets/archive`, `/folders`, `/media` (Range streaming), `/upload`, `/upload-file`, `/generate`, `/tasks`, `/tasks/cancel`, `/remote-models`.
- **Engine module** `engine.js` (request builders / response parsers for images and video) and **store module** `store.js` (assets / tasks JSON stores), with `test/engine.test.mjs` and `test/workbench-api.test.mjs`.

### Fixed
- The image lightbox and the asset picker are now rendered outside the scrolling workbench container as viewport-fixed overlays (the container's `backdrop-filter` used to become their containing block, so a preview opened from a scrolled position stayed on the first screen) and the workbench scroll is locked while an overlay is open; wheel events no longer scroll the page behind the preview.

### Changed
- `generate_image` now also returns `assetId` and `mode` (`t2i` / `i2i`), registers generated images into the asset library, and its description mentions reference images.
- The per-session guard covers both `generate_image` and `generate_video`; its message is now 「生图/视频」开关未打开…; the composer pill and settings labels read 生图/视频.
- Video tasks run in the background: the host polls queued / running tasks every 5 s and downloads the result; the workbench lists and cancels tasks.
- README rewritten for the 0.2.0 surface (bilingual).
- Test suite grown from 4 to 27 offline tests (`npm test`).

## [0.1.1] - 2026-12-14

### Fixed
- Declared support for DeepSeek Harness `0.3.0-rc.1`: `engines.dsh` now accepts `>=0.2.2-0 <0.3.0-0 || >=0.3.0-0 <0.4.0-0` (it previously stopped at `< 0.3.0`, which blocked the plugin on 0.3.0), and `dsh.compatibility` is declared.
- `dsh.client.inject` now lists the client packages that exist in 0.3.0 (`dsh-client-connection`, `dsh-client-locale`, `dsh-client-ui-renderer`, `dsh-cordis-client-runner`) instead of the retired `@deepseek-ai/dsh-client-runtime`, and sets `immediately: true`.
- README compatibility line updated to the new range.

## [0.1.0] - 2026-12-05

First published version.

### Added
- `generate_image` tool calling any OpenAI Images compatible endpoint (`POST {baseURL}/images/generations`), with `prompt`, `size`, `model`, `path`, and `keepWatermark` parameters.
- Per-session on/off pill under the composer; `tools.guard` rejects calls while the session switch is off.
- Settings page with provider presets (ModelGo, Volcengine Ark Seedream, OpenAI, custom), base URL, model, credential variable name, optional inline key, default size, per-image price, watermark removal, and display mode.
- Connection test that calls `GET {baseURL}/models` without generating an image.
- Inline rendering of the generated image in the reply, with original resolution and aspect ratio preserved.
- Image files written to `<workspace>/dsh-images/` by default, or to any path the model supplies.
- Per-image usage log (`usage.jsonl`) plus running totals per session, backed by a built-in price table for Seedream and gpt-image models and a per-image fallback price for everything else.
- `displayMode` setting (`both` / `conversation` / `thinking` / `none`) controlling where the image is shown.
- Client-side tool card that shows the spawned process output while generating and the image once the call settles.
- Offline test suite: settings rendering, tool output shape, tool card states, and display mode handling.
- One bilingual README, Chinese first with an English section below.
