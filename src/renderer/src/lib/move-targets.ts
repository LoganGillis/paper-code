import type { FolderNode, SpaceTree } from '@shared/api'
import type { IconColorId, IconName } from '@shared/icons'

export type MoveSubject =
  | { kind: 'page'; id: string; folderId: string | null }
  | { kind: 'folder'; id: string; parentId: string | null }

export type MoveTarget = {
  /** The folder to move into; null is the top of the space. */
  folderId: string | null
  name: string
  /** The folders above it, outermost first. */
  parents: string[]
  depth: number
  icon: IconName
  iconColor: IconColorId
  /** Why it cannot be picked. */
  disabled?: string
}

export const ALREADY_HERE = 'Already here'
export const INSIDE_ITSELF = 'Inside this folder'

/**
 * Where a page or folder can go: the top of its space, then every folder in tree order. Only this
 * space is listed, because pages and folders stay in their space. The place it already is, and
 * for a folder itself and anything inside it, are listed but cannot be picked.
 */
export function moveTargets(tree: SpaceTree, subject: MoveSubject): MoveTarget[] {
  const current = subject.kind === 'page' ? subject.folderId : subject.parentId
  const targets: MoveTarget[] = [
    {
      folderId: null,
      name: tree.space.name,
      parents: [],
      depth: 0,
      icon: tree.space.icon,
      iconColor: tree.space.iconColor,
      ...(current === null ? { disabled: ALREADY_HERE } : {})
    }
  ]
  const walk = (folders: FolderNode[], parents: string[], inside: boolean): void => {
    for (const folder of folders) {
      const within = inside || (subject.kind === 'folder' && folder.id === subject.id)
      const disabled = within ? INSIDE_ITSELF : folder.id === current ? ALREADY_HERE : undefined
      targets.push({
        folderId: folder.id,
        name: folder.name,
        parents,
        depth: parents.length + 1,
        icon: folder.icon,
        iconColor: folder.iconColor,
        ...(disabled ? { disabled } : {})
      })
      walk(folder.folders, [...parents, folder.name], within)
    }
  }
  walk(tree.folders, [], false)
  return targets
}

/**
 * The targets a search finds, flattened for a result list: every word is in the folder's path,
 * and at least one is in its own name, so "data" does not list everything inside Data.
 */
export function filterMoveTargets(targets: MoveTarget[], query: string): MoveTarget[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return targets
  return targets
    .filter((target) => {
      const name = target.name.toLowerCase()
      const path = [...target.parents, target.name].join(' / ').toLowerCase()
      return words.every((word) => path.includes(word)) && words.some((word) => name.includes(word))
    })
    .map((target) => ({ ...target, depth: 0 }))
}

/** The first target Enter would pick: the first one that is not disabled. */
export function firstMoveTarget(targets: MoveTarget[]): number {
  return targets.findIndex((target) => !target.disabled)
}

/** A folder anywhere in a space's tree. */
export function findFolder(tree: SpaceTree | undefined, id: string): FolderNode | undefined {
  const walk = (folders: FolderNode[]): FolderNode | undefined => {
    for (const folder of folders) {
      if (folder.id === id) return folder
      const nested = walk(folder.folders)
      if (nested) return nested
    }
    return undefined
  }
  return tree ? walk(tree.folders) : undefined
}
