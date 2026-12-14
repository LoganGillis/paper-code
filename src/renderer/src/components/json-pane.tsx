import { useCallback } from 'react'
import type { EditorView } from '@codemirror/view'
import { Braces, ClipboardPaste } from 'lucide-react'
import type { Page } from '@shared/api'
import { CodeEditor } from '@/components/code-editor'
import { EditorBar, EditorBarButton } from '@/components/editor-bar'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { jumpTo } from '@/lib/editor-jump'
import { resolveJsonFormat } from '@/lib/json-actions'
import { useJsonPreview } from '@/lib/json-preview'

/** A JSON page under its header: the bar with its tools, then the editor. */
export function JsonPane({
  page,
  active,
  locked,
  source,
  restoreFocus,
  viewRef,
  onChange,
  onWrite,
  onPaste
}: {
  page: Page
  active: boolean
  locked: boolean
  source: string
  restoreFocus: boolean
  /** The text editor's view. The page writes to it too, so Undo shows at once. */
  viewRef: React.RefObject<EditorView | null>
  onChange: (content: string) => void
  /** Replaces the whole text, saves it, and offers Undo. */
  onWrite: (next: string, message: string) => void
  onPaste: () => void
}): React.JSX.Element {
  const preview = useJsonPreview()

  const format = useCallback(async () => {
    const text = viewRef.current?.state.doc.toString() ?? source
    const next = await resolveJsonFormat(text, preview, (offset) => jumpTo(viewRef.current, offset))
    if (next != null) onWrite(next, 'Formatted JSON')
  }, [onWrite, preview, source, viewRef])

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-border/50">
      <EditorBar type="json">
        <EditorBarButton
          className="text-muted-foreground"
          disabled={locked}
          aria-label="Paste JSON from clipboard"
          onClick={onPaste}
        >
          <ClipboardPaste className="size-3.5" />
          Paste
        </EditorBarButton>
        <EditorBarButton
          className="text-muted-foreground"
          disabled={locked}
          aria-label="Format JSON"
          onClick={() => void format()}
        >
          <Braces className="size-3.5" />
          Format
        </EditorBarButton>
      </EditorBar>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <CodeEditor
          active={active}
          accent={page.iconColor}
          restoreFocus={restoreFocus}
          value={source}
          readOnly={locked}
          language="json"
          onFormat={locked ? undefined : () => void format()}
          onEditorView={(view) => {
            viewRef.current = view
          }}
          onChange={onChange}
        />
        {!source.trim() ? (
          <EmptyState
            icon={Braces}
            className="pointer-events-none absolute inset-0"
            action={
              locked ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="pointer-events-auto"
                  onClick={onPaste}
                >
                  <ClipboardPaste className="size-3.5" />
                  Paste JSON
                </Button>
              )
            }
          >
            This JSON page is empty. Type or paste some JSON.
          </EmptyState>
        ) : null}
      </div>
    </div>
  )
}
