import { useCallback, useSyncExternalStore } from 'react'
import type { Editor } from '@tiptap/core'

/** Node views only re-render on their own node, so read `isEditable` here to follow page locks. */
export function useEditable(editor: Editor): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      editor.on('update', notify)
      return () => {
        editor.off('update', notify)
      }
    },
    [editor]
  )
  return useSyncExternalStore(subscribe, () => editor.isEditable)
}
