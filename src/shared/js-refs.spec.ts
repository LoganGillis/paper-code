import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { definitionAt, importSpecAt, renameAt } from './js-refs'

const CORPUS = [
  'function add(a: number, b: number) { return a + b }\nadd(1, 2)',
  'function f(...args) { return args.length }\nf()',
  'const { a = 1 } = obj\nconsole.log(a)',
  'const { a, ...rest } = obj\nconsole.log(a, rest)',
  'const [first, ...others] = list\nconsole.log(first, others)',
  'const rate = 2\nconst total = rate * 10\nconsole.log(total, rate)',
  'const value = 1\nconsole.log(`v=${value}`)',
  'function make(name) {\n  return { name }\n}',
  'const name = 1\nconst o = { name }\nconsole.log(o.name)',
  'const value = 1\nconst f = () => { const value = 2; return value }\nconsole.log(value)',
  'const total = 1\nconst o = { total() { return 2 } }\no.total()',
  'const orders = $csv("orders")\nconst paid = orders.where("status", "paid")\nconsole.log(paid.length)',
  'main()\nfunction main() { return helper() }\nfunction helper() { return 1 }',
  'const xs = [1, 2, 3]\nconst doubled = xs.map((x) => x * 2)\nconst big = xs.filter(x => x > 1)\nconsole.log(doubled, big)',
  'let x = 1\n{\n  let x = 2\n  x += 1\n}\nx += 1',
  'for (let i = 0; i < 3; i++) { console.log(i) }\nfor (const i of [1, 2]) console.log(i)',
  'const a = 1, b = a + 1, { c } = { c: b }\nconsole.log(a, b, c)',
  'class Counter {\n  count = 0\n  step: number = 1\n  static zero = 0\n  inc(by = this.step) { this.count += by; return this }\n  get value() { return this.count }\n}\nconst counter = new Counter()\ncounter.inc().value',
  'class A extends Base {\n  constructor(private readonly x: number, public y = 2) { super(); this.x }\n}\nconst Base = class {}\nnew A(1)',
  'try { risky() } catch (err) { console.log(err) }\nconst err = 1\nfunction risky() {}',
  'const fn = function inner(n) { return n ? inner(n - 1) : 0 }\nfn(3)',
  'const obj = { a: 1, b: { c: 2 }, d: [1, 2], e() { return obj.a } }\nconst { b: { c } } = obj\nconsole.log(c)',
  'const id = (x: number): number => x\nconst pair = <T,>(a: T, b: T): T[] => [a, b]\nid(1)',
  'type Row = { name: string; total: number }\nconst rows: Row[] = []\nconst sum = rows.reduce((acc: number, row: Row) => acc + row.total, 0)\nconsole.log(sum)',
  'import helper, { format, parse as read } from "Helpers"\nimport * as all from "All"\nhelper(format(read(all)))',
  'const value = 2\nexport { value }\nexport const other = value * 2',
  'const re = /[a-z]+"/g\nconst text = "x"\nconsole.log(re.test(text), text)',
  'const label = `Total: ${`${1 + 2}`} items ${ { a: 1 }.a }`\nconsole.log(label)',
  'function outer() {\n  var hoisted = 1\n  if (true) { var hoisted = 2 }\n  return hoisted\n}\nouter()',
  'const list = [1, 2]\nlist.forEach((item, index) => {\n  const next = item + index\n  console.log(next)\n})',
  'async function load(url: string): Promise<string> {\n  const res = await fetch(url)\n  return res.text()\n}\nload("x")',
  'const f = async ({ a, b }: { a: number; b: number }, [c, d] = [1, 2]) => a + b + c + d\nf({ a: 1, b: 2 })',
  'let count = 0\nconst inc = () => count++\nconst dec = () => {\n  count--\n}\ninc(); dec()\nconsole.log(count)',
  'const total = orders\n  .filter((o) => o.paid)\n  .reduce((sum, o) => sum + o.total, 0)\nconsole.log(total)',
  'function* gen(limit) { for (let n = 0; n < limit; n++) yield n }\nconst g = gen(3)\nconsole.log([...g])',
  'const point = { x: 1, y: 2 }\nconst { x, y: why = 3 } = point\nconsole.log(x, why)',
  'const a = 1\nconst b = { a, c: a, [a]: a, ...{ a } }\nconsole.log(b)',
  'const cb = (err, data) => err ? null : data\nconsole.log(cb(null, 1))',
  'let swap1 = 1, swap2 = 2\n;[swap1, swap2] = [swap2, swap1]\n({ swap1 } = { swap1: 3 })',
  'switch (kind) {\n  case "a": {\n    const kind2 = 1\n    console.log(kind2)\n    break\n  }\n}\nconst kind = "a"',
  'const nested = (a) => (b) => (c) => a + b + c\nconsole.log(nested(1)(2)(3))',
  'class Shape {\n  #secret = 1\n  static create(size = 1) { return new Shape() }\n  area = () => this.#secret * 2\n}\nShape.create()',
  'interface Props { name: string; count?: number }\nfunction show(props: Props) { return props.name }\nconst name = "x"\nshow({ name })',
  'const items: Array<Map<string, number>> = []\nconst first = items[0]\nconsole.log(first, items)',
  'function tag(strings, ...values) { return values }\nconst who = "x"\ntag`hello ${who}`',
  'const o = { if: 1, class: 2, get: 3, set() {}, async load() {}, *gen() {}, get size() { return 1 } }\nconsole.log(o)',
  'const x = 1;\nconst y = x / 2 / x\nconst z = (y) / x\nconsole.log(z)',
  'const map = new Map<string, number>()\nfor (const [key, val] of map) { console.log(key, val) }',
  'export default function main(input = 1) { return input }\nmain()',
  'const { default: def, ...others } = module\nconsole.log(def, others)',
  'let a = 1\nlet b = a\n++a\nconsole.log(a, b)',
  'const fn = (x) =>\n  x * 2\nconst y = fn(1)\nconsole.log(y)',
  'const keys = Object.keys(obj).map(k => ({ k, v: obj[k] }))\nconst obj = { a: 1 }',
  'function f(a, b = a, { c = b } = {}) { return a + b + c }\nf(1)',
  'const s = \'it\\\'s\'\nconst t = "say \\"hi\\""\nconsole.log(s, t)',
  'const big = 1_000_000n\nconst hex = 0xFFn\nconst e = 1e-5\nconsole.log(big, hex, e)',
  'const enumLike = { A: 1 } as const\nconst val = enumLike.A satisfies number\nconsole.log(val)',
  'const orders = $csv("Orders")\nconst byRegion = orders.groupBy("region")\nfor (const [region, rows] of Object.entries(byRegion)) {\n  const total = rows.sum("total")\n  console.log(region, total)\n}',
  'async function main() {\n  const token = $secret("API")\n  const res = await fetch(`https://x/${token}`, { headers: { token } })\n  return res\n}\nmain()',
  'const data = $json("Config")\nconst { name, version = "1.0", deps: { ...rest } = {} } = data\nconsole.log(name, version, rest)',
  'let i = 0\nwhile (i < 3) {\n  i++\n}\ndo { i-- } while (i > 0)\nconsole.log(i)',
  'const value = cond ? { a: 1 } : { b: 2 }\nconst other = cond?.x ?? value\nconsole.log(other)',
  'function outer(a) {\n  function inner(b) { return a + b }\n  return inner(a)\n}\nconst inner = 5\nouter(inner)',
  'const handlers = {\n  click(event) { return event.target },\n  key: (event) => event.key,\n  async load({ url }) { return url }\n}\nconst event = 1\nconsole.log(handlers, event)',
  '(function () {\n  const secret = 1\n  console.log(secret)\n})()\n;(() => { const secret = 2; return secret })()',
  'const fmt = (n: number, digits = 2): string => n.toFixed(digits)\nconst rows: { n: number }[] = []\nrows.map((row) => fmt(row.n)).join(", ")',
  'enum Color { Red, Green }\nconst color: Color = Color.Red\nconsole.log(color)',
  'abstract class Base<T> {\n  abstract get(id: string): T\n  protected cache = new Map<string, T>()\n  find(id: string): T | undefined { return this.cache.get(id) ?? this.get(id) }\n}\nconst id = "x"\nconsole.log(id)',
  'function over(a: string): string\nfunction over(a: number): number\nfunction over(a: any) { return a }\nover(1)',
  'const el = document.getElementById("x")!\nconst width = (el as HTMLElement).offsetWidth\nconsole.log(width)',
  'const sum = (...nums: number[]) => nums.reduce((a, b) => a + b, 0)\nconsole.log(sum(1, 2), sum)',
  'const matrix = [[1, 2], [3, 4]]\nconst flat = matrix.flatMap(([a, b]) => [a * 2, b * 2])\nconsole.log(flat, matrix)',
  'const x = 10\nconst f = x => x + 1\nconst g = (x) => { return x * 2 }\nconsole.log(f(x), g(x))',
  'class Node2 {\n  constructor(value, next = null) {\n    this.value = value\n    this.next = next\n  }\n}\nconst value = new Node2(1)\nconsole.log(value.value)',
  'const a = 1\nif (a) {\n  const a = 2\n  console.log(a)\n} else {\n  console.log(a)\n}',
  'const total = [1, 2, 3]\n  .map((n) => n * 2)\n  .filter((n) => n > 2)\n  .reduce((acc, n) => acc + n, 0)\nconsole.log(total)',
  'const text = `multi\nline ${1 +\n  2} done`\nconst after = text.length\nconsole.log(after)',
  'const obj = {\n  get value() { return 1 },\n  set value(v) { console.log(v) },\n  [`key${1}`]: 2\n}\nconst v = obj.value',
  'const counter = (() => {\n  let count = 0\n  return { inc: () => ++count, get: () => count }\n})()\ncounter.inc()',
  'const tags = new Set()\ntags.add("a")\nconst has = tags.has("a") && !tags.has("b")\nconsole.log(has)',
  'try {\n  throw new Error("x")\n} catch {\n  const fallback = 1\n  console.log(fallback)\n} finally {\n  const fallback = 2\n  console.log(fallback)\n}',
  'const list = []\nfor (let i = 0, len = 3; i < len; i += 1) list.push(i)\nconsole.log(list)',
  'const deep = { a: { b: { c: 1 } } }\nconst { a: { b: { c: leaf } } } = deep\nconsole.log(leaf)',
  'const re = /\\d+/g\nconst slash = 4 / 2 / 1\nconst str = "a/b".split(/\\//)\nconsole.log(re, slash, str)',
  'export function helper(x) { return x }\nexport const helped = helper(1)\nexport default helped',
  'const pick = <T, K extends keyof T>(obj: T, key: K): T[K] => obj[key]\nconst picked = pick({ a: 1 }, "a")\nconsole.log(picked)',
  'let state: { count: number } | null = null\nstate = { count: 1 }\nconsole.log(state?.count)',
  'const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))\nawait sleep(10)',
  'const months = ["Jan", "Feb"]\nmonths.forEach(function (month, index) {\n  console.log(month, index)\n})',
  'const res = await Promise.all([1, 2].map(async (n) => {\n  const doubled = n * 2\n  return doubled\n}))\nconsole.log(res)',
  'function draw({ x = 0, y = 0 }: { x?: number; y?: number } = {}) {\n  return x + y\n}\ndraw({ x: 1 })',
  'const callback = function named() { return typeof named }\nconst named = 2\nconsole.log(callback(), named)',
  'for (const key in { a: 1 }) {\n  const key2 = key + "!"\n  console.log(key2)\n}',
  'class Temp {\n  static #count = 0\n  static {\n    const init = 1\n    Temp.#count = init\n  }\n}\nconst init = 2',
  'const a = 1, b = 2\nconst c = a < b, d = b > a\nconsole.log(c, d)',
  'const fn = (a: number, b?: string, ...rest: unknown[]): void => { console.log(a, b, rest) }\nfn(1)',
  'const s = new Map<string, Array<number>>(), t = 2\nconsole.log(s, t)'
]

