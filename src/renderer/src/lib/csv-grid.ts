import { parseCsvGrid } from '@shared/csv'

/** A range of cells. Rows count what the grid shows, so row 0 is always the header. */
export type Sel = { r0: number; c0: number; r1: number; c1: number }

/**
 * The rows a grid shows: `null` for all of them, or the grid row behind each shown row. A view
 * always starts with the header (grid row 0).
 */
export type GridView = number[] | null

export function normalize(sel: Sel): Sel {
  return {
    r0: Math.min(sel.r0, sel.r1),
    c0: Math.min(sel.c0, sel.c1),
    r1: Math.max(sel.r0, sel.r1),
    c1: Math.max(sel.c0, sel.c1)
  }
}

export function gridFrom(content: string): string[][] {
  const parsed = parseCsvGrid(content)
  return parsed.length > 0 ? parsed : [['', '']]
}

export function cloneGrid(rows: string[][]): string[][] {
  return rows.map((row) => [...row])
}

export function ensureSize(rows: string[][], rowCount: number, colCount: number): string[][] {
  const next = rows.map((row) => {
    const copy = [...row]
    while (copy.length < colCount) copy.push('')
    return copy.slice(0, colCount)
  })
  while (next.length < rowCount) next.push(Array.from({ length: colCount }, () => ''))
  return next
}

/** `rows` with one cell changed. Only that row is copied, so the others keep their identity. */
export function setCell(rows: string[][], r: number, c: number, value: string): string[][] {
  const next = [...rows]
  const row = [...(next[r] ?? [])]
  while (row.length <= c) row.push('')
  row[c] = value
  next[r] = row
  return next
}

export function columnLabel(index: number): string {
  let value = index
  let label = ''
  do {
    label = String.fromCharCode(65 + (value % 26)) + label
    value = Math.floor(value / 26) - 1
  } while (value >= 0)
  return label
}

/** How many rows the grid shows, header included. */
export function viewLength(rows: string[][], view: GridView): number {
  return view ? view.length : rows.length
}

/** The grid row behind shown row `at`. */
export function gridRow(view: GridView, at: number): number {
  return view ? (view[at] ?? -1) : at
}

/** The grid rows behind the shown rows `from`…`to`, in the order shown. */
export function gridRows(view: GridView, from: number, to: number): number[] {
  if (view) return view.slice(from, to + 1)
  const rows: number[] = []
  for (let r = from; r <= to; r += 1) rows.push(r)
  return rows
}

/** The selected cells as tab-separated lines, the way spreadsheets paste them. */
export function selectionText(rows: string[][], box: Sel, view: GridView = null): string {
  return gridRows(view, box.r0, box.r1)
    .map((r) => (rows[r] ?? []).slice(box.c0, box.c1 + 1).join('\t'))
    .join('\n')
}

export function sameCells(a: string[], b: string[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false
  return true
}

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(max, value))
}

/** `sel` moved inside a grid of `rowCount` × `colCount`. */
export function clampSel(sel: Sel, rowCount: number, colCount: number): Sel {
  const lastR = Math.max(0, rowCount - 1)
  const lastC = Math.max(0, colCount - 1)
  return {
    r0: clamp(sel.r0, lastR),
    c0: clamp(sel.c0, lastC),
    r1: clamp(sel.r1, lastR),
    c1: clamp(sel.c1, lastC)
  }
}

/**
 * The selection after an arrow, Tab, or Enter step of `dr` rows and `dc` columns, kept inside
 * the grid. With `extend`, the far corner moves and the anchor stays.
 */
export function stepSel(
  sel: Sel,
  dr: number,
  dc: number,
  rowCount: number,
  colCount: number,
  extend = false
): Sel {
  const box = normalize(sel)
  const r = clamp((extend ? sel.r1 : box.r0) + dr, Math.max(0, rowCount - 1))
  const c = clamp((extend ? sel.c1 : box.c0) + dc, Math.max(0, colCount - 1))
  return extend ? { ...sel, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c }
}

/** One cell selected. */
export function cellSel(r: number, c: number): Sel {
  return { r0: r, c0: c, r1: r, c1: c }
}

/** Where a new grid starts: the first cell under the header, or the header when it has no rows. */
export function firstSel(rowCount: number): Sel {
  return cellSel(rowCount > 1 ? 1 : 0, 0)
}

/** True when the selection covers every row under the header in its columns. */
export function isColumnSel(sel: Sel, rowCount: number): boolean {
  const box = normalize(sel)
  return rowCount > 1 && box.r0 <= 1 && box.r1 === rowCount - 1
}

/** True when the selection covers every column in its rows. */
export function isRowSel(sel: Sel, colCount: number): boolean {
  const box = normalize(sel)
  return box.c0 === 0 && box.c1 === colCount - 1
}
