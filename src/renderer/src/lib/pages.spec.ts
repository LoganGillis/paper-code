import { describe, expect, it } from 'vitest'
import type { FolderNode, PageSummary, SpaceTree } from '@shared/api'
import {
  folderInTree,
  folderWithin,
  pageState,
  pagesInFolder,
  patchTreePage,
  spaceOfFolder,
  spaceOfPage
} from './pages'

const page = (id: string, updatedAt = 'a', folderId: string | null = null): PageSummary =>
  ({ id, updatedAt, folderId }) as PageSummary
const folder = (id: string, pages: PageSummary[], folders: FolderNode[] = []): FolderNode =>
  ({ id, pages, folders }) as unknown as FolderNode
const tree = (id: string, parts: Partial<SpaceTree>): SpaceTree =>
  ({
    space: { id },
    folders: [],
    pages: [],
    archivedPages: [],
    trashedPages: [],
    ...parts
  }) as unknown as SpaceTree

const trees = {
  S1: tree('S1', {
    pages: [page('root')],
    folders: [folder('F1', [page('inF1')], [folder('F2', [page('inF2')])])],
    archivedPages: [page('old'), page('shelved', 'a', 'F2')]
  }),
  S2: tree('S2', { folders: [folder('G1', [])], trashedPages: [page('binned')] })
}

describe('tree lookups', () => {
  it('finds the space of pages anywhere, including archive and trash', () => {
    expect(spaceOfPage(trees, 'inF2')).toBe('S1')
    expect(spaceOfPage(trees, 'old')).toBe('S1')
    expect(spaceOfPage(trees, 'binned')).toBe('S2')
    expect(spaceOfPage(trees, 'nope')).toBeUndefined()
  })

  it('finds the space of nested folders', () => {
    expect(spaceOfFolder(trees, 'F2')).toBe('S1')
    expect(spaceOfFolder(trees, 'G1')).toBe('S2')
    expect(spaceOfFolder(trees, 'nope')).toBeUndefined()
  })

  it('knows when a folder sits inside another', () => {
    expect(folderWithin(trees, 'F1', 'F1')).toBe(true)
    expect(folderWithin(trees, 'F1', 'F2')).toBe(true)
    expect(folderWithin(trees, 'F2', 'F1')).toBe(false)
    expect(folderWithin(trees, 'F1', 'G1')).toBe(false)
  })

  it('checks a folder against one space only', () => {
    expect(folderInTree(trees.S1, 'F2')).toBe(true)
    expect(folderInTree(trees.S2, 'F2')).toBe(false)
    expect(folderInTree(undefined, 'F2')).toBe(false)
  })

  it('lists every page a folder trash takes, archived ones too', () => {
    expect(pagesInFolder(trees, 'F1')).toEqual(['inF1', 'inF2', 'shelved'])
    expect(pagesInFolder(trees, 'F2')).toEqual(['inF2', 'shelved'])
    expect(pagesInFolder(trees, 'G1')).toEqual([])
  })

  it('tells live, archived, trashed, and missing pages apart', () => {
    expect(pageState(trees, 'inF1')).toBe('live')
    expect(pageState(trees, 'old')).toBe('archived')
    expect(pageState(trees, 'binned')).toBe('trashed')
    expect(pageState(trees, 'nope')).toBe('missing')
  })
})

describe('patchTreePage', () => {
  it('patches a nested page and keeps untouched branches', () => {
    const next = patchTreePage(trees.S1, 'inF2', { updatedAt: 'b' })
    expect(next).not.toBe(trees.S1)
    expect(next.folders[0]?.folders[0]?.pages[0]?.updatedAt).toBe('b')
    expect(next.pages).toBe(trees.S1.pages)
    expect(trees.S1.folders[0]?.folders[0]?.pages[0]?.updatedAt).toBe('a')
  })

  it('returns the same tree when the page is not in it', () => {
    expect(patchTreePage(trees.S1, 'nope', { updatedAt: 'b' })).toBe(trees.S1)
  })
})
