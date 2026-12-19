// End-to-end route tests for the workbench API: a real local HTTP server in
// front of the plugin's route handlers, with the provider fetch stubbed.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const testHome = mkdtempSync(join(tmpdir(), 'dsh-img-api-'))
process.env.DSH_HOME = testHome
const dataDir = join(testHome, 'plugin-data', 'dsh-image-gen')
mkdirSync(dataDir, { recursive: true })
writeFileSync(
  join(dataDir, 'config.json'),
  JSON.stringify({
    provider: 'modelgo',
    baseURL: 'https://api.modelgo.ai/v1',
    model: 'doubao-seedream-5.5',
    videoModel: 'doubao-seedance-2.0-fast',
    apiKey: 'test-key',
    size: '1024x1024',
    pricePerImage: 0.2,
    removeWatermark: true,
    displayMode: 'both',
    videoResolution: '720p',
    videoDuration: 5,
    videoRatio: '16:9',
    outputDir: join(testHome, 'workbench-out'),
  }),
)

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const PNG_BYTES = Buffer.from(PNG_B64, 'base64')

const { apply } = await import('../index.js')

const routes = new Map()
const tools = new Map()
const guards = []
let authenticated = true
const scopedWeb = {
  webServer: {
    register(route) {
      routes.set(route.path, route)
      return () => routes.delete(route.path)
    },
  },
  get(name) {
    if (name === 'connection') return { browserAuth: { isAuthenticated: () => authenticated } }
    if (name === 'webServer') return { protocol: 'http:' }
    return undefined
  },
  effect(fn) {
    return fn()
  },
}
const fakeCtx = {
  inject(deps, cb) {
    if (deps.includes('tools')) {
      cb({
        tools: {
          register(definition) {
            tools.set(definition.name, definition)
            return () => tools.delete(definition.name)
          },
          guard(fn) {
            guards.push(fn)
          },
        },
        get: () => undefined,
      })
    }
    if (deps.includes('webServer')) cb(scopedWeb)
  },
  get: () => undefined,
}
const disposePlugin = apply(fakeCtx)

let base = ''
const originalFetch = globalThis.fetch
const providerCalls = []
let videoPollCount = 0
let nextVideoTask = { id: 'gw_test_1', status: 'queued' }
let cancelRejected = false
let newAssetId = ''
let pollGate = null

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    async text() {
      return JSON.stringify(body)
    },
    async arrayBuffer() {
      return new TextEncoder().encode(JSON.stringify(body)).buffer
    },
  }
}

globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input?.url || String(input)
  if (url.startsWith(base)) return originalFetch(input, init)
  const body = init?.body ? JSON.parse(String(init.body)) : null
  providerCalls.push({ url, method: init?.method || 'GET', body })
  if (/\/images\/generations$/.test(url)) return jsonResponse(200, { data: [{ b64_json: PNG_B64 }] })
  if (/\/content_generation\/tasks$/.test(url) && (init?.method || 'GET') === 'POST') {
    return jsonResponse(200, { id: nextVideoTask.id, status: nextVideoTask.status })
  }
  if (/\/content_generation\/tasks\/gw_/.test(url)) {
    if (init?.method === 'DELETE') {
      if (cancelRejected) return jsonResponse(400, { error: { code: 'provider_unsupported', message: 'endpoint not supported by provider' } })
      return jsonResponse(200, { id: 'gw_test_1', status: 'cancelled' })
    }
    if (pollGate) await pollGate.promise
    videoPollCount += 1
    if (videoPollCount < 1) return jsonResponse(200, { id: 'gw_test_1', status: 'running' })
    return jsonResponse(200, { id: 'gw_test_1', status: 'succeeded', content: { video_url: 'https://cdn.example.test/v.mp4' } })
  }
  if (url === 'https://cdn.example.test/v.mp4') {
    const bytes = Buffer.from('fake-mp4-bytes')
    return {
      ok: true,
      status: 200,
      headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? 'video/mp4' : null) },
      async arrayBuffer() {
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      },
    }
  }
  throw new Error('unexpected fetch: ' + url)
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://x').pathname
  const route = routes.get(pathname)
  if (!route) {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
    return
  }
  try {
    route.handler(req, res)
  } catch (error) {
    res.writeHead(500, { 'content-type': 'text/plain' })
    res.end(String(error?.message || error))
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
base = `http://127.0.0.1:${server.address().port}`

async function getJson(path) {
  const response = await originalFetch(base + path)
  return { status: response.status, body: await response.json() }
}
async function postJson(path, body) {
  const response = await originalFetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

test.after(async () => {
  globalThis.fetch = originalFetch
  disposePlugin?.()
  await new Promise((resolve) => server.close(resolve))
  try {
    rmSync(testHome, { recursive: true, force: true })
  } catch {}
})

test('plugin registers the new tools and routes', () => {
  assert.ok(tools.has('generate_image'))
  assert.ok(tools.has('generate_video'))
  assert.ok(tools.has('list_media_assets'))
  assert.ok(routes.has('/dsh-image-gen/assets'))
  assert.ok(routes.has('/dsh-image-gen/upload'))
  assert.ok(routes.has('/dsh-image-gen/generate'))
  assert.ok(routes.has('/dsh-image-gen/tasks'))
  assert.ok(routes.has('/dsh-image-gen/media'))
  assert.ok(routes.has('/dsh-image-gen/remote-models'))
  assert.equal(guards.length, 1)
})

test('GET /config exposes video defaults and the workbench output dir', async () => {
  const { status, body } = await getJson('/dsh-image-gen/config')
  assert.equal(status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.config.videoModel, 'doubao-seedance-2.0-fast')
  assert.equal(body.config.videoResolution, '720p')
  assert.equal(body.config.videoDuration, 5)
  assert.equal(body.config.videoRatio, '16:9')
  assert.equal(body.paths.outputDir, join(testHome, 'workbench-out'))
})

test('POST /upload stores the bytes under the uploads dir', async () => {
  const response = await originalFetch(base + '/dsh-image-gen/upload?name=' + encodeURIComponent('猫 图.png') + '&kind=image', {
    method: 'POST',
    headers: { 'content-type': 'image/png' },
    body: PNG_BYTES,
  })
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.upload.name, '猫 图.png')
  assert.equal(body.upload.kind, 'image')
  assert.equal(body.upload.bytes, PNG_BYTES.length)
  assert.ok(existsSync(body.upload.path))
  assert.equal(body.upload.mime, 'image/png')
})

test('POST /upload validates real file content, declared kind and size limit', async () => {
  const spoofed = await originalFetch(base + '/dsh-image-gen/upload?name=evil.png&kind=image', { method: 'POST', body: Buffer.from('not really a png') })
  const spoofedBody = await spoofed.json()
  assert.equal(spoofed.status, 400)
  assert.equal(spoofedBody.ok, false)
  assert.match(spoofedBody.error, /无法识别这个文件的内容/)

  const mismatched = await originalFetch(base + '/dsh-image-gen/upload?name=ref.mp4&kind=video', { method: 'POST', body: PNG_BYTES })
  const mismatchedBody = await mismatched.json()
  assert.equal(mismatched.status, 400)
  assert.equal(mismatchedBody.ok, false)
  assert.match(mismatchedBody.error, /文件内容是参考图.*当前要上传的是参考视频/)

  const mp4 = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom'), Buffer.from('video-bytes')])
  const video = await originalFetch(base + '/dsh-image-gen/upload?name=clip.mov&kind=video', { method: 'POST', body: mp4 })
  const videoBody = await video.json()
  assert.equal(video.status, 200)
  assert.equal(videoBody.ok, true)
  assert.equal(videoBody.upload.mime, 'video/mp4', 'extension is canonicalized from sniffed content')
  assert.ok(videoBody.upload.path.endsWith('.mp4'))

  const oversized = Buffer.alloc(15 * 1024 * 1024 + 1)
  PNG_BYTES.copy(oversized)
  const tooBig = await originalFetch(base + '/dsh-image-gen/upload?name=big.png&kind=image', { method: 'POST', body: oversized })
  const tooBigBody = await tooBig.json()
  assert.equal(tooBig.status, 400)
  assert.equal(tooBigBody.ok, false)
  assert.match(tooBigBody.error, /超过 15 MB 上限/)
})

test('POST /generate t2i → asset is saved, listed and streamed with Range support', async () => {
  const generated = await postJson('/dsh-image-gen/generate', { mode: 't2i', prompt: '一只在窗台上的橘猫' })
  assert.equal(generated.body.ok, true, generated.body.error)
  const asset = generated.body.asset
  assert.equal(asset.kind, 'image')
  assert.equal(asset.mode, 't2i')
  assert.equal(asset.prompt, '一只在窗台上的橘猫')
  assert.equal(asset.model, 'doubao-seedream-5.5')
  assert.ok(existsSync(asset.file))
  assert.ok(asset.file.startsWith(join(testHome, 'workbench-out')))
  newAssetId = asset.id

  const listed = await getJson('/dsh-image-gen/assets')
  assert.equal(listed.body.ok, true)
  assert.ok(listed.body.assets.some((item) => item.id === asset.id && typeof item.url === 'string'))

  const full = await originalFetch(base + asset.url)
  assert.equal(full.status, 200)
  assert.equal(full.headers.get('content-type'), 'image/png')
  assert.equal((await full.arrayBuffer()).byteLength, PNG_BYTES.length)

  const ranged = await originalFetch(base + asset.url, { headers: { range: 'bytes=0-3' } })
  assert.equal(ranged.status, 206)
  assert.equal(ranged.headers.get('content-range'), `bytes 0-3/${PNG_BYTES.length}`)
  assert.equal((await ranged.arrayBuffer()).byteLength, 4)
})

test('POST /generate i2i sends the reference as a data URL in the image field', async () => {
  const upload = await originalFetch(base + '/dsh-image-gen/upload?name=ref.png&kind=image', { method: 'POST', body: PNG_BYTES })
  const uploadBody = await upload.json()
  const before = providerCalls.length
  const generated = await postJson('/dsh-image-gen/generate', {
    mode: 'i2i',
    prompt: '把背景改成海边',
    images: [{ role: 'reference_image', path: uploadBody.upload.path }],
  })
  assert.equal(generated.body.ok, true, generated.body.error)
  assert.equal(generated.body.asset.mode, 'i2i')
  const call = providerCalls.slice(before).find((item) => item.url.endsWith('/images/generations'))
  assert.ok(call, 'image API called')
  assert.equal(typeof call.body.image, 'string')
  assert.ok(call.body.image.startsWith('data:image/png;base64,'))
  assert.equal(call.body.prompt, '把背景改成海边')
})

test('POST /generate i2i without any reference is rejected with ok:false', async () => {
  const result = await postJson('/dsh-image-gen/generate', { mode: 'i2i', prompt: '没有参考图' })
  assert.equal(result.body.ok, false)
  assert.match(result.body.error, /至少需要一张参考图/)
})

test('POST /generate v2v creates a task; /tasks polls it to succeeded and downloads the mp4', async () => {
  const MP4_HEADER = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom'), Buffer.from('fake-input-video')])
  const upload = await originalFetch(base + '/dsh-image-gen/upload?name=ref.mp4&kind=video', { method: 'POST', body: MP4_HEADER })
  const uploadBody = await upload.json()
  const before = providerCalls.length
  const generated = await postJson('/dsh-image-gen/generate', {
    mode: 'v2v',
    prompt: '把视频转成赛博朋克风格',
    video: { path: uploadBody.upload.path },
  })
  assert.equal(generated.body.ok, true, generated.body.error)
  assert.equal(generated.body.task.mode, 'v2v')
  assert.equal(generated.body.task.status, 'queued')
  const created = providerCalls.slice(before).find((item) => item.url.endsWith('/content_generation/tasks') && item.method === 'POST')
  assert.equal(created.body.model, 'doubao-seedance-2.0-fast')
  assert.equal(created.body.content[0].type, 'text')
  const videoContent = created.body.content.find((item) => item.type === 'video_url')
  assert.ok(videoContent.video_url.url.startsWith('data:video/mp4;base64,'))

  let task = null
  for (let i = 0; i < 20; i += 1) {
    const listed = await getJson('/dsh-image-gen/tasks')
    task = listed.body.tasks.find((item) => item.id === generated.body.task.id)
    if (task && task.status === 'succeeded') break
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  assert.equal(task.status, 'succeeded', task.error)
  assert.ok(task.assetId)
  assert.ok(existsSync(task.file))
  assert.equal(readFileSync(task.file).toString(), 'fake-mp4-bytes')

  const streamed = await originalFetch(base + '/dsh-image-gen/media?id=' + encodeURIComponent(task.assetId))
  assert.equal(streamed.status, 200)
  assert.equal(streamed.headers.get('content-type'), 'video/mp4')
  const ranged = await originalFetch(base + '/dsh-image-gen/media?id=' + encodeURIComponent(task.assetId), { headers: { range: 'bytes=0-3' } })
  assert.equal(ranged.status, 206)
  assert.equal(ranged.headers.get('content-range'), 'bytes 0-3/14')

  const assets = await getJson('/dsh-image-gen/assets')
  assert.ok(assets.body.assets.some((item) => item.kind === 'video' && item.id === task.assetId && item.duration === 5))
})

test('GET /tasks responds immediately while the provider poll is slow, then refreshes in the background', async () => {
  const generated = await postJson('/dsh-image-gen/generate', { mode: 't2v', prompt: '慢轮询测试' })
  assert.equal(generated.body.ok, true, generated.body.error)
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  pollGate = { promise: gate }
  const timer = setTimeout(() => {
    pollGate = null
    release()
  }, 800)
  try {
    const started = Date.now()
    const listed = await getJson('/dsh-image-gen/tasks')
    const elapsed = Date.now() - started
    assert.ok(elapsed < 500, `GET /tasks waited ${elapsed}ms on the provider poll`)
    assert.ok(listed.body.tasks.some((item) => item.id === generated.body.task.id))
  } finally {
    clearTimeout(timer)
    pollGate = null
    release()
  }

  let task = null
  for (let i = 0; i < 30; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50))
    const listed = await getJson('/dsh-image-gen/tasks')
    task = listed.body.tasks.find((item) => item.id === generated.body.task.id)
    if (task && task.status === 'succeeded') break
  }
  assert.equal(task?.status, 'succeeded', task?.error)
})

