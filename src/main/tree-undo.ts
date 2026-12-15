import { z } from 'zod'
import type { Tx } from './db'
import type { TrashedFolder, TrashedFolderRow } from '../shared/api'
import { ICON_COLOR_IDS, ICON_NAMES, normalizeColor, normalizeIcon } from '../shared/icons'
import { assertFolderInSpace, folderSubtree } from './page-rules'

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
const date = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date')

/** The input of `folders.restore`: only what `folders.delete` could have returned. */
export const trashedFolderInput = z.object({
  spaceId: id,
  folders: z
    .array(
      z.object({
        id,
        // As stored: an imported folder's name may be longer than a typed one.
        name: z.string().max(500),
        icon: z.enum(ICON_NAMES),
        iconColor: z.enum(ICON_COLOR_IDS),
        parentId: id.nullable(),
        sortOrder: z.number().int(),
        createdAt: date
      })
    )
    .min(1)
    .max(10_000),
  pages: z
    .array(
      z.object({
        id,
        folderId: id,
        sortOrder: z.number().int(),
        archived: z.boolean(),
        trashed: z.boolean(),
        updatedAt: date
      })
    )
    .max(100_000)
})

const NOT_RESTORABLE = 'This folder cannot be put back.'

function chunks<T>(items: T[], size = 500): T[][] {
  const out: T[][] = []
  for (let start = 0; start < items.length; start += size)
    out.push(items.slice(start, start + size))
  return out
}

/** Records a folder, its subfolders, and where every page under them sits. Read it before trashing. */
export async function snapshotFolderTree(tx: Tx, folderId: string): Promise<TrashedFolder> {
  const folder = await tx.folder.findUnique({ where: { id: folderId } })
  if (!folder) throw new Error('That folder no longer exists.')
  const all = await tx.folder.findMany({ where: { spaceId: folder.spaceId } })
  const byId = new Map(all.map((item) => [item.id, item]))
  const ids = folderSubtree(all, folder.id)
  const folders = ids.map((item): TrashedFolderRow => {
    const row = byId.get(item)!
    return {
      id: row.id,
      name: row.name,
      icon: normalizeIcon(row.icon, 'Folder'),
      iconColor: normalizeColor(row.iconColor),
      parentId: row.parentId,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt.toISOString()
    }
  })
  const pages: TrashedFolder['pages'] = []
  for (const chunk of chunks(ids)) {
    const rows = await tx.page.findMany({
      where: { folderId: { in: chunk } },
      select: {
        id: true,
        folderId: true,
        sortOrder: true,
        archived: true,
        deletedAt: true,
        updatedAt: true
      },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }]
    })
    for (const row of rows) {
      pages.push({
        id: row.id,
        folderId: row.folderId!,
        sortOrder: row.sortOrder,
        archived: row.archived,
        trashed: row.deletedAt != null,
        updatedAt: row.updatedAt.toISOString()
      })
    }
  }
  return { spaceId: folder.spaceId, folders, pages }
}

/**
 * Puts back what `snapshotFolderTree` recorded: the same folder rows, and each page that is still
 * where the trash left it (in the trash, at the space root). A page purged since is counted as
 * `missing`; one restored or moved since stays where it is. Refuses, before changing anything,
 * when the space or the folder's old parent is gone or any of the folders already exists.
 */
