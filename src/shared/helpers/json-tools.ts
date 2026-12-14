import { jsonErrorAt } from '../json-text'

type Path = Array<string | number>

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value) as unknown
  return proto === Object.prototype || proto === null
}

/** Sets a key as an own property, so `__proto__` cannot reach the prototype. */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value
  })
}

/** `a.b[0].c`, `a.b.0.c`, or a list of keys, as path parts. */
export function parsePath(path: unknown, method: string): Path {
  if (Array.isArray(path))
    return path.map((part) => (typeof part === 'number' ? part : String(part)))
  if (typeof path === 'number') return [path]
  if (typeof path !== 'string') {
    throw new Error(`${method} takes a path like "user.address.city" or "items[0].name"`)
  }
  if (path === '') return []
  const parts: Path = []
  for (const piece of path.split('.')) {
    const found = /^([^[\]]*)((?:\[\d+\])*)$/.exec(piece)
    if (!found) throw new Error(`${method}: cannot read the path "${path}"`)
    if (found[1] !== '') parts.push(found[1])
    for (const index of found[2].match(/\d+/g) ?? []) parts.push(Number(index))
  }
  return parts
}

function step(value: unknown, part: string | number): unknown {
  if (value === null || typeof value !== 'object') return undefined
  const key = String(part)
  return Object.prototype.hasOwnProperty.call(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined
}

/** The value at a path, or `fallback` when any step is missing. */
export function getPath(value: unknown, path: unknown, fallback?: unknown): unknown {
  let current = value
  for (const part of parsePath(path, '$json.get')) {
    current = step(current, part)
    if (current === undefined) return fallback
  }
  return current
}

/** A copy with the value at a path set; missing steps become objects, or lists for numbers. */
export function setPath(value: unknown, path: unknown, next: unknown): unknown {
  const parts = parsePath(path, '$json.set')
  if (parts.length === 0) return clone(next)
  const write = (current: unknown, index: number): unknown => {
    const part = parts[index]
    const child = (before: unknown): unknown =>
      index === parts.length - 1 ? clone(next) : write(before, index + 1)
    if (typeof part === 'number' && (Array.isArray(current) || current == null)) {
      const copy: unknown[] = Array.isArray(current) ? current.slice() : []
      copy[part] = child(copy[part])
      return copy
    }
    const base: Record<string, unknown> =
      current !== null && typeof current === 'object' && !Array.isArray(current)
        ? { ...(current as Record<string, unknown>) }
        : {}
    setOwn(base, String(part), child(base[String(part)]))
    return base
  }
  return write(value, 0)
}

/** A copy with only these keys. */
export function pick(value: unknown, keys: unknown[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('$json.pick takes an object, like $json.pick(user, "name", "email")')
  }
  const names = (keys.length === 1 && Array.isArray(keys[0]) ? keys[0] : keys).map(String)
  const out: Record<string, unknown> = {}
  for (const key of names) {
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      setOwn(out, key, (value as Record<string, unknown>)[key])
    }
  }
  return out
}

/** A copy without these keys. */
export function omit(value: unknown, keys: unknown[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('$json.omit takes an object, like $json.omit(user, "password")')
  }
  const names = new Set((keys.length === 1 && Array.isArray(keys[0]) ? keys[0] : keys).map(String))
  const out: Record<string, unknown> = {}
  for (const [key, inner] of Object.entries(value)) if (!names.has(key)) setOwn(out, key, inner)
  return out
}

/** A deep copy of plain data: objects, lists, and the values in them. */
export function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => clone(item) as unknown) as T
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [key, inner] of Object.entries(value)) setOwn(out, key, clone(inner))
    return out as T
  }
  return value
}

/** Objects merged deeply, later ones winning; lists and other values are replaced, not merged. */
export function deepMerge(...values: unknown[]): unknown {
  let out: unknown = undefined
  for (const value of values) {
    if (isPlainObject(out) && isPlainObject(value)) {
      const merged: Record<string, unknown> = { ...out }
      for (const [key, inner] of Object.entries(value)) {
        setOwn(
          merged,
          key,
          Object.prototype.hasOwnProperty.call(out, key) ? deepMerge(out[key], inner) : clone(inner)
        )
      }
      out = merged
    } else if (value !== undefined) {
      out = clone(value)
    }
  }
  return out
}

/** A `$Date` or `$Table` compares as what JSON writes for it. */
function plainValue(value: unknown): unknown {
  const toJSON =
    value !== null && typeof value === 'object' ? (value as { toJSON?: unknown }).toJSON : undefined
  return typeof toJSON === 'function' ? (toJSON as () => unknown).call(value) : value
}

/** True when two values hold the same data; key order does not matter. */
export function deepEqual(left: unknown, right: unknown): boolean {
  const a = plainValue(left)
  const b = plainValue(right)
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]))
  }
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])
  )
}

export type JsonChange = {
  path: string
  change: 'added' | 'removed' | 'changed'
  from?: unknown
  to?: unknown
}

function pathText(path: Path): string {
  let out = ''
  for (const part of path) {
    if (typeof part === 'number') out += `[${part}]`
    else out += out ? `.${part}` : part
  }
  return out
}

