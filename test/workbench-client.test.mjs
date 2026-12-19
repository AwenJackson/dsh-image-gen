// Offline smoke test for the workbench library: search, multi-select, bulk actions and shortcuts.
// Runs the real client bundle against a tiny React hook runtime and a mocked fetch.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const ASSETS = [
  {
    id: 'a1',
    kind: 'image',
    url: '/dsh-image-gen/media?id=a1',
    prompt: '一只橘猫在窗边晒太阳',
    model: 'doubao-seedream-5.5',
    mode: 't2i',
    size: '1024x1024',
    folderId: 'folder-1',
    createdAt: Date.now() - 60000,
    archived: false,
  },
  {
    id: 'a2',
    kind: 'image',
    url: '/dsh-image-gen/media?id=a2',
    prompt: 'future city at night',
    model: 'doubao-seedream-5.5',
    mode: 't2i',
    size: '1024x1024',
    folderId: '',
    createdAt: Date.now() - 120000,
    archived: false,
  },
]
const FOLDERS = [{ id: 'folder-1', name: '参考图', createdAt: Date.now() - 300000 }]

const calls = { move: [], archive: [], delete: [] }
const posts = []

function jsonResponse(body) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  })
}

globalThis.fetch = async (url, init = {}) => {
  const path = String(url).split('?')[0]
  if (init.method === 'POST') {
    const body = JSON.parse(init.body || '{}')
    posts.push({ path, body })
    if (path.endsWith('/assets/move')) {
      calls.move.push(body)
      return jsonResponse({ ok: true, changed: body.ids.length })
    }
    if (path.endsWith('/assets/archive')) {
      calls.archive.push(body)
      return jsonResponse({ ok: true, changed: body.ids.length })
    }
    if (path.endsWith('/assets/delete')) {
      calls.delete.push(body)
      return jsonResponse({ ok: true, changed: body.ids.length, trashed: true })
    }
    return jsonResponse({ ok: true })
  }
  if (path.endsWith('/config')) {
    return jsonResponse({
      ok: true,
      config: {
        provider: 'modelgo',
        baseURL: '',
        apiKey: '',
        hasApiKey: true,
        model: 'doubao-seedream-5.5',
        videoModel: 'doubao-seedance-2.0',
        size: '1024x1024',
        pricePerImage: 0.2,
        removeWatermark: true,
        displayMode: 'both',
        video: { resolution: '720p', ratio: '16:9', duration: 5 },
      },
      paths: { outputDir: '', defaultOutputDir: '', dataDir: '' },
    })
  }
  if (path.endsWith('/assets')) {
    return jsonResponse({
      ok: true,
      assets: ASSETS,
      folders: FOLDERS,
      counts: { image: 2, video: 0, archived: 0, trash: 0 },
      dirs: { outputDir: '/tmp/out', defaultOutputDir: '/tmp/out', imageDir: '/tmp/img' },
    })
  }
  if (path.endsWith('/tasks')) return jsonResponse({ ok: true, tasks: [] })
  if (path.endsWith('/recycle-bin')) {
    return jsonResponse({ ok: true, assets: [], tasks: [], counts: { assets: 0, tasks: 0, total: 0 } })
  }
  if (path.endsWith('/remote-models')) return jsonResponse({ ok: true, models: [] })
  if (path.endsWith('/cost')) return jsonResponse({ ok: true, total: 0, session: 0, recent: [] })
  return jsonResponse({ ok: true })
}

// ---- tiny React runtime -------------------------------------------------
const hooks = { values: [], index: 0, pending: [], dirty: false, tree: null }
let scheduled = false
function scheduleRender() {
  hooks.dirty = true
  if (!scheduled) {
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (hooks.dirty) render()
    })
  }
}

const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    const node = {
      type,
      props: props || {},
      children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false),
    }
    if (node.props.ref && typeof node.props.ref === 'object') {
      node.focus = () => {
        documentStub.activeElement = node
      }
      node.blur = () => {
        if (documentStub.activeElement === node) documentStub.activeElement = null
      }
      node.props.ref.current = node
    }
    return node
  },
  useState(initial) {
    const i = hooks.index++
    if (!(i in hooks.values)) hooks.values[i] = typeof initial === 'function' ? initial() : initial
    const setter = (value) => {
      const next = typeof value === 'function' ? value(hooks.values[i]) : value
      if (!Object.is(hooks.values[i], next)) {
        hooks.values[i] = next
        scheduleRender()
      }
    }
    return [hooks.values[i], setter]
  },
  useRef(initial) {
    const i = hooks.index++
    if (!(i in hooks.values)) hooks.values[i] = { current: initial }
    return hooks.values[i]
  },
  useEffect(fn, deps) {
    const i = hooks.index++
    const prev = hooks.values[i]
    const changed =
      !prev ||
      !deps ||
      !prev.deps ||
      deps.length !== prev.deps.length ||
      deps.some((dep, j) => !Object.is(dep, prev.deps[j]))
    if (changed) {
      hooks.values[i] = { deps, fn, cleanup: prev ? prev.cleanup : undefined }
      hooks.pending.push(i)
    }
  },
}

