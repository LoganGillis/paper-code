import { describe, expect, it } from 'vitest'
import type { FolderNode, PageSummary, Space, SpaceTree } from '@shared/api'
import {
  fallbackRow,
  navigate,
  pastePlace,
  placeOf,
  reorderPlace,
  typeahead,
  visibleRows,
  type TreeClip,
  type TreeRow
} from './tree-nav'

function page(id: string, folderId: string | null, extra: Partial<PageSummary> = {}): PageSummary {
  return {
    id,
    title: id,
    type: 'markdown',
    folderId,
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: false,
    spellcheck: false,
    updatedAt: '',
    icon: 'FileText',
    iconColor: 'slate',
    ...extra
  }
}

function folder(
  id: string,
  parentId: string | null,
  folders: FolderNode[] = [],
  pages: PageSummary[] = []
): FolderNode {
  return {
    id,
    name: id,
    parentId,
    sortOrder: 0,
    icon: 'Folder',
    iconColor: 'slate',
    folders,
    pages
  }
}

function space(id: string): Space {
  return {
    id,
    name: id,
    icon: 'Folder',
    iconColor: 'slate',
    secretsExposed: false,
    createdAt: '',
    updatedAt: ''
  }
}

// S1: Data/ (Inner/ (deep), orders, sales), Welcome, Notes   S2: Other
const s1: SpaceTree = {
  space: space('S1'),
  folders: [
    folder(
      'Data',
      null,
      [folder('Inner', 'Data', [], [page('deep', 'Inner')])],
      [page('orders', 'Data'), page('sales', 'Data')]
    )
  ],
  pages: [page('Welcome', null), page('Notes', null)],
  archivedPages: [page('old', null, { archived: true })],
  trashedPages: []
}
const s2: SpaceTree = {
  space: space('S2'),
  folders: [],
  pages: [page('Other', null)],
  archivedPages: [],
  trashedPages: []
}
const trees = { S1: s1, S2: s2 }
const spaces = [space('S1'), space('S2')]

function rows(collapsed: string[] = [], open = ['S1', 'S2']): TreeRow[] {
  return visibleRows({
    spaces,
    trees,
    openSpaceIds: open,
    collapsed: new Set(collapsed),
    view: 'tree'
  })
}

const keys = (list: TreeRow[]): string[] => list.map((row) => row.key)

describe('visibleRows', () => {
  it('lists spaces, folders before pages, depth first', () => {
    expect(keys(rows())).toEqual([
      'space:S1',
      'folder:Data',
      'folder:Inner',
      'page:deep',
      'page:orders',
      'page:sales',
      'page:Welcome',
      'page:Notes',
      'space:S2',
      'page:Other'
    ])
    const deep = rows().find((row) => row.id === 'deep')
    expect(deep).toMatchObject({ level: 4, parent: 'folder:Inner', folderId: 'Inner' })
  })

  it('skips what sits in closed folders and spaces', () => {
    expect(keys(rows(['Data'], ['S1']))).toEqual([
      'space:S1',
      'folder:Data',
      'page:Welcome',
      'page:Notes',
      'space:S2'
    ])
  })

  it('shows the archive flat under each space', () => {
    const list = visibleRows({
      spaces,
      trees,
      openSpaceIds: ['S1'],
      collapsed: new Set(),
      view: 'archive'
    })
    expect(keys(list)).toEqual(['space:S1', 'page:old', 'space:S2'])
  })

  it('marks a folder with a locked page inside as locked', () => {
    const locked: SpaceTree = {
      ...s1,
      folders: [
        folder('Data', null, [folder('Inner', 'Data', [], [page('x', 'Inner', { locked: true })])])
      ]
    }
    const list = visibleRows({
      spaces: [space('S1')],
      trees: { S1: locked },
      openSpaceIds: ['S1'],
      collapsed: new Set(),
      view: 'tree'
    })
    expect(list.find((row) => row.id === 'Data')?.locked).toBe(true)
  })
})

describe('navigate', () => {
  const list = rows()
  it('moves up and down and stops at the ends', () => {
    expect(navigate(list, 'folder:Data', 'down')).toEqual({ focus: 'folder:Inner' })
    expect(navigate(list, 'folder:Data', 'up')).toEqual({ focus: 'space:S1' })
    expect(navigate(list, 'space:S1', 'up')).toBeNull()
    expect(navigate(list, 'page:Other', 'down')).toBeNull()
    expect(navigate(list, 'page:deep', 'home')).toEqual({ focus: 'space:S1' })
    expect(navigate(list, 'page:deep', 'end')).toEqual({ focus: 'page:Other' })
  })

  it('collapses or goes to the parent on Left, expands or goes in on Right', () => {
    expect(navigate(list, 'folder:Data', 'left')).toMatchObject({
      collapse: { key: 'folder:Data' }
    })
    expect(navigate(list, 'page:orders', 'left')).toEqual({ focus: 'folder:Data' })
    expect(navigate(list, 'folder:Data', 'right')).toEqual({ focus: 'folder:Inner' })
    expect(navigate(list, 'page:orders', 'right')).toBeNull()
    const closed = rows(['Data'])
    expect(navigate(closed, 'folder:Data', 'right')).toMatchObject({
      expand: { key: 'folder:Data' }
    })
  })

  it('starts at the top when nothing is focused', () => {
    expect(navigate(list, null, 'down')).toEqual({ focus: 'space:S1' })
    expect(navigate([], null, 'down')).toBeNull()
  })
})

