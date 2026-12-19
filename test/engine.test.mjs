// Unit tests for engine.js — no network, global fetch is stubbed per test.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildVideoContent,
  cancelVideoTask,
  createVideoTask,
  downloadVideo,
  interpretVideoTask,
  isTerminalVideoStatus,
  isVideoModelName,
  requestImage,
  sniffImageType,
  tasksEndpoint,
} from '../engine.js'

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const PNG_BYTES = Buffer.from(PNG_B64, 'base64')

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body)
    },
    async arrayBuffer() {
      return PNG_BYTES.buffer.slice(PNG_BYTES.byteOffset, PNG_BYTES.byteOffset + PNG_BYTES.byteLength)
    },
    headers: { get: () => 'image/png' },
  }
}

function captureFetch(handler) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null })
    return handler(url, init, calls.length)
  }
  return { calls, fetchImpl }
}

const baseConfig = { baseURL: 'https://api.modelgo.ai/v1', apiKey: 'secret', model: 'doubao-seedream-5.5', size: '1024x1024', removeWatermark: true }

test('requestImage: text-to-image sends the Seedream fields and no image field', async () => {
  const { calls, fetchImpl } = captureFetch(() => jsonResponse(200, { data: [{ b64_json: PNG_B64 }] }))
  const result = await requestImage(baseConfig, '一只猫', '1024x1024', 'doubao-seedream-5.5', { fetchImpl })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.modelgo.ai/v1/images/generations')
  assert.equal(calls[0].init.headers.authorization, 'Bearer secret')
  assert.equal(calls[0].body.model, 'doubao-seedream-5.5')
  assert.equal(calls[0].body.prompt, '一只猫')
  assert.equal(calls[0].body.n, 1)
  assert.equal(calls[0].body.size, '1024x1024')
  assert.equal(calls[0].body.response_format, 'b64_json')
  assert.equal(calls[0].body.watermark, false)
  assert.equal('image' in calls[0].body, false)
  assert.deepEqual(result.bytes, PNG_BYTES)
})

test('requestImage: one reference → string image, several → array, none → omitted', async () => {
  const { calls, fetchImpl } = captureFetch(() => jsonResponse(200, { data: [{ b64_json: PNG_B64 }] }))
  await requestImage(baseConfig, '改一下', '1024x1024', 'doubao-seedream-5.5', { fetchImpl, references: ['data:image/png;base64,AAA'] })
  assert.equal(calls[0].body.image, 'data:image/png;base64,AAA')
  await requestImage(baseConfig, '融合', '1024x1024', 'doubao-seedream-5.5', { fetchImpl, references: ['https://a/1.png', 'https://a/2.png'] })
  assert.deepEqual(calls[1].body.image, ['https://a/1.png', 'https://a/2.png'])
  await requestImage(baseConfig, '纯文生图', '1024x1024', 'doubao-seedream-5.5', { fetchImpl })
  assert.equal('image' in calls[2].body, false)
})

test('requestImage: retries without watermark when the provider rejects it', async () => {
  const { calls, fetchImpl } = captureFetch((url, init, n) =>
    n === 1 ? jsonResponse(400, { error: { message: 'Unknown parameter: watermark' } }) : jsonResponse(200, { data: [{ b64_json: PNG_B64 }] }),
  )
  const result = await requestImage(baseConfig, '猫', '1024x1024', 'doubao-seedream-5.5', { fetchImpl })
  assert.equal(calls.length, 2)
  assert.equal('watermark' in calls[0].body, true)
  assert.equal('watermark' in calls[1].body, false)
  assert.equal(result.bytes.length, PNG_BYTES.length)
})

test('requestImage: applies outputFormat and honors keepWatermark', async () => {
  const { calls, fetchImpl } = captureFetch(() => jsonResponse(200, { data: [{ b64_json: PNG_B64 }] }))
  await requestImage({ ...baseConfig, removeWatermark: false }, '猫', '1024x1024', 'doubao-seedream-5.5', { fetchImpl, outputFormat: 'jpeg' })
  assert.equal(calls[0].body.watermark, true)
  assert.equal(calls[0].body.output_format, 'jpeg')
})

