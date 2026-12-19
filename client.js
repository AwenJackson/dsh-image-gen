/**
 * dsh-image-gen — client half.
 *
 * 1. A "生图" pill in `conversation.input.left` (next to the permission pill),
 *    session-scoped: green = on, the model may call `generate_image` on your
 *    words; off = the host refuses the tool.
 * 2. A Settings section (`settings.section`) to configure the image API:
 *    火山 Seedream / ModelGo / OpenAI / custom baseURL, reusing the API keys
 *    already in 「设置 → 模型」.
 *
 * Never break the composer or the settings rail: every failure degrades to a
 * neutral control with a readable tooltip.
 */
window.__ModuleLoader__.load({
  id: "dsh-image-gen",
  factory: function (require) {
    var module = { exports: {} };
    var exports = module.exports;

    var React = require("react");

    var PACKAGE_ID = "dsh-image-gen";
    var SLOT_NAME = "conversation.input.left";
    var ENTRY_ID = "dsh-image-gen-pill";
    var ENTRY_ORDER = 26;
    var SETTINGS_SLOT = "settings.section";
    var SETTINGS_NAV_ICON_SLOT = "settings.section.icon";
    var SETTINGS_ENTRY_ID = "dsh-image-gen-settings";
    var SETTINGS_ORDER = 60;
    var ROUTE = "/dsh-image-gen";
    var STATE_PATH = ROUTE + "/state";
    var CONFIG_PATH = ROUTE + "/config";
    var TEST_PATH = ROUTE + "/test";
    var COST_PATH = ROUTE + "/cost";
    var MODELS_PATH = ROUTE + "/models";
    var PRICE_PATH = ROUTE + "/price";
    var ASSETS_PATH = ROUTE + "/assets";
    var ASSET_DELETE_PATH = ROUTE + "/assets/delete";
    var ASSET_RESTORE_PATH = ROUTE + "/assets/restore";
    var ASSET_PURGE_PATH = ROUTE + "/assets/purge";
    var ASSET_REVEAL_PATH = ROUTE + "/assets/reveal";
    var ASSET_MOVE_PATH = ROUTE + "/assets/move";
    var FOLDERS_PATH = ROUTE + "/folders";
    var ASSETS_ARCHIVE_PATH = ROUTE + "/assets/archive";
    var UPLOAD_PATH = ROUTE + "/upload";
    var REF_LIMITS = { image: 15 * 1024 * 1024, video: 16 * 1024 * 1024, audio: 8 * 1024 * 1024 };
    var GENERATE_PATH = ROUTE + "/generate";
    var TASKS_PATH = ROUTE + "/tasks";
    var TASK_CANCEL_PATH = ROUTE + "/tasks/cancel";
    var TASK_DELETE_PATH = ROUTE + "/tasks/delete";
    var TASK_RESTORE_PATH = ROUTE + "/tasks/restore";
    var TASK_PURGE_PATH = ROUTE + "/tasks/purge";
    var RECYCLE_BIN_PATH = ROUTE + "/recycle-bin";
    var RECYCLE_BIN_EMPTY_PATH = ROUTE + "/recycle-bin/empty";
    var REMOTE_MODELS_PATH = ROUTE + "/remote-models";

    var WORKBENCH_PANEL_ID = "dsh-media-workbench";
    var WORKBENCH_PANEL_ORDER = 22;
    var MAX_IMAGE_REFS = 8;
    var MAX_VIDEO_REFS = 4;

    var STYLE_ID = "dsh-image-gen-style-v2";

    function apiUrl(path) {
      // webServer 路由直接注册在根路径（无鉴权）；/api 是认证桥，会把未知路径
      // 拒成 401/404，所以这里不走 /api 前缀。
      return path;
    }

    var WORKBENCH_CSS = [
      ".dmg-wb { box-sizing: border-box; width: 100%; min-width: 0; height: 100%; overflow: auto; padding: 24px 28px 48px; color: var(--dsw-alias-label-primary, #111); font-size: 13px; line-height: 1.55; background: rgba(255,255,255,.72); backdrop-filter: blur(22px) saturate(1.1); }",
      "body[data-ds-dark-theme] .dmg-wb { background: rgba(12,15,22,.62); }",
      ".dmg-wb *, .dmg-wb *::before, .dmg-wb *::after { box-sizing: border-box; }",
      ".dmg-lightbox, .dmg-lightbox *, .dmg-lightbox *::before, .dmg-lightbox *::after, .dmg-modal, .dmg-modal *, .dmg-modal *::before, .dmg-modal *::after { box-sizing: border-box; }",
      ".dmg-wb.dmg-locked { overflow: hidden; }",
      ".dmg-wb-inner { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }",
      ".dmg-wb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }",
      ".dmg-wb-title { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: .2px; }",
      ".dmg-wb-sub { margin: 4px 0 0; color: var(--dsw-alias-label-secondary, #666); font-size: 13px; }",
      ".dmg-wb-dirbox { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; min-width: 0; max-width: 100%; }",
      ".dmg-wb-dir { font-size: 12px; color: var(--dsw-alias-label-secondary, #666); max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".dmg-wb-tabs { display: inline-flex; gap: 4px; padding: 4px; border-radius: 10px; background: var(--dsw-alias-bg-subtle, rgba(127,127,127,.10)); align-self: flex-start; }",
      ".dmg-wb-tab { border: none; background: transparent; padding: 6px 16px; border-radius: 8px; font: inherit; font-weight: 500; font-size: 13px; cursor: pointer; color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-wb-tab[data-on='1'] { background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #111); box-shadow: 0 1px 2px rgba(0,0,0,.12); }",
      ".dmg-panel { border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.25)); border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; background: var(--dsw-alias-bg-base, transparent); }",
      ".dmg-modes { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }",
      ".dmg-chip { border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.28)); background: transparent; color: var(--dsw-alias-label-secondary, #666); font: inherit; font-size: 12px; font-weight: 500; padding: 4px 12px; border-radius: 999px; cursor: pointer; }",
      ".dmg-chip[data-on='1'] { border-color: var(--dsw-alias-brand-primary, #4a6cf7); color: var(--dsw-alias-brand-primary, #4a6cf7); background: var(--dsw-alias-brand-soft, rgba(74,108,247,.08)); }",
      ".dmg-textarea { width: 100%; min-height: 84px; resize: vertical; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1, #d0d0d0); background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 13px; line-height: 1.6; }",
      ".dmg-input, .dmg-select { height: 32px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, #d0d0d0); background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 13px; min-width: 0; }",
      ".dmg-row { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }",
      ".dmg-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1 1 120px; }",
      ".dmg-field > span { font-size: 12px; color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-btn { cursor: pointer; font: inherit; font-size: 13px; font-weight: 500; padding: 6px 14px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, #d0d0d0); background: transparent; color: var(--dsw-alias-label-primary, #111); white-space: nowrap; }",
      ".dmg-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }",
      ".dmg-btn.primary { background: #3b82f6; border-color: #3b82f6; color: #fff; }",
      ".dmg-btn.primary:disabled { opacity: .55; cursor: default; }",
      ".dmg-btn.ghost { font-size: 12px; padding: 4px 10px; }",
      ".dmg-link { border: none; background: transparent; padding: 0; font: inherit; font-size: 12px; color: var(--dsw-alias-brand-primary, #4a6cf7); cursor: pointer; }",
      ".dmg-link:hover { text-decoration: underline; }",
      ".dmg-link.danger { color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-muted { color: var(--dsw-alias-label-secondary, #888); font-size: 12px; }",
      ".dmg-notice { padding: 8px 12px; border-radius: 10px; font-size: 13px; line-height: 1.5; word-break: break-word; }",
      ".dmg-notice.ok { background: var(--dsw-alias-state-success-soft, rgba(46,125,50,.10)); color: var(--dsw-alias-state-success-primary, #2e7d32); }",
      ".dmg-notice.err { background: var(--dsw-alias-state-danger-soft, rgba(200,40,40,.10)); color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-refs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }",
      ".dmg-ref { position: relative; display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px 4px 4px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.28)); background: var(--dsw-alias-bg-subtle, rgba(127,127,127,.06)); max-width: 220px; }",
      ".dmg-ref img { width: 40px; height: 40px; object-fit: cover; border-radius: 6px; flex-shrink: 0; display: block; }",
      ".dmg-ref-file { width: 40px; height: 40px; border-radius: 6px; display: flex; align-items: center; justify-content: center; background: rgba(127,127,127,.18); font-size: 11px; flex-shrink: 0; }",
      ".dmg-ref-name { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 110px; }",
      ".dmg-ref-x { border: none; background: transparent; cursor: pointer; color: inherit; opacity: .6; font-size: 15px; line-height: 1; padding: 0 2px; }",
      ".dmg-ref-x:hover { opacity: 1; }",
      ".dmg-slots { display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end; }",
      ".dmg-slot { display: flex; flex-direction: column; gap: 4px; }",
      ".dmg-slot-label { font-size: 12px; color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-slot-empty { display: flex; gap: 6px; }",
      ".dmg-section-title { font-size: 13px; font-weight: 600; }",
      ".dmg-tasks { border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.25)); border-radius: 14px; padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; }",
      ".dmg-task { display: flex; gap: 10px; justify-content: space-between; align-items: flex-start; padding: 8px 0; border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.18)); }",
      ".dmg-task:first-of-type { border-top: none; }",
      ".dmg-task-main { min-width: 0; display: flex; flex-direction: column; gap: 3px; flex: 1; }",
      ".dmg-task-line { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 12px; }",
      ".dmg-task-mode { font-weight: 500; }",
      ".dmg-task-meta { color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-task-prompt { font-size: 12px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }",
      ".dmg-task-error { font-size: 12px; color: var(--dsw-alias-state-danger-primary, #b42318); word-break: break-word; }",
      ".dmg-status-chip { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: rgba(127,127,127,.14); white-space: nowrap; }",
      ".dmg-status-chip[data-state='succeeded'] { background: var(--dsw-alias-state-success-soft, rgba(46,125,50,.12)); color: var(--dsw-alias-state-success-primary, #2e7d32); }",
      ".dmg-status-chip[data-state='failed'], .dmg-status-chip[data-state='cancelled'] { background: var(--dsw-alias-state-danger-soft, rgba(200,40,40,.10)); color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-status-chip[data-state='running'], .dmg-status-chip[data-state='queued'] { background: var(--dsw-alias-brand-soft, rgba(74,108,247,.10)); color: var(--dsw-alias-brand-primary, #4a6cf7); }",
      ".dmg-lib-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }",
      ".dmg-lib-actions { display: flex; gap: 6px; align-items: center; }",
      ".dmg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }",
      ".dmg-asset { display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.25)); background: var(--dsw-alias-bg-base, transparent); min-width: 0; }",
      ".dmg-asset-media { background: rgba(127,127,127,.10); display: flex; align-items: center; justify-content: center; min-height: 120px; max-height: 260px; overflow: hidden; }",
      ".dmg-asset-media img, .dmg-asset-media video { display: block; width: 100%; height: auto; max-height: 260px; object-fit: contain; }",
      ".dmg-asset-media a { display: block; width: 100%; line-height: 0; }",
      ".dmg-asset-body { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 12px; min-width: 0; }",
      ".dmg-asset-prompt { font-size: 13px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }",
      ".dmg-asset-meta { font-size: 11px; color: var(--dsw-alias-label-secondary, #666); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".dmg-asset-time { font-size: 11px; color: var(--dsw-alias-label-secondary, #888); opacity: .8; }",
      ".dmg-asset-actions { display: flex; gap: 10px; flex-wrap: wrap; padding-top: 4px; }",
      ".dmg-empty { padding: 24px 8px; text-align: center; color: var(--dsw-alias-label-secondary, #666); font-size: 13px; }",
      ".dmg-modal { position: fixed; inset: 0; z-index: 50; background: rgba(6,8,14,.66); display: flex; align-items: center; justify-content: center; padding: 24px; }",
      ".dmg-modal-panel { width: min(720px, 100%); max-height: min(78vh, 640px); overflow: auto; overscroll-behavior: contain; background: #ffffff; color: #16181d; border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; border: 1px solid rgba(128,128,128,.25); box-shadow: 0 18px 60px rgba(0,0,0,.45); }",
      "body[data-ds-dark-theme] .dmg-modal-panel { background: #1a1f2b; color: #eef1f7; border-color: rgba(255,255,255,.14); }",
      ".dmg-modal-panel .dmg-muted { color: #6b7280; }",
      "body[data-ds-dark-theme] .dmg-modal-panel .dmg-muted { color: #9aa3b2; }",
      ".dmg-modal-panel .dmg-picker-item { background: rgba(127,127,127,.08); }",
      ".dmg-modal-panel .dmg-btn { border-color: rgba(128,128,128,.35); color: inherit; }",
      ".dmg-detail-panel { width: min(760px, 100%); }",
      ".dmg-detail-prompt { white-space: pre-wrap; word-break: break-word; font-size: 13px; line-height: 1.65; padding: 10px 12px; border-radius: 10px; background: rgba(127,127,127,.10); max-height: 32vh; overflow: auto; flex: 0 0 auto; }",
      ".dmg-detail-grid { display: grid; grid-template-columns: 86px 1fr; gap: 6px 12px; font-size: 12px; line-height: 1.55; }",
      ".dmg-detail-key { color: #6b7280; }",
      "body[data-ds-dark-theme] .dmg-detail-key { color: #9aa3b2; }",
      ".dmg-detail-val { word-break: break-word; white-space: pre-wrap; min-width: 0; }",
      ".dmg-detail-media { display: flex; justify-content: center; background: rgba(127,127,127,.10); border-radius: 10px; padding: 6px; flex: 0 0 auto; }",
      ".dmg-detail-media img, .dmg-detail-media video { display: block; max-width: 100%; max-height: 300px; border-radius: 8px; }",
      ".dmg-result { border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.25)); border-radius: 14px; padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; }",
      ".dmg-result-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; }",
      ".dmg-result-title { font-weight: 600; font-size: 13px; }",
      ".dmg-result-media { display: flex; justify-content: center; background: rgba(127,127,127,.08); border-radius: 10px; padding: 6px; }",
      ".dmg-result-media img, .dmg-result-media video { display: block; max-width: 100%; max-height: 420px; border-radius: 8px; }",
      ".dmg-result-prompt { font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; max-height: 120px; overflow: auto; color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-result-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }",
      ".dmg-progress { position: relative; height: 4px; border-radius: 2px; background: rgba(127,127,127,.18); overflow: hidden; }",
      ".dmg-progress > i { position: absolute; top: 0; bottom: 0; width: 38%; border-radius: 2px; background: #3b82f6; animation: dmg-progress-slide 1.25s ease-in-out infinite; }",
      "@keyframes dmg-progress-slide { 0% { left: -40%; } 100% { left: 100%; } }",
      ".dmg-task-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; flex-shrink: 0; }",
      ".dmg-duration-presets { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }",
      ".dmg-modal-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; }",
      ".dmg-picker-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }",
      ".dmg-picker-item { display: flex; flex-direction: column; gap: 4px; padding: 0; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.25)); border-radius: 10px; overflow: hidden; background: transparent; cursor: pointer; text-align: left; font: inherit; color: inherit; }",
      ".dmg-picker-item img, .dmg-picker-item video { display: block; width: 100%; height: 96px; object-fit: cover; background: rgba(127,127,127,.10); }",
      ".dmg-picker-item span { font-size: 11px; padding: 6px 8px 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".dmg-folders { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }",
      ".dmg-folder-chip { border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.28)); background: transparent; color: var(--dsw-alias-label-secondary, #666); font: inherit; font-size: 12px; font-weight: 500; padding: 3px 10px; border-radius: 8px; cursor: pointer; }",
      ".dmg-folder-chip[data-on='1'] { border-color: var(--dsw-alias-brand-primary, #4a6cf7); color: var(--dsw-alias-brand-primary, #4a6cf7); background: var(--dsw-alias-brand-soft, rgba(74,108,247,.08)); }",
      ".dmg-folder-chip:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }",
      ".dmg-folder-input { height: 26px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1, #d0d0d0); background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 12px; width: 140px; }",
      ".dmg-asset-open { border: none; padding: 0; margin: 0; background: transparent; cursor: zoom-in; display: block; width: 100%; line-height: 0; }",
      ".dmg-asset-open img { display: block; width: 100%; height: auto; max-height: 260px; object-fit: contain; }",
      ".dmg-folder-select { height: 24px; max-width: 120px; padding: 0 4px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.28)); background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 11px; }",
      ".dmg-lightbox { position: fixed; inset: 0; z-index: 80; background: rgba(8,10,16,.92); display: flex; flex-direction: column; }",
      ".dmg-lightbox-bar { order: 3; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 10px 20px 14px; color: #fff; font-size: 12px; flex-wrap: wrap; border-top: 1px solid rgba(255,255,255,.12); }",
      ".dmg-lightbox-tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center; }",
      ".dmg-lightbox-btn { cursor: pointer; border: 1px solid rgba(255,255,255,.28); background: rgba(255,255,255,.08); color: #fff; border-radius: 8px; font: inherit; font-size: 12px; padding: 4px 10px; text-decoration: none; }",
      ".dmg-lightbox-btn:hover { background: rgba(255,255,255,.18); }",
      ".dmg-lightbox-btn:disabled { opacity: .35; cursor: default; }",
      ".dmg-lightbox-stage { order: 1; flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; display: flex; padding: 44px 20px 16px; }",
      ".dmg-lightbox-img { margin: auto; display: block; border-radius: 6px; box-shadow: 0 8px 40px rgba(0,0,0,.5); background: rgba(255,255,255,.04); }",
      ".dmg-lightbox-caption { order: 2; padding: 0 20px 10px; color: rgba(255,255,255,.82); font-size: 12px; text-align: center; white-space: pre-wrap; word-break: break-word; line-height: 1.55; max-height: 22vh; overflow: auto; overscroll-behavior: contain; flex-shrink: 0; }",
      "/* ---- 2026 workbench refresh ---- */",
      ".dmg-wb { --dmg-line: var(--dsw-alias-border-l1, rgba(128,128,128,.22)); --dmg-brand: var(--dsw-alias-brand-primary, #4a6cf7); --dmg-brand-soft: var(--dsw-alias-brand-soft, rgba(74,108,247,.10)); --dmg-panel: var(--dsw-alias-bg-base, #fff); padding: 30px 32px 64px; background: radial-gradient(1100px 520px at 12% -10%, rgba(74,108,247,.10), transparent 62%), rgba(247,249,253,.86); }",
      "body[data-ds-dark-theme] .dmg-wb { --dmg-panel: rgba(20,25,36,.72); background: radial-gradient(1100px 520px at 12% -10%, rgba(76,112,255,.14), transparent 62%), rgba(10,13,20,.74); }",
      ".dmg-wb-inner { max-width: 1320px; gap: 20px; }",
      ".dmg-wb-head { align-items: center; gap: 24px; }",
      ".dmg-wb-brand { display: flex; align-items: center; gap: 14px; min-width: 0; }",
      ".dmg-brand-mark { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; flex-shrink: 0; font-size: 20px; font-weight: 700; letter-spacing: -.04em; color: #fff; background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 55%, #2cc7c0 120%); box-shadow: 0 8px 24px rgba(79,124,255,.28), inset 0 1px 0 rgba(255,255,255,.35); }",
      ".dmg-eyebrow { margin-bottom: 2px; font-size: 10px; font-weight: 700; letter-spacing: .18em; color: var(--dsw-alias-label-tertiary, #8b93a5); }",
      ".dmg-wb-title { margin: 0; font-size: 28px; font-weight: 600; line-height: 1.2; letter-spacing: -.02em; }",
      ".dmg-wb-sub { margin: 6px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #666); line-height: 1.55; }",
      ".dmg-wb-dirbox { flex-direction: row; align-items: center; gap: 10px; min-width: 0; max-width: 100%; padding: 7px 8px 7px 12px; border: 1px solid var(--dmg-line); border-radius: 14px; background: var(--dsw-alias-bg-subtle, rgba(127,127,127,.05)); box-shadow: 0 1px 2px rgba(16,24,40,.03); }",
      ".dmg-dir-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; max-width: 340px; }",
      ".dmg-dir-label { font-size: 10px; font-weight: 600; letter-spacing: .06em; color: var(--dsw-alias-label-tertiary, #8b93a5); }",
      ".dmg-wb-dir { max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-dir-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }",
      ".dmg-dir-settings { width: 30px; height: 30px; background: transparent; }",
      ".dmg-wb-tabs { display: flex; align-self: flex-start; max-width: 100%; gap: 4px; padding: 5px; border-radius: 14px; border: 1px solid var(--dmg-line); background: var(--dsw-alias-bg-subtle, rgba(127,127,127,.07)); overflow-x: auto; }",
      ".dmg-wb-tab { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 10px; white-space: nowrap; font-size: 13px; transition: background .15s ease, color .15s ease, box-shadow .15s ease; }",
      ".dmg-wb-tab:hover { background: rgba(127,127,127,.08); color: var(--dsw-alias-label-primary, #111); }",
      ".dmg-wb-tab[data-on='1'] { background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #111); box-shadow: 0 1px 3px rgba(0,0,0,.10), 0 1px 1px rgba(0,0,0,.04); }",
      ".dmg-wb-tab-count { min-width: 20px; height: 18px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums; background: rgba(127,127,127,.14); color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-wb-tab-count[data-tone='live'] { background: var(--dsw-alias-brand-soft, rgba(74,108,247,.10)); color: var(--dsw-alias-brand-primary, #4a6cf7); }",
      ".dmg-wb-tab-count[data-tone='trash'] { background: var(--dsw-alias-state-danger-soft, rgba(180,35,24,.10)); color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-btn { transition: background .15s ease, border-color .15s ease, color .15s ease, box-shadow .15s ease; }",
      ".dmg-btn.small { padding: 5px 10px; border-radius: 8px; font-size: 12px; }",
      ".dmg-btn.primary { background: linear-gradient(135deg, #4f7cff, #3b6bf0); border-color: #3b6cf0; box-shadow: 0 2px 8px rgba(59,108,240,.22); }",
      ".dmg-btn.primary:hover:not(:disabled) { background: linear-gradient(135deg, #446ff0, #315fdf); }",
      ".dmg-btn.danger-ghost { color: var(--dsw-alias-state-danger-primary, #b42318); border-color: var(--dsw-alias-state-danger-primary, #b42318); background: transparent; }",
      ".dmg-btn.danger-ghost:hover:not(:disabled) { background: var(--dsw-alias-state-danger-soft, rgba(180,35,24,.08)); }",
      ".dmg-btn.danger-text { color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-btn:disabled { opacity: .48; cursor: default; }",
      ".dmg-wb button:focus-visible, .dmg-wb summary:focus-visible, .dmg-wb select:focus-visible, .dmg-wb input:focus-visible, .dmg-wb textarea:focus-visible { outline: 2px solid var(--dmg-brand); outline-offset: 2px; }",
      ".dmg-library { display: grid; grid-template-columns: 214px minmax(0, 1fr); border: 1px solid var(--dmg-line); border-radius: 20px; background: var(--dmg-panel); box-shadow: 0 8px 30px rgba(16,24,40,.04); }",
      "body[data-ds-dark-theme] .dmg-library, body[data-ds-dark-theme] .dmg-recycle, body[data-ds-dark-theme] .dmg-tasks { background: rgba(20,25,36,.68); box-shadow: 0 10px 32px rgba(0,0,0,.20); }",
      ".dmg-lib-side { display: flex; flex-direction: column; gap: 14px; min-width: 0; padding: 18px 12px 16px; border-right: 1px solid var(--dmg-line); border-radius: 19px 0 0 19px; background: rgba(127,127,127,.045); }",
      "body[data-ds-dark-theme] .dmg-lib-side { background: rgba(255,255,255,.025); }",
      ".dmg-side-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 8px; }",
      ".dmg-side-title { font-size: 13px; font-weight: 600; }",
      ".dmg-side-note { font-size: 10px; color: var(--dsw-alias-label-tertiary, #8b93a5); }",
      ".dmg-folder-list { display: flex; flex-direction: column; gap: 2px; min-width: 0; }",
      ".dmg-folder-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 8px 9px; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--dsw-alias-label-secondary, #555); font: inherit; font-size: 12px; text-align: left; cursor: pointer; transition: background .15s ease, color .15s ease; }",
      ".dmg-folder-item:hover { background: rgba(127,127,127,.08); color: var(--dsw-alias-label-primary, #111); }",
      ".dmg-folder-item[data-on='1'] { background: var(--dmg-brand-soft); border-color: rgba(74,108,247,.16); color: var(--dmg-brand); font-weight: 600; }",
      ".dmg-folder-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".dmg-folder-count { flex-shrink: 0; font-size: 10px; opacity: .75; font-variant-numeric: tabular-nums; }",
      ".dmg-folder-create, .dmg-folder-manage { display: flex; flex-direction: column; gap: 7px; padding: 12px 6px 0; border-top: 1px solid var(--dmg-line); }",
      ".dmg-side-label { font-size: 10px; font-weight: 600; letter-spacing: .06em; color: var(--dsw-alias-label-tertiary, #8b93a5); }",
      ".dmg-folder-create-row { display: flex; gap: 6px; }",
      ".dmg-side-input { flex: 1; width: auto; min-width: 0; height: 28px; border-radius: 8px; font-size: 12px; }",
      ".dmg-folder-current-row { display: flex; align-items: center; gap: 7px; min-width: 0; padding-top: 1px; }",
      ".dmg-folder-current-dot { width: 7px; height: 7px; flex-shrink: 0; border-radius: 50%; background: linear-gradient(135deg, #5b83ff, #8a63ff); box-shadow: 0 0 0 3px rgba(91,131,255,.12); }",
      ".dmg-folder-current { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".dmg-folder-manage-actions { display: flex; align-items: center; gap: 1px; flex-shrink: 0; margin-left: auto; }",
      ".dmg-folder-action { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0; border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-tertiary, #8b93a5); cursor: pointer; transition: background .15s ease, color .15s ease, transform .15s ease; }",
      ".dmg-folder-action:hover { background: var(--dmg-brand-soft); color: var(--dmg-brand); }",
      ".dmg-folder-action.danger:hover { background: var(--dsw-alias-state-danger-soft, rgba(180,35,24,.10)); color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-folder-action:active { transform: scale(.94); }",
      ".dmg-folder-edit { display: flex; align-items: center; gap: 4px; min-width: 0; }",
      ".dmg-folder-edit .dmg-side-input { height: 30px; border-radius: 9px; }",
      ".dmg-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; flex-shrink: 0; border: 1px solid var(--dmg-line, rgba(128,128,128,.24)); border-radius: 9px; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-secondary, #666); font: inherit; cursor: pointer; transition: background .15s ease, color .15s ease, border-color .15s ease, transform .15s ease; }",
      ".dmg-icon-btn:hover:not(:disabled) { border-color: rgba(74,108,247,.30); background: var(--dmg-brand-soft, rgba(74,108,247,.10)); color: var(--dmg-brand, #4a6cf7); }",
      ".dmg-icon-btn:active:not(:disabled) { transform: scale(.95); }",
      ".dmg-icon-btn:disabled { opacity: .48; cursor: default; }",
      ".dmg-icon-btn.danger:hover:not(:disabled) { border-color: rgba(180,35,24,.28); background: var(--dsw-alias-state-danger-soft, rgba(180,35,24,.10)); color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-icon-btn.dmg-icon-confirm { background: #4a6cf7; border-color: #4a6cf7; color: #fff; box-shadow: 0 2px 6px rgba(59,97,236,.24); }",
      ".dmg-icon-btn.dmg-icon-confirm:hover:not(:disabled) { background: #3b61ec; border-color: #3b61ec; color: #fff; }",
      "body[data-ds-dark-theme] .dmg-icon-btn { background: rgba(255,255,255,.04); color: #aab3c5; }",
      "body[data-ds-dark-theme] .dmg-icon-btn.dmg-icon-confirm { background: #4a6cf7; border-color: #4a6cf7; color: #fff; }",
      "body[data-ds-dark-theme] .dmg-folder-action { color: #8b96aa; }",
      ".dmg-modal-panel .dmg-icon-btn { background: rgba(127,127,127,.08); color: inherit; border-color: rgba(128,128,128,.30); }",
      ".dmg-modal-panel .dmg-icon-btn:hover:not(:disabled) { background: rgba(74,108,247,.14); color: var(--dsw-alias-brand-primary, #4a6cf7); }",
      ".dmg-modal-panel .dmg-btn.primary { color: #fff; border-color: #3b6cf0; }",
      ".dmg-modal button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4a6cf7); outline-offset: 2px; }",
      ".dmg-settings-modal { z-index: 60; }",
      ".dmg-settings-panel { width: min(560px, 100%); max-height: none; overflow: visible; gap: 16px; padding: 20px 22px; border-radius: 18px; }",
      ".dmg-settings-kicker { margin-top: 3px; font-size: 12px; color: #7b8496; }",
      "body[data-ds-dark-theme] .dmg-settings-kicker { color: #98a2b3; }",
      ".dmg-settings-field { display: flex; flex-direction: column; gap: 8px; }",
      ".dmg-settings-label-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }",
      ".dmg-settings-label { font-size: 13px; font-weight: 600; }",
      ".dmg-settings-reset { padding: 0; border: none; background: transparent; color: var(--dsw-alias-brand-primary, #4a6cf7); font: inherit; font-size: 12px; cursor: pointer; }",
      ".dmg-settings-reset:hover { text-decoration: underline; }",
      ".dmg-settings-input { width: 100%; height: 40px; padding: 0 12px; border: 1px solid rgba(128,128,128,.32); border-radius: 10px; background: rgba(127,127,127,.06); color: inherit; font: inherit; font-size: 13px; }",
      "body[data-ds-dark-theme] .dmg-settings-input { background: rgba(255,255,255,.05); border-color: rgba(255,255,255,.16); }",
      ".dmg-settings-input::placeholder { color: #8b93a5; opacity: .75; }",
      ".dmg-settings-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #4a6cf7); box-shadow: 0 0 0 3px rgba(74,108,247,.14); }",
      ".dmg-settings-hint { margin: 0; font-size: 12px; line-height: 1.65; color: #6b7280; }",
      "body[data-ds-dark-theme] .dmg-settings-hint { color: #9aa3b2; }",
      ".dmg-settings-default { margin: 0; font-size: 11px; line-height: 1.55; color: #8b93a5; word-break: break-all; }",
      ".dmg-settings-error { padding: 8px 10px; border: 1px solid rgba(180,35,24,.28); border-radius: 9px; background: rgba(180,35,24,.08); color: #d6453b; font-size: 12px; }",
      "body[data-ds-dark-theme] .dmg-settings-error { color: #ff9d95; }",
      ".dmg-settings-actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 2px; }",
      ".dmg-settings-actions .dmg-btn { min-width: 78px; height: 34px; border-radius: 9px; }",
      ".dmg-library-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; padding: 20px 22px 24px; }",
      ".dmg-lib-head { align-items: flex-start; gap: 16px; }",
      ".dmg-lib-title-wrap { min-width: 0; }",
      ".dmg-lib-title { margin: 2px 0 0; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; font-size: 20px; font-weight: 600; letter-spacing: -.01em; }",
      ".dmg-lib-total { padding: 2px 8px; border-radius: 999px; background: rgba(127,127,127,.10); color: var(--dsw-alias-label-secondary, #666); font-size: 11px; font-weight: 500; }",
      ".dmg-lib-desc { max-width: 620px; margin: 5px 0 0; color: var(--dsw-alias-label-secondary, #666); font-size: 12px; line-height: 1.6; }",
      ".dmg-lib-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
      ".dmg-lib-switch { display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px; background: rgba(127,127,127,.09); }",
      ".dmg-seg { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 5px 10px; border: none; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary, #666); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; }",
      ".dmg-seg[data-on='1'] { background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #111); box-shadow: 0 1px 2px rgba(0,0,0,.12); }",
      "body[data-ds-dark-theme] .dmg-wb-tab[data-on='1'], body[data-ds-dark-theme] .dmg-seg[data-on='1'] { background: rgba(255,255,255,.10); color: #f4f6fb; }",
      ".dmg-seg-count { font-size: 10px; opacity: .7; font-variant-numeric: tabular-nums; }",
      ".dmg-lib-tools { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }",
      ".dmg-lib-search { position: relative; display: flex; align-items: center; flex: 1 1 220px; min-width: 180px; max-width: 380px; }",
      ".dmg-lib-search-icon { position: absolute; left: 10px; color: var(--dmg-text-3); font-size: 14px; pointer-events: none; }",
      ".dmg-lib-search-input { width: 100%; height: 32px; padding: 0 30px 0 28px; border: 1px solid var(--dmg-line-strong); border-radius: 10px; background: var(--dmg-surface); color: var(--dmg-text); font: inherit; font-size: 12px; }",
      ".dmg-lib-search-input::placeholder { color: var(--dmg-text-3); }",
      ".dmg-lib-search-input:focus { outline: 2px solid var(--dmg-brand-line); outline-offset: 1px; }",
      ".dmg-lib-search-clear { position: absolute; right: 4px; width: 24px; height: 24px; border: none; border-radius: 7px; background: transparent; color: var(--dmg-text-2); font-size: 16px; line-height: 1; cursor: pointer; }",
      ".dmg-lib-search-clear:hover { background: var(--dmg-hover); color: var(--dmg-text); }",
      ".dmg-asset.selected { border-color: var(--dmg-brand); box-shadow: 0 0 0 2px var(--dmg-brand-soft), 0 10px 26px rgba(16,24,40,.10); }",
      ".dmg-asset-check { position: absolute; top: 9px; left: 10px; z-index: 4; display: grid; place-items: center; width: 26px; height: 26px; border: 1px solid rgba(255,255,255,.30); border-radius: 8px; background: rgba(12,16,24,.58); backdrop-filter: blur(8px); cursor: pointer; }",
      ".dmg-asset-check input { width: 14px; height: 14px; margin: 0; accent-color: var(--dmg-brand); cursor: pointer; }",
      ".dmg-bulkbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 9px 11px; border: 1px solid var(--dmg-brand-line); border-radius: 12px; background: var(--dmg-brand-soft); }",
      ".dmg-bulkbar.idle { border-color: var(--dmg-line); background: transparent; }",
      ".dmg-bulkbar.idle .dmg-bulkbar-hint { color: var(--dmg-text-3); }",
      ".dmg-bulkbar-info { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 12px; }",
      ".dmg-bulkbar-info strong { font-weight: 600; color: var(--dmg-text); }",
      ".dmg-bulkbar-hint { color: var(--dmg-text-2); font-size: 11px; }",
      ".dmg-bulkbar-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }",
      ".dmg-bulk-select { height: 28px; padding: 0 7px; border: 1px solid var(--dmg-line-strong); border-radius: 8px; background: var(--dmg-surface); color: var(--dmg-text); font: inherit; font-size: 12px; }",
      ".dmg-kind-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; }",
      ".dmg-chip-count { font-size: 10px; opacity: .65; font-variant-numeric: tabular-nums; }",
      ".dmg-lib-result { color: var(--dsw-alias-label-tertiary, #8b93a5); font-size: 11px; font-variant-numeric: tabular-nums; }",
      ".dmg-grid { grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); gap: 14px; align-items: stretch; }",
      ".dmg-asset { position: relative; overflow: visible; border: 1px solid var(--dmg-line); border-radius: 16px; background: var(--dsw-alias-bg-base, #fff); box-shadow: 0 1px 2px rgba(16,24,40,.04); transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }",
      ".dmg-asset:hover { transform: translateY(-2px); border-color: rgba(74,108,247,.28); box-shadow: 0 10px 26px rgba(16,24,40,.10); }",
      "body[data-ds-dark-theme] .dmg-asset { background: rgba(255,255,255,.03); }",
      "body[data-ds-dark-theme] .dmg-asset:hover { box-shadow: 0 12px 28px rgba(0,0,0,.32); }",
      ".dmg-asset-media { position: relative; display: flex; align-items: center; justify-content: center; aspect-ratio: 16 / 10; min-height: 0; max-height: none; overflow: hidden; border-radius: 15px 15px 0 0; background: linear-gradient(135deg, rgba(127,127,127,.12), rgba(127,127,127,.04)); }",
      ".dmg-asset-media img, .dmg-asset-media video { display: block; width: 100%; height: 100%; max-height: none; object-fit: cover; }",
      ".dmg-asset-media video { object-fit: contain; background: #0c1017; }",
      ".dmg-asset-open { width: 100%; height: 100%; }",
      ".dmg-asset-open img { width: 100%; height: 100%; max-height: none; object-fit: cover; transition: transform .35s ease; }",
      ".dmg-asset:hover .dmg-asset-open img { transform: scale(1.025); }",
      ".dmg-asset-badge { position: absolute; top: 10px; left: 44px; z-index: 2; padding: 3px 8px; border: 1px solid rgba(255,255,255,.16); border-radius: 999px; background: rgba(12,16,24,.58); color: #fff; font-size: 10px; font-weight: 600; line-height: 1.4; letter-spacing: .03em; backdrop-filter: blur(8px); }",
      ".dmg-asset-badge.archived { left: auto; right: 10px; border-color: rgba(255,255,255,.30); background: rgba(255,255,255,.86); color: #3b4252; }",
      "body[data-ds-dark-theme] .dmg-asset-badge.archived { background: rgba(28,34,48,.88); color: #e4e8f0; }",
      ".dmg-asset-duration { position: absolute; right: 10px; bottom: 10px; z-index: 2; padding: 3px 7px; border-radius: 7px; background: rgba(8,11,18,.68); color: #fff; font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums; backdrop-filter: blur(8px); }",
      ".dmg-asset-body { flex: 1; gap: 7px; padding: 12px 13px; }",
      ".dmg-asset-prompt { min-height: 40px; font-size: 13px; line-height: 1.55; -webkit-line-clamp: 2; }",
      ".dmg-asset-meta { font-size: 10.5px; line-height: 1.45; letter-spacing: .01em; }",
      ".dmg-card-info { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }",
      ".dmg-card-folder { display: inline-flex; align-items: center; gap: 5px; flex: 1; min-width: 0; }",
      ".dmg-card-folder-label { flex-shrink: 0; color: var(--dsw-alias-label-tertiary, #8b93a5); font-size: 10px; }",
      ".dmg-card-folder .dmg-folder-select { flex: 1; min-width: 0; max-width: 112px; height: 24px; padding: 0 5px; border-color: transparent; border-radius: 7px; background: rgba(127,127,127,.06); color: var(--dsw-alias-label-secondary, #666); font-size: 11px; }",
      ".dmg-card-folder .dmg-folder-select:hover { border-color: var(--dmg-line); }",
      ".dmg-asset-time { flex-shrink: 0; font-size: 10.5px; opacity: .8; }",
      ".dmg-asset-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 2px; padding-top: 8px; border-top: 1px solid var(--dmg-line); }",
      ".dmg-card-btn { padding: 5px 9px; border: 1px solid var(--dmg-line); border-radius: 8px; background: rgba(127,127,127,.04); color: var(--dsw-alias-label-primary, #111); font: inherit; font-size: 11.5px; font-weight: 500; cursor: pointer; transition: background .15s ease, border-color .15s ease, color .15s ease; }",
      ".dmg-card-btn:hover { background: var(--dmg-brand-soft); border-color: rgba(74,108,247,.25); color: var(--dmg-brand); }",
      ".dmg-card-link { padding: 4px 2px; border: none; background: transparent; color: var(--dsw-alias-label-secondary, #666); font: inherit; font-size: 11.5px; font-weight: 500; white-space: nowrap; cursor: pointer; }",
      ".dmg-card-link:hover { color: var(--dmg-brand); }",
      ".dmg-card-link.danger { color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-more { position: relative; margin-left: auto; }",
      ".dmg-more > summary { list-style: none; padding: 5px 6px; border-radius: 7px; user-select: none; }",
      ".dmg-more > summary::-webkit-details-marker { display: none; }",
      ".dmg-more > summary::after { content: '⌄'; display: inline-block; margin-left: 4px; transform: translateY(-1px); transition: transform .15s ease; }",
      ".dmg-more[open] > summary::after { transform: translateY(-1px) rotate(180deg); }",
      ".dmg-more > summary:hover { background: rgba(127,127,127,.08); color: var(--dsw-alias-label-primary, #111); }",
      ".dmg-more-menu { position: absolute; right: 0; bottom: calc(100% + 6px); z-index: 30; min-width: 128px; display: flex; flex-direction: column; gap: 1px; padding: 5px; border: 1px solid var(--dmg-line); border-radius: 11px; background: var(--dsw-alias-bg-base, #fff); box-shadow: 0 10px 30px rgba(16,24,40,.16); }",
      "body[data-ds-dark-theme] .dmg-more-menu { background: #1c2230; box-shadow: 0 12px 32px rgba(0,0,0,.45); }",
      ".dmg-more-menu button { padding: 7px 9px; border: none; border-radius: 7px; background: transparent; color: inherit; font: inherit; font-size: 12px; text-align: left; white-space: nowrap; cursor: pointer; }",
      ".dmg-more-menu button:hover { background: rgba(127,127,127,.10); }",
      ".dmg-more-menu button.danger { color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dmg-lib-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 54px 16px 60px; border: 1px dashed var(--dmg-line); border-radius: 14px; background: rgba(127,127,127,.025); text-align: center; }",
      ".dmg-lib-empty-art { width: 52px; height: 52px; display: grid; place-items: center; margin-bottom: 4px; border-radius: 16px; background: var(--dmg-brand-soft); color: var(--dmg-brand); font-size: 22px; }",
      ".dmg-lib-empty h3 { margin: 0; font-size: 14px; font-weight: 600; }",
      ".dmg-lib-empty p { max-width: 440px; margin: 0; color: var(--dsw-alias-label-secondary, #666); font-size: 12px; line-height: 1.65; }",
      ".dmg-lib-empty-actions { display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }",
      ".dmg-tasks { gap: 0; padding: 16px 18px; border: 1px solid var(--dmg-line); border-radius: 18px; }",
      ".dmg-tasks-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 10px; }",
      ".dmg-tasks-sub { margin-top: 3px; color: var(--dsw-alias-label-secondary, #666); font-size: 11px; line-height: 1.5; }",
      ".dmg-tasks-count { padding: 2px 8px; border-radius: 999px; background: rgba(127,127,127,.10); color: var(--dsw-alias-label-secondary, #666); font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums; }",
      ".dmg-task { gap: 16px; padding: 12px 0; border-top: 1px solid var(--dmg-line); }",
      ".dmg-task-main { gap: 5px; }",
      ".dmg-task-prompt { font-size: 12px; line-height: 1.55; }",
      ".dmg-task-actions { justify-content: flex-end; gap: 6px; }",
      ".dmg-recycle { display: flex; flex-direction: column; gap: 20px; padding: 22px; border: 1px solid var(--dmg-line); border-radius: 20px; background: var(--dmg-panel); box-shadow: 0 8px 30px rgba(16,24,40,.04); }",
      ".dmg-recycle-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }",
      ".dmg-recycle-title { margin: 2px 0 0; font-size: 22px; font-weight: 600; letter-spacing: -.01em; }",
      ".dmg-recycle-desc { max-width: 640px; margin: 5px 0 0; color: var(--dsw-alias-label-secondary, #666); font-size: 12px; line-height: 1.65; }",
      ".dmg-recycle-head-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }",
      ".dmg-recycle-total { padding: 4px 10px; border-radius: 999px; background: rgba(127,127,127,.08); color: var(--dsw-alias-label-secondary, #666); font-size: 11px; font-variant-numeric: tabular-nums; }",
      ".dmg-recycle-section { display: flex; flex-direction: column; gap: 10px; }",
      ".dmg-recycle-section + .dmg-recycle-section { padding-top: 18px; border-top: 1px solid var(--dmg-line); }",
      ".dmg-recycle-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }",
      ".dmg-recycle-section-head h3 { display: flex; align-items: center; gap: 7px; margin: 0; font-size: 14px; font-weight: 600; }",
      ".dmg-recycle-count { padding: 1px 7px; border-radius: 999px; background: rgba(127,127,127,.10); color: var(--dsw-alias-label-secondary, #666); font-size: 10px; font-weight: 600; }",
      ".dmg-recycle-hint { color: var(--dsw-alias-label-tertiary, #8b93a5); font-size: 11px; line-height: 1.5; }",
      ".dmg-trash-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }",
      ".dmg-trash-card { display: flex; flex-direction: column; min-width: 0; border: 1px solid var(--dmg-line); border-radius: 14px; background: var(--dsw-alias-bg-base, #fff); overflow: hidden; }",
      "body[data-ds-dark-theme] .dmg-trash-card, body[data-ds-dark-theme] .dmg-trash-task { background: rgba(255,255,255,.03); }",
      ".dmg-trash-thumb { position: relative; aspect-ratio: 16 / 10; overflow: hidden; border-radius: 13px 13px 0 0; background: rgba(127,127,127,.08); }",
      ".dmg-trash-thumb img, .dmg-trash-thumb video { display: block; width: 100%; height: 100%; object-fit: cover; }",
      ".dmg-trash-thumb video { object-fit: contain; background: #0b0f16; }",
      ".dmg-trash-body { flex: 1; display: flex; flex-direction: column; gap: 6px; padding: 11px 12px 12px; }",
      ".dmg-trash-prompt { font-size: 12.5px; line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }",
      ".dmg-trash-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary, #666); font-size: 10.5px; }",
      ".dmg-trash-when { color: var(--dsw-alias-label-secondary, #666); font-size: 10.5px; opacity: .85; }",
      ".dmg-trash-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-top: auto; padding-top: 7px; border-top: 1px solid var(--dmg-line); }",
      ".dmg-trash-tasks { display: flex; flex-direction: column; gap: 8px; }",
      ".dmg-trash-task { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 12px 14px; border: 1px solid var(--dmg-line); border-radius: 12px; background: rgba(127,127,127,.025); }",
      ".dmg-trash-task-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }",
      ".dmg-trash-task .dmg-trash-actions { flex-shrink: 0; margin-top: 0; padding-top: 0; border-top: none; }",
      ".dmg-trash-task .dmg-trash-when { margin-left: auto; }",
      ".dmg-trash-note { margin-top: 2px; padding: 5px 8px; border-radius: 8px; background: var(--dsw-alias-state-warning-soft, rgba(180,120,0,.08)); color: var(--dsw-alias-state-warning-primary, #9a6700); font-size: 11px; line-height: 1.5; }",
      ".dmg-recycle-empty { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 56px 16px 62px; border: 1px dashed var(--dmg-line); border-radius: 14px; text-align: center; }",
      ".dmg-recycle-empty-icon { width: 58px; height: 58px; display: grid; place-items: center; margin-bottom: 4px; border-radius: 18px; background: rgba(127,127,127,.08); color: var(--dsw-alias-label-secondary, #666); }",
      ".dmg-recycle-empty h3 { margin: 0; font-size: 14px; font-weight: 600; }",
      ".dmg-recycle-empty p { max-width: 450px; margin: 0; color: var(--dsw-alias-label-secondary, #666); font-size: 12px; line-height: 1.65; }",
      "@media (max-width: 820px) { .dmg-wb { padding: 20px 16px 48px; } .dmg-wb-inner { gap: 16px; } .dmg-wb-title { font-size: 24px; } .dmg-wb-dirbox { align-items: center; } .dmg-library { grid-template-columns: 1fr; } .dmg-lib-side { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,220px); align-items: start; gap: 12px 16px; padding: 14px; border-right: none; border-bottom: 1px solid var(--dmg-line); border-radius: 19px 19px 0 0; } .dmg-side-head { grid-column: 1 / -1; padding: 0; } .dmg-folder-list { grid-column: 1; } .dmg-folder-create { grid-column: 2; padding: 0; border-top: none; } .dmg-folder-manage { grid-column: 1 / -1; } .dmg-lib-head { flex-direction: column; } .dmg-lib-actions { width: 100%; justify-content: space-between; } .dmg-task { flex-direction: column; gap: 8px; } .dmg-task-actions { justify-content: flex-start; } .dmg-trash-task { flex-direction: column; gap: 10px; } .dmg-trash-task .dmg-trash-actions { width: 100%; padding-top: 8px; border-top: 1px solid var(--dmg-line); } }",
      "@media (max-width: 560px) { .dmg-wb { padding: 16px 12px 40px; } .dmg-wb-brand { align-items: flex-start; gap: 10px; } .dmg-brand-mark { width: 38px; height: 38px; border-radius: 12px; font-size: 17px; } .dmg-wb-title { font-size: 22px; } .dmg-wb-dirbox { width: 100%; } .dmg-wb-dir { max-width: 100%; } .dmg-wb-tabs { width: 100%; } .dmg-wb-tab { flex: 1 1 auto; justify-content: center; padding: 8px 10px; } .dmg-lib-side { display: flex; } .dmg-library-main, .dmg-recycle { padding: 16px 14px 18px; } .dmg-grid, .dmg-trash-grid { grid-template-columns: 1fr; } .dmg-lib-actions { align-items: stretch; } .dmg-lib-switch { flex: 1; } .dmg-seg { flex: 1; } .dmg-recycle-head-actions { width: 100%; justify-content: space-between; } .dmg-card-info { flex-wrap: wrap; } .dmg-card-folder { flex: 1 1 100%; } .dmg-asset-actions { gap: 7px; } }",
      "/* ---- theme contrast pass ---- */",
      ".dmg-wb, .dmg-modal, .dmg-lightbox { --dmg-text: #1a2433; --dmg-text-2: #526075; --dmg-text-3: #667085; --dmg-line: rgba(15,23,42,.16); --dmg-line-strong: rgba(15,23,42,.24); --dmg-hover: rgba(15,23,42,.06); --dmg-brand: #2450c8; --dmg-brand-soft: rgba(36,80,200,.09); --dmg-brand-line: rgba(36,80,200,.38); --dmg-danger-text: #b42318; --dmg-danger-soft: rgba(180,35,24,.09); --dmg-danger-line: rgba(180,35,24,.42); --dmg-success-text: #17663a; --dmg-success-soft: rgba(22,163,74,.10); --dmg-accent-bg: #2450c8; --dmg-accent-bg-hover: #1b3fa8; --dmg-on-accent: #fff; --dmg-surface: #fff; --dmg-selected: #fff; }",
      "body[data-ds-dark-theme] .dmg-wb, body[data-ds-dark-theme] .dmg-modal, body[data-ds-dark-theme] .dmg-lightbox { --dmg-text: #f2f5fa; --dmg-text-2: #bcc7d8; --dmg-text-3: #9eabc0; --dmg-line: rgba(255,255,255,.16); --dmg-line-strong: rgba(255,255,255,.24); --dmg-hover: rgba(255,255,255,.08); --dmg-brand: #a8c2ff; --dmg-brand-soft: rgba(117,154,255,.16); --dmg-brand-line: rgba(168,194,255,.48); --dmg-danger-text: #ff9e94; --dmg-danger-soft: rgba(255,120,110,.14); --dmg-danger-line: rgba(255,158,148,.48); --dmg-success-text: #8ee6ae; --dmg-success-soft: rgba(52,211,153,.14); --dmg-accent-bg: #315ad4; --dmg-accent-bg-hover: #3d67e2; --dmg-on-accent: #fff; --dmg-surface: #1c2230; --dmg-selected: rgba(255,255,255,.10); }",
      ".dmg-wb .dmg-btn { color: var(--dmg-text); border-color: var(--dmg-line-strong); }",
      ".dmg-wb .dmg-btn:hover:not(:disabled) { background: var(--dmg-hover); color: var(--dmg-text); }",
      ".dmg-btn.primary, .dmg-modal .dmg-btn.primary { background: var(--dmg-accent-bg); border-color: var(--dmg-accent-bg); color: var(--dmg-on-accent); box-shadow: 0 2px 8px rgba(20,52,130,.22); }",
      ".dmg-btn.primary:hover:not(:disabled), .dmg-modal .dmg-btn.primary:hover:not(:disabled) { background: var(--dmg-accent-bg-hover); border-color: var(--dmg-accent-bg-hover); color: var(--dmg-on-accent); }",
      ".dmg-btn.danger-ghost, .dmg-wb .dmg-btn.danger-ghost { color: var(--dmg-danger-text); border-color: var(--dmg-danger-line); background: transparent; }",
      ".dmg-btn.danger-ghost:hover:not(:disabled), .dmg-wb .dmg-btn.danger-ghost:hover:not(:disabled) { background: var(--dmg-danger-soft); color: var(--dmg-danger-text); border-color: var(--dmg-danger-text); }",
      ".dmg-btn.danger-text, .dmg-wb .dmg-btn.danger-text { color: var(--dmg-danger-text); }",
      ".dmg-btn.danger-text:hover:not(:disabled), .dmg-wb .dmg-btn.danger-text:hover:not(:disabled) { background: var(--dmg-danger-soft); color: var(--dmg-danger-text); }",
      ".dmg-wb .dmg-link { color: var(--dmg-brand); }",
      ".dmg-wb .dmg-link.danger { color: var(--dmg-danger-text); }",
      ".dmg-wb .dmg-card-btn { color: var(--dmg-text); border-color: var(--dmg-line-strong); background: transparent; }",
      ".dmg-wb .dmg-card-btn:hover { background: var(--dmg-brand-soft); border-color: var(--dmg-brand-line); color: var(--dmg-brand); }",
      ".dmg-wb .dmg-card-link { color: var(--dmg-text-2); }",
      ".dmg-wb .dmg-card-link:hover { color: var(--dmg-brand); }",
      ".dmg-wb .dmg-card-link.danger { color: var(--dmg-danger-text); }",
      ".dmg-wb .dmg-card-link.danger:hover { color: var(--dmg-danger-text); background: var(--dmg-danger-soft); }",
      ".dmg-wb .dmg-more-menu, body[data-ds-dark-theme] .dmg-more-menu { background: var(--dmg-surface); border-color: var(--dmg-line-strong); }",
      ".dmg-wb .dmg-more-menu button { color: var(--dmg-text); }",
      ".dmg-wb .dmg-more-menu button:hover { background: var(--dmg-hover); color: var(--dmg-text); }",
      ".dmg-wb .dmg-more-menu button.danger { color: var(--dmg-danger-text); }",
      ".dmg-wb .dmg-more-menu button.danger:hover { background: var(--dmg-danger-soft); color: var(--dmg-danger-text); }",
      ".dmg-wb .dmg-chip, .dmg-wb .dmg-folder-chip { color: var(--dmg-text-2); border-color: var(--dmg-line-strong); }",
      ".dmg-wb .dmg-chip:hover, .dmg-wb .dmg-folder-chip:hover { color: var(--dmg-text); background: var(--dmg-hover); }",
      ".dmg-wb .dmg-chip[data-on='1'], .dmg-wb .dmg-folder-chip[data-on='1'] { color: var(--dmg-brand); border-color: var(--dmg-brand-line); background: var(--dmg-brand-soft); }",
      ".dmg-wb .dmg-chip[data-on='1']:hover, .dmg-wb .dmg-folder-chip[data-on='1']:hover { color: var(--dmg-brand); background: var(--dmg-brand-soft); }",
      ".dmg-wb .dmg-wb-tab { color: var(--dmg-text-2); }",
      ".dmg-wb .dmg-wb-tab:hover { background: var(--dmg-hover); color: var(--dmg-text); }",
      ".dmg-wb .dmg-wb-tab[data-on='1'] { background: var(--dmg-selected); color: var(--dmg-text); }",
      ".dmg-wb .dmg-seg { color: var(--dmg-text-2); }",
      ".dmg-wb .dmg-seg[data-on='1'] { background: var(--dmg-selected); color: var(--dmg-text); }",
      ".dmg-wb .dmg-wb-tab-count { color: var(--dmg-text-2); background: var(--dmg-hover); }",
      ".dmg-wb .dmg-wb-tab-count[data-tone='live'] { color: var(--dmg-brand); background: var(--dmg-brand-soft); }",
      ".dmg-wb .dmg-wb-tab-count[data-tone='trash'] { color: var(--dmg-danger-text); background: var(--dmg-danger-soft); }",
      ".dmg-wb .dmg-status-chip { color: var(--dmg-text-2); background: var(--dmg-hover); }",
      ".dmg-wb .dmg-status-chip[data-state='succeeded'] { color: var(--dmg-success-text); background: var(--dmg-success-soft); }",
      ".dmg-wb .dmg-status-chip[data-state='failed'], .dmg-wb .dmg-status-chip[data-state='cancelled'] { color: var(--dmg-danger-text); background: var(--dmg-danger-soft); }",
      ".dmg-wb .dmg-status-chip[data-state='running'], .dmg-wb .dmg-status-chip[data-state='queued'] { color: var(--dmg-brand); background: var(--dmg-brand-soft); }",
      ".dmg-wb .dmg-notice.ok { color: var(--dmg-success-text); background: var(--dmg-success-soft); }",
      ".dmg-wb .dmg-notice.err { color: var(--dmg-danger-text); background: var(--dmg-danger-soft); }",
      ".dmg-wb .dmg-task-error { color: var(--dmg-danger-text); }",
      ".dmg-wb .dmg-icon-btn { color: var(--dmg-text-2); background: var(--dmg-surface); border-color: var(--dmg-line-strong); }",
      ".dmg-wb .dmg-icon-btn:hover:not(:disabled) { color: var(--dmg-brand); background: var(--dmg-brand-soft); border-color: var(--dmg-brand-line); }",
      ".dmg-wb .dmg-icon-btn.danger:hover:not(:disabled) { color: var(--dmg-danger-text); background: var(--dmg-danger-soft); border-color: var(--dmg-danger-line); }",
      ".dmg-wb .dmg-folder-action { color: var(--dmg-text-3); }",
      ".dmg-wb .dmg-folder-action:hover { color: var(--dmg-brand); background: var(--dmg-brand-soft); }",
      ".dmg-wb .dmg-folder-action.danger:hover { color: var(--dmg-danger-text); background: var(--dmg-danger-soft); }",
      ".dmg-wb .dmg-input, .dmg-wb .dmg-select, .dmg-wb .dmg-textarea, .dmg-wb .dmg-folder-select, .dmg-wb .dmg-folder-input, .dmg-wb .dmg-side-input { background: var(--dmg-surface); color: var(--dmg-text); border-color: var(--dmg-line-strong); }",
      ".dmg-wb .dmg-card-folder .dmg-folder-select { background: var(--dmg-hover); color: var(--dmg-text-2); }",
      ".dmg-wb input::placeholder, .dmg-wb textarea::placeholder, .dmg-settings-input::placeholder { color: var(--dmg-text-3); opacity: 1; }",
      ".dmg-wb .dmg-wb-sub, .dmg-wb .dmg-wb-dir, .dmg-wb .dmg-field > span, .dmg-wb .dmg-muted, .dmg-wb .dmg-slot-label, .dmg-wb .dmg-task-meta, .dmg-wb .dmg-asset-meta, .dmg-wb .dmg-empty, .dmg-wb .dmg-result-prompt, .dmg-wb .dmg-lib-desc, .dmg-wb .dmg-lib-result, .dmg-wb .dmg-tasks-sub, .dmg-wb .dmg-recycle-desc, .dmg-wb .dmg-recycle-hint, .dmg-wb .dmg-trash-meta, .dmg-wb .dmg-trash-when, .dmg-wb .dmg-recycle-empty p, .dmg-wb .dmg-card-folder-label { color: var(--dmg-text-2); }",
      ".dmg-wb .dmg-asset-time, .dmg-wb .dmg-trash-when { opacity: 1; }",
      ".dmg-wb .dmg-eyebrow, .dmg-wb .dmg-dir-label, .dmg-wb .dmg-side-note, .dmg-wb .dmg-side-label, .dmg-modal-panel .dmg-detail-key { color: var(--dmg-text-3); }",
      ".dmg-settings-input:focus { border-color: var(--dmg-brand); box-shadow: 0 0 0 3px var(--dmg-brand-soft); }",
      ".dmg-settings-reset { color: var(--dmg-brand); }",
      ".dmg-settings-error { color: var(--dmg-danger-text); background: var(--dmg-danger-soft); border-color: var(--dmg-danger-line); }",
      ".dmg-modal-panel .dmg-icon-btn:hover:not(:disabled) { color: var(--dmg-brand); background: var(--dmg-brand-soft); }",
      "/* ---- in-app confirmation dialog ---- */",
      ".dmg-confirm-modal { z-index: 70; background: rgba(6,8,14,.62); backdrop-filter: blur(4px); }",
      ".dmg-confirm-panel { width: min(430px, 100%); max-height: none; overflow: visible; padding: 20px 20px 16px; border-radius: 16px; background: var(--dmg-surface); color: var(--dmg-text); border: 1px solid var(--dmg-line-strong); box-shadow: 0 24px 64px rgba(0,0,0,.34), 0 2px 8px rgba(0,0,0,.08); display: flex; flex-direction: column; gap: 18px; }",
      ".dmg-confirm-head { display: flex; align-items: flex-start; gap: 12px; }",
      ".dmg-confirm-icon { width: 38px; height: 38px; flex-shrink: 0; display: grid; place-items: center; border-radius: 12px; background: var(--dmg-brand-soft); color: var(--dmg-brand); }",
      ".dmg-confirm-icon[data-tone='danger'] { background: var(--dmg-danger-soft); color: var(--dmg-danger-text); }",
      ".dmg-confirm-copy { min-width: 0; padding-top: 1px; }",
      ".dmg-confirm-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; }",
      ".dmg-confirm-desc { margin: 5px 0 0; font-size: 13px; line-height: 1.65; color: var(--dmg-text-2); word-break: break-word; }",
      ".dmg-confirm-detail { margin: 6px 0 0; font-size: 12px; line-height: 1.6; color: var(--dmg-text-3); word-break: break-word; }",
      ".dmg-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }",
      ".dmg-confirm-btn { min-width: 82px; height: 34px; padding: 0 14px; border-radius: 9px; border: 1px solid var(--dmg-line-strong); background: transparent; color: var(--dmg-text); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }",
      ".dmg-confirm-btn:hover { background: var(--dmg-hover); }",
      ".dmg-confirm-btn.primary { background: var(--dmg-accent-bg); border-color: var(--dmg-accent-bg); color: var(--dmg-on-accent); }",
      ".dmg-confirm-btn.primary:hover { background: var(--dmg-accent-bg-hover); border-color: var(--dmg-accent-bg-hover); }",
      ".dmg-confirm-btn.danger { background: #b42318; border-color: #b42318; color: #fff; }",
      ".dmg-confirm-btn.danger:hover { background: #961a12; border-color: #961a12; }",
      ".dmg-confirm-btn:focus-visible, .dmg-confirm-modal button:focus-visible { outline: 2px solid var(--dmg-brand); outline-offset: 2px; }",
    ].join("\n");

    var CSS = [
      ".dsh-image-gen-pill {",
      "  display: inline-flex; align-items: center; gap: 6px;",
      "  height: 28px; padding: 0 8px;",
      "  border-radius: var(--dsw-radius-sm, 6px);",
      "  border: none; background: transparent;",
      "  font: inherit; font-size: 13px; font-weight: 500;",
      "  color: var(--dsw-alias-label-secondary, #666);",
      "  cursor: pointer; white-space: nowrap; flex-shrink: 0;",
      "}",
      ".dsh-image-gen-pill:hover {",
      "  background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.06));",
      "}",
      ".dsh-image-gen-dot {",
      "  width: 6px; height: 6px; border-radius: 50%;",
      "  background: var(--dsw-alias-state-idle-primary, #999);",
      "  flex-shrink: 0;",
      "}",
      ".dsh-image-gen-pill[data-state='on'] .dsh-image-gen-dot {",
      "  background: var(--dsw-alias-state-success-primary, #2e7d32);",
      "  box-shadow: 0 0 0 3px var(--dsw-alias-state-success-soft, rgba(46,125,50,.18));",
      "}",
      ".dsh-image-gen-pill[data-state='on'] { color: var(--dsw-alias-label-primary, #111); }",
      ".dsh-image-gen-pill[data-busy='1'] { opacity: 0.65; cursor: default; }",
      ".dsh-image-gen-settings { padding: 24px 16px; max-width: 640px; display: flex; flex-direction: column; gap: 16px; }",
      ".dsh-image-gen-settings h2 { margin: 0; font-size: 17px; font-weight: 600; color: var(--dsw-alias-label-primary, #111); }",
      ".dsh-image-gen-h3 { margin: 10px 0 0; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.2)); font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary, #111); }",
      ".dsh-image-gen-settings p { margin: 0; font-size: 13px; line-height: 1.7; color: var(--dsw-alias-label-secondary, #666); }",
      ".dsh-image-gen-field { display: flex; flex-direction: column; gap: 6px; }",
      ".dsh-image-gen-field label { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary, #111); }",
      ".dsh-image-gen-field input, .dsh-image-gen-field select {",
      "  height: 34px; padding: 0 10px; border-radius: var(--dsw-radius-sm, 8px);",
      "  border: 1px solid var(--dsw-alias-border-l1, #d0d0d0);",
      "  background: var(--dsw-alias-bg-base, #fff);",
      "  color: var(--dsw-alias-label-primary, #111); font: inherit; font-size: 13px;",
      "}",
      ".dsh-image-gen-field small { font-size: 12px; color: var(--dsw-alias-label-secondary, #888); word-break: break-all; }",
      ".dsh-image-gen-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }",
      ".dsh-image-gen-btn {",
      "  cursor: pointer; font: inherit; font-size: 13px; font-weight: 500;",
      "  padding: 7px 16px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, #d0d0d0);",
      "  background: #3b82f6; border-color: #3b82f6; color: #fff;",
      "}",
      ".dsh-image-gen-btn.secondary { background: transparent; color: var(--dsw-alias-label-primary, #111); }",
      ".dsh-image-gen-btn:disabled { opacity: 0.55; cursor: default; }",
      ".dsh-image-gen-status { font-size: 13px; line-height: 1.6; padding: 8px 10px; border-radius: 8px; }",
      ".dsh-image-gen-status.ok { background: var(--dsw-alias-state-success-soft, rgba(46,125,50,.10)); color: var(--dsw-alias-state-success-primary, #2e7d32); }",
      ".dsh-image-gen-status.err { background: var(--dsw-alias-state-danger-soft, rgba(200,40,40,.10)); color: var(--dsw-alias-state-danger-primary, #b42318); }",
      ".dsh-image-gen-cost { display: flex; flex-direction: column; gap: 4px; padding: 0; border: none; background: transparent; font-size: 13px; color: inherit; }",
      ".dsh-image-gen-cost > div { color: inherit; }",
      ".dsh-image-gen-cost small { color: inherit; opacity: .66; font-size: 12px; line-height: 1.5; }",
      ".dsh-image-gen-price { font-size: 12px; line-height: 1.6; color: inherit; opacity: .85; word-break: break-all; }",
      ".dsh-image-gen-check { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; color: inherit; }",
      ".dsh-image-gen-check input[type='checkbox'] { width: 15px; height: 15px; accent-color: var(--dsw-alias-state-success-primary, #2e7d32); }",
      ".dsh-image-gen-check small { color: inherit; opacity: .66; font-size: 12px; }",
      ".dsh-image-gen-card {",
      "  margin: 10px 0; border-radius: 12px; overflow: hidden;",
      "  border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.28));",
      "  background: transparent; max-width: 720px;",
      "}",
      ".dsh-image-gen-card-head {",
      "  display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap;",
      "  padding: 8px 12px; font-size: 12px; line-height: 1.5; color: inherit; opacity: .78;",
      "}",
      ".dsh-image-gen-card-head strong { font-weight: 500; opacity: 1; }",
      ".dsh-image-gen-card-link { display: block; line-height: 0; cursor: zoom-in; }",
      ".dsh-image-gen-card-img {",
      "  display: block; width: 100%; height: auto; max-height: 72vh;",
      "  object-fit: contain; background: transparent;",
      "}",
      ".dsh-image-gen-card-foot {",
      "  padding: 8px 12px; font-size: 12px; line-height: 1.5; color: inherit; opacity: .62;",
      "  word-break: break-all;",
      "}",
      ".dsh-image-gen-toolrow {",
      "  display: flex; align-items: center; gap: 8px; padding: 4px 0;",
      "  font-size: 13px; color: inherit; opacity: .8;",
      "}",
      ".dsh-image-gen-toolrow[data-state='error'] { color: var(--dsw-alias-state-danger-primary, #b42318); opacity: 1; }",
    ].concat(WORKBENCH_CSS).join("\n");

    function installStyles() {
      try {
        if (typeof document === "undefined" || document === null) return;
        var existing = document.getElementById(STYLE_ID);
        if (existing !== null && existing.textContent === CSS) return;
        var style = existing === null ? document.createElement("style") : existing;
        style.id = STYLE_ID;
        style.textContent = CSS;
        if (existing === null) document.head.appendChild(style);
      } catch (error) {
        try {
          console.error("[" + PACKAGE_ID + "] style install failed:", error);
        } catch (ignored) {
          /* nothing to do */
        }
      }
    }

    function postJson(url, payload) {
      return fetch(apiUrl(url), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload === undefined ? {} : payload),
      }).then(function (response) {
        return response.json().catch(function () {
          return { ok: false, error: "HTTP " + response.status };
        });
      });
    }

    function getJson(url) {
      return fetch(apiUrl(url), { cache: "no-store", headers: { accept: "application/json" } }).then(function (response) {
        return response.json().catch(function () {
          return { ok: false, error: "HTTP " + response.status };
        });
      });
    }

    /* ------------------------------------------------------------------ *
     * the composer pill
     * ------------------------------------------------------------------ */

    function ComposerEntry(props) {
      var sessionId = typeof props.sessionId === "string" ? props.sessionId : "";
      var enabledPair = React.useState(null);
      var enabled = enabledPair[0];
      var setEnabled = enabledPair[1];
      var busyPair = React.useState(false);
      var busy = busyPair[0];
      var setBusy = busyPair[1];
      var errorPair = React.useState("");
      var error = errorPair[0];
      var setError = errorPair[1];

      React.useEffect(function () {
        if (sessionId === "") {
          setEnabled(false);
          return undefined;
        }
        var cancelled = false;
        getJson(STATE_PATH + "?sessionId=" + encodeURIComponent(sessionId))
          .then(function (body) {
            if (!cancelled) setEnabled(body !== null && body !== undefined && body.ok === true && body.enabled === true);
          })
          .catch(function () {
            if (!cancelled) setEnabled(false);
          });
        return function () {
          cancelled = true;
        };
      }, [sessionId]);

      function toggle() {
        if (sessionId === "" || busy) return;
        var next = enabled !== true;
        setBusy(true);
        setError("");
        postJson(STATE_PATH, { sessionId: sessionId, enabled: next })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setEnabled(body.enabled === true);
            } else {
              setEnabled(!next);
              setError((body !== null && body !== undefined && body.error) || "切换失败");
            }
          })
          .catch(function () {
            setEnabled(!next);
            setError("切换失败：无法连接到宿主");
          })
          .then(function () {
            setBusy(false);
          });
      }

      var on = enabled === true;
      var title = on
        ? "生图/视频已开启：模型会按你的话直接出图或出视频（在「设置 → 生图 / 视频」里配置接口，也可以打开侧栏的媒体工作台）"
        : "生图/视频已关闭：点击开启，模型就能按你的话出图或出视频";

      return React.createElement(
        "button",
        {
          type: "button",
          className: "dsh-image-gen-pill",
          "data-state": on ? "on" : "off",
          "data-busy": busy ? "1" : "0",
          title: error !== "" ? error : title,
          onClick: toggle,
        },
        React.createElement("span", { className: "dsh-image-gen-dot" }),
        React.createElement("span", { className: "dsh-image-gen-label" }, "生图/视频"),
      );
    }

    /* ------------------------------------------------------------------ *
     * the settings page
     * ------------------------------------------------------------------ */

    function SettingsSection(props) {
      var loadedPair = React.useState(null);
      var loaded = loadedPair[0];
      var setLoaded = loadedPair[1];
      var formPair = React.useState({
        provider: "huoshan",
        baseURL: "",
        model: "",
        apiKeyEnv: "",
        apiKey: "",
        size: "1024x1024",
        pricePerImage: 0.2,
        removeWatermark: true,
        displayMode: "both",
        videoModel: "",
        videoResolution: "720p",
        videoDuration: 5,
        videoRatio: "16:9",
        outputDir: "",
      });
      var form = formPair[0];
      var setForm = formPair[1];
      var savedKeyPair = React.useState(false);
      var hasSavedKey = savedKeyPair[0];
      var setHasSavedKey = savedKeyPair[1];
      var statusPair = React.useState(null);
      var status = statusPair[0];
      var setStatus = statusPair[1];
      var savingPair = React.useState(false);
      var saving = savingPair[0];
      var setSaving = savingPair[1];
      var testingPair = React.useState(false);
      var testing = testingPair[0];
      var setTesting = testingPair[1];
      var costPair = React.useState(null);
      var cost = costPair[0];
      var setCost = costPair[1];
      var modelsPair = React.useState(null);
      var models = modelsPair[0];
      var setModels = modelsPair[1];
      var pricePair = React.useState(null);
      var price = pricePair[0];
      var setPrice = pricePair[1];
      var settingsRemotePair = React.useState([]);
      var settingsRemote = settingsRemotePair[0];
      var setSettingsRemote = settingsRemotePair[1];
      var settingsRemoteErrorPair = React.useState("");
      var settingsRemoteError = settingsRemoteErrorPair[0];
      var setSettingsRemoteError = settingsRemoteErrorPair[1];

      function loadSettingsRemoteModels() {
        getJson(REMOTE_MODELS_PATH)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setSettingsRemote(Array.isArray(body.models) ? body.models : []);
              setSettingsRemoteError("");
            } else {
              setSettingsRemote([]);
              setSettingsRemoteError((body !== null && body !== undefined && body.error) || "获取模型列表失败");
            }
          })
          .catch(function () {
            setSettingsRemote([]);
            setSettingsRemoteError("获取模型列表失败");
          });
      }

      function loadCost() {
        getJson(COST_PATH)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) setCost(body);
          })
          .catch(function () {
            /* 费用摘要读不到不影响主流程 */
          });
      }

      function loadModels() {
        getJson(MODELS_PATH)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) setModels(body);
          })
          .catch(function () {
            /* 模型列表读不到时仍可手填模型名 */
          });
      }

      function loadPrice(modelName) {
        if (typeof modelName !== "string" || modelName.trim() === "") {
          setPrice(null);
          return;
        }
        getJson(PRICE_PATH + "?model=" + encodeURIComponent(modelName))
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) setPrice(body.price || null);
          })
          .catch(function () {
            setPrice(null);
          });
      }

      React.useEffect(function () {
        var cancelled = false;
        getJson(CONFIG_PATH)
          .then(function (body) {
            if (cancelled) return;
            if (body !== null && body !== undefined && body.ok === true && body.config) {
              setHasSavedKey(body.config.hasApiKey === true);
              setForm({
                provider: body.config.provider,
                baseURL: body.config.baseURL,
                model: body.config.model,
                apiKeyEnv: body.config.apiKeyEnv,
                // The server never returns the stored key; an empty field keeps it on save.
                apiKey: "",
                size: body.config.size,
                pricePerImage: body.config.pricePerImage,
                removeWatermark: body.config.removeWatermark !== false,
                displayMode: typeof body.config.displayMode === "string" ? body.config.displayMode : "both",
                videoModel: typeof body.config.videoModel === "string" ? body.config.videoModel : "",
                videoResolution: typeof body.config.videoResolution === "string" ? body.config.videoResolution : "720p",
                videoDuration: typeof body.config.videoDuration === "number" ? body.config.videoDuration : 5,
                videoRatio: typeof body.config.videoRatio === "string" ? body.config.videoRatio : "16:9",
                outputDir: typeof body.config.outputDir === "string" ? body.config.outputDir : "",
              });
              setLoaded(body);
              loadPrice(body.config.model);
            } else {
              setStatus({ ok: false, text: (body !== null && body !== undefined && body.error) || "读取配置失败" });
            }
          })
          .catch(function () {
            if (!cancelled) setStatus({ ok: false, text: "无法连接到宿主" });
          });
        loadCost();
        loadModels();
        loadSettingsRemoteModels();
        return function () {
          cancelled = true;
        };
      }, []);

      var providers = loaded !== null && loaded !== undefined && loaded.providers ? loaded.providers : {};
      var credentials = loaded !== null && loaded !== undefined && Array.isArray(loaded.credentials) ? loaded.credentials : [];
      var dshProviders = models !== null && models !== undefined && Array.isArray(models.providers) ? models.providers : [];

      /** 内置 provider + DSH 已配置 provider 合并成下拉选项。 */
      var providerOptions = [];
      Object.keys(providers).forEach(function (id) {
        providerOptions.push({ id: id, label: providers[id].label, origin: "builtin" });
      });
      dshProviders.forEach(function (provider) {
        if (provider === null || provider === undefined) return;
        var id = "dsh:" + provider.id;
        providerOptions.push({
          id: id,
          label: provider.label || provider.id,
          origin: "dsh",
          baseURL: provider.baseURL || "",
          apiKeyEnv: provider.apiKeyEnv || "",
          models: Array.isArray(provider.models) ? provider.models : [],
        });
      });

      /** 模型候选：当前 provider 的全部模型（DSH 来源时）；内置 provider 没有列表。 */
      var modelOptions = [];
      var dshPick = null;
      if (typeof form.provider === "string" && form.provider.indexOf("dsh:") === 0) {
        var dshId = form.provider.slice(4);
        dshProviders.forEach(function (provider) {
          if (provider !== null && provider !== undefined && provider.id === dshId) dshPick = provider;
        });
      }
      if (dshPick !== null && Array.isArray(dshPick.models)) {
        modelOptions = dshPick.models
          .map(function (model) {
            if (model === null || model === undefined) return null;
            if (typeof model === "string") return { value: model, image: false };
            return { value: model.id, image: model.image === true };
          })
          .filter(Boolean);
      }
      if (modelOptions.length === 0) {
        /* 未选 DSH provider 时，把所有 DSH 模型都列出来（用户要求「全部模型都显示」）。 */
        var seen = {};
        dshProviders.forEach(function (provider) {
          if (provider === null || provider === undefined || !Array.isArray(provider.models)) return;
          provider.models.forEach(function (model) {
            if (model === null || model === undefined) return;
            var value = typeof model === "string" ? model : model.id;
            if (typeof value !== "string" || seen[value] === true) return;
            seen[value] = true;
            modelOptions.push({ value: value, image: typeof model === "object" && model.image === true });
          });
        });
      }

      function patchForm(patch) {
        setForm(function (current) {
          return Object.assign({}, current, patch);
        });
        setStatus(null);
      }

      function selectProvider(id) {
        if (typeof id === "string" && id.indexOf("dsh:") === 0) {
          var dshId = id.slice(4);
          var picked = null;
          dshProviders.forEach(function (provider) {
            if (picked === null && provider !== null && provider !== undefined && provider.id === dshId) picked = provider;
          });
          if (picked === null) return;
          var presetModel = "";
          var firstModel = (picked.models || []).find(function (model) {
            return model !== null && model !== undefined && (typeof model === "string" || model.image === true);
          });
          if (firstModel !== undefined && firstModel !== null) {
            presetModel = typeof firstModel === "string" ? firstModel : firstModel.id;
          }
          patchForm({
            provider: id,
            baseURL: picked.baseURL || "",
            model: presetModel,
            apiKeyEnv: picked.apiKeyEnv || "",
          });
          loadPrice(presetModel);
          return;
        }
        var preset = providers[id];
        if (preset === null || preset === undefined) return;
        patchForm({
          provider: id,
          baseURL: preset.baseURL,
          model: preset.model,
          apiKeyEnv: preset.apiKeyEnv,
          videoModel: preset.videoModel || "",
        });
        loadPrice(preset.model);
      }

      function save() {
        setSaving(true);
        setStatus(null);
        postJson(CONFIG_PATH, { config: form })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setHasSavedKey(body.config !== null && body.config !== undefined && body.config.hasApiKey === true);
              setForm(function (current) {
                return Object.assign({}, current, { apiKey: "" });
              });
              setStatus({ ok: true, text: "已保存。开着的会话里，下一次出图 / 出视频就用新配置。" });
              loadCost();
              loadPrice(form.model);
              loadSettingsRemoteModels();
            } else {
              setStatus({ ok: false, text: (body !== null && body !== undefined && body.error) || "保存失败" });
            }
          })
          .catch(function () {
            setStatus({ ok: false, text: "保存失败：无法连接到宿主" });
          })
          .then(function () {
            setSaving(false);
          });
      }

      function test() {
        setTesting(true);
        setStatus(null);
        postJson(TEST_PATH, { config: form })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              var parts = ["接口连通，耗时 " + body.latencyMs + "ms"];
              if (typeof body.modelCount === "number" && body.modelCount > 0) {
                parts.push("共 " + body.modelCount + " 个模型");
                if (body.modelFound === true) parts.push("包含 " + form.model);
                else if (body.modelFound === false) parts.push("未找到「" + form.model + "」，请核对模型名");
              }
              if (body.hint) parts.push(body.hint);
              setStatus({ ok: true, text: parts.join("；") });
            } else {
              setStatus({ ok: false, text: (body !== null && body !== undefined && body.error) || "测试失败" });
            }
          })
          .catch(function () {
            setStatus({ ok: false, text: "测试失败：无法连接到宿主" });
          })
          .then(function () {
            setTesting(false);
          });
      }

      var credentialHint =
        credentials.length === 0
          ? "凭据文件里还没有 Key，可直接在下面填。"
          : "已有凭据变量：" + credentials.join("、");

      var settingsImageModels = settingsRemote.filter(function (model) {
        var caps = modelCaps(model);
        return caps.indexOf("t2i") >= 0 || caps.indexOf("i2i") >= 0;
      });
      var settingsVideoModels = settingsRemote.filter(function (model) {
        var caps = modelCaps(model);
        return caps.indexOf("t2v") >= 0 || caps.indexOf("i2v") >= 0 || caps.indexOf("v2v") >= 0;
      });
      var settingsImageModelKnown = false;
      for (var sim = 0; sim < settingsImageModels.length; sim += 1) {
        if (settingsImageModels[sim].id === form.model) settingsImageModelKnown = true;
      }
      var settingsVideoModelKnown = false;
      for (var svm = 0; svm < settingsVideoModels.length; svm += 1) {
        if (settingsVideoModels[svm].id === form.videoModel) settingsVideoModelKnown = true;
      }

      return React.createElement(
        "div",
        { className: "dsh-image-gen-settings" },
        React.createElement("h2", null, "生图 / 视频"),
        React.createElement(
          "p",
          null,
          "点开输入框下方的「生图/视频」按钮后，把你想画的东西说给模型，它会调用这里的接口出图或出视频；也可以打开侧栏的「媒体工作台」手动操作：文生图、图生图、文生视频、图生视频、视频生视频，所有作品统一收在素材库里。",
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "图片服务"),
          React.createElement(
            "select",
            { value: form.provider, onChange: function (event) { selectProvider(event.target.value); } },
            providerOptions.map(function (option) {
              return React.createElement("option", { key: option.id, value: option.id }, option.label);
            }),
          ),
          React.createElement(
            "small",
            null,
            "选「DSH 已配置」的服务会直接带出你在「设置 → 模型」里配好的 baseURL、Key 和模型列表。",
          ),
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "API 地址（baseURL）"),
          React.createElement("input", {
            type: "text",
            value: form.baseURL,
            spellCheck: false,
            placeholder: "https://ark.cn-beijing.volces.com/api/v3",
            onChange: function (event) { patchForm({ baseURL: event.target.value }); },
          }),
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "模型（默认图片模型）"),
          settingsImageModels.length > 0
            ? React.createElement(
                "select",
                {
                  value: form.model,
                  onChange: function (event) {
                    var value = event.target.value;
                    patchForm({ model: value });
                    loadPrice(value);
                  },
                },
                settingsImageModelKnown || form.model === ""
                  ? null
                  : React.createElement("option", { value: form.model }, form.model + "（当前值）"),
                settingsImageModels.map(function (model) {
                  return React.createElement(
                    "option",
                    { key: model.id, value: model.id },
                    model.id + "（" + capsLabel(modelCaps(model)) + "）",
                  );
                }),
              )
            : React.createElement("input", {
                type: "text",
                value: form.model,
                spellCheck: false,
                list: "dsh-image-gen-model-options",
                placeholder: "doubao-seedream-5.5",
                onChange: function (event) {
                  var value = event.target.value;
                  patchForm({ model: value });
                  loadPrice(value);
                },
              }),
          React.createElement(
            "datalist",
            { id: "dsh-image-gen-model-options" },
            modelOptions.map(function (option) {
              return React.createElement(
                "option",
                { key: option.value, value: option.value },
                option.image ? option.value + "（生图）" : option.value,
              );
            }),
          ),
          price !== null && price !== undefined
            ? React.createElement(
                "small",
                { className: "dsh-image-gen-price" },
                price.billing === "per-token"
                  ? "计费方式：按 token 计费（不按张）· " + price.note
                  : price.matched === true && typeof price.price === "number"
                    ? "官方参考价：¥" + Number(price.price).toFixed(2) + "/张 · " + price.note + " · 来源：" + price.source
                    : "价格：未收录该模型的官方价格，按「每张单价」估算 · " + price.note,
              )
            : null,
          modelOptions.length > 0
            ? React.createElement("small", null, "输入框可下拉选择 DSH 里已配置的模型；也可以手填任意模型名。")
            : null,
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "API Key"),
          React.createElement(
            "div",
            { className: "dsh-image-gen-row" },
            React.createElement("input", {
              type: "text",
              value: form.apiKeyEnv,
              spellCheck: false,
              placeholder: "HUOSHAN_API_KEY",
              style: { flex: "1 1 200px" },
              onChange: function (event) { patchForm({ apiKeyEnv: event.target.value }); },
            }),
            React.createElement("input", {
              type: "password",
              value: form.apiKey,
              placeholder: hasSavedKey ? "已保存（留空保持不变，填写则替换）" : "直接填 Key（可选，优先级更高）",
              autoComplete: "new-password",
              style: { flex: "1 1 200px" },
              onChange: function (event) { patchForm({ apiKey: event.target.value }); },
            }),
          ),
          React.createElement("small", null, credentialHint + (hasSavedKey ? " 已保存的 Key 不会回显。" : "")),
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "默认尺寸"),
          React.createElement("input", {
            type: "text",
            value: form.size,
            placeholder: "1024x1024",
            onChange: function (event) { patchForm({ size: event.target.value }); },
          }),
          React.createElement("small", null, "1024x1024、1024x1536、1536x1024；也可留空由模型决定。"),
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "每张单价（元）"),
          React.createElement("input", {
            type: "number",
            min: "0",
            step: "0.01",
            value: form.pricePerImage,
            placeholder: "0.2",
            onChange: function (event) {
              var raw = event.target.value;
              if (raw === "") {
                patchForm({ pricePerImage: "" });
                return;
              }
              var n = Number(raw);
              patchForm({ pricePerImage: Number.isNaN(n) ? "" : n });
            },
          }),
          React.createElement("small", null, "只在价格表没有收录该模型时用来兜底估算；按 token 计费的模型（gpt-image、gemini-image）不计张。"),
        ),
        React.createElement(
          "label",
          { className: "dsh-image-gen-check" },
          React.createElement("input", {
            type: "checkbox",
            checked: form.removeWatermark !== false,
            onChange: function (event) {
              patchForm({ removeWatermark: event.target.checked });
            },
          }),
          React.createElement("span", null, "自动去除 AI 水印"),
          React.createElement(
            "small",
            null,
            "打开后请求时直接不加水印（watermark:false），原始分辨率和清晰度不变、不是后期修图；服务商强制加水印时管不到。",
          ),
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "成图显示位置"),
          React.createElement(
            "select",
            {
              value: form.displayMode === "both" || form.displayMode === "conversation" || form.displayMode === "thinking" || form.displayMode === "none" ? form.displayMode : "both",
              onChange: function (event) { patchForm({ displayMode: event.target.value }); },
            },
            React.createElement("option", { value: "both" }, "会话正文 + 思考里都显示大图（默认）"),
            React.createElement("option", { value: "conversation" }, "仅在会话正文显示"),
            React.createElement("option", { value: "thinking" }, "仅在思考（已调用工具）里显示"),
            React.createElement("option", { value: "none" }, "不显示大图（只留悬停预览）"),
          ),
          React.createElement(
            "small",
            null,
            "会话正文：回复里直接铺开大图；思考：展开「已完成 · 已调用工具」后看到的卡片。悬停预览是 DSH 自带的，不受这里控制。",
          ),
        ),
        React.createElement("h3", { className: "dsh-image-gen-h3" }, "视频"),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "视频模型（默认视频模型）"),
          settingsVideoModels.length > 0
            ? React.createElement(
                "select",
                {
                  value: form.videoModel,
                  onChange: function (event) { patchForm({ videoModel: event.target.value }); },
                },
                React.createElement("option", { value: "" }, "服务商默认（ModelGo 为 doubao-seedance-2.0-fast）"),
                settingsVideoModelKnown || form.videoModel === ""
                  ? null
                  : React.createElement("option", { value: form.videoModel }, form.videoModel + "（当前值）"),
                settingsVideoModels.map(function (model) {
                  return React.createElement(
                    "option",
                    { key: model.id, value: model.id },
                    model.id + "（" + capsLabel(modelCaps(model)) + "）",
                  );
                }),
              )
            : React.createElement("input", {
                type: "text",
                value: form.videoModel,
                spellCheck: false,
                placeholder: "doubao-seedance-2.0-fast",
                onChange: function (event) { patchForm({ videoModel: event.target.value }); },
              }),
          React.createElement("small", null, "用于「文生视频 / 图生视频 / 视频生视频」。列表来自当前服务商的 /models 接口，只显示支持视频输出的模型；留空则用服务商默认的。"),
          settingsRemoteError !== ""
            ? React.createElement("small", null, "模型列表获取失败：" + settingsRemoteError + "。可先保存配置再点「测试连接」，或临时手填模型名。")
            : null,
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-row" },
          React.createElement(
            "div",
            { className: "dsh-image-gen-field", style: { flex: "0 0 110px" } },
            React.createElement("label", null, "视频分辨率"),
            React.createElement(
              "select",
              { value: form.videoResolution, onChange: function (event) { patchForm({ videoResolution: event.target.value }); } },
              React.createElement("option", { value: "480p" }, "480p"),
              React.createElement("option", { value: "720p" }, "720p"),
              React.createElement("option", { value: "1080p" }, "1080p"),
            ),
          ),
          React.createElement(
            "div",
            { className: "dsh-image-gen-field", style: { flex: "0 0 110px" } },
            React.createElement("label", null, "画面比例"),
            React.createElement(
              "select",
              { value: form.videoRatio, onChange: function (event) { patchForm({ videoRatio: event.target.value }); } },
              React.createElement("option", { value: "16:9" }, "16:9"),
              React.createElement("option", { value: "9:16" }, "9:16"),
              React.createElement("option", { value: "1:1" }, "1:1"),
              React.createElement("option", { value: "4:3" }, "4:3"),
              React.createElement("option", { value: "3:4" }, "3:4"),
              React.createElement("option", { value: "21:9" }, "21:9"),
            ),
          ),
          React.createElement(
            "div",
            { className: "dsh-image-gen-field", style: { flex: "0 0 110px" } },
            React.createElement("label", null, "视频时长（秒）"),
            React.createElement("input", {
              type: "number",
              min: "1",
              max: "60",
              value: form.videoDuration,
              onChange: function (event) {
                var raw = event.target.value;
                patchForm({ videoDuration: raw === "" ? "" : Number(raw) });
              },
            }),
          ),
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-field" },
          React.createElement("label", null, "素材输出目录"),
          React.createElement("input", {
            type: "text",
            value: form.outputDir,
            spellCheck: false,
            placeholder: "留空 = 插件数据目录/media",
            onChange: function (event) { patchForm({ outputDir: event.target.value }); },
          }),
          React.createElement("small", null, "图片、视频和素材库都存到这个目录（支持 ~ 开头）；留空则用 插件数据目录/media。改完对后续生成立即生效。"),
        ),
        React.createElement(
          "div",
          { className: "dsh-image-gen-row" },
          React.createElement(
            "button",
            { type: "button", className: "dsh-image-gen-btn", disabled: saving || testing, onClick: save },
            saving ? "保存中…" : "保存",
          ),
          React.createElement(
            "button",
            { type: "button", className: "dsh-image-gen-btn secondary", disabled: saving || testing, onClick: test },
            testing ? "测试中…" : "测试连接",
          ),
        ),
        cost !== null && cost !== undefined
          ? React.createElement(
              "div",
              { className: "dsh-image-gen-cost" },
              React.createElement(
                "div",
                null,
                "累计生成 " +
                  ((cost.total && cost.total.count) || 0) +
                  " 张图片，约 ¥" +
                  Number((cost.total && cost.total.cost) || 0).toFixed(2) +
                  "（按 ¥" +
                  Number(cost.pricePerImage || 0).toFixed(2) +
                  "/张计）" +
                  ((cost.total && cost.total.videoCount) > 0
                    ? "；视频 " + cost.total.videoCount + " 个，约 ¥" + Number((cost.total && cost.total.videoCost) || 0).toFixed(2) + "（估算，以服务商账单为准）"
                    : ""),
              ),
              React.createElement(
                "small",
                null,
                "记录在 插件数据目录/usage.jsonl，每会话生图费用也会单独统计。",
              ),
            )
          : null,
        status === null || status === undefined
          ? null
          : React.createElement(
              "div",
              { className: "dsh-image-gen-status " + (status.ok ? "ok" : "err") },
              status.text,
            ),
        React.createElement(
          "p",
          null,
          "说明：火山 Seedream 用你在「设置 → 模型」里已配好的火山 Key（HUOSHAN_API_KEY）；ModelGo 用 MODE_GO_API_KEY。密钥不落这里，只记变量名。",
        ),
      );
    }

    function SettingsNavIcon(props) {
      var size = props !== null && props !== undefined && typeof props.size === "number" ? props.size : 16;
      return React.createElement(
        "svg",
        {
          xmlns: "http://www.w3.org/2000/svg",
          viewBox: "0 0 16 16",
          width: size,
          height: size,
          fill: "currentColor",
          "aria-hidden": "true",
          focusable: "false",
        },
        React.createElement("path", {
          fillRule: "evenodd",
          clipRule: "evenodd",
          d: "M2.5 3.5h11v8.2h-11zM1 2.6a1.6 1.6 0 0 1 1.6-1.6h10.8A1.6 1.6 0 0 1 15 2.6v9.4a1.6 1.6 0 0 1-1.6 1.6H2.6A1.6 1.6 0 0 1 1 12z M5 6.4l2.2 1.6L5 9.6V6.4z",
        }),
      );
    }

    /* ------------------------------------------------------------------ *
     * tool result card (tool.call.toolview)
     * ------------------------------------------------------------------ */

    var TOOLVIEW_SLOT = "tool.call.toolview";
    var TOOLVIEW_KEY = "generate_image";

    function settledMeta(block) {
      if (block === null || typeof block !== "object") return null;
      if (!("kind" in block)) return null;
      if (block.isError === true) return null;
      return block.meta !== null && typeof block.meta === "object" ? block.meta : null;
    }

    function textOfBlock(block) {
      if (block === null || typeof block !== "object") return "";
      var content = Array.isArray(block.content) ? block.content : [];
      var parts = [];
      for (var i = 0; i < content.length; i += 1) {
        var item = content[i];
        if (item !== null && typeof item === "object" && item.type === "text" && typeof item.text === "string") {
          parts.push(item.text);
        }
      }
      return parts.join("\n").trim();
    }

    function costText(meta) {
      if (meta === null) return "";
      if (meta.billing === "per-token") return "按 token 计费";
      var cost = Number(meta.cost);
      if (!isFinite(cost) || cost <= 0) return "";
      return "约 ¥" + cost.toFixed(2);
    }

    // 结果文字里始终带一行「图片地址」，这样即使宿主没把 presentationMeta
    // 送到客户端，卡片也能拿到这个插件路由的地址。
    function urlFromText(block) {
      var body = textOfBlock(block);
      var match = /\/dsh-image-gen\/image\?path=[^\s"'<>）)]+/.exec(body);
      if (match === null) return "";
      return match[0];
    }

    // 旧版本把地址写成 /api/dsh-image-gen/image，但 /api 是鉴权桥，直连会 401；
    // 插件路由本身挂在根路径，所以统一去掉 /api 前缀。
    function normalizeImageUrl(url) {
      if (typeof url !== "string") return "";
      if (url.indexOf("/api/dsh-image-gen/image") === 0) return url.slice(4);
      return url;
    }

    function GenerateImageCard(props) {
      var block = props !== null && typeof props === "object" ? props.block : null;
      var phase = props !== null && typeof props === "object" ? props.phase : undefined;
      var running = block === null || typeof block !== "object" || !("kind" in block);

      if (running || phase === "preparing" || phase === "start") {
        return React.createElement(
          "div",
          { className: "dsh-image-gen-toolrow", "data-tool": TOOLVIEW_KEY, "data-state": "running" },
          React.createElement("span", null, "正在生成图片…"),
        );
      }

      if (block.isError === true) {
        var failure = textOfBlock(block);
        return React.createElement(
          "div",
          { className: "dsh-image-gen-toolrow", "data-tool": TOOLVIEW_KEY, "data-state": "error" },
          React.createElement("span", null, failure !== "" ? failure : "生图失败"),
        );
      }

      var meta = settledMeta(block) || {};
      var displayMode = typeof meta.displayMode === "string" ? meta.displayMode : "both";
      var url = normalizeImageUrl(
        typeof meta.url === "string" && meta.url !== "" ? meta.url : urlFromText(block),
      );
      var name = typeof meta.name === "string" && meta.name !== "" ? meta.name : "";
      var model = typeof meta.model === "string" && meta.model !== "" ? meta.model : "";
      var size = typeof meta.size === "string" && meta.size !== "" ? meta.size : "";
      var price = costText(meta);

      // 设置里选了「仅在会话正文」或「不显示大图」时，工具行里只留一行状态，不铺图。
      var inlineImage = displayMode === "both" || displayMode === "thinking";

      if (url === "") {
        var fallback = textOfBlock(block);
        return React.createElement(
          "div",
          { className: "dsh-image-gen-toolrow", "data-tool": TOOLVIEW_KEY, "data-state": "ok" },
          React.createElement("span", null, fallback !== "" ? fallback : "已生成图片"),
        );
      }

      if (!inlineImage) {
        var briefParts = ["已生成图片"];
        if (name !== "") briefParts.push(name);
        if (price !== "") briefParts.push(price);
        return React.createElement(
          "div",
          { className: "dsh-image-gen-toolrow", "data-tool": TOOLVIEW_KEY, "data-state": "ok" },
          React.createElement("span", null, briefParts.join(" · ")),
        );
      }

      var headParts = [];
      if (model !== "") headParts.push(model);
      if (size !== "") headParts.push(size);
      if (price !== "") headParts.push(price);

      return React.createElement(
        "div",
        { className: "dsh-image-gen-card", "data-tool": TOOLVIEW_KEY, "data-state": "ok" },
        React.createElement(
          "div",
          { className: "dsh-image-gen-card-head" },
          React.createElement("strong", null, "已生成图片"),
          headParts.length > 0 ? React.createElement("span", null, headParts.join(" · ")) : null,
        ),
        React.createElement(
          "a",
          {
            className: "dsh-image-gen-card-link",
            href: url,
            target: "_blank",
            rel: "noreferrer",
            title: "点开看原图",
          },
          React.createElement("img", {
            className: "dsh-image-gen-card-img",
            src: url,
            alt: name !== "" ? name : "生成的图片",
            loading: "lazy",
          }),
        ),
        name !== "" ? React.createElement("div", { className: "dsh-image-gen-card-foot" }, name) : null,
      );
    }

    /* ------------------------------------------------------------------ *
     * media workbench: sidebar page with t2i / i2i / t2v / i2v / v2v + library
     * ------------------------------------------------------------------ */

    function isTaskActive(status) {
      return status !== "succeeded" && status !== "failed" && status !== "cancelled";
    }

    function mediaModeText(mode) {
      if (mode === "t2i") return "文生图";
      if (mode === "i2i") return "图生图";
      if (mode === "t2v") return "文生视频";
      if (mode === "i2v") return "图生视频";
      if (mode === "v2v") return "视频生视频";
      return typeof mode === "string" ? mode : "";
    }

    function mediaStatusText(status) {
      if (status === "queued") return "排队中";
      if (status === "running") return "生成中";
      if (status === "succeeded") return "已完成";
      if (status === "failed") return "失败";
      if (status === "cancelled") return "已取消";
      return typeof status === "string" ? status : "";
    }

    function modelCaps(model) {
      if (model === null || typeof model !== "object") return [];
      if (Array.isArray(model.caps)) return model.caps;
      var caps = [];
      if (model.image === true) {
        caps.push("t2i");
        caps.push("i2i");
      }
      if (model.video === true) {
        caps.push("t2v");
        caps.push("i2v");
        caps.push("v2v");
      }
      return caps;
    }

    function modelsForCap(models, cap) {
      var list = Array.isArray(models) ? models : [];
      return list.filter(function (model) {
        return (
          model !== null &&
          typeof model === "object" &&
          typeof model.id === "string" &&
          modelCaps(model).indexOf(cap) >= 0
        );
      });
    }

    function capsLabel(caps) {
      var names = { t2i: "文生图", i2i: "图生图", t2v: "文生视频", i2v: "图生视频", v2v: "视频生视频" };
      return (Array.isArray(caps) ? caps : [])
        .map(function (cap) { return names[cap] || cap; })
        .join("/");
    }

    function modelIdIn(list, id) {
      for (var i = 0; i < list.length; i += 1) {
        if (list[i] && list[i].id === id) return true;
      }
      return false;
    }

    function durationFromInput(raw, fallback) {
      var value = Number(raw);
      if (!isFinite(value) || value <= 0) return fallback;
      return Math.min(60, Math.max(1, Math.round(value)));
    }

    function roleText(role) {
      if (role === "first_frame") return "首帧";
      if (role === "last_frame") return "尾帧";
      if (role === "reference_image") return "参考图";
      if (role === "reference_video") return "参考视频";
      if (role === "reference_audio") return "参考音频";
      return typeof role === "string" ? role : "";
    }

    function refsSummary(refs) {
      if (!Array.isArray(refs) || refs.length === 0) return "";
      return refs
        .map(function (ref) {
          if (ref === null || ref === undefined) return "";
          var role = ref.role ? roleText(ref.role) : "";
          var name = ref.name || ref.assetId || ref.path || "";
          return role !== "" ? role + "：" + name : name;
        })
        .filter(function (line) { return line !== ""; })
        .join("\n");
    }

    function shortTime(ts) {
      if (typeof ts !== "number" || !isFinite(ts)) return "";
      try {
        var d = new Date(ts);
        var pad = function (n) { return n < 10 ? "0" + n : String(n); };
        return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
      } catch (error) {
        return "";
      }
    }

    function uploadBinary(file, kind) {
      var name = file !== null && file !== undefined && typeof file.name === "string" && file.name !== "" ? file.name : "upload";
      return fetch(apiUrl(UPLOAD_PATH + "?name=" + encodeURIComponent(name) + "&kind=" + encodeURIComponent(kind)), {
        method: "POST",
        headers: { "content-type": (file !== null && file !== undefined && file.type) || "application/octet-stream" },
        body: file,
      }).then(function (response) {
        return response.json().catch(function () {
          return { ok: false, error: "HTTP " + response.status };
        });
      });
    }

    function assetToRef(asset) {
      return {
        key: "a:" + asset.id,
        kind: asset.kind,
        name: asset.prompt || asset.name || asset.id,
        assetId: asset.id,
        previewUrl: asset.url || "",
      };
    }

    function uploadToRef(upload) {
      return {
        key: "u:" + upload.id,
        kind: upload.kind,
        name: upload.name || upload.id,
        path: upload.path,
        previewUrl: upload.url || "",
      };
    }

    function refPayload(ref) {
      if (ref.assetId) return { assetId: ref.assetId };
      if (ref.path) return { path: ref.path };
      if (ref.url) return { url: ref.url };
      return {};
    }

    function refWithRole(ref, role) {
      var payload = refPayload(ref);
      payload.role = role;
      return payload;
    }

    function refChipEl(ref, onRemove) {
      var preview =
        ref.kind === "video"
          ? React.createElement("div", { className: "dmg-ref-file" }, "视频")
          : typeof ref.previewUrl === "string" && ref.previewUrl !== ""
            ? React.createElement("img", { src: ref.previewUrl, alt: ref.name || "" })
            : React.createElement("div", { className: "dmg-ref-file" }, "素材");
      return React.createElement(
        "div",
        { className: "dmg-ref", key: ref.key, title: ref.name || "" },
        preview,
        React.createElement("span", { className: "dmg-ref-name" }, ref.name || ""),
        React.createElement("button", { type: "button", className: "dmg-ref-x", title: "移除", onClick: onRemove }, "×"),
      );
    }

    function AssetCard(props) {
      var asset = props.asset;
      var isVideo = asset.kind === "video";
      var parts = [];
      if (asset.mode) parts.push(mediaModeText(asset.mode));
      if (asset.model) parts.push(asset.model);
      if (isVideo) {
        if (asset.resolution) parts.push(asset.resolution);
        if (asset.ratio) parts.push(asset.ratio);
      } else if (asset.size) {
        parts.push(asset.size);
      }
      if (asset.cost) parts.push("约 ¥" + Number(asset.cost).toFixed(2));
      var folderOptions = [React.createElement("option", { key: "", value: "" }, "未分类")].concat(
        (Array.isArray(props.folders) ? props.folders : []).map(function (folder) {
          return React.createElement("option", { key: folder.id, value: folder.id }, folder.name);
        }),
      );
      function closeCardMenu(event) {
        var node = event.currentTarget;
        while (node && node.tagName !== "DETAILS") node = node.parentElement;
        if (node) node.open = false;
      }
      var primaryActions = [];
      if (!isVideo) {
        primaryActions.push(
          React.createElement("button", { key: "i2i", type: "button", className: "dmg-card-btn", onClick: function () { props.onUseImage(asset); } }, "图生图"),
          React.createElement("button", { key: "i2v", type: "button", className: "dmg-card-btn", onClick: function () { props.onMakeVideo(asset); } }, "做成视频"),
        );
      } else {
        primaryActions.push(
          React.createElement("button", { key: "ref", type: "button", className: "dmg-card-btn", onClick: function () { props.onUseVideo(asset); } }, "参考此视频"),
        );
      }
      primaryActions.push(
        React.createElement("button", { key: "detail", type: "button", className: "dmg-card-link", onClick: function () { if (props.onDetail) props.onDetail(asset); } }, "详情"),
      );
      var mediaChildren = [
        React.createElement(
          "label",
          {
            key: "select",
            className: "dmg-asset-check",
            title: "选择素材（Ctrl/⌘+A 全选）",
            onClick: function (event) { event.stopPropagation(); },
          },
          React.createElement("input", {
            type: "checkbox",
            checked: props.selected === true,
            "aria-label": "选择素材：" + (asset.prompt || asset.name || asset.id),
            "data-asset-id": asset.id,
            onChange: function () { if (props.onToggleSelect) props.onToggleSelect(asset.id); },
          }),
        ),
        isVideo
          ? React.createElement("video", { key: "media", src: asset.url, controls: true, preload: "metadata", playsInline: true })
          : React.createElement(
              "button",
              {
                key: "media",
                type: "button",
                className: "dmg-asset-open",
                title: "点击放大预览",
                onClick: function () { if (props.onPreview) props.onPreview(asset); },
              },
              React.createElement("img", { src: asset.url, alt: asset.prompt || asset.name || "图片", loading: "lazy" }),
            ),
        React.createElement("span", { key: "kind", className: "dmg-asset-badge" }, isVideo ? "视频" : "图片"),
      ];
      if (asset.archived === true) {
        mediaChildren.push(React.createElement("span", { key: "archived", className: "dmg-asset-badge archived" }, "已归档"));
      }
      if (isVideo && asset.duration) {
        mediaChildren.push(React.createElement("span", { key: "duration", className: "dmg-asset-duration" }, asset.duration + "s"));
      }
      return React.createElement(
        "article",
        {
          className: "dmg-asset" + (props.selected === true ? " selected" : ""),
          "data-kind": asset.kind,
          "data-archived": asset.archived === true ? "1" : "0",
          "data-selected": props.selected === true ? "1" : "0",
        },
        React.createElement("div", { className: "dmg-asset-media" }, mediaChildren),
        React.createElement(
          "div",
          { className: "dmg-asset-body" },
          React.createElement("div", { className: "dmg-asset-prompt", title: asset.prompt || "" }, asset.prompt || "（无提示词）"),
          React.createElement("div", { className: "dmg-asset-meta", title: parts.join(" · ") }, parts.join(" · ") || "未记录生成参数"),
          React.createElement(
            "div",
            { className: "dmg-card-info" },
            React.createElement(
              "label",
              { className: "dmg-card-folder", title: "移动到文件夹" },
              React.createElement("span", { className: "dmg-card-folder-label" }, "文件夹"),
              React.createElement(
                "select",
                {
                  className: "dmg-folder-select",
                  value: asset.folderId || "",
                  "aria-label": "移动到文件夹",
                  onChange: function (event) { if (props.onMove) props.onMove(asset, event.target.value); },
                },
                folderOptions,
              ),
            ),
            React.createElement("span", { className: "dmg-asset-time" }, shortTime(asset.createdAt)),
          ),
          React.createElement(
            "div",
            { className: "dmg-asset-actions" },
            primaryActions,
            React.createElement(
              "details",
              { className: "dmg-more" },
              React.createElement("summary", { className: "dmg-card-link" }, "更多"),
              React.createElement(
                "div",
                { className: "dmg-more-menu" },
                React.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function (event) {
                      closeCardMenu(event);
                      props.onArchive(asset, asset.archived !== true);
                    },
                  },
                  asset.archived === true ? "移出归档" : "归档",
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function (event) {
                      closeCardMenu(event);
                      props.onReveal(asset);
                    },
                  },
                  "打开位置",
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "danger",
                    onClick: function (event) {
                      closeCardMenu(event);
                      props.onDelete(asset);
                    },
                  },
                  "删除",
                ),
              ),
            ),
          ),
        ),
      );
    }

    function AssetPicker(props) {
      var list = props.assets.filter(function (asset) {
        return asset.kind === props.kind && asset.archived !== true;
      });
      return React.createElement(
        "div",
        {
          className: "dmg-modal",
          role: "dialog",
          "aria-modal": "true",
          onClick: function (event) {
            if (event.target === event.currentTarget) props.onClose();
          },
        },
        React.createElement(
          "div",
          { className: "dmg-modal-panel" },
          React.createElement(
            "div",
            { className: "dmg-modal-head" },
            React.createElement("strong", null, props.kind === "video" ? "选择视频素材" : "选择图片素材"),
            React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: props.onClose }, "关闭"),
          ),
          list.length === 0
            ? React.createElement("p", { className: "dmg-muted" }, "素材库里还没有这类素材。可以先生成一件，或者直接上传本地文件。")
            : React.createElement(
                "div",
                { className: "dmg-picker-grid" },
                list.map(function (asset) {
                  return React.createElement(
                    "button",
                    {
                      key: asset.id,
                      type: "button",
                      className: "dmg-picker-item",
                      onClick: function () { props.onPick(asset); },
                    },
                    asset.kind === "video"
                      ? React.createElement("video", { src: asset.url, muted: true, preload: "metadata", playsInline: true })
                      : React.createElement("img", { src: asset.url, alt: asset.prompt || "图片" }),
                    React.createElement("span", null, (asset.prompt || asset.name || asset.id).slice(0, 40)),
                  );
                }),
              ),
        ),
      );
    }

    function RecycleAssetCard(props) {
      var asset = props.asset;
      var isVideo = asset.kind === "video";
      var parts = [];
      if (asset.mode) parts.push(mediaModeText(asset.mode));
      if (asset.model) parts.push(asset.model);
      if (isVideo) {
        if (asset.resolution) parts.push(asset.resolution);
        if (asset.duration) parts.push(asset.duration + "s");
        if (asset.ratio) parts.push(asset.ratio);
      } else if (asset.size) {
        parts.push(asset.size);
      }
      return React.createElement(
        "article",
        { className: "dmg-trash-card", "data-kind": asset.kind },
        React.createElement(
          "div",
          { className: "dmg-trash-thumb" },
          isVideo
            ? React.createElement("video", { src: asset.url, controls: true, preload: "metadata", playsInline: true })
            : React.createElement("img", { src: asset.url, alt: asset.prompt || asset.name || "素材", loading: "lazy" }),
          React.createElement("span", { className: "dmg-asset-badge" }, isVideo ? "视频" : "图片"),
          asset.archived === true ? React.createElement("span", { className: "dmg-asset-badge archived" }, "原归档") : null,
        ),
        React.createElement(
          "div",
          { className: "dmg-trash-body" },
          React.createElement("div", { className: "dmg-trash-prompt", title: asset.prompt || "" }, asset.prompt || "（无提示词）"),
          React.createElement("div", { className: "dmg-trash-meta", title: parts.join(" · ") }, parts.join(" · ") || "未记录生成参数"),
          React.createElement("div", { className: "dmg-trash-when" }, "删除于 " + shortTime(asset.deletedAt)),
          React.createElement(
            "div",
            { className: "dmg-trash-actions" },
            React.createElement(
              "button",
              {
                type: "button",
                className: "dmg-btn small primary",
                disabled: props.busy,
                onClick: function () { props.onRestore(asset); },
              },
              "恢复",
            ),
            React.createElement(
              "button",
              {
                type: "button",
                className: "dmg-btn small danger-ghost",
                disabled: props.busy,
                onClick: function () { props.onPurge(asset); },
              },
              "彻底删除",
            ),
          ),
        ),
      );
    }

    function RecycleBinView(props) {
      var recycle = props.recycle || { assets: [], tasks: [], counts: { assets: 0, tasks: 0, total: 0 } };
      var trashAssets = Array.isArray(recycle.assets) ? recycle.assets : [];
      var trashTasks = Array.isArray(recycle.tasks) ? recycle.tasks : [];
      var counts = recycle.counts || {};
      var assetCount = typeof counts.assets === "number" ? counts.assets : trashAssets.length;
      var taskCount = typeof counts.tasks === "number" ? counts.tasks : trashTasks.length;
      var total = typeof counts.total === "number" ? counts.total : assetCount + taskCount;
      var busy = props.busy !== "";
      var emptyBlock = React.createElement(
        "div",
        { className: "dmg-recycle-empty" },
        React.createElement(
          "div",
          { className: "dmg-recycle-empty-icon", "aria-hidden": "true" },
          React.createElement(
            "svg",
            { viewBox: "0 0 24 24", width: "30", height: "30", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" },
            React.createElement("path", { d: "M4 7h16M9 7V4h6v3M6.5 7l.8 13h9.4l.8-13M10 11v5M14 11v5" }),
          ),
        ),
        React.createElement("h3", null, "回收站是空的"),
        React.createElement("p", null, "删除的素材和任务会先来到这里，归档的素材则在素材库的「归档箱」里。"),
        React.createElement(
          "button",
          { type: "button", className: "dmg-btn", onClick: props.onGoLibrary },
          "去素材库",
        ),
      );
      var assetSection =
        trashAssets.length === 0
          ? null
          : React.createElement(
              "section",
              { className: "dmg-recycle-section" },
              React.createElement(
                "div",
                { className: "dmg-recycle-section-head" },
                React.createElement("h3", null, "素材", React.createElement("span", { className: "dmg-recycle-count" }, String(assetCount))),
                React.createElement("span", { className: "dmg-recycle-hint" }, "恢复后回到原文件夹；原已归档的素材回到归档箱"),
              ),
              React.createElement(
                "div",
                { className: "dmg-trash-grid" },
                trashAssets.map(function (asset) {
                  return React.createElement(RecycleAssetCard, {
                    key: asset.id,
                    asset: asset,
                    busy: busy,
                    onRestore: props.onRestoreAsset,
                    onPurge: props.onPurgeAsset,
                  });
                }),
              ),
            );
      var taskSection =
        trashTasks.length === 0
          ? null
          : React.createElement(
              "section",
              { className: "dmg-recycle-section" },
              React.createElement(
                "div",
                { className: "dmg-recycle-section-head" },
                React.createElement("h3", null, "任务", React.createElement("span", { className: "dmg-recycle-count" }, String(taskCount))),
                React.createElement("span", { className: "dmg-recycle-hint" }, "任务记录与成片分开管理，彻底删除记录不会删除已生成的素材"),
              ),
              React.createElement(
                "div",
                { className: "dmg-trash-tasks" },
                trashTasks.map(function (task) {
                  var active = isTaskActive(task.status);
                  var params = task.params || {};
                  var metaParts = [];
                  if (task.model) metaParts.push(task.model);
                  if (params.resolution) metaParts.push(params.resolution);
                  if (params.duration) metaParts.push(params.duration + "s");
                  if (params.ratio) metaParts.push(params.ratio);
                  return React.createElement(
                    "article",
                    { key: task.id, className: "dmg-trash-task", "data-state": task.status },
                    React.createElement(
                      "div",
                      { className: "dmg-trash-task-main" },
                      React.createElement(
                        "div",
                        { className: "dmg-task-line" },
                        React.createElement("span", { className: "dmg-status-chip", "data-state": task.status }, mediaStatusText(task.status)),
                        React.createElement("span", { className: "dmg-task-mode" }, mediaModeText(task.mode)),
                        metaParts.length > 0 ? React.createElement("span", { className: "dmg-task-meta" }, metaParts.join(" · ")) : null,
                        React.createElement("span", { className: "dmg-trash-when" }, "删除于 " + shortTime(task.deletedAt)),
                      ),
                      React.createElement("div", { className: "dmg-trash-prompt" }, task.prompt || "（无提示词）"),
                      task.error ? React.createElement("div", { className: "dmg-task-error" }, String(task.error)) : null,
                      task.lastError && !task.error ? React.createElement("div", { className: "dmg-task-error" }, String(task.lastError)) : null,
                      active
                        ? React.createElement("div", { className: "dmg-trash-note" }, "任务仍在生成：已停止跟踪，恢复后会继续查询状态；上游可能仍在执行并计费。")
                        : null,
                    ),
                    React.createElement(
                      "div",
                      { className: "dmg-trash-actions" },
                      React.createElement(
                        "button",
                        {
                          type: "button",
                          className: "dmg-btn small primary",
                          disabled: busy,
                          onClick: function () { props.onRestoreTask(task); },
                        },
                        "恢复",
                      ),
                      React.createElement(
                        "button",
                        {
                          type: "button",
                          className: "dmg-btn small danger-ghost",
                          disabled: busy,
                          onClick: function () { props.onPurgeTask(task); },
                        },
                        "彻底删除",
                      ),
                    ),
                  );
                }),
              ),
            );
      return React.createElement(
        "section",
        { className: "dmg-recycle" },
        React.createElement(
          "div",
          { className: "dmg-recycle-head" },
          React.createElement(
            "div",
            null,
            React.createElement("div", { className: "dmg-eyebrow" }, "RECYCLE BIN"),
            React.createElement("h2", { className: "dmg-recycle-title" }, "回收站"),
            React.createElement("p", { className: "dmg-recycle-desc" }, "删除的素材和任务会先来到这里。归档不在这里；恢复后素材会回到原来的文件夹和归档状态。"),
          ),
          React.createElement(
            "div",
            { className: "dmg-recycle-head-actions" },
            React.createElement("span", { className: "dmg-recycle-total" }, String(total), " 件"),
            React.createElement(
              "button",
              {
                type: "button",
                className: "dmg-btn danger-ghost",
                disabled: total === 0 || busy,
                onClick: props.onEmpty,
              },
              "清空回收站",
            ),
          ),
        ),
        total === 0 ? emptyBlock : React.createElement(React.Fragment, null, assetSection, taskSection),
      );
    }

    function WorkbenchActionIcon(props) {
      var kind = props && props.kind ? props.kind : "";
      var children = [];
      if (kind === "settings") {
        children = [
          React.createElement("path", {
            key: "gear",
            d: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
          }),
          React.createElement("circle", { key: "gear-center", cx: "12", cy: "12", r: "3" }),
        ];
      } else if (kind === "edit") {
        children = [
          React.createElement("path", { key: "edit-1", d: "M12 20h9" }),
          React.createElement("path", { key: "edit-2", d: "M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" }),
        ];
      } else if (kind === "trash") {
        children = [
          React.createElement("path", { key: "trash-1", d: "M3 6h18" }),
          React.createElement("path", { key: "trash-2", d: "M8 6V4h8v2" }),
          React.createElement("path", { key: "trash-3", d: "M19 6l-1 14H6L5 6" }),
          React.createElement("path", { key: "trash-4", d: "M10 11v6" }),
          React.createElement("path", { key: "trash-5", d: "M14 11v6" }),
        ];
      } else if (kind === "check") {
        children = [React.createElement("path", { key: "check", d: "M20 6L9 17l-5-5" })];
      } else if (kind === "alert") {
        children = [
          React.createElement("circle", { key: "alert-circle", cx: "12", cy: "12", r: "9" }),
          React.createElement("path", { key: "alert-line", d: "M12 7.5v5.5" }),
          React.createElement("path", { key: "alert-dot", d: "M12 16.5h.01" }),
        ];
      } else if (kind === "close") {
        children = [
          React.createElement("path", { key: "close-1", d: "M18 6L6 18" }),
          React.createElement("path", { key: "close-2", d: "M6 6l12 12" }),
        ];
      }
      return React.createElement(
        "svg",
        {
          xmlns: "http://www.w3.org/2000/svg",
          viewBox: "0 0 24 24",
          width: props && typeof props.size === "number" ? props.size : 16,
          height: props && typeof props.size === "number" ? props.size : 16,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.8",
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          focusable: "false",
        },
        children,
      );
    }

    function WorkbenchPage() {
      var tabPair = React.useState("image");
      var tab = tabPair[0];
      var setTab = tabPair[1];
      var assetsPair = React.useState([]);
      var assets = assetsPair[0];
      var setAssets = assetsPair[1];
      var tasksPair = React.useState([]);
      var tasks = tasksPair[0];
      var setTasks = tasksPair[1];
      var configPair = React.useState(null);
      var config = configPair[0];
      var setConfig = configPair[1];
      var dirsPair = React.useState(null);
      var dirs = dirsPair[0];
      var setDirs = dirsPair[1];
      var noticePair = React.useState(null);
      var notice = noticePair[0];
      var setNotice = noticePair[1];
      var submittingPair = React.useState(false);
      var submitting = submittingPair[0];
      var setSubmitting = submittingPair[1];
      var pickerPair = React.useState(null);
      var picker = pickerPair[0];
      var setPicker = pickerPair[1];
      var filterPair = React.useState("all");
      var filter = filterPair[0];
      var setFilter = filterPair[1];
      var queryPair = React.useState("");
      var query = queryPair[0];
      var setQuery = queryPair[1];
      var selectedIdsPair = React.useState([]);
      var selectedIds = selectedIdsPair[0];
      var setSelectedIds = selectedIdsPair[1];
      var bulkBusyPair = React.useState(false);
      var bulkBusy = bulkBusyPair[0];
      var setBulkBusy = bulkBusyPair[1];
      var searchInputRef = React.useRef(null);
      var foldersPair = React.useState([]);
      var folders = foldersPair[0];
      var setFolders = foldersPair[1];
      var folderFilterPair = React.useState("all");
      var folderFilter = folderFilterPair[0];
      var setFolderFilter = folderFilterPair[1];
      var folderNamePair = React.useState("");
      var folderName = folderNamePair[0];
      var setFolderName = folderNamePair[1];
      var editingFolderPair = React.useState(null);
      var editingFolder = editingFolderPair[0];
      var setEditingFolder = editingFolderPair[1];
      var editingNamePair = React.useState("");
      var editingName = editingNamePair[0];
      var setEditingName = editingNamePair[1];
      var settingsOpenPair = React.useState(false);
      var settingsOpen = settingsOpenPair[0];
      var setSettingsOpen = settingsOpenPair[1];
      var settingsDirPair = React.useState("");
      var settingsDir = settingsDirPair[0];
      var setSettingsDir = settingsDirPair[1];
      var settingsSavingPair = React.useState(false);
      var settingsSaving = settingsSavingPair[0];
      var setSettingsSaving = settingsSavingPair[1];
      var settingsErrorPair = React.useState("");
      var settingsError = settingsErrorPair[0];
      var setSettingsError = settingsErrorPair[1];
      var confirmPair = React.useState(null);
      var confirmDialog = confirmPair[0];
      var setConfirmDialog = confirmPair[1];
      var lightboxPair = React.useState(null);
      var lightbox = lightboxPair[0];
      var setLightbox = lightboxPair[1];
      var zoomPair = React.useState(1);
      var zoom = zoomPair[0];
      var setZoom = zoomPair[1];
      var naturalPair = React.useState(null);
      var natural = naturalPair[0];
      var setNatural = naturalPair[1];
      var showArchivedPair = React.useState(false);
      var showArchived = showArchivedPair[0];
      var setShowArchived = showArchivedPair[1];
      var recyclePair = React.useState({ assets: [], tasks: [], counts: { assets: 0, tasks: 0, total: 0 } });
      var recycle = recyclePair[0];
      var setRecycle = recyclePair[1];
      var recycleBusyPair = React.useState("");
      var recycleBusy = recycleBusyPair[0];
      var setRecycleBusy = recycleBusyPair[1];
      var remoteModelsPair = React.useState([]);
      var remoteModels = remoteModelsPair[0];
      var setRemoteModels = remoteModelsPair[1];
      var remoteModelsErrorPair = React.useState("");
      var remoteModelsError = remoteModelsErrorPair[0];
      var setRemoteModelsError = remoteModelsErrorPair[1];
      var lastImagePair = React.useState(null);
      var lastImage = lastImagePair[0];
      var setLastImage = lastImagePair[1];
      var lastVideoPair = React.useState(null);
      var lastVideo = lastVideoPair[0];
      var setLastVideo = lastVideoPair[1];
      var detailPair = React.useState(null);
      var detail = detailPair[0];
      var setDetail = detailPair[1];
      var pendingKindPair = React.useState("");
      var pendingKind = pendingKindPair[0];
      var setPendingKind = pendingKindPair[1];
      var imgPair = React.useState({ mode: "t2i", prompt: "", size: "", model: "", refs: [] });
      var img = imgPair[0];
      var setImg = imgPair[1];
      var vidPair = React.useState({
        mode: "t2v",
        prompt: "",
        model: "",
        resolution: "",
        ratio: "",
        duration: "",
        firstFrame: null,
        lastFrame: null,
        refImages: [],
        video: null,
      });
      var vid = vidPair[0];
      var setVid = vidPair[1];
      var doneCountRef = React.useRef(-1);
      var fileInputRef = React.useRef(null);
      var uploadTargetRef = React.useRef("");
      var uploadKindRef = React.useRef("image");

      function reloadAssets() {
        return getJson(ASSETS_PATH)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setAssets(Array.isArray(body.assets) ? body.assets : []);
              setFolders(Array.isArray(body.folders) ? body.folders : []);
              if (body.dirs) setDirs(body.dirs);
              setSelectedIds(function (current) {
                return current.filter(function (id) {
                  return body.assets.some(function (asset) { return asset && asset.id === id; });
                });
              });
            }
            return body;
          })
          .catch(function () {
            return null;
          });
      }

      function reloadTasks() {
        return getJson(TASKS_PATH)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true && Array.isArray(body.tasks)) setTasks(body.tasks);
            return body;
          })
          .catch(function () {
            return null;
          });
      }

      function reloadRecycle() {
        return getJson(RECYCLE_BIN_PATH)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              var trashAssets = Array.isArray(body.assets) ? body.assets : [];
              var trashTasks = Array.isArray(body.tasks) ? body.tasks : [];
              var counts = body.counts || {};
              setRecycle({
                assets: trashAssets,
                tasks: trashTasks,
                counts: {
                  assets: typeof counts.assets === "number" ? counts.assets : trashAssets.length,
                  tasks: typeof counts.tasks === "number" ? counts.tasks : trashTasks.length,
                  total: typeof counts.total === "number" ? counts.total : trashAssets.length + trashTasks.length,
                },
              });
            }
            return body;
          })
          .catch(function () {
            return null;
          });
      }

      function reloadRemoteModels() {
        return getJson(REMOTE_MODELS_PATH)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setRemoteModels(Array.isArray(body.models) ? body.models : []);
              setRemoteModelsError("");
            } else {
              setRemoteModelsError((body !== null && body !== undefined && body.error) || "获取模型列表失败");
            }
            return body;
          })
          .catch(function () {
            setRemoteModelsError("获取模型列表失败");
            return null;
          });
      }

      React.useEffect(function () {
        var cancelled = false;
        getJson(CONFIG_PATH)
          .then(function (body) {
            if (!cancelled && body !== null && body !== undefined && body.ok === true && body.config) setConfig(body.config);
          })
          .catch(function () {
            /* ignore */
          });
        reloadAssets();
        reloadTasks();
        reloadRecycle();
        reloadRemoteModels();
        return function () {
          cancelled = true;
        };
      }, []);

      React.useEffect(function () {
        if (tab === "trash") reloadRecycle();
      }, [tab]);

      React.useEffect(function () {
        var timer = setInterval(function () {
          var hasActive = false;
          for (var i = 0; i < tasks.length; i += 1) {
            if (tasks[i] && isTaskActive(tasks[i].status)) {
              hasActive = true;
              break;
            }
          }
          if (!hasActive && tab !== "video") return;
          getJson(TASKS_PATH)
            .then(function (body) {
              if (body === null || body === undefined || body.ok !== true || !Array.isArray(body.tasks)) return;
              setTasks(body.tasks);
              var done = 0;
              for (var j = 0; j < body.tasks.length; j += 1) {
                if (body.tasks[j] && body.tasks[j].status === "succeeded") done += 1;
              }
              if (doneCountRef.current !== -1 && done > doneCountRef.current) reloadAssets();
              doneCountRef.current = done;
            })
            .catch(function () {
              /* ignore */
            });
        }, 4000);
        return function () {
          clearInterval(timer);
        };
      }, [tab, tasks]);

      function applyRef(target, ref) {
        if (target === "imgRef") {
          setImg(function (current) {
            if (current.refs.length >= MAX_IMAGE_REFS) return current;
            return Object.assign({}, current, { refs: current.refs.concat([ref]) });
          });
          return;
        }
        if (target === "vidFirst") {
          setVid(function (current) { return Object.assign({}, current, { firstFrame: ref }); });
          return;
        }
        if (target === "vidLast") {
          setVid(function (current) { return Object.assign({}, current, { lastFrame: ref }); });
          return;
        }
        if (target === "vidVideo") {
          setVid(function (current) { return Object.assign({}, current, { video: ref }); });
          return;
        }
        if (target === "vidRefs") {
          setVid(function (current) {
            if (current.refImages.length >= MAX_VIDEO_REFS) return current;
            return Object.assign({}, current, { refImages: current.refImages.concat([ref]) });
          });
        }
      }

      function pickFile(target, kind) {
        uploadTargetRef.current = target;
        uploadKindRef.current = kind;
        var input = fileInputRef.current;
        if (input !== null && input !== undefined) {
          try {
            input.value = "";
          } catch (ignored) {
            /* ignore */
          }
          input.click();
        }
      }

      function onFileChosen(event) {
        var files = event !== null && event !== undefined && event.target !== null && event.target !== undefined ? event.target.files : null;
        var file = files && files.length > 0 ? files[0] : null;
        if (file === null || file === undefined) return;
        var target = uploadTargetRef.current;
        var kind = uploadKindRef.current;
        var maxBytes = REF_LIMITS[kind] || REF_LIMITS.image;
        // Allow choosing the same file again after a failure or a removal.
        try { event.target.value = ""; } catch (error) { /* ignore */ }
        if (Number(file.size || 0) > maxBytes) {
          setNotice({ ok: false, text: "文件太大：" + (file.name || "文件") + " 约 " + (Number(file.size) / 1048576).toFixed(1) + " MB，" + (kind === "video" ? "参考视频" : kind === "audio" ? "参考音频" : "参考图") + "上限 " + Math.round(maxBytes / 1048576) + " MB。请压缩或换一个文件" });
          return;
        }
        setNotice({ ok: true, text: "正在上传 " + (file.name || "文件") + " …" });
        uploadBinary(file, kind)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true && body.upload) {
              applyRef(target, uploadToRef(body.upload));
              var kb = Math.max(1, Math.round(Number(body.upload.bytes || 0) / 1024));
              setNotice({ ok: true, text: "已添加 " + (body.upload.name || "文件") + "（" + kb + " KB）" });
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "上传失败" });
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "上传失败：无法连接到宿主" });
          });
      }

      function onPickerPick(asset) {
        if (picker === null || picker === undefined) return;
        applyRef(picker.target, assetToRef(asset));
        setPicker(null);
      }

      function submitImage() {
        if (submitting === true) return;
        if (img.mode === "i2i" && img.refs.length === 0) {
          setNotice({ ok: false, text: "图生图至少需要一张参考图（可以上传或从素材库选）" });
          return;
        }
        if (String(img.prompt || "").trim() === "") {
          setNotice({ ok: false, text: "请先写一句提示词" });
          return;
        }
        setSubmitting(true);
        setPendingKind("image");
        setLastImage(null);
        setNotice({ ok: true, text: img.mode === "i2i" ? "正在图生图…" : "正在生成图片…" });
        var payload = {
          mode: img.mode,
          prompt: String(img.prompt || "").trim(),
          images: img.mode === "i2i" ? img.refs.map(function (ref) { return refPayload(ref); }) : [],
        };
        if (String(img.size || "").trim() !== "") payload.size = String(img.size).trim();
        if (String(img.model || "").trim() !== "" && modelIdIn(modelsForCap(remoteModels, img.mode), img.model)) {
          payload.model = String(img.model).trim();
        }
        postJson(GENERATE_PATH, payload)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true && body.asset) {
              setNotice({ ok: true, text: "已生成并入库：" + String(body.asset.prompt || "").slice(0, 60) });
              setLastImage({ asset: body.asset, prompt: payload.prompt, mode: payload.mode });
              reloadAssets();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "生成失败" });
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "生成失败：无法连接到宿主" });
          })
          .then(function () {
            setPendingKind("");
            setSubmitting(false);
          });
      }

      function submitVideo() {
        if (submitting === true) return;
        if (vid.mode === "t2v" && String(vid.prompt || "").trim() === "") {
          setNotice({ ok: false, text: "文生视频请先写一句提示词" });
          return;
        }
        if (vid.mode === "i2v" && vid.firstFrame === null && vid.lastFrame === null && vid.refImages.length === 0) {
          setNotice({ ok: false, text: "图生视频至少需要一张首帧图片或参考图" });
          return;
        }
        if (vid.mode === "v2v" && (vid.video === null || vid.video === undefined)) {
          setNotice({ ok: false, text: "视频生视频需要一段参考视频" });
          return;
        }
        setSubmitting(true);
        setPendingKind("video");
        setLastVideo(null);
        setNotice({ ok: true, text: "正在提交视频任务…" });
        var payload = { mode: vid.mode, prompt: String(vid.prompt || "").trim(), images: [] };
        if (vid.mode === "i2v") {
          if (vid.firstFrame) payload.images.push(refWithRole(vid.firstFrame, "first_frame"));
          if (vid.lastFrame) payload.images.push(refWithRole(vid.lastFrame, "last_frame"));
        }
        if (vid.mode === "v2v" && vid.video) payload.video = refPayload(vid.video);
        vid.refImages.forEach(function (ref) {
          payload.images.push(refWithRole(ref, "reference_image"));
        });
        if (String(vid.model || "").trim() !== "" && modelIdIn(modelsForCap(remoteModels, vid.mode), vid.model)) {
          payload.model = String(vid.model).trim();
        }
        if (String(vid.resolution || "").trim() !== "") payload.resolution = String(vid.resolution).trim();
        if (String(vid.ratio || "").trim() !== "") payload.ratio = String(vid.ratio).trim();
        payload.duration = durationFromInput(vid.duration, (config && config.videoDuration) || 5);
        postJson(GENERATE_PATH, payload)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true && body.task) {
              setNotice({ ok: true, text: "视频任务已提交（" + mediaStatusText(body.task.status) + "），完成后会自动入库" });
              setLastVideo({ taskId: body.task.id, prompt: payload.prompt, mode: payload.mode, createdAt: Date.now() });
              reloadTasks();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "提交失败" });
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "提交失败：无法连接到宿主" });
          })
          .then(function () {
            setPendingKind("");
            setSubmitting(false);
          });
      }

      function cancelTask(task) {
        postJson(TASK_CANCEL_PATH, { id: task.id })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setNotice({ ok: true, text: "已请求取消" });
              reloadTasks();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "取消失败" });
              if (body !== null && body !== undefined && body.unsupported === true) reloadTasks();
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "取消失败：无法连接到宿主" });
          });
      }

      function revealTarget(payload) {
        postJson(ASSET_REVEAL_PATH, payload)
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) return;
            setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "打开位置失败" });
          })
          .catch(function () {
            setNotice({ ok: false, text: "打开位置失败：无法连接到宿主" });
          });
      }

      function askConfirm(options) {
        var opts = options || {};
        setConfirmDialog({
          title: opts.title || "确认操作",
          message: opts.message || "",
          detail: opts.detail || "",
          confirmLabel: opts.confirmLabel || "确定",
          tone: opts.tone === "danger" ? "danger" : "primary",
          icon: opts.icon || (opts.tone === "danger" ? "alert" : "trash"),
          onConfirm: typeof opts.onConfirm === "function" ? opts.onConfirm : null,
        });
      }

      function closeConfirmDialog() {
        setConfirmDialog(null);
      }

      function acceptConfirmDialog() {
        var dialog = confirmDialog;
        setConfirmDialog(null);
        if (dialog && typeof dialog.onConfirm === "function") dialog.onConfirm();
      }

      function runRecycleAction(key, path, payload, onSuccess, failureText) {
        if (recycleBusy) return;
        setRecycleBusy(key);
        postJson(path, payload)
          .then(function (body) {
            setRecycleBusy("");
            if (body !== null && body !== undefined && body.ok === true) {
              onSuccess(body);
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || failureText });
            }
          })
          .catch(function () {
            setRecycleBusy("");
            setNotice({ ok: false, text: failureText + "：无法连接到宿主" });
          });
      }

      function deleteAsset(asset) {
        if (!asset) return;
        askConfirm({
          title: "移入回收站？",
          message: "这个素材会移入回收站，归档状态会保留。",
          detail: "之后可以在回收站中恢复。",
          confirmLabel: "移入回收站",
          icon: "trash",
          onConfirm: function () {
            runRecycleAction(
              "asset:" + asset.id,
              ASSET_DELETE_PATH,
              { id: asset.id },
              function () {
                setNotice({ ok: true, text: "已移入回收站" });
                setLightbox(null);
                reloadAssets();
                reloadRecycle();
              },
              "删除失败",
            );
          },
        });
      }

      function deleteTask(task) {
        if (!task) return;
        var active = isTaskActive(task.status);
        askConfirm({
          title: "移入回收站？",
          message: active
            ? "这个任务仍在生成。移入回收站后，工作台将停止跟踪它，稍后完成的结果不会自动保存。"
            : "这条任务记录会移入回收站，对应的成片素材不受影响。",
          detail: active ? "恢复后会继续查询任务状态。之后可以在回收站中恢复。" : "之后可以在回收站中恢复。",
          confirmLabel: "移入回收站",
          icon: "trash",
          onConfirm: function () {
            runRecycleAction(
              "task:" + task.id,
              TASK_DELETE_PATH,
              { id: task.id },
              function () {
                setNotice({ ok: true, text: "任务已移入回收站" });
                if (detail && detail.kind === "task" && detail.id === task.id) setDetail(null);
                reloadTasks();
                reloadRecycle();
              },
              "删除任务失败",
            );
          },
        });
      }

      function restoreAssetFromTrash(asset) {
        if (!asset) return;
        runRecycleAction(
          "restore-asset:" + asset.id,
          ASSET_RESTORE_PATH,
          { id: asset.id },
          function () {
            setNotice({ ok: true, text: asset.archived === true ? "素材已恢复到归档箱" : "素材已恢复" });
            reloadRecycle();
            reloadAssets();
          },
          "恢复素材失败",
        );
      }

      function purgeAsset(asset) {
        if (!asset) return;
        askConfirm({
          title: "彻底删除素材？",
          message: "这个素材及其本地文件会被永久删除，无法恢复。",
          detail: "如果只是不想在素材库中看到它，可以改为移入回收站。",
          confirmLabel: "彻底删除",
          tone: "danger",
          icon: "alert",
          onConfirm: function () {
            runRecycleAction(
              "purge-asset:" + asset.id,
              ASSET_PURGE_PATH,
              { id: asset.id },
              function () {
                setNotice({ ok: true, text: "素材已彻底删除" });
                reloadRecycle();
                reloadAssets();
              },
              "彻底删除素材失败",
            );
          },
        });
      }

      function restoreTaskFromTrash(task) {
        if (!task) return;
        runRecycleAction(
          "restore-task:" + task.id,
          TASK_RESTORE_PATH,
          { id: task.id },
          function () {
            setNotice({ ok: true, text: "任务已恢复" });
            reloadRecycle();
            reloadTasks();
          },
          "恢复任务失败",
        );
      }

      function purgeTask(task) {
        if (!task) return;
        var active = isTaskActive(task.status);
        askConfirm({
          title: "彻底删除任务记录？",
          message: active
            ? "这条任务可能仍在上游生成并计费，删除后结果不会保存。"
            : "这条任务记录会被永久删除，对应的成片素材不受影响。",
          detail: "此操作无法恢复。",
          confirmLabel: "彻底删除",
          tone: "danger",
          icon: "alert",
          onConfirm: function () {
            runRecycleAction(
              "purge-task:" + task.id,
              TASK_PURGE_PATH,
              { id: task.id },
              function () {
                setNotice({ ok: true, text: "任务已彻底删除" });
                reloadRecycle();
              },
              "彻底删除任务失败",
            );
          },
        });
      }

      function emptyRecycleBin() {
        var activeCount = 0;
        for (var i = 0; i < recycle.tasks.length; i += 1) {
          if (recycle.tasks[i] && isTaskActive(recycle.tasks[i].status)) activeCount += 1;
        }
        askConfirm({
          title: "清空回收站？",
          message: recycle.counts.assets + " 个素材和 " + recycle.counts.tasks + " 条任务将被永久删除，素材的本地文件也会一起删除。",
          detail: (activeCount > 0 ? "其中 " + activeCount + " 条任务可能仍在上游生成并计费。" : "") + "此操作无法恢复。",
          confirmLabel: "清空回收站",
          tone: "danger",
          icon: "alert",
          onConfirm: function () {
            runRecycleAction(
              "empty",
              RECYCLE_BIN_EMPTY_PATH,
              {},
              function () {
                setNotice({ ok: true, text: "回收站已清空" });
                reloadRecycle();
                reloadTasks();
                reloadAssets();
              },
              "清空回收站失败",
            );
          },
        });
      }

      function assetMatchesQuery(asset, raw) {
        if (!asset) return false;
        var text = String(raw || "").trim().toLowerCase();
        if (!text) return true;
        var folderName = "";
        for (var i = 0; i < folders.length; i += 1) {
          if (folders[i] && folders[i].id === asset.folderId) {
            folderName = folders[i].name || "";
            break;
          }
        }
        var haystack = [
          asset.prompt,
          asset.name,
          asset.model,
          asset.mode,
          folderName,
          asset.kind === "video" ? "视频" : "图片",
        ]
          .filter(function (part) { return part !== null && part !== undefined && part !== ""; })
          .join(" ")
          .toLowerCase();
        return text.split(/\s+/).every(function (term) { return haystack.indexOf(term) !== -1; });
      }

      function clearSelection() {
        setSelectedIds([]);
      }

      function toggleAssetSelected(id) {
        setSelectedIds(function (current) {
          return current.indexOf(id) === -1
            ? current.concat([id])
            : current.filter(function (item) { return item !== id; });
        });
      }

      function selectAllVisible() {
        setSelectedIds(visibleAssets.map(function (asset) { return asset.id; }));
      }

      function selectedAssetsNow() {
        var chosen = {};
        selectedIds.forEach(function (id) { chosen[id] = true; });
        return assets.filter(function (asset) {
          if (!asset || chosen[asset.id] !== true) return false;
          if (showArchived ? asset.archived !== true : asset.archived === true) return false;
          if (filter !== "all" && asset.kind !== filter) return false;
          if (folderFilter === "none" && asset.folderId) return false;
          if (folderFilter !== "all" && folderFilter !== "none" && asset.folderId !== folderFilter) return false;
          return assetMatchesQuery(asset, query);
        });
      }

      function bulkMoveSelected(folderId) {
        if (bulkBusy) return;
        var ids = selectedAssetsNow().map(function (asset) { return asset.id; });
        if (ids.length === 0) return;
        var target = folderId === "__root__" || folderId === "" ? null : folderId;
        setBulkBusy(true);
        postJson(ASSET_MOVE_PATH, { ids: ids, folderId: target })
          .then(function (body) {
            setBulkBusy(false);
            if (body !== null && body !== undefined && body.ok === true) {
              var folder = null;
              for (var i = 0; i < folders.length; i += 1) {
                if (folders[i].id === target) {
                  folder = folders[i];
                  break;
                }
              }
              setNotice({ ok: true, text: "已移动 " + ids.length + " 个素材到「" + (folder ? folder.name : "未分类") + "」" });
              clearSelection();
              reloadAssets();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "批量移动失败" });
            }
          })
          .catch(function () {
            setBulkBusy(false);
            setNotice({ ok: false, text: "批量移动失败：无法连接到宿主" });
          });
      }

      function bulkArchiveSelected() {
        if (bulkBusy) return;
        var ids = selectedAssetsNow().map(function (asset) { return asset.id; });
        if (ids.length === 0) return;
        var flag = !showArchived;
        setBulkBusy(true);
        postJson(ASSETS_ARCHIVE_PATH, { ids: ids, archived: flag })
          .then(function (body) {
            setBulkBusy(false);
            if (body !== null && body !== undefined && body.ok === true) {
              setNotice({
                ok: true,
                text: flag ? "已归档 " + ids.length + " 个素材，可在「归档箱」里找回" : "已移出归档 " + ids.length + " 个素材，回到素材库",
              });
              clearSelection();
              setLightbox(null);
              reloadAssets();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "批量归档失败" });
            }
          })
          .catch(function () {
            setBulkBusy(false);
            setNotice({ ok: false, text: "批量归档失败：无法连接到宿主" });
          });
      }

      function bulkDeleteSelected() {
        if (bulkBusy) return;
        var list = selectedAssetsNow();
        if (list.length === 0) return;
        var ids = list.map(function (asset) { return asset.id; });
        askConfirm({
          title: "移入回收站？",
          message: "选中的 " + ids.length + " 个素材会移入回收站，归档状态会保留。",
          detail: "之后可以在回收站中恢复。",
          confirmLabel: "移入回收站",
          icon: "trash",
          onConfirm: function () {
            setBulkBusy(true);
            postJson(ASSET_DELETE_PATH, { ids: ids })
              .then(function (body) {
                setBulkBusy(false);
                if (body !== null && body !== undefined && body.ok === true) {
                  setNotice({ ok: true, text: "已移入回收站 " + ids.length + " 个素材" });
                  clearSelection();
                  setLightbox(null);
                  reloadAssets();
                  reloadRecycle();
                } else {
                  setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "批量删除失败" });
                }
              })
              .catch(function () {
                setBulkBusy(false);
                setNotice({ ok: false, text: "批量删除失败：无法连接到宿主" });
              });
          },
        });
      }

      function lightboxList() {
        var list = assets.filter(function (asset) {
          if (!asset || asset.kind === "video") return false;
          if (!(showArchived ? asset.archived === true : asset.archived !== true)) return false;
          if (filter === "video") return false;
          if (folderFilter === "none" && asset.folderId) return false;
          if (folderFilter !== "all" && folderFilter !== "none" && asset.folderId !== folderFilter) return false;
          return assetMatchesQuery(asset, query);
        });
        return list;
      }

      function stepLightbox(delta) {
        if (lightbox === null || lightbox === undefined) return;
        var list = lightboxList();
        var index = -1;
        for (var i = 0; i < list.length; i += 1) {
          if (list[i].id === lightbox) {
            index = i;
            break;
          }
        }
        if (index < 0 || list.length === 0) return;
        var next = (index + delta + list.length) % list.length;
        setLightbox(list[next].id);
        setZoom(1);
        setNatural(null);
      }

      React.useEffect(function () {
        if (lightbox === null || lightbox === undefined) return undefined;
        function onKey(event) {
          if (event.key === "Escape") setLightbox(null);
          else if (event.key === "ArrowLeft") stepLightbox(-1);
          else if (event.key === "ArrowRight") stepLightbox(1);
        }
        window.addEventListener("keydown", onKey);
        return function () {
          window.removeEventListener("keydown", onKey);
        };
      }, [lightbox, assets, filter, folderFilter, showArchived, query, folders]);

      React.useEffect(function () {
        if (detail === null || detail === undefined) return undefined;
        function onDetailKey(event) {
          if (event.key === "Escape") setDetail(null);
        }
        window.addEventListener("keydown", onDetailKey);
        return function () {
          window.removeEventListener("keydown", onDetailKey);
        };
      }, [detail]);

      React.useEffect(function () {
        if (lightbox === null || lightbox === undefined) return undefined;
        function onWheel(event) {
          var target = event.target;
          var stage = target && target.closest ? target.closest(".dmg-lightbox-stage") : null;
          if (stage && stage.scrollHeight > stage.clientHeight + 1) return;
          event.preventDefault();
        }
        document.addEventListener("wheel", onWheel, { passive: false });
        return function () {
          document.removeEventListener("wheel", onWheel);
        };
      }, [lightbox]);

      function createFolder() {
        var name = String(folderName || "").trim();
        if (name === "") {
          setNotice({ ok: false, text: "请先给文件夹起个名字" });
          return;
        }
        postJson(FOLDERS_PATH, { action: "create", name: name })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setFolderName("");
              setNotice({ ok: true, text: "已创建文件夹「" + (body.folder ? body.folder.name : name) + "」" });
              reloadAssets();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "创建文件夹失败" });
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "创建文件夹失败：无法连接到宿主" });
          });
      }

      function commitRenameFolder() {
        if (editingFolder === null || editingFolder === undefined) return;
        var name = String(editingName || "").trim();
        if (name === "") {
          setNotice({ ok: false, text: "文件夹名称不能为空" });
          return;
        }
        postJson(FOLDERS_PATH, { action: "rename", id: editingFolder, name: name })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setEditingFolder(null);
              setEditingName("");
              setNotice({ ok: true, text: "已重命名为「" + name + "」" });
              reloadAssets();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "重命名失败" });
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "重命名失败：无法连接到宿主" });
          });
      }

      function deleteFolder(folder) {
        if (!folder) return;
        askConfirm({
          title: "删除文件夹？",
          message: "文件夹「" + (folder.name || "") + "」将被删除，里面的素材会回到「未分类」，文件不会被删除。",
          detail: "此操作无法恢复。",
          confirmLabel: "删除文件夹",
          tone: "danger",
          icon: "alert",
          onConfirm: function () {
            postJson(FOLDERS_PATH, { action: "delete", id: folder.id })
              .then(function (body) {
                if (body !== null && body !== undefined && body.ok === true) {
                  if (folderFilter === folder.id) setFolderFilter("all");
                  if (editingFolder === folder.id) {
                    setEditingFolder(null);
                    setEditingName("");
                  }
                  setNotice({ ok: true, text: "已删除文件夹「" + (folder.name || "") + "」，素材已回到未分类" });
                  reloadAssets();
                } else {
                  setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "删除文件夹失败" });
                }
              })
              .catch(function () {
                setNotice({ ok: false, text: "删除文件夹失败：无法连接到宿主" });
              });
          },
        });
      }

      function openSettings() {
        setSettingsDir(config !== null && config !== undefined && typeof config.outputDir === "string" ? config.outputDir : "");
        setSettingsError("");
        setSettingsOpen(true);
      }

      function closeSettings() {
        if (settingsSaving) return;
        setSettingsOpen(false);
        setSettingsError("");
      }

      function saveSettings() {
        if (settingsSaving) return;
        if (config === null || config === undefined) {
          setSettingsError("配置尚未加载完成，请稍后再试");
          return;
        }
        var value = String(settingsDir || "").trim();
        var nextConfig = Object.assign({}, config, { outputDir: value });
        setSettingsSaving(true);
        setSettingsError("");
        postJson(CONFIG_PATH, { config: nextConfig })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true && body.config) {
              setConfig(body.config);
              setSettingsOpen(false);
              setSettingsSaving(false);
              setNotice({
                ok: true,
                text: value === "" ? "已恢复默认输出目录，后续素材会保存到默认位置" : "输出目录已更新，后续生成的素材会保存到新位置",
              });
              reloadAssets();
              return;
            }
            setSettingsSaving(false);
            setSettingsError((body !== null && body !== undefined && body.error) || "保存失败，请稍后重试");
          })
          .catch(function () {
            setSettingsSaving(false);
            setSettingsError("保存失败：无法连接到宿主");
          });
      }

      function moveAsset(asset, folderId) {
        var target = folderId === "" || folderId === null || folderId === undefined ? null : folderId;
        postJson(ASSET_MOVE_PATH, { ids: [asset.id], folderId: target })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              var folder = null;
              for (var i = 0; i < folders.length; i += 1) {
                if (folders[i].id === target) {
                  folder = folders[i];
                  break;
                }
              }
              setNotice({ ok: true, text: "已移动到「" + (folder ? folder.name : "未分类") + "」" });
              reloadAssets();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "移动失败" });
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "移动失败：无法连接到宿主" });
          });
      }

      function archiveAsset(asset, archived) {
        var flag = archived === true;
        postJson(ASSETS_ARCHIVE_PATH, { ids: [asset.id], archived: flag })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setNotice({
                ok: true,
                text: flag ? "已归档，可在「归档箱」里找回或移出归档" : "已移出归档，回到素材库",
              });
              if (lightbox === asset.id) setLightbox(null);
              reloadAssets();
            } else {
              setNotice({ ok: false, text: (body !== null && body !== undefined && body.error) || "归档操作失败" });
            }
          })
          .catch(function () {
            setNotice({ ok: false, text: "归档操作失败：无法连接到宿主" });
          });
      }

      function toggleArchiveView() {
        setShowArchived(!showArchived);
        setFolderFilter("all");
        clearSelection();
        setLightbox(null);
      }

      function openLightbox(asset) {
        if (asset === null || asset === undefined || asset.kind === "video") return;
        setLightbox(asset.id);
        setZoom(1);
        setNatural(null);
      }

      function applyAssetAsImage(asset) {
        setImg(function (current) {
          if (current.refs.length >= MAX_IMAGE_REFS) return current;
          return Object.assign({}, current, { mode: "i2i", refs: current.refs.concat([assetToRef(asset)]) });
        });
        setTab("image");
        setNotice({ ok: true, text: "已把这张图设为参考图，可以直接写「图生图」提示词了" });
      }

      function makeVideoFromAsset(asset) {
        setVid(function (current) {
          return Object.assign({}, current, { mode: "i2v", firstFrame: assetToRef(asset) });
        });
        setTab("video");
        setNotice({ ok: true, text: "已把这张图设为首帧，可以写「图生视频」提示词了" });
      }

      function applyAssetAsVideo(asset) {
        setVid(function (current) {
          return Object.assign({}, current, { mode: "v2v", video: assetToRef(asset) });
        });
        setTab("video");
        setNotice({ ok: true, text: "已把这段视频设为参考视频" });
      }

      function switchImageMode(mode) {
        setImg(function (current) {
          var valid = modelIdIn(modelsForCap(remoteModels, mode), current.model);
          return Object.assign({}, current, { mode: mode, model: valid ? current.model : "" });
        });
      }

      function switchVideoMode(mode) {
        setVid(function (current) {
          var valid = modelIdIn(modelsForCap(remoteModels, mode), current.model);
          return Object.assign({}, current, { mode: mode, model: valid ? current.model : "" });
        });
      }

      function openTaskDetail(task) {
        if (task) setDetail({ kind: "task", id: task.id });
      }

      function openAssetDetail(asset) {
        if (asset) setDetail({ kind: "asset", id: asset.id });
      }

      function closeDetail() {
        setDetail(null);
      }

      function reuseTask(task) {
        if (task === null || task === undefined) return;
        var params = task.params || {};
        setVid(function (current) {
          return Object.assign({}, current, {
            mode: task.mode || current.mode,
            prompt: task.prompt || "",
            model: task.model || "",
            resolution: params.resolution || "",
            ratio: params.ratio || "",
            duration: params.duration || "",
          });
        });
        setDetail(null);
        setTab("video");
        setNotice({ ok: true, text: "已把这条任务的提示词和参数填回「生视频」表单，可以改完再生成" });
      }

      function reuseAssetPrompt(asset) {
        if (asset === null || asset === undefined) return;
        if (asset.kind === "video") {
          setVid(function (current) {
            return Object.assign({}, current, {
              prompt: asset.prompt || "",
              model: asset.model || current.model,
              resolution: asset.resolution || current.resolution,
              ratio: asset.ratio || current.ratio,
              duration: asset.duration || current.duration,
            });
          });
          setTab("video");
        } else {
          setImg(function (current) {
            return Object.assign({}, current, {
              prompt: asset.prompt || "",
              model: asset.model || current.model,
              size: asset.size || current.size,
            });
          });
          setTab("image");
        }
        setDetail(null);
        setNotice({ ok: true, text: "已把这条素材的提示词和参数填回表单，可以改完再生成" });
      }

      function editLastImage() {
        if (lastImage === null || lastImage === undefined || !lastImage.asset) return;
        var asset = lastImage.asset;
        setImg(function (current) {
          var exists = false;
          for (var i = 0; i < current.refs.length; i += 1) {
            if (current.refs[i] && current.refs[i].assetId === asset.id) exists = true;
          }
          return Object.assign({}, current, {
            mode: "i2i",
            prompt: lastImage.prompt || current.prompt,
            refs: exists || current.refs.length >= MAX_IMAGE_REFS ? current.refs : current.refs.concat([assetToRef(asset)]),
          });
        });
        setNotice({ ok: true, text: "已把这张图设为参考图，提示词也填回输入框了；改一改再点「生成图片」" });
      }

      var activeTasks = tasks.filter(function (task) {
        return task && isTaskActive(task.status);
      });
      var imageCount = 0;
      var videoCount = 0;
      var archivedCount = 0;
      assets.forEach(function (asset) {
        if (!asset) return;
        if (asset.archived === true) archivedCount += 1;
        else if (asset.kind === "video") videoCount += 1;
        else imageCount += 1;
      });
      var activeAssets = assets.filter(function (asset) {
        return asset && (showArchived ? asset.archived === true : asset.archived !== true);
      });
      var kindAssets =
        filter === "all"
          ? activeAssets
          : activeAssets.filter(function (asset) {
              return asset && asset.kind === filter;
            });
      var filteredAssets =
        folderFilter === "all"
          ? kindAssets
          : folderFilter === "none"
            ? kindAssets.filter(function (asset) { return asset && !asset.folderId; })
            : kindAssets.filter(function (asset) { return asset && asset.folderId === folderFilter; });
      var visibleAssets = filteredAssets.filter(function (asset) { return assetMatchesQuery(asset, query); });
      var selectedVisible = visibleAssets.filter(function (asset) { return selectedIds.indexOf(asset.id) !== -1; });
      var allVisibleSelected = visibleAssets.length > 0 && selectedVisible.length === visibleAssets.length;
      var folderCounts = {};
      activeAssets.forEach(function (asset) {
        if (!asset) return;
        var folderKey = asset.folderId || "";
        folderCounts[folderKey] = (folderCounts[folderKey] || 0) + 1;
      });
      var selectedFolder = null;
      folders.forEach(function (folder) {
        if (folder.id === folderFilter) selectedFolder = folder;
      });

      React.useEffect(function () {
        if (tab !== "library") return undefined;
        function onLibraryKey(event) {
          if (lightbox || detail || picker || settingsOpen || confirmDialog) return;
          var target = event.target;
          var tag = target && target.tagName ? String(target.tagName).toLowerCase() : "";
          var typing = tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable === true);
          if (typing) {
            if (event.key === "Escape" && target === searchInputRef.current) {
              setQuery("");
              target.blur();
            }
            return;
          }
          if (event.key === "/") {
            event.preventDefault();
            if (searchInputRef.current) searchInputRef.current.focus();
            return;
          }
          var mod = event.ctrlKey || event.metaKey;
          if (mod && (event.key === "a" || event.key === "A")) {
            event.preventDefault();
            selectAllVisible();
            return;
          }
          if (event.key === "Escape") {
            if (selectedVisible.length > 0) clearSelection();
            else if (query) setQuery("");
            return;
          }
          if (event.key === "Delete" && selectedVisible.length > 0) {
            event.preventDefault();
            bulkDeleteSelected();
          }
        }
        window.addEventListener("keydown", onLibraryKey);
        return function () {
          window.removeEventListener("keydown", onLibraryKey);
        };
      }, [tab, query, selectedIds, assets, folders, lightbox, detail, picker, settingsOpen, confirmDialog, showArchived, filter, folderFilter, bulkBusy]);

      function tabButton(id, text, count, tone) {
        return React.createElement(
          "button",
          {
            type: "button",
            className: "dmg-wb-tab",
            "data-on": tab === id ? "1" : "0",
            onClick: function () {
              setTab(id);
              clearSelection();
              if (id === "trash") reloadRecycle();
              if (id === "library") reloadAssets();
            },
          },
          React.createElement("span", { className: "dmg-wb-tab-label" }, text),
          typeof count === "number" && count > 0
            ? React.createElement("span", { className: "dmg-wb-tab-count", "data-tone": tone || "default" }, String(count))
            : null,
        );
      }

      function field(label, control) {
        return React.createElement(
          "label",
          { className: "dmg-field" },
          React.createElement("span", null, label),
          control,
        );
      }

      function slotBox(label, ref, target, kind, onClear) {
        return React.createElement(
          "div",
          { className: "dmg-slot", key: target },
          React.createElement("span", { className: "dmg-slot-label" }, label),
          ref
            ? refChipEl(ref, onClear)
            : React.createElement(
                "div",
                { className: "dmg-slot-empty" },
                React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { pickFile(target, kind); } }, "上传"),
                React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { setPicker({ kind: kind, target: target }); } }, "从素材库选"),
              ),
        );
      }

      var header = React.createElement(
        "header",
        { className: "dmg-wb-head" },
        React.createElement(
          "div",
          { className: "dmg-wb-brand" },
          React.createElement("div", { className: "dmg-brand-mark", "aria-hidden": "true" }, "M"),
          React.createElement(
            "div",
            null,
            React.createElement("div", { className: "dmg-eyebrow" }, "MEDIA WORKBENCH"),
            React.createElement("h1", { className: "dmg-wb-title" }, "媒体工作台"),
            React.createElement("p", { className: "dmg-wb-sub" }, "生成、整理、复用图片与视频素材 · 文生图 / 图生图 / 文生视频 / 图生视频 / 视频生视频"),
          ),
        ),
        React.createElement(
          "div",
          { className: "dmg-wb-dirbox" },
          React.createElement(
            "div",
            { className: "dmg-dir-text" },
            React.createElement("span", { className: "dmg-dir-label" }, "输出目录"),
            React.createElement(
              "div",
              { className: "dmg-wb-dir", title: dirs !== null && dirs !== undefined ? dirs.outputDir || "" : "" },
              dirs !== null && dirs !== undefined ? dirs.outputDir || "" : "…",
            ),
          ),
          React.createElement(
            "div",
            { className: "dmg-dir-actions" },
            React.createElement("button", { type: "button", className: "dmg-btn small dmg-dir-open", onClick: function () { revealTarget({ dir: true }); } }, "打开目录"),
            React.createElement(
              "button",
              {
                type: "button",
                className: "dmg-icon-btn dmg-dir-settings",
                title: "输出目录设置",
                "aria-label": "打开输出目录设置",
                onClick: openSettings,
              },
              React.createElement(WorkbenchActionIcon, { kind: "settings", size: 16 }),
            ),
          ),
        ),
      );

      var activeLibraryCount = assets.length - archivedCount;
      var tabs = React.createElement(
        "nav",
        { className: "dmg-wb-tabs", "aria-label": "媒体工作台分区" },
        tabButton("image", "生图"),
        tabButton("video", "生视频", activeTasks.length, "live"),
        tabButton("library", "素材库", activeLibraryCount),
        tabButton("trash", "回收站", recycle.counts.total, "trash"),
      );

      var noticeEl =
        notice === null || notice === undefined
          ? null
          : React.createElement("div", { className: "dmg-notice " + (notice.ok ? "ok" : "err") }, notice.text);

      /* ---------- image panel ---------- */
      var imgModeChips = [["t2i", "文生图"], ["i2i", "图生图"]].map(function (pair) {
        return React.createElement(
          "button",
          {
            key: pair[0],
            type: "button",
            className: "dmg-chip",
            "data-on": img.mode === pair[0] ? "1" : "0",
            onClick: function () { switchImageMode(pair[0]); },
          },
          pair[1],
        );
      });

      var imgCap = img.mode === "i2i" ? "i2i" : "t2i";
      var imgModelList = modelsForCap(remoteModels, imgCap);
      var imgModelControl =
        imgModelList.length > 0
          ? React.createElement(
              "select",
              {
                className: "dmg-select",
                value: modelIdIn(imgModelList, img.model) ? img.model : "",
                onChange: function (event) { setImg(Object.assign({}, img, { model: event.target.value })); },
              },
              React.createElement(
                "option",
                { value: "" },
                "默认：" + ((config !== null && config !== undefined && config.model) || "服务商默认"),
              ),
              imgModelList.map(function (model) {
                return React.createElement("option", { key: model.id, value: model.id }, model.id);
              }),
            )
          : React.createElement("input", {
              className: "dmg-input",
              placeholder: (config !== null && config !== undefined && config.model) || "doubao-seedream-5.5",
              value: img.model,
              onChange: function (event) { setImg(Object.assign({}, img, { model: event.target.value })); },
            });

      var imagePendingEl =
        pendingKind === "image"
          ? React.createElement(
              "div",
              { className: "dmg-result", "data-kind": "image-pending" },
              React.createElement(
                "div",
                { className: "dmg-result-head" },
                React.createElement("span", { className: "dmg-status-chip", "data-state": "running" }, "生成中"),
                React.createElement("span", { className: "dmg-result-title" }, img.mode === "i2i" ? "正在图生图…" : "正在生成图片…"),
              ),
              React.createElement("div", { className: "dmg-progress" }, React.createElement("i", null)),
              React.createElement("div", { className: "dmg-result-prompt" }, img.prompt || ""),
              React.createElement("span", { className: "dmg-muted" }, "通常几秒到半分钟；完成后结果会显示在这里，可直接继续修改。"),
            )
          : null;

      var imageResultEl = null;
      if (lastImage !== null && lastImage !== undefined && lastImage.asset) {
        var liAsset = lastImage.asset;
        var liMeta = [];
        if (liAsset.mode) liMeta.push(mediaModeText(liAsset.mode));
        if (liAsset.model) liMeta.push(liAsset.model);
        if (liAsset.size) liMeta.push(liAsset.size);
        if (liAsset.cost) liMeta.push("约 ¥" + Number(liAsset.cost).toFixed(2));
        imageResultEl = React.createElement(
          "div",
          { className: "dmg-result", "data-kind": "image" },
          React.createElement(
            "div",
            { className: "dmg-result-head" },
            React.createElement("span", { className: "dmg-status-chip", "data-state": "succeeded" }, "已完成"),
            React.createElement("span", { className: "dmg-result-title" }, "生成结果"),
            liMeta.length > 0 ? React.createElement("span", { className: "dmg-muted" }, liMeta.join(" · ")) : null,
          ),
          React.createElement(
            "div",
            { className: "dmg-result-media" },
            React.createElement("img", {
              src: liAsset.url,
              alt: liAsset.prompt || "生成结果",
              style: { cursor: "zoom-in" },
              onClick: function () { openLightbox(liAsset); },
            }),
          ),
          React.createElement("div", { className: "dmg-result-prompt" }, liAsset.prompt || lastImage.prompt || ""),
          React.createElement(
            "div",
            { className: "dmg-result-actions" },
            React.createElement("button", { type: "button", className: "dmg-btn primary", onClick: editLastImage }, "继续修改这张图"),
            React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { makeVideoFromAsset(liAsset); } }, "做成视频"),
            React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { openAssetDetail(liAsset); } }, "查看详情"),
            React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { revealTarget({ id: liAsset.id }); } }, "打开位置"),
          ),
        );
      }

      var imagePanel = React.createElement(
        "section",
        { className: "dmg-panel" },
        React.createElement("div", { className: "dmg-modes" }, imgModeChips),
        img.mode === "i2i"
          ? React.createElement(
              "div",
              { className: "dmg-refs" },
              img.refs.length === 0
                ? React.createElement("span", { className: "dmg-muted" }, "还没有参考图：上传一张，或从素材库里选（最多 " + MAX_IMAGE_REFS + " 张）")
                : img.refs.map(function (ref) {
                    return refChipEl(ref, function () {
                      setImg(function (current) {
                        return Object.assign({}, current, {
                          refs: current.refs.filter(function (item) { return item.key !== ref.key; }),
                        });
                      });
                    });
                  }),
              React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { pickFile("imgRef", "image"); } }, "上传参考图"),
              React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { setPicker({ kind: "image", target: "imgRef" }); } }, "从素材库选"),
            )
          : null,
        React.createElement("textarea", {
          className: "dmg-textarea",
          rows: 3,
          value: img.prompt,
          placeholder: img.mode === "i2i" ? "想怎么改这张图？例如「把背景换成海边，人物不变」…" : "描述你要的画面：主体、场景、风格、构图、光线…",
          onChange: function (event) { setImg(Object.assign({}, img, { prompt: event.target.value })); },
        }),
        React.createElement(
          "div",
          { className: "dmg-row" },
          field(
            "尺寸",
            React.createElement("input", {
              className: "dmg-input",
              list: "dmg-size-list",
              placeholder: config !== null && config !== undefined && config.size ? config.size : "1024x1024",
              value: img.size,
              onChange: function (event) { setImg(Object.assign({}, img, { size: event.target.value })); },
            }),
          ),
          field("模型", imgModelControl),
          React.createElement(
            "datalist",
            { id: "dmg-size-list" },
            ["1024x1024", "1024x1536", "1536x1024", "2048x2048", "2K", "4K"].map(function (size) {
              return React.createElement("option", { key: size, value: size });
            }),
          ),
          React.createElement(
            "button",
            { type: "button", className: "dmg-btn primary", disabled: submitting, onClick: submitImage },
            submitting ? "生成中…" : "生成图片",
          ),
        ),
        remoteModelsError !== ""
          ? React.createElement("span", { className: "dmg-muted" }, "模型列表获取失败：" + remoteModelsError + "，可以手填模型名")
          : null,
        imagePendingEl,
        imageResultEl,
      );

      /* ---------- video panel ---------- */
      var vidModeChips = [["t2v", "文生视频"], ["i2v", "图生视频"], ["v2v", "视频生视频"]].map(function (pair) {
        return React.createElement(
          "button",
          {
            key: pair[0],
            type: "button",
            className: "dmg-chip",
            "data-on": vid.mode === pair[0] ? "1" : "0",
            onClick: function () { switchVideoMode(pair[0]); },
          },
          pair[1],
        );
      });

      var vidCap = vid.mode === "v2v" ? "v2v" : vid.mode === "i2v" ? "i2v" : "t2v";
      var vidModelList = modelsForCap(remoteModels, vidCap);
      var vidModelControl =
        vidModelList.length > 0
          ? React.createElement(
              "select",
              {
                className: "dmg-select",
                value: modelIdIn(vidModelList, vid.model) ? vid.model : "",
                onChange: function (event) { setVid(Object.assign({}, vid, { model: event.target.value })); },
              },
              React.createElement(
                "option",
                { value: "" },
                "默认：" + ((config !== null && config !== undefined && config.videoModel) || "服务商默认"),
              ),
              vidModelList.map(function (model) {
                return React.createElement("option", { key: model.id, value: model.id }, model.id);
              }),
            )
          : React.createElement("input", {
              className: "dmg-input",
              placeholder: config !== null && config !== undefined && config.videoModel ? config.videoModel : "doubao-seedance-2.0-fast",
              value: vid.model,
              onChange: function (event) { setVid(Object.assign({}, vid, { model: event.target.value })); },
            });

      var durationPresets = [5, 8, 10, 15, 30].map(function (seconds) {
        return React.createElement(
          "button",
          {
            key: seconds,
            type: "button",
            className: "dmg-chip",
            "data-on": String(durationFromInput(vid.duration, (config && config.videoDuration) || 5)) === String(seconds) ? "1" : "0",
            onClick: function () { setVid(Object.assign({}, vid, { duration: String(seconds) })); },
          },
          seconds + "s",
        );
      });

      var lastVideoTask = null;
      if (lastVideo !== null && lastVideo !== undefined && lastVideo.taskId) {
        for (var lvi = 0; lvi < tasks.length; lvi += 1) {
          if (tasks[lvi] && tasks[lvi].id === lastVideo.taskId) lastVideoTask = tasks[lvi];
        }
      }
      var lastVideoEl = null;
      if (lastVideoTask !== null) {
        var lvParams = lastVideoTask.params || {};
        var lvMeta = [];
        if (lastVideoTask.model) lvMeta.push(lastVideoTask.model);
        if (lvParams.resolution) lvMeta.push(lvParams.resolution);
        if (lvParams.duration) lvMeta.push(lvParams.duration + "s");
        if (lvParams.ratio) lvMeta.push(lvParams.ratio);
        var lvAsset = null;
        if (lastVideoTask.assetId) {
          for (var lvj = 0; lvj < assets.length; lvj += 1) {
            if (assets[lvj] && assets[lvj].id === lastVideoTask.assetId) lvAsset = assets[lvj];
          }
        }
        lastVideoEl = React.createElement(
          "div",
          { className: "dmg-result", "data-kind": "video" },
          React.createElement(
            "div",
            { className: "dmg-result-head" },
            React.createElement("span", { className: "dmg-status-chip", "data-state": lastVideoTask.status }, mediaStatusText(lastVideoTask.status)),
            React.createElement("span", { className: "dmg-result-title" }, "最近提交的视频"),
            lvMeta.length > 0 ? React.createElement("span", { className: "dmg-muted" }, lvMeta.join(" · ")) : null,
          ),
          lvAsset !== null
            ? React.createElement(
                "div",
                { className: "dmg-result-media" },
                React.createElement("video", {
                  src: lvAsset.url,
                  controls: true,
                  playsInline: true,
                  preload: "metadata",
                  style: { maxWidth: "100%", borderRadius: "10px" },
                }),
              )
            : null,
          React.createElement("div", { className: "dmg-result-prompt" }, lastVideoTask.prompt || lastVideo.prompt || ""),
          lastVideoTask.error ? React.createElement("div", { className: "dmg-task-error" }, String(lastVideoTask.error)) : null,
          React.createElement(
            "div",
            { className: "dmg-result-actions" },
            React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { openTaskDetail(lastVideoTask); } }, "查看详情"),
            isTaskActive(lastVideoTask.status) && !lastVideoTask.cancelUnsupported
              ? React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { cancelTask(lastVideoTask); } }, "取消")
              : null,
            isTaskActive(lastVideoTask.status) && lastVideoTask.cancelUnsupported
              ? React.createElement("span", { className: "dmg-muted" }, "该模型不支持取消")
              : null,
          ),
        );
      }

      var videoPendingEl =
        pendingKind === "video"
          ? React.createElement(
              "div",
              { className: "dmg-result", "data-kind": "video-pending" },
              React.createElement(
                "div",
                { className: "dmg-result-head" },
                React.createElement("span", { className: "dmg-status-chip", "data-state": "running" }, "提交中"),
                React.createElement("span", { className: "dmg-result-title" }, "正在提交视频任务…"),
              ),
              React.createElement("div", { className: "dmg-progress" }, React.createElement("i", null)),
            )
          : null;

      var vidRefs = React.createElement(
        "div",
        { className: "dmg-refs" },
        vid.refImages.map(function (ref) {
          return refChipEl(ref, function () {
            setVid(function (current) {
              return Object.assign({}, current, {
                refImages: current.refImages.filter(function (item) { return item.key !== ref.key; }),
              });
            });
          });
        }),
        React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { pickFile("vidRefs", "image"); } }, "上传参考图"),
        React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { setPicker({ kind: "image", target: "vidRefs" }); } }, "从素材库选参考图"),
      );

      var videoPanel = React.createElement(
        "section",
        { className: "dmg-panel" },
        React.createElement("div", { className: "dmg-modes" }, vidModeChips),
        vid.mode === "i2v"
          ? React.createElement(
              "div",
              { className: "dmg-slots" },
              slotBox("首帧（建议）", vid.firstFrame, "vidFirst", "image", function () {
                setVid(Object.assign({}, vid, { firstFrame: null }));
              }),
              slotBox("尾帧（可选）", vid.lastFrame, "vidLast", "image", function () {
                setVid(Object.assign({}, vid, { lastFrame: null }));
              }),
            )
          : null,
        vid.mode === "v2v"
          ? React.createElement(
              "div",
              { className: "dmg-slots" },
              slotBox("参考视频（必填）", vid.video, "vidVideo", "video", function () {
                setVid(Object.assign({}, vid, { video: null }));
              }),
            )
          : null,
        vid.mode !== "t2v"
          ? React.createElement(
              "div",
              { className: "dmg-modes" },
              React.createElement("span", { className: "dmg-muted" }, "参考图（可选，最多 " + MAX_VIDEO_REFS + " 张）："),
              vidRefs,
            )
          : null,
        React.createElement("textarea", {
          className: "dmg-textarea",
          rows: 3,
          value: vid.prompt,
          placeholder:
            vid.mode === "v2v"
              ? "描述你希望这段视频怎么变：例如「保留人物动作，把场景换成雪地」…"
              : vid.mode === "i2v"
                ? "描述画面接下来怎么动：例如「镜头缓缓推近，风吹动头发」…"
                : "描述你想看的视频：主体、动作、镜头、氛围…",
          onChange: function (event) { setVid(Object.assign({}, vid, { prompt: event.target.value })); },
        }),
        React.createElement(
          "div",
          { className: "dmg-row" },
          field("模型", vidModelControl),
          field(
            "分辨率",
            React.createElement(
              "select",
              {
                className: "dmg-select",
                value: String(vid.resolution || (config && config.videoResolution) || "720p"),
                onChange: function (event) { setVid(Object.assign({}, vid, { resolution: event.target.value })); },
              },
              React.createElement("option", { value: "480p" }, "480p"),
              React.createElement("option", { value: "720p" }, "720p"),
              React.createElement("option", { value: "1080p" }, "1080p"),
            ),
          ),
          field(
            "比例",
            React.createElement(
              "select",
              {
                className: "dmg-select",
                value: String(vid.ratio || (config && config.videoRatio) || "16:9"),
                onChange: function (event) { setVid(Object.assign({}, vid, { ratio: event.target.value })); },
              },
              ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"].map(function (ratio) {
                return React.createElement("option", { key: ratio, value: ratio }, ratio);
              }),
            ),
          ),
          field(
            "时长（秒）",
            React.createElement("input", {
              className: "dmg-input",
              type: "number",
              min: "1",
              max: "60",
              value: vid.duration === "" ? String((config && config.videoDuration) || 5) : String(vid.duration),
              onChange: function (event) { setVid(Object.assign({}, vid, { duration: event.target.value })); },
            }),
          ),
          React.createElement(
            "button",
            { type: "button", className: "dmg-btn primary", disabled: submitting, onClick: submitVideo },
            submitting ? "提交中…" : "生成视频",
          ),
        ),
        React.createElement(
          "div",
          { className: "dmg-duration-presets" },
          React.createElement("span", { className: "dmg-muted" }, "常用时长："),
          durationPresets,
          React.createElement("span", { className: "dmg-muted" }, "也可以直接填 1–60 的秒数；模型支持的上限不同，超了会被服务商拒绝。"),
        ),
        remoteModelsError !== ""
          ? React.createElement("span", { className: "dmg-muted" }, "模型列表获取失败：" + remoteModelsError + "，可以手填模型名")
          : null,
        videoPendingEl,
        lastVideoEl,
        React.createElement("span", { className: "dmg-muted" }, "视频生成通常需要 1–5 分钟，提交后可以切到别的页面，任务会在后台继续，完成后自动入库。费用以服务商账单为准。"),
      );

      var tasksBlock =
        tasks.length === 0
          ? null
          : React.createElement(
              "section",
              { className: "dmg-tasks" },
              React.createElement(
                "div",
                { className: "dmg-tasks-head" },
                React.createElement("div", null, React.createElement("div", { className: "dmg-section-title" }, "视频任务"), React.createElement("div", { className: "dmg-tasks-sub" }, "任务记录与成片分开管理，删除记录不会删除已生成的素材")),
                React.createElement("span", { className: "dmg-tasks-count" }, String(tasks.length)),
              ),
              tasks.slice(0, 12).map(function (task) {
                var active = task && isTaskActive(task.status);
                var canCancel = active && !task.cancelUnsupported;
                var params = task.params || {};
                var metaParts = [];
                if (task.model) metaParts.push(task.model);
                if (params.resolution) metaParts.push(params.resolution);
                if (params.duration) metaParts.push(params.duration + "s");
                if (params.ratio) metaParts.push(params.ratio);
                return React.createElement(
                  "div",
                  { key: task.id, className: "dmg-task", "data-state": task.status },
                  React.createElement(
                    "div",
                    { className: "dmg-task-main" },
                    React.createElement(
                      "div",
                      { className: "dmg-task-line" },
                      React.createElement("span", { className: "dmg-status-chip", "data-state": task.status }, mediaStatusText(task.status)),
                      React.createElement("span", { className: "dmg-task-mode" }, mediaModeText(task.mode)),
                      metaParts.length > 0 ? React.createElement("span", { className: "dmg-task-meta" }, metaParts.join(" · ")) : null,
                    ),
                    React.createElement("div", { className: "dmg-task-prompt" }, task.prompt || "（无提示词）"),
                    task.error ? React.createElement("div", { className: "dmg-task-error" }, String(task.error)) : null,
                    task.lastError && !task.error ? React.createElement("div", { className: "dmg-task-error" }, String(task.lastError)) : null,
                  ),
                  React.createElement(
                    "div",
                    { className: "dmg-task-actions" },
                    React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { openTaskDetail(task); } }, "查看详情"),
                    canCancel
                      ? React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { cancelTask(task); } }, "取消")
                      : null,
                    active && task.cancelUnsupported
                      ? React.createElement("span", { className: "dmg-muted" }, "该模型不支持取消")
                      : null,
                    React.createElement(
                      "button",
                      {
                        type: "button",
                        className: "dmg-btn ghost danger-text",
                        disabled: recycleBusy === "task:" + task.id,
                        onClick: function () { deleteTask(task); },
                      },
                      "删除",
                    ),
                  ),
                );
              }),
            );

      /* ---------- library panel ---------- */
      var activeImageCount = activeAssets.filter(function (asset) { return asset.kind !== "video"; }).length;
      var activeVideoCount = activeAssets.length - activeImageCount;
      var filterChips = [
        ["all", "全部", activeAssets.length],
        ["image", "图片", activeImageCount],
        ["video", "视频", activeVideoCount],
      ].map(function (pair) {
        return React.createElement(
          "button",
          {
            key: pair[0],
            type: "button",
            className: "dmg-chip dmg-kind-chip",
            "data-on": filter === pair[0] ? "1" : "0",
            onClick: function () { setFilter(pair[0]); clearSelection(); },
          },
          pair[1],
          React.createElement("span", { className: "dmg-chip-count" }, String(pair[2])),
        );
      });

      function folderItem(key, name, count) {
        return React.createElement(
          "button",
          {
            key: key,
            type: "button",
            className: "dmg-folder-item",
            "data-on": folderFilter === key ? "1" : "0",
            onClick: function () { setFolderFilter(key); clearSelection(); },
          },
          React.createElement("span", { className: "dmg-folder-name", title: name }, name),
          React.createElement("span", { className: "dmg-folder-count" }, String(count)),
        );
      }

      var folderItems = [
        folderItem("all", "全部素材", activeAssets.length),
        folderItem("none", "未分类", folderCounts[""] || 0),
      ].concat(
        folders.map(function (folder) {
          return folderItem(folder.id, folder.name, folderCounts[folder.id] || 0);
        }),
      );

      var folderCreate = React.createElement(
        "div",
        { className: "dmg-folder-create" },
        React.createElement("div", { className: "dmg-side-label" }, "新建文件夹"),
        React.createElement(
          "div",
          { className: "dmg-folder-create-row" },
          React.createElement("input", {
            className: "dmg-folder-input dmg-side-input",
            value: folderName,
            placeholder: "文件夹名称",
            "aria-label": "新文件夹名称",
            onChange: function (event) { setFolderName(event.target.value); },
            onKeyDown: function (event) { if (event.key === "Enter") createFolder(); },
          }),
          React.createElement("button", { type: "button", className: "dmg-btn small", onClick: createFolder }, "添加"),
        ),
      );

      var folderManage =
        selectedFolder === null
          ? null
          : React.createElement(
              "div",
              { className: "dmg-folder-manage" },
              React.createElement("div", { className: "dmg-side-label" }, "当前文件夹"),
              editingFolder !== null && editingFolder !== undefined
                ? React.createElement(
                    "div",
                    { className: "dmg-folder-edit" },
                    React.createElement("input", {
                      className: "dmg-folder-input dmg-side-input",
                      value: editingName,
                      placeholder: "文件夹名称",
                      "aria-label": "重命名文件夹",
                      autoFocus: true,
                      onChange: function (event) { setEditingName(event.target.value); },
                      onKeyDown: function (event) {
                        if (event.key === "Enter") commitRenameFolder();
                        if (event.key === "Escape") { setEditingFolder(null); setEditingName(""); }
                      },
                    }),
                    React.createElement(
                      "button",
                      {
                        type: "button",
                        className: "dmg-icon-btn dmg-icon-confirm",
                        title: "保存重命名",
                        "aria-label": "保存重命名",
                        onClick: commitRenameFolder,
                      },
                      React.createElement(WorkbenchActionIcon, { kind: "check", size: 14 }),
                    ),
                    React.createElement(
                      "button",
                      {
                        type: "button",
                        className: "dmg-icon-btn",
                        title: "取消重命名",
                        "aria-label": "取消重命名",
                        onClick: function () { setEditingFolder(null); setEditingName(""); },
                      },
                      React.createElement(WorkbenchActionIcon, { kind: "close", size: 14 }),
                    ),
                  )
                : React.createElement(
                    "div",
                    { className: "dmg-folder-current-row" },
                    React.createElement("span", { className: "dmg-folder-current-dot", "aria-hidden": "true" }),
                    React.createElement("div", { className: "dmg-folder-current", title: selectedFolder.name }, selectedFolder.name),
                    React.createElement(
                      "div",
                      { className: "dmg-folder-manage-actions" },
                      React.createElement(
                        "button",
                        {
                          type: "button",
                          className: "dmg-folder-action",
                          title: "重命名文件夹",
                          "aria-label": "重命名文件夹「" + selectedFolder.name + "」",
                          onClick: function () { setEditingFolder(selectedFolder.id); setEditingName(selectedFolder.name); },
                        },
                        React.createElement(WorkbenchActionIcon, { kind: "edit", size: 14 }),
                      ),
                      React.createElement(
                        "button",
                        {
                          type: "button",
                          className: "dmg-folder-action danger",
                          title: "删除文件夹",
                          "aria-label": "删除文件夹「" + selectedFolder.name + "」",
                          onClick: function () { deleteFolder(selectedFolder); },
                        },
                        React.createElement(WorkbenchActionIcon, { kind: "trash", size: 14 }),
                      ),
                    ),
                  ),
            );

      var folderSidebar = React.createElement(
        "aside",
        { className: "dmg-lib-side" },
        React.createElement(
          "div",
          { className: "dmg-side-head" },
          React.createElement("span", { className: "dmg-side-title" }, "文件夹"),
          React.createElement("span", { className: "dmg-side-note" }, "整理素材"),
        ),
        React.createElement("div", { className: "dmg-folder-list" }, folderItems),
        folderCreate,
        folderManage,
      );

      var libraryTitle = showArchived ? "归档箱" : selectedFolder !== null ? selectedFolder.name : "全部素材";
      var librarySubtitle = showArchived
        ? "归档的素材仍在素材库中，只是从默认视图中收起；可随时移出归档，也可以删除到回收站。"
        : selectedFolder !== null
          ? "当前文件夹中的素材。归档与删除会分别进入归档箱和回收站，原文件夹信息会保留。"
          : "所有未归档的素材。按类型或文件夹筛选，快速找到下一次生成的参考。";
      var hasQuery = query.trim() !== "";
      var emptyTitle = hasQuery
        ? "没有找到匹配的素材"
        : showArchived
          ? "归档箱里还没有素材"
          : assets.length === 0
            ? "素材库还是空的"
            : "这个筛选下还没有素材";
      var emptyText = hasQuery
        ? "没有找到包含「" + query.trim() + "」的素材。换个关键词，或清除搜索与筛选后再看看。"
        : showArchived
          ? "在素材卡片的「更多」菜单里选择「归档」，素材就会收进这里。"
          : assets.length === 0
            ? "去「生图」或「生视频」生成第一件作品，也可以把已有素材当作下一次的参考。"
            : "可以换一个文件夹或类型看看。";
      var emptyAction = hasQuery
        ? React.createElement(
            "button",
            {
              type: "button",
              className: "dmg-btn small",
              onClick: function () { setQuery(""); setFilter("all"); setFolderFilter("all"); },
            },
            "清除搜索与筛选",
          )
        : showArchived
          ? React.createElement("button", { type: "button", className: "dmg-btn small", onClick: toggleArchiveView }, "去素材库")
          : assets.length === 0
            ? React.createElement(
                React.Fragment,
                null,
                React.createElement("button", { type: "button", className: "dmg-btn small primary", onClick: function () { setTab("image"); } }, "去生图"),
                React.createElement("button", { type: "button", className: "dmg-btn small", onClick: function () { setTab("video"); } }, "去生视频"),
              )
            : React.createElement(
                "button",
                {
                  type: "button",
                  className: "dmg-btn small",
                  onClick: function () { setFilter("all"); setFolderFilter("all"); },
                },
                "清除筛选",
              );

      var bulkBar =
        visibleAssets.length > 0
          ? React.createElement(
              "div",
              { className: "dmg-bulkbar" + (selectedVisible.length > 0 ? "" : " idle"), role: "region", "aria-label": "批量操作" },
              React.createElement(
                "div",
                { className: "dmg-bulkbar-info" },
                React.createElement("strong", null, selectedVisible.length > 0 ? "已选 " + selectedVisible.length + " 件" : "批量整理"),
                React.createElement(
                  "span",
                  { className: "dmg-bulkbar-hint" },
                  selectedVisible.length > 0
                    ? allVisibleSelected
                      ? "已全选当前结果"
                      : "Ctrl/⌘+A 全选 · Delete 移入回收站"
                    : "勾选卡片左上角，或点「全选当前」",
                ),
              ),
              React.createElement(
                "div",
                { className: "dmg-bulkbar-actions" },
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "dmg-btn small",
                    disabled: bulkBusy,
                    onClick: function () { if (allVisibleSelected) clearSelection(); else selectAllVisible(); },
                  },
                  allVisibleSelected ? "取消全选" : "全选当前",
                ),
                React.createElement(
                  "select",
                  {
                    className: "dmg-bulk-select",
                    value: "",
                    disabled: bulkBusy || selectedVisible.length === 0,
                    "aria-label": "批量移动到文件夹",
                    onChange: function (event) { bulkMoveSelected(event.target.value); },
                  },
                  React.createElement("option", { value: "", disabled: true }, "移动到…"),
                  React.createElement("option", { value: "__root__" }, "未分类"),
                  folders.map(function (folder) {
                    return React.createElement("option", { key: folder.id, value: folder.id }, folder.name);
                  }),
                ),
                React.createElement(
                  "button",
                  { type: "button", className: "dmg-btn small", disabled: bulkBusy || selectedVisible.length === 0, onClick: bulkArchiveSelected },
                  showArchived ? "移出归档" : "归档",
                ),
                React.createElement(
                  "button",
                  { type: "button", className: "dmg-btn small danger-ghost", disabled: bulkBusy || selectedVisible.length === 0, onClick: bulkDeleteSelected },
                  "移入回收站",
                ),
                React.createElement(
                  "button",
                  { type: "button", className: "dmg-btn small", disabled: bulkBusy || selectedVisible.length === 0, onClick: clearSelection },
                  "取消选择",
                ),
              ),
            )
          : null;

      var libraryPanel = React.createElement(
        "section",
        { className: "dmg-library" },
        folderSidebar,
        React.createElement(
          "div",
          { className: "dmg-library-main" },
          React.createElement(
            "div",
            { className: "dmg-lib-head" },
            React.createElement(
              "div",
              { className: "dmg-lib-title-wrap" },
              React.createElement("div", { className: "dmg-eyebrow" }, "LIBRARY"),
              React.createElement("h2", { className: "dmg-lib-title" }, libraryTitle, React.createElement("span", { className: "dmg-lib-total" }, String(activeAssets.length), " 件")),
              React.createElement("p", { className: "dmg-lib-desc" }, librarySubtitle),
            ),
            React.createElement(
              "div",
              { className: "dmg-lib-actions" },
              React.createElement(
                "div",
                { className: "dmg-lib-switch", role: "tablist", "aria-label": "素材与归档" },
                React.createElement(
                  "button",
                  {
                    type: "button",
                    role: "tab",
                    className: "dmg-seg",
                    "aria-selected": !showArchived,
                    "data-on": !showArchived ? "1" : "0",
                    onClick: function () { if (showArchived) toggleArchiveView(); },
                  },
                  "素材库",
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    role: "tab",
                    className: "dmg-seg",
                    "aria-selected": showArchived,
                    "data-on": showArchived ? "1" : "0",
                    onClick: function () { if (!showArchived) toggleArchiveView(); },
                  },
                  "归档箱",
                  React.createElement("span", { className: "dmg-seg-count" }, String(archivedCount)),
                ),
              ),
              React.createElement("button", { type: "button", className: "dmg-btn small", onClick: function () { reloadAssets(); } }, "刷新"),
            ),
          ),
          React.createElement(
            "div",
            { className: "dmg-lib-tools" },
            React.createElement("div", { className: "dmg-modes" }, filterChips),
            React.createElement(
              "div",
              { className: "dmg-lib-search" },
              React.createElement("span", { className: "dmg-lib-search-icon", "aria-hidden": "true" }, "⌕"),
              React.createElement("input", {
                ref: searchInputRef,
                type: "search",
                className: "dmg-lib-search-input",
                value: query,
                placeholder: "搜索提示词、模型或文件夹（ / 聚焦）",
                "aria-label": "搜索素材",
                onChange: function (event) { setQuery(event.target.value); },
              }),
              query
                ? React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "dmg-lib-search-clear",
                      "aria-label": "清除搜索",
                      onClick: function () { setQuery(""); if (searchInputRef.current) searchInputRef.current.focus(); },
                    },
                    "×",
                  )
                : null,
            ),
            React.createElement(
              "span",
              { className: "dmg-lib-result" },
              hasQuery ? "匹配 " + visibleAssets.length + " / " + filteredAssets.length + " 件" : "显示 " + visibleAssets.length + " 件",
            ),
          ),
          bulkBar,
          visibleAssets.length === 0
            ? React.createElement(
                "div",
                { className: "dmg-lib-empty" },
                React.createElement("div", { className: "dmg-lib-empty-art", "aria-hidden": "true" }, showArchived ? "▣" : "◇"),
                React.createElement("h3", null, emptyTitle),
                React.createElement("p", null, emptyText),
                React.createElement("div", { className: "dmg-lib-empty-actions" }, emptyAction),
              )
            : React.createElement(
                "div",
                { className: "dmg-grid" },
                visibleAssets.map(function (asset) {
                  return React.createElement(AssetCard, {
                    key: asset.id,
                    asset: asset,
                    folders: folders,
                    selected: selectedIds.indexOf(asset.id) !== -1,
                    onToggleSelect: toggleAssetSelected,
                    onUseImage: applyAssetAsImage,
                    onMakeVideo: makeVideoFromAsset,
                    onUseVideo: applyAssetAsVideo,
                    onPreview: openLightbox,
                    onDetail: openAssetDetail,
                    onMove: moveAsset,
                    onArchive: archiveAsset,
                    onReveal: function (target) { revealTarget({ id: target.id }); },
                    onDelete: deleteAsset,
                  });
                }),
              ),
        ),
      );

      var lightboxEl = null;
      if (lightbox !== null && lightbox !== undefined) {
        var lbAsset = null;
        for (var lbi = 0; lbi < assets.length; lbi += 1) {
          if (assets[lbi] && assets[lbi].id === lightbox) {
            lbAsset = assets[lbi];
            break;
          }
        }
        if (lbAsset !== null && lbAsset.kind !== "video") {
          var lbList = lightboxList();
          var lbIndex = -1;
          for (var lbj = 0; lbj < lbList.length; lbj += 1) {
            if (lbList[lbj].id === lightbox) {
              lbIndex = lbj;
              break;
            }
          }
          var lbStyle =
            zoom === 1 || natural === null
              ? { maxWidth: "100%", maxHeight: "100%", width: "auto", height: "auto" }
              : {
                  width: Math.round(natural.w * zoom) + "px",
                  height: Math.round(natural.h * zoom) + "px",
                  maxWidth: "none",
                  maxHeight: "none",
                };
          var lbMeta = [];
          if (lbAsset.model) lbMeta.push(lbAsset.model);
          if (lbAsset.size) lbMeta.push(lbAsset.size);
          if (lbAsset.width && lbAsset.height) lbMeta.push(lbAsset.width + "×" + lbAsset.height);
          lightboxEl = React.createElement(
            "div",
            {
              className: "dmg-lightbox",
              role: "dialog",
              "aria-modal": "true",
              onClick: function (event) {
                var t = event.target;
                if (t && t.closest && (t.closest(".dmg-lightbox-img") || t.closest(".dmg-lightbox-bar"))) return;
                setLightbox(null);
              },
            },
            React.createElement(
              "div",
              { className: "dmg-lightbox-bar" },
              React.createElement(
                "span",
                null,
                (lbIndex >= 0 ? lbIndex + 1 + " / " + lbList.length + " · " : "") + (lbMeta.length > 0 ? lbMeta.join(" · ") : "图片"),
              ),
              React.createElement(
                "div",
                { className: "dmg-lightbox-tools" },
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "dmg-lightbox-btn",
                    disabled: lbList.length < 2,
                    onClick: function () { stepLightbox(-1); },
                  },
                  "← 上一张",
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "dmg-lightbox-btn",
                    disabled: lbList.length < 2,
                    onClick: function () { stepLightbox(1); },
                  },
                  "下一张 →",
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "dmg-lightbox-btn",
                    disabled: zoom <= 1,
                    onClick: function () { setZoom(Math.max(1, zoom - 1)); },
                  },
                  "缩小",
                ),
                React.createElement("span", { style: { color: "rgba(255,255,255,.75)" } }, "缩放 " + zoom + "x"),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "dmg-lightbox-btn",
                    disabled: zoom >= 3,
                    onClick: function () { setZoom(Math.min(3, zoom + 1)); },
                  },
                  "放大",
                ),
                React.createElement("a", { className: "dmg-lightbox-btn", href: lbAsset.url, target: "_blank", rel: "noreferrer" }, "原图"),
                React.createElement(
                  "button",
                  { type: "button", className: "dmg-lightbox-btn", onClick: function () { revealTarget({ id: lbAsset.id }); } },
                  "打开位置",
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "dmg-lightbox-btn",
                    onClick: function () { archiveAsset(lbAsset, lbAsset.archived !== true); },
                  },
                  lbAsset.archived === true ? "移出归档" : "归档",
                ),
                React.createElement(
                  "button",
                  { type: "button", className: "dmg-lightbox-btn", onClick: function () { setLightbox(null); } },
                  "关闭 (Esc)",
                ),
              ),
            ),
            React.createElement(
              "div",
              { className: "dmg-lightbox-stage" },
              React.createElement("img", {
                className: "dmg-lightbox-img",
                src: lbAsset.url,
                alt: lbAsset.prompt || "图片",
                style: lbStyle,
                draggable: false,
                onLoad: function (event) {
                  var target = event.currentTarget || event.target;
                  if (target && target.naturalWidth > 0) setNatural({ w: target.naturalWidth, h: target.naturalHeight });
                },
                onClick: function () { setZoom(zoom === 1 ? 2 : 1); },
              }),
            ),
            React.createElement("div", { className: "dmg-lightbox-caption" }, lbAsset.prompt || lbAsset.name || ""),
          );
        }
      }

      var detailEl = null;
      if (detail !== null && detail !== undefined) {
        var dtTask = null;
        var dtAsset = null;
        var dtk = 0;
        if (detail.kind === "task") {
          for (dtk = 0; dtk < tasks.length; dtk += 1) {
            if (tasks[dtk] && tasks[dtk].id === detail.id) dtTask = tasks[dtk];
          }
        } else {
          for (dtk = 0; dtk < assets.length; dtk += 1) {
            if (assets[dtk] && assets[dtk].id === detail.id) dtAsset = assets[dtk];
          }
        }
        var dtRows = [];
        var dtTitle = "详情";
        var dtPrompt = "";
        var dtMedia = null;
        var dtActions = [];
        if (dtTask !== null) {
          var dtParams = dtTask.params || {};
          dtTitle = "视频任务详情";
          dtPrompt = dtTask.prompt || "";
          dtRows.push(["状态", mediaStatusText(dtTask.status) + "（" + String(dtTask.status || "") + "）"]);
          dtRows.push(["类型", mediaModeText(dtTask.mode)]);
          dtRows.push(["模型", dtTask.model || "—"]);
          if (dtParams.resolution) dtRows.push(["分辨率", String(dtParams.resolution)]);
          if (dtParams.ratio) dtRows.push(["比例", String(dtParams.ratio)]);
          if (dtParams.duration) dtRows.push(["时长", String(dtParams.duration) + " 秒"]);
          if (dtTask.provider) dtRows.push(["服务商", String(dtTask.provider)]);
          if (dtTask.createdAt) dtRows.push(["提交时间", shortTime(dtTask.createdAt)]);
          if (dtTask.finishedAt) dtRows.push(["完成时间", shortTime(dtTask.finishedAt)]);
          if (dtTask.refs && dtTask.refs.length > 0) dtRows.push(["参考素材", refsSummary(dtTask.refs)]);
          if (dtTask.error) dtRows.push(["错误", String(dtTask.error)]);
          else if (dtTask.lastError) dtRows.push(["最近错误", String(dtTask.lastError)]);
          if (dtTask.providerTaskId) dtRows.push(["任务 ID", String(dtTask.providerTaskId)]);
          dtActions.push(React.createElement("button", { type: "button", className: "dmg-btn primary", onClick: function () { reuseTask(dtTask); } }, "复用这条任务的参数"));
          if (dtTask.assetId) {
            dtActions.push(React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { openAssetDetail({ id: dtTask.assetId }); } }, "查看素材"));
          }
        } else if (dtAsset !== null) {
          dtTitle = dtAsset.kind === "video" ? "视频素材详情" : "图片素材详情";
          dtPrompt = dtAsset.prompt || "";
          dtRows.push(["类型", dtAsset.kind === "video" ? "视频" : "图片"]);
          if (dtAsset.mode) dtRows.push(["生成方式", mediaModeText(dtAsset.mode)]);
          if (dtAsset.model) dtRows.push(["模型", dtAsset.model]);
          if (dtAsset.provider) dtRows.push(["服务商", dtAsset.provider]);
          if (dtAsset.size) dtRows.push(["尺寸", dtAsset.size]);
          if (dtAsset.width && dtAsset.height) dtRows.push(["像素", dtAsset.width + " × " + dtAsset.height]);
          if (dtAsset.resolution) dtRows.push(["分辨率", dtAsset.resolution]);
          if (dtAsset.ratio) dtRows.push(["比例", dtAsset.ratio]);
          if (dtAsset.duration) dtRows.push(["时长", dtAsset.duration + " 秒"]);
          if (dtAsset.cost) dtRows.push(["费用", "约 ¥" + Number(dtAsset.cost).toFixed(2) + (dtAsset.billing ? "（" + dtAsset.billing + "）" : "")]);
          if (dtAsset.bytes) dtRows.push(["大小", (dtAsset.bytes / 1024 / 1024).toFixed(2) + " MB"]);
          if (dtAsset.createdAt) dtRows.push(["创建时间", shortTime(dtAsset.createdAt)]);
          if (dtAsset.refs && dtAsset.refs.length > 0) dtRows.push(["参考素材", refsSummary(dtAsset.refs)]);
          var dtFolderName = "未分类";
          for (var dtf = 0; dtf < folders.length; dtf += 1) {
            if (folders[dtf] && folders[dtf].id === dtAsset.folderId) dtFolderName = folders[dtf].name;
          }
          dtRows.push(["文件夹", dtFolderName]);
          dtRows.push(["归档", dtAsset.archived === true ? "已归档" : "否"]);
          if (dtAsset.file) dtRows.push(["文件", dtAsset.file]);
          dtMedia =
            dtAsset.kind === "video"
              ? React.createElement(
                  "div",
                  { className: "dmg-detail-media" },
                  React.createElement("video", { src: dtAsset.url, controls: true, playsInline: true, preload: "metadata" }),
                )
              : React.createElement(
                  "div",
                  { className: "dmg-detail-media" },
                  React.createElement("img", {
                    src: dtAsset.url,
                    alt: dtAsset.prompt || "素材",
                    style: { cursor: "zoom-in" },
                    onClick: function () { closeDetail(); openLightbox(dtAsset); },
                  }),
                );
          dtActions.push(React.createElement("button", { type: "button", className: "dmg-btn primary", onClick: function () { reuseAssetPrompt(dtAsset); } }, "复用提示词和参数"));
          if (dtAsset.kind !== "video") {
            dtActions.push(React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { closeDetail(); applyAssetAsImage(dtAsset); } }, "图生图"));
            dtActions.push(React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { closeDetail(); makeVideoFromAsset(dtAsset); } }, "做成视频"));
          } else {
            dtActions.push(React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { closeDetail(); applyAssetAsVideo(dtAsset); } }, "参考此视频"));
          }
          dtActions.push(React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: function () { revealTarget({ id: dtAsset.id }); } }, "打开位置"));
        }
        if (dtTask !== null || dtAsset !== null) {
          detailEl = React.createElement(
            "div",
            {
              className: "dmg-modal",
              role: "dialog",
              "aria-modal": "true",
              onClick: function (event) {
                if (event.target === event.currentTarget) closeDetail();
              },
            },
            React.createElement(
              "div",
              { className: "dmg-modal-panel dmg-detail-panel" },
              React.createElement(
                "div",
                { className: "dmg-modal-head" },
                React.createElement("div", { className: "dmg-modal-title" }, dtTitle),
                React.createElement("button", { type: "button", className: "dmg-btn ghost", onClick: closeDetail }, "关闭"),
              ),
              dtMedia,
              React.createElement("div", { className: "dmg-detail-key" }, "完整提示词"),
              React.createElement("div", { className: "dmg-detail-prompt" }, dtPrompt || "（无提示词）"),
              React.createElement(
                "div",
                { className: "dmg-detail-grid" },
                dtRows.map(function (row) {
                  return React.createElement(
                    "div",
                    { key: "row-" + row[0], style: { display: "contents" } },
                    React.createElement("div", { className: "dmg-detail-key" }, row[0]),
                    React.createElement("div", { className: "dmg-detail-val" }, row[1]),
                  );
                }),
              ),
              React.createElement("div", { className: "dmg-result-actions" }, dtActions),
            ),
          );
        }
      }

      var pickerEl =
        picker === null || picker === undefined
          ? null
          : React.createElement(AssetPicker, {
              kind: picker.kind,
              assets: assets,
              onPick: onPickerPick,
              onClose: function () { setPicker(null); },
            });
      var defaultOutputDir = dirs !== null && dirs !== undefined && dirs.defaultOutputDir ? dirs.defaultOutputDir : "插件数据目录/media";
      var settingsModalEl =
        settingsOpen === true
          ? React.createElement(
              "div",
              {
                className: "dmg-modal dmg-settings-modal",
                role: "dialog",
                "aria-modal": "true",
                "aria-labelledby": "dmg-settings-title",
                onClick: function (event) {
                  if (event.target === event.currentTarget) closeSettings();
                },
                onKeyDown: function (event) {
                  if (event.key === "Escape") closeSettings();
                },
              },
              React.createElement(
                "div",
                { className: "dmg-modal-panel dmg-settings-panel" },
                React.createElement(
                  "div",
                  { className: "dmg-modal-head" },
                  React.createElement(
                    "div",
                    null,
                    React.createElement("div", { className: "dmg-modal-title", id: "dmg-settings-title" }, "输出目录设置"),
                    React.createElement("div", { className: "dmg-settings-kicker" }, "工作台生成与素材的保存位置"),
                  ),
                  React.createElement(
                    "button",
                    { type: "button", className: "dmg-icon-btn", title: "关闭设置", "aria-label": "关闭设置", onClick: closeSettings, disabled: settingsSaving },
                    React.createElement(WorkbenchActionIcon, { kind: "close", size: 16 }),
                  ),
                ),
                React.createElement(
                  "div",
                  { className: "dmg-settings-field" },
                  React.createElement(
                    "div",
                    { className: "dmg-settings-label-row" },
                    React.createElement("label", { className: "dmg-settings-label", htmlFor: "dmg-output-dir-input" }, "素材输出目录"),
                    React.createElement(
                      "button",
                      { type: "button", className: "dmg-settings-reset", onClick: function () { setSettingsDir(""); } },
                      "使用默认目录",
                    ),
                  ),
                  React.createElement("input", {
                    id: "dmg-output-dir-input",
                    className: "dmg-settings-input",
                    type: "text",
                    value: settingsDir,
                    spellCheck: false,
                    autoFocus: true,
                    placeholder: "留空 = 插件数据目录/media",
                    "aria-describedby": "dmg-settings-hint",
                    onChange: function (event) { setSettingsDir(event.target.value); },
                    onKeyDown: function (event) { if (event.key === "Enter") saveSettings(); },
                  }),
                  React.createElement(
                    "p",
                    { className: "dmg-settings-hint", id: "dmg-settings-hint" },
                    "图片、视频和素材库共用这个目录，支持以 ~ 开头的路径。修改后对后续生成立即生效，已有文件不会移动。",
                  ),
                  React.createElement("p", { className: "dmg-settings-default" }, "默认目录：" + defaultOutputDir),
                ),
                settingsError !== ""
                  ? React.createElement("div", { className: "dmg-settings-error", role: "alert" }, settingsError)
                  : null,
                React.createElement(
                  "div",
                  { className: "dmg-settings-actions" },
                  React.createElement(
                    "button",
                    { type: "button", className: "dmg-btn ghost", onClick: closeSettings, disabled: settingsSaving },
                    "取消",
                  ),
                  React.createElement(
                    "button",
                    { type: "button", className: "dmg-btn primary", onClick: saveSettings, disabled: settingsSaving },
                    settingsSaving ? "保存中…" : "保存设置",
                  ),
                ),
              ),
            )
          : null;
      var confirmModalEl = null;
      if (confirmDialog !== null && confirmDialog !== undefined) {
        var confirmDanger = confirmDialog.tone === "danger";
        confirmModalEl = React.createElement(
          "div",
          {
            className: "dmg-modal dmg-confirm-modal",
            role: "alertdialog",
            "aria-modal": "true",
            "aria-labelledby": "dmg-confirm-title",
            "aria-describedby": "dmg-confirm-desc",
            onClick: function (event) {
              if (event.target === event.currentTarget) closeConfirmDialog();
            },
            onKeyDown: function (event) {
              if (event.key === "Escape") {
                event.preventDefault();
                closeConfirmDialog();
              }
            },
          },
          React.createElement(
            "div",
            { className: "dmg-confirm-panel" },
            React.createElement(
              "div",
              { className: "dmg-confirm-head" },
              React.createElement(
                "div",
                {
                  className: "dmg-confirm-icon",
                  "data-tone": confirmDanger ? "danger" : "primary",
                  "aria-hidden": "true",
                },
                React.createElement(WorkbenchActionIcon, { kind: confirmDialog.icon, size: 20 }),
              ),
              React.createElement(
                "div",
                { className: "dmg-confirm-copy" },
                React.createElement("h3", { className: "dmg-confirm-title", id: "dmg-confirm-title" }, confirmDialog.title),
                React.createElement("p", { className: "dmg-confirm-desc", id: "dmg-confirm-desc" }, confirmDialog.message),
                confirmDialog.detail !== "" ? React.createElement("p", { className: "dmg-confirm-detail" }, confirmDialog.detail) : null,
              ),
            ),
            React.createElement(
              "div",
              { className: "dmg-confirm-actions" },
              React.createElement(
                "button",
                { type: "button", className: "dmg-confirm-btn", autoFocus: confirmDanger, onClick: closeConfirmDialog },
                "取消",
              ),
              React.createElement(
                "button",
                {
                  type: "button",
                  className: "dmg-confirm-btn " + (confirmDanger ? "danger" : "primary"),
                  autoFocus: !confirmDanger,
                  onClick: acceptConfirmDialog,
                },
                confirmDialog.confirmLabel,
              ),
            ),
          ),
        );
      }
      var overlayOpen =
        (lightbox !== null && lightbox !== undefined) ||
        (picker !== null && picker !== undefined) ||
        (detail !== null && detail !== undefined) ||
        settingsOpen === true ||
        (confirmDialog !== null && confirmDialog !== undefined);

      return React.createElement(
        React.Fragment,
        null,
        React.createElement(
          "div",
          { className: "dmg-wb" + (overlayOpen ? " dmg-locked" : "") },
          React.createElement(
            "div",
            { className: "dmg-wb-inner" },
            header,
            tabs,
            noticeEl,
            tab === "image"
              ? imagePanel
              : tab === "video"
                ? videoPanel
                : tab === "library"
                  ? libraryPanel
                  : React.createElement(RecycleBinView, {
                      recycle: recycle,
                      busy: recycleBusy,
                      onRestoreAsset: restoreAssetFromTrash,
                      onPurgeAsset: purgeAsset,
                      onRestoreTask: restoreTaskFromTrash,
                      onPurgeTask: purgeTask,
                      onEmpty: emptyRecycleBin,
                      onGoLibrary: function () {
                        setTab("library");
                        setShowArchived(false);
                        setFolderFilter("all");
                      },
                    }),
            tab === "video" ? tasksBlock : null,
            React.createElement("input", {
              ref: fileInputRef,
              type: "file",
              accept: "image/*,video/*",
              style: { display: "none" },
              onChange: onFileChosen,
            }),
          ),
        ),
        detailEl,
        pickerEl,
        lightboxEl,
        settingsModalEl,
        confirmModalEl,
      );
    }

    function WorkbenchPanelIcon(props) {
      var size = props !== null && props !== undefined && typeof props.size === "number" ? props.size : 16;
      var active = props !== null && props !== undefined && props.active === true;
      return React.createElement(
        "svg",
        {
          xmlns: "http://www.w3.org/2000/svg",
          viewBox: "0 0 16 16",
          width: size,
          height: size,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.4,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          focusable: "false",
          style: { opacity: active ? 1 : 0.72 },
        },
        React.createElement("rect", { x: 1.8, y: 2.8, width: 12.4, height: 10.4, rx: 2 }),
        React.createElement("circle", { cx: 5.5, cy: 6.2, r: 1.05 }),
        React.createElement("path", { d: "M2.6 11.5l3.1-2.8 2.1 1.8 2.3-2.4 3 2.8" }),
        React.createElement("path", { d: "M11.5 6.6l2.2 1.5-2.2 1.5z", fill: "currentColor", stroke: "none" }),
      );
    }

    function registerWorkbench(ctx) {
      try {
        ctx.slots.inject("sidebar.panellist", function () {
          return ctx.slots.register(
            {
              name: "sidebar.panellist",
              id: WORKBENCH_PANEL_ID,
              order: WORKBENCH_PANEL_ORDER,
              label: function () {
                return "媒体工作台";
              },
            },
            WorkbenchPanelIcon,
          );
        });
      } catch (error) {
        try {
          console.error("[" + PACKAGE_ID + "] workbench panel registration failed:", error);
        } catch (ignored) {
          /* nothing to do */
        }
      }
      try {
        ctx.slots.inject("main", function () {
          return ctx.slots.register({ name: "main", key: WORKBENCH_PANEL_ID }, WorkbenchPage);
        });
      } catch (error) {
        try {
          console.error("[" + PACKAGE_ID + "] workbench page registration failed:", error);
        } catch (ignored) {
          /* nothing to do */
        }
      }
    }

    function mediaUrlFromText(block) {
      var body = textOfBlock(block);
      var match = /\/dsh-image-gen\/media\?id=[^\s"'<>）)]+/.exec(body);
      return match === null ? "" : match[0];
    }

    function GenerateVideoCard(props) {
      var block = props !== null && typeof props === "object" ? props.block : null;
      var phase = props !== null && typeof props === "object" ? props.phase : undefined;
      var running = block === null || typeof block !== "object" || !("kind" in block);
      if (running || phase === "preparing" || phase === "start") {
        return React.createElement(
          "div",
          { className: "dsh-image-gen-toolrow", "data-tool": "generate_video", "data-state": "running" },
          React.createElement("span", null, "正在生成视频，可能要几分钟…"),
        );
      }
      if (block.isError === true) {
        var failure = textOfBlock(block);
        return React.createElement(
          "div",
          { className: "dsh-image-gen-toolrow", "data-tool": "generate_video", "data-state": "error" },
          React.createElement("span", null, failure !== "" ? failure : "视频生成失败"),
        );
      }
      var meta = settledMeta(block) || {};
      var url = normalizeImageUrl(typeof meta.url === "string" && meta.url !== "" ? meta.url : mediaUrlFromText(block));
      var name = typeof meta.name === "string" && meta.name !== "" ? meta.name : "";
      var model = typeof meta.model === "string" && meta.model !== "" ? meta.model : "";
      var resolution = typeof meta.resolution === "string" && meta.resolution !== "" ? meta.resolution : "";
      var duration = typeof meta.duration === "number" && meta.duration > 0 ? String(meta.duration) + "s" : "";
      var ratio = typeof meta.ratio === "string" && meta.ratio !== "" ? meta.ratio : "";
      if (url === "") {
        var fallback = textOfBlock(block);
        return React.createElement(
          "div",
          { className: "dsh-image-gen-toolrow", "data-tool": "generate_video", "data-state": "ok" },
          React.createElement("span", null, fallback !== "" ? fallback : "已生成视频"),
        );
      }
      var headParts = [];
      if (model !== "") headParts.push(model);
      if (resolution !== "") headParts.push(resolution);
      if (ratio !== "") headParts.push(ratio);
      if (duration !== "") headParts.push(duration);
      return React.createElement(
        "div",
        { className: "dsh-image-gen-card", "data-tool": "generate_video", "data-state": "ok" },
        React.createElement(
          "div",
          { className: "dsh-image-gen-card-head" },
          React.createElement("strong", null, "已生成视频"),
          headParts.length > 0 ? React.createElement("span", null, headParts.join(" · ")) : null,
        ),
        React.createElement("video", {
          className: "dsh-image-gen-card-img",
          src: url,
          controls: true,
          preload: "metadata",
          playsInline: true,
        }),
        name !== "" ? React.createElement("div", { className: "dsh-image-gen-card-foot" }, name) : null,
      );
    }

    /* ------------------------------------------------------------------ *
     * registration
     * ------------------------------------------------------------------ */

    function registerToolCard(ctx) {
      [
        [TOOLVIEW_KEY, GenerateImageCard],
        ["generate_video", GenerateVideoCard],
      ].forEach(function (pair) {
        try {
          ctx.slots.inject(TOOLVIEW_SLOT, function () {
            return ctx.slots.register({ name: TOOLVIEW_SLOT, key: pair[0] }, pair[1]);
          });
        } catch (error) {
          try {
            console.error("[" + PACKAGE_ID + "] tool card registration failed:", error);
          } catch (ignored) {
            /* nothing to do */
          }
        }
      });
    }

    function registerComposerPill(ctx) {
      try {
        ctx.slots.inject(SLOT_NAME, function () {
          return ctx.slots.register(
            {
              name: SLOT_NAME,
              id: ENTRY_ID,
              order: ENTRY_ORDER,
              label: function () {
                return "生图/视频";
              },
              inject: function (sessionId) {
                return { sessionId: sessionId };
              },
            },
            ComposerEntry,
          );
        });
      } catch (error) {
        try {
          console.error("[" + PACKAGE_ID + "] composer pill registration failed:", error);
        } catch (ignored) {
          /* nothing to do */
        }
      }
    }

    function registerSettingsSection(ctx) {
      try {
        ctx.slots.inject(SETTINGS_SLOT, function () {
          return ctx.slots.register(
            {
              name: SETTINGS_SLOT,
              id: SETTINGS_ENTRY_ID,
              order: SETTINGS_ORDER,
              label: function () {
                return "生图 / 视频";
              },
            },
            SettingsSection,
          );
        });
      } catch (error) {
        try {
          console.error("[" + PACKAGE_ID + "] settings section registration failed:", error);
        } catch (ignored) {
          /* nothing to do */
        }
      }
      try {
        ctx.slots.inject(SETTINGS_NAV_ICON_SLOT, function () {
          return ctx.slots.register(
            {
              name: SETTINGS_NAV_ICON_SLOT,
              id: SETTINGS_ENTRY_ID,
              order: SETTINGS_ORDER,
              label: function () {
                return "生图 / 视频";
              },
            },
            SettingsNavIcon,
          );
        });
      } catch (error) {
        try {
          console.error("[" + PACKAGE_ID + "] settings nav icon registration failed:", error);
        } catch (ignored) {
          /* nothing to do */
        }
      }
    }

    function apply(ctx) {
      installStyles();
      registerComposerPill(ctx);
      registerSettingsSection(ctx);
      registerToolCard(ctx);
      registerWorkbench(ctx);
    }

    exports.name = "image-gen";
    exports.inject = ["slots"];
    exports.apply = apply;
    return module.exports;
  },
});
