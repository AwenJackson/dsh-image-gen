# dsh-image-gen（生图）

在 DeepSeek Harness 的对话里直接出图：输入框下方有一个「生图」开关，点亮（变绿）后用平常的话说「画一只趴在窗台上的橘猫」，图片就落在同一条回复里——文件进工作区，费用记一笔，别的都不用配。

插件对接任意 **OpenAI Images 兼容**接口（`POST {baseURL}/images/generations`），ModelGo、火山方舟 Seedream、OpenAI、自建网关都只改设置页的四项。你在 **设置 → 模型** 里配过的 Key 会直接被复用，所以能聊 Seedream 的机器也能画 Seedream。

- **按会话开关，不是全局开关。** 输入框里的 pill 属于当前会话；关着的会话里，宿主直接拒掉 `generate_image`。
- **图出现在回复正文。** 工具结果带 DSH 的图片内容块和一行可直接照抄的 markdown，图片内联渲染，不用点文件路径。
- **文件落在工作区。** 默认 `<工作区>/dsh-images/`，也可以让模型存到任意目录（`path` 参数）。
- **费用有账。** 内置 Seedream、gpt-image 系列价格表，未收录的模型用「每张单价」兜底，设置页显示累计张数与费用。
- **默认不加水印。** 请求直接带 `watermark: false`；服务商不认这个参数报错时会去掉它重试一次，不会因为多传一个字段而失败。

## 环境要求

- DeepSeek Harness `>= 0.2.2-rc.5 < 0.3.0`（`engines.dsh`），Node.js `>= 20`。
- 一个 OpenAI Images 兼容的接口和一个可用的 Key。
- 没有构建步骤、没有额外运行时依赖——`index.js` / `client.js` 就是发布形态。

## 安装

从插件市场搜索 **生图**。或者直接从仓库装：

```sh
dsh plugin --profile web add github:AwenJackson/dsh-image-gen
```

profile 不叫 `web` 就换成你的（`~/.dsh/profiles/<名字>`）。每个 Release 都附一个预构建包，市场卡片装的就是它：

```sh
dsh plugin --profile web add -w https://github.com/AwenJackson/dsh-image-gen/releases/latest/download/dsh-image-gen.tgz
```

装完重启 DSH——宿主半边是一行 cordis 插件，启动时加载。

## 配置

**设置 → 生图** 一页搞定：