let page = null
function render() {
  hooks.dirty = false
  hooks.index = 0
  hooks.pending = []
  hooks.tree = expand(page({ ctx: {} }))
  for (const i of hooks.pending) {
    const effect = hooks.values[i]
    if (effect && typeof effect.fn === 'function') {
      if (typeof effect.cleanup === 'function') effect.cleanup()
      const cleanup = effect.fn()
      effect.cleanup = typeof cleanup === 'function' ? cleanup : undefined
    }
  }
}
async function settle() {
  for (let n = 0; n < 40; n += 1) {
    await new Promise((resolve) => setImmediate(resolve))
    if (!hooks.dirty) break
    render()
  }
}

// ---- browser stubs ------------------------------------------------------
const listeners = new Map()
const documentStub = {
  activeElement: null,
  getElementById: () => null,
  createElement: () => ({
    textContent: '',
    style: {},
    focus() {
      documentStub.activeElement = this
    },
    blur() {
      if (documentStub.activeElement === this) documentStub.activeElement = null
    },
  }),
  head: { appendChild() {} },
}
const windowStub = {
  __ModuleLoader__: {
    load(spec) {
      globalThis.__factory = spec.factory
    },
  },
  addEventListener(name, fn) {
    if (!listeners.has(name)) listeners.set(name, new Set())
    listeners.get(name).add(fn)
  },
  removeEventListener(name, fn) {
    if (listeners.has(name)) listeners.get(name).delete(fn)
  },
}
globalThis.window = windowStub
globalThis.document = documentStub
const originalSetInterval = globalThis.setInterval
const originalClearInterval = globalThis.clearInterval
globalThis.setInterval = () => 0
globalThis.clearInterval = () => {}

new Function(source)()
const registrations = []
const ctx = {
  slots: {
    inject(name, cb) {
      cb()
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
}
const moduleExports = globalThis.__factory((id) => {
  if (id === 'react') return React
  throw new Error('unexpected require: ' + id)
})
moduleExports.apply(ctx)
const registration = registrations.find((item) => item.options && item.options.key === 'dsh-media-workbench')
assert.ok(registration, 'workbench page registered')
page = registration.component

// ---- tree helpers -------------------------------------------------------
function expand(node) {
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(expand).flat(Infinity)
  if (typeof node.type === 'function') {
    const props = Object.assign({}, node.props)
    if (node.children.length > 0) props.children = node.children
    return expand(node.type(props))
  }
  return {
    type: node.type,
    props: node.props,
    children: node.children.map(expand).flat(Infinity),
  }
}
function walk(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit)
    return
  }
  visit(node)
  for (const child of node.children || []) walk(child, visit)
}
function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  return (node.children || []).map(textOf).join('')
}
function all(predicate) {
  const found = []
  walk(hooks.tree, (node) => {
    if (node && node.type && predicate(node)) found.push(node)
  })
  return found
}
function one(predicate, label) {
  const found = all(predicate)
  assert.ok(found.length > 0, 'expected ' + label)
  return found[0]
}
function byClass(name) {
  return (node) => String(node.props.className || '').split(/\s+/).includes(name)
}
function button(text) {
  return one(
    (node) => node.type === 'button' && textOf(node).trim() === text,
    'button "' + text + '"',
  )
}
function click(node) {
  assert.equal(typeof node.props.onClick, 'function', 'clickable')
  node.props.onClick({ preventDefault() {}, stopPropagation() {}, target: node, currentTarget: node })
}
function dispatchKey(key, extra = {}) {
  for (const fn of Array.from(listeners.get('keydown') || [])) {
    fn(Object.assign({ key, target: { tagName: 'BODY' }, preventDefault() {}, stopPropagation() {} }, extra))
  }
}
const cards = () => all((node) => node.type === 'article' && byClass('dmg-asset')(node))
const bulkbar = () => all(byClass('dmg-bulkbar'))[0] || null

