/**
 * dsh-image-gen — host half.
 *
 * Registers the `generate_image` tool (OpenAI Images compatible: 火山 Seedream,
 * ModelGo, OpenAI, or any self-filled baseURL), serves the pill/state/settings
 * routes, and gates the tool behind the composer "生图" switch (a session grant
 * recorded by the client and enforced with `tools.guard`).
 *
 * Fail-open every step: a missing service means the feature is absent, never a
 * broken session.
 */

import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

export const name = 'image-gen'

export const PACKAGE_ID = 'dsh-image-gen'
const SLOT_ROUTE = '/dsh-image-gen'

/** DSH home directory: `DSH_HOME`, else `~/.dsh`. */
function dshHome() {
  const env = process.env.DSH_HOME
  if (typeof env === 'string' && env.trim() !== '') return env
  const home = process.env.USERPROFILE || process.env.HOME || homedir()
  return join(home, '.dsh')
}

const DATA_DIR = join(dshHome(), 'plugin-data', PACKAGE_ID)
const IMAGE_DIR = join(DATA_DIR, 'images')
const CONFIG_FILE = join(DATA_DIR, 'config.json')
const CRED_FILE = join(dshHome(), '.credentials.yaml')
const IMAGE_URL_PREFIX = SLOT_ROUTE + '/image'
const MAX_IMAGE_BYTES = 40 * 1024 * 1024
const MAX_GRANT_ENTRIES = 2000

/** Provider templates. Selecting one fills baseURL/model/apiKeyEnv in the settings page. */
const PROVIDERS = {
  modelgo: {
    label: 'ModelGo（开箱即用）',
    baseURL: 'https://api.modelgo.ai/v1',
    model: 'doubao-seedream-5.0-flash',
    apiKeyEnv: 'MODE_GO_API_KEY',
  },
  huoshan: {
    label: '火山 Seedream（需先在方舟控制台开通模型）',
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seedream-5-5-261028',
    apiKeyEnv: 'HUOSHAN_API_KEY',
  },
  openai: {
    label: 'OpenAI',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-image-2',
    apiKeyEnv: 'OPENAI_API_KEY',
  },
  custom: {
    label: '自定义',
    baseURL: '',
    model: '',
    apiKeyEnv: '',
  },
}

const DEFAULT_CONFIG = () => ({
  provider: 'modelgo',
  baseURL: PROVIDERS.modelgo.baseURL,
  model: PROVIDERS.modelgo.model,
  apiKeyEnv: PROVIDERS.modelgo.apiKeyEnv,
  apiKey: '',
  size: '1024x1024',
  pricePerImage: 0.2,
  removeWatermark: true,
  displayMode: 'both',
})

/** 成图显示位置：both=会话正文+工具卡片，conversation=仅正文，thinking=仅工具卡片，none=只留悬停预览。 */
const DISPLAY_MODES = ['both', 'conversation', 'thinking', 'none']

/** 最近一次执行时读到的显示设置；render 是同步的，用它决定要不要给模型正文内联图片的写法。 */
let lastDisplayMode = 'both'

/** Runtime state: session grants live in memory; the default comes from disk. */
const state = {
  grants: new Map(),
  defaultEnabled: false,
}

/* ------------------------------------------------------------------------- *
 * small helpers
 * ------------------------------------------------------------------------- */

function log(...args) {
  try {
    console.error('[dsh-image-gen]', ...args)
  } catch {
    /* nothing to do */
  }
}

function asString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

/** Read `~/.dsh/.credentials.yaml` into a flat name→value map (minimal YAML). */
function readCredentials() {
  try {
    const text = readFileSync(CRED_FILE, 'utf8')
    const out = {}
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line)
      if (!m) continue
      let v = m[2].trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      out[m[1]] = v
    }
    return out
  } catch {
    return {}
  }
}

function credentialValue(envName) {
  if (typeof envName !== 'string' || envName === '') return ''
  const fromProcess = typeof process.env[envName] === 'string' ? process.env[envName] : ''
  if (fromProcess !== '') return fromProcess
  return asString(readCredentials()[envName])
}

async function loadConfig() {
  try {
    const raw = await readFile(CONFIG_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    const defaults = DEFAULT_CONFIG()
    return {
      provider: asString(parsed?.provider, defaults.provider),
      baseURL: asString(parsed?.baseURL, defaults.baseURL),
      model: asString(parsed?.model, defaults.model),
      apiKeyEnv: asString(parsed?.apiKeyEnv, defaults.apiKeyEnv),
      apiKey: asString(parsed?.apiKey, defaults.apiKey),
      size: asString(parsed?.size, defaults.size),
      pricePerImage: normalizePrice(parsed?.pricePerImage, defaults.pricePerImage),
      removeWatermark: parsed?.removeWatermark !== false,
      displayMode: normalizeDisplayMode(parsed?.displayMode),
    }
  } catch {
    return DEFAULT_CONFIG()
  }
}

function normalizePrice(value, fallback = 0.2) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback
}

function normalizeDisplayMode(value) {
  return DISPLAY_MODES.includes(value) ? value : 'both'
}

