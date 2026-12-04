// Offline check of the generate_image tool card: captures the client module,
// registers it against a stub ctx, and renders settled/error/running states.
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const h = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() })
const registrations = []
let factory = null

globalThis.window = {
  __ModuleLoader__: {
    load(spec) {
      factory = spec.factory
    },
  },
}
globalThis.document = {
  getElementById: () => null,
  createElement: () => ({ set textContent(value) {}, textContent: '' }),
  head: { appendChild() {} },
}

// eslint-disable-next-line no-new-func
new Function(source)()

const React = { createElement: h, useState: (initial) => [initial, () => {}], useEffect() {}, useRef: (value) => ({ current: value }) }
const moduleExports = factory((id) => {
  if (id === 'react') return React
  throw new Error('unexpected require: ' + id)
})

const ctx = {
  slots: {
    inject(name, callback) {
      callback()
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
}

moduleExports.apply(ctx)

const card = registrations.find((entry) => entry.options.name === 'tool.call.toolview')
if (card === undefined) {
  console.log('FAIL tool card not registered')
  process.exit(1)
}
console.log('ok   registered tool.call.toolview key=' + card.options.key)

function text(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(text).join('')
  return (node.children ?? []).map(text).join('')
}

function find(node, type) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, type)
      if (hit !== null) return hit
    }
    return null
  }
  if (node.type === type) return node
  return find(node.children ?? [], type)
}

const settled = {
  kind: 'tool-result',
  isError: false,
  meta: {
    url: '/dsh-image-gen/image?path=D%3A%5Cx.png',
    name: 'dsh-images/img-1.png',
    model: 'doubao-seedream-5.5',
    size: '1536x1024',
    billing: 'per-image',
    cost: 0.2,
  },
  content: [{ type: 'text', text: '已生成 1 张图' }],
}

const out = card.component({ block: settled, phase: 'result' })
const img = find(out, 'img')
console.log(img !== null && img.props.src === settled.meta.url ? 'ok   renders <img> with route url' : 'FAIL no img')
console.log(text(out).includes('已生成图片') ? 'ok   card header text' : 'FAIL header')
console.log(text(out).includes('doubao-seedream-5.5') && text(out).includes('¥0.20') ? 'ok   model and cost shown' : 'FAIL meta text')

const running = card.component({ block: { argsRaw: '{}' }, phase: 'start' })
console.log(text(running).includes('正在生成图片') ? 'ok   running state' : 'FAIL running state')

const failed = card.component({ block: { kind: 'tool-result', isError: true, content: [{ type: 'text', text: '生图 API 调用失败（HTTP 401）' }] }, phase: 'result' })
console.log(text(failed).includes('HTTP 401') ? 'ok   error state shows reason' : 'FAIL error state')

const noMeta = card.component({
  block: {
    kind: 'tool-result',
    isError: false,
    content: [{ type: 'text', text: '已生成 1 张图：\n- 文件：dsh-images/img-2.png\n- 图片地址：/dsh-image-gen/image?path=D%3A%5Cy.png' }],
  },
  phase: 'result',
})
const noMetaImg = find(noMeta, 'img')
console.log(noMetaImg !== null && noMetaImg.props.src === '/dsh-image-gen/image?path=D%3A%5Cy.png' ? 'ok   url recovered from result text when meta is absent' : 'FAIL text url fallback')

const legacy = card.component({ block: { kind: 'tool-result', isError: false, meta: {}, content: [{ type: 'text', text: '已生成 1 张图（旧记录）' }] }, phase: 'result' })
console.log(find(legacy, 'img') === null && text(legacy).includes('旧记录') ? 'ok   legacy record falls back to text' : 'FAIL legacy fallback')

const thinkingOnly = card.component({ block: { ...settled, meta: { ...settled.meta, displayMode: 'thinking' } }, phase: 'result' })
console.log(find(thinkingOnly, 'img') !== null ? 'ok   displayMode=thinking still shows img' : 'FAIL thinking mode img')

const conversationOnly = card.component({ block: { ...settled, meta: { ...settled.meta, displayMode: 'conversation' } }, phase: 'result' })
console.log(find(conversationOnly, 'img') === null && text(conversationOnly).includes('img-1.png') ? 'ok   displayMode=conversation hides img, keeps name' : 'FAIL conversation mode')

const hidden = card.component({ block: { ...settled, meta: { ...settled.meta, displayMode: 'none' } }, phase: 'result' })
console.log(find(hidden, 'img') === null ? 'ok   displayMode=none hides img' : 'FAIL none mode')
