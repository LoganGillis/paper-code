/**
 * One reversible sidebar action. `undo` and `redo` each do one whole step and throw, with a short
 * reason, when the step can no longer apply (the page was deleted for good, a lock was set).
 */
export type TreeAction = {
  /** Reads as a command: `Rename "orders" to "sales"`. */
  label: string
  undo: () => Promise<void>
  redo: () => Promise<void>
  /** Why a step cannot apply right now, checked before anything changes; null when it can. */
  check?: (direction: 'undo' | 'redo') => string | null
  /** The space it happened in, so deleting that space forgets it. */
  spaceId?: string
  /** The sidebar row to show after it is undone or redone. */
  row?: string
}

export type HistoryResult =
  | { status: 'done'; direction: 'undo' | 'redo'; action: TreeAction }
  /** The step could not apply, so its entry is gone. Nothing was changed. */
  | { status: 'dropped'; direction: 'undo' | 'redo'; action: TreeAction; reason: string }
  | { status: 'empty'; direction: 'undo' | 'redo' }

export type TreeHistory = {
  /** Adds an action that just happened. Anything undone before it can no longer be redone. */
  record: (action: TreeAction) => void
  undo: () => Promise<HistoryResult>
  redo: () => Promise<HistoryResult>
  /** Undoes this entry even when newer ones sit above it, as the Undo on its toast does. */
  undoEntry: (action: TreeAction) => Promise<HistoryResult>
  canUndo: () => boolean
  canRedo: () => boolean
  /** The action the next undo or redo would run. */
  peek: (direction: 'undo' | 'redo') => TreeAction | null
  /** Drops every entry `match` picks, e.g. all of a deleted space. */
  forget: (match: (action: TreeAction) => boolean) => void
  clear: () => void
  /** Calls `listener` whenever what can be undone or redone changes. */
  subscribe: (listener: () => void) => () => void
}

/** How many actions the sidebar remembers. */
export const TREE_HISTORY_CAP = 100

function reasonOf(cause: unknown): string {
  return cause instanceof Error && cause.message ? cause.message : 'It can no longer be applied.'
}

/**
 * The sidebar's undo and redo stacks. Steps run one at a time, in the order they were asked for.
 * A step that fails is dropped and reported, never retried: the tree has changed under it.
 */
export function createTreeHistory(cap = TREE_HISTORY_CAP): TreeHistory {
  let undone: TreeAction[] = []
  let done: TreeAction[] = []
  let recorded = 0
  let tail: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()
  const changed = (): void => listeners.forEach((listener) => listener())

  const step = async (direction: 'undo' | 'redo', target?: TreeAction): Promise<HistoryResult> => {
    const from = direction === 'undo' ? done : undone
    const at = target ? from.lastIndexOf(target) : from.length - 1
    if (at < 0) return { status: 'empty', direction }
    const [action] = from.splice(at, 1)
    changed()
    const before = recorded
    try {
      const blocked = action.check?.(direction)
      if (blocked) throw new Error(blocked)
      await (direction === 'undo' ? action.undo() : action.redo())
    } catch (cause) {
      return { status: 'dropped', direction, action, reason: reasonOf(cause) }
    }
    // An action recorded while this ran starts a new future; this one cannot rejoin it.
    if (before === recorded) {
      ;(direction === 'undo' ? undone : done).push(action)
      changed()
    }
    return { status: 'done', direction, action }
  }

  const queue = (direction: 'undo' | 'redo', target?: TreeAction): Promise<HistoryResult> => {
    const run = tail.then(() => step(direction, target))
    tail = run.catch(() => undefined)
    return run
  }

  return {
    record: (action) => {
      recorded += 1
      done.push(action)
      if (done.length > cap) done = done.slice(done.length - cap)
      undone = []
      changed()
    },
    undo: () => queue('undo'),
    redo: () => queue('redo'),
    undoEntry: (action) => queue('undo', action),
    canUndo: () => done.length > 0,
    canRedo: () => undone.length > 0,
    peek: (direction) => {
      const from = direction === 'undo' ? done : undone
      return from[from.length - 1] ?? null
    },
    forget: (match) => {
      const keptDone = done.filter((action) => !match(action))
      const keptUndone = undone.filter((action) => !match(action))
      if (keptDone.length === done.length && keptUndone.length === undone.length) return
      done = keptDone
      undone = keptUndone
      changed()
    },
    clear: () => {
      if (done.length === 0 && undone.length === 0) return
      done = []
      undone = []
      changed()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

/**
 * Several actions as one entry: undone last to first, redone first to last. Every part is
 * checked before any of them runs, so a part that cannot apply stops the whole step.
 */
export function groupActions(
  label: string,
  parts: TreeAction[],
  extra: Pick<TreeAction, 'spaceId' | 'row'> = {}
): TreeAction {
  if (parts.length === 1) return { ...parts[0], label, ...extra }
  return {
    label,
    ...extra,
    check: (direction) => {
      for (const part of parts) {
        const blocked = part.check?.(direction)
        if (blocked) return blocked
      }
      return null
    },
    undo: async () => {
      for (const part of [...parts].reverse()) await part.undo()
    },
    redo: async () => {
      for (const part of parts) await part.redo()
    }
  }
}
