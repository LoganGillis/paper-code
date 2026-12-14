import { cellText, markdownTable, tableFromJson } from '../convert'
import { coerceCell, headerNames, parseCsv, serializeCsv } from '../csv'
import { $Date, parseDate } from './dates'

export { coerceCell }

// The renderer bundles this file, so it cannot import `node:util` for the symbol.
const INSPECT = Symbol.for('nodejs.util.inspect.custom')

export type Row = Record<string, unknown>
export type AggName =
  | 'sum'
  | 'mean'
  | 'min'
  | 'max'
  | 'count'
  | 'first'
  | 'last'
  | 'median'
  | 'std'
  | 'variance'
  | 'mode'
  | 'distinct'
  | 'list'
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
  if (how === 'distinct') return distinctValues(rows, column).length
  if (how === 'list') return rows.map((row) => row[column])
  if (how === 'mode') return modeOf(rows, column)
  if (how === 'std' || how === 'variance') {
    const spread = varianceOf(numbersIn(rows, column))
    return spread === null ? null : how === 'std' ? Math.sqrt(spread) : spread
  }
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

const AGG_NAMES = new Set<string>([
  'sum',
  'mean',
  'min',
  'max',
  'count',
  'first',
  'last',
  'median',
  'std',
  'variance',
  'mode',
  'distinct',
  'list'
])

function numbersIn(rows: Row[], column: string): number[] {
  const out: number[] = []
  for (const row of rows) {
    const value = asNumber(row[column])
    if (value != null) out.push(value)
  }
  return out
}

/** Sample variance (n − 1), or null with fewer than two numbers. */
function varianceOf(nums: number[]): number | null {
  if (nums.length < 2) return null
  let mean = 0
  for (const value of nums) mean += value
  mean /= nums.length
  let total = 0
  for (const value of nums) total += (value - mean) ** 2
  return total / (nums.length - 1)
}

/** The q-quantile (0–1) of sorted numbers, interpolating between neighbours. */
function quantileOf(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null
  const at = (sorted.length - 1) * q
  const low = Math.floor(at)
  const high = Math.ceil(at)
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low)
}

/** Distinct non-blank values in first-seen order. */
function distinctValues(rows: Row[], column: string): unknown[] {
  const seen = new Set<string>()
  const out: unknown[] = []
  for (const row of rows) {
    const value = row[column]
    if (isBlank(value)) continue
    const key = JSON.stringify(comparable(value)) ?? String(value)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
  }
  return out
}

/** The most common non-blank value; the first seen wins a tie. */
function modeOf(rows: Row[], column: string): unknown {
  const counts = new Map<string, { value: unknown; count: number }>()
  let best: { value: unknown; count: number } | null = null
  for (const row of rows) {
    const value = row[column]
    if (isBlank(value)) continue
    const key = JSON.stringify(comparable(value)) ?? String(value)
    const entry = counts.get(key) ?? { value, count: 0 }
    entry.count += 1
    counts.set(key, entry)
    if (!best || entry.count > best.count) best = entry
  }
  return best ? best.value : null
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function joinKey(value: unknown): string {
  return JSON.stringify(comparable(value) ?? null) ?? String(value)
}

/** A name for a column that does not clash with `taken`: `name`, then `name_2`, … */
function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  for (let index = 2; ; index += 1) {
    if (!taken.has(`${name}_${index}`)) return `${name}_${index}`
  }
}

export type CastType = 'number' | 'integer' | 'string' | 'boolean' | 'date'

const TRUE_WORDS = new Set(['true', 'yes', 'y', '1', 'on'])
const FALSE_WORDS = new Set(['false', 'no', 'n', '0', 'off'])

/** A cell converted to `type`; null when it cannot be. `date DD/MM/YYYY` reads that format. */
function castCell(value: unknown, type: string): unknown {
  if (isBlank(value)) return null
  if (type === 'number' || type === 'integer') {
    const text = typeof value === 'string' ? value.replace(/[,\s_]/g, '') : value
    const n = asNumber(text)
    if (n === null) return null
    return type === 'integer' ? Math.trunc(n) : n
  }
  if (type === 'string') return cellString(value)
  if (type === 'boolean') {
    if (typeof value === 'boolean') return value
    const word = String(value).trim().toLowerCase()
    if (TRUE_WORDS.has(word)) return true
    if (FALSE_WORDS.has(word)) return false
    return null
  }
  if (type === 'date' || type.startsWith('date ')) {
    if (value instanceof $Date) return value
    const format = type === 'date' ? undefined : type.slice(5).trim()
    try {
      return value instanceof Date
        ? $Date.from(value, 'time')
        : parseDate(String(value).trim(), format)
    } catch {
      return null
    }
  }
  throw new Error(
    `Unknown type "${type}". Use "number", "integer", "string", "boolean", "date", or "date DD/MM/YYYY".`
  )
}

