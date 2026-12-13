# Changelog

All notable changes to `dsh-image-gen` are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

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
