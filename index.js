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

import { appendFile, mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { createReadStream, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createAssetStore, createTaskStore, makeId } from './store.js'
import {
  createVideoTask,
  fetchVideoTask,
  cancelVideoTask,
  downloadVideo,
  buildVideoContent,
  interpretVideoTask,
  isTerminalVideoStatus,
  isVideoModelName,
  requestImage,
  sniffImageType,
} from './engine.js'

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
const MEDIA_DIR = join(DATA_DIR, 'media')
const UPLOAD_DIR = join(DATA_DIR, 'uploads')
const CONFIG_FILE = join(DATA_DIR, 'config.json')
const CRED_FILE = join(dshHome(), '.credentials.yaml')
const IMAGE_URL_PREFIX = SLOT_ROUTE + '/image'
const MEDIA_URL_PREFIX = SLOT_ROUTE + '/media'
const MAX_IMAGE_BYTES = 40 * 1024 * 1024
const MAX_GRANT_ENTRIES = 2000
const MAX_IMAGE_REFS = 8
const MAX_IMAGE_REF_BYTES = 15 * 1024 * 1024
const MAX_VIDEO_REF_BYTES = 16 * 1024 * 1024
const MAX_AUDIO_REF_BYTES = 8 * 1024 * 1024
const MAX_INLINE_REQUEST_BYTES = 30 * 1024 * 1024
const VIDEO_POLL_MS = 5000
const VIDEO_TASK_TIMEOUT_MS = 20 * 60 * 1000
const GUARDED_TOOLS = new Set(['generate_image', 'generate_video'])

/** Provider templates. Selecting one fills baseURL/model/apiKeyEnv in the settings page. */
const PROVIDERS = {
  modelgo: {
    label: 'ModelGo（开箱即用）',
    baseURL: 'https://api.modelgo.ai/v1',
    model: 'doubao-seedream-5.0-flash',
    videoModel: 'doubao-seedance-2.0-fast',
    apiKeyEnv: 'MODE_GO_API_KEY',
  },
  huoshan: {
    label: '火山 Seedream（需先在方舟控制台开通模型）',
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seedream-5-5-261028',
    videoModel: '',
    apiKeyEnv: 'HUOSHAN_API_KEY',
  },
  openai: {
    label: 'OpenAI',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-image-2',
    videoModel: '',
    apiKeyEnv: 'OPENAI_API_KEY',
  },
  custom: {
    label: '自定义',
    baseURL: '',
    model: '',
    videoModel: '',
    apiKeyEnv: '',
  },
}

const DEFAULT_CONFIG = () => ({
  provider: 'modelgo',
  baseURL: PROVIDERS.modelgo.baseURL,
  model: PROVIDERS.modelgo.model,
  videoModel: PROVIDERS.modelgo.videoModel,
  apiKeyEnv: PROVIDERS.modelgo.apiKeyEnv,
  apiKey: '',
  size: '1024x1024',
  pricePerImage: 0.2,
  removeWatermark: true,
  displayMode: 'both',
  videoResolution: '720p',
  videoDuration: 5,
  videoRatio: '16:9',
  outputDir: '',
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
  let raw
  try {
    raw = await readFile(CONFIG_FILE, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return DEFAULT_CONFIG()
    throw new Error(`读取生图配置失败（${error?.code || '读取错误'}）：${error.message}`)
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new Error(`生图配置文件损坏（${error.message}）。请到「设置 → 生图」重新保存配置`)
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('生图配置文件损坏（根节点不是 JSON 对象）。请到「设置 → 生图」重新保存配置')
  }
  const defaults = DEFAULT_CONFIG()
  return {
    provider: asString(parsed?.provider, defaults.provider),
    baseURL: asString(parsed?.baseURL, defaults.baseURL),
    model: asString(parsed?.model, defaults.model),
    videoModel: asString(parsed?.videoModel, defaults.videoModel) || defaults.videoModel,
    apiKeyEnv: asString(parsed?.apiKeyEnv, defaults.apiKeyEnv),
    apiKey: asString(parsed?.apiKey, defaults.apiKey),
    size: asString(parsed?.size, defaults.size),
    pricePerImage: normalizePrice(parsed?.pricePerImage, defaults.pricePerImage),
    removeWatermark: parsed?.removeWatermark !== false,
    displayMode: normalizeDisplayMode(parsed?.displayMode),
    videoResolution: asString(parsed?.videoResolution, defaults.videoResolution) || defaults.videoResolution,
    videoDuration: normalizeDuration(parsed?.videoDuration, defaults.videoDuration),
    videoRatio: asString(parsed?.videoRatio, defaults.videoRatio).trim() || defaults.videoRatio,
    outputDir: asString(parsed?.outputDir, defaults.outputDir).trim(),
  }
}

/** Shape returned to the browser: never includes the stored API key. */
function publicConfig(config) {
  const source = config && typeof config === 'object' ? config : {}
  const { apiKey, ...rest } = source
  return { ...rest, apiKey: '', hasApiKey: asString(apiKey).trim() !== '' }
}

function normalizePrice(value, fallback = 0.2) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback
}

function normalizeDuration(value, fallback = 5) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  const rounded = Math.round(n)
  if (rounded < 1) return fallback
  return Math.min(rounded, 60)
}

function normalizeDisplayMode(value) {
  return DISPLAY_MODES.includes(value) ? value : 'both'
}

async function saveConfig(next, options = {}) {
  const defaults = DEFAULT_CONFIG()
  let existingApiKey = ''
  try {
    existingApiKey = asString((await loadConfig()).apiKey)
  } catch {
    // A damaged config must not block the user from saving a fresh one from the settings page.
    existingApiKey = ''
  }
  const typedKey = asString(next?.apiKey).trim()
  // An empty field means "keep the stored key": GET /config never sends it back,
  // so a plain Save must not erase it. `clearApiKey: true` removes it explicitly.
  const keepExisting = typedKey === '' || /^•+$/.test(typedKey)
  const apiKey = options.clearApiKey === true ? '' : keepExisting ? existingApiKey : typedKey
  const clean = {
    provider: PROVIDERS[next?.provider] ? next.provider : defaults.provider,
    baseURL: asString(next?.baseURL, defaults.baseURL).trim(),
    model: asString(next?.model, defaults.model).trim(),
    videoModel: asString(next?.videoModel, defaults.videoModel).trim(),
    apiKeyEnv: asString(next?.apiKeyEnv, defaults.apiKeyEnv).trim(),
    apiKey,
    size: asString(next?.size, defaults.size).trim() || defaults.size,
    pricePerImage: normalizePrice(next?.pricePerImage, defaults.pricePerImage),
    removeWatermark: next?.removeWatermark !== false,
    displayMode: normalizeDisplayMode(next?.displayMode),
    videoResolution: asString(next?.videoResolution, defaults.videoResolution).trim() || defaults.videoResolution,
    videoDuration: normalizeDuration(next?.videoDuration, defaults.videoDuration),
    videoRatio: asString(next?.videoRatio, defaults.videoRatio).trim() || defaults.videoRatio,
    outputDir: asString(next?.outputDir, defaults.outputDir).trim(),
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
  const apiKey = asString(config.apiKey) || credentialValue(config.apiKeyEnv)
  if (apiKey === '') {
    throw new Error(
      `找不到 API Key：设置页的 Key 为空，凭据文件里也没有 ${config.apiKeyEnv || '（未指定变量名）'}。请到「设置 → 生图」填写，或先在「设置 → 模型」里配好对应的 Key。`,
    )
  }
  const result = await requestImage(
    {
      baseURL: config.baseURL,
      apiKey,
      apiKeyEnv: config.apiKeyEnv,
      model: config.model,
      size: config.size,
      removeWatermark: config.removeWatermark,
    },
    prompt,
    size,
    model,
    options,
  )
  return result.bytes
}

function resolveApiKey(config) {
  const apiKey = asString(config.apiKey) || credentialValue(config.apiKeyEnv)
  if (apiKey === '') {
    throw new Error(
      `找不到 API Key：设置页的 Key 为空，凭据文件里也没有 ${config.apiKeyEnv || '（未指定变量名）'}。请到「设置 → 生图」填写，或先在「设置 → 模型」里配好对应的 Key。`,
    )
  }
  return apiKey
}

/* ------------------------------------------------------------------------- *
 * output location + cost ledger
 * ------------------------------------------------------------------------- */

const USAGE_FILE = join(DATA_DIR, 'usage.jsonl')
const DEFAULT_IMAGE_DIR = 'dsh-images'

const assetStore = createAssetStore({ dataDir: DATA_DIR, usageFile: USAGE_FILE })
const taskStore = createTaskStore({ dataDir: DATA_DIR })

/** Workbench output directory: config.outputDir (supports ~) or DATA_DIR/media. */
function resolveWorkbenchDir(config) {
  const raw = asString(config?.outputDir).trim()
  if (raw === '') return MEDIA_DIR
  if (raw === '~' || raw === '~\\' || raw === '~/') return homedir()
  if (raw.startsWith('~/') || raw.startsWith('~\\')) return join(homedir(), raw.slice(2))
  return isAbsolute(raw) ? raw : join(homedir(), raw)
}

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
  const out = { count: 0, cost: 0, videoCount: 0, videoCost: 0 }
  for (const entry of entries) {
    if (entry?.kind === 'video') {
      out.videoCount += 1
      out.videoCost += Number(entry?.cost) || 0
      continue
    }
    out.count += 1
    out.cost += Number(entry?.cost) || 0
  }
  out.cost = Math.round(out.cost * 100) / 100
  out.videoCost = Math.round(out.videoCost * 100) / 100
  return out
}

function assetUrl(asset) {
  return MEDIA_URL_PREFIX + '?id=' + encodeURIComponent(asset?.id || '')
}

/** Asset shape sent to the workbench: stored record + a ready-to-use URL. */
function publicAsset(asset) {
  if (!asset || typeof asset !== 'object') return asset
  return { ...asset, url: assetUrl(asset) }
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

/**
 * 把官方 /models 的输入/输出模态折算成工作台的能力标签：
 *   t2i 文生图 / i2i 图生图 / t2v 文生视频 / i2v 图生视频 / v2v 视频生视频
 * 接口没给模态时退回模型名猜测（宁可多列，不要把模型过滤没）。
 */
function modelCapabilities(id, outputs, inputs) {
  const norm = (list) =>
    (Array.isArray(list) ? list : []).map((item) => String(item).toLowerCase().replace(/s$/, ''))
  const outs = norm(outputs)
  const ins = norm(inputs)
  const image = outs.length > 0 ? outs.includes('image') : isImageModelName(id)
  const video = outs.length > 0 ? outs.includes('video') : isVideoModelName(id)
  const known = ins.length > 0
  const accepts = (kind) => !known || ins.includes(kind)
  const caps = []
  if (image && accepts('text')) caps.push('t2i')
  if (image && accepts('image')) caps.push('i2i')
  if (video && accepts('text')) caps.push('t2v')
  if (video && accepts('image')) caps.push('i2v')
  if (video && accepts('video')) caps.push('v2v')
  return { image, video, caps }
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
 * media inputs: local files / asset ids / URLs → provider-ready references
 * ------------------------------------------------------------------------- */

function arrayOf(value) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim() !== '') return [value]
  return []
}

function mimeForKind(file, kind, bytes) {
  const ext = extname(String(file || '')).toLowerCase()
  if (kind === 'image') return sniffImageType(bytes).mime
  if (kind === 'video') {
    if (ext === '.webm') return 'video/webm'
    if (ext === '.mov') return 'video/quicktime'
    if (ext === '.m4v') return 'video/x-m4v'
    if (ext === '.avi') return 'video/x-msvideo'
    return 'video/mp4'
  }
  if (ext === '.wav') return 'audio/wav'
  if (ext === '.m4a') return 'audio/mp4'
  if (ext === '.ogg' || ext === '.oga') return 'audio/ogg'
  if (ext === '.flac') return 'audio/flac'
  if (ext === '.aac') return 'audio/aac'
  return 'audio/mpeg'
}

function kindLabel(kind) {
  return kind === 'image' ? '参考图' : kind === 'video' ? '参考视频' : '参考音频'
}

function maxRefBytes(kind) {
  return kind === 'video' ? MAX_VIDEO_REF_BYTES : kind === 'audio' ? MAX_AUDIO_REF_BYTES : MAX_IMAGE_REF_BYTES
}

/**
 * Identify an uploaded reference by its leading bytes rather than trusting the
 * filename. Returns the canonical kind/extension/mime, or null for unsupported data.
 */
function sniffReference(buffer) {
  const head = buffer.subarray(0, 32)
  const ascii = (start, end) => head.subarray(start, end).toString('latin1')
  if (buffer.length >= 8 && head[0] === 0x89 && ascii(1, 4) === 'PNG' && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a) {
    return { kind: 'image', ext: '.png', mime: 'image/png' }
  }
  if (buffer.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { kind: 'image', ext: '.jpg', mime: 'image/jpeg' }
  }
  if (buffer.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) {
    return { kind: 'image', ext: '.gif', mime: 'image/gif' }
  }
  if (buffer.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return { kind: 'image', ext: '.webp', mime: 'image/webp' }
  }
  if (buffer.length >= 2 && ascii(0, 2) === 'BM') {
    return { kind: 'image', ext: '.bmp', mime: 'image/bmp' }
  }
  if (buffer.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') {
    return { kind: 'audio', ext: '.wav', mime: 'audio/wav' }
  }
  if (buffer.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'AVI ') {
    return { kind: 'video', ext: '.avi', mime: 'video/x-msvideo' }
  }
  if (buffer.length >= 4 && ascii(0, 4) === 'OggS') {
    return { kind: 'audio', ext: '.ogg', mime: 'audio/ogg' }
  }
  if (buffer.length >= 4 && ascii(0, 4) === 'fLaC') {
    return { kind: 'audio', ext: '.flac', mime: 'audio/flac' }
  }
  if (buffer.length >= 3 && (ascii(0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) !== 0))) {
    return { kind: 'audio', ext: '.mp3', mime: 'audio/mpeg' }
  }
  if (buffer.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    // EBML container: WebM for our purposes (Matroska shares the signature).
    return { kind: 'video', ext: '.webm', mime: 'video/webm' }
  }
  if (buffer.length >= 12 && ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12)
    if (brand === 'M4A ' || brand === 'M4B ' || brand === 'F4A ') {
      return { kind: 'audio', ext: '.m4a', mime: 'audio/mp4' }
    }
    if (brand === 'qt  ') return { kind: 'video', ext: '.mov', mime: 'video/quicktime' }
    if (/^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|3gp[4-9]|dash)$/.test(brand)) {
      return { kind: 'video', ext: '.mp4', mime: 'video/mp4' }
    }
    return null
  }
  return null
}

