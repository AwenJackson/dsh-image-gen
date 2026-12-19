// Offline smoke test: verifies generate_image emits a DSH-shaped image block
// ({ type:'image', attachment }) and never the old inline base64 `source` shape.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Keep the real plugin data directory untouched: Data dirs are resolved when
// index.js is imported, so DSH_HOME has to be set before the dynamic import.
const testHome = mkdtempSync(join(tmpdir(), 'dsh-img-tool-output-'))
process.env.DSH_HOME = testHome
const testDataDir = join(testHome, 'plugin-data', 'dsh-image-gen')
mkdirSync(testDataDir, { recursive: true })
writeFileSync(
  join(testDataDir, 'config.json'),
  JSON.stringify({
    provider: 'modelgo',
    baseURL: 'https://example.invalid/v1',
    model: 'doubao-seedream-5.5',
    apiKey: 'test-key',
    size: '1024x1024',
    pricePerImage: 0.2,
    removeWatermark: true,
    displayMode: 'both',
  }),
)
const { apply } = await import('../index.js')

const PNG_1x1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

let captured = null
const savedCalls = []

const attachments = {
  async saveImage(input) {
    savedCalls.push(input)
    return {
      attachmentId: 'sha256:test-' + savedCalls.length,
      mediaType: input.mediaType,
      bytes: input.data.length,
      width: 1024,
      height: 1024,
      name: input.name,
    }
  },
}

const scoped = {
  tools: {
    register(definition) {
      if (definition?.name === 'generate_image') captured = definition
      return () => {}
    },
    guard() {},
  },
  get(name) {
    if (name === 'attachments') return attachments
    return undefined
  },
}

const rootCtx = {
  inject(dependencies, callback) {
    callback(scoped)
  },
  get(name) {
    if (name === 'attachments') return attachments
    return undefined
  },
}

const originalFetch = globalThis.fetch
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ data: [{ b64_json: PNG_1x1 }] }),
})

const failures = []
function check(condition, label) {
  if (condition) console.log('ok   ' + label)
  else {
    failures.push(label)
    console.log('FAIL ' + label)
  }
}

try {
  apply(rootCtx)
  check(captured !== null, 'generate_image registered')
  check(captured.name === 'generate_image', 'tool name')

  const raw = await captured.execute({ prompt: 'smoke test image' }, { agent: {} })
  check(typeof raw === 'object' && Array.isArray(raw.paths) && raw.paths.length === 1, 'execute returned paths')
  check(raw.image !== undefined, 'output value carries image ref')
  if (raw.image) {
    check(typeof raw.image.attachmentId === 'string' && raw.image.attachmentId !== '', 'attachmentId is a string')
    check(raw.image.width === 1024 && raw.image.height === 1024, 'image dimensions present')
    check(raw.image.mediaType === 'image/png', 'mediaType is image/png')
    check(!('source' in raw.image), 'image ref has no inline base64 source')
  }
  check(savedCalls.length === 1, 'saveImage called once')
  check(savedCalls[0]?.data instanceof Uint8Array, 'saveImage got bytes')
  check(savedCalls[0]?.mediaType === 'image/png', 'saveImage got mediaType')

  const schema = captured.output.schema
  check(schema.properties.image !== undefined, 'output schema declares image')
  check(
    JSON.stringify(schema.properties.image.required) ===
      JSON.stringify(['attachmentId', 'mediaType', 'bytes', 'width', 'height']),
    'image schema requires core fields',
  )
  check(schema.additionalProperties === false, 'output schema is closed')

  const blocks = captured.output.render({}, raw)
  check(Array.isArray(blocks) && blocks.length >= 2, 'render returns content blocks')
  const images = blocks.filter((block) => block.type === 'image')
  check(images.length === 1, 'render has exactly one image block')
  check(images[0]?.attachment !== undefined && images[0]?.attachment?.attachmentId === raw.image.attachmentId, 'render image block carries attachment ref')
  const leaked = blocks.some((block) => block.source !== undefined || block.data !== undefined)
  check(!leaked, 'render has no inline base64 payload')
  check(blocks.some((block) => block.type === 'text' && /已生成|文件：/.test(block.text)), 'render includes path/cost text')

  // Degraded path: attachments service missing must not crash and must not emit an image block.
  const scopedNoAttach = { tools: scoped.tools, get: () => undefined }
  captured = null
  apply({ inject: (deps, cb) => cb(scopedNoAttach), get: () => undefined })
  const raw2 = await captured.execute({ prompt: 'no attachment service' }, { agent: {} })
  check(raw2.image === undefined, 'missing attachments service degrades to text only')
  check(captured.output.render({}, raw2).every((block) => block.type !== 'image'), 'degraded render has no image block')
} catch (error) {
  failures.push('threw: ' + (error && error.stack ? error.stack : error))
  console.log('THREW', error)
} finally {
  globalThis.fetch = originalFetch
  try {
    rmSync(testHome, { recursive: true, force: true })
  } catch {}
}

console.log(failures.length === 0 ? '\nALL PASS' : '\nFAILURES: ' + failures.length)
process.exitCode = failures.length === 0 ? 0 : 1
