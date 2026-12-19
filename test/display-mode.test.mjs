// Offline test: displayMode 决定工具结果里要不要给模型「正文内联图片」的 markdown 写法。
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'dsh-img-mode-'))
const dataDir = join(home, 'plugin-data', 'dsh-image-gen')
mkdirSync(dataDir, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'dsh-img-cwd-'))

function writeConfig(displayMode) {
  writeFileSync(
    join(dataDir, 'config.json'),
    JSON.stringify({
      provider: 'modelgo',
      baseURL: 'https://example.invalid/v1',
      model: 'doubao-seedream-5.5',
      apiKey: 'test-key',
      size: '1024x1024',
      pricePerImage: 0.2,
      removeWatermark: true,
      displayMode,
    }),
  )
}

const PNG_1x1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

process.env.DSH_HOME = home
const originalCwd = process.cwd()
process.chdir(work)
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

const { apply } = await import('../index.js')
const attachments = {
  async saveImage(input) {
    return {
      attachmentId: 'sha256:test',
      mediaType: input.mediaType,
      bytes: input.data.length,
      width: 1024,
      height: 1024,
      name: input.name,
    }
  },
}
let captured = null
const scoped = {
  tools: {
    register(definition) {
      if (definition?.name === 'generate_image') captured = definition
      return () => {}
    },
    guard() {},
  },
  get(name) {
    return name === 'attachments' ? attachments : undefined
  },
}
const rootCtx = { inject: (deps, cb) => cb(scoped), get: () => attachments }
const HINT = '要在回复正文里直接显示这张图'

try {
  writeConfig('thinking')
  apply(rootCtx)
  const rawThinking = await captured.execute({ prompt: 'a cat' }, { agent: {} })
  const textThinking = captured.output.render({}, rawThinking).find((b) => b.type === 'text')?.text || ''
  check(!textThinking.includes(HINT), 'displayMode=thinking: render omits inline-image hint')
  check(textThinking.includes('文件：'), 'displayMode=thinking: render still lists file')
  check(captured.output.presentationMeta({}, rawThinking).displayMode === 'thinking', 'meta carries displayMode=thinking')

  writeConfig('conversation')
  const rawConv = await captured.execute({ prompt: 'a cat' }, { agent: {} })
  const textConv = captured.output.render({}, rawConv).find((b) => b.type === 'text')?.text || ''
  check(textConv.includes(HINT), 'displayMode=conversation: render includes inline-image hint')
  check(/!\[.*\]\(<.+\.png>\)/.test(textConv), 'displayMode=conversation: hint is a ready-to-copy markdown image')

  writeConfig('none')
  const rawNone = await captured.execute({ prompt: 'a cat' }, { agent: {} })
  const textNone = captured.output.render({}, rawNone).find((b) => b.type === 'text')?.text || ''
  check(!textNone.includes(HINT), 'displayMode=none: render omits inline-image hint')

  writeConfig('bogus-mode')
  const rawBogus = await captured.execute({ prompt: 'a cat' }, { agent: {} })
  const textBogus = captured.output.render({}, rawBogus).find((b) => b.type === 'text')?.text || ''
  check(textBogus.includes(HINT), 'unknown displayMode falls back to both')
} catch (error) {
  failures.push('threw: ' + (error && error.stack ? error.stack : error))
  console.log('THREW', error)
} finally {
  globalThis.fetch = originalFetch
  process.chdir(originalCwd)
  try {
    rmSync(home, { recursive: true, force: true })
    rmSync(work, { recursive: true, force: true })
  } catch {}
}

console.log(failures.length === 0 ? '\nALL PASS' : '\nFAILURES: ' + failures.length)
process.exitCode = failures.length === 0 ? 0 : 1
