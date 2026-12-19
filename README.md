<h1 align="center">dsh-image-gen（生图 / 视频）</h1>

<p align="center">
  <a href="#zh">中文</a> · <a href="#en">English</a>
</p>

<p align="center"><em>在 DeepSeek Harness 里出图、出视频：对话里点亮「生图/视频」开关直接生成，侧栏「媒体工作台」统一管理素材与任务。</em></p>

<a id="zh"></a>

## 中文

在 DeepSeek Harness 里出图、出视频。输入框下方的「生图/视频」开关点亮后，对话里说「画一只趴在窗台上的橘猫」「把这张图做成 5 秒的镜头」，结果落在同一条回复里；侧栏的 **媒体工作台** 把生成、任务队列和素材库放在一个页面里。

- **五条路径**：文生图、图生图（1–8 张参考图）、文生视频、图生视频（首帧 / 尾帧 / 参考图）、视频生视频。
- **按会话开关，不是全局开关。** 输入框里的 pill 属于当前会话；关着的会话里，宿主直接拒掉 `generate_image` / `generate_video`。
- **对话 + 工作台两条入口。** 对话里用 `generate_image` / `generate_video` / `list_media_assets` 三个工具；工作台里填表生成，同一份配置、同一个素材库。
- **素材库。** 文件夹管理（新建 / 重命名 / 删除 / 移动）、归档箱（归档 / 恢复）、图片放大预览（上一张 / 下一张、1x–3x 缩放、原图、打开位置）；支持按提示词 / 模型 / 文件夹 / 类型搜索，勾选卡片或「全选当前」后批量移动、归档 / 恢复、移入回收站，并支持 `/` 聚焦搜索、`Ctrl/⌘+A` 全选、`Delete` 批量移入回收站、`Esc` 逐级退出。
- **图出现在回复正文。** 工具结果带 DSH 的图片内容块和一行可直接照抄的 markdown，图片内联渲染，不用点文件路径。
- **文件落在工作区。** 图片默认 `<工作区>/dsh-images/`，视频默认存到工作台媒体目录；两者都可以用 `path` 参数改。
- **费用有账。** 图片内置 Seedream、gpt-image 系列价格表，未收录的模型用「每张单价」兜底；视频只记用量，不估算金额。
- **默认不加水印。** 请求直接带 `watermark: false`；服务商不认这个参数报错时会去掉它重试一次，不会因为多传一个字段而失败。

### 环境要求

- DeepSeek Harness `>=0.2.2-0 <0.3.0-0 || >=0.3.0-0 <0.4.0-0`（`engines.dsh`），Node.js `>= 20`。
- 一个 OpenAI Images 兼容的接口（生图）和一个视频生成接口（ModelGo / Seedance，或兼容的 Ark 内容生成协议）加一个可用的 Key。
- 没有构建步骤、没有额外运行时依赖——`index.js` / `engine.js` / `store.js` / `client.js` 就是发布形态。

### 安装

从插件市场搜索 **生图**。或者直接从仓库装：

```sh
dsh plugin --profile web add github:AwenJackson/dsh-image-gen
```

profile 不叫 `web` 就换成你的（`~/.dsh/profiles/<名字>`）。每个 Release 都附一个预构建包，市场卡片装的就是它：

```sh
dsh plugin --profile web add -w https://github.com/AwenJackson/dsh-image-gen/releases/latest/download/dsh-image-gen.tgz
```

装完重启 DSH——宿主半边是一行 cordis 插件，启动时加载。

### 配置

**设置 → 生图 / 视频** 一页搞定：