test('workbench library supports search, multi-select, bulk actions and shortcuts', async () => {
  try {
    render()
    await settle()
    // switch to the library tab
    const libraryTab = all((node) => node.type === 'button' && byClass('dmg-wb-tab')(node) && textOf(node).startsWith('素材库'))[0]
    assert.ok(libraryTab, 'library tab exists')
    click(libraryTab)
    await settle()
    assert.equal(cards().length, 2, 'both assets rendered')
    const search = one((node) => node.type === 'input' && node.props['aria-label'] === '搜索素材', 'search input')

    // search by prompt
    search.props.onChange({ target: { value: '猫' } })
    await settle()
    assert.equal(cards().length, 1, 'search filters assets')
    assert.match(textOf(one(byClass('dmg-lib-result'), 'result count')), /匹配 1 \/ 2 件/)
    assert.match(textOf(cards()[0]), /橘猫/)

    // clear search
    click(one(byClass('dmg-lib-search-clear'), 'clear search'))
    await settle()
    assert.equal(cards().length, 2)

    // select one and bulk move
    const checkboxes = all((node) => node.type === 'input' && node.props.type === 'checkbox')
    assert.equal(checkboxes.length, 2)
    checkboxes[0].props.onChange()
    await settle()
    assert.match(textOf(bulkbar()), /已选 1 件/)
    const moveSelect = one((node) => node.type === 'select' && node.props['aria-label'] === '批量移动到文件夹', 'bulk move select')
    moveSelect.props.onChange({ target: { value: 'folder-1' } })
    await settle()
    assert.equal(calls.move.length, 1)
    assert.deepEqual(calls.move[0], { ids: ['a1'], folderId: 'folder-1' })
    assert.doesNotMatch(textOf(bulkbar()), /已选/, 'selection cleared after move')

    // select all and archive
    click(button('全选当前'))
    await settle()
    assert.match(textOf(bulkbar()), /已选 2 件/)
    click(button('归档'))
    await settle()
    assert.deepEqual(calls.archive[0], { ids: ['a1', 'a2'], archived: true })
    assert.doesNotMatch(textOf(bulkbar()), /已选/)

    // select all and delete through the in-app confirmation dialog
    click(button('全选当前'))
    await settle()
    click(button('移入回收站'))
    await settle()
    const modal = one(byClass('dmg-confirm-modal'), 'confirm dialog')
    const confirmButton = all((node) => node.type === 'button' && textOf(node).trim() === '移入回收站').find((node) => {
      let parent = node
      while (parent) {
        if (parent === modal) return true
        parent = parent.parent
      }
      return false
    })
    // fall back to the danger confirm button (the modal's buttons live inside it)
    const confirm = confirmButton || one((node) => node.type === 'button' && byClass('dmg-confirm-btn')(node) && textOf(node).includes('移入回收站'), 'confirm button')
    click(confirm)
    await settle()
    assert.deepEqual(calls.delete[0], { ids: ['a1', 'a2'] })
    assert.doesNotMatch(textOf(bulkbar()), /已选/)

    // keyboard shortcuts: / focuses search, Ctrl+A selects all, Escape clears selection, Delete opens confirmation
    dispatchKey('/')
    await settle()
    assert.equal(documentStub.activeElement && documentStub.activeElement.props && documentStub.activeElement.props['aria-label'], '搜索素材')

    dispatchKey('a', { ctrlKey: true })
    await settle()
    assert.match(textOf(bulkbar()), /已选 2 件/)
    dispatchKey('Escape')
    await settle()
    assert.doesNotMatch(textOf(bulkbar()), /已选/)
    dispatchKey('a', { ctrlKey: true })
    await settle()
    dispatchKey('Delete')
    await settle()
    assert.ok(all(byClass('dmg-confirm-modal')).length > 0, 'Delete asks for confirmation')
    click(button('取消'))
    await settle()
    assert.equal(all(byClass('dmg-confirm-modal')).length, 0, 'cancel closes dialog')
  } finally {
    // run effect cleanups so the test leaves no listeners behind
    for (const value of hooks.values) {
      if (value && typeof value.cleanup === 'function') {
        try {
          value.cleanup()
        } catch {}
      }
    }
    globalThis.setInterval = originalSetInterval
    globalThis.clearInterval = originalClearInterval
  }
})
