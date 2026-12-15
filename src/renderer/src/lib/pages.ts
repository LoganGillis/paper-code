import type { FolderNode, PageSummary, PageType, SpaceTree } from '@shared/api'
import { buildGuideDataPages, isGuideDataPageId } from '@shared/guide-data'
import { displayTitle } from '@shared/titles'
import { guidePageSummary } from '@/lib/guide/nav'

/** Longest page title main accepts. */
export const PAGE_TITLE_MAX = 120
/** Longest space or folder name main accepts. */
export const NAME_MAX = 80

export type PageHit = {
  page: PageSummary
  spaceId: string
  spaceName: string
}

export function collectPages(trees: Record<string, SpaceTree>): PageHit[] {
  const items: PageHit[] = []
  const walk = (tree: SpaceTree, folders: FolderNode[]): void => {
    for (const folder of folders) {
      for (const page of folder.pages) {
        items.push({ page, spaceId: tree.space.id, spaceName: tree.space.name })
      }
      walk(tree, folder.folders)
    }
  }
  for (const tree of Object.values(trees)) {
    for (const page of tree.pages) {
      items.push({ page, spaceId: tree.space.id, spaceName: tree.space.name })
    }
    walk(tree, tree.folders)
  }
  return items
}

/** Ids of every page inside a folder and its subfolders, archived ones included. */
export function pagesInFolder(trees: Record<string, SpaceTree>, folderId: string): string[] {
  const ids: string[] = []
  const folders = new Set<string>()
  const collect = (folder: FolderNode): void => {
    folders.add(folder.id)
    for (const page of folder.pages) ids.push(page.id)
    for (const child of folder.folders) collect(child)
  }
  const find = (items: FolderNode[]): boolean => {
    for (const folder of items) {
      if (folder.id === folderId) {
        collect(folder)
        return true
      }
      if (find(folder.folders)) return true
    }
    return false
  }
  for (const tree of Object.values(trees)) {
    if (!find(tree.folders)) continue
    for (const page of tree.archivedPages ?? []) {
      if (page.folderId && folders.has(page.folderId)) ids.push(page.id)
    }
    break
  }
  return ids
}

function findFolder(folders: FolderNode[], folderId: string): FolderNode | null {
  for (const folder of folders) {
    if (folder.id === folderId) return folder
    const nested = findFolder(folder.folders, folderId)
    if (nested) return nested
  }
  return null
}

function hasPage(folders: FolderNode[], pageId: string): boolean {
  return folders.some(
    (folder) => folder.pages.some((page) => page.id === pageId) || hasPage(folder.folders, pageId)
  )
}

/** The space a page (live, archived, or trashed) belongs to. */
export function spaceOfPage(trees: Record<string, SpaceTree>, pageId: string): string | undefined {
  return Object.values(trees).find(
    (tree) =>
      tree.pages.some((page) => page.id === pageId) ||
      hasPage(tree.folders, pageId) ||
      (tree.archivedPages ?? []).some((page) => page.id === pageId) ||
      (tree.trashedPages ?? []).some((page) => page.id === pageId)
  )?.space.id
}

/** The space a folder belongs to. */
export function spaceOfFolder(
  trees: Record<string, SpaceTree>,
  folderId: string
): string | undefined {
  return Object.values(trees).find((tree) => findFolder(tree.folders, folderId))?.space.id
}

/** True when `folderId` is `ancestorId` or sits somewhere inside it. */
export function folderWithin(
  trees: Record<string, SpaceTree>,
  ancestorId: string,
  folderId: string
): boolean {
  if (ancestorId === folderId) return true
  for (const tree of Object.values(trees)) {
    const ancestor = findFolder(tree.folders, ancestorId)
    if (ancestor) return findFolder(ancestor.folders, folderId) != null
  }
  return false
}

/** True when the space's tree has this folder. */
export function folderInTree(tree: SpaceTree | undefined, folderId: string): boolean {
  return Boolean(tree && findFolder(tree.folders, folderId))
}

