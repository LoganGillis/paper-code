import type { PageType, RunLog, RunResult } from '@shared/api'
import { serializeCsv } from '@shared/csv'
import { displayTitle } from '@shared/titles'
import { PAGE_TITLE_MAX } from '@/lib/pages'
import { outputText } from '@/lib/run-output'

export type Level = 'all' | 'logs' | 'warnings' | 'errors'
export type LevelCounts = Record<Level, number>

/** The level filter's choices; `none` is what the panel says when the choice hides everything. */
export const LEVELS: ReadonlyArray<{ id: Level; label: string; none: string }> = [
  { id: 'all', label: 'All', none: 'Nothing to show.' },
  { id: 'logs', label: 'Logs', none: 'No logs in this run.' },
  { id: 'warnings', label: 'Warnings', none: 'No warnings in this run.' },
  { id: 'errors', label: 'Errors', none: 'No errors in this run.' }
]

type Value =
  | { kind: 'table'; grid: string[][] }
  | { kind: 'object'; value: unknown }
  | { kind: 'text'; text: string }

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function logsOf(run: unknown): unknown[] {
  const logs = record(run).logs
  return Array.isArray(logs) ? logs : []
}

function levelOf(log: unknown): Exclude<Level, 'all'> {
  const level = record(log).level
  return level === 'warn' ? 'warnings' : level === 'error' ? 'errors' : 'logs'
}

function gridOf(value: unknown): string[][] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  return value.map((row) => (Array.isArray(row) ? row.map(outputText) : [outputText(row)]))
}

/** What a console line shows: its table, its object, or its message. */
function logValue(log: unknown): Value {
  const line = record(log)
  const grid = line.kind === 'table' ? gridOf(line.table) : null
  if (grid) return { kind: 'table', grid }
  if (line.kind === 'object' && line.object !== undefined) {
    return { kind: 'object', value: line.object }
  }
  return { kind: 'text', text: outputText(line.message) }
}

/** The value a run returned, or null when it returned nothing to show. */
function resultValue(run: unknown): Value | null {
  const value = record(run)
  if (value.resultKind === 'table') {
    const grid = gridOf(value.resultTable)
    return grid ? { kind: 'table', grid } : null
  }
  if (value.resultKind === 'object') {
    return value.resultObject === undefined ? null : { kind: 'object', value: value.resultObject }
  }
  const text = outputText(value.result)
  return text ? { kind: 'text', text } : null
}

/**
 * How many entries each filter shows. A returned value counts as a log and a thrown error as an
 * error, so `all` is the sum of the other three.
 */
export function levelCounts(run: unknown): LevelCounts {
  const counts: LevelCounts = { all: 0, logs: 0, warnings: 0, errors: 0 }
  for (const log of logsOf(run)) counts[levelOf(log)] += 1
  if (resultValue(run)) counts.logs += 1
  if (outputText(record(run).error)) counts.errors += 1
  counts.all = counts.logs + counts.warnings + counts.errors
  return counts
}

/** The part of a run a filter shows. `all` returns the run itself. */
export function filterRun(run: RunResult, level: Level): RunResult {
  if (level === 'all') return run
  const logs = logsOf(run).filter((log) => levelOf(log) === level) as RunLog[]
  if (level === 'logs') {
    const next: RunResult = { ...run, logs }
    delete next.error
    return next
  }
  if (level === 'errors' && run.error !== undefined) return { logs, error: run.error }
  return { logs }
}

function jsonText(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? outputText(value)
  } catch {
    return outputText(value)
  }
}

/** How tables are written as text: tab-separated pastes into a sheet, padded reads in a page. */
export type TableText = 'tabs' | 'padded'

function gridText(grid: string[][], tables: TableText): string {
  const rows = grid.map((row) => row.map((cell) => cell.replace(/[\t\r\n]+/g, ' ')))
  if (tables === 'tabs') return rows.map((row) => row.join('\t')).join('\n')
  const widths: number[] = []
  for (const row of rows) {
    row.forEach((cell, column) => {
      widths[column] = Math.max(widths[column] ?? 0, cell.length)
    })
  }
  return rows
    .map((row) =>
      row
        .map((cell, column) => cell.padEnd(widths[column]))
        .join('  ')
        .trimEnd()
    )
    .join('\n')
}

function valueText(value: Value, tables: TableText): string {
  if (value.kind === 'table') return gridText(value.grid, tables)
  return value.kind === 'object' ? jsonText(value.value) : value.text
}

