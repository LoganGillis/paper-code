import { describe, expect, it } from 'vitest'
import { $Table } from '@shared/helpers/table'
import { coerceCell } from '@shared/csv'
import {
  compareCells,
  describeFilter,
  filterRows,
  findMatches,
  matchesFilter,
  nextMatch,
  parseFilter,
  replaceEverywhere,
  replaceInCell
} from '@/lib/csv-filter'

const grid = [
  ['name', 'qty', 'status'],
  ['Ada', '3', 'paid'],
  ['Bob', '12', ''],
  ['Cy', '3.0', 'Paid'],
  ['Dee', '', 'refunded']
]

describe('parseFilter', () => {
  it('reads operators', () => {
    expect(parseFilter('  ')).toBeNull()
    expect(parseFilter('pa')).toEqual({ op: 'contains', value: 'pa' })
    expect(parseFilter('>= 3')).toEqual({ op: 'gte', value: '3' })
    expect(parseFilter('!=x')).toEqual({ op: 'not', value: 'x' })
    expect(parseFilter('<>x')).toEqual({ op: 'not', value: 'x' })
    expect(parseFilter('=')).toEqual({ op: 'equals', value: '' })
    expect(parseFilter('>')).toBeNull()
  })
})

describe('matchesFilter', () => {
  it('compares numbers by value and text case-insensitively', () => {
    expect(matchesFilter('3.0', { op: 'equals', value: '3' })).toBe(true)
    expect(matchesFilter('PAID', { op: 'equals', value: 'paid' })).toBe(true)
    expect(matchesFilter('12', { op: 'gt', value: '3' })).toBe(true)
    expect(matchesFilter('a10', { op: 'gt', value: 'a9' })).toBe(true)
    expect(matchesFilter('', { op: 'lt', value: '3' })).toBe(false)
    expect(matchesFilter('', { op: 'equals', value: '' })).toBe(true)
    expect(matchesFilter('x', { op: 'not', value: '' })).toBe(true)
  })

  it('orders cells the way $Table.sort does', () => {
    const cells = ['b', 'a10', 'A2', '3', '-1', '2024-02-01', '2024-01-31', '1e3', 'z']
    const theirs = new $Table(cells.map((cell) => ({ v: coerceCell(cell) })))
      .sort('v', 'asc')
      .rows.map((row) => String(row.v))
    const ours = [...cells].sort(compareCells).map((cell) => String(coerceCell(cell)))
    expect(ours).toEqual(theirs)
  })
})

describe('filterRows', () => {
  it('keeps the header and the rows that pass every filter', () => {
    expect(filterRows(grid, [null, null, null])).toBeNull()
    expect(filterRows(grid, [null, { op: 'gte', value: '3' }, null])).toEqual([0, 1, 2, 3])
    expect(
      filterRows(grid, [null, { op: 'equals', value: '3' }, { op: 'contains', value: 'paid' }])
    ).toEqual([0, 1, 3])
  })

  it('describes a filter', () => {
    expect(describeFilter('qty', { op: 'gt', value: '2' })).toBe('qty > 2')
    expect(describeFilter('note', { op: 'equals', value: '' })).toBe('note is empty')
  })
})

describe('find and replace', () => {
  it('finds cells in reading order, only in shown rows', () => {
    expect(findMatches(grid, null, 'paid', { caseSensitive: false })).toEqual([5, 11])
    expect(findMatches(grid, null, 'paid', { caseSensitive: true })).toEqual([5])
    expect(findMatches(grid, [0, 3], 'paid', { caseSensitive: false })).toEqual([5])
    expect(findMatches(grid, null, '', { caseSensitive: false })).toEqual([])
  })

  it('steps through matches and wraps', () => {
    const matches = [2, 5, 9]
    expect(nextMatch(matches, 0)).toBe(0)
    expect(nextMatch(matches, 6)).toBe(2)
    expect(nextMatch(matches, 10)).toBe(0)
    expect(nextMatch(matches, 2, true)).toBe(2)
    expect(nextMatch(matches, 5, true)).toBe(0)
    expect(nextMatch([], 1)).toBe(-1)
  })

  it('replaces literally, special characters included', () => {
    expect(replaceInCell('a.b.a', 'a', '$&$1', { caseSensitive: true })).toBe('$&$1.b.$&$1')
    expect(replaceInCell('x(1)', '(1)', '!', { caseSensitive: true })).toBe('x!')
  })

  it('replaces in shown rows and counts cells', () => {
    const result = replaceEverywhere(grid, [0, 1, 2], 'paid', 'done', { caseSensitive: false })
    expect(result.cells).toBe(1)
    expect(result.grid[1][2]).toBe('done')
    expect(result.grid[3]).toBe(grid[3])
  })
})
