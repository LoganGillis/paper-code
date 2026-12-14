import type { PageType } from '@shared/api'
import { headerNames, parseCsv } from '@shared/csv'
import { coerceCell } from '@shared/helpers/table'
import {
  BOOLEAN,
  NULL,
  NUMBER,
  UNKNOWN,
  isDateLike,
  merge,
  type Column,
  type ColumnKind,
  type Literal,
  type Shape,
  type TableInfo
} from './shapes'

/** Text past this is not parsed; the header and the rows before it still are. */
export const MAX_PARSE_CHARS = 1_500_000
const MAX_VALUES = 30
const MAX_VALUE_CHARS = 60
const PREVIEW_ROWS = 4
const MAX_DEPTH = 6
const MAX_KEYS = 80
const MAX_ITEMS = 40

export type CsvData = {
  kind: 'csv'
  table: TableInfo
  /** The first rows as text, in column order. */
  preview: string[][]
}
export type JsonData = { kind: 'json'; shape: Shape; error?: string }
export type ModuleData = { kind: 'module'; source: string; typescript: boolean }
export type PageData = CsvData | JsonData | ModuleData | { kind: 'other' }

type Tally = {
  number: number
  boolean: number
  date: number
  text: number
  blank: number
  values: Set<Literal>
  more: boolean
}

function kindOf(tally: Tally): ColumnKind {
  const filled = tally.number + tally.boolean + tally.date + tally.text
  if (filled === 0) return 'empty'
  if (tally.number === filled) return 'number'
  if (tally.boolean === filled) return 'boolean'
  if (tally.date === filled) return 'date'
  if (tally.date + tally.text === filled) return 'string'
  return 'mixed'
}

/** Cuts oversized text at a line end, so the rows kept are whole. */
function bounded(text: string): { text: string; cut: boolean } {
  if (text.length <= MAX_PARSE_CHARS) return { text, cut: false }
  const end = text.lastIndexOf('\n', MAX_PARSE_CHARS)
  return { text: text.slice(0, end > 0 ? end : MAX_PARSE_CHARS), cut: true }
}

/** What a CSV page loads as: the columns `$Table.fromCsv` makes, with what each one holds. */
export function csvData(content: string): CsvData {
  const { text, cut } = bounded(content)
  const grid = parseCsv(text)
  if (grid.length === 0)
    return { kind: 'csv', table: { columns: [], exact: true, rows: 0 }, preview: [] }
  const [header, ...body] = grid
  // A cut can land inside a quoted cell; the row it leaves is not real.
  if (cut && body.length > 0) body.pop()
  const names = headerNames(header)
  const tallies: Tally[] = names.map(() => ({
    number: 0,
    boolean: 0,
    date: 0,
    text: 0,
    blank: 0,
    values: new Set<Literal>(),
    more: false
  }))
  for (const line of body) {
    for (let index = 0; index < names.length; index += 1) {
      const tally = tallies[index]
      const value = coerceCell(line[index] ?? '')
      if (value === '' || value === null) {
        tally.blank += 1
        continue
      }
      if (typeof value === 'number') tally.number += 1
      else if (typeof value === 'boolean') tally.boolean += 1
      else if (isDateLike(String(value))) tally.date += 1
      else tally.text += 1
      const literal = value as Literal
      if (tally.values.has(literal)) continue
      if (tally.values.size >= MAX_VALUES || String(literal).length > MAX_VALUE_CHARS) {
        tally.more = true
      } else {
        tally.values.add(literal)
      }
    }
  }
  const columns: Column[] = names.map((name, index) => {
    const tally = tallies[index]
    const column: Column = { name, kind: kindOf(tally), values: [...tally.values] }
    if (tally.more || cut) column.more = true
    if (tally.blank > 0) column.blanks = true
    return column
  })
  return {
    kind: 'csv',
    table: { columns, exact: true, rows: body.length, ...(cut ? { rowsMore: true } : {}) },
    preview: body.slice(0, PREVIEW_ROWS).map((line) => names.map((_, index) => line[index] ?? ''))
  }
}

