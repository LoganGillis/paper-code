import { Extension } from '@tiptap/core'
import { Fragment, type Node as PMNode, type ResolvedPos } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'

type Dispatch = ((tr: Transaction) => void) | undefined

/** Depth of the nearest ancestor of `$pos` named `name`, or -1. */
function ancestorDepth($pos: ResolvedPos, name: string): number {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    if ($pos.node(depth).type.name === name) return depth
  }
  return -1
}

const isEmptyParagraph = (node: PMNode): boolean =>
  node.type.name === 'paragraph' && node.content.size === 0

/** The caret at the very start of a textblock that is the first child of `depth`'s node. */
function atContainerStart(state: EditorState, depth: number): boolean {
  const { $from, empty } = state.selection
  return empty && $from.parentOffset === 0 && $from.depth === depth + 1 && $from.index(depth) === 0
}

/** Backspace at the start of a callout turns it back into its blocks. */
export function unwrapCallout(state: EditorState, dispatch: Dispatch): boolean {
  const { $from } = state.selection
  const depth = ancestorDepth($from, 'callout')
  if (depth < 0 || !atContainerStart(state, depth)) return false
  if (dispatch) {
    const start = $from.before(depth)
    const node = $from.node(depth)
    const tr = state.tr.replaceWith(start, start + node.nodeSize, node.content)
    tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)))
    dispatch(tr.scrollIntoView())
  }
  return true
}

/** Enter on an empty last line of a callout leaves it, as in a list. */
export function exitCallout(state: EditorState, dispatch: Dispatch): boolean {
  const { $from, empty } = state.selection
  const depth = ancestorDepth($from, 'callout')
  if (depth < 0 || !empty || $from.depth !== depth + 1) return false
  const callout = $from.node(depth)
  const index = $from.index(depth)
  if (
    index !== callout.childCount - 1 ||
    callout.childCount < 2 ||
    !isEmptyParagraph($from.parent)
  ) {
    return false
  }
  if (dispatch) {
    const lineStart = $from.before(depth + 1)
    const after = $from.after(depth) - $from.parent.nodeSize
    const tr = state.tr.delete(lineStart, lineStart + $from.parent.nodeSize)
    tr.insert(after, state.schema.nodes.paragraph.create())
    tr.setSelection(TextSelection.create(tr.doc, after + 1))
    dispatch(tr.scrollIntoView())
  }
  return true
}

/**
 * Backspace at the start of an empty column removes it; the last one left is unwrapped into
 * plain blocks.
 */
export function removeEmptyColumn(state: EditorState, dispatch: Dispatch): boolean {
  const { $from } = state.selection
  const depth = ancestorDepth($from, 'column')
  if (depth < 1 || !atContainerStart(state, depth)) return false
  const column = $from.node(depth)
  if (column.childCount !== 1 || !isEmptyParagraph(column.child(0))) return false
  const columns = $from.node(depth - 1)
  const columnsStart = $from.before(depth - 1)
  const index = $from.index(depth - 1)
  if (dispatch) {
    const rest: PMNode[] = []
    columns.forEach((child, _offset, at) => {
      if (at !== index) rest.push(child)
    })
    let tr: Transaction
    let caret: number
    if (rest.length >= 2) {
      const next = columns.type.create(columns.attrs, Fragment.fromArray(rest))
      tr = state.tr.replaceWith(columnsStart, columnsStart + columns.nodeSize, next)
      const target = Math.max(0, index - 1)
      let pos = columnsStart + 1
      for (let k = 0; k < target; k += 1) pos += rest[k].nodeSize
      caret = pos + rest[target].nodeSize - 2
    } else {
      const blocks = rest[0]?.content ?? Fragment.empty
      tr = state.tr.replaceWith(columnsStart, columnsStart + columns.nodeSize, blocks)
      caret = columnsStart + (index === 0 ? 0 : blocks.size)
    }
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(caret, tr.doc.content.size)), -1))
    dispatch(tr.scrollIntoView())
  }
  return true
}

/** Enter in a table cell adds a line break: a Markdown table cell is one line. */
export function breakInCell(state: EditorState, dispatch: Dispatch): boolean {
  const { $from } = state.selection
  const cell = ancestorDepth($from, 'tableCell')
  const header = ancestorDepth($from, 'tableHeader')
  if (cell < 0 && header < 0) return false
  const hardBreak = state.schema.nodes.hardBreak
  if (!hardBreak || !$from.parent.isTextblock) return false
  if (dispatch) dispatch(state.tr.replaceSelectionWith(hardBreak.create()).scrollIntoView())
  return true
}

export const BlockKeys = Extension.create({
  name: 'paperBlockKeys',
  priority: 120,

  addKeyboardShortcuts() {
    const run = (command: (state: EditorState, dispatch: Dispatch) => boolean) => (): boolean =>
      command(this.editor.state, (tr) => this.editor.view.dispatch(tr))
    return {
      Backspace: () => run(unwrapCallout)() || run(removeEmptyColumn)(),
      Enter: () => run(exitCallout)() || run(breakInCell)()
    }
  }
})
