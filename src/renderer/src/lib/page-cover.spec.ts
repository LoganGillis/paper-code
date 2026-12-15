import { describe, expect, it } from 'vitest'
import { docCover } from '@/lib/page-cover'

describe('docCover', () => {
  it('reads the cover stored on a doc', () => {
    expect(docCover({ attrs: { cover: 'sky' } })).toBe('sky')
  })

  it('is null for a doc without one', () => {
    expect(docCover({})).toBeNull()
    expect(docCover({ attrs: { cover: null } })).toBeNull()
    expect(docCover(null)).toBeNull()
  })
})