export async function restoreFolderTree(
  tx: Tx,
  input: TrashedFolder
): Promise<{ pages: number; missing: number }> {
  const space = await tx.space.findUnique({ where: { id: input.spaceId }, select: { id: true } })
  if (!space) throw new Error('That space no longer exists.')

  const [root, ...nested] = input.folders
  const known = new Set([root.id])
  if (root.parentId === root.id) throw new Error(NOT_RESTORABLE)
  for (const folder of nested) {
    // Parents come first, so a list with a cycle or a second root never gets past here.
    if (!folder.parentId || !known.has(folder.parentId) || known.has(folder.id)) {
      throw new Error(NOT_RESTORABLE)
    }
    known.add(folder.id)
  }
  if (input.pages.some((page) => !known.has(page.folderId))) throw new Error(NOT_RESTORABLE)
  if (new Set(input.pages.map((page) => page.id)).size !== input.pages.length) {
    throw new Error(NOT_RESTORABLE)
  }

  for (const chunk of chunks([...known])) {
    const taken = await tx.folder.findFirst({ where: { id: { in: chunk } }, select: { id: true } })
    if (taken) throw new Error('That folder is already back.')
  }
  if (root.parentId) {
    assertFolderInSpace(
      await tx.folder.findUnique({ where: { id: root.parentId } }),
      space.id,
      'folder'
    )
  }

  const rows = new Map<
    string,
    { spaceId: string; folderId: string | null; deletedAt: Date | null }
  >()
  for (const chunk of chunks(input.pages.map((page) => page.id))) {
    const found = await tx.page.findMany({
      where: { id: { in: chunk } },
      select: { id: true, spaceId: true, folderId: true, deletedAt: true }
    })
    for (const row of found) rows.set(row.id, row)
  }
  for (const row of rows.values()) {
    if (row.spaceId !== space.id) throw new Error(NOT_RESTORABLE)
  }

  for (const folder of input.folders) {
    await tx.folder.create({
      data: {
        id: folder.id,
        name: folder.name,
        icon: folder.icon,
        iconColor: folder.iconColor,
        sortOrder: folder.sortOrder,
        createdAt: new Date(folder.createdAt),
        spaceId: space.id,
        parentId: folder.parentId
      }
    })
  }

  let pages = 0
  let missing = 0
  for (const page of input.pages) {
    const row = rows.get(page.id)
    if (!row) {
      missing += 1
      continue
    }
    if (!row.deletedAt || row.folderId !== null) continue
    const updatedAt = new Date(page.updatedAt)
    if (page.trashed) {
      await tx.page.update({ where: { id: page.id }, data: { folderId: page.folderId, updatedAt } })
      continue
    }
    await tx.page.update({
      where: { id: page.id },
      data: {
        folderId: page.folderId,
        sortOrder: page.sortOrder,
        archived: page.archived,
        deletedAt: null,
        updatedAt
      }
    })
    pages += 1
  }
  return { pages, missing }
}

/**
 * Files a page in `folderId` (null for the space root) just before `beforeId`, or last, and
 * renumbers that list. Siblings that only get a new number keep their `updatedAt`.
 */
export async function placePage(
  tx: Tx,
  page: { id: string; spaceId: string },
  folderId: string | null,
  beforeId?: string | null
): Promise<void> {
  await tx.page.update({ where: { id: page.id }, data: { folderId } })
  const siblings = await tx.page.findMany({
    where: { spaceId: page.spaceId, folderId, archived: false, deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    select: { id: true, sortOrder: true, updatedAt: true }
  })
  const rest = siblings.filter((item) => item.id !== page.id)
  const at = beforeId != null ? rest.findIndex((item) => item.id === beforeId) : -1
  const order: Array<{ id: string; sortOrder: number; updatedAt: Date | null }> = [...rest]
  order.splice(at < 0 ? rest.length : at, 0, { id: page.id, sortOrder: -1, updatedAt: null })
  for (const [index, item] of order.entries()) {
    if (item.sortOrder === index) continue
    await tx.page.update({
      where: { id: item.id },
      data: { sortOrder: index, ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}) }
    })
  }
}

/** Puts a folder under `parentId` (null for the space root) just before `beforeId`, or last. */
export async function placeFolder(
  tx: Tx,
  folder: { id: string; spaceId: string },
  parentId: string | null,
  beforeId?: string | null
): Promise<void> {
  await tx.folder.update({ where: { id: folder.id }, data: { parentId } })
  const siblings = await tx.folder.findMany({
    where: { spaceId: folder.spaceId, parentId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, sortOrder: true }
  })
  const rest = siblings.filter((item) => item.id !== folder.id)
  const at = beforeId != null ? rest.findIndex((item) => item.id === beforeId) : -1
  const order = [...rest]
  order.splice(at < 0 ? rest.length : at, 0, { id: folder.id, sortOrder: -1 })
  for (const [index, item] of order.entries()) {
    if (item.sortOrder === index) continue
    await tx.folder.update({ where: { id: item.id }, data: { sortOrder: index } })
  }
}
