function stripFence(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
}

function sliceValue(text: string): string | null {
  const start = text.search(/[[{]/)
  if (start < 0) return null
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'))
  if (end <= start) return null
  return text.slice(start, end + 1)
}

function unique(values: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const trimmed = value.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    out.push(trimmed)
  }
  return out
}

/** Candidates for JSON that was copied out of a string, a log, or a fence. */
export function jsonCandidates(raw: string): string[] {
  const text = stripFence(raw)
  const unquoted =
    (text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))
      ? text.slice(1, -1)
      : text
  const unescaped = unquoted.replace(/\\"/g, '"').replace(/\\'/g, "'").replace(/\\\\/g, '\\')
  const sliced = sliceValue(text)
  const slicedUnescaped = sliceValue(unescaped)
  return unique([text, unquoted, unescaped, sliced ?? '', slicedUnescaped ?? ''])
}

export type JsonWarningCode =
  | 'trimmed'
  | 'unwrapped-string'
  | 'unsafe-integer'
  | 'lossy-number'
  | 'negative-zero'
  | 'duplicate-key'

export type JsonWarning = { code: JsonWarningCode; message: string }

export type FormattedJson = {
  /** The JSON written out (pretty-printed unless minified), ending in a newline. */
  value: string
  /** True when `value` means exactly what the input said, with nothing dropped or changed. */
  exact: boolean
  warnings: JsonWarning[]
}

type ScanFindings = {
  unsafe: string[]
  lossy: string[]
  negativeZero: boolean
  duplicates: string[]
}

/** A number literal as sign, significant digits, and exponent, so equal values compare equal. */
function decimalKey(literal: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(literal)
  if (!match) return literal
  const fraction = match[3] ?? ''
  const digits = `${match[2]}${fraction}`.replace(/^0+/, '')
  if (!digits) return '0'
  const significant = digits.replace(/0+$/, '')
  const exponent = Number(match[4] ?? 0) - fraction.length + (digits.length - significant.length)
  return `${match[1]}${significant}e${exponent}`
}

/** True when formatting `literal` writes a number with exactly the same value. */
function keepsValue(literal: string, value: number): boolean {
  return Number.isFinite(value) && decimalKey(literal) === decimalKey(String(value))
}

/** True when a JSON number literal reads back as exactly the value it wrote, and is not `-0`. */
export function numberReadsExactly(literal: string): boolean {
  const value = Number(literal)
  if (Object.is(value, -0)) return false
  // Fifteen characters without an exponent always survive a double.
  if (literal.length <= 15 && !/[eE]/.test(literal)) return true
  if (/^-?\d+$/.test(literal)) return Number.isSafeInteger(value)
  return keepsValue(literal, value)
}

const NUMBER = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y

/** Walks valid JSON text and notes values that `JSON.parse` silently changes. */
function scanJson(text: string, findings: ScanFindings): void {
  let index = 0
  const skip = (): void => {
    while (index < text.length && /\s/.test(text[index])) index += 1
  }
  const readString = (): string => {
    const start = index
    index += 1
    while (index < text.length && text[index] !== '"') index += text[index] === '\\' ? 2 : 1
    index += 1
    return JSON.parse(text.slice(start, index)) as string
  }
  const value = (): void => {
    skip()
    const char = text[index]
    if (char === '{') {
      index += 1
      const keys = new Set<string>()
      skip()
      if (text[index] === '}') {
        index += 1
        return
      }
      for (;;) {
        skip()
        const key = readString()
        if (keys.has(key)) findings.duplicates.push(key)
        keys.add(key)
        skip()
        index += 1 // :
        value()
        skip()
        if (text[index++] === '}') return
      }
    }
    if (char === '[') {
      index += 1
      skip()
      if (text[index] === ']') {
        index += 1
        return
      }
      for (;;) {
        value()
        skip()
        if (text[index++] === ']') return
      }
    }
    if (char === '"') {
      readString()
      return
    }
    NUMBER.lastIndex = index
    const match = NUMBER.exec(text)
    if (match) {
      const literal = match[0]
      index += literal.length
      const number = Number(literal)
      // Fifteen significant digits without an exponent always survive a double.
      const short = literal.length <= 15 && !/[eE]/.test(literal)
      if (!short && /^-?\d+$/.test(literal) && !Number.isSafeInteger(number)) {
        findings.unsafe.push(literal)
      } else if (!short && !keepsValue(literal, number)) {
        findings.lossy.push(literal)
      } else if (Object.is(number, -0)) {
        findings.negativeZero = true
      }
      return
    }
    index += /^(true|null)/.test(text.slice(index)) ? 4 : 5
  }
  value()
}

