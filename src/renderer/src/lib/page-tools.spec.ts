import { describe, expect, it } from 'vitest'
import { fullLabel, menuEntries, pageTools, SIDEBAR_TOOLS, type ToolPage } from './page-tools'

const base: ToolPage = {
  id: 'p1',
  spaceId: 's1',
  title: 'orders',
  type: 'csv',
  folderId: null,
  locked: false,
  archived: false,
  deleted: false,
  spellcheck: false
}

const keys = (page: ToolPage, place: 'page' | 'sidebar' | 'tab' | 'palette' = 'page'): string[] =>
  pageTools(page, { place }).map((item) => item.key)

describe('pageTools', () => {
  it('gives a CSV page every tool, destructive last', () => {
    const list = pageTools(base, { place: 'page' })
    expect(list.map((item) => item.key)).toEqual([
      'duplicate',
      'convert:json',
      'convert:markdown',
      'copy-as:csv',
      'copy-as:tsv',
      'copy-as:json',
      'copy-as:markdown-table',
      'copy-path',
      'copy-import',
      'export:csv',
      'export:tsv',
      'export:json',
      'export:markdown-table',
      'move',
      'info',
      'history',
      'lock',
      'spellcheck',
      'archive',
      'trash'
    ])
    expect(list.at(-1)?.destructive).toBe(true)
    const line = list.find((item) => item.key === 'copy-import')
    expect(line && fullLabel(line)).toBe('Copy $csv line')
    expect(line?.submenu).toBe('Copy as')
  })

  it('offers opening only away from the page itself', () => {
    expect(keys(base, 'page')).not.toContain('open-tab')
    expect(keys(base, 'sidebar').slice(0, 2)).toEqual(['open-tab', 'open-beside'])
    expect(keys(base, 'tab')).not.toContain('open-tab')
    expect(pageTools(base, { place: 'tab', current: true }).map((item) => item.key)).not.toContain(
      'open-beside'
    )
  })

  it('disables what a lock forbids, with the lock hint', () => {
    const list = pageTools({ ...base, locked: true }, { place: 'page' })
    const reason = (key: string): string | undefined =>
      list.find((item) => item.key === key)?.disabled
    expect(reason('move')).toBe('Unlock to move')
    expect(reason('archive')).toBe('Unlock to archive')
    expect(reason('trash')).toBe('Unlock to delete')
    expect(reason('spellcheck')).toBe('Unlock to change')
    expect(reason('convert:json')).toBeUndefined()
    expect(list.find((item) => item.key === 'lock')?.label).toBe('Unlock page')
  })

  it('gives an archived page Unarchive and a trashed one Restore and Delete forever', () => {
    expect(keys({ ...base, archived: true })).toContain('unarchive')
    const trashed = keys({ ...base, deleted: true })
    expect(trashed).toContain('restore')
    expect(trashed).toContain('purge')
    for (const key of ['duplicate', 'convert:json', 'move', 'lock', 'trash']) {
      expect(trashed).not.toContain(key)
    }
    expect(pageTools(base, { place: 'sidebar', showTrash: true }).at(-1)?.key).toBe('purge')
  })

  it('lets the Guide only be copied, and the desk nothing', () => {
    expect(keys({ ...base, id: 'paper:guide', type: 'markdown' })).toEqual([
      'copy-as:markdown',
      'copy-as:text'
    ])
    expect(keys({ ...base, id: 'paper:desk', type: 'markdown' }, 'tab')).toEqual([])
  })

  it('lets a guide sample table be converted, copied, and exported, but not changed', () => {
    const list = keys({ ...base, id: 'paper:guide:orders', locked: true })
    expect(list).toContain('convert:json')
    expect(list).toContain('export:csv')
    expect(list).toContain('info')
    for (const key of ['duplicate', 'move', 'lock', 'archive', 'trash', 'copy-path']) {
      expect(list).not.toContain(key)
    }
  })

  it('lets a run block page open its page and copy its source', () => {
    const block = { ...base, id: 'paper:block/p1/b1', type: 'javascript' as const }
    expect(keys(block, 'tab')).toEqual(['open-parent', 'copy-as:source'])
  })

  it('offers scripts both ways and run history', () => {
    const script = keys({ ...base, type: 'typescript' })
    expect(script).toContain('convert:javascript')
    expect(script).toContain('runs')
    expect(keys({ ...base, type: 'markdown' })).not.toContain('copy-import')
  })

  it('keeps sidebar tools to what its menus lack', () => {
    const list = pageTools(base, SIDEBAR_TOOLS).map((item) => item.key)
    expect(list).not.toContain('duplicate')
    expect(list).not.toContain('open-tab')
    expect(list).not.toContain('trash')
    expect(list).toContain('move')
  })
})

describe('menuEntries', () => {
  it('gathers submenus and separates groups', () => {
    const entries = menuEntries(pageTools(base, { place: 'page' }))
    expect(
      entries.map((entry) =>
        entry.kind === 'separator' ? '-' : entry.kind === 'submenu' ? entry.label : entry.item.key
      )
    ).toEqual([
      'duplicate',
      'Convert to',
      '-',
      'Copy as',
      '-',
      'Export as',
      '-',
      'move',
      '-',
      'info',
      'history',
      'lock',
      'spellcheck',
      '-',
      'archive',
      'trash'
    ])
  })

  it('shows a one-item submenu as a single named item', () => {
    const entries = menuEntries(pageTools({ ...base, type: 'typescript' }, { place: 'page' }))
    const single = entries.find(
      (entry) => entry.kind === 'item' && entry.item.key === 'convert:javascript'
    )
    expect(single?.kind === 'item' && single.item.label).toBe('Convert to JavaScript')
  })

  it('names items in full for the palette', () => {
    const item = pageTools(base, { place: 'palette' }).find((entry) => entry.key === 'copy-as:tsv')
    expect(item && fullLabel(item)).toBe('Copy as TSV')
  })
})
