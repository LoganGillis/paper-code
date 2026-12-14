import { describe, expect, it } from 'vitest'
import { wordAt } from '@/lib/spell-word'

describe('wordAt', () => {
  it('finds the word around an offset', () => {
    expect(wordAt('Helo wrld', 2)).toEqual({ from: 0, to: 4, word: 'Helo' })
    expect(wordAt('Helo wrld', 7)).toEqual({ from: 5, to: 9, word: 'wrld' })
  })

  it('takes the word that ends at the offset', () => {
    expect(wordAt('ab cd', 2)?.word).toBe('ab')
    expect(wordAt('ab cd', 3)?.word).toBe('cd')
  })

  it('keeps inner apostrophes and drops quotes around the word', () => {
    expect(wordAt("don't", 1)?.word).toBe("don't")
    expect(wordAt("'quoted'", 3)).toEqual({ from: 1, to: 7, word: 'quoted' })
  })

  it('handles letters beyond ASCII', () => {
    expect(wordAt('café crème', 8)?.word).toBe('crème')
  })

  it('ignores numbers and blanks', () => {
    expect(wordAt('2026', 2)).toBeNull()
    expect(wordAt('a  b', 2)).toBeNull()
  })
})
