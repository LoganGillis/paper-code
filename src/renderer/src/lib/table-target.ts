import type { Editor } from '@tiptap/core'

export type TableTarget = { top: number; left: number; key: string }

/** Where the toolbar goes for the table around the caret, or null outside a table. */
export function tableAtSelection(editor: Editor, container: HTMLElement): TableTarget | null {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name !== 'table') continue
    const pos = $from.before(depth)
    const dom = editor.view.nodeDOM(pos)
    if (!(dom instanceof HTMLElement)) return null
    const box = dom.getBoundingClientRect()
    const outer = container.getBoundingClientRect()
    return { top: box.top - outer.top - 36, left: box.left - outer.left, key: String(pos) }
  }
  return null
}
