import { describe, expect, it } from 'vitest'
import { SLASH_ITEMS } from '@/lib/slash-items'
import { SLASH_GROUPS, filterSlash, slashRank } from '@/lib/slash-menu'

const full = { compact: false, inCell: false, inColumn: false }
const titles = (query: string, place = full): string[] =>
  filterSlash(SLASH_ITEMS, query, place).map((item) => item.title)

describe('slash menu', () => {
  it('lists every group in order with no query', () => {
    const groups = [
      ...new Set(titles('').map((title) => SLASH_ITEMS.find((i) => i.title === title)!.group))
    ]
    expect(groups).toEqual([...SLASH_GROUPS])
  })

  it('gives every entry a hint and aliases, and unique titles', () => {
    for (const item of SLASH_ITEMS) {
      expect(item.hint.length, item.title).toBeGreaterThan(3)
      expect(item.aliases.length, item.title).toBeGreaterThan(0)
    }
    expect(new Set(SLASH_ITEMS.map((item) => item.title)).size).toBe(SLASH_ITEMS.length)
  })

  it('puts title matches before alias matches', () => {
    expect(titles('to')[0]).toBe('To-do list')
    expect(titles('todo')).toEqual(['To-do list'])
    expect(titles('to-do')[0]).toBe('To-do list')
    expect(titles('sub-page')[0]).toBe('Sub-page')
    expect(titles('h2')[0]).toBe('Heading 2')
    expect(titles('math').slice(0, 2)).toEqual(['Block equation', 'Inline equation'])
    expect(titles('warning')).toEqual(['Callout'])
    expect(titles('toggle h')[0]).toBe('Toggle heading 1')
  })

  it('matches words inside titles and groups', () => {
    expect(titles('list')).toContain('Bulleted list')
    expect(titles('list')).toContain('Toggle list')
    expect(titles('paper')).toContain('Sub-page')
    expect(titles('zzz')).toEqual([])
  })

  it('offers only what fits where the caret is', () => {
    const compact = titles('', { ...full, compact: true })
    expect(compact).toContain('Heading 1')
    expect(compact).not.toContain('Table')
    expect(compact).not.toContain('Runnable script')
    const cell = titles('', { ...full, inCell: true })
    expect(cell).toContain('Inline equation')
    expect(cell).toContain('Date')
    expect(cell).not.toContain('Table')
    expect(cell).not.toContain('Callout')
    expect(titles('col', { ...full, inColumn: true })).not.toContain('2 columns')
  })

  it('ranks an empty query as a match', () => {
    expect(slashRank(SLASH_ITEMS[0], '  ')).toBe(0)
  })
})
