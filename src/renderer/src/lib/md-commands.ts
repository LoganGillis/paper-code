import type { Editor, JSONContent } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import type { CalloutKind } from '@shared/markdown-attrs'

/** The textblock the caret is in, when it is a plain paragraph. */
function currentParagraph(editor: Editor): { pos: number; content: JSONContent[] } | null {
  const { $from } = editor.state.selection
  if ($from.parent.type.name !== 'paragraph') return null
  const json = $from.parent.toJSON() as JSONContent
  return { pos: $from.before(), content: json.content ?? [] }
}

/** Replaces the caret's paragraph with `node`, or inserts it there, then puts the caret at `inner`. */
function replaceParagraph(editor: Editor, node: JSONContent, caretOffset: number): boolean {
  const here = currentParagraph(editor)
  if (!here) return editor.chain().focus().insertContent(node).run()
  const size = editor.state.doc.nodeAt(here.pos)?.nodeSize ?? 0
  return editor
    .chain()
    .focus()
    .insertContentAt({ from: here.pos, to: here.pos + size }, node)
    .command(({ tr }) => {
      const at = Math.min(here.pos + caretOffset, tr.doc.content.size)
      tr.setSelection(TextSelection.near(tr.doc.resolve(at)))
      return true
    })
    .run()
}

/** Turns the caret's paragraph into a toggle whose summary is that text. */
export function insertToggle(editor: Editor, level: 1 | 2 | 3 | null = null): boolean {
  const here = currentParagraph(editor)
  const text = (here?.content ?? []).filter((node) => node.type === 'text')
  const summaryEnd = 2 + text.reduce((sum, node) => sum + (node.text?.length ?? 0), 0)
  return replaceParagraph(
    editor,
    {
      type: 'details',
      attrs: { open: true, level },
      content: [
        { type: 'detailsSummary', content: text },
        { type: 'detailsContent', content: [{ type: 'paragraph' }] }
      ]
    },
    summaryEnd
  )
}

/** Wraps the caret's paragraph in a callout. */
export function insertCallout(editor: Editor, kind: CalloutKind = 'note'): boolean {
  const here = currentParagraph(editor)
  const content = here?.content ?? []
  return replaceParagraph(
    editor,
    { type: 'callout', attrs: { kind }, content: [{ type: 'paragraph', content }] },
    2 +
      content.reduce((sum, node) => sum + (node.type === 'text' ? (node.text?.length ?? 0) : 1), 0)
  )
}

/** `count` columns; the caret's text goes in the first one. */
export function insertColumns(editor: Editor, count: 2 | 3 | 4): boolean {
  const here = currentParagraph(editor)
  const first = here?.content.length
    ? { type: 'paragraph', content: here.content }
    : { type: 'paragraph' }
  const columns = Array.from({ length: count }, (_, k) => ({
    type: 'column',
    content: [k === 0 ? first : { type: 'paragraph' }]
  }))
  return replaceParagraph(editor, { type: 'columns', content: columns }, 3)
}

export function insertTable(editor: Editor, rows = 3, cols = 3): boolean {
  return editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run()
}

export function insertBlock(editor: Editor, node: JSONContent): boolean {
  return editor.chain().focus().insertContent(node).run() && keepTrailingParagraph(editor)
}

/** After an atom block lands at the very end, adds an empty line below it so typing can go on. */
export function keepTrailingParagraph(editor: Editor): boolean {
  const { doc } = editor.state
  const last = doc.lastChild
  if (!last || last.isTextblock || !last.isAtom) return true
  const { from } = editor.state.selection
  if (from < doc.content.size - last.nodeSize) return true
  return editor.chain().insertContentAt(doc.content.size, { type: 'paragraph' }).run()
}
