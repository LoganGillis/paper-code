import type { RunLog, RunResult } from './api'

/** Log lines kept per run, not counting the truncation note. */
export const MAX_LOGS = 2000
/** Characters of output (messages, table cells, object text) kept across all log lines. */
export const MAX_OUTPUT_CHARS = 1_000_000
/** Characters kept per log message, error, and string inside an output tree. */
export const MAX_TEXT = 10_000
export const MAX_CELL = 1000
/** Characters kept for the result text. */
export const MAX_RESULT_TEXT = 100_000
/** Characters kept for one table or output tree. */
export const MAX_TREE_CHARS = 1_000_000
export const MAX_TABLE_ROWS = 1000
export const MAX_TABLE_COLUMNS = 200
/** Entries shown per array or object in an output tree. */
export const MAX_OBJECT_BREADTH = 1000
/** Values in one output tree. */
export const MAX_OBJECT_ITEMS = 10_000
export const MAX_OBJECT_DEPTH = 24
export const OUTPUT_TRUNCATED = 'Output truncated'

const LEVELS = new Set<string>(['log', 'info', 'warn', 'error'])
const KINDS = new Set<string>(['text', 'table', 'object'])

type Budget = { chars: number; items: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === '[object Object]'
}

const MORE_CHARACTERS = /… (\d+) more characters$/

/** Shortens text to at most `max` characters, saying how much was cut. Idempotent. */
export function clip(text: string, max = MAX_TEXT): string {
  if (text.length <= max) return text
  // Keep the count from an earlier cut accurate.
  const earlier = MORE_CHARACTERS.exec(text)
  const body = earlier ? text.slice(0, earlier.index) : text
  const before = earlier ? Number(earlier[1]) : 0
  const note = (cut: number): string => `… ${cut} more characters`
  const keep = Math.max(0, max - note(body.length + before).length)
  return body.slice(0, keep) + note(body.length - keep + before)
}