async function saveConfig(next) {
  const defaults = DEFAULT_CONFIG()
  const clean = {
    provider: PROVIDERS[next?.provider] ? next.provider : defaults.provider,
    baseURL: asString(next?.baseURL, defaults.baseURL).trim(),
    model: asString(next?.model, defaults.model).trim(),
    apiKeyEnv: asString(next?.apiKeyEnv, defaults.apiKeyEnv).trim(),
    apiKey: asString(next?.apiKey, '').trim(),
    size: asString(next?.size, defaults.size).trim() || defaults.size,
    pricePerImage: normalizePrice(next?.pricePerImage, defaults.pricePerImage),
    removeWatermark: next?.removeWatermark !== false,
    displayMode: normalizeDisplayMode(next?.displayMode),
  }
  if (clean.baseURL === '') throw new Error('baseURL 不能为空')
  if (clean.model === '') throw new Error('模型名不能为空')
  await mkdir(DATA_DIR, { recursive: true })
  await writeFile(CONFIG_FILE, JSON.stringify(clean, null, 2) + '\n', 'utf8')
  return clean
}

function sessionIdOf(agent) {
  const session = agent?.session
  if (session !== null && session !== undefined && typeof session.id === 'string') return session.id
  return typeof agent?.id === 'string' ? agent.id : null
}

function rememberGrant(sessionId, enabled) {
  state.grants.delete(sessionId)
  state.grants.set(sessionId, enabled === true)
  while (state.grants.size > MAX_GRANT_ENTRIES) {
    const oldest = state.grants.keys().next().value
    if (typeof oldest !== 'string') break
    state.grants.delete(oldest)
  }
}

function grantedForSessionId(sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return false
  const explicit = state.grants.get(sessionId)
  return explicit === undefined ? state.defaultEnabled : explicit
}

function grantedForAgent(agent) {
  const sessionId = sessionIdOf(agent)
  if (sessionId === null) return false
  return grantedForSessionId(sessionId)
}

/* ------------------------------------------------------------------------- *
 * the image API call
 * ------------------------------------------------------------------------- */

/**
 * Call a provider's `/images/generations` (OpenAI Images shape) and return the
 * image bytes. 火山的 ark 域名与 ModelGo 的 v1 都走同一路径。
 * `options.removeWatermark`：true（默认）时向服务端要求不加水印（watermark:false）；
 * 服务端不支持该参数时自动去掉重试一次，不会因为多传参数而失败。
 */
async function callImages(config, prompt, size, model, options = {}) {
  const baseURL = asString(config.baseURL).replace(/\/+$/, '')
  if (baseURL === '') throw new Error('尚未配置生图 API 地址，请到「设置 → 生图」里填写')
  const apiKey = asString(config.apiKey) || credentialValue(config.apiKeyEnv)
  if (apiKey === '') {
    throw new Error(
      `找不到 API Key：设置页的 Key 为空，凭据文件里也没有 ${config.apiKeyEnv || '（未指定变量名）'}。请到「设置 → 生图」填写，或先在「设置 → 模型」里配好对应的 Key。`,
    )
  }
  const url = baseURL + '/images/generations'
  const removeWatermark = options.removeWatermark !== undefined ? options.removeWatermark === true : config.removeWatermark !== false
  const body = {
    model: model || config.model,
    prompt,
    n: 1,
    size: size || config.size || '1024x1024',
    response_format: 'b64_json',
    watermark: !removeWatermark,
  }
  const send = async (payload) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify(payload),
    })
    const text = await response.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      json = null
    }
    return { response, text, json }
  }
  let attempt = await send(body)
  // 有些服务商不认识 watermark 参数会 400；去掉它再试一次，不影响出图。
  if (!attempt.response.ok && /watermark|unknown|unexpected|invalid\s*(param|field|argument)|extra\s*(param|field)/i.test(attempt.text)) {
    const retryBody = { ...body }
    delete retryBody.watermark
    attempt = await send(retryBody)
  }
  const { response, text, json } = attempt
  if (!response.ok) {
    const message = json?.error?.message || json?.message || text.slice(0, 400) || `HTTP ${response.status}`
    const code = json?.error?.code || ''
    const hint =
      code === 'ModelNotOpen' || /ModelNotOpen|not activated/i.test(message)
        ? '（火山账号还没开通这个模型：去火山方舟控制台「模型广场」开通/授权后重试，或改用 ModelGo）'
        : ''
    throw new Error(`生图 API 调用失败（HTTP ${response.status}）：${message}${hint}`)
  }
  const item = json?.data?.[0]
  if (!item) throw new Error('生图 API 没有返回 data[0]')
  let bytes = null
  if (typeof item.b64_json === 'string' && item.b64_json !== '') {
    bytes = Buffer.from(item.b64_json, 'base64')
  } else if (typeof item.url === 'string' && item.url !== '') {
    const fetched = await fetch(item.url)
    if (!fetched.ok) throw new Error(`下载生成的图片失败（HTTP ${fetched.status}）`)
    bytes = Buffer.from(await fetched.arrayBuffer())
  }
  if (!bytes || bytes.length === 0) throw new Error('生图 API 返回里没有图片数据')
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('生成的图片超过 40MB 上限')
  return bytes
}

function sniffImageType(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' }
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' }
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' }
  }
  return { ext: 'png', mime: 'image/png' }
}

/* ------------------------------------------------------------------------- *
 * output location + cost ledger
 * ------------------------------------------------------------------------- */

const USAGE_FILE = join(DATA_DIR, 'usage.jsonl')
const DEFAULT_IMAGE_DIR = 'dsh-images'

/**
 * Decide where a generated image goes. `requested` is what the model passed
 * (a directory or a file path); `cwd` is the session working directory.
 */
