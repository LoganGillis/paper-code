import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Braces,
  ChartColumn,
  ClipboardPaste,
  Eraser,
  PanelBottom,
  Plus,
  SquareArrowOutUpRight,
  Table2,
  X
} from 'lucide-react'
import { defaultPageTitle } from '@shared/titles'
import { ICON_ACCENT } from '@shared/icons'
import { PAGE_TYPES } from '@shared/page-types'
import type { Page } from '@shared/api'
import { useWorkspace } from '@/lib/workspace'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/empty-state'
import { CodeEditor } from '@/components/code-editor'
import { createDebouncer, type DebouncedSave } from '@/lib/debounced-save'
import { ErrorBoundary } from '@/components/error-boundary'
import { PAGE_TITLE_MAX } from '@/lib/pages'
import { jumpTo, replaceDoc } from '@/lib/editor-jump'
import { undoWrite } from '@/lib/undo-write'
import { commitOpenEdits } from '@/lib/open-edits'
import { resolveJsonFormat, resolveJsonPaste } from '@/lib/json-actions'
import { useJsonPreview } from '@/lib/json-preview'
import { clearError, errorText, showError, showUndo } from '@/lib/notify'
import { CsvChart } from '@/components/csv-chart'
import { CsvEditor } from '@/components/csv-editor'
import { IconBadge, IconPicker } from '@/components/icon-picker'
import { MarkdownEditor } from '@/components/markdown-editor'
import { DeskBlotter } from '@/components/desk-blotter'
import { isDeskPageId } from '@/lib/desk'
import { isGuidePageId } from '@/lib/guide'
import { blockText, findRunBlock, parseBlockPageId } from '@/lib/run-block'
import { loadChartSpec, saveChartSpec, type ChartSpec } from '@/lib/chart-data'
import { clearRunDraft, setRunDraft } from '@/lib/run-drafts'
import { useRunPage } from '@/lib/run-page'
import { PageHeader } from '@/components/page-header'
import { RunButton } from '@/components/run-button'
import { cn } from '@/lib/utils'
import { EditorBar, EditorBarButton, Segmented } from '@/components/editor-bar'
import { PageActions } from '@/components/page-actions'
import { RunOutput } from '@/components/run-output'
import { useSavedFlash } from '@/components/saved-flash'
import { usePopoutOutput } from '@/lib/output-popout'

function descriptionHasText(content: string): boolean {
  try {
    const parsed = JSON.parse(content) as {
      content?: Array<{ content?: Array<{ text?: string }> }>
    }
    const text = (parsed.content ?? [])
      .flatMap((node) => node.content ?? [])
      .map((node) => node.text ?? '')
      .join('')
    return text.trim().length > 0
  } catch {
    return content.trim().length > 0
  }
}

function DescriptionField({
  content,
  readOnly,
  busy,
  onChange
}: {
  content: string
  readOnly: boolean
  /** True while this field's own edits are still being saved. */
  busy: () => boolean
  onChange: (value: string) => void
}): React.JSX.Element | null {
  const filled = descriptionHasText(content)
  const [open, setOpen] = useState(filled)
  const [draft, setDraft] = useState(content)
  const draftRef = useRef(content)
  const [shouldFocus, setShouldFocus] = useState(false)

  // Text from elsewhere replaces the draft; the echo of this field's own save does not.
  useEffect(() => {
    if (busy() || content === draftRef.current) return
    draftRef.current = content
    setDraft(content)
    if (descriptionHasText(content)) setOpen(true)
  }, [busy, content])

  if (!open) {
    if (readOnly) return null
    return (
      <button
        type="button"
        className="text-[13px] text-muted-foreground/0 transition-colors group-hover:text-muted-foreground hover:text-foreground"
        onClick={() => {
          setShouldFocus(true)
          setOpen(true)
        }}
      >
        <span className="inline-flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <Plus className="size-3" />
          Add a description
        </span>
      </button>
    )
  }
  return (
    <div
      className="text-muted-foreground"
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return
        if (!descriptionHasText(draft)) {
          setShouldFocus(false)
          setOpen(false)
        }
      }}
    >
      <MarkdownEditor
        content={draft}
        compact
        readOnly={readOnly}
        restoreFocus={shouldFocus}
        placeholder={readOnly ? '' : 'Add a description or instructions'}
        onChange={(value) => {
          draftRef.current = value
          setDraft(value)
          onChange(value)
        }}
      />
    </div>
  )
}

