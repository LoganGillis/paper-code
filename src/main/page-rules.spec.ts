import { describe, expect, it, vi } from 'vitest'
import {
  assertEditable,
  assertFolderInSpace,
  assertNotLocked,
  assertTypeChange,
  folderSubtree,
  RECENT_VERSIONS,
  shouldSnapshot,
  trashFolderTree,
  uniqueTitle,
  VERSION_GAP_MS,
  versionsToList,
  versionsToPrune
} from './page-rules'

const locked = {
  title: 'T',
  content: 'c',
  description: 'd',
  type: 'json',
  locked: true,
  icon: 'FileText',
  iconColor: 'slate',
  archived: false,
  spellcheck: true
}

describe('assertEditable', () => {
  it('blocks content, title, description, and type changes on a locked page', () => {
    expect(() => assertEditable(locked, { content: 'x' })).toThrow(/locked/)
    expect(() => assertEditable(locked, { title: 'x' })).toThrow(/locked/)
    expect(() => assertEditable(locked, { description: 'x' })).toThrow(/locked/)
    expect(() => assertEditable(locked, { type: 'csv' })).toThrow(/locked/)
  })

  it('refuses to unlock and edit in one call', () => {
    expect(() => assertEditable(locked, { locked: false, content: 'x' })).toThrow(/on its own/)
    expect(() => assertEditable(locked, { locked: false, title: 'x' })).toThrow(/on its own/)
    expect(() => assertEditable(locked, { locked: false, icon: 'Star' })).toThrow(/on its own/)
    expect(() => assertEditable(locked, { locked: false, archived: true })).toThrow(/on its own/)
  })

  it('blocks icon, colour, archive, and spellcheck changes on a locked page', () => {
    expect(() => assertEditable(locked, { archived: true })).toThrow(/locked/)
    expect(() => assertEditable(locked, { icon: 'Star' })).toThrow(/locked/)
    expect(() => assertEditable(locked, { iconColor: 'red' })).toThrow(/locked/)
    expect(() => assertEditable(locked, { spellcheck: false })).toThrow(/locked/)
    expect(() => assertEditable(locked, { icon: 'FileText', archived: false })).not.toThrow()
  })

  it('allows unlocking, unchanged saves, and unlocked pages', () => {
    expect(() => assertEditable(locked, { locked: false })).not.toThrow()
    expect(() => assertEditable(locked, { locked: false, content: 'c' })).not.toThrow()
    expect(() => assertEditable(locked, { content: 'c' })).not.toThrow()
    expect(() => assertEditable({ ...locked, locked: false }, { content: 'x' })).not.toThrow()
  })

  it('refuses to lock a page in the trash', () => {
    const trashed = { ...locked, locked: false, deletedAt: new Date() }
    expect(() => assertEditable(trashed, { locked: true })).toThrow(
      'Restore this page from the trash before locking it.'
    )
    expect(() => assertEditable({ ...trashed, deletedAt: null }, { locked: true })).not.toThrow()
  })
})

describe('assertNotLocked', () => {
  it('names the page and the action', () => {
    expect(() => assertNotLocked({ title: 'Notes', locked: true }, 'delete')).toThrow(
      '"Notes" is locked. Unlock it to delete.'
    )
    expect(() => assertNotLocked({ title: 'Notes', locked: true }, 'move')).toThrow(
      /Unlock it to move/
    )
    expect(() => assertNotLocked({ title: 'Notes', locked: true }, 'purge')).toThrow(
      /Unlock it to delete forever/
    )
    expect(() => assertNotLocked({ title: 'Notes', locked: false }, 'delete')).not.toThrow()
  })
})

describe('assertTypeChange', () => {
  it('allows JS ↔ TS only', () => {
    expect(() => assertTypeChange('javascript', 'typescript')).not.toThrow()
    expect(() => assertTypeChange('markdown', 'csv')).toThrow()
    expect(() => assertTypeChange('json', 'javascript')).toThrow()
    expect(() => assertTypeChange('__proto__', 'json')).toThrow()
  })
})

describe('uniqueTitle', () => {
  it('numbers default titles that are taken', () => {
    expect(uniqueTitle('Data', [])).toBe('Data')
    expect(uniqueTitle('Data', ['data'])).toBe('Data 2')
    expect(uniqueTitle('Data', ['Data', 'Data 2', 'Data 4'])).toBe('Data 3')
  })
})