test('POST /tasks/cancel cancels upstream; an unsupported DELETE is remembered on the task', async () => {
  const first = await postJson('/dsh-image-gen/generate', { mode: 't2v', prompt: '取消测试 A' })
  assert.equal(first.body.ok, true, first.body.error)
  cancelRejected = true
  const rejected = await postJson('/dsh-image-gen/tasks/cancel', { id: first.body.task.id })
  assert.equal(rejected.body.ok, false)
  assert.equal(rejected.body.unsupported, true)
  assert.equal(rejected.body.task.cancelUnsupported, true)
  assert.match(rejected.body.error, /不支持取消/)

  const second = await postJson('/dsh-image-gen/generate', { mode: 't2v', prompt: '取消测试 B' })
  cancelRejected = false
  const cancelled = await postJson('/dsh-image-gen/tasks/cancel', { id: second.body.task.id })
  assert.equal(cancelled.body.ok, true, cancelled.body.error)
  assert.equal(cancelled.body.task.status, 'cancelled')
  assert.equal(Boolean(cancelled.body.task.cancelUnsupported), false)
})

test('mutating routes reject requests that do not come from the DSH window', async () => {
  authenticated = false
  try {
    const generated = await postJson('/dsh-image-gen/generate', { mode: 't2i', prompt: 'x' })
    assert.equal(generated.status, 401)
    assert.equal(generated.body.ok, false)
  } finally {
    authenticated = true
  }
})

