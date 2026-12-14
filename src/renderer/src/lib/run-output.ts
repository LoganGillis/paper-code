import type { RunLog } from '@shared/api'

export const MAX_LOG_LINES = 1000
export const MAX_TABLE_ROWS = 500
export const MAX_OBJECT_CHARS = 100_000

export type ShownTable = { rows: string[][]; hidden: number }

export type ShownLog =
  | { kind: 'text'; level: RunLog['level']; text: string }
  | { kind: 'table'; level: RunLog['level']; table: ShownTable }
  | { kind: 'object'; level: RunLog['level']; text: string }

/** A page the run saved; `id` is empty for one that was not saved. */
export type ShownSave = {
  id: string
  spaceId: string
  title: string
  type: 'csv' | 'json'
  note: string
  failed: boolean
}

export type ShownRun = {
  saves: ShownSave[]
  logs: ShownLog[]
  hiddenLogs: number
  result: string
  table: ShownTable | null
  object: string | null
  error: string
}

const LEVELS = new Set<RunLog['level']>(['log', 'info', 'warn', 'error'])

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

/** Any value as display text; output can come from a stored or forged run, so nothing is trusted. */
export function outputText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value)
  }
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return '[unprintable value]'
  }
}

/** Pretty JSON for the object view, cut short when huge. */
export function objectText(value: unknown): string {
  let text: string
  try {
    text = JSON.stringify(value, null, 2) ?? outputText(value)
  } catch {
    text = outputText(value)
  }
  if (text.length <= MAX_OBJECT_CHARS) return text
  return `${text.slice(0, MAX_OBJECT_CHARS)}\n… ${(text.length - MAX_OBJECT_CHARS).toLocaleString()} more characters`
}

/** The header and the first `MAX_TABLE_ROWS` rows as strings, or null when `value` is no table. */
export function shownTable(value: unknown): ShownTable | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const rows = value
    .slice(0, MAX_TABLE_ROWS + 1)
    .map((row) => (Array.isArray(row) ? row.map(outputText) : [outputText(row)]))
  return { rows, hidden: Math.max(0, value.length - 1 - MAX_TABLE_ROWS) }
}

function shownLog(value: unknown): ShownLog {
  const line = record(value)
  const level = LEVELS.has(line.level as RunLog['level']) ? (line.level as RunLog['level']) : 'log'
  if (line.kind === 'table') {
    const table = shownTable(line.table)
    if (table) return { kind: 'table', level, table }
  }
  if (line.kind === 'object' && line.object !== undefined) {
    return { kind: 'object', level, text: objectText(line.object) }
  }
  return { kind: 'text', level, text: outputText(line.message) }
}

const MAX_SAVE_CHIPS = 40

function shownSaves(saved: unknown, unsaved: unknown): ShownSave[] {
  const out: ShownSave[] = []
  const type = (value: unknown): 'csv' | 'json' => (value === 'json' ? 'json' : 'csv')
  for (const raw of Array.isArray(saved) ? saved.slice(0, MAX_SAVE_CHIPS) : []) {
    const item = record(raw)
    if (typeof item.id !== 'string' || typeof item.spaceId !== 'string') continue
    out.push({
      id: item.id,
      spaceId: item.spaceId,
      title: outputText(item.title).slice(0, 120),
      type: type(item.type),
      note: item.action === 'replaced' ? 'Updated' : 'Created',
      failed: false
    })
  }
  for (const raw of Array.isArray(unsaved) ? unsaved.slice(0, MAX_SAVE_CHIPS) : []) {
    const item = record(raw)
    out.push({
      id: '',
      spaceId: '',
      title: outputText(item.title).slice(0, 120),
      type: type(item.type),
      note: outputText(item.reason).slice(0, 400) || 'Not saved',
      failed: true
    })
  }
  return out
}

/** What the output panel shows for a run, capped so a huge run cannot freeze the window. */
export function shownRun(run: unknown): ShownRun {
  const value = record(run)
  const logs = Array.isArray(value.logs) ? value.logs : []
  const kind = value.resultKind
  return {
    saves: shownSaves(value.saved, value.unsaved),
    logs: logs.slice(0, MAX_LOG_LINES).map(shownLog),
    hiddenLogs: Math.max(0, logs.length - MAX_LOG_LINES),
    result: kind === 'table' || kind === 'object' ? '' : outputText(value.result),
    table: kind === 'table' ? shownTable(value.resultTable) : null,
    object:
      kind === 'object' && value.resultObject !== undefined ? objectText(value.resultObject) : null,
    error: outputText(value.error)
  }
}

export function isEmptyRun(run: unknown): boolean {
  const shown = shownRun(run)
  return (
    shown.saves.length === 0 &&
    shown.logs.length === 0 &&
    !shown.result &&
    !shown.table &&
    shown.object === null &&
    !shown.error
  )
}