| 项 | 作用 |
| --- | --- |
| 图片服务 | 预设，一键填下面三项：ModelGo（默认）、火山 Seedream、OpenAI、自定义 |
| API 地址（baseURL） | 接口根地址，不带 `/images/generations`，例如 `https://api.modelgo.ai/v1` |
| 模型 | 任意生图模型名。下拉列出 **设置 → 模型** 里已配好的模型，也可以手填 |
| 凭据变量名 | 要读的凭据名，例如 `MODE_GO_API_KEY`——按顺序取：进程环境变量 → `$DSH_HOME/.credentials.yaml` |
| 直接填 Key | 可选，优先级高于变量名。会以明文存进插件 `config.json`，建议优先用变量名 |
| 默认尺寸 | `1024x1024`（默认）、`1024x1536`、`1536x1024`，留空由模型决定 |
| 每张单价（元） | 价格表没收录该模型时用它估算，默认 `0.20` |
| 自动去除 AI 水印 | 默认开——请求带 `watermark: false` |
| 成图显示位置 | `both`（默认）/ `conversation` / `thinking` / `none`，见[显示位置](#显示位置) |

**测试连接** 会带 Key 请求 `GET {baseURL}/models`，回报耗时和「配置的模型名在不在返回列表里」，不产生图片、不花钱。

默认指向 ModelGo 的 `doubao-seedream-5.0-flash`。火山方舟也能用，但账号得先在方舟控制台 **模型广场** 开通该模型；没开通时接口返回 `ModelNotOpen`，插件会在报错里直接说清楚。

## 使用

1. 点输入框左下角的 **生图** pill，绿点 = 开。
2. 正常说话：「画一张水彩风格的猫」「给这篇文章配一张头图，存到 D:\blog\assets」。
3. 图片进回复、文件落盘、回复里带一行费用。

开关按会话生效、只存在内存里：重开一个会话就是关闭状态。

### `generate_image` 工具

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `prompt` | string，必填 | 主体、风格、构图、颜色、氛围，越具体越好 |
| `size` | string，可选 | `1024x1024`、`1024x1536`、`1536x1024`；不填用设置里的默认尺寸 |
| `model` | string，可选 | 本次覆盖设置里的模型 |
| `path` | string，可选 | 目录或文件路径；相对路径按会话工作目录解析，默认 `<工作区>/dsh-images/` |
| `keepWatermark` | boolean，可选 | 传 `true` 时这一张保留水印（即使设置里是去掉） |

返回 `paths`（绝对路径）、`relativePaths`、`size`、`model`、`provider`、`billing`、`pricePerImage`、`cost`、`image` 附件引用，服务商返回远程地址时还有 `urls`。一次调用出一张图，要四张就是四次调用。

## 价格

价格取自服务商公开定价页（ModelGo，2026-11），是给累计金额用的估算，不是账单——以控制台为准。

| 模型 | 计费 | 采用单价 |
| --- | --- | --- |
| `doubao-seedream-5.5` | 按张 | ¥0.20 |
| `doubao-seedream-5.0-pro` | 按张 | 小图 ¥0.23 / 大图 ¥0.46 |
| `doubao-seedream-5.0-lite` | 按张 | ¥0.17 |
| `doubao-seedream-4.0` | 按张 | ¥0.15 |
| `doubao-seedream-5.0-flash*` | 按张 | ¥0.15（估算，ModelGo 未公开精确价） |
| `gpt-image-*` | 按 token | 不计张数；回复里注明「以控制台为准」 |
| `gemini-*-image` | 按 token | 同上 |

其余模型走 **每张单价**，不编造数字。每张图往 `usage.jsonl` 追加一行（时间、会话、模型、尺寸、单价、费用、文件）；设置页显示累计和当前会话各自的张数与费用。

## 显示位置

| 值 | 设置页文案 | 效果 |
| --- | --- | --- |
| `both` | 会话正文 + 思考里都显示大图 | 回复正文内联 **且** 工具卡片显示（默认） |
| `conversation` | 仅在会话正文显示 | 只在回复正文内联 |
| `thinking` | 仅在思考（已调用工具）里显示 | 只在工具卡片显示 |
| `none` | 不显示大图（只留悬停预览） | 不显示大图，DSH 自带的悬停预览仍然可用 |

内联的原理：工具结果里带一行 `![生成的图片](<绝对路径>)`，客户端把它渲染成图片；选 `thinking` / `none` 时这行不给模型，回复里就只有文字。

## 开关怎么拦住的

pill 把会话授权写到宿主（`POST /dsh-image-gen/state`）。`tools.guard` 在每次 `generate_image` 调用前核对当前会话的授权，关着就直接拒，并给出可读的提示：

> 「生图」开关未打开。请先在输入框下方点亮「生图」按钮（变绿），再让我生成图片。

这是 guard，不是提示词：开关关掉，模型就算想调也调不动。

## 数据与安全

| 路径 | 内容 |
| --- | --- |
| `$DSH_HOME/plugin-data/dsh-image-gen/config.json` | 设置，含「直接填 Key」里填的明文 Key |
| `$DSH_HOME/plugin-data/dsh-image-gen/usage.jsonl` | 每张图一行 JSON |
| `$DSH_HOME/plugin-data/dsh-image-gen/images/` | 早期手工测试留下的图，不是默认落点 |
| `<工作区>/dsh-images/` | 新图的默认位置 |

- **Key 是读，不是拷。** 用变量名引用时，请求时从进程环境或 `$DSH_HOME/.credentials.yaml` 现读，插件一个字节都不落盘；只有可选的「直接填 Key」会存进 `config.json`。
- **设置类路由要求来自 DSH 窗口。** `POST /dsh-image-gen/{state,config,test}` 会拒绝没有已登录浏览器会话的请求。
- **`GET /dsh-image-gen/image` 按设计不带鉴权。** `?name=` 限定在插件自己的图片目录 + 严格文件名；`?path=` 按绝对路径读本地 `.png/.jpg/.jpeg/.webp`（40MB 以内），因为工具卡片要靠它显示插件目录之外的图。它只能通过 DSH web 服务自己的端口访问——别把这个端口暴露到你信任范围之外。
- 除了提示词和设置（发给你配置的那个接口），插件不上传任何东西。

## 已知限制

- **一次一张图**，也不支持改图 / `img2img` / mask——只有文生图。
- **尺寸要服务商支持。** 不支持的 `size` 会原样发过去，由接口报错。
- **去水印是请求字段**（`watermark: false`），不是后期修图。分辨率和清晰度原样，但服务商忽略该字段时仍然带水印。
- **按 token 计费的模型不计入累计金额**，只累加按张计费的。
- **界面目前只有中文**——pill、设置页、工具卡片、报错。
- 会话开关在内存里：重启 DSH 或重开会话是关闭状态。

## 排错

| 现象 | 原因与处理 |
| --- | --- |
| 工具被拒：「生图」开关未打开 | 本会话 pill 是关的，点一下（变绿）再试 |
| `HTTP 403 … ModelNotOpen` | 火山账号没开通该 Seedream 模型。去方舟控制台「模型广场」开通，或把服务切到 ModelGo |
| `找不到 API Key` | 变量名空着，或该名字不在环境变量和 `.credentials.yaml` 里。直接填 Key，或补上变量 |
| `生图 API 调用失败（HTTP 400）… watermark` | 已自动去掉 `watermark` 重试一次。仍失败说明是别的字段被拒，核对模型名 |
| 工具卡片有图、回复正文没有 | `displayMode` 是 `thinking` 或 `none`，改成 `both` |
| 模型下拉是空的 | **设置 → 模型** 里没有配好的服务；手填模型名即可 |
| `图片超过 40MB 上限` | 接口返回的图太大，换小一点的尺寸 |

## 开发

```text
dsh-image-gen/
├── index.js          # 宿主：generate_image 工具、会话授权 + guard、HTTP 路由、价格表、用量日志
├── client.js         # 客户端：输入框 pill、设置页、工具卡片（由 DSH 的模块加载器加载）
├── cordis.patch.yml  # 插进 profile 的插件行
├── test/             # 离线测试（不联网、不依赖 DSH 运行）
└── package.json
```

改 `client.js` 刷新 DSH 页面即生效；改 `index.js` 要重启 DSH 或重载插件。

```sh
node --check index.js
node --check client.js
npm test
```

`npm test` 跑四个离线用例：设置页四种显示位置都在；工具结果给的是 DSH 形状的 image 块、从不是内联 base64；工具卡片 running / settled / error 三态；`displayMode` 控制正文内联提示。每个用例都用桩 `window` / `document` / `fetch` 加载真实的插件文件。

## License

MIT
