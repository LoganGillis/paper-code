import { describe, expect, it } from 'vitest'
import {
  MAX_AUTO_WIDTH,
  MIN_COLUMN_WIDTH,
  ROW_HEIGHT,
  columnAt,
  columnRange,
  fitColumn,
  gutterWidth,
  offsetsOf,
  resolveWidths,
  revealOffset,
  rowRange,
  withWidth
} from '@/lib/csv-layout'

const measure = (text: string): number => text.length * 10

describe('widths', () => {
  it('fits the header and the longest cells', () => {
    const grid = [['id'], ['1'], ['a much longer cell'], ['x']]
    expect(fitColumn(grid, 0, measure)).toBe(18 * 10 + 22)
    expect(fitColumn([['h'], ['']], 0, measure)).toBe(MIN_COLUMN_WIDTH + 6)
  })

  it('caps automatic widths but keeps stored ones', () => {
    const grid = [
      ['a', 'b'],
      ['x'.repeat(100), 'y']
    ]
    const widths = resolveWidths([null, 500], grid, measure)
    expect(widths[0]).toBe(MAX_AUTO_WIDTH)
    expect(widths[1]).toBe(500)
  })

  it('clamps a resize', () => {
    expect(withWidth([100, 100], 1, 2)).toEqual([100, MIN_COLUMN_WIDTH])
  })
})

describe('virtual ranges', () => {
  const offsets = offsetsOf([100, 50, 200, 100])

  it('finds columns by x', () => {
    expect(offsets).toEqual([0, 100, 150, 350, 450])
    expect(columnAt(offsets, -5)).toBe(0)
    expect(columnAt(offsets, 120)).toBe(1)
    expect(columnAt(offsets, 150)).toBe(2)
    expect(columnAt(offsets, 9999)).toBe(3)
  })

  it('lists the columns in view with overscan', () => {
    expect(columnRange(offsets, 120, 50, 0)).toEqual([1, 3])
    expect(columnRange(offsets, 0, 1000, 2)).toEqual([0, 4])
  })

  it('lists the rows in view', () => {
    expect(rowRange(0, ROW_HEIGHT * 10, 1000, 0)).toEqual([0, 10])
    expect(rowRange(ROW_HEIGHT * 995, ROW_HEIGHT * 10, 1000, 2)).toEqual([993, 1000])
    expect(rowRange(0, 100, 0)).toEqual([0, 0])
  })

  it('scrolls as little as needed to reveal', () => {
    expect(revealOffset(100, 200, 150, 20)).toBe(100)
    expect(revealOffset(100, 200, 50, 20)).toBe(50)
    expect(revealOffset(100, 200, 310, 20)).toBe(130)
    expect(revealOffset(0, 50, 100, 200)).toBe(100)
  })

  it('widens the gutter for long row numbers', () => {
    expect(gutterWidth(9)).toBe(40)
    expect(gutterWidth(1_000_000)).toBe(76)
  })
})
