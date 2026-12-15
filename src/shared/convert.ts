import { coerceCell, headerNames, parseCsv, serializeCsv } from './csv'

// Runs in the script sandbox too: no Intl, no Node APIs, and no imports from `./helpers`.

export type DataRow = Record<string, unknown>
export type DataTable = { columns: string[]; rows: DataRow[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Sets a cell; keys like `__proto__` become own properties. */
function put(row: DataRow, key: string, value: unknown): void {
  Object.defineProperty(row, key, { configurable: true, enumerable: true, writable: true, value })
}

/** Dotted keys for a nested object: `{ a: { b: 1 } }` reads as `{ "a.b": 1 }`. Lists stay whole. */
export function flattenRecord(value: Record<string, unknown>, prefix = ''): DataRow {
  const row: DataRow = {}
  for (const [key, inner] of Object.entries(value)) {
    const name = prefix ? `${prefix}.${key}` : key
    if (isRecord(inner) && Object.keys(inner).length > 0) {
      for (const [deep, leaf] of Object.entries(flattenRecord(inner, name))) put(row, deep, leaf)
    } else {
      put(row, name, inner)
    }
  }
  return row
}

/** The reverse of {@link flattenRecord}. A key that cannot nest keeps its dotted name. */
export function unflattenRecord(row: DataRow): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    const parts = key.split('.')
    if (parts.length === 1 || parts.some((part) => part === '')) {
      put(result, key, value)
      continue
    }
    let target = result
    let nested = true
    for (const part of parts.slice(0, -1)) {
      const next = Object.prototype.hasOwnProperty.call(target, part) ? target[part] : undefined
      if (next === undefined) {
        const made: Record<string, unknown> = {}
        put(target, part, made)
        target = made
      } else if (isRecord(next)) {
        target = next
      } else {
        nested = false
        break
      }
    }
    if (nested) put(target, parts[parts.length - 1], value)
    else put(result, key, value)
  }
  return result
}

function columnsOf(rows: DataRow[]): string[] {
  const seen = new Set<string>()
  for (const row of rows) for (const key of Object.keys(row)) seen.add(key)
  return [...seen]
}

function fromArrays(lines: unknown[][]): DataTable {
  const width = lines.reduce((max, line) => Math.max(max, line.length), 0)
  const first = lines[0] ?? []
  const named =
    lines.length > 1 &&
    first.length === width &&
    first.every((cell) => typeof cell === 'string' && cell.trim() !== '') &&
    new Set(first).size === first.length
  const columns = named
    ? headerNames(first as string[])
    : Array.from({ length: width }, (_, index) => `col${index + 1}`)
  const rows = (named ? lines.slice(1) : lines).map((line) => {
    const row: DataRow = {}
    columns.forEach((column, index) => put(row, column, line[index] ?? null))
    return row
  })
  return { columns, rows }
}

/**
 * Reads a JSON value as a table, or returns null for a single value.
 *
 * - A list of objects: one row each, nested objects flattened to `a.b` columns.
 * - A list of lists: rows; a first row of distinct names is the header.
 * - A list of plain values: one `value` column.
 * - An object holding exactly one list of objects (`{ "data": [...] }`): that list.
 * - An object of same-length lists (`{ "a": [1, 2], "b": [3, 4] }`): one column per key.
 * - Any other object: `key` / `value` rows.
 */
export function tableFromJson(value: unknown): DataTable | null {
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((item) => Array.isArray(item))) {
      return fromArrays(value as unknown[][])
    }
    const rows = value.map((item) => {
      if (isRecord(item)) return flattenRecord(item)
      const row: DataRow = {}
      put(row, 'value', item)
      return row
    })
    return { columns: columnsOf(rows), rows }
  }
  if (!isRecord(value)) return null

  const entries = Object.entries(value)
  const lists = entries.filter(
    ([, inner]) => Array.isArray(inner) && inner.some((item) => typeof item === 'object' && item)
  )
  if (lists.length === 1) return tableFromJson(lists[0][1])

  const length = Array.isArray(entries[0]?.[1]) ? (entries[0][1] as unknown[]).length : -1
  const columnar =
    entries.length > 1 &&
    length > 0 &&
    entries.every(([, inner]) => Array.isArray(inner) && inner.length === length)
  if (columnar) {
    const columns = entries.map(([key]) => key)
    const rows = Array.from({ length }, (_, index) => {
      const row: DataRow = {}
      for (const [key, inner] of entries) put(row, key, (inner as unknown[])[index])
      return row
    })
    return { columns, rows }
  }

  const rows = Object.entries(flattenRecord(value)).map(([key, inner]) => {
    const row: DataRow = {}
    put(row, 'key', key)
    put(row, 'value', inner)
    return row
  })
  return { columns: ['key', 'value'], rows }
}

/** What a value looks like in a CSV cell. Lists and objects are written as JSON. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value) ?? ''
    } catch {
      return String(value)
    }
  }
  return String(value)
}

/** A table as a grid of text, header row first. */
export function tableToGrid(table: DataTable): string[][] {
  const columns = table.columns.length > 0 ? table.columns : columnsOf(table.rows)
  return [columns, ...table.rows.map((row) => columns.map((column) => cellText(row[column])))]
}

/** CSV text for a JSON value. Throws when the value is not a list or an object. */
export function jsonToCsv(value: unknown): string {
  const table = tableFromJson(value)
  if (!table) throw new Error('A single value cannot become a table. It needs a list or an object.')
  return `${serializeCsv(tableToGrid(table))}\n`
}

export type CsvToJsonOptions = {
  /** Rebuild nested objects from `a.b` columns and read cells that hold JSON lists or objects. */
  nested?: boolean
}

function nestedCell(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  const wrapped =
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  if (!wrapped) return value
  try {
    return JSON.parse(trimmed) as unknown
  } catch {
    return value
  }
}

/** CSV text as a table. Cells are read the way `$csv` reads them. */
export function csvToTable(text: string): DataTable {
  const grid = parseCsv(text)
  if (grid.length === 0) return { columns: [], rows: [] }
  const [header, ...body] = grid
  const columns = headerNames(header)
  const rows = body.map((line) => {
    const row: DataRow = {}
    columns.forEach((column, index) => put(row, column, coerceCell(line[index] ?? '')))
    return row
  })
  return { columns, rows }
}

/** The rows of a CSV as JSON values, one object per row. */
export function csvToJson(text: string, options: CsvToJsonOptions = {}): unknown[] {
  const { rows } = csvToTable(text)
  if (!options.nested) return rows
  return rows.map((row) => {
    const read: DataRow = {}
    for (const [key, value] of Object.entries(row)) put(read, key, nestedCell(value))
    return unflattenRecord(read)
  })
}

function markdownCell(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
}

/** A grid as a Markdown table. The first row is the header. */
export function markdownTable(grid: string[][]): string {
  if (grid.length === 0) return ''
  const width = grid.reduce((max, row) => Math.max(max, row.length), 0)
  const line = (row: string[]): string =>
    `| ${Array.from({ length: width }, (_, index) => markdownCell(row[index] ?? '')).join(' | ')} |`
  const rule = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`
  return [line(grid[0]), rule, ...grid.slice(1).map(line)].join('\n')
}