test('non-mutation GET routes also require the DSH window, while media previews stay public', async () => {
  authenticated = false
  try {
    for (const path of ['/dsh-image-gen/config', '/dsh-image-gen/assets', '/dsh-image-gen/cost', '/dsh-image-gen/tasks', '/dsh-image-gen/recycle-bin']) {
      const result = await getJson(path)
      assert.equal(result.status, 401, path)
      assert.equal(result.body.ok, false)
      assert.match(result.body.error, /DSH 窗口/)
    }
    const preview = await originalFetch(base + '/dsh-image-gen/media?id=' + encodeURIComponent(newAssetId))
    assert.equal(preview.status, 200, 'the browser can still show media in <img>/<video>')
    assert.equal((await preview.arrayBuffer()).byteLength, PNG_BYTES.length)
  } finally {
    authenticated = true
  }
})

test('GET /image refuses arbitrary host paths but serves images that are in the asset library', async () => {
  const outside = join(testHome, 'outside.png')
  writeFileSync(outside, PNG_BYTES)
  const denied = await originalFetch(base + '/dsh-image-gen/image?path=' + encodeURIComponent(outside))
  assert.equal(denied.status, 404)
  const listed = await getJson('/dsh-image-gen/assets')
  const asset = listed.body.assets.find((item) => item.id === newAssetId)
  assert.ok(asset)
  const allowed = await originalFetch(base + '/dsh-image-gen/image?path=' + encodeURIComponent(asset.file))
  assert.equal(allowed.status, 200)
  assert.equal((await allowed.arrayBuffer()).byteLength, PNG_BYTES.length)
})

