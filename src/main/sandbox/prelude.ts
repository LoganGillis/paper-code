// Runs inside the script's QuickJS context, before the script. Everything a script can touch is
// created here or is a QuickJS built-in. The host is reached only through one bridge function kept
// in this closure, and only strings cross it. The host checks everything that comes back.
import { installDateHelpers } from '../../shared/helpers/dates'
import { formatHelpers } from '../../shared/helpers/format'
import { csvStatics, jsonStatics, type SavePage } from '../../shared/helpers/pages'
import { installSecretHelpers, isSecretBag } from '../../shared/helpers/secret-bag'
import { $Table } from '../../shared/helpers/table'
import { jsonErrorAt } from '../../shared/json-text'
import {
  MAX_CELL,
  MAX_OBJECT_BREADTH,
  MAX_OBJECT_DEPTH,
  MAX_OBJECT_ITEMS,
  MAX_RESULT_TEXT,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  MAX_TEXT,
  MAX_TREE_CHARS,
  checkSave,
  clip
} from '../../shared/run-limits'
import type { RunLog, RunResult } from '../../shared/api'
import { inspect } from './inspect'
import {
  BRIDGE_GLOBAL,
  HOOKS_GLOBAL,
  type Bridge,
  type BridgeCall,
  type BridgeReply,
  type Hooks,
  type LoadedPage,
  type MainInfo,
  type SavedReply
} from './protocol'

type Global = Record<string, unknown>
type Outcome = Omit<RunResult, 'logs'>

const global = globalThis as unknown as Global
const bridge = global[BRIDGE_GLOBAL] as Bridge
delete global[BRIDGE_GLOBAL]

const { parse, stringify } = JSON
const indirectEval = global.eval as (code: string) => unknown
const defineProperty = Object.defineProperty
const ready = Promise.resolve()
const then = Promise.prototype.then

Object.defineProperty(Error, 'prepareStackTrace', {
  value: undefined,
  writable: false,
  configurable: false
})

function call(message: BridgeCall): unknown {
  let raw: string
  try {
    raw = bridge(stringify(message))
  } catch {
    throw new Error('The script host stopped responding')
  }
  const reply = parse(raw) as BridgeReply
  if (reply.error !== undefined) throw new Error(reply.error)
  return reply.value
}

/**
 * Extra characters kept when text is cut here, so a secret that straddles the cut stays whole and
 * the host can mask it before it cuts the text to its final length.
 */
let slack = 64

function cut(text: string, max: number): string {
  return clip(text, max + slack)
}

function errorText(error: unknown): string {
  try {
    return cut(error instanceof Error ? String(error.message) : String(error), MAX_TEXT)
  } catch {
    return 'Script failed'
  }
}

function tag(value: object): string {
  return Object.prototype.toString.call(value).slice(8, -1)
}

type Budget = { items: number; chars: number }

