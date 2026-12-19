# Changelog

All notable changes to `dsh-image-gen` are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- **Capability-aware model pickers.** `/remote-models` now returns a `caps` list (`t2i` / `i2i` / `t2v` / `i2v` / `v2v`) derived from the provider's `input_modalities` / `output_modalities` (falling back to model-name heuristics when the API has no modality metadata). The workbench image/video model fields and the settings page turn into dropdowns that list only the models supporting the active mode; when the list cannot be fetched the field stays a text input.
- **Result areas.** After generating, the image tab shows a result card (preview, model, size, cost, prompt) with "继续修改这张图" / "做成视频" / "查看详情" / "打开位置"; the video tab shows the latest result next to the task queue, and every task has "查看详情".
- **Task and asset details.** Detail modals show the full prompt (no line clamp), model, parameters, references, task id, cost and media; "复用这条任务的参数" / "复用提示词和参数" fills the values back into the matching form.
- **Duration presets.** 5 / 8 / 10 / 15 / 30 s buttons next to the video duration field, which also accepts a custom value (1–60 s).
- **Library search.** The workbench library now has a search box that matches prompts, model names, folder names and media kinds (case-insensitive, multiple keywords AND-ed). Search applies to the card grid and to the lightbox previous / next list; a clear button and a result counter are included.
- **Bulk library management.** Every asset card has a checkbox; a bulk bar selects all current results, moves the selection to a folder, archives / restores it, or moves it to the recycle bin. The bar stays visible with no selection so "全选当前" is always reachable.
- **Library keyboard shortcuts.** `/` focuses search, `Esc` clears search / selection (inside the search box it clears and blurs first), `Ctrl/⌘+A` selects all current results, `Delete` moves the selection to the recycle bin after confirmation. Shortcuts are ignored while typing in inputs or while a modal / lightbox is open.
- **Request timeouts and streaming download caps.** Image requests (180s), image downloads (60s), video creation (60s), video polling / cancel (30s) and video downloads (300s) now abort with a readable Chinese error instead of hanging. Video downloads enforce the 500 MB limit while streaming and reject oversized `content-length` responses before reading the body.
- **Offline coverage for the new behavior.** Engine timeout / size-cap tests, store corruption-backup and write-rollback tests, task state-machine tests (including a slow provider poll that must not block `GET /tasks`), HTTP auth / config / upload / image-path tests, and workbench client tests for search, selection, bulk actions and shortcuts.

### Changed
- **All non-preview routes now check the DSH browser session.** This includes the `GET` routes for config, assets, tasks, cost, recycle bin and remote models, not only mutations. Only the three read-only preview routes (`image`, `media`, `upload-file`) remain unauthenticated by design.
- **`GET /config` and the config save response never echo the stored API key.** They return `hasApiKey` instead; an empty key field keeps the existing key and only `clearApiKey: true` removes it. `test` falls back to the saved config when no full config is posted.
- **`GET /image?path=` is restricted to an allow-list.** It only serves image files inside the plugin image directory or files already registered in the asset library, instead of any absolute `.png/.jpg/.jpeg/.webp` path. Responses also carry `x-content-type-options: nosniff`.
- **Uploads are validated by content, not just filename.** The reference kind is sniffed from the file header; a declared-kind mismatch or unrecognised bytes are rejected with a clear message. Limits are 15 MB for images, 16 MB for video, 8 MB for audio (the old single 200 MB upload limit is gone); inline reference bodies on `generate` are capped at 30 MB.
- **Recycle-bin emptying deletes files before records and keeps failures.** A locked / undeletable file leaves its asset record in the recycle bin and returns `409` with the failed ids, instead of removing the record and orphaning the bytes. Assets sharing a file with a live record are not deleted.
- **Video task polling is single-flight, non-blocking and terminal-state safe.** Concurrent refresh requests for the same task share one provider call; active tasks are filtered before the 30-task slice and refreshed concurrently; `GET /tasks` returns the stored list immediately and refreshes in the background instead of awaiting up to 12 provider calls; compare-and-set guards prevent a late poll or a late cancel response from overwriting a finished / cancelled / deleted task, and a download that finishes after cancellation or deletion rolls back its file, asset record and usage entry.
- **README (Chinese and English) and test counts updated** for search / bulk actions / shortcuts, the new security and data-integrity behavior, and the offline suite.

### Fixed
- **Corrupt JSON no longer wipes data.** `assets.json`, `tasks.json` and `config.json` are no longer silently replaced by defaults when unreadable or malformed. Stores copy the damaged file to `*.corrupt-<timestamp>` and throw a readable error; config reports the damage and can be re-saved from settings. Missing files still start empty.
- **Failed store writes roll back in-memory state.** Asset / task persistence errors now reset the loaded state and propagate instead of being swallowed, so the next read reloads what is actually on disk instead of serving unsaved changes.
- **`removeFile` distinguishes "already gone" from other failures.** `ENOENT` still counts as removed; permission or lock errors return `false` so callers keep the record for a retry.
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
