import { cellText, tableFromJson } from '../convert'
import { coerceCell, headerNames, parseCsv, serializeCsv } from '../csv'
import { $Date } from './dates'

export { coerceCell }

// The renderer bundles this file, so it cannot import `node:util` for the symbol.
const INSPECT = Symbol.for('nodejs.util.inspect.custom')

export type Row = Record<string, unknown>
export type AggName = 'sum' | 'mean' | 'min' | 'max' | 'count' | 'first' | 'last' | 'median'
export type AggSpec = Record<string, AggName | ((rows: Row[]) => unknown)>

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i
const INDEX = /^(?:0|[1-9]\d*)$/
const HEADER = Symbol('columns')

export function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!NUMBER.test(trimmed)) return null
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function isBlank(value: unknown): boolean {
  return value == null || value === ''
}

/**
 * A cell as text for CSV, TSV, and printed tables: blank for null, a `$Date` the way it prints,
 * a native Date as ISO text, and a list or object as JSON.
 */
export function cellString(value: unknown): string {
  if (value instanceof $Date) return value.toString()
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString()
  return cellText(value)
}

/** Dates and `$Date`s compare by their time. */
function comparable(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value
  const valueOf = (value as { valueOf?: unknown }).valueOf
  if (typeof valueOf !== 'function') return value
  const primitive: unknown = valueOf.call(value)
  return typeof primitive === 'number' ? primitive : value
}

function isDigits(text: string): boolean {
  const code = text.charCodeAt(0)
  return code >= 48 && code <= 57
}

/** Case-insensitive, with digit runs compared as numbers (`a2` before `a10`). No Intl. */
function naturalCompare(a: string, b: string): number {
  const left = a.toLowerCase()
  const right = b.toLowerCase()
  if (left === right) return 0
  const xs = left.match(/\d+|\D+/g) ?? []
  const ys = right.match(/\d+|\D+/g) ?? []
  const length = Math.min(xs.length, ys.length)
  for (let index = 0; index < length; index += 1) {
    const x = xs[index]
    const y = ys[index]
    if (x === y) continue
    if (isDigits(x) && isDigits(y)) {
      const xn = x.replace(/^0+/, '')
      const yn = y.replace(/^0+/, '')
      if (xn.length !== yn.length) return xn.length - yn.length
      if (xn !== yn) return xn < yn ? -1 : 1
      continue
    }
    return x < y ? -1 : 1
  }
  return xs.length - ys.length
}

/** Blanks (`null`, `undefined`, `''`) sort after every value. */
function compareValues(a: unknown, b: unknown): number {
  const aBlank = isBlank(a)
  const bBlank = isBlank(b)
  if (aBlank || bBlank) return aBlank === bBlank ? 0 : aBlank ? 1 : -1
  const left = comparable(a)
  const right = comparable(b)
  const an = asNumber(left)
  const bn = asNumber(right)
  if (an != null && bn != null) return an - bn
  return naturalCompare(String(left), String(right))
}

function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key)
}

/** Sets a cell; keys like `__proto__` or `toString` become own properties. */
function put(row: Row, key: string, value: unknown): void {
  if (key in Object.prototype) {
    Object.defineProperty(row, key, { configurable: true, enumerable: true, writable: true, value })
  } else {
    row[key] = value
  }
}

function pick(row: Row, columns: string[]): Row {
  const next: Row = {}
  for (const column of columns) put(next, column, row[column])
  return next
}

function applyAgg(
  rows: Row[],
  column: string,
  how: AggName | ((group: Row[]) => unknown)
): unknown {
  if (typeof how === 'function') return how(rows)
  if (how === 'count') return rows.length
  if (how === 'first') return rows[0]?.[column]
  if (how === 'last') return rows[rows.length - 1]?.[column]
  const nums = rows
    .map((row) => asNumber(row[column]))
    .filter((value): value is number => value != null)
  if (how === 'sum') return nums.reduce((total, value) => total + value, 0)
  if (how === 'mean')
    return nums.length === 0 ? null : nums.reduce((total, value) => total + value, 0) / nums.length
  if (how === 'min' || how === 'max') {
    const sign = how === 'min' ? -1 : 1
    // A loop, not Math.min(...nums): spreading a large column overflows the stack.
    if (nums.length > 0) {
      let best = nums[0]
      for (const value of nums) if ((value - best) * sign > 0) best = value
      return best
    }
    let best: unknown = null
    for (const row of rows) {
      const value = row[column]
      if (isBlank(value)) continue
      if (best === null || compareValues(value, best) * sign > 0) best = value
    }
    return best
  }
  if (nums.length === 0) return null
  const sorted = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
    : (sorted[mid] ?? null)
}

