import type { FolderNode, SpaceTree } from '@shared/api'

const TEXT = /"text":"((?:[^"\\]|\\.)*)"/g

/**
 * Words in a stored Markdown doc. Reads text values straight from the JSON, so images and other
 * attributes cost nothing to skip.
 */
export function docWordCount(content: string): number {
  let words = 0
  for (const match of content.matchAll(TEXT)) {
    const text = match[1].replace(/\\[nrt]/g, ' ')
    const found = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)
    if (found) words += found.length
  }
  return words
}

/** "just now", "3 min ago", "2 h ago", "yesterday", "4 days ago", then the date. */
export function editedAgo(iso: string, now: Date): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return ''
  const seconds = Math.max(0, (now.getTime() - then) / 1000)
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  const date = new Date(then)
  const month = date.toLocaleString(undefined, { month: 'short' })
  return date.getFullYear() === now.getFullYear()
    ? `${month} ${date.getDate()}`
    : `${month} ${date.getDate()}, ${date.getFullYear()}`
}

export type Crumb = { kind: 'space' | 'folder'; id: string; label: string }

/** The space and folders above a page, outermost first. */
export function pageCrumbs(tree: SpaceTree | undefined, folderId: string | null): Crumb[] {
  if (!tree) return []
  const crumbs: Crumb[] = [{ kind: 'space', id: tree.space.id, label: tree.space.name }]
  if (!folderId) return crumbs
  const path: FolderNode[] = []
  const walk = (folders: FolderNode[]): boolean => {
    for (const folder of folders) {
      path.push(folder)
      if (folder.id === folderId || walk(folder.folders)) return true
      path.pop()
    }
    return false
  }
  walk(tree.folders)
  return [
    ...crumbs,
    ...path.map((folder) => ({ kind: 'folder' as const, id: folder.id, label: folder.name }))
  ]
}
