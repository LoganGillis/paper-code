import { useCallback, useEffect, useMemo, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import {
  Braces,
  Check,
  CircleAlert,
  ClipboardPaste,
  FileText,
  ListTree,
  Table2
} from 'lucide-react'
import type { Page } from '@shared/api'
import { tableFromJson, tableToGrid } from '@shared/convert'
import { serializeCsv } from '@shared/csv'
import {
  jsonErrorAt,
  jsonPathAt,
  lineColumnAt,
  parseJsonExact,
  rawNumbersAsText,
  type JsonFormatOptions,
  type JsonIndent
} from '@shared/json-text'
import { CodeEditor } from '@/components/code-editor'
import { CsvEditor } from '@/components/csv-editor'
import { EditorBar } from '@/components/editor-bar'
import { EmptyState } from '@/components/empty-state'
import { JsonTools } from '@/components/json-tools'
import { JsonTree } from '@/components/json-tree'
import { StatusLine } from '@/components/status-line'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { jumpTo } from '@/lib/editor-jump'
import {
  loadJsonIndent,
  resolveJsonEscape,
  resolveJsonRewrite,
  saveJsonIndent
} from '@/lib/json-actions'
import { useJsonPreview } from '@/lib/json-preview'
import type { TreeExpansion } from '@/lib/json-tree'
import { errorText, showError } from '@/lib/notify'
import { cn } from '@/lib/utils'

type JsonView = 'text' | 'tree' | 'table'

// Past this many characters a check takes a frame or more, so it waits for a pause in typing.
const LARGE_TEXT = 200_000
const PAUSE_MS = 150
const FLASH_MS = 1600

type Problem = { offset: number; message: string; line: number; column: number }

type Parsed = { value: unknown; raw: boolean } | { problem: Problem | null }

function problemOf(text: string): Problem | null {
  try {
    const at = jsonErrorAt(text)
    return at ? { ...at, ...lineColumnAt(text, at.offset) } : null
  } catch {
    // Nested too deep for the checker to walk.
    return null
  }
}

function readJson(text: string): Parsed {
  try {
    return parseJsonExact(text)
  } catch {
    return { problem: problemOf(text) }
  }
}

function storedView(pageId: string): JsonView {
  const stored = window.localStorage.getItem(`paper.jsonView.${pageId}`)
  return stored === 'tree' || stored === 'table' ? stored : 'text'
}

const noop = (): void => undefined

/**
 * Where `text` stops being JSON, or null when it is valid. A large text is checked once typing
 * pauses, and until its first check the answer is undefined.
 */
function useProblem(text: string, enabled: boolean): Problem | null | undefined {
  const large = text.length > LARGE_TEXT
  const quick = useMemo(
    () => (enabled && !large ? problemOf(text) : undefined),
    [enabled, large, text]
  )
  const [slow, setSlow] = useState<{ problem: Problem | null } | null>(null)
  useEffect(() => {
    if (!enabled || !large) return
    const timer = window.setTimeout(() => setSlow({ problem: problemOf(text) }), PAUSE_MS)
    return () => window.clearTimeout(timer)
  }, [enabled, large, text])
  return large ? slow?.problem : quick
}

/** A JSON page under its header: tools and views in the bar, the view, then the status line. */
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
  const [view, setView] = useState<JsonView>(() => storedView(page.id))
  const blank = !source.trim()
  const shown: JsonView = blank ? 'text' : view

  // The tree and the table need the value; the text view never parses.
  const needsValue = shown !== 'text'
  const parsed = useMemo(() => (needsValue ? readJson(source) : null), [needsValue, source])
  const invalid = parsed !== null && 'problem' in parsed
  const checked = useProblem(source, parsed === null)
  const problem = parsed === null ? checked : 'problem' in parsed ? parsed.problem : null

  const table = useMemo(() => {
    if (shown !== 'table' || parsed === null || 'problem' in parsed) return null
    const data = tableFromJson(parsed.raw ? rawNumbersAsText(parsed.value) : parsed.value)
    if (!data) return { csv: null, why: 'A single value has no table.' }
    if (data.rows.length === 0) return { csv: null, why: 'There are no rows to show.' }
    return { csv: serializeCsv(tableToGrid(data)), why: null }
  }, [parsed, shown])

  const [expansion, setExpansion] = useState<TreeExpansion | null>(null)
  const [treePath, setTreePath] = useState<string | null>(null)
  const [treeNote, setTreeNote] = useState<string | null>(null)
  const [cursorPath, setCursorPath] = useState<string | null>(null)
  // Counts cursor moves: the path is read again after each one.
  const [moves, setMoves] = useState(0)
  const moved = useCallback(() => setMoves((count) => count + 1), [])
  const [flash, setFlash] = useState<{ text: string } | null>(null)
  const say = useCallback((text: string) => setFlash({ text }), [])
  const [jump, setJump] = useState<{ offset: number } | null>(null)

  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS)
    return () => window.clearTimeout(timer)
  }, [flash])

  useEffect(() => {
    const editor = viewRef.current
    if (shown !== 'text' || !editor) return
    const read = (): void => {
      const { doc, selection } = editor.state
      const head = Math.min(selection.main.head, doc.length)
      // The path depends on nothing past the end of the cursor's line.
      setCursorPath(jsonPathAt(editor.state.sliceDoc(0, doc.lineAt(head).to), head))
    }
    if (editor.state.doc.length <= LARGE_TEXT) {
      read()
      return
    }
    const timer = window.setTimeout(read, PAUSE_MS)
    return () => window.clearTimeout(timer)
  }, [moves, shown, source, viewRef])

  const chooseView = useCallback(
    (next: JsonView) => {
      setView(next)
      window.localStorage.setItem(`paper.jsonView.${page.id}`, next)
    },
    [page.id]
  )

  const goTo = useCallback(
    (offset: number) => {
      chooseView('text')
      setJump({ offset })
    },
    [chooseView]
  )

  // The editor can only take the cursor once it is showing again.
  useEffect(() => {
    if (!jump || shown !== 'text') return
    jumpTo(viewRef.current, jump.offset)
    setJump(null)
    moved()
  }, [jump, moved, shown, viewRef])

  const rewrite = useCallback(
    async (options: JsonFormatOptions) => {
      if (locked) return
      const text = viewRef.current?.state.doc.toString() ?? source
      const result = await resolveJsonRewrite(text, preview, options, goTo)
      if (result.status === 'changed') onWrite(result.text, result.message)
      else if (result.status === 'same') say(result.message)
    },
    [goTo, locked, onWrite, preview, say, source, viewRef]
  )
  const format = useCallback(() => void rewrite({ indent: loadJsonIndent() }), [rewrite])
  const minify = useCallback(() => void rewrite({ minify: true }), [rewrite])
  const sortKeys = useCallback(
    () => void rewrite({ sortKeys: true, indent: loadJsonIndent() }),
    [rewrite]
  )
  const pickIndent = useCallback(
    (indent: JsonIndent) => {
      saveJsonIndent(indent)
      void rewrite({ indent })
    },
    [rewrite]
  )

  const escape = useCallback(
    (mode: 'escape' | 'unescape') => {
      const editor = viewRef.current
      if (!editor || locked) return
      const { from, to } = editor.state.selection.main
      const result = resolveJsonEscape(editor.state.doc.toString(), from, to, mode)
      if (result.status === 'same') say(result.message)
      if (result.status !== 'changed') return
      onWrite(result.edit.text, result.message)
      editor.dispatch({
        selection: { anchor: result.edit.from, head: result.edit.to },
        scrollIntoView: true
      })
    },
    [locked, onWrite, say, viewRef]
  )

  // Option-Shift-F, M, and S, only while the text editor or the tree has focus. Caught on the way
  // down, because CodeMirror binds Shift-Alt-M on the Mac to its tab focus mode.
  const onToolKey = (event: React.KeyboardEvent): void => {
    if (!event.altKey || !event.shiftKey || event.metaKey || event.ctrlKey) return
    if (locked || event.defaultPrevented || event.target instanceof HTMLInputElement) return
    const tools: Record<string, () => void> = { KeyF: format, KeyM: minify, KeyS: sortKeys }
    const run = tools[event.code]
    if (!run) return
    event.preventDefault()
    event.stopPropagation()
    run()
  }

  const path = shown === 'text' ? cursorPath : shown === 'tree' && !invalid ? treePath : null
  const note = shown === 'tree' && !invalid ? treeNote : null
  const copyPath = (): void => {
    if (!path) return
    navigator.clipboard
      .writeText(path)
      .then(() => say('Copied path'))
      .catch((cause) => showError(errorText(cause, 'Could not copy to the clipboard')))
  }

  const treeOff = blank ? 'Nothing to show yet' : null
  const tableOff = blank
    ? 'Nothing to show yet'
    : problem || invalid
      ? 'Fix the JSON to see it as a table'
      : /^\s*[[{]/.test(source)
        ? null
        : 'A single value has no table'

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-border/50">
      <EditorBar type="json">
        <JsonTools
          locked={locked}
          textView={shown === 'text'}
          hasSelection={() => viewRef.current?.state.selection.main.empty === false}
          onPaste={onPaste}
          onFormat={format}
          onIndent={pickIndent}
          onMinify={minify}
          onSortKeys={sortKeys}
          onEscape={() => escape('escape')}
          onUnescape={() => escape('unescape')}
          onFocusEditor={() => viewRef.current?.focus()}
        />
        <ToggleGroup
          type="single"
          value={shown}
          aria-label="View"
          onValueChange={(next) => {
            if (next && next !== shown) chooseView(next as JsonView)
          }}
        >
          <ToggleGroupItem value="text">
            <FileText className="size-3.5" />
            Text
          </ToggleGroupItem>
          <span title={treeOff ?? undefined}>
            <ToggleGroupItem value="tree" disabled={treeOff !== null}>
              <ListTree className="size-3.5" />
              Tree
            </ToggleGroupItem>
          </span>
          <span title={tableOff ?? undefined}>
            <ToggleGroupItem value="table" disabled={tableOff !== null && shown !== 'table'}>
              <Table2 className="size-3.5" />
              Table
            </ToggleGroupItem>
          </span>
        </ToggleGroup>
      </EditorBar>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          // Stays laid out while another view shows: a large editor that is written to while
          // it is display: none loses its line heights and breaks.
          className={cn('absolute inset-0', shown === 'text' ? null : 'invisible')}
          aria-hidden={shown !== 'text'}
          onKeyDownCapture={onToolKey}
          onKeyUp={moved}
          onMouseUp={moved}
          onFocus={moved}
        >
          <CodeEditor
            active={active && shown === 'text'}
            accent={page.iconColor}
            restoreFocus={restoreFocus}
            value={source}
            readOnly={locked}
            language="json"
            syntaxLabel={false}
            onFormat={locked ? undefined : format}
            onEditorView={(editor) => {
              viewRef.current = editor
              moved()
            }}
            onChange={onChange}
          />
          {blank ? (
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
        {parsed !== null && 'problem' in parsed ? (
          <EmptyState
            icon={CircleAlert}
            className="absolute inset-0"
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => (parsed.problem ? goTo(parsed.problem.offset) : chooseView('text'))}
              >
                {parsed.problem ? 'Go to the error' : 'Show as text'}
              </Button>
            }
          >
            {parsed.problem
              ? `This is not valid JSON. Line ${parsed.problem.line}, column ${parsed.problem.column}: ${parsed.problem.message}.`
              : 'This is not valid JSON.'}
          </EmptyState>
        ) : null}
        {shown === 'tree' && parsed !== null && 'value' in parsed ? (
          <div className="absolute inset-0 flex flex-col" onKeyDownCapture={onToolKey}>
            <JsonTree
              value={parsed.value}
              expansion={expansion}
              onExpansion={setExpansion}
              onPath={setTreePath}
              onNote={setTreeNote}
              onCopied={say}
            />
          </div>
        ) : null}
        {table?.csv != null ? (
          <div className="absolute inset-0 flex min-h-0 flex-col">
            <CsvEditor content={table.csv} readOnly onChange={noop} />
          </div>
        ) : null}
        {table?.why ? (
          <EmptyState
            icon={Table2}
            className="absolute inset-0"
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => chooseView('tree')}>
                <ListTree className="size-3.5" />
                Show the tree
              </Button>
            }
          >
            {table.why}
          </EmptyState>
        ) : null}
      </div>
      <StatusLine>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {blank ? (
            <span>Empty</span>
          ) : problem ? (
            <button
              type="button"
              title="Go to the error"
              className="flex min-w-0 items-center gap-1.5 text-destructive/80 hover:text-destructive"
              onClick={() => goTo(problem.offset)}
            >
              <CircleAlert className="size-3 shrink-0" />
              <span className="truncate">
                Line {problem.line}, column {problem.column}: {problem.message}
              </span>
            </button>
          ) : invalid ? (
            <span className="text-destructive/80">Not valid JSON</span>
          ) : problem === null ? (
            <span className="flex items-center gap-1.5">
              <Check className="size-3" />
              Valid JSON
            </span>
          ) : null}
          {note ? <span className="shrink-0">{note}</span> : null}
        </div>
        <span role="status" aria-live="polite" className="shrink-0 text-foreground/70">
          {flash?.text}
        </span>
        {path !== null ? (
          <button
            type="button"
            title={path ? 'Copy path' : undefined}
            disabled={!path}
            className="json-status-path max-w-[60%] min-w-0 enabled:hover:text-foreground"
            onClick={copyPath}
          >
            {path || '(root)'}
          </button>
        ) : null}
      </StatusLine>
    </div>
  )
}
