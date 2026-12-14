import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { TextSelection, type Transaction } from '@tiptap/pm/state'
import { docHeadings, type DocHeading } from '@/lib/doc-outline'
import { TableOfContents } from '@/lib/md-schema'
import { cn } from '@/lib/utils'

export const PaperTableOfContents = TableOfContents.extend({
  addNodeView() {
    return ReactNodeViewRenderer(TocView)
  }
})

function useHeadings(editor: Editor): DocHeading[] {
  const [headings, setHeadings] = useState(() => docHeadings(editor.state.doc))
  useEffect(() => {
    let key = JSON.stringify(headings)
    const update = ({ transaction }: { transaction: Transaction }): void => {
      if (!transaction.docChanged) return
      const next = docHeadings(editor.state.doc)
      const nextKey = JSON.stringify(next)
      if (nextKey === key) return
      key = nextKey
      setHeadings(next)
    }
    editor.on('transaction', update)
    return () => {
      editor.off('transaction', update)
    }
    // The subscription is set up once per editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])
  return headings
}

function TocView({ editor, selected }: ReactNodeViewProps): React.JSX.Element {
  const headings = useHeadings(editor)
  const top = Math.min(...headings.map((item) => item.level), 3)

  const jump = (item: DocHeading): void => {
    const dom = editor.view.nodeDOM(item.pos)
    if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'start', behavior: 'smooth' })
    if (editor.isEditable) {
      const selection = TextSelection.near(editor.state.doc.resolve(item.pos + 1))
      editor.view.dispatch(editor.state.tr.setSelection(selection))
      editor.view.focus()
    }
  }

  return (
    <NodeViewWrapper
      className={cn('paper-toc my-3 rounded-lg py-1', selected && 'ring-2 ring-ring/40')}
    >
      <nav contentEditable={false} aria-label="Contents">
        {headings.length === 0 ? (
          <p className="px-2 py-1 text-sm text-muted-foreground">
            Headings on this page will be listed here.
          </p>
        ) : (
          <ol className="m-0 list-none p-0">
            {headings.map((item) => (
              <li key={item.pos} style={{ paddingLeft: `${(item.level - top) * 1.1}rem` }}>
                <button
                  type="button"
                  className="paper-toc-link w-full truncate rounded-md px-2 py-0.5 text-left text-sm"
                  onClick={() => jump(item)}
                >
                  {item.text || 'Untitled'}
                </button>
              </li>
            ))}
          </ol>
        )}
      </nav>
    </NodeViewWrapper>
  )
}
