import type { FolderNode, PageSummary, Space, SpaceTree } from '@shared/api'
import { lockHint } from '@shared/locks'
import { displayTitle } from '@shared/titles'
import { firstLockedPage } from '@/lib/tree-locks'

export type TreeView = 'tree' | 'archive' | 'trash'
export type RowKind = 'space' | 'folder' | 'page'

/** One visible sidebar row, in the order the sidebar shows them. */
export type TreeRow = {
  key: string
  kind: RowKind
  id: string
  spaceId: string
  /** 1 for a space, 2 for what sits at its root, and so on (`aria-level`). */
  level: number
  /** The row this one sits under, or null for a space. */
  parent: string | null
  label: string
  /** Set only on rows that can open and close. */
  expanded?: boolean
  /** A locked page, or a folder with a locked page somewhere inside. */
  locked: boolean
  /** The folder it sits in (a folder's parent), or null at the space root. */
  folderId: string | null
}

export function rowKey(kind: RowKind, id: string): string {
  return `${kind}:${id}`
}

export function parseRowKey(key: string): { kind: RowKind; id: string } | null {
  const at = key.indexOf(':')
  const kind = key.slice(0, at)
  if (kind !== 'space' && kind !== 'folder' && kind !== 'page') return null
  return { kind, id: key.slice(at + 1) }
}

export type RowsInput = {
  spaces: Space[]
  trees: Record<string, SpaceTree>
  openSpaceIds: readonly string[]
  /** Folder ids the user closed. Folders are open unless listed. */
  collapsed: ReadonlySet<string>
  view: TreeView
}

/** Every row the sidebar shows right now, top to bottom. */
export function visibleRows({
  spaces,
  trees,
  openSpaceIds,
  collapsed,
  view
}: RowsInput): TreeRow[] {
  const rows: TreeRow[] = []
  const pageRow = (page: PageSummary, spaceId: string, level: number, parent: string): void => {
    rows.push({
      key: rowKey('page', page.id),
      kind: 'page',
      id: page.id,
      spaceId,
      level,
      parent,
      label: displayTitle(page.title),
      locked: page.locked,
      folderId: page.folderId
    })
  }
  const folderRows = (folder: FolderNode, spaceId: string, level: number, parent: string): void => {
    const key = rowKey('folder', folder.id)
    const open = !collapsed.has(folder.id)
    rows.push({
      key,
      kind: 'folder',
      id: folder.id,
      spaceId,
      level,
      parent,
      label: folder.name,
      expanded: open,
      locked: firstLockedPage(folder) != null,
      folderId: folder.parentId
    })
    if (!open) return
    for (const child of folder.folders) folderRows(child, spaceId, level + 1, key)
    for (const page of folder.pages) pageRow(page, spaceId, level + 1, key)
  }
  for (const space of spaces) {
    const tree = trees[space.id]
    if (!tree) continue
    const key = rowKey('space', space.id)
    const open = openSpaceIds.includes(space.id)
    rows.push({
      key,
      kind: 'space',
      id: space.id,
      spaceId: space.id,
      level: 1,
      parent: null,
      label: tree.space.name,
      expanded: open,
      locked: false,
      folderId: null
    })
    if (!open) continue
    if (view === 'archive') {
      for (const page of tree.archivedPages ?? []) pageRow(page, space.id, 2, key)
    } else if (view === 'trash') {
      for (const page of tree.trashedPages ?? []) pageRow(page, space.id, 2, key)
    } else {
      for (const folder of tree.folders) folderRows(folder, space.id, 2, key)
      for (const page of tree.pages) pageRow(page, space.id, 2, key)
    }
  }
  return rows
}

export type NavMove = 'up' | 'down' | 'home' | 'end' | 'left' | 'right'

export type NavResult = { focus: string } | { expand: TreeRow } | { collapse: TreeRow } | null

/** Where an arrow, Home, or End key goes from `key`. */
export function navigate(rows: TreeRow[], key: string | null, move: NavMove): NavResult {
  if (rows.length === 0) return null
  const at = key ? rows.findIndex((row) => row.key === key) : -1
  if (at < 0) return { focus: rows[0].key }
  const row = rows[at]
  switch (move) {
    case 'up':
      return at > 0 ? { focus: rows[at - 1].key } : null
    case 'down':
      return at < rows.length - 1 ? { focus: rows[at + 1].key } : null
    case 'home':
      return { focus: rows[0].key }
    case 'end':
      return { focus: rows[rows.length - 1].key }
    case 'left':
      if (row.expanded) return { collapse: row }
      return row.parent ? { focus: row.parent } : null
    case 'right':
      if (row.expanded === false) return { expand: row }
      if (row.expanded && rows[at + 1]?.parent === row.key) return { focus: rows[at + 1].key }
      return null
  }
}

/**
 * The next row whose label starts with `text`, searching after `key` and wrapping. While the
 * user keeps typing the same word the current row may match again, so a longer prefix starts
 * at the current row instead of after it.
 */
export function typeahead(rows: TreeRow[], key: string | null, text: string): string | null {
  const needle = text.toLowerCase()
  if (!needle) return null
  const at = Math.max(0, key ? rows.findIndex((row) => row.key === key) : 0)
  const start = needle.length > 1 ? at : at + 1
  for (let offset = 0; offset < rows.length; offset += 1) {
    const row = rows[(start + offset) % rows.length]
    if (row.label.toLowerCase().startsWith(needle)) return row.key
  }
  return null
}

