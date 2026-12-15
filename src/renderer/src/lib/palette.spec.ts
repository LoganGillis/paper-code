import { describe, expect, it } from 'vitest'
import type { PageSummary, SpaceTree } from '@shared/api'
import {
  folderHits,
  matchScore,
  paletteHits,
  parsePaletteQuery,
  pushRecent,
  rankCommands,
  rankPages,
  tabsToClose
} from './palette'

const summary = (id: string, title: string, updatedAt = '2026-01-01'): PageSummary => ({
  id,
  title,
  type: 'markdown',
  folderId: null,
  sortOrder: 0,
  archived: false,
  deletedAt: null,
  locked: false,
  spellcheck: false,
  icon: 'FileText',
  iconColor: 'slate',
  updatedAt
})

const tree: SpaceTree = {
  space: {
    id: 's1',
    name: 'Workshop',
    icon: 'Box',
    iconColor: 'slate',
    secretsExposed: false,
    createdAt: '',
    updatedAt: ''
  },
  pages: [summary('welcome', 'Welcome', '2026-01-03')],
  folders: [
    {
      id: 'f1',
      name: 'Data',
      parentId: null,
      sortOrder: 0,
      icon: 'Folder',
      iconColor: 'slate',
      pages: [summary('orders', 'orders', '2026-01-02'), summary('notes', 'Order notes')],
      folders: [
        {
          id: 'f2',
          name: 'Raw',
          parentId: 'f1',
          sortOrder: 0,
          icon: 'Folder',
          iconColor: 'slate',
          pages: [summary('dump', 'dump')],
          folders: []
        }
      ]
    }
  ],
  archivedPages: [],
  trashedPages: []
}

describe('palette', () => {
  it('reads a leading > as commands only', () => {
    expect(parsePaletteQuery('> theme')).toEqual({ commandsOnly: true, text: 'theme' })
    expect(parsePaletteQuery(' orders ')).toEqual({ commandsOnly: false, text: 'orders' })
  })

  it('collects pages and folders with their paths', () => {
    expect(paletteHits({ s1: tree }).map((hit) => [hit.page.id, hit.path])).toEqual([
      ['welcome', 'Workshop'],
      ['orders', 'Workshop / Data'],
      ['notes', 'Workshop / Data'],
      ['dump', 'Workshop / Data / Raw']
    ])
    expect(folderHits({ s1: tree }).map((hit) => [hit.name, hit.path])).toEqual([
      ['Data', 'Workshop'],
      ['Raw', 'Workshop / Data']
    ])
  })

  it('scores a name start above a word start above a middle, and needs every word', () => {
    expect(matchScore('ord', 'orders')).toBeGreaterThan(matchScore('ord', 'Big orders'))
    expect(matchScore('ord', 'Big orders')).toBeGreaterThan(matchScore('ord', 'record'))
    expect(matchScore('data ord', 'orders', 'Workshop / Data')).toBeGreaterThan(0)
    expect(matchScore('zebra ord', 'orders', 'Workshop')).toBe(0)
  })

  it('lists recent pages first with no query, then recently edited', () => {
    const hits = paletteHits({ s1: tree })
    expect(rankPages(hits, '', ['dump']).map((hit) => hit.page.id)).toEqual([
      'dump',
      'welcome',
      'orders',
      'notes'
    ])
  })

  it('ranks by match, recent winning ties, and caps the list', () => {
    const hits = paletteHits({ s1: tree })
    expect(rankPages(hits, 'ord', []).map((hit) => hit.page.id)).toEqual(['orders', 'notes'])
    expect(rankPages(hits, 'raw', []).map((hit) => hit.page.id)).toEqual(['dump'])
    expect(rankPages(hits, '', [], 2)).toHaveLength(2)
  })

  it('stays fast with thousands of pages', () => {
    const many = Array.from({ length: 5000 }, (_, index) => ({
      page: summary(`p${index}`, `Page ${index}`),
      spaceId: 's1',
      spaceName: 'Workshop',
      path: 'Workshop'
    }))
    const start = performance.now()
    expect(rankPages(many, 'page 49', [], 30)).toHaveLength(30)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('keeps recent ids unique and short', () => {
    expect(pushRecent(['a', 'b', 'c'], 'b', 3)).toEqual(['b', 'a', 'c'])
    expect(pushRecent(['a', 'b', 'c'], 'd', 3)).toEqual(['d', 'a', 'b'])
  })

  it('ranks commands by label, then keywords, in their own order otherwise', () => {
    const commands = [
      { id: 'a', label: 'Dark theme', keywords: 'appearance' },
      { id: 'b', label: 'Light theme', keywords: 'appearance' },
      { id: 'c', label: 'Show the archive' }
    ]
    expect(rankCommands(commands, '').map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(rankCommands(commands, 'light').map((item) => item.id)).toEqual(['b'])
    expect(rankCommands(commands, 'appear').map((item) => item.id)).toEqual(['a', 'b'])
  })
})

describe('tabsToClose', () => {
  const tabs = ['paper:desk', 'a', 'b', 'c', 'd'].map((pageId) => ({ pageId, spaceId: 's1' }))

  it('closes others, to the right, or all, keeping the desk and pinned tabs', () => {
    expect(tabsToClose(tabs, 'b', 'others', [])).toEqual(['a', 'c', 'd'])
    expect(tabsToClose(tabs, 'b', 'right', [])).toEqual(['c', 'd'])
    expect(tabsToClose(tabs, 'b', 'all', ['d'])).toEqual(['a', 'b', 'c'])
    expect(tabsToClose(tabs, 'b', 'others', ['a'])).toEqual(['c', 'd'])
    expect(tabsToClose(tabs, 'missing', 'right', [])).toEqual([])
  })
})
