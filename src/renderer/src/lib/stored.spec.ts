import { describe, expect, it } from 'vitest'
import { readIdList, readTabRef, readTabRefs } from './stored'

describe('stored layout', () => {
  it('keeps well-formed tabs once each', () => {
    const raw = JSON.stringify([
      { pageId: 'a', spaceId: 's' },
      { pageId: 'a', spaceId: 's' },
      { pageId: 5, spaceId: 's' },
      null,
      'b',
      { pageId: 'c', spaceId: 's', extra: true }
    ])
    expect(readTabRefs(raw)).toEqual([
      { pageId: 'a', spaceId: 's' },
      { pageId: 'c', spaceId: 's' }
    ])
  })

  it('reads anything else as no tabs', () => {
    expect(readTabRefs(null)).toEqual([])
    expect(readTabRefs('not json')).toEqual([])
    expect(readTabRefs('{"pageId":"a","spaceId":"s"}')).toEqual([])
  })

  it('reads one tab or null', () => {
    expect(readTabRef('{"pageId":"a","spaceId":"s"}')).toEqual({ pageId: 'a', spaceId: 's' })
    expect(readTabRef('[1]')).toBeNull()
    expect(readTabRef('{"pageId":""}')).toBeNull()
  })

  it('reads id lists without junk', () => {
    expect(readIdList('["a","a",3,"",null,"b"]')).toEqual(['a', 'b'])
    expect(readIdList('{"a":1}')).toEqual([])
    expect(readIdList(null)).toEqual([])
  })
})