/** Whether a stored tab can still open its page: missing and trashed pages cannot. */
export function pageState(
  trees: Record<string, SpaceTree>,
  pageId: string
): 'live' | 'archived' | 'trashed' | 'missing' {
  for (const tree of Object.values(trees)) {
    if (tree.pages.some((page) => page.id === pageId) || hasPage(tree.folders, pageId)) {
      return 'live'
    }
    if ((tree.archivedPages ?? []).some((page) => page.id === pageId)) return 'archived'
    if ((tree.trashedPages ?? []).some((page) => page.id === pageId)) return 'trashed'
  }
  return 'missing'
}

/** A copy of `tree` with `patch` applied to one page summary; the same tree when it is absent. */
export function patchTreePage(
  tree: SpaceTree,
  pageId: string,
  patch: Partial<PageSummary>
): SpaceTree {
  let hit = false
  const patchList = (pages: PageSummary[]): PageSummary[] => {
    if (!pages.some((page) => page.id === pageId)) return pages
    hit = true
    return pages.map((page) => (page.id === pageId ? { ...page, ...patch } : page))
  }
  const patchFolders = (folders: FolderNode[]): FolderNode[] =>
    folders.map((folder) => {
      const pages = patchList(folder.pages)
      const children = patchFolders(folder.folders)
      return pages === folder.pages && children.every((child, i) => child === folder.folders[i])
        ? folder
        : { ...folder, pages, folders: children }
    })
  const next = {
    ...tree,
    pages: patchList(tree.pages),
    folders: patchFolders(tree.folders),
    archivedPages: patchList(tree.archivedPages ?? [])
  }
  return hit ? next : tree
}

export function findPageHit(trees: Record<string, SpaceTree>, pageId: string): PageHit | undefined {
  const hit = collectPages(trees).find((item) => item.page.id === pageId)
  if (hit) return hit
  const host = Object.values(trees)[0]?.space
  const guide = guidePageSummary(pageId)
  if (guide) return { page: guide, spaceId: host?.id ?? '', spaceName: 'Guide' }
  if (!isGuideDataPageId(pageId)) return undefined
  const page = buildGuideDataPages(host?.id ?? '').find((item) => item.id === pageId)
  if (!page) return undefined
  return { page, spaceId: page.spaceId, spaceName: 'Guide' }
}

export function filterPageHits(
  trees: Record<string, SpaceTree>,
  query: string,
  types?: PageType[]
): PageHit[] {
  const needle = query.trim().toLowerCase()
  return collectPages(trees).filter((item) => {
    if (types && !types.includes(item.page.type)) return false
    if (!needle) return true
    return (
      displayTitle(item.page.title).toLowerCase().includes(needle) ||
      item.spaceName.toLowerCase().includes(needle) ||
      item.page.type.includes(needle)
    )
  })
}

/** A folder anywhere in the sidebar, with the space it is in. */
export function findFolderNode(
  trees: Record<string, SpaceTree>,
  folderId: string
): { folder: FolderNode; spaceId: string } | null {
  for (const tree of Object.values(trees)) {
    const folder = findFolder(tree.folders, folderId)
    if (folder) return { folder, spaceId: tree.space.id }
  }
  return null
}

/** A page's summary wherever it sits: live, archived, or in the trash. */
export function findAnyPage(
  trees: Record<string, SpaceTree>,
  pageId: string
): { page: PageSummary; spaceId: string } | null {
  const hit = collectPages(trees).find((item) => item.page.id === pageId)
  if (hit) return { page: hit.page, spaceId: hit.spaceId }
  for (const tree of Object.values(trees)) {
    const page =
      (tree.archivedPages ?? []).find((item) => item.id === pageId) ??
      (tree.trashedPages ?? []).find((item) => item.id === pageId)
    if (page) return { page, spaceId: tree.space.id }
  }
  return null
}