test('requestImage: raises a readable error with the provider message', async () => {
  const { fetchImpl } = captureFetch(() => jsonResponse(400, { error: { message: 'size is invalid', code: 'InvalidParameter' } }))
  await assert.rejects(() => requestImage(baseConfig, '猫', '1x1', 'doubao-seedream-5.5', { fetchImpl }), /HTTP 400.*size is invalid/)
})

test('sniffImageType detects png / jpeg / webp / gif', () => {
  assert.equal(sniffImageType(PNG_BYTES).ext, 'png')
  assert.equal(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).ext, 'jpg')
  assert.equal(sniffImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')).ext, 'webp')
  assert.equal(sniffImageType(Buffer.from('GIF89a', 'latin1')).ext, 'gif')
})

test('tasksEndpoint points at the gateway or the Ark-native path', () => {
  assert.equal(tasksEndpoint('https://api.modelgo.ai/v1'), 'https://api.modelgo.ai/v1/content_generation/tasks')
  assert.equal(tasksEndpoint('https://api.modelgo.ai/v1/'), 'https://api.modelgo.ai/v1/content_generation/tasks')
  assert.equal(tasksEndpoint('https://ark.cn-beijing.volces.com/api/v3'), 'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks')
})

test('buildVideoContent maps roles to the Seedance content[] shape', () => {
  const content = buildVideoContent({
    prompt: '镜头推近',
    images: [
      { role: 'first_frame', url: 'https://a/first.png' },
      { role: 'last_frame', url: 'https://a/last.png' },
      { role: 'reference_image', url: 'data:image/png;base64,AAA' },
    ],
    video: 'https://a/ref.mp4',
    audio: 'https://a/ref.mp3',
  })
  assert.equal(content.length, 6)
  assert.deepEqual(content[0], { type: 'text', text: '镜头推近' })
  assert.deepEqual(content[1], { type: 'image_url', image_url: { url: 'https://a/first.png' }, role: 'first_frame' })
  assert.deepEqual(content[2], { type: 'image_url', image_url: { url: 'https://a/last.png' }, role: 'last_frame' })
  assert.equal(content[3].role, 'reference_image')
  assert.deepEqual(content[4], { type: 'video_url', video_url: { url: 'https://a/ref.mp4' }, role: 'reference_video' })
  assert.deepEqual(content[5], { type: 'audio_url', audio_url: { url: 'https://a/ref.mp3' }, role: 'reference_audio' })
})

test('buildVideoContent omits empty inputs and defaults image role', () => {
  const content = buildVideoContent({ prompt: '', images: [{ url: 'https://a/x.png' }] })
  assert.equal(content.length, 1)
  assert.equal(content[0].role, 'reference_image')
})

test('interpretVideoTask normalizes status, video url and error', () => {
  assert.equal(interpretVideoTask({ id: 'gw_1', status: 'queued' }).status, 'queued')
  assert.equal(interpretVideoTask({ id: 'gw_1', status: 'running' }).status, 'running')
  const done = interpretVideoTask({ id: 'gw_1', status: 'succeeded', content: { video_url: 'https://cdn/x.mp4' } })
  assert.equal(done.status, 'succeeded')
  assert.equal(done.videoUrl, 'https://cdn/x.mp4')
  const failed = interpretVideoTask({ id: 'gw_1', status: 'failed', error: { message: '内容审核未通过' } })
  assert.equal(failed.status, 'failed')
  assert.equal(failed.error, '内容审核未通过')
  assert.equal(isTerminalVideoStatus('succeeded'), true)
  assert.equal(isTerminalVideoStatus('running'), false)
  assert.equal(isTerminalVideoStatus('failed'), true)
})

