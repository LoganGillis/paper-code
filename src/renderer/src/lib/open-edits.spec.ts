import { describe, expect, it } from 'vitest'
import { commitOpenEdits, onCommitOpenEdits } from './open-edits'

describe('open edits', () => {
  it('commits every registered edit until it is removed', () => {
    const calls: string[] = []
    const offA = onCommitOpenEdits(() => calls.push('a'))
    const offB = onCommitOpenEdits(() => calls.push('b'))
    commitOpenEdits()
    expect(calls).toEqual(['a', 'b'])
    offA()
    commitOpenEdits()
    expect(calls).toEqual(['a', 'b', 'b'])
    offB()
    commitOpenEdits()
    expect(calls).toEqual(['a', 'b', 'b'])
  })
})
