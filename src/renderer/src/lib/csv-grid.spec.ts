import { describe, expect, it } from 'vitest'
import { clampSel, sameCells, setCell, stepSel } from '@/lib/csv-grid'

const at = (r: number, c: number): { r0: number; c0: number; r1: number; c1: number } => ({
  r0: r,
  c0: c,
  r1: r,
  c1: c
})

describe('stepSel', () => {
  it('keeps Shift+Tab in the first column inside the grid', () => {
    expect(stepSel(at(2, 0), 0, -1, 5, 3)).toEqual(at(2, 0))
  })

  it('keeps Tab in the last column inside the grid', () => {
    expect(stepSel(at(2, 2), 0, 1, 5, 3)).toEqual(at(2, 2))
  })

  it('moves from the top-left of a range', () => {
    expect(stepSel({ r0: 3, c0: 2, r1: 1, c1: 0 }, 1, 0, 5, 3)).toEqual(at(2, 0))
  })

  it('extends from the far corner', () => {
    expect(stepSel({ r0: 1, c0: 1, r1: 1, c1: 1 }, 1, 1, 5, 3, true)).toEqual({
      r0: 1,
      c0: 1,
      r1: 2,
      c1: 2
    })
  })
})

describe('grid helpers', () => {
  it('copies only the edited row', () => {
    const rows = [
      ['a', 'b'],
      ['c', 'd']
    ]
    const next = setCell(rows, 1, 3, 'x')
    expect(next[0]).toBe(rows[0])
    expect(next[1]).toEqual(['c', 'd', '', 'x'])
    expect(rows[1]).toEqual(['c', 'd'])
  })

  it('compares rows by cell', () => {
    expect(sameCells(['a', 'b'], ['a', 'b'])).toBe(true)
    expect(sameCells(['a', 'b'], ['a', 'c'])).toBe(false)
    expect(sameCells(['a'], ['a', ''])).toBe(false)
  })

  it('clamps a selection to a smaller grid', () => {
    expect(clampSel({ r0: 9, c0: 9, r1: 2, c1: -1 }, 3, 2)).toEqual({ r0: 2, c0: 1, r1: 2, c1: 0 })
  })
})