test('createVideoTask POSTs the generic task envelope and reads the id', async () => {
  const { calls, fetchImpl } = captureFetch(() => jsonResponse(200, { id: 'gw_abc', status: 'queued' }))
  const created = await createVideoTask({
    baseURL: 'https://api.modelgo.ai/v1',
    apiKey: 'secret',
    model: 'doubao-seedance-2.0-fast',
    content: [{ type: 'text', text: '日落' }],
    resolution: '720p',
    ratio: '16:9',
    duration: 5,
    generateAudio: true,
    watermark: false,
    fetchImpl,
  })
  assert.equal(created.id, 'gw_abc')
  assert.equal(created.status, 'queued')
  assert.equal(calls[0].url, 'https://api.modelgo.ai/v1/content_generation/tasks')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].body.model, 'doubao-seedance-2.0-fast')
  assert.equal(calls[0].body.resolution, '720p')
  assert.equal(calls[0].body.ratio, '16:9')
  assert.equal(calls[0].body.duration, 5)
  assert.equal(calls[0].body.generate_audio, true)
  assert.equal(calls[0].body.watermark, false)
  assert.deepEqual(calls[0].body.content, [{ type: 'text', text: '日落' }])
})

test('cancelVideoTask uses DELETE on the task URL', async () => {
  const { calls, fetchImpl } = captureFetch(() => jsonResponse(200, { id: 'gw_abc', status: 'cancelled' }))
  await cancelVideoTask({ baseURL: 'https://api.modelgo.ai/v1', apiKey: 'secret', taskId: 'gw_abc', fetchImpl })
  assert.equal(calls[0].init.method, 'DELETE')
  assert.equal(calls[0].url, 'https://api.modelgo.ai/v1/content_generation/tasks/gw_abc')
})

test('downloadVideo picks the extension from content-type', async () => {
  const fetchImpl = async () => ({
    ok: true,
    async arrayBuffer() {
      return new Uint8Array([1, 2, 3]).buffer
    },
    headers: { get: () => 'video/webm' },
  })
  const result = await downloadVideo('https://cdn.example/video', { fetchImpl })
  assert.equal(result.ext, 'webm')
  assert.equal(result.bytes.length, 3)
})

test('requestImage reports a readable timeout when the provider never answers', async () => {
  const fetchImpl = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
    })
  await assert.rejects(requestImage(baseConfig, '超时测试', '1024x1024', 'doubao-seedream-5.5', { fetchImpl, timeoutMs: 20 }), /生图请求超时/)
})

test('downloadVideo streams through response.body and aborts once maxBytes is exceeded', async () => {
  let cancelled = false
  const reader = {
    async read() {
      return { done: false, value: new Uint8Array([1, 2, 3, 4, 5]) }
    },
    async cancel() {
      cancelled = true
    },
  }
  const fetchImpl = async () => ({
    ok: true,
    headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? 'video/mp4' : null) },
    body: { getReader: () => reader },
  })
  await assert.rejects(downloadVideo('https://cdn.example/video', { fetchImpl, maxBytes: 4 }), /超过大小上限/)
  assert.equal(cancelled, true)
})

test('downloadVideo rejects an oversized content-length before reading the body', async () => {
  let read = false
  const fetchImpl = async () => ({
    ok: true,
    headers: {
      get: (name) => {
        const key = String(name).toLowerCase()
        if (key === 'content-length') return '999'
        if (key === 'content-type') return 'video/mp4'
        return null
      },
    },
    body: {
      async cancel() {},
      getReader() {
        read = true
        return { async read() { return { done: true } } }
      },
    },
  })
  await assert.rejects(downloadVideo('https://cdn.example/video', { fetchImpl, maxBytes: 10 }), /超过大小上限/)
  assert.equal(read, false)
})

test('isVideoModelName recognizes video models and skips image variants', () => {
  assert.equal(isVideoModelName('doubao-seedance-2.0-fast'), true)
  assert.equal(isVideoModelName('wan3.0-video'), true)
  assert.equal(isVideoModelName('doubao-seedream-5.5'), false)
  assert.equal(isVideoModelName('minimax-h3-image'), false)
  assert.equal(isVideoModelName('minimax-h3'), true)
})