type LooseParse = { value: unknown; candidate: string; layers: string[] }

function unwrapString(value: unknown, layers: string[], depth = 0): unknown {
  if (typeof value !== 'string' || depth > 3) return value
  const trimmed = value.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return value
  try {
    const inner = JSON.parse(trimmed)
    layers.push(trimmed)
    return unwrapString(inner, layers, depth + 1)
  } catch {
    return value
  }
}

function parseLoose(raw: string): LooseParse {
  const errors: string[] = []
  for (const candidate of jsonCandidates(raw)) {
    try {
      const layers: string[] = []
      const value = unwrapString(JSON.parse(candidate), layers)
      return { value, candidate, layers }
    } catch (cause) {
      errors.push(cause instanceof Error ? cause.message : String(cause))
    }
  }
  throw new Error(errors[0] || 'Clipboard is not JSON')
}

/** Parses JSON that may be fenced, quoted, escaped, or surrounded by other text. */
export function parseLooseJson(raw: string): unknown {
  return parseLoose(raw).value
}

function clip(literal: string): string {
  return literal.length > 24 ? `${literal.slice(0, 23)}…` : literal
}

export type JsonIndent = 2 | 4 | 'tab'

export type JsonFormatOptions = {
  /** Spaces per level, or tabs. Default 2. */
  indent?: JsonIndent
  /** One line with no spaces. Wins over `indent`. */
  minify?: boolean
  /** Object keys in order at every depth; lists keep theirs. */
  sortKeys?: boolean
}

/** Sets a key; `__proto__` becomes an own property. */
function put(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value
  })
}

/**
 * A copy with every object's keys in code-unit order. Lists keep their order. Keys that are
 * whole numbers still come first, lowest first: that is how JavaScript objects hold them.
 */
export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep)
  if (typeof value !== 'object' || value === null || isRawJson(value)) return value
  const record = value as Record<string, unknown>
  const sorted: Record<string, unknown> = {}
  for (const key of Object.keys(record).sort()) put(sorted, key, sortKeysDeep(record[key]))
  return sorted
}

export function formatJsonValue(value: unknown, options: JsonFormatOptions = {}): string {
  const shaped = options.sortKeys ? sortKeysDeep(value) : value
  const space = options.minify ? undefined : options.indent === 'tab' ? '\t' : (options.indent ?? 2)
  return `${JSON.stringify(shaped, null, space)}\n`
}

/**
 * Writes loose JSON out again (pretty-printed, minified, or with sorted keys) and reports
 * anything the result does not keep exactly: text trimmed around the JSON, a JSON string that
 * was unwrapped, integers past 2^53, numbers that overflow, underflow, or lose digits, `-0`,
 * and duplicate keys. Throws when no part of the text is JSON.
 */
export function formatJsonText(raw: string, options: JsonFormatOptions = {}): FormattedJson {
  const { value, candidate, layers } = parseLoose(raw)
  const warnings: JsonWarning[] = []
  const plain = raw.replace(/^\uFEFF/, '').trim()
  if (candidate !== plain && plain.includes(candidate)) {
    warnings.push({ code: 'trimmed', message: 'Text around the JSON was removed.' })
  } else if (candidate !== plain) {
    warnings.push({ code: 'unwrapped-string', message: 'Escaped JSON was unescaped.' })
  }
  if (layers.length > 0 && !warnings.some((warning) => warning.code === 'unwrapped-string')) {
    warnings.push({
      code: 'unwrapped-string',
      message: 'The JSON was inside a string and was unwrapped.'
    })
  }
  const findings: ScanFindings = { unsafe: [], lossy: [], negativeZero: false, duplicates: [] }
  for (const text of [candidate, ...layers]) {
    try {
      scanJson(text, findings)
    } catch {
      // The text already parsed, so a scan failure only means fewer warnings.
    }
  }
  if (findings.unsafe.length > 0) {
    const sample = findings.unsafe.slice(0, 3).join(', ')
    warnings.push({
      code: 'unsafe-integer',
      message: `Large numbers lose precision: ${sample}${findings.unsafe.length > 3 ? '…' : ''}.`
    })
  }
  if (findings.lossy.length > 0) {
    const sample = findings.lossy
      .slice(0, 3)
      .map((literal) => `${clip(literal)} becomes ${JSON.stringify(Number(literal))}`)
      .join(', ')
    warnings.push({
      code: 'lossy-number',
      message: `Numbers change when read: ${sample}${findings.lossy.length > 3 ? '…' : ''}.`
    })
  }
  if (findings.negativeZero) {
    warnings.push({ code: 'negative-zero', message: '-0 becomes 0.' })
  }
  if (findings.duplicates.length > 0) {
    const keys = [...new Set(findings.duplicates)].slice(0, 3).map((key) => `"${key}"`)
    warnings.push({
      code: 'duplicate-key',
      message: `Duplicate keys keep only the last value: ${keys.join(', ')}.`
    })
  }
  return { value: formatJsonValue(value, options), exact: warnings.length === 0, warnings }
}

