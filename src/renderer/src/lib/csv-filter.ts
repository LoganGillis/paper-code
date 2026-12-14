import { coerceCell } from '@shared/csv'
import { asNumber } from '@shared/helpers/table'
import type { GridView } from '@/lib/csv-grid'

export type FilterOp = 'contains' | 'equals' | 'not' | 'gt' | 'gte' | 'lt' | 'lte'

export type ColumnFilter = { op: FilterOp; value: string }

const PREFIXES: Array<[string, FilterOp]> = [
  ['>=', 'gte'],
  ['<=', 'lte'],
  ['!=', 'not'],
  ['<>', 'not'],
  ['>', 'gt'],
  ['<', 'lt'],
  ['=', 'equals']
]

/**
 * Reads what was typed in a column's filter box: plain text means "contains"; `=x` is, `!=x` is
 * not, and `>`, `>=`, `<`, `<=` compare. `=` alone finds empty cells and `!=` alone filled ones.
 * Returns null when there is nothing to filter by.
 */
export function parseFilter(text: string): ColumnFilter | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  for (const [prefix, op] of PREFIXES) {
    if (!trimmed.startsWith(prefix)) continue
    const value = trimmed.slice(prefix.length).trim()
    // A lone ">" is still being typed.
    if (!value && op !== 'equals' && op !== 'not') return null
    return { op, value }
  }
  return { op: 'contains', value: trimmed }
}

function isDigit(text: string): boolean {
  const code = text.charCodeAt(0)
  return code >= 48 && code <= 57
}

/** Case-insensitive, digit runs as numbers (`a2` before `a10`): the text order of `$Table.sort`. */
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
    if (isDigit(x) && isDigit(y)) {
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

/**
 * Orders two filled cells the way `$Table.sort` orders them: both numbers by value, otherwise
 * as text. `csv-filter.spec.ts` checks this against the real `$Table`.
 */
export function compareCells(a: string, b: string): number {
  const left = coerceCell(a)
  const right = coerceCell(b)
  const an = asNumber(left)
  const bn = asNumber(right)
  if (an != null && bn != null) return an - bn
  return naturalCompare(String(left), String(right))
}

/** The same text in any case, or the same number however it is written (`3` and `3.0`). */
function sameValue(a: string, b: string): boolean {
  if (a.toLowerCase() === b.toLowerCase()) return true
  const left = coerceCell(a)
  const right = coerceCell(b)
  return typeof left === 'number' && typeof right === 'number' && left === right
}

/** True when a cell passes one column's filter. Empty cells never pass a comparison. */
export function matchesFilter(cell: string, filter: ColumnFilter): boolean {
  const text = cell.trim()
  const value = filter.value
  if (filter.op === 'contains') return text.toLowerCase().includes(value.toLowerCase())
  if (filter.op === 'equals' || filter.op === 'not') {
    const same = sameValue(text, value)
    return filter.op === 'equals' ? same : !same
  }
  if (text === '') return false
  const order = compareCells(text, value)
  if (filter.op === 'gt') return order > 0
  if (filter.op === 'gte') return order >= 0
  if (filter.op === 'lt') return order < 0
  return order <= 0
}

/**
 * The rows that pass every column's filter, as a view: the header first, then the matching grid
 * rows. Null when no filter is set, which shows everything.
 */
export function filterRows(grid: string[][], filters: Array<ColumnFilter | null>): GridView {
  const active: Array<[number, ColumnFilter]> = []
  filters.forEach((filter, column) => {
    if (filter) active.push([column, filter])
  })
  if (active.length === 0) return null
  const view = [0]
  for (let r = 1; r < grid.length; r += 1) {
    const row = grid[r]
    if (active.every(([column, filter]) => matchesFilter(row[column] ?? '', filter))) view.push(r)
  }
  return view
}

const OP_WORDS: Record<FilterOp, string> = {
  contains: 'contains',
  equals: 'is',
  not: 'is not',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤'
}

/** A filter in words for the status line: `status is paid`, `qty > 2`, `note is empty`. */
export function describeFilter(name: string, filter: ColumnFilter): string {
  if (filter.value === '') return `${name} ${filter.op === 'not' ? 'is not empty' : 'is empty'}`
  return `${name} ${OP_WORDS[filter.op]} ${filter.value}`
}

export type FindOptions = { caseSensitive: boolean }

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** A matcher for the find box: plain text, anywhere in a cell. Null for an empty query. */
export function findPattern(query: string, options: FindOptions): RegExp | null {
  if (!query) return null
  return new RegExp(escapeRegExp(query), options.caseSensitive ? 'g' : 'gi')
}

/**
 * Every cell that holds the query, in reading order, as `shownRow * columns + column`. Only the
 * rows of `view` are searched, the header among them.
 */
export function findMatches(
  grid: string[][],
  view: GridView,
  query: string,
  options: FindOptions
): number[] {
  const pattern = findPattern(query, options)
  const matches: number[] = []
  if (!pattern) return matches
  const columns = grid[0]?.length ?? 0
  const count = view ? view.length : grid.length
  for (let at = 0; at < count; at += 1) {
    const row = grid[view ? view[at] : at]
    if (!row) continue
    for (let c = 0; c < columns; c += 1) {
      pattern.lastIndex = 0
      if (pattern.test(row[c] ?? '')) matches.push(at * columns + c)
    }
  }
  return matches
}

/** The index of the first match at or after `position` (or before it, going back), wrapping. */
export function nextMatch(matches: number[], position: number, back = false): number {
  if (matches.length === 0) return -1
  let low = 0
  let high = matches.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (matches[mid] < position) low = mid + 1
    else high = mid
  }
  if (back) return low === 0 ? matches.length - 1 : low - 1
  return low === matches.length ? 0 : low
}

/** `cell` with every occurrence of the query replaced. The replacement is literal text. */
export function replaceInCell(
  cell: string,
  query: string,
  replacement: string,
  options: FindOptions
): string {
  const pattern = findPattern(query, options)
  return pattern ? cell.replace(pattern, () => replacement) : cell
}

/** Replaces the query in every shown cell; `cells` counts the cells that changed. */
export function replaceEverywhere(
  grid: string[][],
  view: GridView,
  query: string,
  replacement: string,
  options: FindOptions
): { grid: string[][]; cells: number } {
  const pattern = findPattern(query, options)
  if (!pattern) return { grid, cells: 0 }
  let cells = 0
  let next: string[][] | null = null
  const count = view ? view.length : grid.length
  for (let at = 0; at < count; at += 1) {
    const r = view ? view[at] : at
    const row = grid[r]
    if (!row) continue
    let copy: string[] | null = null
    for (let c = 0; c < row.length; c += 1) {
      const value = row[c].replace(pattern, () => replacement)
      if (value === row[c]) continue
      copy ??= [...row]
      copy[c] = value
      cells += 1
    }
    if (!copy) continue
    next ??= [...grid]
    next[r] = copy
  }
  return { grid: next ?? grid, cells }
}