function resolveOutputDir(cwd, requested) {
  const base = typeof cwd === 'string' && cwd !== '' ? cwd : process.cwd()
  const raw = typeof requested === 'string' ? requested.trim() : ''
  if (raw === '') return { dir: join(base, DEFAULT_IMAGE_DIR), base }
  const target = isAbsolute(raw) ? raw : join(base, raw)
  const looksLikeFile = /[^\\/]\.[A-Za-z0-9]{1,8}$/.test(raw) && !/[\\/]$/.test(raw)
  return { dir: looksLikeFile ? dirname(target) : target, base }
}

async function appendUsage(record) {
  try {
    await mkdir(DATA_DIR, { recursive: true })
    await appendFile(USAGE_FILE, JSON.stringify(record) + '\n', 'utf8')
  } catch (error) {
    log('usage ledger write failed:', error)
  }
}

async function readUsage() {
  try {
    const text = await readFile(USAGE_FILE, 'utf8')
    return text
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '')
      .map((line) => {
        try {
          return JSON.parse(line)
        } catch {
          return null
        }
      })
      .filter(Boolean)
  } catch {
    return []
  }
}

function summarize(entries) {
  const out = { count: 0, cost: 0 }
  for (const entry of entries) {
    out.count += 1
    out.cost += Number(entry?.cost) || 0
  }
  out.cost = Math.round(out.cost * 100) / 100
  return out
}

/* ------------------------------------------------------------------------- *
 * model price table
 *
 * 生图模型有两种计费方式：按张（Seedream 系）和按 token（gpt-image、gemini
 * image 系）。这里只收录有公开口径的价格；查不到的模型如实说「未收录」，
 * 由设置里的「每张单价」兜底，不编造数字。
 * ------------------------------------------------------------------------- */

const MODEL_PRICES = [
  {
    match: /^doubao-seedream-5\.5$/i,
    billing: 'per-image',
    price: 0.2,
    note: '约 ¥0.2/张',
    source: 'ModelGo 定价页（2026-11）',
  },
  {
    match: /^doubao-seedream-5\.0-pro$/i,
    billing: 'per-image',
    price: 0.23,
    note: '小图 $0.0323/张（约 ¥0.23）、大图 $0.0645/张（约 ¥0.46）',
    source: 'ModelGo 定价页（2026-11）',
  },
  {
    match: /^doubao-seedream-5\.0-lite$/i,
    billing: 'per-image',
    price: 0.17,
    note: '$0.0243/张（约 ¥0.17）',
    source: 'ModelGo 定价页（2026-11）',
  },
  {
    match: /^doubao-seedream-4\.0$/i,
    billing: 'per-image',
    price: 0.15,
    note: '$0.0209/张（约 ¥0.15）',
    source: 'ModelGo 定价页（2026-11）',
  },
  {
    match: /^doubao-seedream-5\.0-(flash)?\d*/i,
    billing: 'per-image',
    price: 0.15,
    note: 'ModelGo 未公开精确价，按 ¥0.15/张估算（以控制台账单为准）',
    source: '估算，手动可改',
  },
  {
    match: /gpt-image/i,
    billing: 'per-token',
    note: '按 token 计费：文本输入、图像输出分别计价，单价见 ModelGo 控制台',
    source: 'ModelGo 文档：按 token 计费',
  },
  {
    match: /gemini.*image|image.*gemini|gemini-3/i,
    billing: 'per-token',
    note: '按 token 计费（Google 口径），单价见控制台',
    source: 'Google / ModelGo 控制台',
  },
]

function pickPrice(model, config) {
  const name = typeof model === 'string' ? model.trim() : ''
  for (const entry of MODEL_PRICES) {
    if (name !== '' && entry.match.test(name)) {
      return {
        model: name,
        matched: true,
        billing: entry.billing,
        currency: 'CNY',
        price: entry.billing === 'per-image' ? entry.price : null,
        note: entry.note,
        source: entry.source,
      }
    }
  }
  return {
    model: name,
    matched: false,
    billing: 'per-image',
    currency: 'CNY',
    price: null,
    note: '未收录该模型的官方价格，按设置里的「每张单价」估算；可在「每张单价」里改成实际价格',
    source: '手动估价',
    fallbackPerImage: normalizePrice(config?.pricePerImage, 0.2),
  }
}

/* ------------------------------------------------------------------------- *
 * DSH 已配置的 provider（读 profile 的 cordis.patch.yml，不硬编码模型）
 * ------------------------------------------------------------------------- */

function isImageModelName(name) {
  if (typeof name !== 'string' || name.trim() === '') return false
  return /seedream|image|dall-?e|flux|midjourney|imagen|banana|gpt-image|hunyuan|kolors|wanx|t2i|stable|sd[0-9]|logo/i.test(name)
}

function unquoteYaml(value) {
  const text = String(value ?? '').trim()
  if (text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'")
  if (text.startsWith('"') && text.endsWith('"')) {
    return text
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\n/g, '\n')
  }
  return text
}