class JsonSyntaxError extends Error {
  constructor(
    message: string,
    readonly offset: number
  ) {
    super(message)
  }
}

/** A strict JSON reader that only reports where the first error is. */
function validateJson(text: string): void {
  let index = 0
  const fail = (what: string): never => {
    const found = index < text.length ? `"${text[index]}"` : 'the end'
    throw new JsonSyntaxError(`Expected ${what} but found ${found}`, index)
  }
  const skip = (): void => {
    while (index < text.length && ' \t\n\r'.includes(text[index])) index += 1
  }
  const string = (): void => {
    if (text[index] !== '"') fail('a string')
    index += 1
    while (index < text.length && text[index] !== '"') {
      if (text[index] === '\\') {
        index += 1
        if (text[index] === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(index + 1, index + 5))) fail('a \\u escape')
          index += 5
          continue
        }
        if (!'"\\/bfnrt'.includes(text[index] ?? 'x')) fail('an escape')
      } else if (text.charCodeAt(index) < 0x20) fail('a closing quote')
      index += 1
    }
    if (text[index] !== '"') fail('a closing quote')
    index += 1
  }
  const value = (): void => {
    skip()
    const char = text[index]
    if (char === '{') {
      index += 1
      skip()
      if (text[index] === '}') {
        index += 1
        return
      }
      for (;;) {
        skip()
        string()
        skip()
        if (text[index] !== ':') fail('":"')
        index += 1
        value()
        skip()
        if (text[index] === ',') {
          index += 1
          continue
        }
        if (text[index] === '}') {
          index += 1
          return
        }
        fail('"," or "}"')
      }
    }
    if (char === '[') {
      index += 1
      skip()
      if (text[index] === ']') {
        index += 1
        return
      }
      for (;;) {
        value()
        skip()
        if (text[index] === ',') {
          index += 1
          continue
        }
        if (text[index] === ']') {
          index += 1
          return
        }
        fail('"," or "]"')
      }
    }
    if (char === '"') return string()
    const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(index))
    if (number) {
      index += number[0].length
      return
    }
    for (const word of ['true', 'false', 'null']) {
      if (text.startsWith(word, index)) {
        index += word.length
        return
      }
    }
    fail('a value')
  }
  value()
  skip()
  if (index < text.length) fail('the end')
}

/** Where strict JSON parsing stops in `text`, as a 0-based offset, or null when it is valid. */
export function jsonErrorAt(text: string): { offset: number; message: string } | null {
  if (!text.trim()) return null
  try {
    validateJson(text)
    return null
  } catch (cause) {
    if (cause instanceof JsonSyntaxError) return { offset: cause.offset, message: cause.message }
    throw cause
  }
}

type RawJson = { rawJSON: string }

// Source-text access for JSON.parse; engines without it leave these undefined.
const rawApi = JSON as unknown as {
  rawJSON?: (text: string) => unknown
  isRawJSON?: (value: unknown) => boolean
}

/** A number that {@link parseJsonExact} kept as its source text. */
export function isRawJson(value: unknown): value is RawJson {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof rawApi.isRawJSON === 'function' &&
    rawApi.isRawJSON(value)
  )
}

/** True when `text` holds a number, outside its strings, that `JSON.parse` would change. */
function hasInexactNumber(text: string): boolean {
  const length = text.length
  let index = 0
  while (index < length) {
    const code = text.charCodeAt(index)
    if (code === 34) {
      index += 1
      while (index < length) {
        const inner = text.charCodeAt(index)
        if (inner === 34) break
        index += inner === 92 ? 2 : 1
      }
      index += 1
    } else if (code === 45 || (code >= 48 && code <= 57)) {
      const start = index
      let exponent = false
      index += 1
      while (index < length) {
        const inner = text.charCodeAt(index)
        if (inner === 101 || inner === 69) exponent = true
        else if (!((inner >= 48 && inner <= 57) || inner === 46 || inner === 43 || inner === 45)) {
          break
        }
        index += 1
      }
      const risky = exponent || index - start > 15 || (code === 45 && text[start + 1] === '0')
      if (risky && !numberReadsExactly(text.slice(start, index))) return true
    } else {
      index += 1
    }
  }
  return false
}