function plain(value: unknown, depth: number, seen: Map<object, unknown>, budget: Budget): unknown {
  budget.items -= 1
  if (value === null || value === undefined) return value ?? null
  switch (typeof value) {
    case 'string': {
      const text = cut(value, Math.max(1, Math.min(MAX_TEXT, budget.chars)))
      budget.chars -= text.length
      return text
    }
    case 'boolean':
      return value
    case 'number':
      return Number.isFinite(value) ? value : String(value)
    case 'bigint':
      return `${value}n`
    case 'symbol':
      return String(value)
    case 'function':
      return '[Function]'
  }
  const object = value as object
  // Only the names, never the values.
  if (isSecretBag(object)) return Object.keys(object).sort()
  if (seen.has(object)) return seen.get(object)
  if (depth >= MAX_OBJECT_DEPTH) return '[Object]'
  if (object instanceof $Table) return plain(object.rows, depth, seen, budget)
  const kind = tag(object)
  if (kind === 'Date') {
    const time = (object as Date).getTime()
    return Number.isNaN(time) ? 'Invalid Date' : new Date(time).toISOString()
  }
  if (kind === 'RegExp') return String(object)
  if (kind === 'Error') return `${(object as Error).name}: ${(object as Error).message}`
  if (kind === 'Promise' || kind === 'WeakMap' || kind === 'WeakSet') return `[${kind}]`
  if (typeof (object as { toJSON?: unknown }).toJSON === 'function' && kind !== 'Object') {
    return read(() => (object as { toJSON: () => unknown }).toJSON(), depth, seen, budget)
  }

  seen.set(object, '[Circular]')
  // One slot short of the host's limit, for the "more" marker.
  const room = (index: number): boolean =>
    index < MAX_OBJECT_BREADTH - 1 && budget.items > 0 && budget.chars > 0
  let out: unknown
  if (Array.isArray(object)) {
    const list: unknown[] = []
    let index = 0
    for (; index < object.length && room(index); index++) {
      const at = index
      list.push(read(() => object[at], depth, seen, budget))
    }
    if (index < object.length) list.push(`… ${object.length - index} more items`)
    out = list
  } else if (kind === 'Map' || kind === 'Set') {
    const isMap = kind === 'Map'
    const collection = object as Map<unknown, unknown> | Set<unknown>
    const entries: Record<string, unknown> = {}
    const list: unknown[] = []
    let index = 0
    for (const entry of collection) {
      if (!room(index)) break
      index++
      if (isMap) {
        const [key, item] = entry as [unknown, unknown]
        const name = typeof key === 'string' ? key : inspect(key)
        entries[cut(name, MAX_CELL)] = plain(item, depth + 1, seen, budget)
      } else {
        list.push(plain(entry, depth + 1, seen, budget))
      }
    }
    const more = collection.size - index
    if (isMap && more > 0) entries['…'] = `${more} more keys`
    if (!isMap && more > 0) list.push(`… ${more} more items`)
    out = isMap ? entries : list
  } else {
    const entries: Record<string, unknown> = {}
    const keys = Object.keys(object)
    let index = 0
    for (; index < keys.length && room(index); index++) {
      const key = keys[index]
      entries[cut(key, MAX_CELL)] = read(
        () => (object as Record<string, unknown>)[key],
        depth,
        seen,
        budget
      )
    }
    if (index < keys.length) entries['…'] = `${keys.length - index} more keys`
    out = entries
  }
  seen.set(object, out)
  return out
}

function read(
  get: () => unknown,
  depth: number,
  seen: Map<object, unknown>,
  budget: Budget
): unknown {
  try {
    return plain(get(), depth + 1, seen, budget)
  } catch {
    return '[Unreadable]'
  }
}

/** A JSON-safe copy of a script value for the output tree, well inside the host's limits. */
function toPlain(value: unknown): unknown {
  const budget = { items: MAX_OBJECT_ITEMS / 2, chars: MAX_TREE_CHARS / 2 }
  return plain(value, 0, new Map(), budget)
}

function tableGrid(table: $Table): string[][] {
  const columns = table.columns.slice(0, MAX_TABLE_COLUMNS)
  const rows = table.rows
  const shown = rows.slice(0, MAX_TABLE_ROWS)
  const grid = [
    columns.map((column) => cut(column, MAX_CELL)),
    ...shown.map((row) => columns.map((column) => cut(String(row[column] ?? ''), MAX_CELL)))
  ]
  if (rows.length > shown.length) grid.push([`… ${rows.length - shown.length} more rows`])
  return grid
}

function formatArg(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof $Table) return inspect(value.rows, { depth: 4, breakLength: 80 })
  return inspect(value, { depth: 4, breakLength: 80 })
}

function logPayload(value: unknown): Pick<RunLog, 'kind' | 'table' | 'object'> {
  if (value instanceof $Table) return { kind: 'table', table: tableGrid(value) }
  if (value && typeof value === 'object') return { kind: 'object', object: toPlain(value) }
  return { kind: 'text' }
}

/** Set once the host has all the output it will keep, so logging becomes free. */
let logsFull = false

function emit(level: RunLog['level'], args: unknown[]): void {
  if (logsFull) return
  const message = cut(args.map((arg) => cut(formatArg(arg), MAX_TEXT)).join(' '), MAX_TEXT)
  const extra = level === 'log' ? logPayload(args.length === 1 ? args[0] : undefined) : {}
  if (call({ op: 'log', log: { level, message, ...extra } }) === false) logsFull = true
}

