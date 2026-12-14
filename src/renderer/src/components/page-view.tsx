import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import { ArrowLeft, ImagePlus, Lock, Plus, X } from 'lucide-react'
import { defaultPageTitle } from '@shared/titles'
import { ICON_ACCENT } from '@shared/icons'
import { PAGE_TYPES } from '@shared/page-types'
import type { Page } from '@shared/api'
import { useWorkspace } from '@/lib/workspace'
import { Button } from '@/components/ui/button'
import { CodeEditor } from '@/components/code-editor'
import { createDebouncer, type DebouncedSave } from '@/lib/debounced-save'
import { ErrorBoundary } from '@/components/error-boundary'
import { PAGE_TITLE_MAX } from '@/lib/pages'
import { replaceDoc } from '@/lib/editor-jump'
import { undoWrite } from '@/lib/undo-write'
import { commitOpenEdits } from '@/lib/open-edits'
import { resolveJsonPaste } from '@/lib/json-actions'
import { useJsonPreview } from '@/lib/json-preview'
import { clearError, errorText, showError, showUndo } from '@/lib/notify'
import { CsvPane } from '@/components/csv-pane'
import { JsonPane } from '@/components/json-pane'
import { IconBadge, IconPicker } from '@/components/icon-picker'
import { MarkdownEditor, type MarkdownEditorApi } from '@/components/markdown-editor'
import { PageBreadcrumbs } from '@/components/page-breadcrumbs'
import { CoverPicker, PageCover } from '@/components/page-cover'
import { docWordCount, editedAgo } from '@/lib/page-meta'
import { useNow } from '@/lib/use-now'
import { DeskBlotter } from '@/components/desk-blotter'
import { GuidePane } from '@/components/guide-pane'
import { isDeskPageId } from '@/lib/desk'
import { isGuidePageId } from '@/lib/guide'
import { blockText, findRunBlock, parseBlockPageId } from '@/lib/run-block'
import { clearRunDraft, setRunDraft } from '@/lib/run-drafts'
import { useRunPage } from '@/lib/run-page'
import { PageHeader } from '@/components/page-header'
import { RunButton } from '@/components/run-button'
import { cn } from '@/lib/utils'
import { EditorBar, Segmented } from '@/components/editor-bar'
import { PageActions } from '@/components/page-actions'
import { OutputDock } from '@/components/output-panel'
import { registerPane } from '@/lib/page-panes'
import { useSavedFlash } from '@/components/saved-flash'
import { useRunClock } from '@/lib/run-clock'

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

