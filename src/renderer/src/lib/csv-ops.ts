import { coerceCell } from '@shared/csv'
import { $Table } from '@shared/helpers/table'

/**
 * Edits to a CSV grid. Row 0 is the header. Each returns a new grid that shares the rows it did
 * not change, or the same grid when there was nothing to do, so callers can skip the undo step.
 */
export type Grid = string[][]

export type CaseMode = 'upper' | 'lower' | 'title'

function widthOf(grid: Grid): number {
  return grid[0]?.length ?? 0
}

function isBlank(cell: string | undefined): boolean {
  return cell === undefined || cell.trim() === ''
}

function blanks(count: number): string[] {
  return Array.from({ length: count }, () => '')
}

/** `base`, or `base_2`, `base_3`, … when it is taken: the names a repeated CSV header gets. */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const used = new Set<string>()
  for (const name of taken) used.add(name.trim())
  if (!used.has(base)) return base
  for (let suffix = 2; ; suffix += 1) {
    const next = `${base}_${suffix}`
    if (!used.has(next)) return next
  }
}

/**
 * Rewrites the cells in columns `from`…`to`. `rows` lists the grid rows to touch; without it,
 * every row under the header (and the header too with `header`).
 */
function mapCells(
  grid: Grid,
  rows: number[] | null,
  from: number,
  to: number,
  change: (cell: string) => string,
  header = false
): Grid {
  let next: Grid | null = null
  const visit = (r: number): void => {
    const row = grid[r]
    if (!row) return
    let copy: string[] | null = null
    const last = Math.min(to, row.length - 1)
    for (let c = Math.max(0, from); c <= last; c += 1) {
      const value = change(row[c])
      if (value === row[c]) continue
      copy ??= [...row]
      copy[c] = value
    }
    if (!copy) return
    next ??= [...grid]
    next[r] = copy
  }
  if (rows) {
    if (header && !rows.includes(0)) visit(0)
    for (const r of rows) if (r > 0 || header) visit(r)
  } else {
    for (let r = header ? 0 : 1; r < grid.length; r += 1) visit(r)
  }
  return next ?? grid
}

export function insertColumns(grid: Grid, at: number, count = 1): Grid {
  if (count <= 0) return grid
  return grid.map((row) => {
    const next = [...row]
    next.splice(at, 0, ...blanks(count))
    return next
  })
}

/** Removes columns `from`…`to`. A grid keeps at least one column. */
export function deleteColumns(grid: Grid, from: number, to: number): Grid {
  const width = widthOf(grid)
  const first = Math.max(0, from)
  const last = Math.min(to, width - 1)
  if (last < first || last - first + 1 >= width) return grid
  return grid.map((row) => row.filter((_, index) => index < first || index > last))
}

/** Copies columns `from`…`to` to their right. The copies get the next free header name. */
export function duplicateColumns(grid: Grid, from: number, to: number): Grid {
  if (to < from || widthOf(grid) === 0) return grid
  const taken = [...(grid[0] ?? [])]
  return grid.map((row, r) => {
    const copy = row.slice(from, to + 1)
    if (r === 0) {
      copy.forEach((name, index) => {
        if (isBlank(name)) return
        copy[index] = uniqueName(name.trim(), taken)
        taken.push(copy[index])
      })
    }
    const next = [...row]
    next.splice(to + 1, 0, ...copy)
    return next
  })
}

/** Moves columns `from`…`to` one place left (`-1`) or right (`1`). */
export function moveColumns(grid: Grid, from: number, to: number, delta: -1 | 1): Grid {
  if (delta < 0 ? from <= 0 : to >= widthOf(grid) - 1) return grid
  return grid.map((row) => {
    const next = [...row]
    const block = next.splice(from, to - from + 1)
    next.splice(from + delta, 0, ...block)
    return next
  })
}

/**
 * Sorts the rows under the header by one column, with `$Table.sort` itself: numbers in value
 * order, text case-insensitively with digit runs as numbers (so ISO dates sort by date), blanks
 * last in both directions, ties in their old order.
 */
