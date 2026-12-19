/**
 * dsh-image-gen — media engine.
 *
 * Pure provider calls with no DSH dependency so the same code runs inside the
 * host plugin and inside the offline tests:
 *   - images : OpenAI Images compatible `POST {base}/images/generations`
 *              (Seedream 5.x on ModelGo; `image` carries i2i references)
 *   - videos : ModelGo generic async tasks (`/content_generation/tasks`) which
 *              also speak the Ark Seedance protocol (`content[]` with roles)
 */

export class MediaApiError extends Error {
  constructor(message, info = {}) {
    super(message)
    this.name = 'MediaApiError'
    this.status = typeof info.status === 'number' ? info.status : 0
    this.code = typeof info.code === 'string' ? info.code : ''
    this.body = typeof info.body === 'string' ? info.body : ''
  }
}

export function trimSlash(value) {
  return String(value ?? '').trim().replace(/\/+$/, '')
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Per-call timeout budgets (ms). Callers may override with options.timeoutMs. */
const TIMEOUTS = {
  imageRequest: 180000,
  imageDownload: 60000,
  videoCreate: 60000,
  videoFetch: 30000,
  videoCancel: 30000,
  videoDownload: 300000,
}

function signalFor(timeoutMs, external) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 0
  const timeout = ms > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : null
  if (timeout && external && typeof AbortSignal.any === 'function') return AbortSignal.any([timeout, external])
  return timeout || external || undefined
}

async function fetchOrThrow(fetchImpl, url, init, label) {
  try {
    return await fetchImpl(url, init)
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new MediaApiError(`${label}超时，请检查网络或稍后重试`)
    if (error?.name === 'AbortError') throw new MediaApiError(`${label}已取消`)
    throw error
  }
}

function errorTextOf(json, text, status) {
  const message = json?.error?.message || json?.message || (typeof json?.error === 'string' ? json.error : '') || text.slice(0, 400) || `HTTP ${status}`
  const code = typeof json?.error?.code === 'string' ? json.error.code : json?.error?.code ? String(json.error.code) : ''
  return { message, code }
}

/* ------------------------------------------------------------------------- *
 * images
 * ------------------------------------------------------------------------- */

/**
 * `options.references`: array of image URLs / data URLs (i2i or multi-reference).
 * `options.outputFormat`: optional 'jpeg' | 'png'.
 * Returns the image bytes as a Buffer.
 */
