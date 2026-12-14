import type { AppApi, Appearance, Page, TrashedFolder } from '@shared/api'
import type { TreeAction } from '@/lib/tree-history'
import { rowKey, type Place } from '@/lib/tree-nav'

/** What the sidebar's undo steps call: the RPCs, and the workspace's ways of catching up. */
export type TreeEffects = {
  api: {
    pages: Pick<AppApi['pages'], 'update' | 'delete' | 'restore' | 'move'>
    folders: Pick<AppApi['folders'], 'update' | 'delete' | 'restore' | 'move'>
    spaces: Pick<AppApi['spaces'], 'update'>
  }
  refreshTree: (spaceId: string) => Promise<unknown>
  refreshSpaces: () => Promise<unknown>
  /** Stores a page a metadata change returned (title, icon, flags). */
  storeMeta: (page: Page) => void
  /** Closes tabs of pages that left the sidebar. */
  forgetPages: (ids: string[]) => void
}

type Step = () => Promise<void>

export function quoted(name: string): string {
  return `“${name || 'Untitled'}”`
}

/** Runs `work`, then refreshes the space whether or not it worked: part of it may have landed. */
function inSpace(fx: TreeEffects, spaceId: string, work: () => Promise<void>): Step {
  return async (): Promise<void> => {
    try {
      await work()
    } finally {
      await fx.refreshTree(spaceId)
    }
  }
}

export function renamePageAction(
  fx: TreeEffects,
  input: { id: string; spaceId: string; from: string; to: string }
): TreeAction {
  const set = (title: string): Step =>
    inSpace(fx, input.spaceId, async () => {
      fx.storeMeta(await fx.api.pages.update({ id: input.id, title }))
    })
  return {
    label: `Rename ${quoted(input.from)} to ${quoted(input.to)}`,
    spaceId: input.spaceId,
    row: rowKey('page', input.id),
    undo: set(input.from),
    redo: set(input.to)
  }
}

export function renameFolderAction(
  fx: TreeEffects,
  input: { id: string; spaceId: string; from: string; to: string }
): TreeAction {
  const set = (name: string): Step =>
    inSpace(fx, input.spaceId, async () => {
      await fx.api.folders.update({ id: input.id, name })
    })
  return {
    label: `Rename ${quoted(input.from)} to ${quoted(input.to)}`,
    spaceId: input.spaceId,
    row: rowKey('folder', input.id),
    undo: set(input.from),
    redo: set(input.to)
  }
}

export function renameSpaceAction(
  fx: TreeEffects,
  input: { id: string; from: string; to: string }
): TreeAction {
  const set = (name: string) => async (): Promise<void> => {
    try {
      await fx.api.spaces.update({ id: input.id, name })
    } finally {
      await fx.refreshSpaces()
    }
  }
  return {
    label: `Rename ${quoted(input.from)} to ${quoted(input.to)}`,
    spaceId: input.id,
    row: rowKey('space', input.id),
    undo: set(input.from),
    redo: set(input.to)
  }
}

export function appearanceAction(
  fx: TreeEffects,
  input: {
    kind: 'page' | 'folder' | 'space'
    id: string
    spaceId: string
    name: string
    from: Appearance
    to: Appearance
  }
): TreeAction {
  const set = (look: Appearance) => async (): Promise<void> => {
    const appearance = { icon: look.icon, iconColor: look.iconColor }
    try {
      if (input.kind === 'page') {
        fx.storeMeta(await fx.api.pages.update({ id: input.id, ...appearance }))
      } else if (input.kind === 'folder') {
        await fx.api.folders.update({ id: input.id, ...appearance })
      } else {
        await fx.api.spaces.update({ id: input.id, ...appearance })
      }
    } finally {
      await (input.kind === 'space' ? fx.refreshSpaces() : fx.refreshTree(input.spaceId))
    }
  }
  return {
    label: `Change the icon of ${quoted(input.name)}`,
    spaceId: input.spaceId,
    row: rowKey(input.kind, input.id),
    undo: set(input.from),
    redo: set(input.to)
  }
}

export function moveAction(
  fx: TreeEffects,
  input: {
    kind: 'page' | 'folder'
    id: string
    spaceId: string
    name: string
    from: Place
    to: Place
  }
): TreeAction {
  const go = (place: Place): Step =>
    inSpace(fx, input.spaceId, async () => {
      if (input.kind === 'page') {
        await fx.api.pages.move({ id: input.id, folderId: place.parent, beforeId: place.beforeId })
      } else {
        await fx.api.folders.move({
          id: input.id,
          parentId: place.parent,
          beforeId: place.beforeId
        })
      }
    })
  return {
    label: `Move ${quoted(input.name)}`,
    spaceId: input.spaceId,
    row: rowKey(input.kind, input.id),
    undo: go(input.from),
    redo: go(input.to)
  }
}

