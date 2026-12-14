import { describe, expect, it } from 'vitest'
import { $Table } from '@shared/helpers/table'
import { coerceCell } from '@shared/csv'
import {
  addRowNumbers,
  changeCase,
  clearCells,
  clearColumns,
  columnOrigins,
  deleteColumns,
  deleteRows,
  demoteHeader,
  duplicateColumns,
  duplicateRows,
  fillDown,
  fillRange,
  insertColumns,
  insertRows,
  moveColumns,
  moveRows,
  pasteBlock,
  promoteHeader,
  remapColumns,
  removeDuplicateRows,
  removeEmpty,
  setCells,
  sortRows,
  splitColumn,
  splitOrigins,
  transpose,
  trimAll,
  trimColumns,
  uniqueName,
  withCase
} from '@/lib/csv-ops'

const grid = (): string[][] => [
  ['name', 'qty', 'note'],
  ['b', '10', ' x '],
  ['a', '2', ''],
  ['c', '', 'y']
]

describe('columns', () => {
  it('inserts blank columns at an index', () => {
    expect(insertColumns([['a'], ['1']], 0, 2)).toEqual([
      ['', '', 'a'],
      ['', '', '1']
    ])
  })

  it('deletes a range but keeps one column', () => {
    expect(deleteColumns(grid(), 1, 2)).toEqual([['name'], ['b'], ['a'], ['c']])
    const one = [['a'], ['1']]
    expect(deleteColumns(one, 0, 0)).toBe(one)
  })

  it('duplicates columns with free header names', () => {
    const next = duplicateColumns(grid(), 0, 1)
    expect(next[0]).toEqual(['name', 'qty', 'name_2', 'qty_2', 'note'])
    expect(next[1]).toEqual(['b', '10', 'b', '10', ' x '])
  })

  it('moves columns and stops at the edges', () => {
    expect(moveColumns(grid(), 1, 1, 1)[0]).toEqual(['name', 'note', 'qty'])
    expect(moveColumns(grid(), 1, 2, -1)[0]).toEqual(['qty', 'note', 'name'])
    const g = grid()
    expect(moveColumns(g, 0, 0, -1)).toBe(g)
    expect(moveColumns(g, 2, 2, 1)).toBe(g)
  })

  it('splits a column at a delimiter', () => {
    const next = splitColumn(
      [
        ['full', 'x'],
        ['Ada Lovelace', '1'],
        ['Grace', '2']
      ],
      0,
      ' '
    )
    expect(next).toEqual([
      ['full', 'full_2', 'x'],
      ['Ada', 'Lovelace', '1'],
      ['Grace', '', '2']
    ])
    const flat = [['a'], ['b']]
    expect(splitColumn(flat, 0, ',')).toBe(flat)
  })

  it('names repeated headers like the CSV reader', () => {
    expect(uniqueName('a', ['a', 'a_2'])).toBe('a_3')
    expect(uniqueName('b', ['a'])).toBe('b')
  })
})

describe('sort', () => {
  it('sorts like $Table.sort: numbers by value, blanks last both ways', () => {
    expect(sortRows(grid(), 1, 'asc').map((row) => row[1])).toEqual(['qty', '2', '10', ''])
    expect(sortRows(grid(), 1, 'desc').map((row) => row[1])).toEqual(['qty', '10', '2', ''])
  })

  it('matches $Table.sort on mixed text', () => {
    const cells = ['a10', 'A2', '', '2024-01-05', '3', 'b', '2023-12-31', '-1', '1e3']
    const g = [['v'], ...cells.map((cell) => [cell])]
    const ours = sortRows(g, 0, 'asc')
      .slice(1)
      .map((row) => row[0])
    const theirs = new $Table(cells.map((cell, index) => ({ v: coerceCell(cell), index })))
      .sort('v', 'asc')
      .rows.map((row) => cells[row.index as number])
    expect(ours).toEqual(theirs)
  })

  it('returns the same grid when already in order', () => {
    const g = [['n'], ['1'], ['2']]
    expect(sortRows(g, 0, 'asc')).toBe(g)
  })
})

describe('cell edits by column', () => {
  it('fills blanks from above, only under the header', () => {
    const g = [['a'], ['1'], [''], [' '], ['2'], ['']]
    expect(fillDown(g, 0, 0).map((row) => row[0])).toEqual(['a', '1', '1', '1', '2', '2'])
  })

  it('fills only the listed rows', () => {
    const g = [['a'], ['1'], [''], ['']]
    expect(fillDown(g, 0, 0, [1, 3]).map((row) => row[0])).toEqual(['a', '1', '', '1'])
  })

  it('trims the header too', () => {
    const next = trimColumns([[' a '], [' 1 ']], 0, 0)
    expect(next).toEqual([['a'], ['1']])
  })

  it('changes case but not the header', () => {
    expect(changeCase([['Name'], ["o'neil-smith x"]], 0, 0, 'title')).toEqual([
      ['Name'],
      ["O'neil-Smith X"]
    ])
    expect(withCase('MiXed', 'lower')).toBe('mixed')
    expect(withCase('MiXed', 'upper')).toBe('MIXED')
  })

  it('clears columns under the header', () => {
    expect(clearColumns(grid(), 0, 0).map((row) => row[0])).toEqual(['name', '', '', ''])
  })

  it('clears and sets listed cells, the header when listed', () => {
    expect(clearCells(grid(), [0, 2], 0, 0).map((row) => row[0])).toEqual(['', 'b', '', 'c'])
    expect(setCells(grid(), [1], 1, 2, 'z')[1]).toEqual(['b', 'z', 'z'])
  })

  it('keeps untouched rows shared', () => {
    const g = grid()
    const next = trimColumns(g, 2, 2)
    expect(next[2]).toBe(g[2])
    expect(next[1]).not.toBe(g[1])
    expect(clearColumns([['a'], ['']], 0, 0)).toEqual([['a'], ['']])
  })
})