export async function requestImage(config, prompt, size, model, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const baseURL = trimSlash(config?.baseURL)
  if (baseURL === '') throw new MediaApiError('尚未配置生图 API 地址，请到「设置 → 生图」里填写')
  const apiKey = String(config?.apiKey ?? '')
  if (apiKey === '') throw new MediaApiError(`找不到 API Key：设置页的 Key 为空，凭据文件里也没有 ${config?.apiKeyEnv || '（未指定变量名）'}。请到「设置 → 生图」填写，或先在「设置 → 模型」里配好对应的 Key。`)
  const url = baseURL + '/images/generations'
  const removeWatermark = options.removeWatermark !== undefined ? options.removeWatermark === true : config?.removeWatermark !== false
  const references = Array.isArray(options.references) ? options.references.filter((ref) => typeof ref === 'string' && ref !== '') : []
  const body = {
    model: model || config?.model,
    prompt,
    n: 1,
    size: size || config?.size || '1024x1024',
    response_format: 'b64_json',
    watermark: !removeWatermark,
  }
  if (references.length === 1) body.image = references[0]
  else if (references.length > 1) body.image = references
  if (options.outputFormat === 'png' || options.outputFormat === 'jpeg') body.output_format = options.outputFormat

  const signal = signalFor(options.timeoutMs ?? TIMEOUTS.imageRequest, options.signal)
  const send = async (payload) => {
    const response = await fetchOrThrow(fetchImpl, url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify(payload),
      signal,
    }, '生图请求')
    const text = await response.text()
    return { response, text, json: parseJson(text) }
  }

  let attempt = await send(body)
  // 有些服务商不认识 watermark 参数会 400；去掉它再试一次，不影响出图。
  if (!attempt.response.ok && /watermark|unknown|unexpected|invalid\s*(param|field|argument)|extra\s*(param|field)|unsupported/i.test(attempt.text)) {
    if ('watermark' in body) {
      const retryBody = { ...body }
      delete retryBody.watermark
      attempt = await send(retryBody)
    }
  }
  const { response, text, json } = attempt
  if (!response.ok) {
    const { message, code } = errorTextOf(json, text, response.status)
    const isModelClosed = code === 'ModelNotOpen' || /ModelNotOpen|not activated/i.test(message)
    const hint = isModelClosed ? '（火山账号还没开通这个模型：去火山方舟控制台「模型广场」开通/授权后重试，或改用 ModelGo）' : ''
    throw new MediaApiError(`生图 API 调用失败（HTTP ${response.status}）：${message}${hint}`, {
      status: response.status,
      code,
      body: text,
    })
  }
  const item = json?.data?.[0]
  if (!item) throw new MediaApiError('生图 API 没有返回 data[0]（响应里没有 data[0]）', { status: response.status, body: text.slice(0, 2000) })
  let bytes = null
  if (typeof item.b64_json === 'string' && item.b64_json !== '') {
    bytes = Buffer.from(item.b64_json, 'base64')
  } else if (typeof item.url === 'string' && item.url !== '') {
    const fetched = await fetchOrThrow(fetchImpl, item.url, {
      signal: signalFor(options.downloadTimeoutMs ?? TIMEOUTS.imageDownload),
    }, '下载生成的图片')
    if (!fetched.ok) throw new MediaApiError(`下载生成的图片失败（HTTP ${fetched.status}）`, { status: fetched.status })
    bytes = Buffer.from(await fetched.arrayBuffer())
  }
  if (!bytes || bytes.length === 0) throw new MediaApiError('生图 API 返回里没有图片数据')
  if (bytes.length > 40 * 1024 * 1024) throw new MediaApiError('生成的图片超过 40MB 上限')
  return { bytes, mime: sniffImageType(bytes).mime }
}

export function sniffImageType(bytes) {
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
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { ext: 'gif', mime: 'image/gif' }
  }
  return { ext: 'png', mime: 'image/png' }
}

/** MIME for a local reference file — data URLs must carry a truthful type. */
export function sniffMime(bytes) {
  const sniffed = sniffImageType(bytes)
  if (sniffed.ext === 'png' && !(bytes.length >= 8 && bytes[0] === 0x89)) {
    // sniffImageType defaults to png for unknown bytes; keep a generic fallback for others
    const head = bytes.slice(0, 16).toString('utf8')
    if (head.startsWith('RIFF')) return 'image/webp'
    if (head.startsWith('GIF8')) return 'image/gif'
    if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'application/pdf'
    if (head.startsWith('ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg'
  }
  if (sniffed.ext === 'jpg' && !(bytes[0] === 0xff && bytes[1] === 0xd8)) return 'application/octet-stream'
  if (sniffed.ext === 'webp') return 'image/webp'
  if (sniffed.ext === 'gif') return 'image/gif'
  return sniffed.mime
}

/* ------------------------------------------------------------------------- *
 * videos — ModelGo generic async tasks (Ark Seedance protocol)
 * ------------------------------------------------------------------------- */

/**
 * ModelGo gateway: `{base}/content_generation/tasks`.
 * A Ark-native base URL (`https://ark.cn-beijing.volces.com/api/v3`) keeps
 * the Ark path `{base}/contents/generations/tasks`.
 */
export function tasksEndpoint(baseURL) {
  const base = trimSlash(baseURL)
  if (base === '') return ''
  if (/volces\.com/i.test(base) && /\/api\/v3$/i.test(base)) return base + '/contents/generations/tasks'
  return base + '/content_generation/tasks'
}

export function normalizeVideoStatus(raw) {
  const value = String(raw ?? '').trim().toLowerCase()
  if (['queued', 'pending', 'waiting', 'submitted', 'created'].includes(value)) return 'queued'
  if (['running', 'in_progress', 'processing', 'generating', 'in-progress'].includes(value)) return 'running'
  if (['succeeded', 'success', 'completed', 'complete', 'done', 'finished'].includes(value)) return 'succeeded'
  if (['cancelled', 'canceled', 'expired'].includes(value)) return 'cancelled'
  if (['failed', 'failure', 'error'].includes(value)) return 'failed'
  return value === '' ? 'queued' : value
}

export function isTerminalVideoStatus(status) {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled'
}

export function videoUrlOf(json) {
  if (!json || typeof json !== 'object') return ''
  const candidates = [
    json?.content?.video_url,
    json?.video_url,
    json?.output?.video_url,
    json?.result?.video_url,
    json?.outputs?.[0]?.url,
    json?.data?.[0]?.video_url,
    json?.data?.[0]?.url,
  ]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate !== '') return candidate
  }
  return ''
}

