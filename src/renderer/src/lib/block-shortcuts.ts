import { Extension } from '@tiptap/core'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { caretBlock, duplicateBlock, moveBlock } from '@/lib/block-actions'

type Dispatch = ((tr: Transaction) => void) | undefined

/** Backspace at the very start of a heading makes it plain text, as in Notion. */
export function headingToText(state: EditorState, dispatch: Dispatch): boolean {
  const { $from, empty } = state.selection
  if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== 'heading') return false
  if (dispatch) {
    dispatch(state.tr.setBlockType($from.before(), $from.after(), state.schema.nodes.paragraph))
  }
  return true
}

export function moveCaretBlock(dir: -1 | 1) {
  return (state: EditorState, dispatch: Dispatch): boolean => {
    const target = caretBlock(state)
    const tr = target ? moveBlock(state, target, dir) : null
    if (!tr) return Boolean(target)
    dispatch?.(tr)
    return true
  }
}

export function duplicateCaretBlock(state: EditorState, dispatch: Dispatch): boolean {
  const target = caretBlock(state)
  if (!target) return false
  dispatch?.(duplicateBlock(state, target))
  return true
}

/** Block keys: move (⌘⇧↑/↓), duplicate (⌘D), the block menu (⌘/), and heading Backspace. */
export function blockShortcuts(openBlockMenu: () => void): Extension {
  return Extension.create({
    name: 'paperBlockShortcuts',
    priority: 110,

    addKeyboardShortcuts() {
      const run = (command: (state: EditorState, dispatch: Dispatch) => boolean) => (): boolean =>
        this.editor.isEditable && command(this.editor.state, (tr) => this.editor.view.dispatch(tr))
      return {
        'Mod-Shift-ArrowUp': run(moveCaretBlock(-1)),
        'Mod-Shift-ArrowDown': run(moveCaretBlock(1)),
        'Mod-d': run(duplicateCaretBlock),
        'Mod-/': () => {
          if (!this.editor.isEditable) return false
          openBlockMenu()
          return true
        },
        Backspace: run(headingToText)
      }
    }
  })
}
