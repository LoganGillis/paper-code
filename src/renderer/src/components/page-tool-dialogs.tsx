import { useEffect, useState } from 'react'
import type { Page, PageVersionInfo, RunRecord } from '@shared/api'
import { buildGuideDataPages, isGuideDataPageId } from '@shared/guide-data'
import { displayTitle } from '@shared/titles'
import { EmptyState } from '@/components/empty-state'
import { IconBadge } from '@/components/icon-picker'
import { MoveDialog } from '@/components/move-dialog'
import { RunOutput } from '@/components/run-output'
import { ShortcutsDialog } from '@/components/shortcuts-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { errorText, showError } from '@/lib/notify'
import { contentFacts, PAGE_TYPE_NAMES, pageLocation, type PageFact } from '@/lib/page-info'
import { restoringPane } from '@/lib/page-panes'
import { pagePath } from '@/lib/page-refs'
import { api } from '@/lib/rpc'
import { closeToolDialog, useToolDialog, type ToolDialog } from '@/lib/tool-dialogs'
import { useWorkspace } from '@/lib/workspace'

/** The dialogs page tools open, mounted once for the window. */
export function PageToolDialogs(): React.JSX.Element | null {
  const dialog = useToolDialog()
  if (!dialog) return null
  switch (dialog.kind) {
    case 'move':
      return <MoveDialog request={dialog} onClose={closeToolDialog} />
    case 'info':
      return <PageInfoDialog request={dialog} />
    case 'history':
      return <HistoryDialog pageId={dialog.pageId} />
    case 'runs':
      return <RunsDialog pageId={dialog.pageId} />
    case 'shortcuts':
      return <ShortcutsDialog open onOpenChange={(open) => !open && closeToolDialog()} />
  }
}

function onOpenChange(open: boolean): void {
  if (!open) closeToolDialog()
}

function when(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString()
}