function asTable(value: unknown, method: string): $Table {
  if (value instanceof $Table) return value
  if (Array.isArray(value)) return $Table.fromRows(value as Row[])
  throw new Error(`${method} takes another table, like orders.${method}(products, "sku")`)
}

type JoinOn = string | { left: string; right: string }

function keyOf(row: Row, columns: string[]): string {
  return columns.map((column) => JSON.stringify(row[column] ?? null)).join('\0')
}

export class $Grouped {
  readonly keys: string[]
  readonly groups: Row[][]
  readonly #columns: string[]

  constructor(keys: string[], groups: Row[][], columns: string[] = []) {
    this.keys = keys
    this.groups = groups
    this.#columns = columns
  }

  agg(spec: AggSpec): $Table {
    if (spec === null || typeof spec !== 'object') {
      throw new Error('agg takes an object, like agg({ qty: "sum" })')
    }
    for (const [column, how] of Object.entries(spec)) {
      if (typeof how !== 'function' && !AGG_NAMES.has(how as string)) {
        throw new Error(
          `Unknown aggregate "${String(how)}" for "${column}". Use ${[...AGG_NAMES].map((name) => `"${name}"`).join(', ')}, or (rows) => value.`
        )
      }
    }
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

  min(column: string): $Table {
    return this.agg({ [column]: 'min' })
  }

  max(column: string): $Table {
    return this.agg({ [column]: 'max' })
  }

  median(column: string): $Table {
    return this.agg({ [column]: 'median' })
  }

  /** The key values of group `index`, as an object. */
  private keyRow(index: number): Row {
    const row: Row = {}
    for (const key of this.keys) put(row, key, this.groups[index][0]?.[key])
    return row
  }

  /** Calls `fn(rows, key)` for each group, with its rows as a table and its key values. */
  each(fn: (rows: $Table, key: Row, index: number) => unknown): void {
    if (typeof fn !== 'function')
      throw new Error('each takes a function, like each((rows, key) => …)')
    this.groups.forEach((group, index) =>
      fn(new $Table(group, this.#columns), this.keyRow(index), index)
    )
  }

  /** One result per group: `map((rows, key) => …)`. */
  map<T>(fn: (rows: $Table, key: Row, index: number) => T): T[] {
    if (typeof fn !== 'function')
      throw new Error('map takes a function, like map((rows, key) => …)')
    return this.groups.map((group, index) =>
      fn(new $Table(group, this.#columns), this.keyRow(index), index)
    )
  }

  /** The rows of one group, by its key values in groupBy order; an empty table when none match. */
  get(...values: unknown[]): $Table {
    const wanted = values.map((value) => JSON.stringify(value ?? null)).join('\0')
    const found = this.groups.find(
      (group) => group[0] !== undefined && keyOf(group[0], this.keys) === wanted
    )
    return new $Table(found ?? [], this.#columns)
  }

  /** The rows of the groups `test(rows, key)` keeps, in group order. */
  having(test: (rows: $Table, key: Row) => unknown): $Table {
    if (typeof test !== 'function') {
      throw new Error('having takes a function, like having((rows) => rows.length > 2)')
    }
    const rows: Row[] = []
    this.groups.forEach((group, index) => {
      if (test(new $Table(group, this.#columns), this.keyRow(index))) rows.push(...group)
    })
    return new $Table(rows, this.#columns)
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
    return new $Grouped(columns, [...buckets.values()], this.columns)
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

  private joinWith(other: $Table, on: JoinOn, how: 'inner' | 'left' | 'right' | 'full'): $Table {
    const leftKey = typeof on === 'string' ? on : on?.left
    const rightKey = typeof on === 'string' ? on : on?.right
    if (typeof leftKey !== 'string' || typeof rightKey !== 'string') {
      throw new Error(
        'A join takes a column name or { left, right }, like leftJoin(products, "sku")'
      )
    }
    const leftColumns = new Set([...this[HEADER], ...this.columns])
    const rename = (key: string): string => (leftColumns.has(key) ? `${key}_right` : key)
    const merge = (left: Row, right: Row): Row => {
      const merged: Row = { ...left }
      for (const [key, value] of Object.entries(right)) {
        if (key === rightKey) continue
        put(merged, hasOwn(merged, key) ? `${key}_right` : key, value)
      }
      return merged
    }
    /** A right row with no match: this table's columns blank, its key in the left key column. */
    const alone = (right: Row): Row => {
      const row: Row = {}
      for (const key of leftColumns) put(row, key, null)
      put(row, leftKey, right[rightKey])
      for (const [key, value] of Object.entries(right)) {
        if (key !== rightKey) put(row, rename(key), value)
      }
      return row
    }
    const index = new Map<string, Row[]>()
    for (const row of other.rows) {
      const key = JSON.stringify(row[rightKey] ?? null)
      const bucket = index.get(key)
      if (bucket) bucket.push(row)
      else index.set(key, [row])
    }
    const rows: Row[] = []
    if (how === 'right') {
      const lefts = new Map<string, Row[]>()
      for (const row of this.rows) {
        const key = JSON.stringify(row[leftKey] ?? null)
        const bucket = lefts.get(key)
        if (bucket) bucket.push(row)
        else lefts.set(key, [row])
      }
      for (const right of other.rows) {
        const matches = lefts.get(JSON.stringify(right[rightKey] ?? null)) ?? []
        if (matches.length === 0) rows.push(alone(right))
        for (const left of matches) rows.push(merge(left, right))
      }
    } else {
      const matched = new Set<Row>()
      for (const left of this.rows) {
        const matches = index.get(JSON.stringify(left[leftKey] ?? null)) ?? []
        if (matches.length === 0) {
          if (how === 'left' || how === 'full') rows.push({ ...left })
          continue
        }
        for (const right of matches) {
          matched.add(right)
          rows.push(merge(left, right))
        }
      }
      if (how === 'full') {
        for (const right of other.rows) if (!matched.has(right)) rows.push(alone(right))
      }
    }
    const rightColumns = (other[HEADER] ?? []).filter((key) => key !== rightKey).map(rename)
    return this.derive(rows, [...this[HEADER], ...rightColumns])
  }

  concat(other: $Table | Iterable<Row>): $Table {
    if (other instanceof $Table) {
      return this.derive([...this.rows, ...other.rows], [...this[HEADER], ...other[HEADER]])
    }
    return this.derive([...this.rows, ...Array.from(other)])
  }

  /** The column name `method` was given, checked against this table's columns when it has any. */
  private need(method: string, column: unknown): string {
    if (typeof column !== 'string') {
      throw new Error(`${method} takes a column name as text, like ${method}("qty")`)
    }
    const columns = this.columns
    if (columns.length > 0 && !columns.includes(column)) {
      throw new Error(`${method}: no column "${column}". The columns are ${columns.join(', ')}.`)
    }
    return column
  }

  /** Column names from `...columns` or one list; empty means every column. */
  private needAll(method: string, columns: unknown[]): string[] {
    const list = columns.length === 1 && Array.isArray(columns[0]) ? columns[0] : columns
    return list.map((column) => this.need(method, column))
  }

  private matcher(
    method: string,
    predicate: unknown,
    value: unknown,
    given: number
  ): (row: Row, index: number) => boolean {
    if (typeof predicate === 'function') return (row, index) => Boolean(predicate(row, index))
    if (typeof predicate === 'string' && given >= 2) return (row) => row[predicate] === value
    if (predicate !== null && typeof predicate === 'object' && !Array.isArray(predicate)) {
      const entries = Object.entries(predicate)
      return (row) => entries.every(([key, expected]) => row[key] === expected)
    }
    throw new Error(
      `${method} takes a test: ${method}((row) => …), ${method}({ status: "paid" }), or ${method}("status", "paid")`
    )
  }

  slice(start = 0, end?: number): $Table {
    return this.derive(this.rows.slice(start, end))
  }

  /** Every row after the first n. */
  skip(count = 1): $Table {
    return this.derive(this.rows.slice(Math.max(0, count)))
  }

  first(): Row | undefined {
    return this.rows[0]
  }

  last(): Row | undefined {
    return this.rows[this.rows.length - 1]
  }

  find(test: unknown, ...value: unknown[]): Row | undefined {
    return this.rows.find(this.matcher('find', test, value[0], value.length + 1))
  }

  some(test: unknown, ...value: unknown[]): boolean {
    return this.rows.some(this.matcher('some', test, value[0], value.length + 1))
  }

  every(test: unknown, ...value: unknown[]): boolean {
    return this.rows.every(this.matcher('every', test, value[0], value.length + 1))
  }

  map<T>(fn: (row: Row, index: number) => T): T[] {
    if (typeof fn !== 'function')
      throw new Error('map takes a function, like map((row) => row.qty)')
    return this.rows.map((row, index) => fn(row, index))
  }

  reduce<T>(fn: (total: T, row: Row, index: number) => T, initial: T): T {
    if (typeof fn !== 'function') {
      throw new Error(
        'reduce takes a function and a start, like reduce((total, row) => total + row.qty, 0)'
      )
    }
    let total = initial
    this.rows.forEach((row, index) => {
      total = fn(total, row, index)
    })
    return total
  }

  /** `[rows that pass, rows that do not]`, both tables. */
  partition(test: unknown, ...value: unknown[]): [$Table, $Table] {
    const check = this.matcher('partition', test, value[0], value.length + 1)
    const pass: Row[] = []
    const fail: Row[] = []
    this.rows.forEach((row, index) => (check(row, index) ? pass : fail).push(row))
    return [this.derive(pass), this.derive(fail)]
  }

  /** Tables of `size` rows each; the last may be shorter. */
  chunk(size: number): $Table[] {
    if (!Number.isInteger(size) || size < 1) {
      throw new Error('chunk takes a whole number of rows, like chunk(100)')
    }
    const out: $Table[] = []
    for (let index = 0; index < this.rows.length; index += size) {
      out.push(this.derive(this.rows.slice(index, index + size)))
    }
    return out
  }

  /** The n rows with the largest values in a column. */
  top(column: string, count = 5): $Table {
    return this.sort(this.need('top', column), 'desc').head(count)
  }

  /** The n rows with the smallest values in a column. */
  bottom(column: string, count = 5): $Table {
    return this.sort(this.need('bottom', column), 'asc').head(count)
  }

  /** Adds a rank column (1 is the largest, ties share a rank). Rows keep their order. */
  rank(column: string, direction: 'asc' | 'desc' = 'desc', into = 'rank'): $Table {
    const key = this.need('rank', column)
    const sign = direction === 'asc' ? 1 : -1
    const order = this.rows
      .map((row, index) => ({ value: row[key], index }))
      .filter((item) => !isBlank(item.value))
      .sort((a, b) => compareValues(a.value, b.value) * sign)
    const ranks = new Map<number, number>()
    order.forEach((item, position) => {
      const previous = order[position - 1]
      const same = previous && compareValues(previous.value, item.value) === 0
      ranks.set(item.index, same ? (ranks.get(previous.index) ?? position + 1) : position + 1)
    })
    return this.assign({ [into]: (_row: Row, index: number) => ranks.get(index) ?? null })
  }

  /** Adds a running total of a column; cells that are not numbers add nothing. */
  cumsum(column: string, into = `${column}_total`): $Table {
    const key = this.need('cumsum', column)
    let total = 0
    return this.assign({
      [into]: (row: Row) => {
        total += asNumber(row[key]) ?? 0
        return total
      }
    })
  }

  /** Fills blank cells with the last value above them, in these columns or every column. */
  fillDown(...columns: string[]): $Table {
    const keys = columns.length > 0 ? this.needAll('fillDown', columns) : this.columns
    const last: Row = {}
    return this.derive(
      this.rows.map((row) => {
        const next = { ...row }
        for (const key of keys) {
          if (isBlank(next[key])) {
            if (hasOwn(last, key)) put(next, key, last[key])
          } else put(last, key, next[key])
        }
        return next
      })
    )
  }

  /** A column's cells as a list. */
  pluck(column: string): unknown[] {
    const key = this.need('pluck', column)
    return this.rows.map((row) => row[key])
  }

  /** A column's distinct values, blanks left out, in first-seen order. */
  distinct(column: string): unknown[] {
    return distinctValues(this.rows, this.need('distinct', column))
  }

  /** How many rows hold each value of a column, most common first. */
  countBy(column: string): $Table {
    const key = this.need('countBy', column)
    const counts = new Map<string, Row>()
    for (const row of this.rows) {
      const value = isBlank(row[key]) ? null : row[key]
      const id = joinKey(value)
      const entry = counts.get(id)
      if (entry) entry.count = (entry.count as number) + 1
      else {
        const next: Row = {}
        put(next, key, value)
        put(next, key === 'count' ? 'count_2' : 'count', 1)
        counts.set(id, next)
      }
    }
    const countColumn = key === 'count' ? 'count_2' : 'count'
    const rows = [...counts.values()].sort(
      (a, b) => (b[countColumn] as number) - (a[countColumn] as number)
    )
    return new $Table(rows, [key, countColumn])
  }

  std(column: string): number | null {
    const spread = varianceOf(numbersIn(this.rows, this.need('std', column)))
    return spread === null ? null : Math.sqrt(spread)
  }

  variance(column: string): number | null {
    return varianceOf(numbersIn(this.rows, this.need('variance', column)))
  }

  mode(column: string): unknown {
    return modeOf(this.rows, this.need('mode', column))
  }

  /** The value below which a share q (0 to 1) of a column's numbers fall: quantile("qty", 0.9). */
  quantile(column: string, q: number): number | null {
    const key = this.need('quantile', column)
    if (typeof q !== 'number' || !(q >= 0 && q <= 1)) {
      throw new Error('quantile takes a share from 0 to 1, like quantile("qty", 0.9)')
    }
    return quantileOf(
      numbersIn(this.rows, key).sort((a, b) => a - b),
      q
    )
  }

  /** count, mean, std, min, quartiles, and max of every column that holds numbers. */
  describe(): $Table {
    const rows: Row[] = []
    for (const column of this.columns) {
      const nums = numbersIn(this.rows, column)
      const numeric = this.rows.every((row) => {
        const value = row[column]
        return (
          isBlank(value) ||
          typeof value === 'number' ||
          (typeof value === 'string' && asNumber(value) !== null)
        )
      })
      if (nums.length === 0 || !numeric) continue
      const sorted = [...nums].sort((a, b) => a - b)
      const mean = nums.reduce((total, value) => total + value, 0) / nums.length
      const spread = varianceOf(nums)
      const round = (value: number | null): number | null =>
        value === null ? null : roundTo(value, 4)
      rows.push({
        column,
        count: nums.length,
        mean: round(mean),
        std: round(spread === null ? null : Math.sqrt(spread)),
        min: sorted[0],
        q1: round(quantileOf(sorted, 0.25)),
        median: round(quantileOf(sorted, 0.5)),
        q3: round(quantileOf(sorted, 0.75)),
        max: sorted[sorted.length - 1]
      })
    }
    return new $Table(rows, ['column', 'count', 'mean', 'std', 'min', 'q1', 'median', 'q3', 'max'])
  }

  /** A histogram: how many numbers fall in each range of `width` (10 even ranges by default). */
  bins(column: string, width?: number): $Table {
    const key = this.need('bins', column)
    if (width !== undefined && !(typeof width === 'number' && width > 0)) {
      throw new Error('bins takes a width above 0, like bins("qty", 5)')
    }
    const nums = numbersIn(this.rows, key)
    const columns = ['from', 'to', 'count']
    if (nums.length === 0) return new $Table([], columns)
    let low = nums[0]
    let high = nums[0]
    for (const value of nums) {
      if (value < low) low = value
      if (value > high) high = value
    }
    let size = width ?? 0
    if (!size) {
      const raw = (high - low) / 10 || 1
      const power = 10 ** Math.floor(Math.log10(raw))
      size = ([1, 2, 2.5, 5, 10].find((step) => step * power >= raw) ?? 10) * power
    }
    const start = Math.floor(low / size) * size
    const count = Math.max(1, Math.floor((high - start) / size) + 1)
    if (count > 1000) throw new Error('bins would make more than 1,000 ranges. Use a larger width.')
    const counts = new Array<number>(count).fill(0)
    for (const value of nums) counts[Math.min(count - 1, Math.floor((value - start) / size))] += 1
    return new $Table(
      counts.map((total, index) => ({
        from: roundTo(start + index * size, 10),
        to: roundTo(start + (index + 1) * size, 10),
        count: total
      })),
      columns
    )
  }

  /**
   * A summary table: one row per value of `index`, one column per value of `columns`, each cell
   * `values` combined with `how` ("sum" by default). Missing combinations are blank (0 for count).
   */
  pivot(index: string | string[], columns: string, values: string, how: AggName = 'sum'): $Table {
    const keys = (Array.isArray(index) ? index : [index]).map((key) => this.need('pivot', key))
    const across = this.need('pivot', columns)
    const measure = this.need('pivot', values)
    if (typeof how !== 'function' && !AGG_NAMES.has(how)) {
      throw new Error(
        `Unknown aggregate "${String(how)}". Use one of ${[...AGG_NAMES].join(', ')}.`
      )
    }
    const headers: string[] = []
    const seenHeader = new Set<string>(keys)
    const headerOf = new Map<string, string>()
    const groups = new Map<string, { row: Row; cells: Map<string, Row[]> }>()
    for (const row of this.rows) {
      const value = row[across]
      const id = joinKey(value)
      let header = headerOf.get(id)
      if (header === undefined) {
        header = freeName(isBlank(value) ? '(blank)' : cellString(value), seenHeader)
        seenHeader.add(header)
        headerOf.set(id, header)
        headers.push(header)
      }
      const groupId = keyOf(row, keys)
      let group = groups.get(groupId)
      if (!group) {
        group = { row: pick(row, keys), cells: new Map() }
        groups.set(groupId, group)
      }
      const bucket = group.cells.get(header)
      if (bucket) bucket.push(row)
      else group.cells.set(header, [row])
    }
    const rows = [...groups.values()].map(({ row, cells }) => {
      const out = { ...row }
      for (const header of headers) {
        const bucket = cells.get(header)
        put(out, header, bucket ? applyAgg(bucket, measure, how) : how === 'count' ? 0 : null)
      }
      return out
    })
    return new $Table(rows, [...keys, ...headers])
  }

  /** Wide to long: keeps `keep` and turns every other column into `name` / `value` rows. */
  melt(keep: string | string[], name = 'column', value = 'value'): $Table {
    const kept = (Array.isArray(keep) ? keep : [keep]).map((key) => this.need('melt', key))
    const melted = this.columns.filter((column) => !kept.includes(column))
    const rows: Row[] = []
    for (const row of this.rows) {
      for (const column of melted) {
        const next = pick(row, kept)
        put(next, name, column)
        put(next, value, row[column])
        rows.push(next)
      }
    }
    return new $Table(rows, [...kept, name, value])
  }

  /** Columns become rows. With a column, its values name the new columns. */
  transpose(header?: string): $Table {
    const key = header === undefined ? null : this.need('transpose', header)
    const label = key ?? 'column'
    const taken = new Set<string>([label])
    const names = this.rows.map((row, index) => {
      const name = freeName(
        key ? cellString(row[key]) || `row ${index + 1}` : `row ${index + 1}`,
        taken
      )
      taken.add(name)
      return name
    })
    const rows = this.columns
      .filter((column) => column !== key)
      .map((column) => {
        const next: Row = {}
        put(next, label, column)
        this.rows.forEach((row, index) => put(next, names[index], row[column]))
        return next
      })
    return new $Table(rows, [label, ...names])
  }

  /** One row per item of a list cell, or per part of text split by `separator`. */
  explode(column: string, separator?: string): $Table {
    const key = this.need('explode', column)
    const rows: Row[] = []
    for (const row of this.rows) {
      const value = row[key]
      const items = Array.isArray(value)
        ? value
        : typeof value === 'string' && separator !== undefined && value !== ''
          ? value.split(separator).map((part) => coerceCell(part.trim()))
          : null
      if (!items || items.length === 0) {
        rows.push(row)
        continue
      }
      for (const item of items) {
        const next = { ...row }
        put(next, key, item)
        rows.push(next)
      }
    }
    return this.derive(rows)
  }

  /** Splits text in a column into new columns: split("name", " ", ["first", "last"]). */
  split(column: string, separator: string, into?: string[]): $Table {
    const key = this.need('split', column)
    if (typeof separator !== 'string' || separator === '') {
      throw new Error('split takes a separator, like split("name", " ", ["first", "last"])')
    }
    const parts = this.rows.map((row) =>
      isBlank(row[key]) ? [] : cellString(row[key]).split(separator)
    )
    const widest = parts.reduce((max, list) => Math.max(max, list.length), 0)
    const names =
      into ?? Array.from({ length: Math.max(1, widest) }, (_, index) => `${key}_${index + 1}`)
    if (
      !Array.isArray(names) ||
      names.length === 0 ||
      names.some((name) => typeof name !== 'string')
    ) {
      throw new Error('split takes the new column names as a list, like ["first", "last"]')
    }
    return this.derive(
      this.rows.map((row, index) => {
        const next = { ...row }
        const list = parts[index]
        names.forEach((name, at) => {
          const piece = at === names.length - 1 ? list.slice(at).join(separator) : (list[at] ?? '')
          put(next, name, piece === '' ? null : coerceCell(piece.trim()))
        })
        return next
      }),
      [...this[HEADER], ...names]
    )
  }

  /** Joins columns into one: combine(["first", "last"], "name"). Blank cells are skipped. */
  combine(columns: string[], into: string, separator = ' '): $Table {
    if (!Array.isArray(columns)) {
      throw new Error('combine takes a list of columns, like combine(["first", "last"], "name")')
    }
    const keys = columns.map((column) => this.need('combine', column))
    if (typeof into !== 'string' || !into)
      throw new Error('combine needs a name for the new column')
    return this.assign({
      [into]: (row: Row) =>
        keys
          .map((key) => row[key])
          .filter((value) => !isBlank(value))
          .map(cellString)
          .join(separator)
    })
  }

  /** Moves these columns to the front, in this order; the rest follow. */
  reorder(...columns: string[]): $Table {
    const front = this.needAll('reorder', columns)
    const rest = this.columns.filter((column) => !front.includes(column))
    const order = [...front, ...rest]
    return this.derive(
      this.rows.map((row) =>
        pick(
          row,
          order.filter((column) => hasOwn(row, column))
        )
      ),
      order
    )
  }

  /**
   * Converts columns: cast({ qty: "number", day: "date", paid: "boolean" }). Types are number,
   * integer, string, boolean, date, or "date DD/MM/YYYY". A cell that cannot convert is blank.
   */
  cast(types: Record<string, string | ((value: unknown, row: Row) => unknown)>): $Table {
    if (types === null || typeof types !== 'object') {
      throw new Error('cast takes an object, like cast({ qty: "number" })')
    }
    const entries = Object.entries(types)
    for (const [column, type] of entries) {
      this.need('cast', column)
      if (typeof type === 'string') castCell('', type)
    }
    return this.derive(
      this.rows.map((row) => {
        const next = { ...row }
        for (const [column, type] of entries) {
          put(
            next,
            column,
            typeof type === 'function' ? type(row[column], row) : castCell(row[column], type)
          )
        }
        return next
      })
    )
  }

  /** Trims spaces around text in these columns, or every column. */
  trim(...columns: string[]): $Table {
    const keys = columns.length > 0 ? this.needAll('trim', columns) : null
    return this.derive(
      this.rows.map((row) => {
        const next = { ...row }
        for (const key of keys ?? Object.keys(row)) {
          if (typeof next[key] === 'string') put(next, key, (next[key] as string).trim())
        }
        return next
      })
    )
  }

  /** Replaces text in a column's cells: every match of a string, or what a RegExp matches. */
  replace(column: string, find: string | RegExp, replacement: string): $Table {
    const key = this.need('replace', column)
    if (typeof find !== 'string' && !(find instanceof RegExp)) {
      throw new Error('replace takes the text or RegExp to find, like replace("status", "-", " ")')
    }
    const swap = (text: string): string =>
      typeof find === 'string'
        ? text.split(find).join(String(replacement))
        : text.replace(find, String(replacement))
    return this.derive(
      this.rows.map((row) => {
        if (typeof row[key] !== 'string') return row
        const next = { ...row }
        put(next, key, swap(row[key] as string))
        return next
      })
    )
  }

  rightJoin(other: $Table, on: JoinOn): $Table {
    return this.joinWith(asTable(other, 'rightJoin'), on, 'right')
  }

  fullJoin(other: $Table, on: JoinOn): $Table {
    return this.joinWith(asTable(other, 'fullJoin'), on, 'full')
  }

  /** Every row of this table paired with every row of the other. */
  crossJoin(other: $Table): $Table {
    const right = asTable(other, 'crossJoin')
    if (this.length * right.length > 1_000_000) {
      throw new Error('crossJoin would make more than 1,000,000 rows')
    }
    const rows: Row[] = []
    for (const left of this.rows) {
      for (const row of right.rows) {
        const merged: Row = { ...left }
        for (const [key, value] of Object.entries(row)) {
          put(merged, hasOwn(merged, key) ? `${key}_right` : key, value)
        }
        rows.push(merged)
      }
    }
    const leftColumns = new Set(this.columns)
    return new $Table(rows, [
      ...this.columns,
      ...right.columns.map((key) => (leftColumns.has(key) ? `${key}_right` : key))
    ])
  }

  /**
   * Adds columns from the first matching row of another table, like a spreadsheet lookup:
   * orders.lookup(products, "sku", "unit_price"). Rows never repeat; no match leaves blanks.
   */
  lookup(other: $Table, on: JoinOn, ...columns: string[]): $Table {
    const right = asTable(other, 'lookup')
    const leftKey = this.need('lookup', typeof on === 'string' ? on : on?.left)
    const rightKey = right.need('lookup', typeof on === 'string' ? on : on?.right)
    const wanted =
      columns.length > 0
        ? right.needAll('lookup', columns)
        : right.columns.filter((key) => key !== rightKey)
    const index = new Map<string, Row>()
    for (const row of right.rows) {
      const id = joinKey(row[rightKey])
      if (!index.has(id)) index.set(id, row)
    }
    const leftColumns = new Set(this.columns)
    const names = wanted.map((key) => (leftColumns.has(key) ? `${key}_right` : key))
    return this.derive(
      this.rows.map((row) => {
        const match = isBlank(row[leftKey]) ? undefined : index.get(joinKey(row[leftKey]))
        const next = { ...row }
        wanted.forEach((key, at) => put(next, names[at], match ? match[key] : null))
        return next
      }),
      [...this[HEADER], ...names]
    )
  }

  /** Rows of both tables, each distinct row once. */
  union(other: $Table | Iterable<Row>): $Table {
    return this.concat(other).unique()
  }

  /** Rows of this table that also appear in the other, compared on these columns or all. */
  intersect(other: $Table, ...columns: string[]): $Table {
    return this.semiJoin(asTable(other, 'intersect'), columns, true)
  }

  /** Rows of this table that do not appear in the other, compared on these columns or all. */
  except(other: $Table, ...columns: string[]): $Table {
    return this.semiJoin(asTable(other, 'except'), columns, false)
  }

  private semiJoin(other: $Table, columns: string[], keep: boolean): $Table {
    const keys =
      columns.length > 0 ? this.needAll(keep ? 'intersect' : 'except', columns) : this.columns
    const seen = new Set(other.rows.map((row) => keyOf(row, keys)))
    return this.derive(this.rows.filter((row) => seen.has(keyOf(row, keys)) === keep))
  }

  /**
   * What changed from this table to another, matched on a key column: one row per key that was
   * added, removed, or changed, with the changed columns named.
   */
  diff(other: $Table, key: string): $Table {
    const next = asTable(other, 'diff')
    const id = this.need('diff', key)
    next.need('diff', key)
    const before = new Map(this.rows.map((row) => [joinKey(row[id]), row]))
    const after = new Map(next.rows.map((row) => [joinKey(row[id]), row]))
    const compared = [...new Set([...this.columns, ...next.columns])].filter(
      (column) => column !== id
    )
    const rows: Row[] = []
    const add = (value: unknown, change: string, columns: string[]): void => {
      const row: Row = {}
      put(row, id, value)
      put(row, id === 'change' ? 'change_2' : 'change', change)
      put(row, id === 'columns' ? 'columns_2' : 'columns', columns.join(', '))
      rows.push(row)
    }
    for (const [k, row] of before) {
      const match = after.get(k)
      if (!match) {
        add(row[id], 'removed', [])
        continue
      }
      const changed = compared.filter((column) => joinKey(row[column]) !== joinKey(match[column]))
      if (changed.length > 0) add(row[id], 'changed', changed)
    }
    for (const [k, row] of after) if (!before.has(k)) add(row[id], 'added', [])
    return new $Table(rows, [
      id,
      id === 'change' ? 'change_2' : 'change',
      id === 'columns' ? 'columns_2' : 'columns'
    ])
  }

  /** JSON text of the rows. */
  toJson(indent: number | string = 2): string {
    return JSON.stringify(this.rows, null, indent)
  }

  /** A Markdown table, header first. */
  toMarkdown(): string {
    const columns = this.columns
    if (columns.length === 0) return ''
    return markdownTable([
      columns,
      ...this.rows.map((row) => columns.map((column) => cellString(row[column])))
    ])
  }

  /** Tab-separated text, header first; tabs and line breaks inside cells become spaces. */
  toTsv(): string {
    const columns = this.columns
    if (columns.length === 0) return ''
    const clean = (text: string): string => text.replace(/[\t\r\n]+/g, ' ')
    return [columns, ...this.rows.map((row) => columns.map((column) => cellString(row[column])))]
      .map((line) => line.map(clean).join('\t'))
      .join('\n')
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