export function sortRows(grid: Grid, column: number, direction: 'asc' | 'desc'): Grid {
  if (grid.length < 3) return grid
  const [header, ...body] = grid
  const keyed = body.map((row, index) => ({ value: coerceCell(row[column] ?? ''), index }))
  const order = new $Table(keyed).sort('value', direction).rows.map((row) => row.index as number)
  if (order.every((from, to) => from === to)) return grid
  return [header, ...order.map((index) => body[index])]
}

/** Gives each blank cell the value above it. `rows` limits this to those rows, in that order. */
export function fillDown(grid: Grid, from: number, to: number, rows: number[] | null = null): Grid {
  let next: Grid | null = null
  const above: Array<string | undefined> = []
  const visit = (r: number): void => {
    const row = grid[r]
    if (!row || r === 0) return
    let copy: string[] | null = null
    const last = Math.min(to, row.length - 1)
    for (let c = Math.max(0, from); c <= last; c += 1) {
      if (!isBlank(row[c])) {
        above[c] = row[c]
        continue
      }
      const value = above[c]
      if (value === undefined || value === row[c]) continue
      copy ??= [...row]
      copy[c] = value
    }
    if (!copy) return
    next ??= [...grid]
    next[r] = copy
  }
  if (rows) for (const r of rows) visit(r)
  else for (let r = 1; r < grid.length; r += 1) visit(r)
  return next ?? grid
}

/** Trims the cells in columns `from`…`to`, the header name included. */
export function trimColumns(
  grid: Grid,
  from: number,
  to: number,
  rows: number[] | null = null
): Grid {
  return mapCells(grid, rows, from, to, (cell) => cell.trim(), true)
}

