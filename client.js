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

    var STYLE_ID = "dsh-image-gen-style-v2";

    function apiUrl(path) {
      // webServer 路由直接注册在根路径（无鉴权）；/api 是认证桥，会把未知路径
      // 拒成 401/404，所以这里不走 /api 前缀。
      return path;
    }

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
      "  background: var(--dsw-alias-brand-primary, #4a6cf7); color: #fff;",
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
    ].join("\n");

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
        ? "生图已开启：模型会按你的话直接出图（在「设置 → 生图」里配置接口）"
        : "生图已关闭：点击开启，模型就能按你的话出图";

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
        React.createElement("span", { className: "dsh-image-gen-label" }, "生图"),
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
      });
      var form = formPair[0];
      var setForm = formPair[1];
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
              setForm({
                provider: body.config.provider,
                baseURL: body.config.baseURL,
                model: body.config.model,
                apiKeyEnv: body.config.apiKeyEnv,
                apiKey: body.config.apiKey,
                size: body.config.size,
                pricePerImage: body.config.pricePerImage,
                removeWatermark: body.config.removeWatermark !== false,
                displayMode: typeof body.config.displayMode === "string" ? body.config.displayMode : "both",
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
        });
        loadPrice(preset.model);
      }

      function save() {
        setSaving(true);
        setStatus(null);
        postJson(CONFIG_PATH, { config: form })
          .then(function (body) {
            if (body !== null && body !== undefined && body.ok === true) {
              setStatus({ ok: true, text: "已保存。开着的会话里，下一次出图就用新配置。" });
              loadCost();
              loadPrice(form.model);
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

      return React.createElement(
        "div",
        { className: "dsh-image-gen-settings" },
        React.createElement("h2", null, "生图"),
        React.createElement(
          "p",
          null,
          "点开输入框下方的「生图」按钮后，把你想画的东西直接说给模型，它就会调用这里的图片 API 出图，图片会出现在对话里。",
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
          React.createElement("label", null, "模型"),
          React.createElement("input", {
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
              placeholder: "直接填 Key（可选，优先级更高）",
              style: { flex: "1 1 200px" },
              onChange: function (event) { patchForm({ apiKey: event.target.value }); },
            }),
          ),
          React.createElement("small", null, credentialHint),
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
                  " 张，约 ¥" +
                  Number((cost.total && cost.total.cost) || 0).toFixed(2) +
                  "（按 ¥" +
                  Number(cost.pricePerImage || 0).toFixed(2) +
                  "/张计）",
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
     * registration
     * ------------------------------------------------------------------ */

    function registerToolCard(ctx) {
      try {
        ctx.slots.inject(TOOLVIEW_SLOT, function () {
          return ctx.slots.register(
            { name: TOOLVIEW_SLOT, key: TOOLVIEW_KEY },
            GenerateImageCard,
          );
        });
      } catch (error) {
        try {
          console.error("[" + PACKAGE_ID + "] tool card registration failed:", error);
        } catch (ignored) {
          /* nothing to do */
        }
      }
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
                return "生图";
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
                return "生图";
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
                return "生图";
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
    }

    exports.name = "image-gen";
    exports.inject = ["slots"];
    exports.apply = apply;
    return module.exports;
  },
});
