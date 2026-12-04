// Offline smoke test: the settings section renders a 成图显示位置 select with the 4 modes.
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const h = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() })
let factory = null

globalThis.window = { __ModuleLoader__: { load(spec) { factory = spec.factory } } }
globalThis.document = {
  getElementById: () => null,
  createElement: () => ({ set textContent(value) {}, textContent: '' }),
  head: { appendChild() {} },
}
// eslint-disable-next-line no-new-func
new Function(source)()

const registrations = []
const React = {
  createElement: h,
  useState: (initial) => [initial, () => {}],
  useEffect() {},
  useRef: (value) => ({ current: value }),
}
const moduleExports = factory((id) => {
  if (id === 'react') return React
  throw new Error('unexpected require: ' + id)
})

const slots = {
  inject(name, cb) { cb() },
  register(options, component) { registrations.push({ options, component }); return () => {} },
}
moduleExports.apply({ slots, settings: { registerSection() {} } })

const section = registrations.find((r) => /settings/i.test(JSON.stringify(r.options || {})))
if (!section) {
  console.log('FAIL no settings section registered')
  process.exit(1)
}

function walk(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  visit(node)
  for (const child of node.children || []) walk(child, visit)
}
function findAllByType(root, type, out) {
  walk(root, (node) => {
    if (node.type === type) out.push(node)
  })
}

let out = null
try {
  out = section.component({ ctx: { slots }, config: null })
} catch (error) {
  console.log('FAIL settings render threw: ' + (error && error.stack ? error.stack : error))
  process.exit(1)
}

const selects = []
findAllByType(out, 'select', selects)

const isDisplaySelect = (node) =>
  (node.children || []).some((n) => n && n.type === 'option' && n.props.value === 'both')
const select = selects.find(isDisplaySelect)
if (!select) {
  console.log('FAIL no display-mode select (found ' + selects.length + ' selects)')
  process.exit(1)
}

const options = (select.children || []).filter((n) => n && n.type === 'option')
const values = options.map((o) => o.props.value)
const expected = ['both', 'conversation', 'thinking', 'none']
const ok = expected.every((v) => values.includes(v)) && values.length === 4
console.log(ok ? 'ok   display-mode select has both/conversation/thinking/none' : 'FAIL options: ' + JSON.stringify(values))

const labelOf = (option) => (option.children || []).map((c) => (typeof c === 'string' ? c : '')).join('')
const labels = options.map(labelOf)
const labelOk =
  labels[0].includes('会话') &&
  labels[1].includes('会话') &&
  labels[2].includes('思考') &&
  labels[3].includes('悬停')
console.log(labelOk ? 'ok   option labels mention 会话 / 思考 / 悬停' : 'FAIL labels: ' + JSON.stringify(labels))
console.log('     default value = ' + JSON.stringify(select.props.value))

console.log(ok && labelOk ? '\nALL PASS' : '\nFAILURES')
process.exitCode = ok && labelOk ? 0 : 1
