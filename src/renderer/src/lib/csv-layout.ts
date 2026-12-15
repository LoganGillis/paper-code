export const ROW_HEIGHT = 28
export const HEADER_HEIGHT = 30
export const FILTER_HEIGHT = 28
export const MIN_COLUMN_WIDTH = 44
export const MAX_AUTO_WIDTH = 360
export const MAX_COLUMN_WIDTH = 1200
export const DEFAULT_COLUMN_WIDTH = 120

/** Room around a cell's text: its padding, its border, and a little air. */
const CELL_ROOM = 22
/** A header also holds its menu button. */
const HEADER_ROOM = 40

export type Measure = (text: string) => number

function clampWidth(width: number, max: number): number {
  return Math.round(Math.max(MIN_COLUMN_WIDTH, Math.min(max, width)))
}

/**
 * The width that shows a column's header and its longest cells. Only the `sample` longest
 * cells (by characters) of the first `rows` rows are measured, so a long table stays cheap.
 */
export function fitColumn(
  grid: string[][],
  column: number,
  measure: Measure,
  options: { rows?: number; sample?: number; max?: number } = {}
): number {
  const { rows = Infinity, sample = 8, max = MAX_COLUMN_WIDTH } = options
  const longest: string[] = []
  const last = Math.min(grid.length, rows + 1)
  for (let r = 1; r < last; r += 1) {
    const cell = grid[r]?.[column] ?? ''
    if (longest.length < sample) {
      longest.push(cell)
      continue
    }
    let shortest = 0
    for (let index = 1; index < longest.length; index += 1) {
      if (longest[index].length < longest[shortest].length) shortest = index
    }
    if (cell.length > longest[shortest].length) longest[shortest] = cell
  }
  let width = measure(grid[0]?.[column] ?? '') + HEADER_ROOM
  for (const cell of longest) width = Math.max(width, measure(cell) + CELL_ROOM)
  return clampWidth(width, max)
}

/** A first width for every column, from the header and the top of the table. */
export function autoWidths(grid: string[][], measure: Measure, rows = 200): number[] {
  const count = grid[0]?.length ?? 0
  return Array.from({ length: count }, (_, column) =>
    fitColumn(grid, column, measure, { rows, max: MAX_AUTO_WIDTH })
  )
}

/** Stored widths where there are any, automatic ones for the rest. */
export function resolveWidths(
  stored: Array<number | null>,
  grid: string[][],
  measure: Measure
): number[] {
  const count = grid[0]?.length ?? 0
  return Array.from({ length: count }, (_, column) => {
    const width = stored[column]
    return typeof width === 'number' && Number.isFinite(width)
      ? clampWidth(width, MAX_COLUMN_WIDTH)
      : fitColumn(grid, column, measure, { rows: 200, max: MAX_AUTO_WIDTH })
  })
}

/** `widths` after a resize of one column. */
export function withWidth(widths: number[], column: number, width: number): number[] {
  const next = [...widths]
  next[column] = clampWidth(width, MAX_COLUMN_WIDTH)
  return next
}

/** Where each column starts; the last entry is the total width. */
export function offsetsOf(widths: number[]): number[] {
  const offsets = [0]
  for (const width of widths) offsets.push(offsets[offsets.length - 1] + width)
  return offsets
}

/** The column that holds `x`, clamped to the first and last column. */
export function columnAt(offsets: number[], x: number): number {
  const count = offsets.length - 1
  if (count <= 0) return 0
  let low = 0
  let high = count - 1
  while (low < high) {
    const mid = (low + high + 1) >> 1
    if (offsets[mid] <= x) low = mid
    else high = mid - 1
  }
  return low
}

/** The columns `[from, to)` that cross the strip from `left` to `left + width`, plus `overscan`. */
export function columnRange(
  offsets: number[],
  left: number,
  width: number,
  overscan = 2
): [number, number] {
  const count = offsets.length - 1
  if (count <= 0) return [0, 0]
  const from = Math.max(0, columnAt(offsets, left) - overscan)
  const to = Math.min(count, columnAt(offsets, left + Math.max(0, width)) + 1 + overscan)
  return [from, to]
}

/** The rows `[from, to)` that cross the strip from `top` to `top + height`, plus `overscan`. */
export function rowRange(
  top: number,
  height: number,
  count: number,
  overscan = 8
): [number, number] {
  const from = Math.max(0, Math.min(count, Math.floor(top / ROW_HEIGHT) - overscan))
  const to = Math.min(count, Math.ceil((top + Math.max(0, height)) / ROW_HEIGHT) + overscan)
  return [from, Math.max(from, to)]
}

/**
 * The scroll offset that brings the span `start`…`start + size` inside a viewport of `extent`
 * scrolled to `offset`, moving as little as possible.
 */
export function revealOffset(offset: number, extent: number, start: number, size: number): number {
  if (start < offset) return start
  if (start + size > offset + extent) return size > extent ? start : start + size - extent
  return offset
}

/** Wide enough for the largest row number. */
export function gutterWidth(rowCount: number): number {
  return Math.max(40, 20 + String(Math.max(1, rowCount)).length * 8)
}

const KEY = 'paper.csvWidths.'

/** The column widths remembered for a page; `null` entries, and missing ones, are automatic. */
export function loadWidths(key: string | undefined): Array<number | null> {
  if (!key || typeof window === 'undefined') return []
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY + key) ?? 'null')
    if (!Array.isArray(parsed)) return []
    return parsed.map((value) =>
      typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
    )
  } catch {
    return []
  }
}

export function saveWidths(key: string | undefined, widths: number[]): void {
  if (!key || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(KEY + key, JSON.stringify(widths))
  } catch {
    // A full store only costs the remembered widths.
  }
}

let canvas: CanvasRenderingContext2D | null | undefined

/** Measures text in the grid's font. Without a canvas (tests), it estimates from the length. */
export function gridMeasure(
  font = '13px "Inter Variable", ui-sans-serif, system-ui, sans-serif'
): Measure {
  if (canvas === undefined) {
    canvas =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  }
  const context = canvas
  if (!context) return (text) => text.length * 7
  return (text) => {
    context.font = font
    return context.measureText(text).width
  }
}