/**
 * Turn a reference descriptor into a URL the provider can read.
 * Accepts: 'https://…' | 'data:…' | 'asset:<id>' | '<asset id>' | local path
 *       or { assetId } | { url } | { path } | { dataUrl }.
 * Local files become data URLs (they travel inside the request body).
 */
async function resolveReference(input, kind, options = {}) {
  const cwd = typeof options.cwd === 'string' ? options.cwd : ''
  const maxBytes = maxRefBytes(kind)
  const label = kindLabel(kind)

  const fromFile = async (file, asset) => {
    const abs = isAbsolute(file) ? file : join(cwd !== '' ? cwd : process.cwd(), file)
    const info = await stat(abs).catch(() => null)
    if (!info || !info.isFile()) throw new Error(`${label}文件不存在：${file}`)
    if (info.size > maxBytes) {
      throw new Error(`${label}「${basename(abs)}」太大（${(info.size / 1048576).toFixed(1)} MB，上限 ${Math.round(maxBytes / 1048576)} MB）`)
    }
    const bytes = await readFile(abs)
    const mime = mimeForKind(abs, kind, bytes)
    return {
      url: `data:${mime};base64,${bytes.toString('base64')}`,
      name: basename(abs),
      assetId: asset?.id || '',
      localPath: abs,
      kind,
    }
  }

  const fromAsset = async (id) => {
    const asset = await assetStore.get(id)
    if (!asset) throw new Error(`找不到资产：${id}`)
    if (asset.deletedAt > 0) throw new Error('该素材在回收站中，请先恢复后再使用')
    if (asset.kind !== kind) {
      throw new Error(`资产「${asset.name || id}」是${asset.kind === 'video' ? '视频' : '图片'}，不能当作${label}`)
    }
    return fromFile(asset.file, asset)
  }

  if (input && typeof input === 'object') {
    if (typeof input.assetId === 'string' && input.assetId !== '') return fromAsset(input.assetId)
    if (typeof input.url === 'string' && /^https?:\/\//i.test(input.url)) return { url: input.url, name: input.name || input.url, assetId: '', kind }
    if (typeof input.dataUrl === 'string' && input.dataUrl.startsWith('data:')) return { url: input.dataUrl, name: input.name || 'data-url', assetId: '', kind }
    if (typeof input.path === 'string' && input.path !== '') return fromFile(input.path, null)
    throw new Error(`${label}格式不对：需要 { assetId }、{ path }、{ url } 或字符串`)
  }
  if (typeof input !== 'string' || input.trim() === '') throw new Error(`${label}为空`)
  const text = input.trim()
  if (/^https?:\/\//i.test(text)) return { url: text, name: text, assetId: '', kind }
  if (text.startsWith('data:')) return { url: text, name: 'data-url', assetId: '', kind }
  const assetId = text.startsWith('asset:') ? text.slice(6) : text
  const asset = await assetStore.get(assetId)
  if (asset) return fromAsset(asset.id)
  return fromFile(text, null)
}

function assertInlineBudget(refs) {
  let total = 0
  for (const ref of refs) total += typeof ref === 'string' ? ref.length : ref?.url?.length || 0
  if (total > MAX_INLINE_REQUEST_BYTES) {
    throw new Error(
      `参考素材合计约 ${(total / 1048576).toFixed(1)} MB（base64 编码后），超过单次请求 30MB 的预算。请压缩素材（本地视频建议 ≤14MB）或改用公网 URL。`,
    )
  }
}

/* ------------------------------------------------------------------------- *
 * shared generation runners
 * ------------------------------------------------------------------------- */

async function runImageGeneration(options) {
  const config = options.config
  const prompt = typeof options.prompt === 'string' ? options.prompt.trim() : ''
  if (prompt === '') throw new Error('prompt 不能为空')
  const rawRefs = Array.isArray(options.references) ? options.references.filter((item) => item !== null && item !== undefined && item !== '') : []
  if (rawRefs.length > MAX_IMAGE_REFS) throw new Error(`参考图最多 ${MAX_IMAGE_REFS} 张（收到 ${rawRefs.length} 张）`)
  const references = []
  for (const item of rawRefs) references.push(await resolveReference(item, 'image', { cwd: options.cwd || '' }))
  assertInlineBudget(references)
  const size = options.size || config.size
  const model = options.model || config.model
  const removeWatermark = options.removeWatermark !== undefined ? options.removeWatermark === true : config.removeWatermark !== false
  const bytes = await callImages(config, prompt, size, model, { removeWatermark, references: references.map((ref) => ref.url) })
  const sniffed = sniffImageType(bytes)
  await mkdir(options.dir, { recursive: true })
  const fileName = `img-${Date.now()}-${randomUUID().slice(0, 8)}.${sniffed.ext}`
  const file = join(options.dir, fileName)
  await writeFile(file, bytes)
  const priceInfo = pickPrice(model, config)
  const pricePerImage =
    priceInfo.billing === 'per-image' && typeof priceInfo.price === 'number'
      ? priceInfo.price
      : normalizePrice(priceInfo.fallbackPerImage ?? config.pricePerImage, 0.2)
  const cost = priceInfo.billing === 'per-image' ? Math.round(pricePerImage * 100) / 100 : 0
  const mode = references.length > 0 ? 'i2i' : 't2i'
  const now = Date.now()
  const asset = await assetStore.add({
    kind: 'image',
    file,
    name: fileName,
    prompt,
    mode,
    model,
    provider: config.provider,
    size,
    createdAt: now,
    cost,
    billing: priceInfo.billing,
    pricePerImage,
    sessionId: options.sessionId || '',
    source: options.source || 'chat',
    bytes: bytes.length,
    refs: references.map((ref) => ({ kind: 'image', role: 'reference_image', assetId: ref.assetId || '', name: ref.name || '' })),
  })
  await appendUsage({
    ts: now,
    sessionId: options.sessionId || null,
    kind: 'image',
    mode,
    provider: config.provider,
    model,
    size,
    billing: priceInfo.billing,
    pricePerImage: priceInfo.billing === 'per-image' ? pricePerImage : 0,
    cost,
    file,
    prompt,
    assetId: asset.id,
  })
  if (references.length > 0) {
    try {
      await mkdir(join(DATA_DIR, 'refs'), { recursive: true })
    } catch {
      /* reference cache directory is optional */
    }
  }
  return { asset, bytes, sniffed, file, fileName, priceInfo, pricePerImage, cost, mode, references }
}

/** Classify + resolve every video input (first/last frame, reference images/video/audio). */
async function prepareVideoRequest(options) {
  const prompt = typeof options.prompt === 'string' ? options.prompt.trim() : ''
  const cwd = typeof options.cwd === 'string' ? options.cwd : ''
  const images = []
  const refs = []
  const pushImage = async (input, role) => {
    const ref = await resolveReference(input, 'image', { cwd })
    images.push({ role, url: ref.url })
    refs.push({ kind: 'image', role, name: ref.name || '', assetId: ref.assetId || '' })
  }
  const first = arrayOf(options.firstFrame)[0]
  const last = arrayOf(options.lastFrame)[0]
  if (first) await pushImage(first, 'first_frame')
  if (last) await pushImage(last, 'last_frame')
  for (const item of arrayOf(options.referenceImages)) await pushImage(item, 'reference_image')

  let video = null
  if (options.referenceVideo !== undefined && options.referenceVideo !== null && options.referenceVideo !== '') {
    video = await resolveReference(options.referenceVideo, 'video', { cwd })
    refs.push({ kind: 'video', role: 'reference_video', name: video.name || '', assetId: video.assetId || '' })
  }
  let audio = null
  if (options.referenceAudio !== undefined && options.referenceAudio !== null && options.referenceAudio !== '') {
    audio = await resolveReference(options.referenceAudio, 'audio', { cwd })
    refs.push({ kind: 'audio', role: 'reference_audio', name: audio.name || '', assetId: audio.assetId || '' })
  }
  if (prompt === '' && images.length === 0 && video === null && audio === null) {
    throw new Error('prompt 为空：文生视频需要描述；图生视频 / 视频生视频至少给一个参考素材。')
  }
  let mode = 't2v'
  if (video !== null) mode = 'v2v'
  else if (first !== undefined || last !== undefined || images.length > 0) mode = 'i2v'
  return { prompt, images, video, audio, refs, mode }
}

async function startVideoTask(options) {
  const config = options.config
  const apiKey = resolveApiKey(config)
  const prepared = await prepareVideoRequest({
    prompt: options.prompt,
    firstFrame: options.firstFrame,
    lastFrame: options.lastFrame,
    referenceImages: options.referenceImages,
    referenceVideo: options.referenceVideo,
    referenceAudio: options.referenceAudio,
    cwd: options.cwd || '',
  })
  const content = buildVideoContent({
    prompt: prepared.prompt,
    images: prepared.images,
    video: prepared.video?.url || '',
    audio: prepared.audio?.url || '',
  })
  assertInlineBudget(content)
  const model = options.model || config.videoModel
  if (typeof model !== 'string' || model.trim() === '') {
    throw new Error('尚未配置视频模型：到「设置 → 生图」的视频模型里填写，例如 doubao-seedance-2.0-fast。')
  }
  const resolution = options.resolution || config.videoResolution
  const duration = normalizeDuration(options.duration ?? config.videoDuration, config.videoDuration)
  const ratio = options.ratio || config.videoRatio
  const removeWatermark = options.removeWatermark !== undefined ? options.removeWatermark === true : config.removeWatermark !== false
  const created = await createVideoTask({
    baseURL: config.baseURL,
    apiKey,
    model,
    content,
    resolution,
    ratio,
    duration,
    generateAudio: options.generateAudio === true,
    watermark: !removeWatermark,
  })
  const task = await taskStore.create({
    providerTaskId: created.id,
    status: created.status || 'queued',
    mode: prepared.mode,
    prompt: prepared.prompt,
    model,
    provider: config.provider,
    params: { resolution, ratio, duration },
    refs: prepared.refs,
    outputDir: options.dir,
    sessionId: options.sessionId || '',
    source: options.source || 'chat',
  })
  return { task, prepared }
}

/* ------------------------------------------------------------------------- *
 * video task polling
 * ------------------------------------------------------------------------- */

const videoRefreshInflight = new Map()

function activeTaskGuard(task) {
  return !isTerminalVideoStatus(task.status) && !(Number(task.deletedAt) > 0)
}

async function activeTaskSnapshot(id) {
  const task = await taskStore.get(id)
  if (!task || Number(task.deletedAt) > 0) return null
  return task
}

/** Update only while the task is still active and not in the recycle bin. */
async function updateActiveVideoTask(id, patch) {
  const updated = await taskStore.updateIf(id, activeTaskGuard, patch)
  return updated || (await taskStore.get(id))
}

async function refreshVideoTask(taskOrId) {
  const id = typeof taskOrId === 'string' ? taskOrId : taskOrId?.id
  if (typeof id !== 'string' || id === '') return null
  const running = videoRefreshInflight.get(id)
  if (running !== undefined) return running
  const promise = (async () => {
    let task = await activeTaskSnapshot(id)
    if (!task) return null
    if (isTerminalVideoStatus(task.status)) return task
    if (typeof task.providerTaskId !== 'string' || task.providerTaskId === '') return task
    let info
    try {
      const config = await loadConfig()
      info = await fetchVideoTask({ baseURL: config.baseURL, apiKey: resolveApiKey(config), taskId: task.providerTaskId })
    } catch (error) {
      return await updateActiveVideoTask(id, { lastError: String(error?.message || error), lastCheckedAt: Date.now() })
    }
    const now = Date.now()
    if (info.status === 'failed' || info.status === 'cancelled') {
      return await updateActiveVideoTask(id, {
        status: info.status,
        error: info.error || (info.status === 'cancelled' ? '任务已取消' : '视频任务失败（服务商没有给出原因）'),
        usage: info.usage || null,
        lastCheckedAt: now,
      })
    }
    if (info.status !== 'succeeded') {
      return await updateActiveVideoTask(id, {
        status: info.status === 'queued' ? 'queued' : 'running',
        lastCheckedAt: now,
        lastError: '',
      })
    }
    const fresh = await activeTaskSnapshot(id)
    if (!fresh || isTerminalVideoStatus(fresh.status)) return fresh
    if (typeof info.videoUrl !== 'string' || info.videoUrl === '') {
      return await updateActiveVideoTask(id, { status: 'failed', error: '视频任务显示成功，但服务商没有返回视频地址', lastCheckedAt: now })
    }
    let addedAssetId = null
    let file = ''
    try {
      const downloaded = await downloadVideo(info.videoUrl)
      // A cancel/trash may have landed while the download was in flight.
      const afterDownload = await activeTaskSnapshot(id)
      if (!afterDownload || isTerminalVideoStatus(afterDownload.status)) return afterDownload
      const dir = typeof afterDownload.outputDir === 'string' && afterDownload.outputDir !== '' ? afterDownload.outputDir : MEDIA_DIR
      await mkdir(dir, { recursive: true })
      const fileName = `vid-${Date.now()}-${randomUUID().slice(0, 8)}.${downloaded.ext}`
      file = join(dir, fileName)
      await writeFile(file, downloaded.bytes)
      const beforeRegister = await activeTaskSnapshot(id)
      if (!beforeRegister || isTerminalVideoStatus(beforeRegister.status)) {
        await unlink(file).catch(() => {})
        return beforeRegister
      }
      const finishedAt = Date.now()
      const asset = await assetStore.add({
        kind: 'video',
        file,
        name: fileName,
        prompt: beforeRegister.prompt || '',
        mode: beforeRegister.mode,
        model: beforeRegister.model,
        provider: beforeRegister.provider,
        resolution: beforeRegister.params?.resolution || '',
        ratio: beforeRegister.params?.ratio || '',
        duration: beforeRegister.params?.duration ?? null,
        createdAt: finishedAt,
        sessionId: beforeRegister.sessionId || '',
        source: beforeRegister.source || 'chat',
        bytes: downloaded.bytes.length,
        taskId: beforeRegister.id,
        refs: beforeRegister.refs || [],
        cost: 0,
        billing: 'per-use',
      })
      addedAssetId = asset.id
      const updated = await taskStore.updateIf(id, activeTaskGuard, {
        status: 'succeeded',
        assetId: asset.id,
        file,
        bytes: downloaded.bytes.length,
        usage: info.usage || null,
        error: '',
        lastError: '',
        lastCheckedAt: finishedAt,
        finishedAt,
      })
      if (!updated) {
        // Cancel/trash/purge won the race during commit: roll back this attempt.
        await assetStore.remove(asset.id).catch(() => {})
        await unlink(file).catch(() => {})
        return await taskStore.get(id)
      }
      await appendUsage({
        ts: finishedAt,
        sessionId: beforeRegister.sessionId || null,
        kind: 'video',
        mode: beforeRegister.mode,
        provider: beforeRegister.provider,
        model: beforeRegister.model,
        resolution: beforeRegister.params?.resolution || '',
        duration: beforeRegister.params?.duration ?? null,
        cost: 0,
        file,
        prompt: beforeRegister.prompt || '',
        assetId: asset.id,
        taskId: beforeRegister.id,
      }).catch(() => {})
      return updated
    } catch (error) {
      if (addedAssetId) {
        await assetStore.remove(addedAssetId).catch(() => {})
        if (file) await unlink(file).catch(() => {})
      }
      const latest = await activeTaskSnapshot(id)
      if (!latest || isTerminalVideoStatus(latest.status)) return latest
      const attempts = (Number(latest.downloadAttempts) || 0) + 1
      const message = `视频已生成但下载失败：${String(error?.message || error)}`
      if (attempts >= 3) return await updateActiveVideoTask(id, { status: 'failed', error: message, lastCheckedAt: now })
      return await updateActiveVideoTask(id, { downloadAttempts: attempts, lastError: message, lastCheckedAt: now })
    }
  })()
  videoRefreshInflight.set(id, promise)
  try {
    return await promise
  } finally {
    videoRefreshInflight.delete(id)
  }
}

async function waitForVideoTask(taskId, timeoutMs = VIDEO_TASK_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs
  let task = await taskStore.get(taskId)
  while (task && !isTerminalVideoStatus(task.status)) {
    task = await refreshVideoTask(task)
    if (!task || isTerminalVideoStatus(task.status)) break
    if (Date.now() >= deadline) break
    await new Promise((resolve) => setTimeout(resolve, VIDEO_POLL_MS))
  }
  return task
}

let pollLoopRunning = false
async function pollActiveVideoTasks() {
  if (pollLoopRunning) return
  pollLoopRunning = true
  try {
    // Filter before slicing: finished tasks used to fill the 30-slot window and
    // starve older active ones forever.
    const tasks = (await taskStore.list())
      .filter((task) => !isTerminalVideoStatus(task.status) && task.providerTaskId)
      .sort((a, b) => (Number(a.lastCheckedAt) || 0) - (Number(b.lastCheckedAt) || 0))
    const due = tasks
      .filter((task) => Date.now() - (Number(task.lastCheckedAt) || 0) >= VIDEO_POLL_MS - 500)
      .slice(0, 30)
    // Refresh due tasks concurrently so one slow provider call cannot delay the rest.
    await Promise.all(due.map((task) => refreshVideoTask(task).catch(() => {})))
  } catch {
    /* a polling hiccup must never break the host */
  } finally {
    pollLoopRunning = false
  }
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

function cwdOf(ctx, exec) {
  try {
    const workingDirectory = typeof ctx?.get === 'function' ? ctx.get('workingDirectory') : null
    if (workingDirectory && typeof workingDirectory.get === 'function' && exec?.agent?.session) {
      return workingDirectory.get(exec.agent.session) || ''
    }
  } catch {
    /* no workingDirectory service: fall back to the process cwd */
  }
  return ''
}

function relativeToBase(base, file) {
  try {
    const rel = relative(base, file)
    if (rel !== '' && !rel.startsWith('..')) return rel
  } catch {
    /* different drives on Windows: keep the absolute path */
  }
  return file
}

function registerTool(ctx, rootCtx) {
  try {
    if (typeof ctx?.tools?.register !== 'function') return null
    const dispose = ctx.tools.register({
      name: 'generate_image',
      description:
        '生成图片（OpenAI Images 兼容接口，默认 ModelGo / 火山 Seedream）。当用户要求画图、生成图片、做海报、给文章配图时调用。如果用户给了参考图，或说「参考这张图」「把这张图改成…」「用刚才那张图再生成」，把参考图的本地路径、资产 ID（ast_…）或 URL 放进 referenceImages，就是图生图（支持 1–8 张多图参考）。生成的图片默认保存到当前工作区的 dsh-images/ 目录；如果用户指定了存放位置，把那个位置传给 path 参数。默认会向服务端要求不加水印（分辨率与清晰度保持原样）；用户明确说「保留水印」「不要去掉 AI 标识」时传 keepWatermark: true。此工具只在输入框下方的「生图/视频」开关打开（绿色）时可用；如果调用返回「生图/视频开关未打开」，请提示用户先点亮输入框下方的「生图/视频」按钮。重要：如果工具结果里有「要在回复正文里直接显示这张图…」这一行，请把那一行原样放进你的回复（放在说明文字之后），这样图片会直接显示在对话正文里；没有这一行就只回复文字。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prompt: {
            type: 'string',
            description: '图片内容的详细描述（中文或英文），越具体越好：主体、风格、构图、颜色、氛围。图生图时写「基于参考图想改成什么样 / 保留什么」。',
          },
          referenceImages: {
            type: 'array',
            items: { type: 'string' },
            description: '可选，图生图 / 多图参考：1–8 张参考图，可传本地图片路径（绝对路径，或相对当前工作区）、媒体资产 ID（ast_… 或 asset:ast_…）或 http(s) 图片 URL。传了它就走图生图（Seedream 用 `image` 字段）。',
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
            mode: { type: 'string' },
            assets: { type: 'array', items: { type: 'string' } },
            referenceCount: { type: 'number' },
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
          const refNote = value?.mode === 'i2i' ? `，图生图 · ${Number(value?.referenceCount) || 0} 张参考` : ''
          const lines = [`已生成 ${paths.length} 张图（${value?.provider || ''} / ${value?.model || ''}${refNote}）：`]
          for (let i = 0; i < paths.length; i += 1) {
            lines.push(`- 文件：${rel[i] || paths[i]}`)
          }
          if (Array.isArray(value?.assets) && typeof value.assets[0] === 'string') lines.push(`- 资产 ID：${value.assets[0]}`)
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
            assetId: Array.isArray(value?.assets) ? value.assets[0] : undefined,
            mode: value?.mode,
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
        const references = Array.isArray(args?.referenceImages) ? args.referenceImages : arrayOf(args?.referenceImages)
        const cwd = cwdOf(ctx, exec)
        const { dir, base } = resolveOutputDir(cwd, args?.path)
        const sessionId = sessionIdOf(exec?.agent) || ''
        const result = await runImageGeneration({
          config,
          prompt,
          size,
          model,
          references,
          removeWatermark: args?.keepWatermark === true ? false : config.removeWatermark !== false,
          dir,
          cwd,
          sessionId,
          source: 'chat',
        })
        const savedImage = await saveImageAttachment(ctx, rootCtx, result.bytes, result.sniffed, result.fileName)
        let assetId = result.asset.id
        if (savedImage !== null && typeof savedImage.width === 'number' && typeof savedImage.height === 'number') {
          const updated = await assetStore.add({ ...result.asset, width: savedImage.width, height: savedImage.height })
          assetId = updated.id
        }
        const relPath = relativeToBase(base, result.file)
        return {
          prompt,
          size,
          model,
          provider: config.provider,
          paths: [result.file],
          relativePaths: [relPath],
          urls: [IMAGE_URL_PREFIX + '?path=' + encodeURIComponent(result.file)],
          billing: result.priceInfo.billing,
          pricePerImage: result.pricePerImage,
          cost: result.cost,
          mode: result.mode,
          assets: [assetId],
          referenceCount: result.references.length,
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

function registerVideoTool(ctx) {
  try {
    if (typeof ctx?.tools?.register !== 'function') return null
    const dispose = ctx.tools.register({
      name: 'generate_video',
      description:
        '生成视频（ModelGo 通用异步任务 / Seedance 系）。用法：文生视频只给 prompt；图生视频给 prompt + firstFrame（首帧：本地图片路径、资产 ID 或 URL），想指定结尾再加 lastFrame（尾帧）；视频生视频给 prompt + referenceVideo（参考视频的本地路径、资产 ID 或 URL），还可以加 referenceImages 做参考图（1–4 张）；也可只给 referenceImages 做多图参考。素材参数都可以传本地绝对路径、相对当前工作区的路径、媒体资产 ID（ast_…）或 http(s) URL。e.g. 用户说「把刚才那张图做成视频」→ 用生成图片结果里的 paths[0] 或资产 ID 作为 firstFrame。生成通常要 1–5 分钟，本工具会等到视频生成完成并保存到本地后返回。返回的「文件」是本地视频路径；如果结果里有「要在回复里给出视频链接…」这一行，请把它原样放进回复。此工具只在输入框下方的「生图/视频」开关打开（绿色）时可用；如果调用返回开关未打开，请提示用户先点亮输入框下方的「生图/视频」按钮。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prompt: {
            type: 'string',
            description: '视频内容的文字描述：主体、动作、镜头运动、场景、光线、氛围、声音。图生视频 / 视频生视频时写「怎么动 / 怎么改」。',
          },
          firstFrame: { type: 'string', description: '可选，首帧图片（本地路径 / 资产 ID / URL），用于图生视频。' },
          lastFrame: { type: 'string', description: '可选，尾帧图片，和 firstFrame 一起就是首尾帧视频。' },
          referenceImages: {
            type: 'array',
            items: { type: 'string' },
            description: '可选，参考图（1–4 张）：本地路径 / 资产 ID / URL。用于多图参考（角色、风格、场景）。',
          },
          referenceVideo: { type: 'string', description: '可选，参考视频（本地路径 / 资产 ID / URL），用于视频生视频（参考原视频的动作、镜头、风格）。本地视频建议 ≤14MB。' },
          referenceAudio: { type: 'string', description: '可选，参考音频（本地路径 / 资产 ID / URL）。' },
          resolution: { type: 'string', description: '可选，分辨率，如 480p、720p、1080p；不填用设置里的默认值。' },
          ratio: { type: 'string', description: '可选，画面比例，如 16:9、9:16、1:1、4:3、3:4；不填用设置里的默认值。' },
          duration: { type: 'number', description: '可选，视频时长（秒），常见 4–15，部分模型支持到 30；不填用设置里的默认值。' },
          model: { type: 'string', description: '可选，覆盖设置里的视频模型名，如 doubao-seedance-2.0-fast。' },
          path: { type: 'string', description: '可选，视频存放位置：目录或文件路径；相对路径按当前工作区解析，不填默认存到工作区的 dsh-images/。' },
          keepWatermark: { type: 'boolean', description: '可选，是否保留 AI 水印；用户明确要求保留时传 true，其余不传（默认去掉水印）。' },
        },
        required: [],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            taskId: { type: 'string' },
            assetId: { type: 'string' },
            prompt: { type: 'string' },
            model: { type: 'string' },
            provider: { type: 'string' },
            mode: { type: 'string' },
            resolution: { type: 'string' },
            ratio: { type: 'string' },
            duration: { type: 'number' },
            status: { type: 'string' },
            paths: { type: 'array', items: { type: 'string' } },
            relativePaths: { type: 'array', items: { type: 'string' } },
            urls: { type: 'array', items: { type: 'string' } },
            assets: { type: 'array', items: { type: 'string' } },
            billing: { type: 'string' },
          },
          required: ['paths'],
        },
        render(_args, value) {
          const paths = Array.isArray(value?.paths) ? value.paths : []
          if (paths.length === 0) return [{ type: 'text', text: '没有生成视频。' }]
          const rel = Array.isArray(value?.relativePaths) ? value.relativePaths : []
          const lines = [
            `已生成视频（${value?.mode || ''} · ${value?.model || ''}${value?.resolution ? ' · ' + value.resolution : ''}${value?.duration ? ' · ' + value.duration + 's' : ''}）：`,
          ]
          lines.push(`- 文件：${rel[0] || paths[0]}`)
          if (typeof value?.assetId === 'string' && value.assetId !== '') lines.push(`- 资产 ID：${value.assetId}`)
          const url = Array.isArray(value?.urls) ? value.urls[0] : ''
          if (typeof url === 'string' && url !== '') lines.push(`- 视频地址：${url}`)
          const abs = paths[0].replace(/\\/g, '/')
          lines.push(`- 要在回复里给出视频链接，请原样输出这一行：[查看视频](<${abs}>)`)
          return [{ type: 'text', text: lines.join('\n') }]
        },
        presentationMeta(_args, value) {
          return {
            url: Array.isArray(value?.urls) ? value.urls[0] : undefined,
            file: Array.isArray(value?.paths) ? value.paths[0] : undefined,
            name: Array.isArray(value?.relativePaths) ? value.relativePaths[0] : undefined,
            model: value?.model,
            provider: value?.provider,
            resolution: value?.resolution,
            ratio: value?.ratio,
            duration: value?.duration,
            mode: value?.mode,
            taskId: value?.taskId,
            assetId: value?.assetId,
            kind: 'video',
            displayMode: lastDisplayMode,
          }
        },
      },
      execute: async (args, exec) => {
        const config = await loadConfig()
        lastDisplayMode = normalizeDisplayMode(config.displayMode)
        const cwd = cwdOf(ctx, exec)
        const { dir, base } = resolveOutputDir(cwd, args?.path)
        const sessionId = sessionIdOf(exec?.agent) || ''
        const { task } = await startVideoTask({
          config,
          prompt: typeof args?.prompt === 'string' ? args.prompt : '',
          firstFrame: args?.firstFrame,
          lastFrame: args?.lastFrame,
          referenceImages: args?.referenceImages,
          referenceVideo: args?.referenceVideo,
          referenceAudio: args?.referenceAudio,
          model: typeof args?.model === 'string' && args.model.trim() !== '' ? args.model.trim() : undefined,
          resolution: typeof args?.resolution === 'string' && args.resolution.trim() !== '' ? args.resolution.trim() : undefined,
          ratio: typeof args?.ratio === 'string' && args.ratio.trim() !== '' ? args.ratio.trim() : undefined,
          duration: typeof args?.duration === 'number' && Number.isFinite(args.duration) ? args.duration : undefined,
          removeWatermark: args?.keepWatermark === true ? false : config.removeWatermark !== false,
          dir,
          cwd,
          sessionId,
          source: 'chat',
        })
        const finished = await waitForVideoTask(task.id)
        if (!finished) throw new Error('视频任务记录丢失')
        if (finished.status === 'failed') throw new Error(`视频生成失败：${finished.error || '未知原因'}`)
        if (finished.status === 'cancelled') throw new Error(`视频任务已取消。${finished.error || ''}`.trim())
        if (finished.status !== 'succeeded' || typeof finished.file !== 'string' || finished.file === '') {
          throw new Error(`视频还在生成中（任务 ${task.id}，状态 ${finished.status}）。可以到侧栏「媒体工作台」查看进度，先不要重复提交。`)
        }
        const relPath = relativeToBase(base, finished.file)
        const assetUrl = MEDIA_URL_PREFIX + '?id=' + encodeURIComponent(finished.assetId || '')
        return {
          taskId: finished.id,
          assetId: finished.assetId,
          prompt: finished.prompt || '',
          model: finished.model || '',
          provider: finished.provider || '',
          mode: finished.mode || '',
          resolution: finished.params?.resolution || '',
          ratio: finished.params?.ratio || '',
          duration: typeof finished.params?.duration === 'number' ? finished.params.duration : undefined,
          status: 'succeeded',
          paths: [finished.file],
          relativePaths: [relPath],
          urls: [assetUrl],
          assets: [finished.assetId],
          billing: 'per-use',
        }
      },
    })
    return typeof dispose === 'function' ? dispose : null
  } catch (error) {
    log('generate_video registration failed:', error)
    return null
  }
}

function registerAssetListTool(ctx) {
  try {
    if (typeof ctx?.tools?.register !== 'function') return null
    const dispose = ctx.tools.register({
      name: 'list_media_assets',
      description:
        '列出媒体工作台里最近的图片 / 视频资产（资产 ID、类型、本地文件、提示词、模型、时间）。当用户提到「之前生成的图」「上次那个视频」或需要参考素材时先调用它；拿到资产 ID 后可以传给 generate_image 的 referenceImages、generate_video 的 firstFrame / lastFrame / referenceImages / referenceVideo。只读，不产生费用。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['all', 'image', 'video'], description: '可选，按类型筛选，默认 all。' },
          limit: { type: 'number', description: '可选，返回条数，默认 12，最多 50。' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            count: { type: 'number' },
            assets: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  id: { type: 'string' },
                  kind: { type: 'string' },
                  file: { type: 'string' },
                  prompt: { type: 'string' },
                  model: { type: 'string' },
                  mode: { type: 'string' },
                  createdAt: { type: 'number' },
                  duration: { type: 'number' },
                },
                required: ['id', 'kind', 'file'],
              },
            },
          },
          required: ['count', 'assets'],
        },
        render(_args, value) {
          const list = Array.isArray(value?.assets) ? value.assets : []
          if (list.length === 0) return [{ type: 'text', text: '媒体资产库还是空的。' }]
          const lines = [`最近 ${list.length} 个媒体资产：`]
          for (const asset of list) {
            const when = asset.createdAt ? new Date(asset.createdAt).toLocaleString('zh-CN') : ''
            const title = asset.prompt ? asset.prompt.replace(/\s+/g, ' ').slice(0, 60) : '（无提示词）'
            lines.push(`- ${asset.id} · ${asset.kind} · ${asset.file} · ${asset.model || ''}${asset.duration ? ' · ' + asset.duration + 's' : ''} · ${when} · ${title}`)
          }
          return [{ type: 'text', text: lines.join('\n') }]
        },
      },
      execute: async (args) => {
        const kind = args?.kind === 'image' || args?.kind === 'video' ? args.kind : 'all'
        const rawLimit = Number(args?.limit)
        const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.round(rawLimit), 50) : 12
        const all = await assetStore.list()
        const filtered = kind === 'all' ? all : all.filter((asset) => asset.kind === kind)
        const assets = filtered.slice(0, limit).map((asset) => {
          const item = {
            id: asset.id,
            kind: asset.kind,
            file: asset.file,
            prompt: asset.prompt || '',
            model: asset.model || '',
            mode: asset.mode || '',
            createdAt: Number(asset.createdAt) || 0,
          }
          if (typeof asset.duration === 'number') item.duration = asset.duration
          return item
        })
        return { count: assets.length, assets }
      },
    })
    return typeof dispose === 'function' ? dispose : null
  } catch (error) {
    log('list_media_assets registration failed:', error)
    return null
  }
}