const consoleObject = {
  log: (...args: unknown[]) => emit('log', args),
  info: (...args: unknown[]) => emit('info', args),
  warn: (...args: unknown[]) => emit('warn', args),
  error: (...args: unknown[]) => emit('error', args),
  debug: (...args: unknown[]) => emit('log', args)
}

let finished = false
/** A synchronous result, held until pending jobs have run so their errors can fail the run. */
let pending: Outcome | undefined

function finish(result: Outcome): void {
  if (finished) return
  finished = true
  pending = undefined
  call({ op: 'done', result })
}

/** An error nothing caught (a timer, a microtask): it fails the run, as it would end a Node process. */
function uncaught(error: unknown): void {
  if (!finished) finish({ error: errorText(error) })
}

function describeValue(value: unknown): Outcome {
  if (value === undefined) return {}
  if (value instanceof $Table) {
    return {
      result: cut(formatArg(value), MAX_RESULT_TEXT),
      resultKind: 'table',
      resultTable: tableGrid(value)
    }
  }
  if (value && typeof value === 'object') {
    return {
      result: cut(formatArg(value), MAX_RESULT_TEXT),
      resultKind: 'object',
      resultObject: toPlain(value)
    }
  }
  return { result: cut(formatArg(value), MAX_RESULT_TEXT), resultKind: 'text' }
}

function settleWith(value: unknown, later: boolean): void {
  let outcome: Outcome
  try {
    outcome = describeValue(value)
  } catch (error) {
    finish({ error: errorText(error) })
    return
  }
  if (later) pending = outcome
  else finish(outcome)
}

type Timer = { fn: (...args: unknown[]) => unknown; args: unknown[]; ms: number; repeat: boolean }
const timers = new Map<number, Timer>()
let nextTimer = 1

function schedule(repeat: boolean, fn: unknown, ms: unknown, args: unknown[]): number {
  if (typeof fn !== 'function') throw new TypeError('The callback must be a function')
  const id = nextTimer++
  const delay = Math.max(0, Number(ms) || 0)
  call({ op: 'timer', id, ms: delay })
  timers.set(id, { fn: fn as Timer['fn'], args, ms: delay, repeat })
  return id
}

function cancel(id: unknown): void {
  if (typeof id !== 'number' || !timers.has(id)) return
  timers.delete(id)
  call({ op: 'clearTimer', id })
}

function fire(id: number): void {
  const timer = timers.get(id)
  if (!timer) return
  if (!timer.repeat) timers.delete(id)
  try {
    timer.fn(...timer.args)
  } catch (error) {
    uncaught(error)
    return
  }
  if (timer.repeat && timers.has(id)) call({ op: 'timer', id, ms: timer.ms })
}

/** Modules by page id, added before their code runs so a cycle sees the partial exports. */
const modules = new Map<string, { exports: unknown }>()
/** The page whose code is running now; `$csv` and `$json` resolve from it. */
let currentPage = ''

function loadPage(kind: 'csv' | 'json' | 'module', spec: unknown, from: string): LoadedPage {
  if (typeof spec !== 'string') throw new TypeError('Pass a page name as a string')
  return call({ op: 'page', kind, spec, from }) as LoadedPage
}

function tableFrom(page: LoadedPage): $Table {
  const table = $Table.fromCsv(page.content)
  defineProperty(table, 'default', { configurable: true, enumerable: false, value: table })
  return table
}

function jsonFrom(page: LoadedPage): unknown {
  if (!page.content.trim()) throw new Error(`"${page.title}" is empty`)
  const invalid = jsonErrorAt(page.content)
  if (invalid) {
    const before = page.content.slice(0, invalid.offset).split('\n')
    const where = `line ${before.length}, column ${before[before.length - 1].length + 1}`
    throw new Error(`"${page.title}" is not valid JSON: ${invalid.message} (${where})`)
  }
  try {
    return JSON.parse(page.content)
  } catch (cause) {
    throw new Error(`"${page.title}" is not valid JSON: ${errorText(cause)}`)
  }
}