function PageInfoDialog({
  request
}: {
  request: Extract<ToolDialog, { kind: 'info' }>
}): React.JSX.Element {
  const { trees } = useWorkspace()
  const [page, setPage] = useState<Page | null>(null)

  useEffect(() => {
    if (isGuideDataPageId(request.pageId)) {
      setPage(
        buildGuideDataPages(request.spaceId).find((item) => item.id === request.pageId) ?? null
      )
      return
    }
    let live = true
    void api.pages
      .get({ id: request.pageId })
      .then((next) => live && setPage(next))
      .catch((cause) => showError(errorText(cause, 'Could not load the page')))
    return () => {
      live = false
    }
  }, [request.pageId, request.spaceId])

  const facts: PageFact[] = []
  if (page) {
    const guide = isGuideDataPageId(page.id)
    facts.push({ label: 'Type', value: PAGE_TYPE_NAMES[page.type] })
    facts.push({
      label: 'Location',
      value: guide ? 'Guide' : pageLocation(page, trees).join(' / ')
    })
    if (!guide) facts.push({ label: 'Path', value: pagePath(page, trees) })
    facts.push(...contentFacts(page.type, page.content))
    if (!guide) {
      facts.push({ label: 'Created', value: when(page.createdAt) })
      facts.push({ label: 'Updated', value: when(page.updatedAt) })
    }
    const state = [
      page.locked ? 'Locked' : '',
      page.archived ? 'Archived' : '',
      page.deletedAt ? 'In the trash' : ''
    ].filter(Boolean)
    if (state.length) facts.push({ label: 'State', value: state.join(', ') })
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(26rem,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {page ? <IconBadge icon={page.icon} color={page.iconColor} className="size-6" /> : null}
            <span className="min-w-0 truncate">
              {page ? displayTitle(page.title) : 'Page info'}
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">Facts about this page.</DialogDescription>
        </DialogHeader>
        <dl className="tools-facts mt-2">
          {facts.map((fact) => (
            <div key={fact.label} className="contents">
              <dt>{fact.label}</dt>
              <dd className={fact.label === 'Path' ? 'font-mono text-[12px]' : undefined}>
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}

function sizeLabel(chars: number): string {
  if (chars < 1024) return `${chars} B`
  if (chars < 1024 * 1024) return `${Math.round(chars / 1024)} KB`
  return `${(chars / 1024 / 1024).toFixed(1)} MB`
}

function HistoryDialog({ pageId }: { pageId: string }): React.JSX.Element {
  const { restorePageVersion } = useWorkspace()
  const [versions, setVersions] = useState<PageVersionInfo[] | null>(null)

  useEffect(() => {
    void api.pages
      .listVersions({ id: pageId })
      .then(setVersions)
      .catch((cause) => showError(errorText(cause, 'Could not load the versions')))
  }, [pageId])

  const restore = async (versionId: string): Promise<void> => {
    // An open pane restores through its editors so they show the version at once.
    const pane = restoringPane(pageId)
    const restored = pane
      ? await pane(versionId)
      : Boolean(await restorePageVersion(pageId, versionId))
    if (restored) closeToolDialog()
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] w-[min(36rem,calc(100vw-2rem))] overflow-hidden">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            Snapshots from saves. Restore replaces the current page.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-3 max-h-[60vh] overflow-auto">
          {versions === null ? null : versions.length === 0 ? (
            <EmptyState className="py-8">No snapshots yet.</EmptyState>
          ) : (
            versions.map((version) => (
              <div
                key={version.id}
                className="flex items-center justify-between gap-2 border-b border-border/50 py-2"
              >
                <div>
                  <p className="text-sm">{version.title || 'Untitled'}</p>
                  <p className="text-[12px] text-muted-foreground">
                    {when(version.createdAt)} · {sizeLabel(version.size)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void restore(version.id)}
                >
                  Restore
                </Button>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function RunsDialog({ pageId }: { pageId: string }): React.JSX.Element {
  const [runs, setRuns] = useState<RunRecord[] | null>(null)
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)

  useEffect(() => {
    void api.pages
      .listRuns({ id: pageId })
      .then((next) => {
        setRuns(next)
        setSelectedRunId(next[0]?.id ?? null)
      })
      .catch((cause) => showError(errorText(cause, 'Could not load the runs')))
  }, [pageId])

  const record = runs?.find((item) => item.id === selectedRunId) ?? runs?.[0]

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(36rem,calc(100vh-4rem))] w-[min(52rem,calc(100vw-2rem))] flex-col overflow-hidden p-0">
        <DialogHeader className="border-b border-border/60 px-5 py-4">
          <DialogTitle>Run history</DialogTitle>
          <DialogDescription>Pick a run to see its source and output.</DialogDescription>
        </DialogHeader>
        {runs === null ? null : runs.length === 0 ? (
          <EmptyState>No runs yet.</EmptyState>
        ) : (
          <div className="flex min-h-0 flex-1">
            <aside className="w-52 shrink-0 overflow-auto border-r border-border/60">
              {runs.map((item) => {
                const active = item.id === record?.id
                const at = new Date(item.createdAt)
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={
                      active
                        ? 'flex w-full flex-col items-start gap-0.5 bg-accent px-3 py-2.5 text-left'
                        : 'flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left hover:bg-accent/70'
                    }
                    onClick={() => setSelectedRunId(item.id)}
                  >
                    <span className="text-[13px]">
                      {at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {at.toLocaleDateString()}
                      {item.error ? ' · error' : ''}
                    </span>
                  </button>
                )
              })}
            </aside>
            <div className="min-w-0 flex-1 overflow-auto p-4">
              {record ? (
                <div className="flex flex-col gap-3">
                  <p className="text-[12px] text-muted-foreground">{when(record.createdAt)}</p>
                  <pre className="max-h-40 overflow-auto rounded-md border border-border/60 bg-sidebar/40 p-3 font-mono text-[11px] text-ink-soft">
                    {record.source}
                  </pre>
                  <div className="rounded-md border border-border/60 bg-sidebar/30">
                    <RunOutput
                      run={{ logs: record.logs, result: record.result, error: record.error }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