const LOCAL_KINDS = new Set([
  'let',
  'const',
  'var',
  'local var',
  'parameter',
  'function',
  'local function',
  'class',
  'local class',
  'alias'
])

/** TypeScript's own rename at `offset`: the new text, 'other' for non-locals, or null. */
function tsRename(source: string, offset: number, nextName: string): string | 'other' | null {
  const file = '/main.ts'
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => [file],
    getScriptVersion: () => '1',
    getScriptSnapshot: (name) => (name === file ? ts.ScriptSnapshot.fromString(source) : undefined),
    getCurrentDirectory: () => '/',
    getCompilationSettings: () => ({ allowJs: true, noLib: true, target: ts.ScriptTarget.ESNext }),
    getDefaultLibFileName: () => '/lib.d.ts',
    fileExists: (name) => name === file,
    readFile: (name) => (name === file ? source : undefined)
  }
  const service = ts.createLanguageService(host, ts.createDocumentRegistry())
  const info = service.getRenameInfo(file, offset, { allowRenameOfImportPath: false })
  if (!info.canRename) return null
  if (!LOCAL_KINDS.has(info.kind)) return 'other'
  const locations = service.findRenameLocations(file, offset, false, false, {
    providePrefixAndSuffixTextForRename: true
  })
  let out = source
  for (const loc of [...(locations ?? [])].sort((a, b) => b.textSpan.start - a.textSpan.start)) {
    const text = `${loc.prefixText ?? ''}${nextName}${loc.suffixText ?? ''}`
    const end = loc.textSpan.start + loc.textSpan.length
    out = `${out.slice(0, loc.textSpan.start)}${text}${out.slice(end)}`
  }
  return out
}