/** Sends a page to the host to be saved after the run. A later read or import sees it. */
const savePage: SavePage = (type, title, content) => {
  const saved = call({ op: 'save', ...checkSave({ type, title, content }) }) as SavedReply
  if (saved) modules.delete(saved.id)
}

function requireFrom(from: string): (spec: unknown) => unknown {
  return (spec) => {
    const page = loadPage('module', spec, from)
    const cached = modules.get(page.id)
    if (cached) return cached.exports
    if (page.type === 'csv' || page.type === 'json') {
      const exports = page.type === 'csv' ? tableFrom(page) : jsonFrom(page)
      modules.set(page.id, { exports })
      return exports
    }
    const module = { exports: {} as unknown }
    modules.set(page.id, module)
    const outer = currentPage
    currentPage = page.id
    try {
      const body = new Function('module', 'exports', 'require', page.content) as (
        module: unknown,
        exports: unknown,
        require: unknown
      ) => void
      body(module, module.exports, requireFrom(page.id))
    } catch (error) {
      modules.delete(page.id)
      throw error
    } finally {
      currentPage = outer
    }
    return module.exports
  }
}

function hide(name: string, value: unknown): void {
  defineProperty(global, name, { configurable: true, enumerable: false, writable: true, value })
}

function expose(name: string, value: unknown): void {
  defineProperty(global, name, { configurable: true, enumerable: true, writable: true, value })
}

function main(): void {
  const info = call({ op: 'main' }) as MainInfo
  const longest = Object.values(info.secrets).reduce((max, value) => Math.max(max, value.length), 0)
  // Escaping can make a secret up to six times longer, and twice-escaped a little more.
  slack = 64 + longest * 8
  currentPage = info.pageId
  const module = { exports: {} as Record<string, unknown> }
  modules.set(info.pageId, module)
  expose('module', module)
  expose('exports', module.exports)
  expose('require', requireFrom(info.pageId))
  installSecretHelpers(global, info.secrets)

  let value: unknown
  try {
    const completion = indirectEval(info.code)
    const exported = module.exports
    value =
      completion !== undefined
        ? completion
        : exported.default !== undefined
          ? exported.default
          : Object.keys(exported).length > 0
            ? exported
            : undefined
  } catch (error) {
    finish({ error: errorText(error) })
    return
  }

  let thenable = false
  try {
    thenable =
      value !== null &&
      (typeof value === 'object' || typeof value === 'function') &&
      typeof (value as { then?: unknown }).then === 'function'
  } catch (error) {
    finish({ error: errorText(error) })
    return
  }
  if (!thenable) {
    settleWith(value, true)
    return
  }
  Promise.resolve(value).then(
    (settled) => settleWith(settled, false),
    (error: unknown) => finish({ error: errorText(error) })
  )
}

function flush(): void {
  if (pending && !finished) finish(pending)
}

expose('console', consoleObject)
expose('setTimeout', (fn: unknown, ms?: unknown, ...args: unknown[]) =>
  schedule(false, fn, ms, args)
)
expose('setInterval', (fn: unknown, ms?: unknown, ...args: unknown[]) =>
  schedule(true, fn, ms, args)
)
expose('clearTimeout', cancel)
expose('clearInterval', cancel)
expose('queueMicrotask', (fn: unknown) => {
  if (typeof fn !== 'function') throw new TypeError('The callback must be a function')
  void then.call(ready, () => {
    try {
      ;(fn as () => void)()
    } catch (error) {
      uncaught(error)
    }
  })
})
expose(
  '$csv',
  Object.assign(
    (spec: unknown) => tableFrom(loadPage('csv', spec, currentPage)),
    csvStatics(savePage)
  )
)
expose(
  '$json',
  Object.assign(
    (spec: unknown) => jsonFrom(loadPage('json', spec, currentPage)),
    jsonStatics(savePage)
  )
)
installDateHelpers(global)
expose('$fmt', Object.freeze({ ...formatHelpers }))
defineProperty(global, '$Table', { configurable: true, enumerable: true, value: $Table })
hide(HOOKS_GLOBAL, { main, flush, fire } satisfies Hooks)
