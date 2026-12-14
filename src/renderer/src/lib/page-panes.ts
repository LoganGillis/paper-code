/** What an open pane offers to actions that start outside it: a menu, a tab, the palette. */
export type PaneHandle = {
  /** Saves everything typed in the pane that is not saved yet; rejects when a save failed. */
  flush: () => Promise<void>
  /** Restores a version through the pane, so its editors show it; true once restored. */
  restoreVersion?: (versionId: string) => Promise<boolean>
}

const panes = new Map<string, Set<PaneHandle>>()

/** Registers the pane showing the stored page `pageId`. Returns the way to take it back out. */
export function registerPane(pageId: string, handle: PaneHandle): () => void {
  const set = panes.get(pageId) ?? new Set<PaneHandle>()
  set.add(handle)
  panes.set(pageId, set)
  return () => {
    set.delete(handle)
    if (set.size === 0 && panes.get(pageId) === set) panes.delete(pageId)
  }
}

/** Saves what open panes hold for this page. Rejects when one of them could not save. */
export async function flushPage(pageId: string): Promise<void> {
  await Promise.all([...(panes.get(pageId) ?? [])].map((pane) => pane.flush()))
}

/** The pane that can restore a version of this page in place, when one is open. */
export function restoringPane(pageId: string): PaneHandle['restoreVersion'] {
  for (const pane of panes.get(pageId) ?? []) {
    if (pane.restoreVersion) return pane.restoreVersion
  }
  return undefined
}