test('list_media_assets returns both image and video assets and is not gated', async () => {
  const result = await tools.get('list_media_assets').execute({ limit: 10 })
  assert.ok(result.count >= 2)
  assert.equal(result.assets[0].kind, 'video')
  assert.ok(result.assets.some((item) => item.kind === 'image'))
})

test('asset recycle bin: delete is soft, restore and permanent purge manage the local file', async () => {
  const listed = await getJson('/dsh-image-gen/assets')
  const image = listed.body.assets.find((item) => item.id === newAssetId)
  const activePurge = await postJson('/dsh-image-gen/assets/purge', { id: image.id })
  assert.equal(activePurge.body.ok, false)
  assert.match(activePurge.body.error, /只能永久删除回收站中的素材/)

  const removed = await postJson('/dsh-image-gen/assets/delete', { id: image.id })
  assert.equal(removed.body.ok, true)
  assert.equal(removed.body.changed, 1)
  assert.equal(removed.body.trashed, true)
  assert.equal(existsSync(image.file), true, 'soft delete keeps the local file')

  let after = await getJson('/dsh-image-gen/assets')
  assert.equal(after.body.assets.some((item) => item.id === image.id), false)
  let bin = await getJson('/dsh-image-gen/recycle-bin')
  assert.ok(bin.body.assets.some((item) => item.id === image.id && item.deletedAt > 0))
  assert.ok(bin.body.counts.assets >= 1)

  const restored = await postJson('/dsh-image-gen/assets/restore', { id: image.id })
  assert.equal(restored.body.ok, true)
  assert.equal(restored.body.changed, 1)
  after = await getJson('/dsh-image-gen/assets')
  assert.ok(after.body.assets.some((item) => item.id === image.id))
  bin = await getJson('/dsh-image-gen/recycle-bin')
  assert.equal(bin.body.assets.some((item) => item.id === image.id), false)

  await postJson('/dsh-image-gen/assets/delete', { id: image.id })
  const purged = await postJson('/dsh-image-gen/assets/purge', { id: image.id })
  assert.equal(purged.body.ok, true)
  assert.equal(purged.body.filesRemoved, 1)
  assert.equal(existsSync(image.file), false)
  after = await getJson('/dsh-image-gen/assets')
  assert.equal(after.body.assets.some((item) => item.id === image.id), false)
  bin = await getJson('/dsh-image-gen/recycle-bin')
  assert.equal(bin.body.assets.some((item) => item.id === image.id), false)
})

test('GET /remote-models maps output_modalities into image/video flags', async () => {
  const before = globalThis.fetch
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.startsWith(base)) return originalFetch(input)
    return jsonResponse(200, {
      data: [
        { id: 'doubao-seedream-5.5', output_modalities: ['image'] },
        { id: 'doubao-seedance-2.0-fast', output_modalities: ['video'], input_modalities: ['text'] },
      ],
    })
  }
  try {
    const result = await getJson('/dsh-image-gen/remote-models')
    assert.equal(result.body.ok, true)
    const image = result.body.models.find((item) => item.id === 'doubao-seedream-5.5')
    const video = result.body.models.find((item) => item.id === 'doubao-seedance-2.0-fast')
    assert.equal(image.image, true)
    assert.equal(image.video, false)
    assert.equal(video.video, true)
    assert.equal(video.image, false)
    assert.ok(image.caps.includes('t2i'))
    assert.ok(image.caps.includes('i2i'))
    assert.deepEqual(video.caps, ['t2v'])
  } finally {
    globalThis.fetch = before
  }
})