function keyOf(row: Row, columns: string[]): string {
  return columns.map((column) => JSON.stringify(row[column] ?? null)).join('\0')
}

export class $Grouped {
  readonly keys: string[]
  readonly groups: Row[][]

  constructor(keys: string[], groups: Row[][]) {
    this.keys = keys
    this.groups = groups
  }

  agg(spec: AggSpec): $Table {
    return new $Table(
      this.groups.map((group) => {
        const row: Row = {}
        for (const key of this.keys) put(row, key, group[0]?.[key])
        for (const [column, how] of Object.entries(spec)) {
          put(row, column, applyAgg(group, column, how))
        }
        return row
      }),
      [...this.keys, ...Object.keys(spec)]
    )
  }

  count(): $Table {
    return this.agg({ count: 'count' })
  }

  sum(column: string): $Table {
    return this.agg({ [column]: 'sum' })
  }

  mean(column: string): $Table {
    return this.agg({ [column]: 'mean' })
  }
}

export class $Table {
  readonly rows: Row[]
  /** Known column order (the CSV header); keys found only on rows follow it. */
  declare readonly [HEADER]: string[]

  constructor(rows: Row[] = [], columns: string[] = []) {
    this.rows = rows
    Object.defineProperty(this, HEADER, { value: columns })
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (prop === 'default') return receiver
        if (typeof prop === 'string' && INDEX.test(prop)) return target.rows[Number(prop)]
        return Reflect.get(target, prop, receiver)
      }
    })
  }

  static fromRows(rows: Iterable<Row>): $Table {
    return new $Table(Array.from(rows))
  }

  /**
   * A table from whatever holds one: a table, CSV text, a list of objects (nested objects become
   * `a.b` columns), a list of lists, an object of lists, or an object with one list in it.
   */
  static from(data: unknown): $Table {
    if (data instanceof $Table) return data
    if (typeof data === 'string') return $Table.fromCsv(data)
    const value =
      data !== null && typeof data === 'object' && !Array.isArray(data) && Symbol.iterator in data
        ? Array.from(data as Iterable<unknown>)
        : data
    const table = tableFromJson(value)
    if (!table) {
      throw new Error('A single value cannot become a table. Pass a list, an object, or CSV text.')
    }
    return new $Table(table.rows, table.columns)
  }

  /** {@link $Table.from} for a parsed JSON value. */
  static fromJson(value: unknown): $Table {
    if (typeof value === 'string') {
      throw new Error('$Table.fromJson takes a parsed value. Use $json.parse(text) first.')
    }
    return $Table.from(value)
  }

  static fromCsv(text: string): $Table {
    const grid = parseCsv(text)
    if (grid.length === 0) return new $Table()
    const [header, ...body] = grid
    const columns = headerNames(header)
    return new $Table(
      body.map((line) => {
        const row: Row = {}
        columns.forEach((column, index) => put(row, column, coerceCell(line[index] ?? '')))
        return row
      }),
      columns
    )
  }

  get length(): number {
    return this.rows.length
  }

  get columns(): string[] {
    const seen = new Set<string>(this[HEADER])
    for (const row of this.rows) {
      for (const key of Object.keys(row)) seen.add(key)
    }
    return [...seen]
  }

  get shape(): [number, number] {
    return [this.length, this.columns.length]
  }

  [Symbol.iterator](): IterableIterator<Row> {
    return this.rows[Symbol.iterator]()
  }

  /** A table of these rows that keeps this table's column order. */
  private derive(rows: Row[], columns: string[] = this[HEADER]): $Table {
    return new $Table(rows, columns)
  }

  head(count = 5): $Table {
    return this.derive(this.rows.slice(0, count))
  }

  tail(count = 5): $Table {
    return this.derive(this.rows.slice(Math.max(0, this.length - count)))
  }

  select(...columns: string[]): $Table {
    return this.derive(
      this.rows.map((row) => pick(row, columns)),
      columns
    )
  }

  drop(...columns: string[]): $Table {
    const remove = new Set(columns)
    return this.derive(
      this.rows.map((row) => {
        const next: Row = {}
        for (const [key, value] of Object.entries(row)) {
          if (!remove.has(key)) put(next, key, value)
        }
        return next
      }),
      this[HEADER].filter((column) => !remove.has(column))
    )
  }

  rename(map: Record<string, string>): $Table {
    const renamed = (key: string): string => (hasOwn(map, key) ? map[key] : undefined) ?? key
    return this.derive(
      this.rows.map((row) => {
        const next: Row = {}
        for (const [key, value] of Object.entries(row)) put(next, renamed(key), value)
        return next
      }),
      this[HEADER].map(renamed)
    )
  }

  where(predicate: ((row: Row, index: number) => unknown) | Row | string, value?: unknown): $Table {
    if (typeof predicate === 'function') {
      return this.derive(this.rows.filter((row, index) => Boolean(predicate(row, index))))
    }
    if (typeof predicate === 'string') {
      return this.derive(this.rows.filter((row) => row[predicate] === value))
    }
    return this.derive(
      this.rows.filter((row) =>
        Object.entries(predicate).every(([key, expected]) => row[key] === expected)
      )
    )
  }

  sort(column: string | string[], direction: 'asc' | 'desc' = 'asc'): $Table {
    const columns = Array.isArray(column) ? column : [column]
    const sign = direction === 'desc' ? -1 : 1
    return this.derive(
      [...this.rows].sort((left, right) => {
        for (const key of columns) {
          const a = left[key]
          const b = right[key]
          // Blanks stay last in both directions.
          if (isBlank(a) || isBlank(b)) {
            if (isBlank(a) && isBlank(b)) continue
            return isBlank(a) ? 1 : -1
          }
          const cmp = compareValues(a, b)
          if (cmp !== 0) return cmp * sign
        }
        return 0
      })
    )
  }

  /** Distinct rows. With columns, one row per distinct combination, keeping only those columns. */
  unique(...columns: string[]): $Table {
    const keys = columns.length > 0 ? columns : this.columns
    const seen = new Set<string>()
    const rows: Row[] = []
    for (const row of this.rows) {
      const key = keyOf(row, keys)
      if (seen.has(key)) continue
      seen.add(key)
      rows.push(columns.length > 0 ? pick(row, columns) : row)
    }
    return this.derive(rows, columns.length > 0 ? columns : this[HEADER])
  }

  assign(computeds: Record<string, unknown | ((row: Row, index: number) => unknown)>): $Table {
    return this.derive(
      this.rows.map((row, index) => {
        const next = { ...row }
        for (const [column, value] of Object.entries(computeds)) {
          put(next, column, typeof value === 'function' ? value(row, index) : value)
        }
        return next
      }),
      [...this[HEADER], ...Object.keys(computeds)]
    )
  }

  fill(values: Record<string, unknown> | string, fallback?: unknown): $Table {
    const map = typeof values === 'string' ? { [values]: fallback } : values
    return this.derive(
      this.rows.map((row) => {
        const next = { ...row }
        for (const [column, value] of Object.entries(map)) {
          if (isBlank(next[column])) put(next, column, value)
        }
        return next
      })
    )
  }

  dropNull(...columns: string[]): $Table {
    const keys = columns.length > 0 ? columns : this.columns
    return this.derive(this.rows.filter((row) => keys.every((key) => !isBlank(row[key]))))
  }

  sample(count: number): $Table {
    const copy = [...this.rows]
    const take = Math.min(count, copy.length)
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1))
      const swap = copy[i]
      copy[i] = copy[j] ?? copy[i]
      copy[j] = swap ?? copy[j]
    }
    return this.derive(copy.slice(0, take))
  }

  groupBy(...columns: string[]): $Grouped {
    const buckets = new Map<string, Row[]>()
    for (const row of this.rows) {
      const key = keyOf(row, columns)
      const bucket = buckets.get(key)
      if (bucket) bucket.push(row)
      else buckets.set(key, [row])
    }
    return new $Grouped(columns, [...buckets.values()])
  }

  sum(column: string): number {
    return this.rows.reduce((total, row) => total + (asNumber(row[column]) ?? 0), 0)
  }

  mean(column: string): number | null {
    const nums = this.rows
      .map((row) => asNumber(row[column]))
      .filter((value): value is number => value != null)
    return nums.length === 0 ? null : nums.reduce((total, value) => total + value, 0) / nums.length
  }

  min(column: string): unknown {
    return applyAgg(this.rows, column, 'min')
  }

  max(column: string): unknown {
    return applyAgg(this.rows, column, 'max')
  }

  median(column: string): number | null {
    const value = applyAgg(this.rows, column, 'median')
    return typeof value === 'number' ? value : null
  }

  count(): number {
    return this.length
  }

  innerJoin(other: $Table, on: string | { left: string; right: string }): $Table {
    return this.joinWith(other, on, 'inner')
  }

  leftJoin(other: $Table, on: string | { left: string; right: string }): $Table {
    return this.joinWith(other, on, 'left')
  }

  private joinWith(
    other: $Table,
    on: string | { left: string; right: string },
    how: 'inner' | 'left'
  ): $Table {
    const leftKey = typeof on === 'string' ? on : on.left
    const rightKey = typeof on === 'string' ? on : on.right
    const index = new Map<string, Row[]>()
    for (const row of other.rows) {
      const key = JSON.stringify(row[rightKey] ?? null)
      const bucket = index.get(key)
      if (bucket) bucket.push(row)
      else index.set(key, [row])
    }
    const rows: Row[] = []
    for (const left of this.rows) {
      const matches = index.get(JSON.stringify(left[leftKey] ?? null)) ?? []
      if (matches.length === 0) {
        if (how === 'left') rows.push({ ...left })
        continue
      }
      for (const right of matches) {
        const merged: Row = { ...left }
        for (const [key, value] of Object.entries(right)) {
          if (key === rightKey) continue
          put(merged, hasOwn(merged, key) ? `${key}_right` : key, value)
        }
        rows.push(merged)
      }
    }
    const leftColumns = new Set(this[HEADER])
    const rightColumns = (other[HEADER] ?? [])
      .filter((key) => key !== rightKey)
      .map((key) => (leftColumns.has(key) ? `${key}_right` : key))
    return this.derive(rows, [...this[HEADER], ...rightColumns])
  }

  concat(other: $Table | Iterable<Row>): $Table {
    if (other instanceof $Table) {
      return this.derive([...this.rows, ...other.rows], [...this[HEADER], ...other[HEADER]])
    }
    return this.derive([...this.rows, ...Array.from(other)])
  }

  toObjects(): Row[] {
    return this.rows.map((row) => ({ ...row }))
  }

  /** What `JSON.stringify` writes for a table: its rows. */
  toJSON(): Row[] {
    return this.rows
  }

  toCsv(): string {
    const columns = this.columns
    const grid = [
      columns,
      ...this.rows.map((row) =>
        columns.map((column) => (row[column] == null ? '' : String(row[column])))
      )
    ]
    return serializeCsv(grid)
  }

  [INSPECT](): string {
    const columns = this.columns
    const preview = this.rows.slice(0, 8)
    const widths = columns.map((column) =>
      Math.min(
        22,
        Math.max(column.length, ...preview.map((row) => String(row[column] ?? '').length))
      )
    )
    const cell = (value: unknown, width: number): string => {
      const text = String(value ?? '')
      return text.length > width ? `${text.slice(0, Math.max(0, width - 1))}…` : text.padEnd(width)
    }
    const header = columns.map((column, index) => cell(column, widths[index] ?? 8)).join('  ')
    const lines = preview.map((row) =>
      columns.map((column, index) => cell(row[column], widths[index] ?? 8)).join('  ')
    )
    const more = this.length > preview.length ? `\n  … ${this.length - preview.length} more` : ''
    return `$Table(${this.length} × ${columns.length})\n  ${header}\n  ${lines.join('\n  ')}${more}`
  }
}