function parseProviders(text) {
  const out = []
  let inProviders = false
  let providersIndent = -1
  let current = null
  let providerIndent = -1
  let inModels = false
  let modelIndent = -1
  let currentModel = null
  let modelFieldIndent = -1
  let inInputList = false
  let inputListIndent = -1
  let lastKey = ''

  const keyValue = (line) => {
    const match = /^([A-Za-z0-9_.$-]+)\s*:\s*(.*)$/.exec(line)
    if (match === null) return null
    return { key: match[1], value: match[2].trim() }
  }

  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.replace(/\t/g, '  ')
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    const indent = line.length - line.trimStart().length
    const trimmed = line.trim()

    if (!inProviders) {
      if (/^providers\s*:\s*$/.test(trimmed)) {
        inProviders = true
        providersIndent = indent
      }
      continue
    }

    if (indent <= providersIndent) {
      inProviders = false
      inModels = false
      current = null
      currentModel = null
      continue
    }

    if (current === null) {
      // provider 头：`huoshan:` 这种「key 后只有空白」的行
      if (/^[A-Za-z0-9_.-]+\s*:\s*$/.test(trimmed)) {
        const match = /^([A-Za-z0-9_.-]+)\s*:\s*$/.exec(trimmed)
        if (match !== null) {
          current = { id: match[1], models: [] }
          out.push(current)
          providerIndent = indent
        }
      }
      continue
    }

    // 下一个 provider 头（与当前 provider 头同缩进）
    if (indent === providerIndent && /^[A-Za-z0-9_.-]+\s*:\s*$/.test(trimmed)) {
      const match = /^([A-Za-z0-9_.-]+)\s*:\s*$/.exec(trimmed)
      if (match !== null) {
        current = { id: match[1], models: [] }
        out.push(current)
        currentModel = null
        inModels = false
        lastKey = ''
      }
      continue
    }

    // 进入 models 区块
    if (/^models\s*:\s*$/.test(trimmed)) {
      inModels = true
      modelIndent = indent
      currentModel = null
      continue
    }

    if (inModels) {
      if (indent < modelIndent) {
        inModels = false
        currentModel = null
        continue
      }

      // input 的子列表：`- text` / `- image` 不是模型
      if (inInputList && indent > inputListIndent) {
        if (trimmed.startsWith('- ')) continue
        inInputList = false
      }

      // 模型对象项：`- id: xxx`
      const objectItem = /^-\s+([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(trimmed)
      if (objectItem !== null && objectItem[1] === 'id') {
        currentModel = { id: unquoteYaml(objectItem[2]) }
        current.models.push(currentModel)
        modelFieldIndent = indent
        lastKey = 'id'
        inInputList = false
        continue
      }

      // 纯值列表项：`- doubao-seedream-5.5`（独立模型 id）
      if (trimmed.startsWith('- ')) {
        const plain = trimmed.slice(2).trim()
        if (plain !== '' && !plain.includes(':') && /\s/.test(plain) === false) {
          current.models.push({ id: unquoteYaml(plain) })
          currentModel = null
          lastKey = ''
        }
        continue
      }

      // 模型对象的字段行
      if (currentModel !== null && indent > modelFieldIndent) {
        const kv = keyValue(trimmed)
        if (kv !== null) {
          lastKey = kv.key
          if (kv.key === 'name') currentModel.name = unquoteYaml(kv.value)
          else if (kv.key === 'input') {
            currentModel.input = unquoteYaml(kv.value)
            inInputList = kv.value === ''
            inputListIndent = indent
          }
        }
        continue
      }
      continue
    }

    // provider 级字段
    const kv = keyValue(trimmed)
    if (kv === null) continue
    if (indent > providerIndent + 3) continue
    if (kv.key === 'baseURL') current.baseURL = unquoteYaml(kv.value)
    else if (kv.key === 'apiKeyEnv') current.apiKeyEnv = unquoteYaml(kv.value)
    else if (kv.key === 'displayName') current.label = unquoteYaml(kv.value)
  }

  return out
}

async function readDshProviders() {
  const fallback = () => {
    const out = []
    for (const [id, preset] of Object.entries(PROVIDERS)) {
      if (id === 'custom') continue
      out.push({
        id,
        label: preset.label,
        baseURL: preset.baseURL,
        apiKeyEnv: preset.apiKeyEnv,
        models: [{ id: preset.model }],
        origin: 'builtin',
      })
    }
    return out
  }
  try {
    const profilesRoot = join(dshHome(), 'profiles')
    const profiles = await readdir(profilesRoot, { withFileTypes: true }).catch(() => [])
    const found = []
    for (const profile of profiles) {
      if (!profile.isDirectory()) continue
      if (profile.name === 'desktop') {
        const patchFile = join(profilesRoot, profile.name, 'cordis.patch.yml')
        const text = await readFile(patchFile, 'utf8').catch(() => '')
        if (text === '') continue
        const parsed = parseProviders(text)
        for (const provider of parsed) {
          found.push({
            id: provider.id,
            label: provider.label || provider.id,
            baseURL: provider.baseURL || '',
            apiKeyEnv: provider.apiKeyEnv || '',
            models: Array.isArray(provider.models) ? provider.models : [],
            origin: 'dsh',
          })
        }
      }
    }
    return found.length > 0 ? found : fallback()
  } catch {
    return fallback()
  }
}

function listModelIds(provider) {
  if (!provider || !Array.isArray(provider.models)) return []
  return provider.models
    .map((model) => (typeof model === 'string' ? model : model?.id))
    .filter((id) => typeof id === 'string' && id.trim() !== '')
}

/* ------------------------------------------------------------------------- *
 * tool registration
 * ------------------------------------------------------------------------- */

function resolveService(ctx, rootCtx, name) {
  for (const scope of [ctx, rootCtx]) {
    try {
      if (typeof scope?.get === 'function') {
        const found = scope.get(name)
        if (found !== null && found !== undefined) return found
      }
    } catch {
      /* service not mounted in this scope */
    }
  }
  return null
}

/**
 * 把生成好的字节交给宿主附件服务登记，拿到 DSH 认可的 ImageAttachmentRef。
 * DSH 的 image 内容块只认 { type, attachment }，没有登记过的图片无法渲染。
 */
async function saveImageAttachment(ctx, rootCtx, bytes, sniffed, fileName) {
  try {
    const attachments = resolveService(ctx, rootCtx, 'attachments')
    if (!attachments || typeof attachments.saveImage !== 'function') return null
    const ref = await attachments.saveImage({ data: bytes, mediaType: sniffed.mime, name: fileName })
    if (!ref || typeof ref.attachmentId !== 'string') return null
    if (typeof ref.width !== 'number' || typeof ref.height !== 'number') return null
    return {
      attachmentId: ref.attachmentId,
      mediaType: typeof ref.mediaType === 'string' ? ref.mediaType : sniffed.mime,
      bytes: typeof ref.bytes === 'number' ? ref.bytes : bytes.length,
      width: ref.width,
      height: ref.height,
      name: typeof ref.name === 'string' ? ref.name : fileName,
    }
  } catch (error) {
    log('image attachment save failed:', error)
    return null
  }
}

function registerTool(ctx, rootCtx) {
  try {
    if (typeof ctx?.tools?.register !== 'function') return null
    const dispose = ctx.tools.register({
      name: 'generate_image',
      description:
        '根据文字提示词生成图片（OpenAI Images 兼容接口）。当用户要求画图、生成图片、做海报、给文章配图时调用。生成的图片默认保存到当前工作区的 dsh-images/ 目录；如果用户指定了存放位置，把那个位置传给 path 参数。默认会向服务端要求不加水印（分辨率与清晰度保持原样）；用户明确说「保留水印」「不要去掉 AI 标识」时传 keepWatermark: true。此工具只在输入框下方的「生图」开关打开（绿色）时可用；如果调用返回「生图开关未打开」，请提示用户先点亮输入框的「生图」按钮。重要：如果工具结果里有「要在回复正文里直接显示这张图…」这一行，请把那一行原样放进你的回复（放在说明文字之后），这样图片会直接显示在对话正文里；没有这一行就只回复文字。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prompt: {
            type: 'string',
            description: '图片内容的详细描述（中文或英文），越具体越好：主体、风格、构图、颜色、氛围。',
          },
          size: {
            type: 'string',
            description: '可选，图片尺寸，如 1024x1024、1024x1536、1536x1024；不填用设置里的尺寸。',
          },
          model: {
            type: 'string',
            description: '可选，覆盖设置里的生图模型名。',
          },
          path: {
            type: 'string',
            description: '可选，图片存放位置：目录或文件路径。相对路径按当前工作区（工作目录）解析；不填默认存到工作区的 dsh-images/ 目录。用户说「放到某文件夹」「存到桌面」时传这个参数。',
          },
          keepWatermark: {
            type: 'boolean',
            description: '可选，是否保留 AI 水印。用户明确要求「不要去除水印」「保留 AI 生成标识」时传 true；其余情况不传（默认去掉水印）。',
          },
        },
        required: ['prompt'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            prompt: { type: 'string' },
            size: { type: 'string' },
            model: { type: 'string' },
            provider: { type: 'string' },
            paths: { type: 'array', items: { type: 'string' } },
            relativePaths: { type: 'array', items: { type: 'string' } },
            urls: { type: 'array', items: { type: 'string' } },
            billing: { type: 'string' },
            pricePerImage: { type: 'number' },
            cost: { type: 'number' },
            image: {
              type: 'object',
              additionalProperties: false,
              properties: {
                attachmentId: { type: 'string' },
                mediaType: { type: 'string' },
                bytes: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                name: { type: 'string' },
              },
              required: ['attachmentId', 'mediaType', 'bytes', 'width', 'height'],
            },
          },
          required: ['paths'],
        },
        render(_args, value) {
          const paths = Array.isArray(value?.paths) ? value.paths : []
          const rel = Array.isArray(value?.relativePaths) ? value.relativePaths : []
          if (paths.length === 0) return [{ type: 'text', text: '没有生成图片。' }]
          const blocks = []
          // DSH 的图片内容块要求 { type:'image', attachment: ImageAttachmentRef }，
          // 由宿主附件服务落库后才可渲染；内联 base64/source 形状会让客户端读取
          // block.attachment.attachmentId 时抛 TypeError。
          if (value?.image && typeof value.image.attachmentId === 'string') {
            blocks.push({ type: 'image', attachment: value.image })
          }
          const lines = [`已生成 ${paths.length} 张图（${value?.provider || ''} / ${value?.model || ''}）：`]
          for (let i = 0; i < paths.length; i += 1) {
            lines.push(`- 文件：${rel[i] || paths[i]}`)
          }
          const price = Number(value?.pricePerImage) || 0
          const cost = Number(value?.cost) || 0
          if (value?.billing === 'per-token') {
            lines.push(`- 费用：按 token 计费（不按张），本次账单以服务商控制台为准`)
          } else {
            lines.push(`- 费用：约 ¥${cost.toFixed(2)}（${paths.length} 张 × ¥${price.toFixed(2)}/张）`)
          }
          const url = Array.isArray(value?.urls) ? value.urls[0] : ''
          if (typeof url === 'string' && url !== '') lines.push(`- 图片地址：${url}`)
          // DSH 的回复正文支持按绝对路径渲染 markdown 图片（客户端会换成 /api/file 读取），
          // 所以给模型一份可以直接照抄的写法，图片才会出现在对话正文里。
          // 设置里选了「仅在思考中显示 / 不显示大图」时就不给这行，正文只留文字。
          if (lastDisplayMode === 'both' || lastDisplayMode === 'conversation') {
            const abs = paths[0].replace(/\\/g, '/')
            lines.push(`- 要在回复正文里直接显示这张图，请原样输出这一行：![生成的图片](<${abs}>)`)
          }
          blocks.push({ type: 'text', text: lines.join('\n') })
          return blocks
        },
        presentationMeta(_args, value) {
          // 客户端卡片用它直接渲染 <img>：相对 URL 指向本插件的图片路由。
          const image = value?.image
          return {
            url: Array.isArray(value?.urls) ? value.urls[0] : undefined,
            file: Array.isArray(value?.paths) ? value.paths[0] : undefined,
            name: Array.isArray(value?.relativePaths) ? value.relativePaths[0] : undefined,
            model: value?.model,
            provider: value?.provider,
            size: value?.size,
            billing: value?.billing,
            cost: value?.cost,
            displayMode: lastDisplayMode,
            ...(image === undefined
              ? {}
              : {
                  attachmentId: image.attachmentId,
                  width: image.width,
                  height: image.height,
                }),
          }
        },
      },
      execute: async (args, exec) => {
        const config = await loadConfig()
        lastDisplayMode = normalizeDisplayMode(config.displayMode)
        const prompt = typeof args?.prompt === 'string' ? args.prompt.trim() : ''
        if (prompt === '') throw new Error('prompt 不能为空')
        const size = typeof args?.size === 'string' && args.size.trim() !== '' ? args.size.trim() : config.size
        const model = typeof args?.model === 'string' && args.model.trim() !== '' ? args.model.trim() : config.model
        const removeWatermark = args?.keepWatermark === true ? false : config.removeWatermark !== false
        const bytes = await callImages(config, prompt, size, model, { removeWatermark })
        const sniffed = sniffImageType(bytes)

        let cwd = ''
        try {
          const workingDirectory = typeof ctx?.get === 'function' ? ctx.get('workingDirectory') : null
          if (workingDirectory && typeof workingDirectory.get === 'function' && exec?.agent?.session) {
            cwd = workingDirectory.get(exec.agent.session)
          }
        } catch {
          cwd = ''
        }
        const { dir, base } = resolveOutputDir(cwd, args?.path)
        await mkdir(dir, { recursive: true })
        const fileName = `img-${Date.now()}-${randomUUID().slice(0, 8)}.${sniffed.ext}`
        const file = join(dir, fileName)
        await writeFile(file, bytes)
        const savedImage = await saveImageAttachment(ctx, rootCtx, bytes, sniffed, fileName)

        let relPath = ''
        try {
          relPath = relative(base, file)
        } catch {
          relPath = ''
        }
        if (relPath === '' || relPath.startsWith('..')) relPath = file

        const priceInfo = pickPrice(model, config)
        const pricePerImage =
          priceInfo.billing === 'per-image' && typeof priceInfo.price === 'number'
            ? priceInfo.price
            : normalizePrice(priceInfo.fallbackPerImage ?? config.pricePerImage, 0.2)
        const cost = priceInfo.billing === 'per-image' ? Math.round(pricePerImage * 100) / 100 : 0
        await appendUsage({
          ts: Date.now(),
          sessionId: sessionIdOf(exec?.agent),
          provider: config.provider,
          model,
          size,
          billing: priceInfo.billing,
          pricePerImage: priceInfo.billing === 'per-image' ? pricePerImage : 0,
          cost,
          file,
        })

        return {
          prompt,
          size,
          model,
          provider: config.provider,
          paths: [file],
          relativePaths: [relPath],
          urls: [IMAGE_URL_PREFIX + '?path=' + encodeURIComponent(file)],
          billing: priceInfo.billing,
          pricePerImage,
          cost,
          ...(savedImage === null ? {} : { image: savedImage }),
        }
      },
    })
    return typeof dispose === 'function' ? dispose : null
  } catch (error) {
    log('generate_image registration failed:', error)
    return null
  }
}