test('folders: create, rename, move assets, delete (assets fall back to 未分类)', async () => {
  const created = await postJson('/dsh-image-gen/folders', { action: 'create', name: '  我的作品  ' })
  assert.equal(created.status, 200)
  assert.equal(created.body.ok, true)
  assert.equal(created.body.folder.name, '我的作品')
  const folderId = created.body.folder.id
  assert.ok(created.body.folders.some((item) => item.id === folderId))

  const duplicate = await postJson('/dsh-image-gen/folders', { action: 'create', name: '我的作品' })
  assert.equal(duplicate.body.ok, false)
  assert.match(duplicate.body.error, /同名/)

  const emptyName = await postJson('/dsh-image-gen/folders', { action: 'create', name: '   ' })
  assert.equal(emptyName.body.ok, false)

  const renamed = await postJson('/dsh-image-gen/folders', { action: 'rename', id: folderId, name: '精选' })
  assert.equal(renamed.body.ok, true)
  assert.equal(renamed.body.folder.name, '精选')

  const listed = await getJson('/dsh-image-gen/assets')
  assert.ok(Array.isArray(listed.body.folders))
  const image = listed.body.assets.find((item) => item.kind === 'image')
  assert.ok(image, 'expected an image asset left from the earlier generation tests')

  const moved = await postJson('/dsh-image-gen/assets/move', { ids: [image.id], folderId })
  assert.equal(moved.body.ok, true)
  assert.equal(moved.body.moved, 1)
  let after = await getJson('/dsh-image-gen/assets')
  assert.equal(after.body.assets.find((item) => item.id === image.id).folderId, folderId)

  const missingFolder = await postJson('/dsh-image-gen/assets/move', { ids: [image.id], folderId: 'fld_missing' })
  assert.equal(missingFolder.body.ok, false)

  const backToNone = await postJson('/dsh-image-gen/assets/move', { ids: [image.id], folderId: null })
  assert.equal(backToNone.body.ok, true)
  after = await getJson('/dsh-image-gen/assets')
  assert.equal(after.body.assets.find((item) => item.id === image.id).folderId, null)

  await postJson('/dsh-image-gen/assets/move', { ids: [image.id], folderId })
  const deleted = await postJson('/dsh-image-gen/folders', { action: 'delete', id: folderId })
  assert.equal(deleted.body.ok, true)
  assert.equal(deleted.body.moved, 1)
  after = await getJson('/dsh-image-gen/assets')
  assert.equal(after.body.assets.find((item) => item.id === image.id).folderId, null)
  assert.equal(after.body.folders.some((item) => item.id === folderId), false)
})

test('archive: archive flags an asset, can be repeated, and can be restored', async () => {
  const listed = await getJson('/dsh-image-gen/assets')
  const image = listed.body.assets.find((item) => item.kind === 'image')
  assert.ok(image, 'expected an image asset left from the earlier generation tests')

  const archived = await postJson('/dsh-image-gen/assets/archive', { ids: [image.id], archived: true })
  assert.equal(archived.status, 200)
  assert.equal(archived.body.ok, true)
  assert.equal(archived.body.changed, 1)
  assert.equal(archived.body.archived, true)

  let after = await getJson('/dsh-image-gen/assets')
  assert.equal(after.body.assets.find((item) => item.id === image.id).archived, true)
  assert.ok(after.body.counts.archived >= 1)

  const again = await postJson('/dsh-image-gen/assets/archive', { ids: [image.id], archived: true })
  assert.equal(again.body.changed, 0)

  const missing = await postJson('/dsh-image-gen/assets/archive', { archived: true })
  assert.equal(missing.body.ok, false)

  const restored = await postJson('/dsh-image-gen/assets/archive', { ids: [image.id], archived: false })
  assert.equal(restored.body.ok, true)
  assert.equal(restored.body.changed, 1)
  after = await getJson('/dsh-image-gen/assets')
  assert.equal(after.body.assets.find((item) => item.id === image.id).archived, false)
})