/** Where a page or folder sits: its folder (null at the root) and the sibling right after it. */
export type Place = { parent: string | null; beforeId: string | null }

function findFolder(folders: FolderNode[], id: string): FolderNode | null {
  for (const folder of folders) {
    if (folder.id === id) return folder
    const nested = findFolder(folder.folders, id)
    if (nested) return nested
  }
  return null
}

/** The live siblings of a page or folder, itself included, in sidebar order. */
export function siblingsOf(
  tree: SpaceTree,
  kind: 'page' | 'folder',
  id: string
): { parent: string | null; ids: string[] } | null {
  const visit = (
    parent: string | null,
    folders: FolderNode[],
    pages: PageSummary[]
  ): { parent: string | null; ids: string[] } | null => {
    const list = kind === 'page' ? pages : folders
    if (list.some((item) => item.id === id)) return { parent, ids: list.map((item) => item.id) }
    for (const folder of folders) {
      const hit = visit(folder.id, folder.folders, folder.pages)
      if (hit) return hit
    }
    return null
  }
  return visit(null, tree.folders, tree.pages)
}

/** Where a live page or folder sits now, so a move can be put back. */
export function placeOf(tree: SpaceTree, kind: 'page' | 'folder', id: string): Place | null {
  const siblings = siblingsOf(tree, kind, id)
  if (!siblings) return null
  const at = siblings.ids.indexOf(id)
  return { parent: siblings.parent, beforeId: siblings.ids[at + 1] ?? null }
}

/** The place one step up or down among its siblings, or null at either end. */
export function reorderPlace(
  tree: SpaceTree,
  kind: 'page' | 'folder',
  id: string,
  direction: -1 | 1
): Place | null {
  const siblings = siblingsOf(tree, kind, id)
  if (!siblings) return null
  const rest = siblings.ids.filter((item) => item !== id)
  const at = siblings.ids.indexOf(id) + direction
  if (at < 0 || at > rest.length) return null
  return { parent: siblings.parent, beforeId: rest[at] ?? null }
}

/** A page or folder copied or cut in the sidebar. */
export type TreeClip = {
  mode: 'copy' | 'cut'
  kind: 'page' | 'folder'
  id: string
  spaceId: string
}

export const SAME_SPACE_HINT = 'Pages and folders stay in their own space.'
export const INTO_ITSELF_HINT = 'A folder cannot go inside itself.'

/** Where a paste on `target` lands, or why it cannot (an empty reason means nothing to do). */
export function pastePlace(
  tree: SpaceTree | undefined,
  clip: TreeClip,
  target: TreeRow
): Place | { reason: string } {
  if (!tree) return { reason: 'That space is gone.' }
  if (target.spaceId !== clip.spaceId) return { reason: SAME_SPACE_HINT }
  const source =
    clip.kind === 'page' ? findLivePage(tree, clip.id) : (findFolder(tree.folders, clip.id) ?? null)
  if (!source) return { reason: 'It is no longer in the sidebar.' }
  if (clip.mode === 'cut') {
    const locked =
      clip.kind === 'page'
        ? (source as PageSummary).locked
        : firstLockedPage(source as FolderNode) != null
    if (locked) return { reason: lockHint('move') }
  }

  // Pasting a folder on itself makes a copy beside it; cutting it there changes nothing.
  if (clip.kind === 'folder' && target.kind === 'folder' && target.id === clip.id) {
    if (clip.mode === 'cut') return { reason: '' }
    return placeOf(tree, 'folder', clip.id) ?? { reason: '' }
  }
  if (clip.kind === 'page' && target.kind === 'page' && target.id === clip.id) {
    if (clip.mode === 'cut') return { reason: '' }
    return placeOf(tree, 'page', clip.id) ?? { reason: '' }
  }

  const parent =
    target.kind === 'space' ? null : target.kind === 'folder' ? target.id : target.folderId
  if (clip.kind === 'folder' && parent) {
    const folder = source as FolderNode
    if (parent === folder.id || findFolder(folder.folders, parent)) {
      return { reason: INTO_ITSELF_HINT }
    }
  }
  if (clip.kind === 'page' && target.kind === 'page') {
    const siblings = siblingsOf(tree, 'page', target.id)
    const rest = (siblings?.ids ?? []).filter((id) => id !== clip.id)
    return { parent, beforeId: rest[rest.indexOf(target.id) + 1] ?? null }
  }
  return { parent, beforeId: null }
}

function findLivePage(tree: SpaceTree, id: string): PageSummary | null {
  const own = tree.pages.find((page) => page.id === id)
  if (own) return own
  const walk = (folders: FolderNode[]): PageSummary | null => {
    for (const folder of folders) {
      const hit = folder.pages.find((page) => page.id === id) ?? walk(folder.folders)
      if (hit) return hit
    }
    return null
  }
  return walk(tree.folders)
}

/** The row to focus when `key` disappears: the one now in its place, else the one before. */
export function fallbackRow(before: TreeRow[], after: TreeRow[], key: string): string | null {
  const at = before.findIndex((row) => row.key === key)
  if (at < 0) return after[0]?.key ?? null
  const kept = new Set(after.map((row) => row.key))
  for (let index = at + 1; index < before.length; index += 1) {
    if (kept.has(before[index].key)) return before[index].key
  }
  for (let index = at - 1; index >= 0; index -= 1) {
    if (kept.has(before[index].key)) return before[index].key
  }
  return after[0]?.key ?? null
}