/** `save` should be stable: a new one starts a new debouncer (the old one flushes first). */
function useDebouncedSaver(
  pageId: string,
  save: (id: string, content: string) => Promise<boolean>
): DebouncedSave {
  const saver = useMemo(() => {
    const debouncer = createDebouncer(400)
    const run = (content: string): void =>
      debouncer.run(async () => {
        let saved: boolean
        try {
          saved = await save(pageId, content)
        } catch (cause) {
          showError(errorText(cause, 'Could not save the page'))
          throw cause
        }
        // The save already showed why; this tells flush() callers it failed.
        if (!saved) throw new Error('The page was not saved.')
      })
    return Object.assign(run, {
      cancel: debouncer.cancel,
      flush: debouncer.flush,
      busy: debouncer.busy
    })
  }, [pageId, save])
  // Leaving the page saves what is pending instead of dropping it.
  useEffect(() => () => void saver.flush().catch(() => undefined), [saver])
  return saver
}

function PagePane({ page, active }: { page: Page; active: boolean }): React.JSX.Element {
  const {
    renamePage,
    savePageContent,
    savePageDescription,
    updatePageAppearance,
    changePageType,
    preserveEditorFocus,
    pagesById,
    selectPage,
    saveBlockContent,
    flushSave,
    restorePageVersion,
    createPage,
    pageReloads
  } = useWorkspace()
  const { flash } = useSavedFlash()
  const preview = useJsonPreview()
  const jsonViewRef = useRef<EditorView | null>(null)
  const [title, setTitle] = useState(page.title)
  const titleRef = useRef(page.title)
  const savedTitleRef = useRef(page.title)
  // `source` is what the editor shows; `page.content` is what was last stored.
  const [source, setSource] = useState(page.content)
  const sourceRef = useRef(page.content)
  const edit = useCallback((next: string) => {
    sourceRef.current = next
    setSource(next)
  }, [])
  const typeTitle = useCallback((next: string) => {
    titleRef.current = next
    setTitle(next)
  }, [])
  const [restored, setRestored] = useState(0)
  // A script saved over this page: show the stored text, as a restore does.
  const reloaded = pageReloads[page.id] ?? 0
  const seenReload = useRef(reloaded)
  useEffect(() => {
    if (reloaded === seenReload.current) return
    seenReload.current = reloaded
    edit(page.content)
  }, [edit, page.content, reloaded])
  const runner = useRunPage({ tabId: page.id, shared: true })
  const { run, running } = runner
  const [consoleHeight, setConsoleHeight] = useState(() => {
    const stored = Number(window.localStorage.getItem('paper.consoleHeight'))
    return Number.isFinite(stored) && stored >= 88 ? stored : 144
  })
  const blockRef = useMemo(() => parseBlockPageId(page.id), [page.id])
  const parentPage = blockRef ? (pagesById[blockRef.pageId] ?? null) : null
  const saveSource = useCallback(
    async (id: string, content: string): Promise<boolean> => {
      if (blockRef) {
        return saveBlockContent(blockRef.pageId, blockRef.blockId, { source: content })
      }
      const saved = await savePageContent(id, content)
      if (saved) clearRunDraft(id, content)
      return saved
    },
    [blockRef, saveBlockContent, savePageContent]
  )
  const saveContent = useDebouncedSaver(page.id, saveSource)
  const saveDescription = useDebouncedSaver(page.id, savePageDescription)

  // Stored text replaces the editor's only when it came from elsewhere (a write-back, another
  // pane, a restore). The echo of this pane's own save, or text typed since, wins.
  useEffect(() => {
    if (blockRef || saveContent.busy() || page.content === sourceRef.current) return
    edit(page.content)
  }, [blockRef, edit, page.content, saveContent])

  // A block page follows later edits to its block in the page it came from.
  const parentContent = parentPage?.content
  const seenParent = useRef(parentContent)
  useEffect(() => {
    if (!blockRef || parentContent === undefined || parentContent === seenParent.current) return
    seenParent.current = parentContent
    if (saveContent.busy()) return
    const block = findRunBlock(parentContent, blockRef.blockId)
    if (!block) return
    const text = blockText(block)
    if (text !== sourceRef.current) edit(text)
  }, [blockRef, edit, parentContent, saveContent])

  useEffect(() => {
    savedTitleRef.current = page.title
    typeTitle(page.title)
  }, [page.title, typeTitle])

  const commitTitle = useCallback(async (): Promise<void> => {
    const next = titleRef.current.trim()
    if (next === savedTitleRef.current) return
    if (!next) {
      typeTitle(savedTitleRef.current)
      return
    }
    if (!(await renamePage(page.id, next))) typeTitle(savedTitleRef.current)
  }, [page.id, renamePage, typeTitle])

  /** Saves everything typed here that has not been saved yet; rejects if a save failed. */
  const flushAll = useCallback(() => {
    commitOpenEdits()
    return Promise.all([saveContent.flush(), saveDescription.flush(), commitTitle()]).then(
      () => undefined
    )
  }, [commitTitle, saveContent, saveDescription])

  // Closing or reloading the window, or quitting, saves first.
  useEffect(() => {
    const flush = (): Promise<void> => flushAll().catch(() => undefined)
    const onLeave = (): void => void flush()
    window.addEventListener('beforeunload', onLeave)
    window.addEventListener('pagehide', onLeave)
    const off = window.api?.onFlushSaves?.(flush)
    return () => {
      window.removeEventListener('beforeunload', onLeave)
      window.removeEventListener('pagehide', onLeave)
      off?.()
    }
  }, [flushAll])

  // Closing the tab keeps a title that is still being typed.
  useEffect(() => () => void commitTitle(), [commitTitle])

  const restoreVersion = useCallback(
    async (versionId: string): Promise<boolean> => {
      // Unsaved typing lands first, so the snapshot the restore takes includes it.
      await flushAll().catch(() => undefined)
      const updated = await restorePageVersion(page.id, versionId)
      if (!updated) return false
      edit(updated.content)
      setRestored((count) => count + 1)
      return true
    },
    [edit, flushAll, page.id, restorePageVersion]
  )

  const writeJson = useCallback(
    (next: string, message: string) => {
      const previous = sourceRef.current
      edit(next)
      replaceDoc(jsonViewRef.current, next)
      saveContent(next)
      clearError()
      showUndo(message, async () => {
        let done: boolean
        try {
          done = await undoWrite({
            current: () => jsonViewRef.current?.state.doc.toString() ?? sourceRef.current,
            applied: next,
            previous,
            // Drop the pending save of `next`, or it lands after this and redoes the change.
            cancelPending: saveContent.cancel,
            apply: (text) => {
              edit(text)
              replaceDoc(jsonViewRef.current, text)
            },
            save: async (text) => {
              saveContent(text)
              await saveContent.flush()
            }
          })
        } catch (cause) {
          showError(errorText(cause, 'Could not undo'))
          return
        }
        if (!done) toast.info('Not undone: the page has changed since.')
      })
    },
    [edit, saveContent]
  )

  const pasteJson = useCallback(async () => {
    let raw: string
    try {
      raw = await navigator.clipboard.readText()
    } catch (cause) {
      showError(errorText(cause, 'Could not read the clipboard'))
      return
    }
    const next = await resolveJsonPaste(raw, preview, {
      onCsv: (csv) => {
        void createPage(page.spaceId, 'csv', defaultPageTitle('csv'), csv)
      },
      onText: (text) => writeJson(text, 'Pasted as text')
    })
    if (next != null) writeJson(next.text, next.asText ? 'Pasted as text' : 'Pasted JSON')
  }, [createPage, page.spaceId, preview, writeJson])

  const formatJson = useCallback(async () => {
    const next = await resolveJsonFormat(sourceRef.current, preview, (offset) =>
      jumpTo(jsonViewRef.current, offset)
    )
    if (next != null) writeJson(next, 'Formatted JSON')
  }, [preview, writeJson])
  const locked =
    isGuidePageId(page.id) ||
    page.locked ||
    Boolean(parentPage?.locked) ||
    Boolean(blockRef && isGuidePageId(blockRef.pageId))
  const isCode = page.type === 'javascript' || page.type === 'typescript'
  const language = page.type === 'typescript' ? 'typescript' : 'javascript'
  const isCsv = page.type === 'csv'
  const isJson = page.type === 'json'
  const toolPage = PAGE_TYPES[page.type].kind !== 'markdown'
  const [csvView, setCsvView] = useState<'table' | 'chart'>(() =>
    window.localStorage.getItem(`paper.csvView.${page.id}`) === 'chart' ? 'chart' : 'table'
  )
  const [chartSpec, setChartSpec] = useState<ChartSpec | null>(() => loadChartSpec(page.id))

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== 's') return
      event.preventDefault()
      if (isGuidePageId(page.id)) return
      void (async () => {
        // The snapshot must hold what was just typed; a failed save has already said why.
        try {
          await flushAll()
        } catch {
          return
        }
        if (await flushSave(blockRef?.pageId ?? page.id)) flash()
      })()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, blockRef, flash, flushAll, flushSave, page.id])

  const output = usePopoutOutput(
    {
      key: page.id,
      title,
      accent: page.iconColor,
      run,
      running
    },
    runner.clear
  )

  const { execute } = runner
  const onRun = useCallback(async () => {
    if (page.type !== 'javascript' && page.type !== 'typescript') return
    await execute({
      language: page.type,
      source,
      spaceId: page.spaceId,
      pageId: blockRef?.pageId ?? page.id
    })
  }, [blockRef?.pageId, execute, page.id, page.spaceId, page.type, source])

  useEffect(() => () => clearRunDraft(page.id), [page.id])

  return (
    <article
      className="accent-select flex h-full min-h-0 flex-col select-text"
      style={{ '--page-accent': ICON_ACCENT[page.iconColor] } as React.CSSProperties}
    >
      <PageHeader
        wide={toolPage}
        icon={
          locked || blockRef ? (
            <IconBadge icon={page.icon} color={page.iconColor} className="size-9" />
          ) : (
            <IconPicker
              icon={page.icon}
              color={page.iconColor}
              size="lg"
              onChange={(appearance) => void updatePageAppearance(page.id, appearance)}
            />
          )
        }
        breadcrumb={
          blockRef ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
              onClick={() => void selectPage(blockRef.pageId, page.spaceId)}
            >
              <ArrowLeft className="size-3.5" />
              {parentPage?.title || 'Back'}
            </button>
          ) : null
        }
        title={
          blockRef || locked ? (
            <h1 className="w-full truncate text-[2.2rem] leading-[1.15] font-semibold tracking-[-0.04em]">
              {page.title}
            </h1>
          ) : (
            <input
              value={title}
              aria-label="Page title"
              className="w-full min-w-0 bg-transparent text-[2.2rem] leading-[1.15] font-semibold tracking-[-0.04em] outline-none placeholder:text-muted-foreground/70"
              placeholder="Untitled"
              maxLength={PAGE_TITLE_MAX}
              onChange={(event) => typeTitle(event.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                event.currentTarget.blur()
              }}
            />
          )
        }
        actions={
          blockRef || isGuidePageId(page.id) ? null : (
            <PageActions page={page} onRestoreVersion={restoreVersion} />
          )
        }
        state={
          toolPage && !blockRef ? (
            <DescriptionField
              key={restored}
              content={page.description}
              readOnly={locked}
              busy={saveDescription.busy}
              onChange={saveDescription}
            />
          ) : null
        }
      />

      {page.type === 'markdown' ? (
        <div className="min-h-0 w-full max-w-3xl flex-1 overflow-auto px-10 pr-12 pb-8">
          <MarkdownEditor
            content={source}
            restoreFocus={active && preserveEditorFocus}
            pageId={page.id}
            spaceId={page.spaceId}
            readOnly={locked}
            spellcheck={page.spellcheck}
            placeholder={locked ? '' : undefined}
            onChange={(content) => {
              edit(content)
              saveContent(content)
            }}
            active={active}
          />
        </div>
      ) : null}

      {isCsv ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-border/50">
          <EditorBar type="csv">
            <Segmented
              value={csvView}
              options={[
                { id: 'table', label: 'Table', icon: Table2 },
                { id: 'chart', label: 'Chart', icon: ChartColumn }
              ]}
              onChange={(id) => {
                setCsvView(id)
                window.localStorage.setItem(`paper.csvView.${page.id}`, id)
              }}
            />
          </EditorBar>
          {csvView === 'table' ? (
            <CsvEditor
              active={active}
              content={source}
              readOnly={locked}
              onChange={(next) => {
                if (locked) return
                edit(next)
                saveContent(next)
              }}
            />
          ) : (
            <CsvChart
              content={source}
              spec={chartSpec ?? undefined}
              accent={page.iconColor}
              height={320}
              onSpecChange={(next) => {
                setChartSpec(next)
                saveChartSpec(page.id, next)
              }}
            />
          )}
        </div>
      ) : null}

      {isJson ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-border/50">
          <EditorBar type="json">
            <EditorBarButton
              className="text-muted-foreground"
              disabled={locked}
              aria-label="Paste JSON from clipboard"
              onClick={() => void pasteJson()}
            >
              <ClipboardPaste className="size-3.5" />
              Paste
            </EditorBarButton>
            <EditorBarButton
              className="text-muted-foreground"
              disabled={locked}
              aria-label="Format JSON"
              onClick={() => void formatJson()}
            >
              <Braces className="size-3.5" />
              Format
            </EditorBarButton>
          </EditorBar>
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <CodeEditor
              active={active}
              accent={page.iconColor}
              restoreFocus={active && preserveEditorFocus}
              value={source}
              readOnly={locked}
              language="json"
              onFormat={locked ? undefined : () => void formatJson()}
              onEditorView={(view) => {
                jsonViewRef.current = view
              }}
              onChange={(content) => {
                if (locked) return
                edit(content)
                saveContent(content)
              }}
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
                      onClick={() => void pasteJson()}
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
      ) : null}

      {isCode ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <EditorBar type={language} className="border-t">
            <Segmented
              label="Language"
              value={language}
              options={[
                { id: 'javascript', label: 'JavaScript' },
                { id: 'typescript', label: 'TypeScript' }
              ]}
              disabled={locked}
              onChange={(id) =>
                void (blockRef
                  ? saveBlockContent(blockRef.pageId, blockRef.blockId, { language: id })
                  : changePageType(page.id, id))
              }
            />
            <RunButton
              accent={page.iconColor}
              running={running}
              shortcut
              onRun={() => void onRun()}
            />
          </EditorBar>
          <div className="min-h-0 flex-1 overflow-hidden">
            <CodeEditor
              active={active}
              accent={page.iconColor}
              restoreFocus={active && preserveEditorFocus}
              onRun={() => void onRun()}
              pageId={blockRef ? blockRef.pageId : page.id}
              spaceId={page.spaceId}
              value={source}
              readOnly={locked}
              language={language}
              onChange={(content) => {
                if (locked) return
                edit(content)
                if (!blockRef) setRunDraft(page.id, content)
                saveContent(content)
              }}
            />
          </div>
          {output.popped ? (
            <section className="flex h-10 shrink-0 items-center justify-between gap-3 border-t border-border/60 bg-sidebar/50 px-4">
              <p className="text-[12px] text-muted-foreground">Output is in its own window.</p>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-6 text-muted-foreground [&_svg]:size-3.5"
                  aria-label="Show output window"
                  onClick={output.show}
                >
                  <SquareArrowOutUpRight />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-6 text-muted-foreground [&_svg]:size-3.5"
                  aria-label="Dock output"
                  onClick={output.dock}
                >
                  <PanelBottom />
                </Button>
              </div>
            </section>
          ) : (
            <>
              <div
                className="console-resizer shrink-0"
                onMouseDown={(event) => {
                  event.preventDefault()
                  const startY = event.clientY
                  const startH = consoleHeight
                  const onMove = (move: MouseEvent): void => {
                    const next = Math.min(420, Math.max(88, startH + (startY - move.clientY)))
                    setConsoleHeight(next)
                    window.localStorage.setItem('paper.consoleHeight', String(next))
                  }
                  const onUp = (): void => {
                    window.removeEventListener('mousemove', onMove)
                    window.removeEventListener('mouseup', onUp)
                  }
                  window.addEventListener('mousemove', onMove)
                  window.addEventListener('mouseup', onUp)
                }}
              />
              <section
                className="shrink-0 overflow-auto bg-sidebar/50 px-4 py-2 shadow-[inset_0_10px_12px_-12px_rgb(0_0_0/0.28)] select-text"
                style={{ height: consoleHeight }}
              >
                <div className="mb-1 flex items-center justify-between">
                  <p className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                    Output
                  </p>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6 text-muted-foreground [&_svg]:size-3.5"
                      aria-label="Pop out output"
                      onClick={output.pop}
                    >
                      <SquareArrowOutUpRight />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6 text-muted-foreground [&_svg]:size-3.5"
                      aria-label="Clear output"
                      onClick={runner.clear}
                    >
                      <Eraser />
                    </Button>
                  </div>
                </div>
                {!run ? (
                  <p className="font-mono text-sm text-muted-foreground">
                    Run the snippet to see logs here.
                  </p>
                ) : (
                  <RunOutput run={run} />
                )}
              </section>
            </>
          )}
        </div>
      ) : null}
    </article>
  )
}