test('task recycle bin: delete keeps the finished asset, restore revives polling, purge removes only the record', async () => {
  const listed = await getJson('/dsh-image-gen/tasks')
  const succeeded = listed.body.tasks.find((item) => item.status === 'succeeded' && item.assetId)
  assert.ok(succeeded, 'expected a succeeded video task with an asset')
  const assetId = succeeded.assetId
  const assetsBefore = await getJson('/dsh-image-gen/assets')
  assert.ok(assetsBefore.body.assets.some((item) => item.id === assetId))

  const removed = await postJson('/dsh-image-gen/tasks/delete', { id: succeeded.id })
  assert.equal(removed.body.ok, true)
  assert.equal(removed.body.changed, 1)
  assert.equal(removed.body.trashed, true)
  assert.equal(removed.body.stillRunning, false)
  let after = await getJson('/dsh-image-gen/tasks')
  assert.equal(after.body.tasks.some((item) => item.id === succeeded.id), false)
  let bin = await getJson('/dsh-image-gen/recycle-bin')
  assert.ok(bin.body.tasks.some((item) => item.id === succeeded.id))
  const media = await originalFetch(base + '/dsh-image-gen/media?id=' + encodeURIComponent(assetId))
  assert.equal(media.status, 200, 'task deletion does not delete the asset')

  const restored = await postJson('/dsh-image-gen/tasks/restore', { id: succeeded.id })
  assert.equal(restored.body.ok, true)
  after = await getJson('/dsh-image-gen/tasks')
  assert.ok(after.body.tasks.some((item) => item.id === succeeded.id))

  const active = await postJson('/dsh-image-gen/generate', { mode: 't2v', prompt: '回收站活跃任务' })
  assert.equal(active.body.ok, true, active.body.error)
  const activeRemoved = await postJson('/dsh-image-gen/tasks/delete', { id: active.body.task.id })
  assert.equal(activeRemoved.body.ok, true)
  assert.equal(activeRemoved.body.stillRunning, true)
  await postJson('/dsh-image-gen/tasks/restore', { id: active.body.task.id })
  const cancelled = await postJson('/dsh-image-gen/tasks/cancel', { id: active.body.task.id })
  assert.equal(cancelled.body.ok, true, cancelled.body.error)

  await postJson('/dsh-image-gen/tasks/delete', { id: succeeded.id })
  const purged = await postJson('/dsh-image-gen/tasks/purge', { id: succeeded.id })
  assert.equal(purged.body.ok, true)
  assert.equal(purged.body.changed, 1)
  after = await getJson('/dsh-image-gen/tasks')
  assert.equal(after.body.tasks.some((item) => item.id === succeeded.id), false)
  bin = await getJson('/dsh-image-gen/recycle-bin')
  assert.equal(bin.body.tasks.some((item) => item.id === succeeded.id), false)
  const assetsAfter = await getJson('/dsh-image-gen/assets')
  assert.ok(assetsAfter.body.assets.some((item) => item.id === assetId), 'purging the task record never deletes its asset')
})

test('empty recycle bin purges trashed assets and tasks and removes asset files', async () => {
  const generated = await postJson('/dsh-image-gen/generate', { mode: 't2i', prompt: '清空回收站测试' })
  assert.equal(generated.body.ok, true, generated.body.error)
  const asset = generated.body.asset
  const created = await postJson('/dsh-image-gen/generate', { mode: 't2v', prompt: '清空回收站任务' })
  assert.equal(created.body.ok, true, created.body.error)
  assert.equal((await postJson('/dsh-image-gen/assets/delete', { id: asset.id })).body.ok, true)
  assert.equal((await postJson('/dsh-image-gen/tasks/delete', { id: created.body.task.id })).body.ok, true)

  const emptied = await postJson('/dsh-image-gen/recycle-bin/empty', {})
  assert.equal(emptied.body.ok, true)
  assert.ok(emptied.body.assets >= 1)
  assert.ok(emptied.body.tasks >= 1)
  assert.ok(emptied.body.filesRemoved >= 1)
  assert.equal(existsSync(asset.file), false)
  const bin = await getJson('/dsh-image-gen/recycle-bin')
  assert.equal(bin.body.counts.total, 0)
  const assets = await getJson('/dsh-image-gen/assets')
  assert.equal(assets.body.assets.some((item) => item.id === asset.id), false)
  const tasks = await getJson('/dsh-image-gen/tasks')
  assert.equal(tasks.body.tasks.some((item) => item.id === created.body.task.id), false)
})