/** True when the identifier at `offset` is `{ name }` or `export { name }`. */
function isShorthand(source: string, offset: number): boolean {
  const file = ts.createSourceFile('/main.ts', source, ts.ScriptTarget.ESNext, true)
  let found: ts.Node = file
  const visit = (node: ts.Node): void => {
    if (offset >= node.getStart(file) && offset < node.getEnd()) {
      found = node
      ts.forEachChild(node, visit)
    }
  }
  ts.forEachChild(file, visit)
  const parent = found.parent
  return !!parent && (ts.isShorthandPropertyAssignment(parent) || ts.isExportSpecifier(parent))
}

const KEYWORDS = new Set(
  (
    'abstract as async await break case catch class const continue default do else enum export ' +
    'extends false finally for from function get if import in instanceof interface let new null ' +
    'of private protected public readonly return satisfies set static super switch this throw ' +
    'true try type typeof undefined var void while yield'
  ).split(' ')
)

describe('js-refs', () => {
  it('finishes quickly at every offset of every snippet', () => {
    for (const source of CORPUS) {
      const started = performance.now()
      for (let offset = 0; offset <= source.length; offset += 1) {
        definitionAt(source, offset)
        importSpecAt(source, offset)
        renameAt(source, offset, 'renamed')
      }
      expect(performance.now() - started, source).toBeLessThan(1000)
    }
  })

  it('finishes on random token soup', () => {
    const vocab = [
      ...'const let var function class extends import export from as for of in catch try async'.split(
        ' '
      ),
      ...'await return static get set a b x name $csv this number type interface'.split(' '),
      ...'... => = , ; : ? ! . ?. ( ) [ ] { } < > + * / ` ${ @ | & #p \\'.split(' '),
      '"s"',
      "'t'",
      '1',
      '\n',
      '/re/g',
      '// c\n',
      '/*',
      '*/'
    ]
    let seed = 7
    const random = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x7fffffff
    }
    const started = performance.now()
    for (let round = 0; round < 3000; round += 1) {
      let source = ''
      const length = 1 + Math.floor(random() * 40)
      for (let k = 0; k < length; k += 1) {
        source += vocab[Math.floor(random() * vocab.length)] + (random() < 0.5 ? ' ' : '')
      }
      for (const offset of [0, Math.floor(source.length / 2), source.length - 1]) {
        definitionAt(source, offset)
        importSpecAt(source, offset)
        renameAt(source, offset, 'renamed')
      }
    }
    expect(performance.now() - started).toBeLessThan(5000)
  })

  it('handles a large file and pathological nesting', () => {
    const lines = Array.from(
      { length: 3000 },
      (_, k) => `const v${k} = (x) => ({ a: [x, ${k}], b: \`\${v${Math.max(0, k - 1)}}\` })`
    )
    const big = lines.join('\n')
    let started = performance.now()
    expect(renameAt(big, big.indexOf('v10 '), 'ten')).toContain('b: `${ten}`')
    expect(performance.now() - started).toBeLessThan(1000)
    started = performance.now()
    definitionAt('('.repeat(5000) + 'a' + ')'.repeat(5000), 5000)
    definitionAt('const ' + '['.repeat(20000) + 'a' + ']'.repeat(20000) + ' = x\na', 7)
    definitionAt('`${'.repeat(3000), 3)
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('renames the same places as TypeScript', () => {
    for (const source of CORPUS) {
      for (const match of source.matchAll(/[A-Za-z_$#][\w$]*/g)) {
        if (KEYWORDS.has(match[0])) continue
        const offset = match.index
        const mine = renameAt(source, offset, 'zz')
        const theirs = tsRename(source, offset, 'zz')
        if (mine === theirs) continue
        // At `{ name }` and `export { name }` TypeScript renames the key; we rename the value.
        const definition = definitionAt(source, offset)
        const viaDefinition = definition ? tsRename(source, definition.from, 'zz') : null
        expect(
          { source, word: match[0], offset, mine },
          `TypeScript: ${JSON.stringify(theirs)}`
        ).toEqual({
          source,
          word: match[0],
          offset,
          mine: isShorthand(source, offset) ? viaDefinition : theirs === 'other' ? null : theirs
        })
      }
    }
  })
})