/** "Edited 3 min ago · 512 words" under a Markdown page's title. */
function PageMeta({ page, locked }: { page: Page; locked: boolean }): React.JSX.Element {
  const now = useNow(30_000)
  const words = useMemo(() => docWordCount(page.content), [page.content])
  return (
    <p className="paper-page-meta mt-2 mb-5 flex items-center gap-1.5">
      {locked ? (
        <>
          <Lock className="size-3" />
          <span>Locked</span>
          <span aria-hidden>·</span>
        </>
      ) : null}
      <span>Edited {editedAgo(page.updatedAt, now)}</span>
      <span aria-hidden>·</span>
      <span>
        {words.toLocaleString()} {words === 1 ? 'word' : 'words'}
      </span>
    </p>
  )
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
  const [cover, setCover] = useState<string | null>(null)
  const editorApi = useRef<MarkdownEditorApi>(null)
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
  const { execute, timing } = useRunClock(runner)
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

  // Menus, tabs, and the palette save this pane's typing before they read or copy the page.
  useEffect(
    () =>
      registerPane(blockRef?.pageId ?? page.id, {
        flush: flushAll,
        restoreVersion: blockRef ? undefined : restoreVersion
      }),
    [blockRef, flushAll, page.id, restoreVersion]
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

  const accent = { '--page-accent': ICON_ACCENT[page.iconColor] } as React.CSSProperties
  const breadcrumb = blockRef ? (
    <button
      type="button"
      className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
      onClick={() => void selectPage(blockRef.pageId, page.spaceId)}
    >
      <ArrowLeft className="size-3.5" />
      {parentPage?.title || 'Back'}
    </button>
  ) : isGuidePageId(page.id) ? null : (
    <PageBreadcrumbs page={page} title={title} />
  )
  const iconControl = (size: 'lg' | 'xl'): React.JSX.Element =>
    locked || blockRef ? (
      <IconBadge
        icon={page.icon}
        color={page.iconColor}
        className={size === 'xl' ? 'size-14 rounded-xl' : 'size-9'}
      />
    ) : (
      <IconPicker
        icon={page.icon}
        color={page.iconColor}
        size={size}
        onChange={(appearance) => void updatePageAppearance(page.id, appearance)}
      />
    )
  const titleControl = (className: string): React.JSX.Element =>
    blockRef || locked ? (
      <h1 className={cn('w-full truncate', className)}>{page.title}</h1>
    ) : (
      <input
        value={title}
        aria-label="Page title"
        className={cn(
          'w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground/50',
          className
        )}
        placeholder="Untitled"
        maxLength={PAGE_TITLE_MAX}
        onChange={(event) => typeTitle(event.target.value)}
        onBlur={() => void commitTitle()}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'ArrowDown') return
          event.preventDefault()
          event.currentTarget.blur()
          // Enter goes on to the page's text, as in Notion.
          if (page.type === 'markdown') editorApi.current?.focusStart()
        }}
      />
    )

  if (page.type === 'markdown') {
    return (
      <article className="accent-select flex h-full min-h-0 flex-col select-text" style={accent}>
        <div className="paper-page-bar flex h-11 shrink-0 items-center gap-2 pr-3 pl-6">
          <div className="min-w-0 flex-1">{breadcrumb}</div>
          <PageActions page={page} />
        </div>
        <div className="paper-page-scroll min-h-0 flex-1 overflow-auto">
          {cover ? (
            <PageCover
              cover={cover}
              editable={!locked}
              onChange={(next) => editorApi.current?.setCover(next)}
            />
          ) : null}
          <div className="w-full max-w-3xl px-10 pr-12 pb-8">
            <header className={cn('group/header relative px-1', cover ? '-mt-9' : 'pt-10')}>
              {iconControl('xl')}
              <div className="flex h-8 items-center gap-1">
                {!locked && !cover ? (
                  <CoverPicker current={null} onPick={(next) => editorApi.current?.setCover(next)}>
                    <button
                      type="button"
                      className="paper-header-action opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100"
                    >
                      <ImagePlus className="size-3.5" />
                      Add cover
                    </button>
                  </CoverPicker>
                ) : null}
              </div>
              {titleControl(
                'text-[2.5rem] leading-[1.15] font-bold tracking-[-0.035em] text-foreground'
              )}
              <PageMeta page={page} locked={locked} />
            </header>
            <MarkdownEditor
              ref={editorApi}
              onCover={setCover}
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
        </div>
      </article>
    )
  }

  return (
    <article className="accent-select flex h-full min-h-0 flex-col select-text" style={accent}>
      <PageHeader
        wide={toolPage}
        icon={iconControl('lg')}
        breadcrumb={breadcrumb}
        title={titleControl('text-[2.2rem] leading-[1.15] font-semibold tracking-[-0.04em]')}
        actions={<PageActions page={page} />}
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

      {isCsv ? (
        <CsvPane
          page={page}
          active={active}
          locked={locked}
          source={source}
          onChange={(next) => {
            if (locked) return
            edit(next)
            saveContent(next)
          }}
        />
      ) : null}

      {isJson ? (
        <JsonPane
          page={page}
          active={active}
          locked={locked}
          source={source}
          restoreFocus={active && preserveEditorFocus}
          viewRef={jsonViewRef}
          onPaste={() => void pasteJson()}
          onWrite={writeJson}
          onChange={(content) => {
            if (locked) return
            edit(content)
            saveContent(content)
          }}
        />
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
          <OutputDock
            id={page.id}
            title={title}
            accent={page.iconColor}
            run={run}
            running={running}
            timing={timing}
            onClear={runner.clear}
            spaceId={page.spaceId}
            folderId={page.folderId}
            saveTitle={parentPage?.title ?? title}
          >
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
          </OutputDock>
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
            className={cn('absolute inset-0 min-h-0 bg-paper', active ? 'z-10' : 'paper-pane-idle')}
            aria-hidden={!active}
          >
            <ErrorBoundary label="This page">
              {isDeskPageId(tab.pageId) ? (
                <DeskBlotter active={active && paneFocus === 'main'} />
              ) : tabPage && isGuidePageId(tabPage.id) ? (
                <GuidePane page={tabPage} active={active && paneFocus === 'main'} />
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
          {isGuidePageId(besidePage.id) ? (
            <GuidePane page={besidePage} active={paneFocus === 'beside'} place="beside" />
          ) : (
            <PagePane page={besidePage} active={paneFocus === 'beside'} />
          )}
        </ErrorBoundary>
      </div>
    </div>
  )
}