export function interpretVideoTask(json) {
  const status = normalizeVideoStatus(json?.status ?? json?.task_status)
  const errorObj = json?.error
  const error =
    typeof errorObj === 'string'
      ? errorObj
      : errorObj && typeof errorObj === 'object'
        ? errorObj.message || errorObj.code || JSON.stringify(errorObj).slice(0, 300)
        : status === 'failed'
          ? json?.fail_reason || json?.message || '视频任务失败（上游没有给出原因）'
          : ''
  return {
    id: String(json?.id ?? json?.task_id ?? ''),
    status,
    videoUrl: videoUrlOf(json),
    error: typeof error === 'string' ? error : String(error || ''),
    usage: json?.usage ?? null,
    raw: json,
  }
}

/**
 * Build the `content[]` array for Seedance (t2v / i2v / flf2v / multimodal reference).
 * `images`: [{ role: 'first_frame'|'last_frame'|'reference_image', url }]
 */
export function buildVideoContent({ prompt, images = [], video = '', audio = '' }) {
  const content = []
  if (typeof prompt === 'string' && prompt.trim() !== '') content.push({ type: 'text', text: prompt })
  for (const image of images) {
    if (!image || typeof image.url !== 'string' || image.url === '') continue
    content.push({ type: 'image_url', image_url: { url: image.url }, role: image.role || 'reference_image' })
  }
  if (typeof video === 'string' && video !== '') content.push({ type: 'video_url', video_url: { url: video }, role: 'reference_video' })
  if (typeof audio === 'string' && audio !== '') content.push({ type: 'audio_url', audio_url: { url: audio }, role: 'reference_audio' })
  return content
}

/**
 * Create a generic async video task.
 * Returns { id, status, raw }.
 */
export async function createVideoTask(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const baseURL = trimSlash(options.baseURL)
  if (baseURL === '') throw new MediaApiError('尚未配置视频 API 地址（baseURL）')
  const apiKey = String(options.apiKey ?? '')
  if (apiKey === '') throw new MediaApiError('找不到 API Key：请到「设置 → 生图」填写，或在「设置 → 模型」里配好对应的 Key。')
  const endpoint = tasksEndpoint(baseURL)
  const body = { model: options.model, content: options.content }
  if (typeof options.resolution === 'string' && options.resolution !== '') body.resolution = options.resolution
  if (typeof options.ratio === 'string' && options.ratio !== '') body.ratio = options.ratio
  if (typeof options.duration === 'number' && Number.isFinite(options.duration)) body.duration = options.duration
  if (options.generateAudio === true) body.generate_audio = true
  if (options.watermark !== undefined) body.watermark = options.watermark === true
  const response = await fetchOrThrow(fetchImpl, endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
    body: JSON.stringify(body),
    signal: signalFor(options.timeoutMs ?? TIMEOUTS.videoCreate, options.signal),
  }, '创建视频任务')
  const text = await response.text()
  const json = parseJson(text)
  if (!response.ok) {
    const { message, code } = errorTextOf(json, text, response.status)
    throw new MediaApiError(`创建视频任务失败（HTTP ${response.status}）：${message}`, { status: response.status, code, body: text })
  }
  const taskId = String(json?.id ?? json?.task_id ?? json?.data?.task_id ?? json?.data?.id ?? '')
  if (taskId === '') throw new MediaApiError(`创建视频任务成功但没有返回任务 id：${text.slice(0, 300)}`, { status: response.status, body: text })
  const interpreted = interpretVideoTask(json)
  return { id: taskId, status: interpreted.status, raw: json }
}