describe('folder delete', () => {
  const folders = [
    { id: 'a', parentId: null },
    { id: 'b', parentId: 'a' },
    { id: 'c', parentId: 'b' },
    { id: 'z', parentId: null }
  ]

  it('collects nested subfolders', () => {
    expect(folderSubtree(folders, 'a')).toEqual(['a', 'b', 'c'])
  })

  it('trashes pages before removing folders', async () => {
    const calls: string[] = []
    const tx = {
      folder: {
        findUniqueOrThrow: vi.fn(async () => ({ id: 'a', spaceId: 's', name: 'Top' })),
        findMany: vi.fn(async () => folders),
        deleteMany: vi.fn(async () => calls.push('folders'))
      },
      page: {
        findFirst: vi.fn(async () => null),
        updateMany: vi.fn(async () => calls.push('pages'))
      }
    }
    const now = new Date(0)
    await trashFolderTree(tx, 'a', now)
    expect(tx.page.updateMany).toHaveBeenNthCalledWith(1, {
      where: { folderId: { in: ['a', 'b', 'c'] }, deletedAt: null },
      data: { deletedAt: now, archived: false, folderId: null }
    })
    expect(tx.folder.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'b', 'c'] } } })
    expect(calls).toEqual(['pages', 'pages', 'folders'])
  })

  it('refuses before touching anything when a page inside is locked', async () => {
    const tx = {
      folder: {
        findUniqueOrThrow: vi.fn(async () => ({ id: 'a', spaceId: 's', name: 'Top' })),
        findMany: vi.fn(async () => folders),
        deleteMany: vi.fn(async () => undefined)
      },
      page: {
        findFirst: vi.fn(async () => ({ title: 'Plan' })),
        updateMany: vi.fn(async () => undefined)
      }
    }
    await expect(trashFolderTree(tx, 'a', new Date())).rejects.toThrow(
      '"Top" has a locked page, "Plan". Unlock it to delete the folder.'
    )
    expect(tx.page.findFirst).toHaveBeenCalledWith({
      where: { folderId: { in: ['a', 'b', 'c'] }, locked: true, deletedAt: null },
      select: { title: true }
    })
    expect(tx.page.updateMany).not.toHaveBeenCalled()
    expect(tx.folder.deleteMany).not.toHaveBeenCalled()
  })
})

describe('assertFolderInSpace', () => {
  it('accepts a folder in the same space and rejects any other', () => {
    expect(() => assertFolderInSpace({ spaceId: 's' }, 's', 'page')).not.toThrow()
    expect(() => assertFolderInSpace({ spaceId: 'other' }, 's', 'page')).toThrow(
      'A page can only go into a folder in the same space.'
    )
    expect(() => assertFolderInSpace({ spaceId: 'other' }, 's', 'folder')).toThrow(
      'A folder can only go into a folder in the same space.'
    )
    expect(() => assertFolderInSpace(null, 's', 'page')).toThrow(/no longer exists/)
  })
})

describe('shouldSnapshot', () => {
  const now = new Date('2026-06-01T12:00:00Z')
  const page = { title: 'T', content: 'new', description: '' }
  const last = (ageMs: number, content = 'old'): Parameters<typeof shouldSnapshot>[0] => ({
    title: 'T',
    content,
    description: '',
    createdAt: new Date(now.getTime() - ageMs)
  })

  it('waits the gap after the last version while typing, whatever changed', () => {
    expect(shouldSnapshot(last(1_000), page, false, now)).toBe(false)
    expect(shouldSnapshot(last(VERSION_GAP_MS - 1), page, false, now)).toBe(false)
    expect(shouldSnapshot(last(VERSION_GAP_MS), page, false, now)).toBe(true)
    expect(shouldSnapshot(null, page, false, now)).toBe(true)
  })

  it('saves at once when forced, but never twice the same text', () => {
    expect(shouldSnapshot(last(1_000), page, true, now)).toBe(true)
    expect(shouldSnapshot(last(1_000, 'new'), page, true, now)).toBe(false)
    expect(shouldSnapshot(last(60_000, 'new'), page, false, now)).toBe(false)
  })
})

describe('versionsToPrune', () => {
  const now = new Date('2026-06-01T12:00:00Z')
  const at = (ms: number, id = String(ms)): { id: string; createdAt: Date } => ({
    id,
    createdAt: new Date(now.getTime() - ms)
  })

  it('keeps the newest versions untouched', () => {
    const versions = Array.from({ length: RECENT_VERSIONS }, (_, i) => at(i * 1000))
    expect(versionsToPrune(versions, now)).toEqual([])
  })

  it('thins older versions to one an hour this week and one a day before', () => {
    const recent = Array.from({ length: RECENT_VERSIONS }, (_, i) => at(i * 1000))
    const hour = 60 * 60 * 1000
    const day = 24 * hour
    const older = [
      at(10 * hour + 1, 'h10-newest'),
      at(10 * hour + 2, 'h10-older'),
      at(11 * hour + 1, 'h11'),
      at(9 * day + 1, 'd9-newest'),
      at(9 * day + 2 * hour, 'd9-older'),
      at(10 * day + 1, 'd10')
    ]
    // Shuffled input: the order of the rows does not matter.
    const drop = versionsToPrune([...older.reverse(), ...recent], now)
    expect(drop.sort()).toEqual(['d9-older', 'h10-older'])
  })

  it('drops old versions in an hour the newest ones already cover', () => {
    const recent = Array.from({ length: RECENT_VERSIONS }, (_, i) => at(i * 10, `r${i}`))
    const drop = versionsToPrune([...recent, at(RECENT_VERSIONS * 10 + 5, 'same-hour')], now)
    expect(drop).toEqual(['same-hour'])
  })
})

describe('versionsToList', () => {
  it('lists the newest versions, then one an hour and one a day, newest first', () => {
    const now = new Date('2026-06-01T12:00:00Z')
    const minute = 60 * 1000
    const versions = Array.from({ length: 2000 }, (_, i) => ({
      id: `v${i}`,
      createdAt: new Date(now.getTime() - i * 10 * minute)
    }))
    const listed = versionsToList(versions, now)
    expect(listed).toHaveLength(120)
    expect(listed.slice(0, 50)).toEqual(versions.slice(0, 50).map((version) => version.id))
    const ages = listed.map((id) => Number(id.slice(1)) * 10 * minute)
    expect(Math.max(...ages)).toBeGreaterThan(3 * 24 * 60 * minute)
    expect(versionsToList(versions.slice(0, 3), now)).toEqual(['v0', 'v1', 'v2'])
  })
})