describe('rows', () => {
  it('inserts never above the header', () => {
    expect(insertRows(grid(), 0)[1]).toEqual(['', '', ''])
    expect(insertRows(grid(), 99, 2)).toHaveLength(6)
  })

  it('deletes rows but never the header', () => {
    expect(deleteRows(grid(), [0, 1, 3]).map((row) => row[0])).toEqual(['name', 'a'])
  })

  it('duplicates rows under the last one', () => {
    expect(duplicateRows(grid(), [1, 2]).map((row) => row[0])).toEqual([
      'name',
      'b',
      'a',
      'b',
      'a',
      'c'
    ])
  })

  it('moves rows above a target', () => {
    const g = grid()
    expect(moveRows(g, [3], 1).map((row) => row[0])).toEqual(['name', 'c', 'b', 'a'])
    expect(moveRows(g, [1], 4).map((row) => row[0])).toEqual(['name', 'a', 'c', 'b'])
    expect(moveRows(g, [1], 1)).toBe(g)
    expect(moveRows(g, [0], 3)).toBe(g)
  })
})

describe('tools', () => {
  it('removes duplicate rows', () => {
    const { grid: next, removed } = removeDuplicateRows([['a'], ['1'], ['1'], ['2'], ['1']])
    expect(removed).toBe(2)
    expect(next).toEqual([['a'], ['1'], ['2']])
  })

  it('removes empty rows and columns but keeps named columns', () => {
    const result = removeEmpty([
      ['a', '', 'c'],
      ['1', '', ''],
      ['', ' ', ''],
      ['2', '', '']
    ])
    expect(result.rows).toBe(1)
    expect(result.columns).toBe(1)
    expect(result.grid).toEqual([
      ['a', 'c'],
      ['1', ''],
      ['2', '']
    ])
  })

  it('trims everything and counts', () => {
    const result = trimAll([[' a'], ['b '], ['c']])
    expect(result.changed).toBe(2)
    expect(result.grid).toEqual([['a'], ['b'], ['c']])
  })

  it('transposes', () => {
    expect(
      transpose([
        ['k', 'v'],
        ['a', '1'],
        ['b', '2']
      ])
    ).toEqual([
      ['k', 'a', 'b'],
      ['v', '1', '2']
    ])
  })

  it('promotes and demotes the header', () => {
    const g = grid()
    expect(promoteHeader(g)[0]).toEqual(['b', '10', ' x '])
    expect(demoteHeader(g)[0]).toEqual(['col1', 'col2', 'col3'])
    expect(demoteHeader(g)[1]).toEqual(g[0])
  })

  it('adds a row-number column with a free name', () => {
    const next = addRowNumbers([['row'], ['x'], ['y']])
    expect(next).toEqual([
      ['row_2', 'row'],
      ['1', 'x'],
      ['2', 'y']
    ])
  })
})

describe('paste and fill', () => {
  it('pastes into target rows and widens', () => {
    const result = pasteBlock([['a'], ['1'], ['2']], [1, 2], 0, [['x', 'y'], ['z']], false)
    expect(result.grid).toEqual([
      ['a', ''],
      ['x', 'y'],
      ['z', '']
    ])
    expect(result.rows).toBe(2)
    expect(result.columns).toBe(2)
  })

  it('appends lines past the end, or clips them under a filter', () => {
    expect(pasteBlock([['a'], ['1']], [1], 0, [['x'], ['y']], true).grid).toEqual([
      ['a'],
      ['x'],
      ['y']
    ])
    const clipped = pasteBlock([['a'], ['1'], ['2']], [2], 0, [['x'], ['y']], false)
    expect(clipped.clipped).toBe(1)
    expect(clipped.grid).toEqual([['a'], ['1'], ['x']])
  })

  it('repeats a pattern with the fill handle', () => {
    const g = [
      ['a', 'b'],
      ['1', 'x'],
      ['2', ''],
      ['', ''],
      ['', '']
    ]
    const next = fillRange(g, { rows: [1, 2], c0: 0, c1: 0 }, { rows: [3, 4], c0: 0, c1: 1 })
    expect(next.slice(3)).toEqual([
      ['1', '1'],
      ['2', '2']
    ])
  })
})

describe('column origins', () => {
  it('tracks inserts, deletes, copies, and moves', () => {
    expect(columnOrigins(3, (g) => insertColumns(g, 1, 2))).toEqual([0, -1, -1, 1, 2])
    expect(columnOrigins(3, (g) => deleteColumns(g, 0, 1))).toEqual([2])
    expect(columnOrigins(3, (g) => duplicateColumns(g, 1, 1))).toEqual([0, 1, 1, 2])
    expect(columnOrigins(3, (g) => moveColumns(g, 0, 0, 1))).toEqual([1, 0, 2])
    expect(splitOrigins(3, 1, 3)).toEqual([0, 1, -1, -1, 2])
  })

  it('carries values through', () => {
    expect(remapColumns([10, 20, 30], [2, -1, 0], 0)).toEqual([30, 0, 10])
  })
})
