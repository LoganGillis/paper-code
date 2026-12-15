import { parseNumber } from '@/lib/chart-data'

export type SelectionStats = {
  /** Cells in the selection. */
  cells: number
  /** Cells that are not blank. */
  filled: number
  /** Cells that read as numbers; the sums below cover only these. */
  numbers: number
  sum: number
  min: number
  max: number
  mean: number
}

/**
 * Counts and totals for columns `c0`…`c1` of the listed grid rows. Numbers are read the way the
 * chart reads them, so `$1,200` counts.
 */
export function selectionStats(
  grid: string[][],
  rows: number[],
  c0: number,
  c1: number
): SelectionStats {
  let filled = 0
  let numbers = 0
  let sum = 0
  let min = Infinity
  let max = -Infinity
  for (const r of rows) {
    const row = grid[r]
    if (!row) continue
    for (let c = c0; c <= c1; c += 1) {
      const cell = row[c]
      if (cell === undefined || cell.trim() === '') continue
      filled += 1
      const value = parseNumber(cell)
      if (value === null) continue
      numbers += 1
      sum += value
      if (value < min) min = value
      if (value > max) max = value
    }
  }
  return {
    cells: rows.length * Math.max(0, c1 - c0 + 1),
    filled,
    numbers,
    sum,
    min: numbers > 0 ? min : 0,
    max: numbers > 0 ? max : 0,
    mean: numbers > 0 ? sum / numbers : 0
  }
}

/** A total for the status line: grouped thousands, at most four decimals, no float noise. */
export function formatStat(value: number): string {
  if (!Number.isFinite(value)) return '–'
  const rounded = Number(value.toFixed(4))
  const [whole, fraction] = String(Math.abs(rounded)).split('.')
  if (whole.includes('e')) return String(rounded)
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${rounded < 0 ? '-' : ''}${grouped}${fraction ? `.${fraction}` : ''}`
}
