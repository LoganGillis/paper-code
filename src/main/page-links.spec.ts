import { describe, expect, it } from 'vitest'
import { remapPageIds } from './page-links'

const doc = (...content: unknown[]): string => JSON.stringify({ type: 'doc', content })
const text = (value: string): unknown => ({ type: 'text', text: value })

describe('remapPageIds', () => {
  const ids = new Map([
    ['a', 'A2'],
    ['b', 'B2']
  ])

  it('rewrites pageId on links, CSV and chart embeds, and script runs', () => {
    const before = doc(
      { type: 'paragraph', content: [text('see '), { type: 'pageLink', attrs: { pageId: 'a' } }] },
      { type: 'csvEmbed', attrs: { pageId: 'b' } },
      { type: 'chartEmbed', attrs: { pageId: 'a', kind: 'bar', x: 'region', y: 'qty' } },
      { type: 'scriptRun', attrs: { pageId: 'b' } },
      { type: 'pageLink', attrs: { pageId: 'elsewhere' } }
    )
    const after = JSON.parse(remapPageIds(before, ids))
    expect(after.content[0].content[1].attrs.pageId).toBe('A2')
    expect(after.content[1].attrs.pageId).toBe('B2')
    expect(after.content[2].attrs).toEqual({ pageId: 'A2', kind: 'bar', x: 'region', y: 'qty' })
    expect(after.content[3].attrs.pageId).toBe('B2')
    expect(after.content[4].attrs.pageId).toBe('elsewhere')
  })

  it('never touches text, even text that spells out an id', () => {
    const short = new Map([['a', 'ZZZ']])
    const before = doc({
      type: 'paragraph',
      content: [text('a banana and a pageId'), { type: 'pageLink', attrs: { pageId: 'a' } }]
    })
    const after = JSON.parse(remapPageIds(before, short))
    expect(after.content[0].content[0].text).toBe('a banana and a pageId')
    expect(after.content[0].content[1].attrs.pageId).toBe('ZZZ')
  })

  it('ignores a pageId on any other node or mark', () => {
    const before = doc({
      type: 'paragraph',
      attrs: { pageId: 'a' },
      content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { pageId: 'a' } }] }]
    })
    expect(remapPageIds(before, ids)).toBe(before)
  })

  it('returns anything that is not a doc unchanged', () => {
    expect(remapPageIds('a,b\n1,2', ids)).toBe('a,b\n1,2')
    expect(remapPageIds('{"pageId":"a"}', ids)).toBe('{"pageId":"a"}')
    expect(remapPageIds('{"type":"doc","pageId":', ids)).toBe('{"type":"doc","pageId":')
    expect(remapPageIds('', ids)).toBe('')
  })
})