export async function fetchVideoTask(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const baseURL = trimSlash(options.baseURL)
  const apiKey = String(options.apiKey ?? '')
  const taskId = String(options.taskId ?? '')
  if (taskId === '') throw new MediaApiError('缺少视频任务 id')
  const endpoint = tasksEndpoint(baseURL) + '/' + encodeURIComponent(taskId)
  const response = await fetchOrThrow(fetchImpl, endpoint, {
    method: 'GET',
    headers: { authorization: 'Bearer ' + apiKey },
    signal: signalFor(options.timeoutMs ?? TIMEOUTS.videoFetch, options.signal),
  }, '查询视频任务')
  const text = await response.text()
  const json = parseJson(text)
  if (!response.ok) {
    const { message, code } = errorTextOf(json, text, response.status)
    throw new MediaApiError(`查询视频任务失败（HTTP ${response.status}）：${message}`, { status: response.status, code, body: text })
  }
  return interpretVideoTask(json)
}

export async function cancelVideoTask(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const baseURL = trimSlash(options.baseURL)
  const apiKey = String(options.apiKey ?? '')
  const taskId = String(options.taskId ?? '')
  if (taskId === '') throw new MediaApiError('缺少视频任务 id')
  const endpoint = tasksEndpoint(baseURL) + '/' + encodeURIComponent(taskId)
  const response = await fetchOrThrow(fetchImpl, endpoint, {
    method: 'DELETE',
    headers: { authorization: 'Bearer ' + apiKey },
    signal: signalFor(options.timeoutMs ?? TIMEOUTS.videoCancel, options.signal),
  }, '取消视频任务')
  const text = await response.text()
  const json = parseJson(text)
  if (!response.ok) {
    const { message, code } = errorTextOf(json, text, response.status)
    throw new MediaApiError(`取消视频任务失败（HTTP ${response.status}）：${message}`, { status: response.status, code, body: text })
  }
  return { raw: json, text }
}

/** Download a finished video. The URL is a capability link — never log it. */
export async function downloadVideo(url, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const maxBytes = typeof options.maxBytes === 'number' ? options.maxBytes : 500 * 1024 * 1024
  const response = await fetchOrThrow(fetchImpl, url, {
    signal: signalFor(options.timeoutMs ?? TIMEOUTS.videoDownload, options.signal),
  }, '下载生成的视频')
  if (!response.ok) throw new MediaApiError(`下载生成的视频失败（HTTP ${response.status}）`, { status: response.status })
  const declared = Number(response.headers?.get?.('content-length') || 0)
  if (Number.isFinite(declared) && declared > maxBytes) {
    try { await response.body?.cancel?.() } catch { /* body already closed */ }
    throw new MediaApiError('生成的视频超过大小上限')
  }
  const reader = response.body && typeof response.body.getReader === 'function' ? response.body.getReader() : null
  let buffer
  if (reader) {
    const chunks = []
    let total = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value || value.byteLength === 0) continue
        total += value.byteLength
        if (total > maxBytes) {
          try { await reader.cancel() } catch { /* stream already closed */ }
          throw new MediaApiError('生成的视频超过大小上限')
        }
        chunks.push(value)
      }
    } catch (error) {
      if (error instanceof MediaApiError) throw error
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new MediaApiError('下载生成的视频超时，请稍后重试')
      throw error
    }
    buffer = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total)
  } else {
    // Minimal fetch doubles in tests may expose only arrayBuffer().
    buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > maxBytes) throw new MediaApiError('生成的视频超过大小上限')
  }
  if (buffer.length === 0) throw new MediaApiError('生成的视频为空')
  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase()
  let ext = 'mp4'
  if (contentType.includes('webm')) ext = 'webm'
  else if (contentType.includes('quicktime')) ext = 'mov'
  try {
    const pathname = new URL(url).pathname.toLowerCase()
    const match = /\.(mp4|webm|mov)$/.exec(pathname)
    if (match) ext = match[1]
  } catch {
    /* url parse failure: keep mp4 */
  }
  return { bytes: buffer, ext }
}

export function isVideoModelName(name) {
  if (typeof name !== 'string' || name.trim() === '') return false
  return /seedance|video|veo|sora|kling|runway|wan[0-9.]|hailuo|pixverse|v2v|t2v|i2v|happywan|minimax-h3(?!-image)/i.test(name)
}
