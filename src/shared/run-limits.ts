import type { RunLog, RunResult, SavedPageType, UnsavedPage } from './api'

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
/** Pages one run may save with `$csv.save` and `$json.save`. */
export const MAX_SAVES = 20
/** Characters one saved page may hold. */
export const MAX_SAVE_CHARS = 2_000_000
/** Characters all the pages of one run may hold together. */
export const MAX_SAVE_TOTAL_CHARS = 8_000_000
/** Characters in a saved page's title, the same limit `pages.create` has. */
export const MAX_SAVE_TITLE = 120
/** Main re-limits a reply at this many times the runner's limits, so it only trims a misbehaving runner. */
export const REPLY_SCALE = 2

/** Why a run that ended in an error wrote none of the pages it saved. */
export const NOT_SAVED_AFTER_ERROR = 'The script failed, so nothing was saved.'

/** A page a script asked to save. Main writes it after the run; it never reaches a window. */
export type RunSave = { type: SavedPageType; title: string; content: string }

/** What a script process answers: the run's result and the pages it asked to save. */
export type RunReply = RunResult & { saves?: RunSave[] }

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

function countText(count: number): string {
  return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

const OWN_EXTENSION: Record<SavedPageType, RegExp> = { csv: /\.csv$/i, json: /\.json$/i }

function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code < 32 || code === 127) return true
  }
  return false
}

/**
 * The title a saved page gets: trimmed, without its own type's extension (`orders.json` saves
 * as `orders`). Throws a readable error for a name that cannot be a title. A slash is refused
 * because a page is always saved next to its script, never by path.
 */
export function saveTitle(type: SavedPageType, name: unknown): string {
  if (typeof name !== 'string') throw new Error('Pass a page name as a string')
  const trimmed = name.trim()
  const title = trimmed.replace(OWN_EXTENSION[type], '').trim() || trimmed
  if (!title) throw new Error('A saved page needs a name')
  if (hasControlCharacter(title)) {
    throw new Error('A page name cannot have line breaks or control characters')
  }
  if (title.includes('/')) {
    throw new Error(
      `"${clip(title, 80)}" has a slash. A page is saved next to its script, by title`
    )
  }
  if (title.length > MAX_SAVE_TITLE) {
    throw new Error(`A page name can be at most ${MAX_SAVE_TITLE} characters`)
  }
  return title
}

function isSavedType(value: unknown): value is SavedPageType {
  return value === 'csv' || value === 'json'
}

/**
 * One page a script asks to save, checked: a CSV or JSON type, a usable title, and text within
 * {@link MAX_SAVE_CHARS} (times `scale`). Throws a readable error otherwise.
 */
export function checkSave(raw: unknown, scale = 1): RunSave {
  const input = isRecord(raw) ? raw : {}
  if (!isSavedType(input.type)) throw new Error('Only CSV and JSON pages can be saved')
  const title = saveTitle(input.type, input.title)
  const content = input.content
  if (typeof content !== 'string') throw new Error(`Nothing to save as "${title}"`)
  if (content.length > MAX_SAVE_CHARS * scale) {
    throw new Error(
      `"${title}" is too large to save: ${countText(content.length)} characters, and a page can hold ${countText(MAX_SAVE_CHARS)}`
    )
  }
  return { type: input.type, title, content }
}

/**
 * Collects the pages a run saves, up to {@link MAX_SAVES} pages, {@link MAX_SAVE_CHARS} each and
 * {@link MAX_SAVE_TOTAL_CHARS} in all (sizes times `scale`). A later save of the same title and
 * type replaces the earlier one and keeps its place.
 */
export class SaveSink {
  private readonly pages = new Map<string, RunSave>()
  private chars = 0

  constructor(private readonly scale = 1) {}

  /** Adds a page and returns it as stored. Throws a readable error when it is not allowed. */
  add(raw: unknown): RunSave {
    const save = checkSave(raw, this.scale)
    const { title, content } = save
    const key = `${save.type}\n${title}`
    const before = this.pages.get(key)
    if (!before && this.pages.size >= MAX_SAVES) {
      throw new Error(`A run can save at most ${MAX_SAVES} pages`)
    }
    const total = this.chars - (before?.content.length ?? 0) + content.length
    if (total > MAX_SAVE_TOTAL_CHARS * this.scale) {
      throw new Error(
        `A run can save at most ${countText(MAX_SAVE_TOTAL_CHARS)} characters across its pages`
      )
    }
    this.chars = total
    this.pages.set(key, save)
    return save
  }

  get saves(): RunSave[] {
    return [...this.pages.values()]
  }
}

/**
 * The saves in a reply, rebuilt one by one within the limits. A save that does not fit is listed
 * in `unsaved` with the reason instead.
 */
function limitSaves(
  input: Record<string, unknown>,
  scale: number
): Pick<RunReply, 'saves' | 'unsaved'> {
  const unsaved: UnsavedPage[] = []
  const note = (title: unknown, type: unknown, reason: unknown): void => {
    if (!isSavedType(type) || unsaved.length >= MAX_SAVES * 2) return
    unsaved.push({
      title: asText(title, MAX_SAVE_TITLE * scale),
      type,
      reason: asText(reason, MAX_TEXT * scale)
    })
  }
  if (Array.isArray(input.unsaved)) {
    for (const raw of input.unsaved) {
      if (isRecord(raw)) note(raw.title, raw.type, raw.reason)
    }
  }
  const sink = new SaveSink(scale)
  if (Array.isArray(input.saves)) {
    for (const raw of input.saves.slice(0, MAX_SAVES * 4)) {
      try {
        sink.add(raw)
      } catch (cause) {
        if (isRecord(raw)) note(raw.title, raw.type, cause instanceof Error ? cause.message : '')
      }
    }
  }
  return {
    ...(sink.saves.length > 0 ? { saves: sink.saves } : {}),
    ...(unsaved.length > 0 ? { unsaved } : {})
  }
}

/** The result fields of a run (everything but the logs) within the output limits. */
export function limitOutcome(raw: unknown, scale = 1): Omit<RunResult, 'logs'> {
  return new Limiter(scale).outcome(raw)
}

/**
 * Rebuilds a run result field by field within the output limits. Fields of the wrong type are
 * dropped, so this is safe to call on anything a script process sends back. `saved` is main's to
 * write, so it is never taken from the reply.
 */
export function limitRunResult(raw: unknown, scale = 1): RunReply {
  const input = isRecord(raw) ? raw : {}
  const sink = new LogSink(scale)
  if (Array.isArray(input.logs)) {
    for (const log of input.logs) if (!sink.push(log)) break
  }
  return { logs: sink.logs, ...limitOutcome(input, scale), ...limitSaves(input, scale) }
}