test('workbench output dir: POST /config persists outputDir, resolves paths, and restores the default', async () => {
  const initial = await getJson('/dsh-image-gen/config')
  assert.equal(initial.body.config.outputDir, join(testHome, 'workbench-out'))

  const customDir = join(testHome, 'custom-media-out')
  const saved = await postJson('/dsh-image-gen/config', {
    config: { ...initial.body.config, outputDir: customDir },
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.ok, true)
  assert.equal(saved.body.config.outputDir, customDir)
  assert.equal(saved.body.config.apiKey, '')
  assert.equal(saved.body.config.hasApiKey, true)
  assert.equal(saved.body.config.model, 'doubao-seedream-5.5')
  // Saving a config built from the GET response (no key echoed) must keep the stored key.
  const onDisk = JSON.parse(readFileSync(join(dataDir, 'config.json'), 'utf8'))
  assert.equal(onDisk.apiKey, 'test-key')
  assert.equal(onDisk.outputDir, customDir)

  const custom = await getJson('/dsh-image-gen/config')
  assert.equal(custom.body.config.outputDir, customDir)
  assert.equal(custom.body.paths.outputDir, customDir)

  const defaulted = await postJson('/dsh-image-gen/config', {
    config: { ...initial.body.config, outputDir: '' },
  })
  assert.equal(defaulted.body.ok, true)
  assert.equal(defaulted.body.config.outputDir, '')
  const after = await getJson('/dsh-image-gen/config')
  assert.equal(after.body.paths.outputDir, after.body.paths.defaultOutputDir)
})

test('config never echoes the API key, blank saves keep it, explicit replace and clear work', async () => {
  const configPath = join(dataDir, 'config.json')
  const initial = await getJson('/dsh-image-gen/config')
  assert.equal(initial.status, 200)
  assert.equal(initial.body.config.apiKey, '')
  assert.equal(initial.body.config.hasApiKey, true)
  assert.equal(JSON.stringify(initial.body).includes('test-key'), false, 'no key material in the GET response')

  const kept = await postJson('/dsh-image-gen/config', { config: { ...initial.body.config, apiKey: '' } })
  assert.equal(kept.body.ok, true)
  assert.equal(kept.body.config.hasApiKey, true)
  assert.equal(kept.body.config.apiKey, '')
  assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).apiKey, 'test-key')

  const masked = await postJson('/dsh-image-gen/config', { config: { ...initial.body.config, apiKey: '••••••••' } })
  assert.equal(masked.body.ok, true)
  assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).apiKey, 'test-key', 'a masked placeholder never overwrites the key')

  const replaced = await postJson('/dsh-image-gen/config', { config: { ...initial.body.config, apiKey: 'new-test-key' } })
  assert.equal(replaced.body.ok, true)
  assert.equal(replaced.body.config.hasApiKey, true)
  assert.equal(replaced.body.config.apiKey, '')
  assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).apiKey, 'new-test-key')

  const cleared = await postJson('/dsh-image-gen/config', { config: { ...replaced.body.config, apiKey: '' }, clearApiKey: true })
  assert.equal(cleared.body.ok, true)
  assert.equal(cleared.body.config.hasApiKey, false)
  assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).apiKey, '')
})

test('a damaged config file gives a clear error and can be replaced by saving a fresh config', async () => {
  const configPath = join(dataDir, 'config.json')
  const good = readFileSync(configPath, 'utf8')
  writeFileSync(configPath, '{broken json')
  const broken = await getJson('/dsh-image-gen/config')
  assert.equal(broken.status, 400)
  assert.equal(broken.body.ok, false)
  assert.match(broken.body.error, /生图配置文件损坏/)
  assert.match(broken.body.error, /设置 → 生图/)

  const goodConfig = JSON.parse(good)
  goodConfig.apiKey = 'test-key'
  const repaired = await postJson('/dsh-image-gen/config', { config: goodConfig })
  assert.equal(repaired.status, 200)
  assert.equal(repaired.body.ok, true)
  assert.equal(repaired.body.config.hasApiKey, true)
  assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).apiKey, 'test-key')
  const after = await getJson('/dsh-image-gen/config')
  assert.equal(after.status, 200)
  assert.equal(after.body.ok, true)
})