| 项 | 作用 |
| --- | --- |
| 图片服务 | 预设，一键填下面几项：ModelGo（默认）、火山 Seedream、OpenAI、自定义 |
| API 地址（baseURL） | 接口根地址，不带 `/images/generations`，例如 `https://api.modelgo.ai/v1` |
| 生图模型 | 任意生图模型名。下拉列出 **设置 → 模型** 里已配好的模型，也可以手填 |
| 视频模型 | 任意视频模型名，默认 `doubao-seedance-2.0-fast`（ModelGo） |
| 凭据变量名 | 要读的凭据名，例如 `MODE_GO_API_KEY`——按顺序取：进程环境变量 → `$DSH_HOME/.credentials.yaml` |
| 直接填 Key | 可选，优先级高于变量名。会以明文存进插件 `config.json`，建议优先用变量名 |
| 默认尺寸 | `1024x1024`（默认）、`1024x1536`、`1536x1024`，留空由模型决定 |
| 视频分辨率 | 默认 `720p`（`480p` / `720p` / `1080p`） |
| 视频时长（秒） | 默认 `5`（常见 4–15，部分模型支持到 30） |
| 视频比例 | 默认 `16:9`（`9:16`、`1:1`、`4:3`、`3:4` 等） |
| 每张单价（元） | 价格表没收录该模型时用它估算，默认 `0.20` |
| 自动去除 AI 水印 | 默认开——请求带 `watermark: false` |
| 成图显示位置 | `both`（默认）/ `conversation` / `thinking` / `none`，见[显示位置](#显示位置) |
| 工作台输出目录 | 工作台生成的图片 / 视频落盘目录，留空用 `$DSH_HOME/plugin-data/dsh-image-gen/media`；支持 `~` |

**测试连接** 会带 Key 请求 `GET {baseURL}/models`，回报耗时和「配置的模型名在不在返回列表里」，不产生图片、不花钱。

默认指向 ModelGo 的 `doubao-seedream-5.0-flash`（生图）与 `doubao-seedance-2.0-fast`（视频）。火山方舟也能用，但账号得先在方舟控制台 **模型广场** 开通该模型；没开通时接口返回 `ModelNotOpen`，插件会在报错里直接说清楚。

### 使用

#### 对话里

1. 点输入框左下角的 **生图/视频** pill，绿点 = 开。
2. 正常说话：「画一张水彩风格的猫」「基于这张图改成赛博朋克风」「把这张图做成 5 秒的镜头，16:9」。
3. 图片进回复、文件落盘、回复里带一行费用。

开关按会话生效、只存在内存里：重开一个会话就是关闭状态。

#### 媒体工作台

侧栏点 **媒体工作台**，页面有 3 个 tab：

- **生图**：文生图 / 图生图切换；参考图可从本地上传（拖拽或选择文件）或从素材库挑；可填尺寸、模型、存放位置；提交后显示生成进度，完成后在下方给出结果卡（预览、模型、尺寸、费用、提示词），可「继续修改这张图」「做成视频」「查看详情」「打开位置」。
- **生视频**：文生视频 / 图生视频 / 视频生视频切换；图生视频可给首帧、尾帧和参考图，视频生视频给参考视频和参考图；可填分辨率、比例、时长、模型。时长可点常用值（5 / 8 / 10 / 15 / 30 秒）或手填 1–60 秒。任务异步执行，页面下方显示最近一次结果与任务队列，可取消、可看详情。
- **素材库**：卡片网格。每张卡片可「图生图」「做成视频」（带着素材跳到对应 tab 的参考位）、「详情」（完整提示词、参数、参考素材、文件路径）、切换所属文件夹、归档 / 恢复、打开位置、删除。顶部有搜索框（匹配提示词、模型、文件夹名和类型）、文件夹筛选（新建文件夹、重命名、删除）、类型筛选（全部 / 图片 / 视频）、归档箱、刷新。搜索会同时作用于网格和图片预览的上一张 / 下一张。每张卡片左上角有勾选框，工具条上的批量栏可「全选当前」（只选当前筛选结果）、移动到文件夹、归档 / 移出归档、移入回收站；没有勾选时批量栏也会显示，避免找不到入口。键盘：`/` 聚焦搜索，`Esc` 清空搜索 / 取消勾选（在搜索框内先清空并失焦），`Ctrl/⌘+A` 全选当前结果，`Delete` 批量移入回收站（会先确认）；输入框、下拉框和弹窗打开时不会拦截按键。点图片可放大预览：上一张 / 下一张、缩小 / 放大（1x–3x）、原图、打开位置、归档 / 恢复、关闭（Esc / ← / → 也可用，点图片以外的区域也会关闭）。

**模型下拉**：工作台和设置页的模型字段会从服务商的 `/models` 接口（用当前 API Key）实时拉取模型列表，并按能力过滤——文生图只列支持文生图的模型，图生图只列支持图生图的模型，文生视频 / 图生视频 / 视频生视频同理。服务商没有返回模态信息时，回退到按模型名判断；拉取失败时可以手填模型名。

**详情与复用**：任务和素材的「查看详情」弹框展示完整提示词（不截断）、模型、参数、参考素材、任务 ID、费用等；「复用这条任务的参数」/「复用提示词和参数」把内容填回对应的生图 / 生视频表单，便于二次修改。

#### 工具

**`generate_image`**

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `prompt` | string，必填 | 主体、风格、构图、颜色、氛围，越具体越好 |
| `referenceImages` | string[]，可选 | 1–8 张参考图：本地路径、媒体资产 ID（`ast_…`）或 http(s) 图片 URL；传了就走图生图 |
| `size` | string，可选 | `1024x1024`、`1024x1536`、`1536x1024`；不填用设置里的默认尺寸 |
| `model` | string，可选 | 本次覆盖设置里的生图模型 |
| `path` | string，可选 | 目录或文件路径；相对路径按会话工作目录解析，默认 `<工作区>/dsh-images/` |
| `keepWatermark` | boolean，可选 | 传 `true` 时这一张保留水印（即使设置里是去掉） |

返回 `paths`（绝对路径）、`relativePaths`、`size`、`model`、`provider`、`billing`、`pricePerImage`、`cost`、`image` 附件引用、`assetId`、`mode`（`t2i` / `i2i`），服务商返回远程地址时还有 `urls`。一次调用出一张图，要四张就是四次调用。

**`generate_video`**（异步任务，工具会等它完成再返回）

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `prompt` | string，必填 | 主体、动作、镜头运动、场景、光线、氛围、声音 |
| `firstFrame` | string，可选 | 首帧图片（路径 / 资产 ID / URL），用于图生视频 |
| `lastFrame` | string，可选 | 尾帧图片，与 `firstFrame` 一起是首尾帧视频 |
| `referenceImages` | string[]，可选 | 1–4 张参考图（角色、风格、场景） |
| `referenceVideo` | string，可选 | 参考视频（路径 / 资产 ID / URL），视频生视频用 |
| `referenceAudio` | string，可选 | 参考音频 |
| `resolution` | string，可选 | `480p`、`720p`、`1080p` |
| `ratio` | string，可选 | `16:9`、`9:16`、`1:1`、`4:3`、`3:4` |
| `duration` | number，可选 | 时长（秒），常见 4–15，部分模型到 30 |
| `model` | string，可选 | 本次覆盖设置里的视频模型 |
| `path` | string，可选 | 存放位置；默认用设置里的工作台输出目录 |
| `keepWatermark` | boolean，可选 | `true` 时保留水印 |

返回 `taskId`、`assetId`、`paths`、`relativePaths`、`urls`（`/dsh-image-gen/media?id=…` 流式地址）、`mode`（`t2v` / `i2v` / `v2v`）、`model`、`resolution`、`ratio`、`duration`、`billing: per-use`。

**`list_media_assets`**：列出素材库（`kind`: `all` / `image` / `video`，`limit` 默认 12，最多 50），返回资产的 id、类型、提示词、文件、模型等，方便在对话里接着引用。

### 价格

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

其余图片模型走 **每张单价**，不编造数字。每张图往 `usage.jsonl` 追加一行（时间、会话、模型、尺寸、单价、费用、文件）；设置页显示累计和当前会话各自的张数与费用。**视频不估算金额**：成功后在 `usage.jsonl` 记一行（`kind: 'video'`、模型、分辨率、时长、文件、`cost: 0`），设置页只显示视频条数。

### 显示位置

| 值 | 设置页文案 | 效果 |
| --- | --- | --- |
| `both` | 会话正文 + 思考里都显示大图 | 回复正文内联 **且** 工具卡片显示（默认） |
| `conversation` | 仅在会话正文显示 | 只在回复正文内联 |
| `thinking` | 仅在思考（已调用工具）里显示 | 只在工具卡片显示 |
| `none` | 不显示大图（只留悬停预览） | 不显示大图，DSH 自带的悬停预览仍然可用 |

内联的原理：工具结果里带一行 `![生成的图片](<绝对路径>)`，客户端把它渲染成图片；选 `thinking` / `none` 时这行不给模型，回复里就只有文字。

### 开关怎么拦住的

pill 把会话授权写到宿主（`POST /dsh-image-gen/state`）。`tools.guard` 在每次 `generate_image` / `generate_video` 调用前核对当前会话的授权，关着就直接拒，并给出可读的提示：

> 「生图/视频」开关未打开。请先在输入框下方点亮「生图/视频」按钮（变绿），再让我生成。

这是 guard，不是提示词：开关关掉，模型就算想调也调不动。

### 数据与安全

| 路径 | 内容 |
| --- | --- |
| `$DSH_HOME/plugin-data/dsh-image-gen/config.json` | 设置，含「直接填 Key」里填的明文 Key |
| `$DSH_HOME/plugin-data/dsh-image-gen/usage.jsonl` | 每张图 / 每条视频一行 JSON |
| `$DSH_HOME/plugin-data/dsh-image-gen/assets.json` | 素材库索引（文件、提示词、模型、文件夹、归档标记） |
| `$DSH_HOME/plugin-data/dsh-image-gen/tasks.json` | 视频任务记录 |
| `$DSH_HOME/plugin-data/dsh-image-gen/media/` | 工作台生成的默认落盘目录 |
| `$DSH_HOME/plugin-data/dsh-image-gen/uploads/` | 工作台里上传的参考图 / 视频 / 音频 |
| `$DSH_HOME/plugin-data/dsh-image-gen/images/` | 早期手工测试留下的图，不是默认落点 |
| `<工作区>/dsh-images/` | 对话里生成的图的默认位置 |

- **Key 是读，不是拷。** 用变量名引用时，请求时从进程环境或 `$DSH_HOME/.credentials.yaml` 现读，插件一个字节都不落盘；只有可选的「直接填 Key」会存进 `config.json`。
- **除预览外的路由都要求 DSH 浏览器会话。** 除 `image` / `media` / `upload-file` 三个供 `<img>` / `<video>` 直接加载的只读预览路由外，其余所有路由（包括 `GET` 读取配置、素材、任务、费用、回收站和模型列表，以及所有写操作）都先校验 DSH 连接服务的浏览器会话；服务判定未登录时返回 `401`。
- **预览路由按设计不带鉴权。** `image` 的 `?name=` 限定在插件自己的图片目录 + 严格文件名；`?path=` 只允许插件图片目录内的路径或素材库里已登记的图片文件（`.png/.jpg/.jpeg/.webp`，40MB 以内），不再能按任意绝对路径读取本机文件。`media?id=` 按素材 ID 流式读素材（支持 Range，`<video>` 可播）；`upload-file` 只读 `uploads/` 下 `up_` 开头随机命名的上传文件。它们只能通过 DSH web 服务自己的端口访问——别把这个端口暴露到你信任范围之外。
- **设置不会回显明文 Key。** `GET /config` 不返回 Key，只返回 `hasApiKey` 表示是否已保存；提交时留空会保留原 Key，只有显式传 `clearApiKey: true` 才会删除。损坏的 `config.json` 会返回可读错误，仍可在设置页重新填写覆盖。
- **上传按内容识别并限量。** 参考图 ≤15MB、视频 ≤16MB、音频 ≤8MB；上传后按文件头识别真实类型，声明类型不符会拒绝并说明原因。`generate` 内联参考请求体上限 30MB。
- **数据文件损坏不会被静默清空。** `assets.json` / `tasks.json` 读取失败或 JSON 损坏时，插件把原文件备份为 `*.corrupt-<时间戳>` 并报错，而不是用空列表覆盖；写入失败会回滚内存状态并报错。回收站清空时先删文件再删记录，文件被占用等失败项会保留在回收站供重试。
- **请求有超时和大小上限。** 生图请求 180s、图片下载 60s、创建视频 60s、查询 / 取消视频 30s、视频下载 300s；视频下载流式读取，超过 500MB 立即中止。超时会转成可读的中文提示，而不是一直挂起。
- 除了提示词、参考图 / 视频 / 音频和设置（发给你配置的那个接口），插件不上传任何东西。

### 已知限制

- **一次一张图 / 一条视频。** 要四张就是四次调用；视频是异步任务，工作台里可同时排队多条。
- **视频金额不估算。** 只记条数，不计入累计金额。
- **尺寸 / 分辨率要服务商支持。** 不支持的 `size` / `resolution` 会原样发过去，由接口报错。
- **去水印是请求字段**（`watermark: false`），不是后期修图。分辨率和清晰度原样，但服务商忽略该字段时仍然带水印。
- **按 token 计费的模型不计入累计金额**，只累加按张计费的。
- **界面目前只有中文**——pill、设置页、工作台、工具卡片、报错。
- **会话开关在内存里**：重启 DSH 或重开会话是关闭状态。
- 视频模型的具体能力（首尾帧、参考视频、音频、时长）以你配置的服务商为准，插件不拦截。

### 排错

| 现象 | 原因与处理 |
| --- | --- |
| 工具被拒：「生图/视频」开关未打开 | 本会话 pill 是关的，点一下（变绿）再试 |
| `HTTP 403 … ModelNotOpen` | 火山账号没开通该模型。去方舟控制台「模型广场」开通，或把服务切到 ModelGo |
| `找不到 API Key` | 变量名空着，或该名字不在环境变量和 `.credentials.yaml` 里。直接填 Key，或补上变量 |
| `生图 API 调用失败（HTTP 400）… watermark` | 已自动去掉 `watermark` 重试一次。仍失败说明是别的字段被拒，核对模型名 |
| 工具卡片有图、回复正文没有 | `displayMode` 是 `thinking` 或 `none`，改成 `both` |
| 模型下拉是空的 | **设置 → 模型** 里没有配好的服务；手填模型名即可 |
| `图片超过 40MB 上限` | 接口返回的图太大，换小一点的尺寸 |
| 视频一直 queued / 失败 | 到「媒体工作台」看任务队列和错误信息；确认视频模型名与服务商支持的能力 |

### 开发

```text
dsh-image-gen/
├── index.js          # 宿主：工具、会话授权 + guard、HTTP 路由、价格表、用量日志
├── engine.js         # 生图 / 视频请求构造与结果解析（Seedream 参考图、Seedance 任务协议）
├── store.js          # 素材库与视频任务存储（assets.json / tasks.json，兼容旧 usage 记录）
├── client.js         # 客户端：输入框 pill、设置页、工具卡片、媒体工作台整页
├── cordis.patch.yml  # 插进 profile 的插件行
├── test/             # 离线测试（不联网、不依赖 DSH 运行）
└── package.json
```

改 `client.js` 刷新 DSH 页面即生效；改 `index.js` 要重启 DSH 或重载插件（desktop profile 里改一下 `cordis.patch.yml` 可触发重新组合）。

本轮调研结论、审计问题、已完成项与后续路线图见 [OPTIMIZATION.md](OPTIMIZATION.md)（中文）；逐条变更见 [CHANGELOG.md](CHANGELOG.md)。

```sh
node --check index.js
node --check engine.js
node --check store.js
node --check client.js
npm test
```

`npm test` 跑离线用例（4 个独立脚本 + `node --test` 的 46 个用例）：设置页四种显示位置都在；工具结果给的是 DSH 形状的 image 块、从不是内联 base64；工具卡片 running / settled / error 三态；`displayMode` 控制正文内联提示；引擎的参考图 / 视频请求构造与响应解析、超时与下载上限；存储的损坏备份、写入失败回滚与任务 CAS；工作台 HTTP 路由（鉴权、配置脱敏、上传识别与限量、生图路径白名单、任务状态机、回收站清理、文件夹、归档等）；工作台客户端的搜索、多选、批量操作与快捷键。每个用例都用桩 `window` / `document` / `fetch` 加载真实的插件文件。

### License

MIT

---

<a id="en"></a>

## English

Generate images and videos inside DeepSeek Harness. Flip the **生图/视频** pill under the composer, say "draw an orange cat sleeping on a windowsill" or "turn this picture into a 5-second shot", and the result lands in the same reply. The **媒体工作台** (media workbench) in the sidebar puts generation, the task queue and the asset library on one page.

- **Five paths**: text-to-image, image-to-image (1–8 reference images), text-to-video, image-to-video (first / last frame / reference images), video-to-video.
- **The switch is per session, not global.** The composer pill belongs to the current session; while it is off the host rejects `generate_image` and `generate_video` outright.
- **Two entry points.** In chat there are three tools — `generate_image`, `generate_video`, `list_media_assets`; the workbench has forms that share the same config and the same asset library.
- **Asset library.** Folders (create / rename / delete / move), an archive box (archive / restore), and a zoomable image preview (previous / next, 1x–3x zoom, original, reveal in folder). Search across prompts, models, folders and media kinds; select cards or "select all current" to batch move, archive / restore or move to the recycle bin. Keyboard: `/` focuses search, `Ctrl/⌘+A` selects all current results, `Delete` moves the selection to the recycle bin (with confirmation), and `Esc` steps back.
- **The image shows up in the reply.** The tool result carries a DSH image content block plus one ready-to-copy markdown line, so the picture renders inline instead of behind a file path.
- **Files land in the workspace.** Images default to `<workspace>/dsh-images/`, videos to the workbench media directory; both can be redirected with `path`.
- **Cost is accounted for.** A built-in price table covers Seedream and the gpt-image family; unlisted models fall back to a per-image price. Videos are logged but not priced.
- **No watermark by default.** Requests carry `watermark: false`; if a provider rejects the field the plugin retries once without it instead of failing on an extra key.

### Requirements

- DeepSeek Harness `>=0.2.2-0 <0.3.0-0 || >=0.3.0-0 <0.4.0-0` (`engines.dsh`) and Node.js `>= 20`.
- An OpenAI Images compatible endpoint (images) and a video endpoint (ModelGo / Seedance, or a compatible Ark content-generation protocol) with a working key.
- No build step and no runtime dependencies — `index.js`, `engine.js`, `store.js` and `client.js` are the shipped form.

### Installation

Search for **生图** in the plugin market. Or install from the repository:

```sh
dsh plugin --profile web add github:AwenJackson/dsh-image-gen
```

Replace `web` with your profile name (`~/.dsh/profiles/<name>`). Every release also ships a prebuilt package — the one the market card installs:

```sh
dsh plugin --profile web add -w https://github.com/AwenJackson/dsh-image-gen/releases/latest/download/dsh-image-gen.tgz
```

Restart DSH afterwards: the host half is a cordis plugin loaded at startup.

### Setup

Everything lives on one page, **Settings → 生图 / 视频**:

| Field | Purpose |
| --- | --- |
| 图片服务 (provider) | Preset that fills the next fields: ModelGo (default), Volcengine Seedream, OpenAI, custom |
| API 地址 (baseURL) | API root without `/images/generations`, e.g. `https://api.modelgo.ai/v1` |
| 生图模型 (image model) | Any image model name. The dropdown lists models already configured under **Settings → Models**; typing a name works too |
| 视频模型 (video model) | Any video model name, default `doubao-seedance-2.0-fast` (ModelGo) |
| 凭据变量名 (credential variable) | Name of the credential to read, e.g. `MODE_GO_API_KEY` — resolved from the process environment, then `$DSH_HOME/.credentials.yaml` |
| 直接填 Key (inline key) | Optional, takes precedence over the variable name. Stored in the plugin's `config.json` in plain text, so prefer the variable |
| 默认尺寸 (default size) | `1024x1024` (default), `1024x1536`, `1536x1024`; empty lets the model decide |
| 视频分辨率 (video resolution) | Default `720p` (`480p` / `720p` / `1080p`) |
| 视频时长（秒） (video duration) | Default `5` (usually 4–15, some models up to 30) |
| 视频比例 (video ratio) | Default `16:9` (`9:16`, `1:1`, `4:3`, `3:4`, …) |
| 每张单价 (price per image) | Fallback estimate for models missing from the price table, default `0.20` CNY |
| 自动去除 AI 水印 (remove AI watermark) | On by default — sends `watermark: false` |
| 成图显示位置 (display mode) | `both` (default), `conversation`, `thinking`, `none` — see [Display modes](#display-modes) |
| 工作台输出目录 (workbench output dir) | Where the workbench writes images / videos; empty uses `$DSH_HOME/plugin-data/dsh-image-gen/media`; supports `~` |

**测试连接 (test connection)** calls `GET {baseURL}/models` with the key and reports the latency plus whether the configured model name is in the returned list. It generates nothing and costs nothing.

The default points at ModelGo's `doubao-seedream-5.0-flash` (images) and `doubao-seedance-2.0-fast` (video). Volcengine Ark works too, but the model has to be activated for your account under **Model Square** in the Ark console first; until then the API answers `ModelNotOpen` and the plugin says so in the error.

### Usage

#### In chat

1. Click the **生图/视频** pill at the bottom left of the composer — green dot means on.
2. Talk normally: "draw a watercolor cat", "restyle this photo as cyberpunk", "turn this picture into a 5-second 16:9 shot".
3. The image goes to the reply, the file goes to disk, the reply carries one line of cost.

The switch is per session and held in memory: a new conversation starts with it off.

#### The media workbench

Click **媒体工作台** in the sidebar. Three tabs:

- **生图 (image)**: text-to-image / image-to-image; references can be uploaded from disk or picked from the library; size, model and output path are editable. After submitting, a progress line appears and the result card lands below it (preview, model, size, cost, prompt) with "继续修改这张图" / "做成视频" / "查看详情" / "打开位置".
- **生视频 (video)**: text-to-video / image-to-video / video-to-video; image-to-video takes a first frame, last frame and reference images, video-to-video takes a reference video plus reference images; resolution, ratio, duration and model are editable. Duration can be picked from the common presets (5 / 8 / 10 / 15 / 30 s) or typed in (1–60 s). Tasks run asynchronously with a latest-result card, a queue, progress and cancel.
- **素材库 (library)**: a card grid. Each card can "图生图" / "做成视频" (jumps to the tab with the asset pre-filled as a reference), open "详情" (full prompt, parameters, references, file path), change folder, archive / restore, reveal in folder, or delete. The header has a search box (matches prompt, model, folder name and media kind), folder filters (create, rename, delete), type filters (all / image / video), the archive box and refresh. Search applies to both the grid and lightbox previous / next. Every card has a checkbox at the top-left; the bulk bar can "全选当前" (only the current filtered results), move to a folder, archive / unarchive, or move to the recycle bin, and it stays visible with no selection so the entry point is never hidden. Keyboard: `/` focuses search, `Esc` clears search / clears the selection (inside the search box it clears and blurs first), `Ctrl/⌘+A` selects all current results, `Delete` moves the selection to the recycle bin (after confirmation); inputs, selects and open modals do not have their keys intercepted. Clicking an image opens a lightbox: previous / next, zoom out / in (1x–3x), original, reveal, archive / restore, close (Esc, ← / → work too, and clicking anywhere outside the image closes it).

**Model pickers**: the model fields in the workbench and in settings fetch the model list from the provider's `/models` API with the configured API key and filter it by capability — text-to-image only lists models that support text-to-image, image-to-image only lists image-to-image models, and the same for text-to-video / image-to-video / video-to-video. When the provider returns no modality metadata the plugin falls back to matching model names; if the fetch fails, the field accepts a typed model name.

**Details & reuse**: the "查看详情" dialogs on tasks and assets show the full, untruncated prompt, model, parameters, references, task id and cost. "复用这条任务的参数" / "复用提示词和参数" fills the values back into the matching image or video form for another pass.

#### Tools

**`generate_image`**

| Parameter | Type | Description |
| --- | --- | --- |
| `prompt` | string, required | Subject, style, composition, colors, mood — the more specific the better |
| `referenceImages` | string[], optional | 1–8 references: local path, asset id (`ast_…`) or http(s) image URL; passing it switches to image-to-image |
| `size` | string, optional | `1024x1024`, `1024x1536`, `1536x1024`; empty uses the configured default |
| `model` | string, optional | Overrides the configured image model for this call |
| `path` | string, optional | Directory or file path; relative paths resolve against the session working directory, default `<workspace>/dsh-images/` |
| `keepWatermark` | boolean, optional | `true` keeps the watermark on this image even when the setting removes it |

Returns `paths` (absolute), `relativePaths`, `size`, `model`, `provider`, `billing`, `pricePerImage`, `cost`, an `image` attachment reference, `assetId`, `mode` (`t2i` / `i2i`), and `urls` when the provider returned remote addresses. One call produces one image; four images means four calls.

**`generate_video`** (async task; the tool waits for it before returning)

| Parameter | Type | Description |
| --- | --- | --- |
| `prompt` | string, required | Subject, motion, camera movement, scene, light, mood, sound |
| `firstFrame` | string, optional | First-frame image (path / asset id / URL) for image-to-video |
| `lastFrame` | string, optional | Last-frame image; with `firstFrame` it is a first/last-frame video |
| `referenceImages` | string[], optional | 1–4 reference images (character, style, scene) |
| `referenceVideo` | string, optional | Reference video (path / asset id / URL) for video-to-video |
| `referenceAudio` | string, optional | Reference audio |
| `resolution` | string, optional | `480p`, `720p`, `1080p` |
| `ratio` | string, optional | `16:9`, `9:16`, `1:1`, `4:3`, `3:4` |
| `duration` | number, optional | Seconds, usually 4–15, some models up to 30 |
| `model` | string, optional | Overrides the configured video model for this call |
| `path` | string, optional | Output location; defaults to the workbench output directory |
| `keepWatermark` | boolean, optional | `true` keeps the watermark |

Returns `taskId`, `assetId`, `paths`, `relativePaths`, `urls` (`/dsh-image-gen/media?id=…` streaming URLs), `mode` (`t2v` / `i2v` / `v2v`), `model`, `resolution`, `ratio`, `duration`, `billing: per-use`.

**`list_media_assets`** lists the library (`kind`: `all` / `image` / `video`, `limit` default 12, max 50) with id, kind, prompt, file and model so the model can reference an asset later in the conversation.

### Pricing

Prices come from the provider's public pricing pages (ModelGo, 2026-11). They feed the running total as estimates, not as a bill — trust the console.

| Model | Billing | Price used |
| --- | --- | --- |
| `doubao-seedream-5.5` | per image | ¥0.20 |
| `doubao-seedream-5.0-pro` | per image | ¥0.23 small / ¥0.46 large |
| `doubao-seedream-5.0-lite` | per image | ¥0.17 |
| `doubao-seedream-4.0` | per image | ¥0.15 |
| `doubao-seedream-5.0-flash*` | per image | ¥0.15 (estimate; ModelGo does not publish the exact price) |
| `gpt-image-*` | per token | not counted per image; replies say "check the console" |
| `gemini-*-image` | per token | same |

Anything else uses the configured **price per image**; no numbers are invented. Every image appends one line to `usage.jsonl` (time, session, model, size, unit price, cost, file), and the settings page shows totals for both the whole log and the current session. **Videos are not priced**: a successful video appends a line (`kind: 'video'`, model, resolution, duration, file, `cost: 0`) and the settings page only counts them.

### Display modes

| Value | Settings label (zh) | Behavior |
| --- | --- | --- |
| `both` | 会话正文 + 思考里都显示大图 | Inline in the reply **and** in the tool card (default) |
| `conversation` | 仅在会话正文显示 | Inline in the reply only |
| `thinking` | 仅在思考（已调用工具）里显示 | In the tool card only |
| `none` | 不显示大图（只留悬停预览） | No large image; DSH's own hover preview still works |

Inlining works through one line the tool result carries — `![生成的图片](<absolute path>)` — which the client renders as an image. With `thinking` or `none` that line is withheld from the model, so the reply stays textual.

### How the switch is enforced

The pill writes the session grant to the host (`POST /dsh-image-gen/state`). `tools.guard` checks that grant before every `generate_image` / `generate_video` call and rejects the call when the session's switch is off, with a readable message:

> 「生图/视频」开关未打开。请先在输入框下方点亮「生图/视频」按钮（变绿），再让我生成。

It is a guard, not a prompt: with the switch off the model cannot call the tool even if it decides to.

### Data and security

| Path | Contents |
| --- | --- |
| `$DSH_HOME/plugin-data/dsh-image-gen/config.json` | Settings, including any plain-text key entered under inline key |
| `$DSH_HOME/plugin-data/dsh-image-gen/usage.jsonl` | One JSON line per image / video |
| `$DSH_HOME/plugin-data/dsh-image-gen/assets.json` | Library index (file, prompt, model, folder, archive flag) |
| `$DSH_HOME/plugin-data/dsh-image-gen/tasks.json` | Video task records |
| `$DSH_HOME/plugin-data/dsh-image-gen/media/` | Default output directory for the workbench |
| `$DSH_HOME/plugin-data/dsh-image-gen/uploads/` | Reference images / videos / audio uploaded in the workbench |
| `$DSH_HOME/plugin-data/dsh-image-gen/images/` | Images from early manual testing; not the default output location |
| `<workspace>/dsh-images/` | Default location for images generated in chat |

- **Keys are read, not copied.** With a variable name the key is read from the process environment or `$DSH_HOME/.credentials.yaml` at request time and never written to disk by the plugin; only the optional inline key is stored in `config.json`.
- **Every route except the three previews requires the DSH browser session.** `image`, `media` and `upload-file` are read-only previews loaded directly by `<img>` / `<video>`; every other route — including the `GET`s for config, assets, tasks, cost, recycle bin and remote models, and all mutations — first checks the browser session on DSH's connection service and returns `401` when the service reports the request as unauthenticated.
- **Preview routes are unauthenticated by design.** `image` confines `?name=` to the plugin's own image directory with a strict filename; `?path=` only allows paths inside that directory or image files already registered in the asset library (`.png/.jpg/.jpeg/.webp`, up to 40 MB) — it can no longer read arbitrary local files by absolute path. `media?id=` streams an asset by id (Range supported so `<video>` plays); `upload-file` only serves randomly named `up_…` files under `uploads/`. They are only reachable on the DSH web server's own port — do not expose that port beyond people you trust.
- **Settings never echo the stored key.** `GET /config` never returns the key — it only reports `hasApiKey`. Submitting the field empty keeps the existing key, and only an explicit `clearApiKey: true` removes it. A corrupt `config.json` returns a readable error and can still be overwritten from the settings page.
- **Uploads are identified by content and size-capped.** Reference images ≤15 MB, video ≤16 MB, audio ≤8 MB. The real kind is sniffed from the file header; a declared-kind mismatch is rejected with a clear message. Inline reference bodies on `generate` are capped at 30 MB.
- **Corrupt data files are never silently wiped.** When `assets.json` / `tasks.json` cannot be read or fails to parse, the original is backed up as `*.corrupt-<timestamp>` and an error is returned instead of overwriting it with an empty list; a failed write rolls back the in-memory state and throws. Emptying the recycle bin deletes files before records, and any file that cannot be deleted stays in the recycle bin for a retry.
- **Requests have timeouts and size limits.** Image request 180s, image download 60s, video create 60s, video fetch / cancel 30s, video download 300s; video downloads are streamed and aborted past 500 MB. Timeouts become readable Chinese messages instead of hanging.
- Nothing is uploaded anywhere except the prompt, reference media and settings, to the endpoint you configured.

### Limitations

- **One image / one video per call.** Four images means four calls; video is an async task and the workbench can queue several.
- **Video cost is not estimated.** Only the count is tracked.
- **Sizes / resolutions must be supported by the provider.** An unsupported `size` / `resolution` is sent as-is and the API reports the error.
- **Watermark removal is a request field** (`watermark: false`), not post-processing. Resolution and sharpness stay untouched, but providers that ignore the field still watermark.
- **Token-billed models do not contribute to the running total**; only per-image billing is summed.
- **The UI is Chinese only** — pill, settings page, workbench, tool card, errors.
- The session switch lives in memory: restarting DSH or opening a new conversation starts it off.
- Which video capabilities (first/last frame, reference video, audio, duration) work depends on your provider; the plugin does not block them.

### Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Tool rejected: 「生图/视频」开关未打开 | This session's pill is off — click it (green) and retry |
| `HTTP 403 … ModelNotOpen` | The Volcengine account has not activated that model. Activate it under Model Square in the Ark console, or switch the provider to ModelGo |
| `找不到 API Key` | The variable name is empty, or missing from both the environment and `.credentials.yaml`. Enter the key inline or add the variable |
| `生图 API 调用失败（HTTP 400）… watermark` | The plugin already retried without `watermark`; a second failure means another field was rejected — check the model name |
| Image in the tool card but not in the reply | `displayMode` is `thinking` or `none`; set it to `both` |
| Empty model dropdown | No provider configured under **Settings → Models**; type the model name instead |
| `图片超过 40MB 上限` | The response image is too large; try a smaller size |
| Video stuck in queued / failed | Check the task queue and error in the media workbench; make sure the video model name and capabilities match your provider |

### Development

```text
dsh-image-gen/
├── index.js          # host: tools, session grant + guard, HTTP routes, price table, usage log
├── engine.js         # image / video request builders and response parsers (Seedream refs, Seedance tasks)
├── store.js          # asset library and video task storage (assets.json / tasks.json, legacy usage import)
├── client.js         # client: composer pill, settings page, tool cards, the media workbench page
├── cordis.patch.yml  # the plugin row inserted into the profile
├── test/             # offline tests (no network, no running DSH)
└── package.json
```

Edits to `client.js` show up after refreshing DSH; edits to `index.js` need a restart or a plugin reload (touching `cordis.patch.yml` in the desktop profile triggers a recomposition).

See [OPTIMIZATION.md](OPTIMIZATION.md) (Chinese) for the research findings, audit issues, completed work and roadmap; [CHANGELOG.md](CHANGELOG.md) lists every change.

```sh
node --check index.js
node --check engine.js
node --check store.js
node --check client.js
npm test
```

`npm test` runs the offline suite (4 standalone scripts + 46 `node --test` cases): the settings page offers all four display modes; the tool result is a DSH-shaped image block and never inline base64; the tool card covers running / settled / error; `displayMode` controls the inline hint in the rendered reply; the engine builds reference-image and video requests correctly and enforces timeouts / download caps; storage backs up corrupt files, rolls back failed writes and provides compare-and-set task updates; the workbench HTTP routes (auth, config redaction, upload sniffing and size limits, image path allow-list, task state machine, recycle-bin cleanup, folders, archive, …); and the workbench client's search, selection, batch actions and shortcuts. Each one loads the real plugin files against a stub `window` / `document` / `fetch`.

### License

MIT
