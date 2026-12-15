import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const IN_PARENT: Record<string, string> = {
  taskItem: 'To-do',
  listItem: 'List',
  blockquote: 'Quote',
  callout: 'Type something…',
  detailsContent: 'Empty toggle. Type or drop blocks in.',
  tableCell: '',
  tableHeader: ''
}

/**
 * The hint an empty block shows, Notion-like: its kind for headings, items, quotes, and toggles,
 * "Type '/' for commands" on any other empty line, and `fallback` on a page with nothing in it.
 */
export function placeholderFor(
  node: { name: string; level?: number },
  parent: string,
  docEmpty: boolean,
  fallback: string
): string {
  if (node.name === 'heading') return `Heading ${node.level ?? 1}`
  if (node.name === 'detailsSummary') return 'Toggle'
  if (node.name !== 'paragraph' || !fallback) return ''
  if (docEmpty) return fallback
  return IN_PARENT[parent] ?? "Type '/' for commands"
}

/** Shows {@link placeholderFor} on the empty block holding the caret, and nowhere else. */
export const PaperPlaceholder = Extension.create<{ placeholder: string }>({
  name: 'paperPlaceholder',

  addOptions() {
    return { placeholder: '' }
  },

  addProseMirrorPlugins() {
    const { editor } = this
    const fallback = this.options.placeholder
    return [
      new Plugin({
        key: new PluginKey('paperPlaceholder'),
        props: {
          decorations: (state) => {
            if (!editor.isEditable) return null
            const { $anchor } = state.selection
            const node = $anchor.parent
            if (!node.isTextblock || node.content.size > 0 || $anchor.depth < 1) return null
            const first = state.doc.firstChild
            const docEmpty =
              state.doc.childCount === 1 && !!first?.isTextblock && first.content.size === 0
            const text = placeholderFor(
              { name: node.type.name, level: Number(node.attrs.level) || undefined },
              $anchor.node($anchor.depth - 1).type.name,
              docEmpty,
              fallback
            )
            if (!text) return null
            const from = $anchor.before()
            return DecorationSet.create(state.doc, [
              Decoration.node(from, from + node.nodeSize, {
                class: docEmpty ? 'is-empty is-editor-empty' : 'is-empty',
                'data-placeholder': text
              })
            ])
          }
        }
      })
    ]
  }
})