function asText(value: unknown, max: number): string {
  if (typeof value === 'string') return clip(value, max)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

/**
 * Applies the limits times `scale`. The script process uses 1; main uses a larger scale so it
 * never trims output the script process already limited, yet still bounds a misbehaving one.
 */
class Limiter {
  constructor(private readonly scale: number) {}

  private n(value: number): number {
    return value * this.scale
  }

  table(raw: unknown[]): string[][] {
    const rows: string[][] = []
    let chars = this.n(MAX_TREE_CHARS)
    // A header, the rows, and room for one "more rows" line.
    const limit = this.n(MAX_TABLE_ROWS) + 2
    const shown = raw.length <= limit ? raw.length : limit - 1
    let index = 0
    for (; index < shown; index++) {
      const source: unknown = raw[index]
      const cells = Array.isArray(source) ? source.slice(0, this.n(MAX_TABLE_COLUMNS)) : []
      const row = cells.map((cell) => asText(cell, this.n(MAX_CELL)))
      chars -= row.reduce((sum, cell) => sum + cell.length + 1, 1)
      if (chars < 0) break
      rows.push(row)
    }
    if (index < raw.length) rows.push([`… ${raw.length - index} more rows`])
    return rows
  }

  tree(value: unknown, maxChars: number): unknown {
    return this.walk(value, 0, { chars: maxChars, items: this.n(MAX_OBJECT_ITEMS) })
  }

  private walk(value: unknown, depth: number, budget: Budget): unknown {
    budget.items -= 1
    if (value === null || value === undefined) return null
    if (typeof value === 'string') {
      const text = clip(value, Math.max(1, Math.min(this.n(MAX_TEXT), budget.chars)))
      budget.chars -= text.length + 2
      return text
    }
    if (typeof value === 'number') {
      budget.chars -= 8
      return Number.isFinite(value) ? value : String(value)
    }
    if (typeof value === 'boolean') {
      budget.chars -= 5
      return value
    }
    if (typeof value !== 'object') return null
    if (depth >= this.n(MAX_OBJECT_DEPTH)) return Array.isArray(value) ? '[Array]' : '[Object]'
    const fits = (): boolean => budget.items > 0 && budget.chars > 0
    const breadth = this.n(MAX_OBJECT_BREADTH)
    if (Array.isArray(value)) {
      const out: unknown[] = []
      let index = 0
      for (; index < value.length && index < breadth && fits(); index++) {
        out.push(this.walk(value[index], depth + 1, budget))
      }
      if (index < value.length) out.push(`… ${value.length - index} more items`)
      return out
    }
    if (!isRecord(value)) return '[Object]'
    const out: Record<string, unknown> = {}
    const keys = Object.keys(value)
    let index = 0
    for (; index < keys.length && index < breadth && fits(); index++) {
      const key = clip(keys[index], this.n(MAX_CELL))
      budget.chars -= key.length + 4
      out[key] = this.walk(value[keys[index]], depth + 1, budget)
    }
    if (index < keys.length) out['…'] = `${keys.length - index} more keys`
    return out
  }

  log(raw: unknown, maxChars: number): RunLog {
    const input = isRecord(raw) ? raw : {}
    const level = LEVELS.has(input.level as string) ? (input.level as RunLog['level']) : 'log'
    const log: RunLog = { level, message: asText(input.message, this.n(MAX_TEXT)) }
    if (KINDS.has(input.kind as string)) log.kind = input.kind as RunLog['kind']
    if (log.kind === 'table' && Array.isArray(input.table)) log.table = this.table(input.table)
    if (log.kind === 'object' && input.object !== undefined) {
      log.object = this.tree(input.object, Math.min(maxChars, this.n(MAX_TREE_CHARS)))
    }
    return log
  }

  outcome(raw: unknown): Omit<RunResult, 'logs'> {
    const input = isRecord(raw) ? raw : {}
    const out: Omit<RunResult, 'logs'> = {}
    if (typeof input.result === 'string') out.result = clip(input.result, this.n(MAX_RESULT_TEXT))
    if (KINDS.has(input.resultKind as string)) {
      out.resultKind = input.resultKind as RunResult['resultKind']
    }
    if (out.resultKind === 'table' && Array.isArray(input.resultTable)) {
      out.resultTable = this.table(input.resultTable)
    }
    if (out.resultKind === 'object' && input.resultObject !== undefined) {
      out.resultObject = this.tree(input.resultObject, this.n(MAX_TREE_CHARS))
    }
    if (typeof input.error === 'string') out.error = clip(input.error, this.n(MAX_TEXT))
    return out
  }
}

function sizeOf(log: RunLog): number {
  let size = log.message.length + 16
  for (const row of log.table ?? []) for (const cell of row) size += cell.length + 1
  if (log.object !== undefined) size += JSON.stringify(log.object).length
  return size
}

function isNote(raw: unknown): boolean {
  return isRecord(raw) && raw.level === 'warn' && raw.message === OUTPUT_TRUNCATED && !raw.kind
}

/**
 * Collects log lines up to {@link MAX_LOGS} lines and {@link MAX_OUTPUT_CHARS} characters, then
 * adds one {@link OUTPUT_TRUNCATED} line and drops the rest.
 */
export class LogSink {
  readonly logs: RunLog[] = []
  private readonly limiter: Limiter
  private chars = 0
  private full = false

  constructor(private readonly scale = 1) {
    this.limiter = new Limiter(scale)
  }

  /** Adds a line. Returns false once the output is full, so the caller can stop sending. */
  push(raw: unknown): boolean {
    if (this.full) return false
    if (isNote(raw) || this.logs.length >= MAX_LOGS * this.scale) return this.close()
    const room = MAX_OUTPUT_CHARS * this.scale - this.chars
    const log = this.limiter.log(raw, room)
    const size = sizeOf(log)
    if (size > room) return this.close()
    this.chars += size
    this.logs.push(log)
    return true
  }

  private close(): false {
    this.full = true
    this.logs.push({ level: 'warn', message: OUTPUT_TRUNCATED })
    return false
  }
}

/** The result fields of a run (everything but the logs) within the output limits. */
export function limitOutcome(raw: unknown, scale = 1): Omit<RunResult, 'logs'> {
  return new Limiter(scale).outcome(raw)
}

/**
 * Rebuilds a run result field by field within the output limits. Fields of the wrong type are
 * dropped, so this is safe to call on anything a script process sends back.
 */
export function limitRunResult(raw: unknown, scale = 1): RunResult {
  const input = isRecord(raw) ? raw : {}
  const sink = new LogSink(scale)
  if (Array.isArray(input.logs)) {
    for (const log of input.logs) if (!sink.push(log)) break
  }
  return { logs: sink.logs, ...limitOutcome(input, scale) }
}