/** Every difference from `a` to `b`, by path: what was added, removed, or changed. */
export function jsonDiff(a: unknown, b: unknown, limit = 10_000): JsonChange[] {
  const out: JsonChange[] = []
  const walk = (left: unknown, right: unknown, path: Path): void => {
    if (out.length >= limit) return
    const bothLists = Array.isArray(left) && Array.isArray(right)
    const bothObjects = isPlainObject(left) && isPlainObject(right)
    if (bothLists) {
      const length = Math.max(left.length, right.length)
      for (let index = 0; index < length; index += 1) {
        if (index >= left.length)
          out.push({ path: pathText([...path, index]), change: 'added', to: right[index] })
        else if (index >= right.length)
          out.push({ path: pathText([...path, index]), change: 'removed', from: left[index] })
        else walk(left[index], right[index], [...path, index])
      }
      return
    }
    if (bothObjects) {
      for (const key of Object.keys(left)) {
        if (!Object.prototype.hasOwnProperty.call(right, key)) {
          out.push({ path: pathText([...path, key]), change: 'removed', from: left[key] })
        } else walk(left[key], right[key], [...path, key])
      }
      for (const key of Object.keys(right)) {
        if (!Object.prototype.hasOwnProperty.call(left, key)) {
          out.push({ path: pathText([...path, key]), change: 'added', to: right[key] })
        }
      }
      return
    }
    if (!deepEqual(left, right))
      out.push({ path: pathText(path), change: 'changed', from: left, to: right })
  }
  walk(a, b, [])
  return out
}

/** Nested objects and lists as one level of `a.b` / `a[0]` keys. Empty ones stay as they are. */
export function flatten(value: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const walk = (current: unknown, path: Path): void => {
    const container = Array.isArray(current) || isPlainObject(current)
    const entries: Array<[string | number, unknown]> = Array.isArray(current)
      ? current.map((item, index) => [index, item])
      : isPlainObject(current)
        ? Object.entries(current)
        : []
    if (!container || entries.length === 0 || path.length > 64) {
      if (path.length > 0) setOwn(out, pathText(path), current)
      return
    }
    for (const [key, inner] of entries) walk(inner, [...path, key])
  }
  if (!Array.isArray(value) && !isPlainObject(value)) {
    throw new Error('$json.flatten takes an object or a list')
  }
  walk(value, [])
  return out
}

/** The opposite of {@link flatten}: `a.b` and `a[0]` keys become nested objects and lists. */
export function unflatten(value: unknown): unknown {
  if (!isPlainObject(value)) throw new Error('$json.unflatten takes an object of "a.b" keys')
  let out: unknown = {}
  for (const [key, inner] of Object.entries(value)) out = setPath(out, key, inner)
  return out
}

/** A copy with every object's keys in order (A to Z), at every depth. */
export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (!isPlainObject(value)) return value
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(value).sort()) setOwn(out, key, sortKeys(value[key]))
  return out
}

/** The path of every value that is not an object or list, like "items[0].name". */
export function leafPaths(value: unknown): string[] {
  return Object.keys(flatten(value))
}

/** The body of a single-quoted string as a double-quoted JSON string. */
function singleQuoted(body: string): string {
  let out = '"'
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index]
    if (char === '\\' && body[index + 1] === "'") {
      out += "'"
      index += 1
    } else if (char === '\\') {
      out += char + (body[index + 1] ?? '')
      index += 1
    } else out += char === '"' ? '\\"' : char
  }
  return `${out}"`
}

/** The next character after `from` that is not a space or inside a comment. */
function nextSignificant(text: string, from: number): string {
  let index = from
  while (index < text.length) {
    if (/\s/.test(text[index])) index += 1
    else if (text.startsWith('//', index)) {
      while (index < text.length && text[index] !== '\n') index += 1
    } else if (text.startsWith('/*', index)) {
      const end = text.indexOf('*/', index + 2)
      index = end < 0 ? text.length : end + 2
    } else return text[index]
  }
  return ''
}

function stripLoose(text: string): string {
  let out = ''
  let index = 0
  while (index < text.length) {
    const char = text[index]
    if (char === '"' || char === "'") {
      let end = index + 1
      while (end < text.length && text[end] !== char) end += text[end] === '\\' ? 2 : 1
      out += char === '"' ? text.slice(index, end + 1) : singleQuoted(text.slice(index + 1, end))
      index = end + 1
      continue
    }
    if (char === '/' && text[index + 1] === '/') {
      while (index < text.length && text[index] !== '\n') index += 1
      continue
    }
    if (char === '/' && text[index + 1] === '*') {
      const end = text.indexOf('*/', index + 2)
      index = end < 0 ? text.length : end + 2
      continue
    }
    if (char === ',' && '}]'.includes(nextSignificant(text, index + 1) || 'x')) {
      index += 1
      continue
    }
    out += char
    index += 1
  }
  return out
}

function lineColumn(text: string, offset: number): string {
  const before = text.slice(0, offset)
  const line = before.split('\n').length
  const column = offset - before.lastIndexOf('\n')
  return `line ${line}, column ${column}`
}

/**
 * JSON text as a value. Forgiving: comments, trailing commas, and single-quoted strings are
 * allowed. Throws with the line and column of the first real mistake.
 */
export function parseJsonLoose(text: unknown): unknown {
  if (typeof text !== 'string') throw new Error('$json.parse takes text')
  if (!text.trim()) throw new Error('$json.parse was given empty text')
  try {
    return JSON.parse(text) as unknown
  } catch {
    const cleaned = stripLoose(text.replace(/^\uFEFF/, ''))
    try {
      return JSON.parse(cleaned) as unknown
    } catch (cause) {
      const at = jsonErrorAt(cleaned)
      if (at) throw new Error(`Invalid JSON at ${lineColumn(cleaned, at.offset)}: ${at.message}`)
      throw cause
    }
  }
}