export type ExactJson = {
  value: unknown
  /** True when some numbers are held as source text (see {@link isRawJson}). */
  raw: boolean
}

/**
 * `JSON.parse`, except that numbers a double cannot hold (integers past 2^53, long decimals,
 * `-0`) come back as `JSON.rawJSON` objects, which keep their digits and write them back out.
 * Engines without source-text access get a plain parse.
 */
export function parseJsonExact(text: string): ExactJson {
  const wrap = rawApi.rawJSON
  if (typeof wrap !== 'function' || !hasInexactNumber(text)) {
    return { value: JSON.parse(text), raw: false }
  }
  let raw = false
  const reviver = (_key: string, value: unknown, context?: { source?: unknown }): unknown => {
    if (typeof value !== 'number' || typeof context?.source !== 'string') return value
    if (numberReadsExactly(context.source)) return value
    raw = true
    return wrap(context.source)
  }
  const value: unknown = JSON.parse(text, reviver as (key: string, value: unknown) => unknown)
  return { value, raw }
}

/** A copy of a {@link parseJsonExact} value with each kept number as a string of its digits. */
export function rawNumbersAsText(value: unknown): unknown {
  if (isRawJson(value)) return value.rawJSON
  if (Array.isArray(value)) return value.map(rawNumbersAsText)
  if (typeof value !== 'object' || value === null) return value
  const copy: Record<string, unknown> = {}
  for (const [key, inner] of Object.entries(value)) put(copy, key, rawNumbersAsText(inner))
  return copy
}

export type JsonPathSegment = string | number

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

/** `path` with one more step: `.name`, `[3]`, or `["first name"]` for a key that is no identifier. */
export function appendPath(path: string, segment: JsonPathSegment): string {
  if (typeof segment === 'number') return `${path}[${segment}]`
  if (IDENTIFIER.test(segment)) return path ? `${path}.${segment}` : segment
  return `${path}[${JSON.stringify(segment)}]`
}

/** A JS accessor without its root, e.g. `items[3].address.city`. Empty for the root itself. */
export function accessorPath(segments: readonly JsonPathSegment[]): string {
  let path = ''
  for (const segment of segments) path = appendPath(path, segment)
  return path
}

export type JsonCursor = {
  /** Keys and indexes from the root to the value the offset is in. */
  segments: JsonPathSegment[]
  /**
   * The string literal the offset is inside: `from` is its opening quote, `to` its closing
   * quote, or where the line ends when it has none.
   */
  string: { from: number; to: number } | null
}

type CursorFrame = {
  array: boolean
  /** Lists: commas seen, and whether an item has started since the last one. */
  index: number
  filled: boolean
  /** Objects: the quotes of the key whose value is open, or -1. */
  keyFrom: number
  keyTo: number
}

function keyText(text: string, from: number, to: number): string {
  if (text[to] === '"') {
    try {
      const value: unknown = JSON.parse(text.slice(from, to + 1))
      if (typeof value === 'string') return value
    } catch {
      // A key with a bad escape still names the place.
    }
  }
  return text.slice(from + 1, to)
}

/**
 * Where an offset sits in JSON text. It reads only up to the offset (and to the end of a key or
 * string the offset is in), so it works while the text after the cursor is still being typed.
 */
export function jsonCursorAt(text: string, offset: number): JsonCursor {
  const length = text.length
  const end = Math.max(0, Math.min(offset, length))
  const stack: CursorFrame[] = []
  let string: JsonCursor['string'] = null
  let index = 0

  // Reads the string that opens at `index`; true when the offset is inside it.
  const readString = (): boolean => {
    const from = index
    index += 1
    while (index < length) {
      const inner = text.charCodeAt(index)
      if (inner === 34 || inner === 10) break
      index += inner === 92 ? 2 : 1
    }
    const to = Math.min(index, length)
    const top = stack[stack.length - 1]
    if (top && !top.array && top.keyFrom < 0) {
      top.keyFrom = from
      top.keyTo = to
    } else if (top?.array) {
      top.filled = true
    }
    if (end > from && end <= to) {
      string = { from, to }
      return true
    }
    index = text.charCodeAt(to) === 34 ? to + 1 : to
    return false
  }

  while (index < end) {
    const code = text.charCodeAt(index)
    if (code === 34) {
      if (readString()) break
      continue
    }
    const top = stack[stack.length - 1]
    if (code === 123 || code === 91) {
      if (top?.array) top.filled = true
      stack.push({ array: code === 91, index: 0, filled: false, keyFrom: -1, keyTo: -1 })
    } else if (code === 125 || code === 93) {
      stack.pop()
    } else if (code === 44) {
      if (top?.array) {
        top.index += 1
        top.filled = false
      } else if (top) {
        top.keyFrom = -1
      }
    } else if (code > 32 && code !== 58 && top?.array) {
      top.filled = true
    }
    index += 1
  }

  // A cursor touching the start of a key or an item belongs to it.
  if (!string && index === end && end < length) {
    const code = text.charCodeAt(end)
    const top = stack[stack.length - 1]
    if (code === 34) readString()
    else if (code > 32 && code !== 44 && code !== 58 && code !== 93 && code !== 125 && top?.array) {
      top.filled = true
    }
  }

  const segments: JsonPathSegment[] = []
  for (const frame of stack) {
    if (frame.array) {
      if (frame.filled) segments.push(frame.index)
    } else if (frame.keyFrom >= 0) {
      segments.push(keyText(text, frame.keyFrom, frame.keyTo))
    }
  }
  return { segments, string }
}