describe('typeahead', () => {
  const list = rows()
  it('finds the next match after the focused row and wraps', () => {
    expect(typeahead(list, 'space:S1', 'o')).toBe('page:orders')
    expect(typeahead(list, 'page:orders', 'o')).toBe('page:Other')
    expect(typeahead(list, 'page:Other', 'o')).toBe('page:orders')
  })
  it('lets a longer prefix match the focused row again', () => {
    expect(typeahead(list, 'page:orders', 'or')).toBe('page:orders')
    expect(typeahead(list, 'page:orders', 'zz')).toBeNull()
  })
})

describe('places', () => {
  it('records where a row sits', () => {
    expect(placeOf(s1, 'page', 'orders')).toEqual({ parent: 'Data', beforeId: 'sales' })
    expect(placeOf(s1, 'page', 'Notes')).toEqual({ parent: null, beforeId: null })
    expect(placeOf(s1, 'folder', 'Inner')).toEqual({ parent: 'Data', beforeId: null })
    expect(placeOf(s1, 'page', 'missing')).toBeNull()
  })

  it('moves one step among siblings and stops at the ends', () => {
    expect(reorderPlace(s1, 'page', 'sales', -1)).toEqual({ parent: 'Data', beforeId: 'orders' })
    expect(reorderPlace(s1, 'page', 'orders', 1)).toEqual({ parent: 'Data', beforeId: null })
    expect(reorderPlace(s1, 'page', 'orders', -1)).toBeNull()
    expect(reorderPlace(s1, 'page', 'sales', 1)).toBeNull()
    expect(reorderPlace(s1, 'page', 'Welcome', 1)).toEqual({ parent: null, beforeId: null })
  })
})

describe('pastePlace', () => {
  const list = rows()
  const row = (key: string): TreeRow => list.find((item) => item.key === key)!
  const clip = (extra: Partial<TreeClip>): TreeClip => ({
    mode: 'copy',
    kind: 'page',
    id: 'Welcome',
    spaceId: 'S1',
    ...extra
  })

  it('pastes a page after the target page, into a folder, or at a space root', () => {
    expect(pastePlace(s1, clip({}), row('page:orders'))).toEqual({
      parent: 'Data',
      beforeId: 'sales'
    })
    expect(pastePlace(s1, clip({}), row('folder:Inner'))).toEqual({
      parent: 'Inner',
      beforeId: null
    })
    expect(pastePlace(s1, clip({}), row('space:S1'))).toEqual({ parent: null, beforeId: null })
  })

  it('skips the cut page itself when finding the next sibling', () => {
    expect(pastePlace(s1, clip({ mode: 'cut', id: 'sales' }), row('page:orders'))).toEqual({
      parent: 'Data',
      beforeId: null
    })
  })

  it('keeps pages and folders in their space', () => {
    expect(pastePlace(s1, clip({}), row('page:Other'))).toMatchObject({
      reason: expect.any(String)
    })
  })

  it('refuses a folder into itself or below it', () => {
    const data = clip({ kind: 'folder', id: 'Data' })
    expect(pastePlace(s1, data, row('folder:Inner'))).toEqual({
      reason: 'A folder cannot go inside itself.'
    })
    expect(pastePlace(s1, data, row('page:deep'))).toEqual({
      reason: 'A folder cannot go inside itself.'
    })
    expect(pastePlace(s1, data, row('folder:Data'))).toEqual({ parent: null, beforeId: null })
    expect(pastePlace(s1, { ...data, mode: 'cut' }, row('folder:Data'))).toEqual({ reason: '' })
  })

  it('refuses to move a locked page', () => {
    const locked = { ...s1, pages: [page('Welcome', null, { locked: true })] }
    expect(pastePlace(locked, clip({ mode: 'cut' }), row('space:S1'))).toEqual({
      reason: 'Unlock to move'
    })
    expect(pastePlace(locked, clip({ mode: 'copy' }), row('space:S1'))).toEqual({
      parent: null,
      beforeId: null
    })
  })
})

describe('fallbackRow', () => {
  it('moves to the row now in its place, else the one before', () => {
    const before = rows()
    const after = before.filter(
      (row) =>
        !['folder:Data', 'folder:Inner', 'page:deep', 'page:orders', 'page:sales'].includes(row.key)
    )
    expect(fallbackRow(before, after, 'folder:Data')).toBe('page:Welcome')
    expect(fallbackRow(before, before.slice(0, -1), 'page:Other')).toBe('space:S2')
  })
})