function valueShape(value: unknown, depth: number): Shape {
  if (value === null) return NULL
  if (typeof value === 'string') {
    return value.length <= MAX_VALUE_CHARS ? { t: 'string', values: [value] } : { t: 'string' }
  }
  if (typeof value === 'number') return NUMBER
  if (typeof value === 'boolean') return BOOLEAN
  if (typeof value !== 'object') return UNKNOWN
  if (Array.isArray(value)) {
    if (depth >= MAX_DEPTH) return { t: 'array', item: UNKNOWN, length: value.length }
    let item: Shape | null = null
    for (const entry of value.slice(0, MAX_ITEMS)) {
      const next = valueShape(entry, depth + 1)
      item = item === null ? next : merge(item, next)
    }
    return { t: 'array', item: item ?? UNKNOWN, length: value.length }
  }
  const keys = Object.keys(value)
  const props = new Map<string, Shape>()
  if (depth < MAX_DEPTH) {
    for (const key of keys.slice(0, MAX_KEYS)) {
      props.set(key, valueShape((value as Record<string, unknown>)[key], depth + 1))
    }
  }
  return keys.length > props.size ? { t: 'object', props, more: true } : { t: 'object', props }
}

/** The shape of a JSON page's value, or why it has none. */
export function jsonData(content: string): JsonData {
  if (!content.trim()) return { kind: 'json', shape: UNKNOWN, error: 'The page is empty' }
  if (content.length > MAX_PARSE_CHARS) {
    return { kind: 'json', shape: UNKNOWN, error: 'The page is too large to read ahead' }
  }
  try {
    return { kind: 'json', shape: valueShape(JSON.parse(content), 0) }
  } catch {
    return { kind: 'json', shape: UNKNOWN, error: 'The page is not valid JSON' }
  }
}

export function readPageData(type: PageType, content: string): PageData {
  if (type === 'csv') return csvData(content)
  if (type === 'json') return jsonData(content)
  if (type === 'javascript' || type === 'typescript') {
    if (content.length > MAX_PARSE_CHARS / 4) return { kind: 'other' }
    return { kind: 'module', source: content, typescript: type === 'typescript' }
  }
  return { kind: 'other' }
}

type Entry = {
  /** The page version `data` was read from. */
  stamp: string
  content: string | null
  data: PageData | null
  /** The stamp being fetched, if any. */
  loading: string | null
}

export type PageFetch = (id: string) => Promise<{ type: PageType; content: string }>

/**
 * What pages hold, read once per version and off the typing path. `get` never waits: it returns
 * what is known (possibly a version behind) and reads the rest in the background.
 */
export class PageDataStore {
  private entries = new Map<string, Entry>()
  private listeners = new Set<() => void>()
  /** Bumped whenever any page's data changes. */
  version = 0

  constructor(
    private fetch: PageFetch,
    private defer: (task: () => void) => void = (task) => void setTimeout(task, 0)
  ) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private changed(): void {
    this.version += 1
    for (const listener of [...this.listeners]) listener()
  }

  private entry(id: string): Entry {
    let entry = this.entries.get(id)
    if (!entry) {
      entry = { stamp: '', content: null, data: null, loading: null }
      this.entries.set(id, entry)
    }
    return entry
  }

  private read(id: string, type: PageType, content: string, stamp: string): void {
    const entry = this.entry(id)
    entry.stamp = stamp
    entry.loading = null
    if (entry.content === content && entry.data) return
    entry.content = content
    this.defer(() => {
      // A newer version may have arrived while this one waited.
      if (entry.content !== content) return
      let data: PageData
      try {
        data = readPageData(type, content)
      } catch {
        data = { kind: 'other' }
      }
      entry.data = data
      this.changed()
    })
  }

  /** Text this window already holds for a page (an open tab, an unsaved buffer). */
  offer(id: string, type: PageType, content: string, stamp: string): void {
    this.read(id, type, content, stamp)
  }

  /** The data of page `id` at version `stamp`, or null until it has been read. */
  get(id: string, stamp: string): PageData | null {
    const entry = this.entry(id)
    if (entry.stamp !== stamp && entry.loading !== stamp) {
      entry.loading = stamp
      this.fetch(id).then(
        (page) => {
          if (entry.loading === stamp) this.read(id, page.type, page.content, stamp)
        },
        () => {
          if (entry.loading !== stamp) return
          entry.loading = null
          entry.stamp = stamp
          entry.content = null
          entry.data = { kind: 'other' }
          this.changed()
        }
      )
    }
    return entry.data
  }

  /** Like `get`, but waits (briefly) for a page that has not been read yet. */
  load(id: string, stamp: string, timeout = 1500): Promise<PageData | null> {
    const now = this.get(id, stamp)
    if (now) return Promise.resolve(now)
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer)
        stop()
        resolve(this.entry(id).data)
      }
      const stop = this.subscribe(() => {
        if (this.entry(id).data) done()
      })
      const timer = setTimeout(done, timeout)
    })
  }

  forget(id: string): void {
    this.entries.delete(id)
  }
}