/** The JS accessor of the value at an offset (see {@link accessorPath}); empty at the root. */
export function jsonPathAt(text: string, offset: number): string {
  return accessorPath(jsonCursorAt(text, offset).segments)
}

/** The 1-based line and column of an offset. */
export function lineColumnAt(text: string, offset: number): { line: number; column: number } {
  const end = Math.max(0, Math.min(offset, text.length))
  let line = 1
  let start = 0
  for (let at = text.indexOf('\n'); at >= 0 && at < end; at = text.indexOf('\n', at + 1)) {
    line += 1
    start = at + 1
  }
  return { line, column: end - start + 1 }
}

/** The inside of a JSON string literal that stands for `raw`. */
export function escapeJsonText(raw: string): string {
  return JSON.stringify(raw).slice(1, -1)
}

const ESCAPES: Record<string, string> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t'
}

/**
 * The text a JSON string body stands for. Bare quotes and line breaks stay as they are, so a
 * half-escaped paste still reads; an escape JSON does not have throws.
 */
export function unescapeJsonText(escaped: string): string {
  let out = ''
  for (let index = 0; index < escaped.length; index += 1) {
    const char = escaped[index]
    if (char !== '\\') {
      out += char
      continue
    }
    index += 1
    const next = escaped[index]
    if (next === undefined) throw new Error('The text ends with a lone backslash.')
    if (next === 'u') {
      const hex = escaped.slice(index + 1, index + 5)
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error(`"\\u${hex}" is not a JSON escape.`)
      out += String.fromCharCode(parseInt(hex, 16))
      index += 4
      continue
    }
    if (!Object.prototype.hasOwnProperty.call(ESCAPES, next)) {
      throw new Error(`"\\${next}" is not a JSON escape.`)
    }
    out += ESCAPES[next]
  }
  return out
}

/** The whole text after an edit, and where the replaced part now sits. */
export type TextEdit = { text: string; from: number; to: number }

function splice(text: string, from: number, to: number, insert: string): TextEdit {
  return { text: text.slice(0, from) + insert + text.slice(to), from, to: from + insert.length }
}

/** True when `from`..`to` is (part of) the body of one string literal. */
function insideString(text: string, from: number, to: number): boolean {
  // Exactly what sits between two quotes counts even when quotes inside it broke the string.
  if (from > 0 && text[from - 1] === '"' && text[to] === '"') return true
  const at = jsonCursorAt(text, from).string
  return at !== null && to <= at.to
}

/**
 * Escapes the selected text for JSON. Inside a string literal it becomes that string's escaped
 * content; anywhere else it becomes a whole quoted string literal.
 */
export function escapeJsonSelection(text: string, from: number, to: number): TextEdit {
  const selected = text.slice(from, to)
  const insert = insideString(text, from, to) ? escapeJsonText(selected) : JSON.stringify(selected)
  return splice(text, from, to, insert)
}

/**
 * The reverse of {@link escapeJsonSelection}: a whole string literal is replaced by the text it
 * holds, and anything else is read as escaped content. Throws on an escape JSON does not have.
 */
export function unescapeJsonSelection(text: string, from: number, to: number): TextEdit {
  const selected = text.slice(from, to)
  if (!insideString(text, from, to) && selected.length >= 2 && selected.startsWith('"')) {
    try {
      const value: unknown = JSON.parse(selected)
      if (typeof value === 'string') return splice(text, from, to, value)
    } catch {
      // Not one literal: read it as content below.
    }
  }
  return splice(text, from, to, unescapeJsonText(selected))
}
