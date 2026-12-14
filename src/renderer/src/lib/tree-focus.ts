import { createContext, useContext } from 'react'
import { rowKey, type TreeClip } from '@/lib/tree-nav'

export type TreeFocusValue = {
  focusKey: string | null
  /** Folders are open unless their id is here. */
  collapsed: ReadonlySet<string>
  setFolderOpen: (id: string, open: boolean) => void
  clip: TreeClip | null
  renaming: string | null
  setRenaming: (key: string | null) => void
  /** For a row menu's `onCloseAutoFocus`: keeps focus where a rename or new row put it. */
  menuCloseFocus: (event: Event) => void
  /** Focuses a row as soon as it shows and starts renaming it, e.g. a new folder. */
  renameNew: (key: string) => void
  /** Makes `key` the tree's one tab stop, and focuses it when `move` is set. */
  focusRow: (key: string, move?: boolean) => void
}

export const TreeFocusContext = createContext<TreeFocusValue | null>(null)

export function useTreeFocus(): TreeFocusValue {
  const context = useContext(TreeFocusContext)
  if (!context) throw new Error('useTreeFocus must be used inside TreeFocusProvider')
  return context
}

/** Props that make an element one row of the tree. */
export function useTreeItem(
  key: string,
  options: { level: number; expanded?: boolean; selected?: boolean; label: string }
): {
  props: React.HTMLAttributes<HTMLDivElement> & { 'data-tree-key': string; 'data-cut'?: '' }
  renaming: boolean
  setRenaming: (editing: boolean) => void
  menuCloseFocus: (event: Event) => void
} {
  const { focusKey, clip, renaming, setRenaming, focusRow, menuCloseFocus } = useTreeFocus()
  const cut = clip?.mode === 'cut' && rowKey(clip.kind, clip.id) === key
  return {
    props: {
      role: 'treeitem',
      tabIndex: focusKey === key ? 0 : -1,
      'aria-level': options.level,
      'aria-expanded': options.expanded,
      'aria-selected': options.selected ?? false,
      'aria-label': options.label,
      'data-tree-key': key,
      ...(cut ? { 'data-cut': '' } : {})
    },
    renaming: renaming === key,
    menuCloseFocus,
    setRenaming: (editing) => {
      if (editing) {
        setRenaming(key)
        return
      }
      if (renaming !== key) return
      setRenaming(null)
      focusRow(key, true)
    }
  }
}
