# dsh-image-gen 优化规划与变更说明

- 状态：本轮优化已实施，离线验证通过；待真实环境验收。
- 范围：插件 `dsh-image-gen@0.2.0`（图片 + 视频 + 工作台 + 素材库）。
- 说明：本文记录「为什么改、改了什么、还准备改什么」。逐条变更以 [CHANGELOG.md](CHANGELOG.md) 为准；使用说明见 [README.md](README.md)。

## 1. 调研与判断依据

2026-12 做了两类只读调研：DSH 官方插件文档，以及同类图像插件 / 成熟图像 API 的做法。调研记录中的关键事实：

- **发布与安装**：DSH 插件通过 `package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`，`engines.dsh` 会做 SemVer 校验；优先 npm 或预构建 tgz，GitHub 直装可能触发 `prepare` 安装脚本。参考 [DSH 发布文档](https://deepseek-harness.github.io/deepseek-harness/en/develop/basic/publish.md)。
- **UI 与工具边界**：界面只能通过 `ctx.slots.register()` / `inject()` 注入；工具注册走 `ctx.tools.register`，超时、重试、指标可用 `tools/execute` 包裹。参考 [扩展手册](https://deepseek-harness.github.io/deepseek-harness/reference/cookbook/extension-cookbook.md)。
- **安全边界**：DSH 沙箱约束模型与子进程的文件效果，不约束插件宿主代码；插件以 dsh 进程权限运行。因此插件自己的 HTTP 路由、文件读取与上游请求必须自己收口。参考 [沙箱说明](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/sandbox.md)。
- **同类产品**：社区同类 `dsh-image-gen` 已支持对话内批量出图（单次上限约 10 张）、失败隔离、1–4 张候选、历史版本、严格下载校验；成熟图像 API 支持 `n` 多图、质量 / 尺寸 / 格式参数、流式中间图与多轮编辑；ComfyUI 的任务接口把提交、排队、中断、历史分开。
- **费用与标识**：OpenAI、Google 等 API 的能力与计费分层明显；图像标识与水印的默认行为涉及服务条款与合规，不能只按「去水印」做默认。

由此得到的优先级判断：**安全与数据完整性 > 任务可靠性与超时 > 批量 / 费用闸门 > 体验增强 > 多模型对比与版本树**。画布、局部重绘、模板库等属于后续差异化，不应先于可靠性。

> 外部产品事实以调研时的公开文档为准，会随版本变化；本插件不依赖这些事实做运行时判断。

## 2. 现状审计：问题与处理结果

| 级别 | 审计发现 | 本轮处理 | 状态 |
| --- | --- | --- | --- |
| P0 | `GET /config` 等读接口不校验会话，直接返回完整配置与明文 API Key | 所有非预览路由统一校验 DSH 浏览器会话；`GET /config` 与保存响应只返回 `hasApiKey`；空 Key 字段保留原值，只有 `clearApiKey: true` 才删除 | 已完成 |
| P0 | `GET /image?path=` 可读取任意绝对路径的图片 | 收紧为白名单：插件图片目录内，或素材库已登记的图片；响应加 `nosniff` | 已完成 |
| P1 | 视频轮询先取前 30 条再过滤终态，旧活跃任务可能永远轮不到；`/tasks` 串行等待上游与下载 | 先筛活跃、按 `lastCheckedAt` 排序、并发刷新；`GET /tasks` 立即返回已存列表，刷新在后台进行；同任务 single-flight | 已完成 |
| P1 | 取消 / 删除与轮询下载竞态：迟到的轮询可能覆盖 `cancelled`，取消响应可能覆盖已成功状态 | 任务写入改为带守卫的 `updateIf`；下载完成前后多次复核活跃状态，提交失败时回滚素材记录、文件与用量；取消同样用守卫 | 已完成 |
| P1 | 上游 fetch 无超时；视频先整包读入再检查 500MB，deadline 只在轮询间隔生效 | 生图 180s、图片下载 60s、视频创建 60s、轮询 / 取消 30s、视频下载 300s；视频改为流式读取并支持 `content-length` 预检与流中超限中止 | 已完成 |
| P1 | 存储层把任意读取 / 解析错误当空库，写失败静默；坏 JSON 会被空库覆盖 | 仅 `ENOENT` 回退为空；损坏文件先备份 `*.corrupt-<timestamp>` 并报错；写失败回滚内存并上抛；原子写保留 | 已完成 |
| P1 | 上传只看扩展名、限额与生成接口不一致、伪造类型可进入生成阶段 | 按文件头识别真实类型并校验声明 kind；图片 15MB、视频 16MB、音频 8MB；`generate` 内联请求体 30MB | 已完成 |
| P2 | 永久删除先删记录再删文件，删文件失败会留下孤儿 | 回收站清空改为先删文件；被占用 / 无权限的文件保留记录并返回 `409` 与失败 ID；共享文件只在实际无活跃记录时删除 | 已完成 |
| P2 | 工作台无活跃任务仍定时拉 `/tasks`；超过参考图上限时静默丢弃却提示已添加 | 仅在有活跃任务时轮询；参考图上限给出明确提示 | 已完成（客户端） |
| P2 | `/media?id=` 对软删除素材仍可读 | 暂未收紧：回收站卡片仍需预览缩略图。属有意取舍，后续可改为带短期令牌的回收站预览 | 暂缓 |
| P2 | `image?path=` 白名单包含回收站素材 | 暂未收紧：避免旧会话里的图片立即失效。后续随素材访问令牌一起设计 | 暂缓 |

## 3. 本轮交付

### 安全与配置

- 统一浏览器会话校验（`browserSession` / `guardedMutation` 覆盖 GET 与写操作）。
- 配置脱敏、保留 Key、显式清除；损坏配置可重填覆盖。
- 图片路径白名单；上传 magic bytes 识别与限额；`generate` 内联体限额。
- 预览路由仍保持无鉴权（`image` / `media` / `upload-file`），README 中已明确这是设计取舍。

### 数据与任务可靠性

- `store.js`：损坏备份、原子写、失败回滚、`removeFile` 区分 `ENOENT` 与真实失败、任务 `updateIf` 条件更新。
- `engine.js`：请求超时、流式下载上限、可读错误文案。
- `index.js`：single-flight 轮询、非阻塞 `/tasks`、CAS 守卫、取消竞态、下载后提交失败回滚、回收站先文件后记录。

### 工作台体验

- 素材库搜索（提示词 / 模型 / 文件夹 / 类型）、多选、批量移动 / 归档 / 删除、键盘快捷键。
- 结果区与详情区：继续修改、做成视频、查看详情、打开位置、复用参数。
- 按 provider 能力列出图片 / 视频模型，视频时长预设，取消不支持时的明确状态。
- 修复详情提示词被裁剪、参考图上限提示、无活跃任务空轮询等问题。

### 文档与测试

- [README.md](README.md) 中英文同步更新：新行为、安全边界、数据完整性、测试说明。
- [CHANGELOG.md](CHANGELOG.md) 记录本轮 Added / Changed / Fixed。
- 新增 `test/store.test.mjs` 与 `test/workbench-client.test.mjs`；扩展 `test/engine.test.mjs` 与 `test/workbench-api.test.mjs`。
- 当前离线验证：`npm run check` 通过；`npm test` 通过（4 个独立脚本 + 46 个 `node --test` 用例）。

## 4. 下一阶段路线图

### 第一优先：让用户「敢连续用」

1. **对话内批量出图**：为 `generate_image` 增加 `prompts[]` 或 `count`（建议单次上限 4–10），宿主并发池 2–3，逐项容错并汇总「成功 X/Y + 失败原因」。复用现有引擎，聚合多个 image 块。
2. **费用闸门与预算**：提交前展示预估；批量 / 视频超阈值需确认；会话与月度软预算；token 计费模型明确标「未计入」，尽量回填上游 usage。当前视频只记 `per-use` 与成本 0，无法做预算约束。
3. **凭据治理**：默认引导用凭据变量名；明文 Key 存 `config.json` 是现状，后续可迁移到 DSH Credentials 或要求显式确认；配置导出 / 备份时默认剔除 Key。
4. **真实环境验收**：至少覆盖一次生图、一次图生图、一次视频任务、取消、回收站清空与恢复；确认真实上游的错误码 / 超时 / 限流文案与桩测试一致。

### 第二优先：质量与差异化

5. **统一任务状态机与恢复**：图片与视频共用任务记录（id、幂等键、attempts、errorClass、cancelRequested）；429 / 5xx 指数退避并尊重 `Retry-After`；重启后恢复未完成任务。
6. **能力矩阵**：按 provider + model 校验尺寸 / 比例 / 参考图张数 / 视频模式 / 时长，提交前拦截并给降级建议；`/models` 元数据优先，名称推断兜底。
7. **版本与收藏**：素材增加 `parentId` / revision，重新生成不覆盖旧版本；收藏、标签与按血缘浏览。
8. **提示词模板与对比**：内置风格模板 JSON；同 Prompt 多模型对比、1–4 张候选，选中才入库。

### 第三优先：体验与合规

9. **i18n 与无障碍**：界面抽文案到 `locale`（至少中 / 英）；图片 `alt` 用提示词摘要，进度区 `aria-live`，预览弹窗补焦点陷阱。
10. **水印默认策略**：当前默认关闭水印并支持 `keepWatermark`。需产品 / 法务确认默认值；若保留现状，至少在界面与 README 明示服务商条款与生成内容标识要求。
11. **流式进度**：支持中间图的渠道接 `partial_images`；视频显示阶段与队列位置，而非只有 running。
12. **发布工程**：每版附 tgz + SHA256，固定 `engines.dsh`，市场索引 `LocalizedText` 至少含 `en`。

### 暂缓 / 不做

- 无限画布、局部重绘、GIF 逐帧编辑、多订阅免 Key、ComfyUI 工作流管理：价值高但成本与维护面大，等批量、持久化、安全收口后再评估。
- 回收站媒体访问令牌：与 `/media`、`image?path=` 的软删除收紧一起做，避免破坏回收站缩略图与旧会话。

## 5. 验收标准与风险

**本轮完成标准（已满足）**

- 安全：未登录访问非预览路由返回 401；配置响应不含 Key；任意路径图片读取被拒绝；伪造类型 / 超限上传被拒绝。
- 可靠性：损坏 JSON 不丢原文件；写失败不展示假数据；慢轮询不阻塞 `/tasks`；取消 / 删除后迟到下载不产生素材或用量记录。
- 体验：素材库可搜索、多选、批量操作与键盘操作；无活跃任务不轮询；详情与结果区可用。
- 文档：README、CHANGELOG、本规划文档与测试数量一致。

**尚未验证 / 风险**

- 没有发起真实生图 / 视频 API 请求；真实上游的错误结构、限流、超时表现仍可能和桩不同。
- 工作台客户端测试基于 DOM 桩，未在真实浏览器中人工点验视觉与交互。
- 上传目前仍是整包读入内存（上限 8–16MB，风险可控），未做流式落盘。
- 明文 Key 仍在 `config.json`；本轮只保证不回显、不误删，未迁移存储。
- 软删除素材仍可通过预览路由访问；这是回收站缩略图与旧会话兼容的取舍，不是遗漏。

## 6. 参考来源

- DSH 发布：https://deepseek-harness.github.io/deepseek-harness/en/develop/basic/publish.md
- DSH 插件市场：https://deepseek-harness.github.io/deepseek-harness/guide/plugin-market.md
- DSH 扩展手册：https://deepseek-harness.github.io/deepseek-harness/reference/cookbook/extension-cookbook.md
- DSH 插槽：https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/slots.md
- DSH 沙箱：https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/sandbox.md
- 同类插件（社区 `shanliuling/dsh-image-gen`）：https://dshplugin.online/plugins/shanliuling--dsh-image-gen
- OpenAI Image API：https://developers.openai.com/zh-Hans/api/docs/guides/image-generation
- Google 图像模型：https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite-image.md.txt
- ComfyUI 通信路由：https://docs.comfy.org/development/comfyui-server/comms_routes
- WCAG 图片替代文本：https://w3c.github.io/wcag/techniques/failures/F65