/** Everything a run printed, as plain text: each line, then the result, then the error. */
export function runText(run: unknown, tables: TableText = 'tabs'): string {
  const parts = logsOf(run).map((log) => valueText(logValue(log), tables))
  const result = resultValue(run)
  if (result) parts.push(valueText(result, tables))
  const error = outputText(record(run).error)
  if (error) parts.push(error)
  return parts.join('\n')
}

/** `42 ms`, `1.25 s`, `12.3 s`, `1 min 5 s`. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return ''
  if (ms < 1) return '<1 ms'
  if (Math.round(ms) < 1000) return `${Math.round(ms)} ms`
  const seconds = ms / 1000
  if (seconds < 9.995) return `${seconds.toFixed(2)} s`
  if (seconds < 59.95) return `${seconds.toFixed(1)} s`
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)} min ${whole % 60} s`
}

/** A running clock: tenths of a second, so the text keeps its width. */
export function formatElapsed(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)} s`
}

/** True when a scroller is at (or within `slack` of) its end. */
export function atBottom(top: number, viewport: number, content: number, slack = 4): boolean {
  return content - viewport - top <= slack
}

export type SaveKind = 'table' | 'object' | 'text'
export type SaveChoice = { kind: SaveKind; type: PageType; label: string }
export type SavedPage = {
  type: PageType
  title: string
  content: string
  /** Table rows the run itself had already cut and that are not in the page. */
  missing: number
}

const MORE_ROWS = /^… (\d+) more rows$/

/** The last value of a kind the run shows: its result first, else the last logged one. */
function lastValue<K extends Value['kind']>(
  run: unknown,
  kind: K
): Extract<Value, { kind: K }> | null {
  const result = resultValue(run)
  if (result?.kind === kind) return result as Extract<Value, { kind: K }>
  const logs = logsOf(run)
  for (let index = logs.length - 1; index >= 0; index -= 1) {
    const value = logValue(logs[index])
    if (value.kind === kind) return value as Extract<Value, { kind: K }>
  }
  return null
}

/** The table without the runner's "… N more rows" line, and that N. */
function wholeRows(grid: string[][]): { grid: string[][]; missing: number } {
  const last = grid[grid.length - 1]
  const note = grid.length > 2 && last.length === 1 ? MORE_ROWS.exec(last[0]) : null
  return note ? { grid: grid.slice(0, -1), missing: Number(note[1]) } : { grid, missing: 0 }
}

/** What "Save as page" can make from a run: nothing when it printed nothing. */
export function saveChoices(run: unknown): SaveChoice[] {
  const choices: SaveChoice[] = []
  if (lastValue(run, 'table')) {
    choices.push({ kind: 'table', type: 'csv', label: 'Table as a CSV page' })
  }
  if (lastValue(run, 'object')) {
    choices.push({ kind: 'object', type: 'json', label: 'Object as a JSON page' })
  }
  if (runText(run)) {
    choices.push({ kind: 'text', type: 'markdown', label: 'Output as a Markdown page' })
  }
  return choices
}

/** `base`, or `base 2`, `base 3`, … when pages already use it (case-insensitive). */
export function freeTitle(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((title) => title.trim().toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  let n = 2
  while (used.has(`${base} ${n}`.toLowerCase())) n += 1
  return `${base} ${n}`
}

function textDoc(text: string): string {
  return JSON.stringify({
    type: 'doc',
    content: [{ type: 'codeBlock', content: [{ type: 'text', text }] }, { type: 'paragraph' }]
  })
}

/**
 * The page to create for one choice, titled after the script. `taken` holds the titles already
 * used in the space: a second page with the same title would make `$csv("…")` ambiguous.
 */
export function savedPage(
  run: unknown,
  kind: SaveKind,
  script: string,
  taken: Iterable<string>
): SavedPage | null {
  const suffix = kind === 'text' ? 'output' : 'result'
  const name = displayTitle(script).trim() || 'Script'
  const base = `${name.slice(0, PAGE_TITLE_MAX - suffix.length - 8).trim()} ${suffix}`
  const title = freeTitle(base, taken)
  if (kind === 'table') {
    const table = lastValue(run, 'table')
    if (!table) return null
    const { grid, missing } = wholeRows(table.grid)
    return { type: 'csv', title, content: `${serializeCsv(grid)}\n`, missing }
  }
  if (kind === 'object') {
    const object = lastValue(run, 'object')
    if (!object) return null
    return { type: 'json', title, content: `${jsonText(object.value)}\n`, missing: 0 }
  }
  const text = runText(run, 'padded')
  return text ? { type: 'markdown', title, content: textDoc(text), missing: 0 } : null
}