function registerGuard(ctx) {
  try {
    if (typeof ctx?.tools?.guard !== 'function') return
    ctx.tools.guard((execution) => {
      if (execution?.name !== 'generate_image') return undefined
      const sessionId = sessionIdOf(execution?.agent)
      if (sessionId === null) return '本次会话缺少标识，无法确认生图开关状态；请刷新页面后重试。'
      if (!grantedForAgent(execution?.agent)) {
        return '「生图」开关未打开。请先在输入框下方点亮「生图」按钮（变绿），再让我生成图片。'
      }
      return undefined
    })
  } catch (error) {
    log('generate_image gate installation failed:', error)
  }
}

/* ------------------------------------------------------------------------- *
 * HTTP routes
 * ------------------------------------------------------------------------- */

function registerRoutes(ctx) {
  try {
    if (typeof ctx?.inject !== 'function') return
    ctx.inject(['webServer'], (scoped) => {
      try {
        if (typeof scoped?.webServer?.register !== 'function') return
        const respond = (response, status, body) => {
          try {
            const payload = JSON.stringify(body)
            response.writeHead(status, {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
              'content-length': Buffer.byteLength(payload),
            })
            response.end(payload)
          } catch {
            /* socket may be gone */
          }
        }
        const json = (response, status, body) => respond(response, status, body)
        const readBody = (request) =>
          new Promise((resolve, reject) => {
            const chunks = []
            let total = 0
            request.on('data', (chunk) => {
              total += chunk.length
              if (total > 2 * 1024 * 1024) {
                reject(new Error('request body too large'))
                request.destroy()
                return
              }
              chunks.push(chunk)
            })
            request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
            request.on('error', reject)
          })

        const connectionService = () => {
          for (const scope of [scoped, ctx]) {
            try {
              if (typeof scope?.get === 'function') {
                const found = scope.get('connection')
                if (found !== null && found !== undefined) return found
              }
            } catch {
              /* normal composition without connection */
            }
          }
          return null
        }
        const browserSession = (request) => {
          const connection = connectionService()
          const auth = connection === null || connection === undefined ? null : connection.browserAuth
          if (auth === null || auth === undefined || typeof auth.isAuthenticated !== 'function') return null
          let secure = false
          try {
            secure = scoped.get('webServer')?.protocol === 'https:'
          } catch {
            secure = false
          }
          try {
            return auth.isAuthenticated(request, secure) === true
          } catch {
            return false
          }
        }
        const guardedMutation = (handler) => (request, response) => {
          if (request.method === 'POST' && browserSession(request) === false) {
            json(response, 401, { ok: false, error: '这个改动必须来自 DSH 窗口本身' })
            return
          }
          handler(request, response)
        }

        /* ---- state: GET ?sessionId=… / POST {sessionId, enabled} ---- */
        const stateRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/state',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method === 'GET') {
                const sessionId = new URL(String(request?.url ?? ''), 'http://127.0.0.1').searchParams.get('sessionId')
                json(response, 200, {
                  ok: true,
                  enabled: sessionId ? grantedForSessionId(sessionId) : state.defaultEnabled,
                  defaultEnabled: state.defaultEnabled,
                })
                return
              }
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = JSON.parse(await readBody(request))
              const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim().slice(0, 200) : ''
              if (typeof body?.enabled !== 'boolean' || sessionId === '') {
                json(response, 400, { ok: false, error: 'expected { enabled: boolean, sessionId: string }' })
                return
              }
              rememberGrant(sessionId, body.enabled)
              json(response, 200, { ok: true, enabled: grantedForSessionId(sessionId), defaultEnabled: state.defaultEnabled })
            } catch (error) {
              json(response, 500, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- config: GET / POST {config} ---- */
        const configRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/config',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method === 'GET') {
                const config = await loadConfig()
                const credentials = Object.keys(readCredentials()).sort()
                json(response, 200, {
                  ok: true,
                  config,
                  providers: PROVIDERS,
                  credentials,
                  priceForModel: pickPrice(config.model, config),
                })
                return
              }
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = JSON.parse(await readBody(request))
              const saved = await saveConfig(body?.config ?? {})
              json(response, 200, { ok: true, config: saved })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- test: POST {config?} → probe the provider ---- */
        const testRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/test',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = JSON.parse(await readBody(request))
              const config = body?.config ? { ...DEFAULT_CONFIG(), ...body.config } : await loadConfig()
              const apiKey = asString(config.apiKey) || credentialValue(config.apiKeyEnv)
              if (apiKey === '') throw new Error(`找不到 API Key（${config.apiKeyEnv || '未指定'}），请填写`)
              const baseURL = asString(config.baseURL).replace(/\/+$/, '')
              if (baseURL === '') throw new Error('baseURL 为空')
              const startedAt = Date.now()
              const probe = await fetch(baseURL + '/models', {
                headers: { authorization: 'Bearer ' + apiKey },
                signal: AbortSignal.timeout(15000),
              })
              const text = await probe.text()
              let payload = null
              try {
                payload = JSON.parse(text)
              } catch {
                payload = null
              }
              if (!probe.ok) {
                const message = payload?.error?.message || payload?.message || text.slice(0, 300) || `HTTP ${probe.status}`
                throw new Error(`HTTP ${probe.status}：${message}`)
              }
              const models = Array.isArray(payload?.data) ? payload.data.map((m) => m?.id).filter(Boolean) : []
              json(response, 200, {
                ok: true,
                latencyMs: Date.now() - startedAt,
                modelCount: models.length,
                modelFound: models.length === 0 ? null : models.includes(config.model),
                hint: models.length === 0 ? '接口通了；模型列表为空，无法确认模型名，直接试生图即可' : '',
              })
            } catch (error) {
              json(response, 200, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- image serving: GET ?name=… (plugin-data) or ?path=… (absolute) ---- */
        const imageRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/image',
          handler: (request, response) => {
            ;(async () => {
              try {
                const url = new URL(String(request?.url ?? ''), 'http://127.0.0.1')
                const name = url.searchParams.get('name') || ''
                const requestedPath = url.searchParams.get('path') || ''
                let file
                if (requestedPath !== '') {
                  const candidate = resolve(requestedPath)
                  if (!/\.(png|jpg|jpeg|webp)$/i.test(candidate)) throw new Error('bad image path')
                  file = candidate
                } else if (/^[A-Za-z0-9._-]+\.(png|jpg|jpeg|webp)$/.test(name)) {
                  file = join(IMAGE_DIR, name)
                } else {
                  throw new Error('bad image name')
                }
                const bytes = await readFile(file)
                if (bytes.length > MAX_IMAGE_BYTES) throw new Error('image too large')
                const ext = file.split('.').pop().toLowerCase()
                const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png'
                response.writeHead(200, {
                  'content-type': mime,
                  'cache-control': 'private, max-age=86400',
                  'content-length': bytes.length,
                })
                response.end(bytes)
              } catch (error) {
                response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
                response.end('not found')
              }
            })()
          },
        }

        /* ---- models: GET → DSH-configured providers and their models ---- */
        const modelsRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/models',
          handler: (request, response) => {
            ;(async () => {
              try {
                if (request.method !== 'GET') {
                  json(response, 405, { ok: false, error: 'method not allowed' })
                  return
                }
                const providers = await readDshProviders()
                json(response, 200, {
                  ok: true,
                  providers: providers.map((provider) => {
                    const ids = listModelIds(provider)
                    return {
                      id: provider.id,
                      label: provider.label,
                      baseURL: provider.baseURL || '',
                      apiKeyEnv: provider.apiKeyEnv || '',
                      origin: provider.origin || 'dsh',
                      models: ids.map((id) => ({ id, image: isImageModelName(id) })),
                    }
                  }),
                })
              } catch (error) {
                json(response, 500, { ok: false, error: String(error?.message || error) })
              }
            })()
          },
        }

        /* ---- price: GET ?model=… → billing mode and unit price ---- */
        const priceRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/price',
          handler: (request, response) => {
            ;(async () => {
              try {
                if (request.method !== 'GET') {
                  json(response, 405, { ok: false, error: 'method not allowed' })
                  return
                }
                const model = new URL(String(request?.url ?? ''), 'http://127.0.0.1').searchParams.get('model') || ''
                const config = await loadConfig()
                json(response, 200, { ok: true, price: pickPrice(model, config) })
              } catch (error) {
                json(response, 500, { ok: false, error: String(error?.message || error) })
              }
            })()
          },
        }

        /* ---- cost: GET ?sessionId=… → usage ledger summary ---- */
        const costRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/cost',
          handler: (request, response) => {
            ;(async () => {
              try {
                const sessionId = new URL(String(request?.url ?? ''), 'http://127.0.0.1').searchParams.get('sessionId') || ''
                const entries = await readUsage()
                const config = await loadConfig()
                const total = summarize(entries)
                const session = summarize(sessionId === '' ? [] : entries.filter((e) => e?.sessionId === sessionId))
                const recent = entries
                  .slice(-10)
                  .reverse()
                  .map((e) => ({ ts: e?.ts, model: e?.model, size: e?.size, cost: e?.cost, file: e?.file }))
                json(response, 200, {
                  ok: true,
                  pricePerImage: config.pricePerImage,
                  total,
                  session,
                  recent,
                })
              } catch (error) {
                json(response, 500, { ok: false, error: String(error?.message || error) })
              }
            })()
          },
        }

        let disposeState = null
        let disposeConfig = null
        let disposeTest = null
        let disposeImage = null
        let disposeCost = null
        let disposeModels = null
        let disposePrice = null
        const register = () => {
          try {
            disposeState = scoped.webServer.register(stateRoute)
          } catch (error) {
            log('state route registration failed:', error)
          }
          try {
            disposeConfig = scoped.webServer.register(configRoute)
          } catch (error) {
            log('config route registration failed:', error)
          }
          try {
            disposeTest = scoped.webServer.register(testRoute)
          } catch (error) {
            log('test route registration failed:', error)
          }
          try {
            disposeImage = scoped.webServer.register(imageRoute)
          } catch (error) {
            log('image route registration failed:', error)
          }
          try {
            disposeCost = scoped.webServer.register(costRoute)
          } catch (error) {
            log('cost route registration failed:', error)
          }
          try {
            disposeModels = scoped.webServer.register(modelsRoute)
          } catch (error) {
            log('models route registration failed:', error)
          }
          try {
            disposePrice = scoped.webServer.register(priceRoute)
          } catch (error) {
            log('price route registration failed:', error)
          }
          return () => {
            for (const d of [disposeState, disposeConfig, disposeTest, disposeImage, disposeCost, disposeModels, disposePrice]) {
              try {
                if (typeof d === 'function') d()
              } catch {
                /* already gone */
              }
            }
          }
        }
        let dispose
        if (typeof scoped.effect === 'function') {
          dispose = scoped.effect(register, PACKAGE_ID + ': routes')
        } else {
          dispose = register()
        }
        return dispose
      } catch (error) {
        log('routes installation failed:', error)
      }
    })
  } catch (error) {
    log('webServer injection failed:', error)
  }
}

/* ------------------------------------------------------------------------- *
 * entry
 * ------------------------------------------------------------------------- */

export function apply(ctx) {
  const disposers = []
  try {
    if (typeof ctx?.inject === 'function') {
      ctx.inject(['tools'], (scoped) => {
        try {
          const toolDispose = registerTool(scoped, ctx)
          if (typeof toolDispose === 'function') disposers.push(toolDispose)
        } catch (error) {
          log('tool installation failed:', error)
        }
        try {
          registerGuard(scoped)
        } catch (error) {
          log('guard installation failed:', error)
        }
      })
    }
  } catch (error) {
    log('tools injection failed:', error)
  }
  try {
    registerRoutes(ctx)
  } catch (error) {
    log('route installation failed:', error)
  }
  return () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        /* nothing to do */
      }
    }
  }
}

export default { name, apply }

/* Exported for the smoke tests in _market-tmp; DSH only consumes name/apply/default. */
export { parseProviders, pickPrice, readDshProviders }
