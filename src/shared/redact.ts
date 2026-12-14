import type { RunResult } from './api'
import { jsonErrorAt } from './json-text'
import type { RunSave } from './run-limits'

/**
 * Secrets shorter than this are left alone so they don't mask ordinary text. Redaction matches the
 * exact value only: a transformed secret (base64, reversed, sliced, hashed) cannot be redacted.
 */
export const MIN_REDACT_LENGTH = 3

type Mask = { value: string; label: string }

const json = (text: string): string => JSON.stringify(text).slice(1, -1)

/** How the runner's `inspect` escapes a string inside the given quote mark. */
function quoted(mark: "'" | '"'): (text: string) => string {
  return (text) =>
    text
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t')
      .split(mark)
      .join(`\\${mark}`)
}

/** How a CSV cell writes a quote, so a secret saved into a CSV page is still found. */
const csv = (text: string): string => text.split('"').join('""')

const ESCAPES = [json, quoted("'"), quoted('"'), csv]

/** The value as written, plus how JSON, `console.log`, and CSV escape it, once or twice. */
function forms(value: string): string[] {
  const once = ESCAPES.map((escape) => escape(value))
  const twice = once.flatMap((text) => ESCAPES.map((escape) => escape(text)))
  return [...new Set([value, ...once, ...twice])]
}

function masks(secrets: Record<string, string>): Mask[] {
  return Object.entries(secrets)
    .filter(([, value]) => typeof value === 'string' && value.length >= MIN_REDACT_LENGTH)
    .flatMap(([name, value]) =>
      forms(value).map((form) => ({ value: form, label: `$secret(${name})` }))
    )
    .sort((a, b) => b.value.length - a.value.length)
}

function maskText(text: string, list: Mask[]): string {
  let out = text
  for (const mask of list) {
    if (out.includes(mask.value)) out = out.split(mask.value).join(mask.label)
  }
  return out
}

function walk(value: unknown, list: Mask[], seen: WeakMap<object, unknown>): unknown {
  if (typeof value === 'string') return maskText(value, list)
  if (value === null || typeof value !== 'object') return value
  if (seen.has(value)) return seen.get(value)
  if (Array.isArray(value)) {
    const out: unknown[] = []
    seen.set(value, out)
    for (const item of value) out.push(walk(item, list, seen))
    return out
  }
  const out: Record<string, unknown> = {}
  seen.set(value, out)
  for (const [key, item] of Object.entries(value)) {
    out[maskText(key, list)] = walk(item, list, seen)
  }
  return out
}

/** Returns a function that masks the given secrets, for redacting many values. */
export function secretRedactor(secrets: Record<string, string>): <T>(value: T) => T {
  const list = masks(secrets)
  return <T>(value: T): T => (list.length === 0 ? value : (walk(value, list, new WeakMap()) as T))
}

/**
 * Replaces every secret value found in strings (and object keys) with `$secret(NAME)`, including
 * the escaped forms JSON and `console.log` produce. Values shorter than {@link MIN_REDACT_LENGTH}
 * are skipped.
 */
export function redactSecrets<T>(value: T, secrets: Record<string, string>): T {
  return secretRedactor(secrets)(value)
}

/** Masks secret values in a run's logs, result, and error before it is stored or shown. */
export function redactRunResult(result: RunResult, secrets: Record<string, string>): RunResult {
  return redactSecrets(result, secrets)
}

type Redactor = <T>(value: T) => T

/** Parsed JSON with every secret masked; a number or keyword that holds one becomes text. */
function maskJsonValue(value: unknown, redact: Redactor): unknown {
  if (Array.isArray(value)) return value.map((item) => maskJsonValue(item, redact))
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      Object.defineProperty(out, redact(key), {
        configurable: true,
        enumerable: true,
        writable: true,
        value: maskJsonValue(item, redact)
      })
    }
    return out
  }
  const text = typeof value === 'string' ? value : String(value)
  const masked = redact(text)
  return masked === text ? value : masked
}

/**
 * Masks secrets in a page a script saves, title and content. A JSON page stays valid JSON: when
 * masking the text would break it (a secret inside a number), the values are masked instead.
 */
export function redactSave(save: RunSave, redact: Redactor): RunSave {
  const title = redact(save.title)
  let content = redact(save.content)
  if (save.type === 'json' && content !== save.content && jsonErrorAt(content) !== null) {
    try {
      const value = maskJsonValue(JSON.parse(save.content), redact)
      content = redact(`${JSON.stringify(value, null, 2)}\n`)
    } catch {
      // The content was not JSON to begin with; the masked text stands.
    }
    if (jsonErrorAt(content) !== null) content = `${JSON.stringify(content)}\n`
  }
  return title === save.title && content === save.content ? save : { ...save, title, content }
}