function registerGuard(ctx) {
  try {
    if (typeof ctx?.tools?.guard !== 'function') return
    ctx.tools.guard((execution) => {
      if (!GUARDED_TOOLS.has(execution?.name)) return undefined
      const sessionId = sessionIdOf(execution?.agent)
      if (sessionId === null) return '本次会话缺少标识，无法确认「生图/视频」开关状态；请刷新页面后重试。'
      if (!grantedForAgent(execution?.agent)) {
        return '「生图/视频」开关未打开。请先在输入框下方点亮「生图/视频」按钮（变绿），再让我生成。'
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

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
}

function mimeOfExt(file) {
  return MIME_BY_EXT[extname(String(file || '')).toLowerCase()] || 'application/octet-stream'
}

function publicTask(task) {
  if (!task || typeof task !== 'object') return task
  const copy = { ...task }
  delete copy.usage
  if (typeof task.assetId === 'string' && task.assetId !== '') copy.url = MEDIA_URL_PREFIX + '?id=' + encodeURIComponent(task.assetId)
  return copy
}

/** Open Explorer / Finder with a file selected (or a directory). Best effort. */
function openInFileManager(target, select = false) {
  try {
    if (typeof target !== 'string' || target === '') return false
    if (process.platform === 'win32') {
      spawn('explorer.exe', select ? ['/select,' + target] : [target], { detached: true, stdio: 'ignore' }).unref()
    } else if (process.platform === 'darwin') {
      spawn('open', select ? ['-R', target] : [target], { detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn('xdg-open', [select ? dirname(target) : target], { detached: true, stdio: 'ignore' }).unref()
    }
    return true
  } catch (error) {
    log('openInFileManager failed:', error)
    return false
  }
}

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
        const readRawBody = (request, limitBytes = 2 * 1024 * 1024) =>
          new Promise((resolve, reject) => {
            const chunks = []
            let total = 0
            let failed = false
            request.on('data', (chunk) => {
              if (failed) return
              total += chunk.length
              if (total > limitBytes) {
                failed = true
                reject(new Error(`请求体超过 ${Math.round(limitBytes / 1048576)} MB 上限`))
                // Drain the rest instead of destroying the socket, so the 400
                // response can still reach the browser; chunks are no longer kept.
                chunks.length = 0
                try {
                  request.resume()
                } catch {
                  /* ignore */
                }
                return
              }
              chunks.push(chunk)
            })
            request.on('end', () => {
              if (!failed) resolve(Buffer.concat(chunks))
            })
            request.on('error', reject)
          })
        const readBody = async (request, limitBytes) => (await readRawBody(request, limitBytes)).toString('utf8')
        const readJson = async (request, limitBytes) => JSON.parse(await readBody(request, limitBytes))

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
          if (browserSession(request) === false) {
            json(response, 401, { ok: false, error: '这个操作必须来自 DSH 窗口本身' })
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
                  config: publicConfig(config),
                  providers: PROVIDERS,
                  credentials,
                  priceForModel: pickPrice(config.model, config),
                  paths: {
                    dataDir: DATA_DIR,
                    imageDir: IMAGE_DIR,
                    mediaDir: MEDIA_DIR,
                    uploadDir: UPLOAD_DIR,
                    outputDir: resolveWorkbenchDir(config),
                    defaultOutputDir: MEDIA_DIR,
                    workspaceDefault: DEFAULT_IMAGE_DIR,
                  },
                })
                return
              }
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = JSON.parse(await readBody(request))
              const saved = await saveConfig(body?.config ?? {}, { clearApiKey: body?.clearApiKey === true })
              json(response, 200, { ok: true, config: publicConfig(saved) })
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
              const savedConfig = await loadConfig()
              const config = body?.config
                ? {
                    ...savedConfig,
                    ...body.config,
                    // The form never receives the stored key; keep it when testing a saved config.
                    apiKey: asString(body.config.apiKey).trim() || savedConfig.apiKey,
                  }
                : savedConfig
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
                  // Only the plugin's own image folder or an image already in the
                  // asset library may be served; never an arbitrary host path.
                  const insideImageDir = (() => {
                    const rel = relative(resolve(IMAGE_DIR), candidate)
                    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
                  })()
                  const known = insideImageDir || (await assetStore.list({ includeDeleted: true })).some((asset) => {
                    return typeof asset?.file === 'string' && resolve(asset.file).toLowerCase() === candidate.toLowerCase()
                  })
                  if (!known) throw new Error('image path not allowed')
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
                  'x-content-type-options': 'nosniff',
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
                      models: ids.map((id) => ({ id, image: isImageModelName(id), video: isVideoModelName(id) })),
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
                  .map((e) => ({
                    ts: e?.ts,
                    kind: e?.kind === 'video' ? 'video' : 'image',
                    mode: e?.mode || '',
                    model: e?.model,
                    size: e?.size,
                    resolution: e?.resolution || '',
                    duration: e?.duration ?? null,
                    cost: e?.cost,
                    file: e?.file,
                  }))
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

        /* ---- media library: GET → assets + dirs ---- */
        const assetsRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/assets',
          handler: (request, response) => {
            ;(async () => {
              try {
                if (request.method !== 'GET') {
                  json(response, 405, { ok: false, error: 'method not allowed' })
                  return
                }
                const config = await loadConfig()
                const allAssets = await assetStore.list({ includeDeleted: true })
                const assets = allAssets.filter((asset) => !(asset.deletedAt > 0))
                const trashed = allAssets.filter((asset) => asset.deletedAt > 0)
                const folders = await assetStore.listFolders()
                json(response, 200, {
                  ok: true,
                  assets: assets.map(publicAsset),
                  folders,
                  counts: {
                    image: assets.filter((asset) => asset.kind === 'image').length,
                    video: assets.filter((asset) => asset.kind === 'video').length,
                    archived: assets.filter((asset) => asset.archived === true).length,
                    trash: trashed.length,
                  },
                  dirs: {
                    dataDir: DATA_DIR,
                    imageDir: IMAGE_DIR,
                    mediaDir: MEDIA_DIR,
                    uploadDir: UPLOAD_DIR,
                    outputDir: resolveWorkbenchDir(config),
                    defaultOutputDir: MEDIA_DIR,
                  },
                })
              } catch (error) {
                json(response, 500, { ok: false, error: String(error?.message || error) })
              }
            })()
          },
        }

        /* ---- recycle bin: asset deletion is now soft; local files stay until purge ---- */
        const idsFromBody = (body) =>
          (Array.isArray(body?.ids) ? body.ids : typeof body?.id === 'string' ? [body.id] : []).filter(
            (item) => typeof item === 'string' && item !== '',
          )

        const assetDeleteRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/assets/delete',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const ids = idsFromBody(body)
              if (ids.length === 0) {
                json(response, 400, { ok: false, error: '缺少要删除的素材' })
                return
              }
              const known = new Set((await assetStore.list({ includeDeleted: true })).map((asset) => asset.id))
              if (!ids.some((id) => known.has(id))) {
                json(response, 404, { ok: false, error: '素材不存在或已经被彻底删除' })
                return
              }
              const changed = await assetStore.trash(ids)
              json(response, 200, { ok: true, changed, trashed: true })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        const assetRestoreRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/assets/restore',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const ids = idsFromBody(body)
              if (ids.length === 0) {
                json(response, 400, { ok: false, error: '缺少要恢复的素材' })
                return
              }
              const known = new Set((await assetStore.list({ includeDeleted: true })).map((asset) => asset.id))
              if (!ids.some((id) => known.has(id))) {
                json(response, 404, { ok: false, error: '素材不存在或已经被彻底删除' })
                return
              }
              const changed = await assetStore.restore(ids)
              json(response, 200, { ok: true, changed })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        const assetPurgeRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/assets/purge',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const ids = idsFromBody(body)
              if (ids.length === 0) {
                json(response, 400, { ok: false, error: '缺少要永久删除的素材' })
                return
              }
              const wanted = new Set(ids)
              const allAssets = await assetStore.list({ includeDeleted: true })
              const active = allAssets.find((asset) => wanted.has(asset.id) && !(asset.deletedAt > 0))
              if (active) {
                json(response, 400, { ok: false, error: '只能永久删除回收站中的素材；请先移入回收站' })
                return
              }
              const targets = allAssets.filter((asset) => wanted.has(asset.id) && asset.deletedAt > 0)
              const remainingFiles = new Set(
                allAssets
                  .filter((asset) => !targets.some((target) => target.id === asset.id))
                  .filter((asset) => typeof asset.file === 'string' && asset.file !== '')
                  .map((asset) => resolve(asset.file).toLowerCase()),
              )
              let filesRemoved = 0
              const filesFailed = []
              // Delete the bytes before the record. If the OS refuses (file locked),
              // the entry stays in the recycle bin so the user can retry instead of
              // leaving an untracked file on disk.
              for (const asset of targets) {
                const key = typeof asset.file === 'string' && asset.file !== '' ? resolve(asset.file).toLowerCase() : ''
                if (key !== '' && remainingFiles.has(key)) continue // another asset still uses this file
                if (await assetStore.removeFile(asset)) filesRemoved += 1
                else filesFailed.push(asset.id)
              }
              const removed = await assetStore.purge(targets.filter((asset) => !filesFailed.includes(asset.id)).map((asset) => asset.id))
              if (filesFailed.length > 0) {
                json(response, 409, {
                  ok: false,
                  error: `${filesFailed.length} 个文件被占用或无法删除，对应的素材仍保留在回收站。请关闭占用它的程序后重试`,
                  changed: removed.length,
                  filesRemoved,
                  filesFailed,
                })
                return
              }
              if (removed.length === 0) {
                json(response, 404, { ok: false, error: '回收站中没有这些素材' })
                return
              }
              json(response, 200, { ok: true, changed: removed.length, filesRemoved })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- 在资源管理器里显示文件 / 打开输出目录 ---- */
        const assetRevealRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/assets/reveal',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              if (body?.dir === true) {
                const config = await loadConfig()
                const dir = resolveWorkbenchDir(config)
                await mkdir(dir, { recursive: true })
                json(response, 200, { ok: openInFileManager(dir, false), path: dir })
                return
              }
              const id = typeof body?.id === 'string' ? body.id : ''
              const asset = await assetStore.get(id)
              if (!asset) {
                json(response, 404, { ok: false, error: '资产不存在' })
                return
              }
              json(response, 200, { ok: openInFileManager(asset.file, true), path: asset.file })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- folders: create / rename / delete (assets fall back to 未分类) ---- */
        const foldersRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/folders',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const action = typeof body?.action === 'string' ? body.action : ''
              if (action === 'create') {
                const folder = await assetStore.createFolder(body?.name)
                json(response, 200, { ok: true, folder, folders: await assetStore.listFolders() })
                return
              }
              if (action === 'rename') {
                const folder = await assetStore.renameFolder(typeof body?.id === 'string' ? body.id : '', body?.name)
                json(response, 200, { ok: true, folder, folders: await assetStore.listFolders() })
                return
              }
              if (action === 'delete') {
                const result = await assetStore.deleteFolder(typeof body?.id === 'string' ? body.id : '')
                json(response, 200, { ok: true, ...result, folders: await assetStore.listFolders() })
                return
              }
              json(response, 400, { ok: false, error: '未知的文件夹操作' })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- move one or more assets into a folder (or back to 未分类) ---- */
        const assetMoveRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/assets/move',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const ids = Array.isArray(body?.ids) ? body.ids : typeof body?.id === 'string' ? [body.id] : []
              if (ids.length === 0) {
                json(response, 400, { ok: false, error: '缺少要移动的素材' })
                return
              }
              const folderId = typeof body?.folderId === 'string' && body.folderId !== '' ? body.folderId : null
              const moved = await assetStore.moveAssets(ids, folderId)
              json(response, 200, { ok: true, moved, folderId })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- archive / restore one or more assets (hidden from the default library) ---- */
        const assetArchiveRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/assets/archive',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const ids = Array.isArray(body?.ids) ? body.ids : typeof body?.id === 'string' ? [body.id] : []
              if (ids.length === 0) {
                json(response, 400, { ok: false, error: '缺少要归档的素材' })
                return
              }
              const archived = body?.archived !== false
              const changed = await assetStore.setArchived(ids, archived)
              json(response, 200, { ok: true, changed, archived })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- media streaming: GET ?id=… (supports Range for <video>) ---- */
        const mediaRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/media',
          handler: (request, response) => {
            ;(async () => {
              try {
                const url = new URL(String(request?.url ?? ''), 'http://127.0.0.1')
                const id = url.searchParams.get('id') || ''
                const asset = await assetStore.get(id)
                const info = asset ? await stat(asset.file).catch(() => null) : null
                if (!asset || !info || !info.isFile()) {
                  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
                  response.end('not found')
                  return
                }
                const total = info.size
                const mime = mimeOfExt(asset.file)
                const rangeHeader = typeof request.headers?.range === 'string' ? request.headers.range : ''
                const head = (status, headers) => {
                  response.writeHead(status, {
                    'content-type': mime,
                    'cache-control': 'private, max-age=86400',
                    'accept-ranges': 'bytes',
                    ...headers,
                  })
                }
                if (rangeHeader !== '') {
                  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
                  let start = NaN
                  let end = NaN
                  if (match) {
                    if (match[1] === '' && match[2] !== '') {
                      const suffix = Number(match[2])
                      start = Math.max(0, total - suffix)
                      end = total - 1
                    } else if (match[1] !== '') {
                      start = Number(match[1])
                      end = match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1)
                    }
                  }
                  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
                    response.writeHead(416, { 'content-type': 'text/plain; charset=utf-8', 'content-range': `bytes */${total}` })
                    response.end()
                    return
                  }
                  head(206, { 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': end - start + 1 })
                  if (request.method === 'HEAD') {
                    response.end()
                    return
                  }
                  const stream = createReadStream(asset.file, { start, end })
                  stream.on('error', () => {
                    try {
                      response.end()
                    } catch {
                      /* ignore */
                    }
                  })
                  stream.pipe(response)
                  return
                }
                head(200, { 'content-length': total })
                if (request.method === 'HEAD') {
                  response.end()
                  return
                }
                const stream = createReadStream(asset.file)
                stream.on('error', () => {
                  try {
                    response.end()
                  } catch {
                    /* ignore */
                  }
                })
                stream.pipe(response)
              } catch {
                try {
                  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
                  response.end('not found')
                } catch {
                  /* ignore */
                }
              }
            })()
          },
        }

        /* ---- upload: POST binary body ?name=…&kind=image|video|audio ---- */
        const uploadRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/upload',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const url = new URL(String(request?.url ?? ''), 'http://127.0.0.1')
              const requestedKind = url.searchParams.get('kind') || 'image'
              const kind = requestedKind === 'video' || requestedKind === 'audio' ? requestedKind : 'image'
              const rawName = url.searchParams.get('name') || ''
              const maxBytes = maxRefBytes(kind)
              const buffer = await readRawBody(request, maxBytes)
              if (buffer.length === 0) throw new Error('上传的文件是空的')
              const sniffed = sniffReference(buffer)
              if (sniffed === null) {
                throw new Error(`无法识别这个文件的内容。${kindLabel(kind)}支持常见格式（图片 PNG / JPG / WebP / GIF，音频 MP3 / WAV / M4A / OGG / FLAC，视频 MP4 / WebM / MOV），请确认文件本身没有损坏或被改错扩展名`)
              }
              if (sniffed.kind !== kind) {
                throw new Error(`文件内容是${kindLabel(sniffed.kind)}，但当前要上传的是${kindLabel(kind)}。请切换类型或换一个文件`)
              }
              const ext = sniffed.ext
              const displayName = basename(String(rawName).replace(/[\\/]/g, '_')).slice(0, 120) || 'upload' + ext
              await mkdir(UPLOAD_DIR, { recursive: true })
              const file = join(UPLOAD_DIR, makeId('up') + ext)
              await writeFile(file, buffer)
              json(response, 200, {
                ok: true,
                upload: {
                  id: basename(file, ext),
                  name: displayName,
                  kind,
                  bytes: buffer.length,
                  path: file,
                  mime: mimeOfExt(file),
                  url: SLOT_ROUTE + '/upload-file?id=' + encodeURIComponent(basename(file, ext)),
                },
              })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- upload-file: GET ?id=up_… → preview uploaded reference files ---- */
        const uploadFileRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/upload-file',
          handler: (request, response) => {
            ;(async () => {
              try {
                const url = new URL(String(request?.url ?? ''), 'http://127.0.0.1')
                const id = url.searchParams.get('id') || ''
                if (!/^up_[a-z0-9]+$/i.test(id)) {
                  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
                  response.end('not found')
                  return
                }
                const names = await readdir(UPLOAD_DIR).catch(() => [])
                const found = names.find((name) => name.startsWith(id + '.'))
                const file = found ? join(UPLOAD_DIR, found) : ''
                const info = file !== '' ? await stat(file).catch(() => null) : null
                if (!info || !info.isFile()) {
                  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
                  response.end('not found')
                  return
                }
                response.writeHead(200, {
                  'content-type': mimeOfExt(file),
                  'content-length': info.size,
                  'cache-control': 'private, max-age=3600',
                })
                if (request.method === 'HEAD') {
                  response.end()
                  return
                }
                const stream = createReadStream(file)
                stream.on('error', () => {
                  try {
                    response.end()
                  } catch {
                    /* ignore */
                  }
                })
                stream.pipe(response)
              } catch {
                try {
                  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
                  response.end('not found')
                } catch {
                  /* ignore */
                }
              }
            })()
          },
        }

        /* ---- generate: POST {mode, prompt, images[], video, …} (workbench) ---- */
        const generateRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/generate',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 4 * 1024 * 1024)
              const config = await loadConfig()
              const mode = typeof body?.mode === 'string' ? body.mode : ''
              const prompt = typeof body?.prompt === 'string' ? body.prompt : ''
              if (!['t2i', 'i2i', 't2v', 'i2v', 'v2v'].includes(mode)) throw new Error('mode 必须是 t2i / i2i / t2v / i2v / v2v')
              const images = Array.isArray(body?.images) ? body.images.filter((item) => item && typeof item === 'object') : []
              const removeWatermark = body?.keepWatermark === true ? false : config.removeWatermark !== false

              if (mode === 't2i' || mode === 'i2i') {
                const references = images
                  .filter((item) => !item.role || item.role === 'reference_image' || item.role === 'reference')
                  .map((item) => item)
                if (mode === 'i2i' && references.length === 0) throw new Error('图生图至少需要一张参考图')
                const result = await runImageGeneration({
                  config,
                  prompt,
                  size: typeof body?.size === 'string' && body.size.trim() !== '' ? body.size.trim() : config.size,
                  model: typeof body?.model === 'string' && body.model.trim() !== '' ? body.model.trim() : config.model,
                  references,
                  removeWatermark,
                  dir: resolveWorkbenchDir(config),
                  cwd: '',
                  sessionId: '',
                  source: 'workbench',
                })
                json(response, 200, { ok: true, asset: publicAsset(result.asset) })
                return
              }

              const byRole = (role) => images.filter((item) => item.role === role)
              const firstFrame = body?.firstFrame ?? byRole('first_frame')[0] ?? body?.first_frame
              const lastFrame = body?.lastFrame ?? byRole('last_frame')[0] ?? body?.last_frame
              const referenceImages = [...byRole('reference_image'), ...byRole('reference')]
              const referenceVideo = body?.video ?? body?.referenceVideo ?? null
              const referenceAudio = body?.audio ?? body?.referenceAudio ?? null
              if (mode === 'i2v' && !firstFrame && !lastFrame && referenceImages.length === 0) {
                throw new Error('图生视频至少需要一张首帧图片（或参考图）')
              }
              if (mode === 'v2v' && !referenceVideo) throw new Error('视频生视频需要一段参考视频')
              const { task } = await startVideoTask({
                config,
                prompt,
                firstFrame,
                lastFrame,
                referenceImages,
                referenceVideo,
                referenceAudio,
                model: typeof body?.model === 'string' && body.model.trim() !== '' ? body.model.trim() : undefined,
                resolution: typeof body?.resolution === 'string' && body.resolution.trim() !== '' ? body.resolution.trim() : undefined,
                ratio: typeof body?.ratio === 'string' && body.ratio.trim() !== '' ? body.ratio.trim() : undefined,
                duration: typeof body?.duration === 'number' && Number.isFinite(body.duration) ? body.duration : undefined,
                removeWatermark,
                dir: resolveWorkbenchDir(config),
                cwd: '',
                sessionId: '',
                source: 'workbench',
              })
              json(response, 200, { ok: true, task: publicTask(task) })
            } catch (error) {
              json(response, 200, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- tasks: GET → recent video tasks; refresh runs in the background ---- */
        const tasksRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/tasks',
          handler: (request, response) => {
            ;(async () => {
              try {
                if (request.method !== 'GET') {
                  json(response, 405, { ok: false, error: 'method not allowed' })
                  return
                }
                // Never make the UI wait on provider polling or a slow video
                // download. The shared poller filters active tasks first and
                // de-duplicates refreshes, so calling it here is cheap.
                void pollActiveVideoTasks()
                const fresh = await taskStore.list()
                json(response, 200, { ok: true, tasks: fresh.slice(0, 40).map(publicTask) })
              } catch (error) {
                json(response, 500, { ok: false, error: String(error?.message || error) })
              }
            })()
          },
        }

        /* ---- cancel one video task ---- */
        const taskCancelRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/tasks/cancel',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const id = typeof body?.id === 'string' ? body.id : ''
              const task = await taskStore.get(id)
              if (!task) throw new Error('任务不存在')
              if (task.deletedAt > 0) throw new Error('任务在回收站中，请先恢复后再取消')
              if (isTerminalVideoStatus(task.status)) {
                json(response, 200, { ok: true, task: publicTask(task) })
                return
              }
              const config = await loadConfig()
              try {
                await cancelVideoTask({ baseURL: config.baseURL, apiKey: resolveApiKey(config), taskId: task.providerTaskId })
              } catch (error) {
                const message = String(error?.message || error)
                // 有些上游没有实现 DELETE（ModelGo 返回 400 endpoint not supported by provider）：
                // 记在任务上，工作台不再显示「取消」，也省得每次点都报同一个错。
                if (error?.status === 400 && /not supported|provider_unsupported/i.test(message)) {
                  const updated = await taskStore.update(id, { cancelUnsupported: true, lastCheckedAt: Date.now() })
                  json(response, 200, {
                    ok: false,
                    unsupported: true,
                    task: publicTask(updated),
                    error: '这个模型的上游不支持取消任务，任务会继续执行，完成后照常计费',
                  })
                  return
                }
                json(response, 200, { ok: false, error: '取消失败：' + message })
                return
              }
              const updated = await taskStore.updateIf(id, activeTaskGuard, { status: 'cancelled', error: '已取消', lastCheckedAt: Date.now() })
              if (!updated) {
                // The task finished (or was deleted) while the upstream cancel
                // request was in flight. Never overwrite that newer state.
                const latest = await taskStore.get(id)
                if (!latest) {
                  json(response, 200, { ok: false, error: '任务已不存在' })
                  return
                }
                json(response, 200, { ok: true, task: publicTask(latest) })
                return
              }
              json(response, 200, { ok: true, task: publicTask(updated) })
            } catch (error) {
              json(response, 200, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- task records: soft delete / restore / permanent purge ---- */
        const taskDeleteRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/tasks/delete',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const id = typeof body?.id === 'string' ? body.id : ''
              const task = await taskStore.get(id)
              if (!task || task.deletedAt > 0) {
                json(response, 404, { ok: false, error: '任务不存在或已经在回收站中' })
                return
              }
              const changed = await taskStore.trash(id)
              json(response, 200, { ok: true, changed, trashed: true, stillRunning: !isTerminalVideoStatus(task.status) })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        const taskRestoreRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/tasks/restore',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const id = typeof body?.id === 'string' ? body.id : ''
              const task = await taskStore.get(id)
              if (!task) {
                json(response, 404, { ok: false, error: '任务不存在或已经被彻底删除' })
                return
              }
              const changed = await taskStore.restore(id)
              json(response, 200, { ok: true, changed })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        const taskPurgeRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/tasks/purge',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const body = await readJson(request, 1024 * 1024)
              const ids = idsFromBody(body)
              if (ids.length === 0) {
                json(response, 400, { ok: false, error: '缺少要永久删除的任务' })
                return
              }
              const allTasks = await taskStore.list({ includeDeleted: true })
              const wanted = new Set(ids)
              if (allTasks.some((task) => wanted.has(task.id) && !(task.deletedAt > 0))) {
                json(response, 400, { ok: false, error: '只能永久删除回收站中的任务；请先移入回收站' })
                return
              }
              const removed = await taskStore.purge(ids)
              if (removed.length === 0) {
                json(response, 404, { ok: false, error: '回收站中没有这些任务' })
                return
              }
              json(response, 200, { ok: true, changed: removed.length })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- unified recycle bin: deleted assets + deleted task records ---- */
        const recycleBinRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/recycle-bin',
          handler: (request, response) => {
            ;(async () => {
              try {
                if (request.method !== 'GET') {
                  json(response, 405, { ok: false, error: 'method not allowed' })
                  return
                }
                const allAssets = await assetStore.list({ includeDeleted: true })
                const allTasks = await taskStore.list({ includeDeleted: true })
                const assets = allAssets
                  .filter((asset) => asset.deletedAt > 0)
                  .sort((a, b) => (Number(b.deletedAt) || 0) - (Number(a.deletedAt) || 0))
                const tasks = allTasks
                  .filter((task) => task.deletedAt > 0)
                  .sort((a, b) => (Number(b.deletedAt) || 0) - (Number(a.deletedAt) || 0))
                json(response, 200, {
                  ok: true,
                  assets: assets.map(publicAsset),
                  tasks: tasks.map(publicTask),
                  counts: { assets: assets.length, tasks: tasks.length, total: assets.length + tasks.length },
                })
              } catch (error) {
                json(response, 500, { ok: false, error: String(error?.message || error) })
              }
            })()
          },
        }

        const recycleBinEmptyRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/recycle-bin/empty',
          handler: guardedMutation(async (request, response) => {
            try {
              if (request.method !== 'POST') {
                json(response, 405, { ok: false, error: 'method not allowed' })
                return
              }
              const allAssets = await assetStore.list({ includeDeleted: true })
              const trashedAssets = allAssets.filter((asset) => asset.deletedAt > 0)
              const remainingFiles = new Set(
                allAssets
                  .filter((asset) => !(asset.deletedAt > 0))
                  .filter((asset) => typeof asset.file === 'string' && asset.file !== '')
                  .map((asset) => resolve(asset.file).toLowerCase()),
              )
              let filesRemoved = 0
              const filesFailed = []
              for (const asset of trashedAssets) {
                const key = typeof asset.file === 'string' && asset.file !== '' ? resolve(asset.file).toLowerCase() : ''
                if (key !== '' && remainingFiles.has(key)) continue
                if (await assetStore.removeFile(asset)) filesRemoved += 1
                else filesFailed.push(asset.id)
              }
              const removedAssets = await assetStore.purge(trashedAssets.filter((asset) => !filesFailed.includes(asset.id)).map((asset) => asset.id))
              const removedTasks = await taskStore.purgeTrashed()
              if (filesFailed.length > 0) {
                json(response, 409, {
                  ok: false,
                  error: `${filesFailed.length} 个文件被占用或无法删除，对应的素材仍保留在回收站。请关闭占用它的程序后重试`,
                  assets: removedAssets.length,
                  tasks: removedTasks.length,
                  filesRemoved,
                  filesFailed,
                })
                return
              }
              json(response, 200, {
                ok: true,
                assets: removedAssets.length,
                tasks: removedTasks.length,
                filesRemoved,
              })
            } catch (error) {
              json(response, 400, { ok: false, error: String(error?.message || error) })
            }
          }),
        }

        /* ---- remote models: GET → provider /models with modality hints ---- */
        const remoteModelsRoute = {
          kind: 'exact',
          path: SLOT_ROUTE + '/remote-models',
          handler: (request, response) => {
            ;(async () => {
              try {
                const config = await loadConfig()
                const apiKey = resolveApiKey(config)
                const baseURL = asString(config.baseURL).replace(/\/+$/, '')
                if (baseURL === '') throw new Error('baseURL 为空')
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
                if (!probe.ok) throw new Error(`HTTP ${probe.status}：${payload?.error?.message || text.slice(0, 200)}`)
                const list = Array.isArray(payload?.data) ? payload.data : []
                const models = []
                for (const model of list) {
                  const id = typeof model?.id === 'string' ? model.id : ''
                  if (id === '') continue
                  const outs = Array.isArray(model?.output_modalities)
                    ? model.output_modalities
                    : Array.isArray(model?.output)
                      ? model.output
                      : []
                  const ins = Array.isArray(model?.input_modalities) ? model.input_modalities : []
                  const caps = modelCapabilities(id, outs, ins)
                  models.push({
                    id,
                    image: caps.image,
                    video: caps.video,
                    caps: caps.caps,
                    inputs: ins,
                    outputs: outs,
                  })
                }
                json(response, 200, { ok: true, models })
              } catch (error) {
                json(response, 200, { ok: false, error: String(error?.message || error) })
              }
            })()
          },
        }

        const routes = [
          ['state', stateRoute],
          ['config', configRoute],
          ['test', testRoute],
          ['image', imageRoute],
          ['cost', costRoute],
          ['models', modelsRoute],
          ['price', priceRoute],
          ['assets', assetsRoute],
          ['assets/delete', assetDeleteRoute],
          ['assets/restore', assetRestoreRoute],
          ['assets/purge', assetPurgeRoute],
          ['assets/reveal', assetRevealRoute],
          ['assets/move', assetMoveRoute],
          ['assets/archive', assetArchiveRoute],
          ['folders', foldersRoute],
          ['media', mediaRoute],
          ['upload', uploadRoute],
          ['upload-file', uploadFileRoute],
          ['generate', generateRoute],
          ['tasks', tasksRoute],
          ['tasks/cancel', taskCancelRoute],
          ['tasks/delete', taskDeleteRoute],
          ['tasks/restore', taskRestoreRoute],
          ['tasks/purge', taskPurgeRoute],
          ['recycle-bin', recycleBinRoute],
          ['recycle-bin/empty', recycleBinEmptyRoute],
          ['remote-models', remoteModelsRoute],
        ]
        const registeredDisposers = []
        // Media/file previews are fetched by <img>/<video> tags; everything else
        // (config, assets, cost, models, tasks, mutations) needs the DSH session.
        const previewRoutes = new Set(['image', 'media', 'upload-file'])
        const register = () => {
          for (const [label, route] of routes) {
            try {
              const guardedRoute = previewRoutes.has(label)
                ? route
                : {
                    ...route,
                    handler: (request, response) => {
                      if (browserSession(request) === false) {
                        json(response, 401, { ok: false, error: '这个操作必须来自 DSH 窗口本身' })
                        return
                      }
                      return route.handler(request, response)
                    },
                  }
              const disposeRoute = scoped.webServer.register(guardedRoute)
              if (typeof disposeRoute === 'function') registeredDisposers.push(disposeRoute)
            } catch (error) {
              log(label + ' route registration failed:', error)
            }
          }
          return () => {
            while (registeredDisposers.length > 0) {
              const disposeRoute = registeredDisposers.pop()
              try {
                disposeRoute()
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
        for (const [label, install] of [
          ['generate_image', () => registerTool(scoped, ctx)],
          ['generate_video', () => registerVideoTool(scoped)],
          ['list_media_assets', () => registerAssetListTool(scoped)],
        ]) {
          try {
            const toolDispose = install()
            if (typeof toolDispose === 'function') disposers.push(toolDispose)
          } catch (error) {
            log(label + ' installation failed:', error)
          }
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
  let timer = null
  try {
    timer = setInterval(() => {
      pollActiveVideoTasks().catch(() => {})
    }, VIDEO_POLL_MS)
    if (typeof timer.unref === 'function') timer.unref()
  } catch (error) {
    log('video poller start failed:', error)
  }
  return () => {
    if (timer !== null) {
      try {
        clearInterval(timer)
      } catch {
        /* ignore */
      }
      timer = null
    }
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
export { parseProviders, pickPrice, readDshProviders, modelCapabilities }