const WORD_START = /(^|[^\p{L}\p{N}'’])(\p{L})/gu

export function withCase(text: string, mode: CaseMode): string {
  if (mode === 'upper') return text.toUpperCase()
  if (mode === 'lower') return text.toLowerCase()
  return text
    .toLowerCase()
    .replace(WORD_START, (_, before: string, letter: string) => before + letter.toUpperCase())
}

/** Changes the case of the cells under the header in columns `from`…`to`. */
export function changeCase(
  grid: Grid,
  from: number,
  to: number,
  mode: CaseMode,
  rows: number[] | null = null
): Grid {
  return mapCells(grid, rows, from, to, (cell) => withCase(cell, mode))
}

/** Empties the cells under the header in columns `from`…`to`. */
export function clearColumns(
  grid: Grid,
  from: number,
  to: number,
  rows: number[] | null = null
): Grid {
  return mapCells(grid, rows, from, to, () => '')
}

/** Empties columns `from`…`to` of the listed rows; the header counts when it is listed. */
export function clearCells(grid: Grid, rows: number[], from: number, to: number): Grid {
  return mapCells(grid, rows, from, to, () => '', rows.includes(0))
}

/** Writes `value` into columns `from`…`to` of the listed rows. */
export function setCells(
  grid: Grid,
  rows: number[],
  from: number,
  to: number,
  value: string
): Grid {
  return mapCells(grid, rows, from, to, () => value, rows.includes(0))
}

/**
 * Splits a column at each `delimiter` into as many columns as its longest cell needs. Parts are
 * trimmed; the new columns take the header's next free names. Unchanged when no cell splits.
 */
export function splitColumn(grid: Grid, column: number, delimiter: string): Grid {
  if (!delimiter || column < 0 || column >= widthOf(grid)) return grid
  const parts = grid.map((row, r) =>
    r === 0 ? [row[column] ?? ''] : (row[column] ?? '').split(delimiter).map((part) => part.trim())
  )
  const count = parts.reduce((max, list) => Math.max(max, list.length), 1)
  if (count === 1) return grid
  const header = grid[0] ?? []
  const base = (header[column] ?? '').trim()
  const taken = [...header]
  const names = [header[column] ?? '']
  for (let index = 1; index < count; index += 1) {
    const name = base ? uniqueName(base, taken) : ''
    taken.push(name)
    names.push(name)
  }
  return grid.map((row, r) => {
    const cells = r === 0 ? names : Array.from({ length: count }, (_, i) => parts[r][i] ?? '')
    const next = [...row]
    next.splice(column, 1, ...cells)
    return next
  })
}

/** Adds `count` empty rows before grid row `at` (never above the header). */
export function insertRows(grid: Grid, at: number, count = 1): Grid {
  if (count <= 0) return grid
  const width = Math.max(1, widthOf(grid))
  const next = [...grid]
  const index = Math.max(1, Math.min(at, grid.length))
  next.splice(index, 0, ...Array.from({ length: count }, () => blanks(width)))
  return next
}

/** Removes the listed rows. The header stays. */
export function deleteRows(grid: Grid, rows: number[]): Grid {
  const gone = new Set(rows.filter((r) => r > 0 && r < grid.length))
  if (gone.size === 0) return grid
  return grid.filter((_, index) => !gone.has(index))
}

/** Copies the listed rows, in order, to just under the last of them. */
export function duplicateRows(grid: Grid, rows: number[]): Grid {
  const picked = rows.filter((r) => r > 0 && r < grid.length)
  if (picked.length === 0) return grid
  const next = [...grid]
  next.splice(Math.max(...picked) + 1, 0, ...picked.map((r) => [...grid[r]]))
  return next
}

/** Moves the listed rows, kept in order, to just above what is now grid row `before`. */
export function moveRows(grid: Grid, rows: number[], before: number): Grid {
  const picked = new Set(rows.filter((r) => r > 0 && r < grid.length))
  if (picked.size === 0) return grid
  const target = Math.max(1, Math.min(before, grid.length))
  const moving = [...picked].sort((a, b) => a - b).map((r) => grid[r])
  const next: Grid = []
  grid.forEach((row, index) => {
    if (index === target) next.push(...moving)
    if (!picked.has(index)) next.push(row)
  })
  if (target >= grid.length) next.push(...moving)
  return next.every((row, index) => row === grid[index]) ? grid : next
}

/** Drops every row under the header that repeats an earlier one cell for cell. */
export function removeDuplicateRows(grid: Grid): { grid: Grid; removed: number } {
  const seen = new Set<string>()
  const next = grid.filter((row, index) => {
    if (index === 0) return true
    const key = JSON.stringify(row)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const removed = grid.length - next.length
  return { grid: removed > 0 ? next : grid, removed }
}

/**
 * Drops the rows under the header whose cells are all blank, and the columns that are blank all
 * the way down, header included. A named column with no values yet is kept.
 */
export function removeEmpty(grid: Grid): { grid: Grid; rows: number; columns: number } {
  const kept = grid.filter((row, index) => index === 0 || row.some((cell) => !isBlank(cell)))
  const width = widthOf(grid)
  const used: boolean[] = Array.from({ length: width }, () => false)
  for (const row of kept) row.forEach((cell, c) => (used[c] ||= !isBlank(cell)))
  // A grid keeps one column even when every cell is blank.
  if (!used.some(Boolean) && width > 0) used[0] = true
  const columns = used.filter((value) => !value).length
  const rows = grid.length - kept.length
  if (rows === 0 && columns === 0) return { grid, rows, columns }
  const next = columns > 0 ? kept.map((row) => row.filter((_, c) => used[c])) : kept
  return { grid: next, rows, columns }
}

/** Trims every cell; `changed` counts the cells that had space to lose. */
export function trimAll(grid: Grid): { grid: Grid; changed: number } {
  let changed = 0
  const next = mapCells(
    grid,
    null,
    0,
    widthOf(grid) - 1,
    (cell) => {
      const trimmed = cell.trim()
      if (trimmed !== cell) changed += 1
      return trimmed
    },
    true
  )
  return { grid: next, changed }
}

/** Rows become columns: the header row turns into the first column. */
export function transpose(grid: Grid): Grid {
  const width = widthOf(grid)
  if (grid.length === 0 || width === 0 || (grid.length === 1 && width === 1)) return grid
  return Array.from({ length: width }, (_, c) => grid.map((row) => row[c] ?? ''))
}

/** Drops the header so the first row under it becomes the header. */
export function promoteHeader(grid: Grid): Grid {
  return grid.length > 1 ? grid.slice(1) : grid
}

/** Puts a new header (`col1`, `col2`, …) on top, so the old header becomes the first row. */
export function demoteHeader(grid: Grid): Grid {
  const width = widthOf(grid)
  if (width === 0) return grid
  return [Array.from({ length: width }, (_, index) => `col${index + 1}`), ...grid]
}

/** Adds a first column, `row`, numbering the rows under the header from 1. */
export function addRowNumbers(grid: Grid): Grid {
  if (grid.length === 0) return grid
  const name = uniqueName('row', grid[0])
  return grid.map((row, index) => [index === 0 ? name : String(index), ...row])
}

export type PasteResult = {
  grid: Grid
  /** Rows and columns the pasted block covers, for the selection afterwards. */
  rows: number
  columns: number
  /** Lines that found no row to land in (a filter is hiding the rest). */
  clipped: number
}

/**
 * Writes `block` into the grid with its top-left cell at column `column` of the first target
 * row. `targets` lists the grid rows to fill, in order; with `append`, lines past the last one
 * become new rows at the end, and the grid widens when the block reaches past its last column.
 */
export function pasteBlock(
  grid: Grid,
  targets: number[],
  column: number,
  block: string[][],
  append: boolean
): PasteResult {
  const lines = append ? block : block.slice(0, targets.length)
  const blockWidth = lines.reduce((max, line) => Math.max(max, line.length), 0)
  if (lines.length === 0 || blockWidth === 0) {
    return { grid, rows: 0, columns: 0, clipped: block.length - lines.length }
  }
  const width = Math.max(widthOf(grid), column + blockWidth)
  const next: Grid =
    width > widthOf(grid) ? grid.map((row) => [...row, ...blanks(width - row.length)]) : [...grid]
  lines.forEach((line, index) => {
    let r = targets[index]
    if (r === undefined) {
      r = next.length
      next.push(blanks(width))
    }
    const row = [...next[r]]
    line.forEach((cell, offset) => {
      row[column + offset] = cell
    })
    next[r] = row
  })
  return {
    grid: next,
    rows: lines.length,
    columns: blockWidth,
    clipped: block.length - lines.length
  }
}

/**
 * Repeats the cells of `source` across `dest` (the fill handle). Both list their grid rows in
 * order; the pattern starts again at the top-left of `dest`.
 */
export function fillRange(
  grid: Grid,
  source: { rows: number[]; c0: number; c1: number },
  dest: { rows: number[]; c0: number; c1: number }
): Grid {
  const patternRows = source.rows.length
  const patternCols = source.c1 - source.c0 + 1
  if (patternRows === 0 || patternCols <= 0) return grid
  const next = [...grid]
  let changed = false
  dest.rows.forEach((r, i) => {
    const from = grid[source.rows[i % patternRows]] ?? []
    const row = [...(grid[r] ?? [])]
    for (let c = dest.c0; c <= dest.c1; c += 1) {
      const value = from[source.c0 + ((c - dest.c0) % patternCols)] ?? ''
      while (row.length <= c) row.push('')
      if (row[c] !== value) changed = true
      row[c] = value
    }
    next[r] = row
  })
  return changed ? next : grid
}

/**
 * Where each column after a column edit came from: the old index, or -1 for a new column. `edit`
 * must only add, drop, copy, or reorder columns (insert, delete, duplicate, move).
 */
export function columnOrigins(width: number, edit: (grid: Grid) => Grid): number[] {
  const marks = Array.from({ length: width }, (_, index) => String(index))
  const after = edit([blanks(width), marks])[1] ?? []
  return after.map((mark) => (mark === '' ? -1 : Number(mark)))
}

/** Per-column settings (widths, filters) carried through a column edit. */
export function remapColumns<T>(values: readonly T[], origins: number[], fresh: T): T[] {
  return origins.map((from) => (from >= 0 && from < values.length ? values[from] : fresh))
}

/** The origins after {@link splitColumn} turned `column` into `count` columns. */
export function splitOrigins(width: number, column: number, count: number): number[] {
  const origins: number[] = []
  for (let index = 0; index < width; index += 1) {
    if (index !== column) origins.push(index)
    else for (let part = 0; part < count; part += 1) origins.push(part === 0 ? index : -1)
  }
  return origins
}