export function PageView(): React.JSX.Element {
  const { tabs, page, pagesById, beside, closeBeside, paneFocus, setPaneFocus } = useWorkspace()
  const [besideWidth, setBesideWidth] = useState(() => {
    const stored = Number(window.localStorage.getItem('paper.besideWidth'))
    return Number.isFinite(stored) && stored >= 280 ? stored : 420
  })
  const besidePage = beside ? pagesById[beside.pageId] : null

  if (tabs.length === 0) {
    return <DeskBlotter active />
  }

  const main = (
    <div
      className="relative min-h-0 min-w-0 flex-1"
      onMouseDown={() => setPaneFocus('main')}
      onFocus={() => setPaneFocus('main')}
    >
      {tabs.map((tab) => {
        const tabPage = pagesById[tab.pageId]
        if (!tabPage && !isDeskPageId(tab.pageId)) return null
        if (beside?.pageId === tab.pageId && page?.id !== tab.pageId) return null
        const active = page?.id === tab.pageId
        return (
          <div
            key={tab.pageId}
            className={cn('absolute inset-0 min-h-0 bg-paper', active ? 'z-10' : 'hidden')}
            aria-hidden={!active}
          >
            <ErrorBoundary label="This page">
              {isDeskPageId(tab.pageId) ? (
                <DeskBlotter active={active && paneFocus === 'main'} />
              ) : tabPage ? (
                <PagePane page={tabPage} active={active && paneFocus === 'main'} />
              ) : null}
            </ErrorBoundary>
          </div>
        )
      })}
    </div>
  )

  if (!beside || !besidePage) return <div className="flex h-full min-w-0">{main}</div>

  return (
    <div className="flex h-full min-w-0">
      {main}
      <div
        role="separator"
        aria-orientation="vertical"
        className="w-1.5 shrink-0 cursor-col-resize bg-border/50 hover:bg-foreground/15"
        onMouseDown={(event) => {
          event.preventDefault()
          const startX = event.clientX
          const startW = besideWidth
          const onMove = (move: MouseEvent): void => {
            const next = Math.min(720, Math.max(280, startW - (move.clientX - startX)))
            setBesideWidth(next)
            window.localStorage.setItem('paper.besideWidth', String(next))
          }
          const onUp = (): void => {
            window.removeEventListener('mousemove', onMove)
            window.removeEventListener('mouseup', onUp)
          }
          window.addEventListener('mousemove', onMove)
          window.addEventListener('mouseup', onUp)
        }}
      />
      <div
        className="relative min-h-0 shrink-0 overflow-hidden border-l border-border/60 bg-paper"
        style={{ width: besideWidth }}
        onMouseDown={() => setPaneFocus('beside')}
        onFocus={() => setPaneFocus('beside')}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2 z-20 size-7"
          aria-label="Close beside"
          onClick={() => closeBeside()}
        >
          <X className="size-3.5" />
        </Button>
        {/* Keyed by page: undo, run output, and views belong to one page. */}
        <ErrorBoundary key={besidePage.id} label="This page">
          <PagePane page={besidePage} active={paneFocus === 'beside'} />
        </ErrorBoundary>
      </div>
    </div>
  )
}
