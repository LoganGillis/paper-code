import { useSyncExternalStore } from 'react'

/** The dialogs page tools open. They live once in the window, not in the menu that opened them. */
export type ToolDialog =
  | {
      kind: 'move'
      subject:
        | { kind: 'page'; id: string; folderId: string | null }
        | { kind: 'folder'; id: string; parentId: string | null }
      spaceId: string
      title: string
    }
  | { kind: 'info'; pageId: string; spaceId: string }
  | { kind: 'history'; pageId: string }
  | { kind: 'runs'; pageId: string }
  | { kind: 'shortcuts' }

let current: ToolDialog | null = null
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

/** Opens one tool dialog, after the menu that asked for it has closed. */
export function openToolDialog(dialog: ToolDialog): void {
  // A menu returns focus to its trigger as it closes; opening on the next frame keeps it here.
  requestAnimationFrame(() => {
    current = dialog
    emit()
  })
}

export function closeToolDialog(): void {
  current = null
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useToolDialog(): ToolDialog | null {
  return useSyncExternalStore(subscribe, () => current)
}
