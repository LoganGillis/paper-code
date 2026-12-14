import { describe, expect, it } from 'vitest'
import { formatStat, selectionStats } from '@/lib/csv-stats'

describe('selectionStats', () => {
  it('counts cells and totals the numbers', () => {
    const grid = [
      ['a', 'b'],
      ['1', '$1,200'],
      ['x', ''],
      ['-3', '0.5']
    ]
    const stats = selectionStats(grid, [1, 2, 3], 0, 1)
    expect(stats.cells).toBe(6)
    expect(stats.filled).toBe(5)
    expect(stats.numbers).toBe(4)
    expect(stats.sum).toBeCloseTo(1198.5)
    expect(stats.min).toBe(-3)
    expect(stats.max).toBe(1200)
    expect(stats.mean).toBeCloseTo(299.625)
  })

  it('has zeros when nothing is a number', () => {
    const stats = selectionStats([['a'], ['x']], [1], 0, 0)
    expect(stats).toMatchObject({ numbers: 0, sum: 0, min: 0, max: 0, mean: 0 })
  })
})

describe('formatStat', () => {
  it('groups thousands and drops float noise', () => {
    expect(formatStat(1234567.891234)).toBe('1,234,567.8912')
    expect(formatStat(0.1 + 0.2)).toBe('0.3')
    expect(formatStat(-1000)).toBe('-1,000')
    expect(formatStat(Infinity)).toBe('–')
  })
})