/** A page that went to the trash; undo puts it back archived or not, as it was. */
export function trashPageAction(
  fx: TreeEffects,
  input: { id: string; spaceId: string; title: string; archived: boolean; updatedAt: string }
): TreeAction {
  return {
    label: `Move ${quoted(input.title)} to the trash`,
    spaceId: input.spaceId,
    row: rowKey('page', input.id),
    undo: inSpace(fx, input.spaceId, async () => {
      fx.storeMeta(
        await fx.api.pages.restore({
          id: input.id,
          archived: input.archived,
          updatedAt: input.updatedAt
        })
      )
    }),
    redo: inSpace(fx, input.spaceId, async () => {
      await fx.api.pages.delete({ id: input.id })
      fx.forgetPages([input.id])
    })
  }
}

/**
 * A page that appeared: created, duplicated, pasted, or taken out of the trash. Undo puts it
 * (back) in the trash, never deletes it, so nothing typed into it since is lost.
 */
export function pageAppearedAction(
  fx: TreeEffects,
  input: { id: string; spaceId: string; label: string }
): TreeAction {
  return {
    label: input.label,
    spaceId: input.spaceId,
    row: rowKey('page', input.id),
    undo: inSpace(fx, input.spaceId, async () => {
      await fx.api.pages.delete({ id: input.id })
      fx.forgetPages([input.id])
    }),
    redo: inSpace(fx, input.spaceId, async () => {
      fx.storeMeta(await fx.api.pages.restore({ id: input.id }))
    })
  }
}

function livePages(snapshot: TrashedFolder): string[] {
  return snapshot.pages.filter((page) => !page.trashed).map((page) => page.id)
}

/** A folder that went to the trash with everything in it. */
export function trashFolderAction(
  fx: TreeEffects,
  input: { snapshot: TrashedFolder; name: string }
): TreeAction {
  let snapshot = input.snapshot
  const spaceId = snapshot.spaceId
  return {
    label: `Move ${quoted(input.name)} to the trash`,
    spaceId,
    row: rowKey('folder', snapshot.folders[0].id),
    undo: inSpace(fx, spaceId, async () => {
      await fx.api.folders.restore(snapshot)
    }),
    redo: inSpace(fx, spaceId, async () => {
      snapshot = await fx.api.folders.delete({ id: snapshot.folders[0].id })
      fx.forgetPages(livePages(snapshot))
    })
  }
}

/** A folder that appeared: created, duplicated, or pasted. Undo trashes it and all inside. */
export function folderAppearedAction(
  fx: TreeEffects,
  input: { id: string; spaceId: string; label: string }
): TreeAction {
  let snapshot: TrashedFolder | null = null
  return {
    label: input.label,
    spaceId: input.spaceId,
    row: rowKey('folder', input.id),
    undo: inSpace(fx, input.spaceId, async () => {
      snapshot = await fx.api.folders.delete({ id: input.id })
      fx.forgetPages(livePages(snapshot))
    }),
    redo: inSpace(fx, input.spaceId, async () => {
      if (!snapshot) throw new Error('This folder cannot be put back.')
      await fx.api.folders.restore(snapshot)
    })
  }
}

export function archiveAction(
  fx: TreeEffects,
  input: { id: string; spaceId: string; title: string; archived: boolean }
): TreeAction {
  const set = (archived: boolean): Step =>
    inSpace(fx, input.spaceId, async () => {
      const page = await fx.api.pages.update({ id: input.id, archived })
      if (archived) fx.forgetPages([input.id])
      else fx.storeMeta(page)
    })
  return {
    label: `${input.archived ? 'Archive' : 'Unarchive'} ${quoted(input.title)}`,
    spaceId: input.spaceId,
    row: rowKey('page', input.id),
    undo: set(!input.archived),
    redo: set(input.archived)
  }
}

export function lockAction(
  fx: TreeEffects,
  input: { id: string; spaceId: string; title: string; locked: boolean }
): TreeAction {
  const set = (locked: boolean): Step =>
    inSpace(fx, input.spaceId, async () => {
      fx.storeMeta(await fx.api.pages.update({ id: input.id, locked }))
    })
  return {
    label: `${input.locked ? 'Lock' : 'Unlock'} ${quoted(input.title)}`,
    spaceId: input.spaceId,
    row: rowKey('page', input.id),
    undo: set(!input.locked),
    redo: set(input.locked)
  }
}
