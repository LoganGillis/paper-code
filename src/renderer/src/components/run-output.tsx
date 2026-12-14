import { useMemo } from 'react'
import type { FolderNode, PageSummary, RunResult, SpaceTree } from '@shared/api'
import { serializeCsv } from '@shared/csv'
import { PAGE_TYPES } from '@shared/page-types'
import { CsvEditor } from '@/components/csv-editor'
import { IconBadge } from '@/components/icon-picker'
import { shownRun, type ShownLog, type ShownSave, type ShownTable } from '@/lib/run-output'
import { cn } from '@/lib/utils'
import { useOptionalWorkspace } from '@/lib/workspace'

const noop = (): void => undefined

function ObjectView({ text }: { text: string }): React.JSX.Element {
  return (
    <pre className="overflow-x-auto font-mono text-[12.5px] leading-6 text-ink-soft whitespace-pre-wrap">
      {text}
    </pre>
  )
}

function MoreNote({ count, noun }: { count: number; noun: string }): React.JSX.Element | null {
  if (count <= 0) return null
  return (
    <p className="font-mono text-[11px] leading-6 text-muted-foreground">
      … {count.toLocaleString()} more {noun}
      {count === 1 ? '' : 's'} not shown
    </p>
  )
}

function TableView({
  table,
  className
}: {
  table: ShownTable
  className: string
}): React.JSX.Element {
  const content = useMemo(() => serializeCsv(table.rows), [table.rows])
  return (
    <>
      <div className={cn('overflow-auto rounded-md border border-border/60', className)}>
        <CsvEditor content={content} onChange={noop} readOnly />
      </div>
      <MoreNote count={table.hidden} noun="row" />
    </>
  )
}

function LogLine({ line }: { line: ShownLog }): React.JSX.Element {
  if (line.kind === 'table') return <TableView table={line.table} className="my-1 max-h-56" />
  if (line.kind === 'object') return <ObjectView text={line.text} />
  return (
    <p
      className={cn(
        'font-mono text-[12.5px] leading-6',
        line.level === 'error' && 'text-destructive',
        line.level === 'warn' && 'text-amber-800 dark:text-amber-200'
      )}
    >
      {line.text}
    </p>
  )
}

function treePage(tree: SpaceTree | undefined, id: string): PageSummary | undefined {
  if (!tree) return undefined
  const walk = (folder: { pages: PageSummary[]; folders: FolderNode[] }): PageSummary | undefined =>
    folder.pages.find((page) => page.id === id) ?? folder.folders.map(walk).find(Boolean)
  return walk(tree)
}

/** Pages the run saved, as chips that open them; plain text where pages cannot be opened. */
function SavedPages({ saves }: { saves: ShownSave[] }): React.JSX.Element | null {
  const workspace = useOptionalWorkspace()
  if (saves.length === 0) return null
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1.5" aria-label="Saved pages">
      {saves.map((save, index) => {
        const page =
          workspace?.pagesById[save.id] ?? treePage(workspace?.trees[save.spaceId], save.id)
        const badge = (
          <IconBadge
            icon={page?.icon ?? PAGE_TYPES[save.type].icon}
            color={page?.iconColor ?? PAGE_TYPES[save.type].color}
            variant="plain"
            className="size-3.5"
          />
        )
        const label = (
          <>
            {badge}
            <span className="max-w-48 truncate text-foreground">{save.title}</span>
            <span className={cn(save.failed ? 'text-destructive' : 'text-muted-foreground')}>
              {save.failed ? 'Not saved' : save.note}
            </span>
          </>
        )
        const chip =
          'inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border border-border/70 bg-background/60 px-2 text-[11.5px] leading-none'
        if (save.failed || !workspace) {
          return (
            <span key={`${save.id}-${index}`} className={chip} title={save.note}>
              {label}
            </span>
          )
        }
        return (
          <button
            key={`${save.id}-${index}`}
            type="button"
            className={cn(
              chip,
              'transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
            )}
            title={`Open ${save.title}`}
            onClick={() => void workspace.selectPage(save.id, save.spaceId)}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

export function RunOutput({ run }: { run: RunResult }): React.JSX.Element {
  const shown = useMemo(() => shownRun(run), [run])
  return (
    <div className="select-text px-3 py-2">
      <SavedPages saves={shown.saves} />
      {shown.logs.map((line, index) => (
        <LogLine key={`${line.level}-${index}`} line={line} />
      ))}
      <MoreNote count={shown.hiddenLogs} noun="line" />
      {shown.table ? <TableView table={shown.table} className="mt-1 max-h-64" /> : null}
      {shown.object !== null ? <ObjectView text={shown.object} /> : null}
      {shown.result ? (
        <p className="font-mono text-[12.5px] leading-6 text-ink-soft">{shown.result}</p>
      ) : null}
      {shown.error ? (
        <p className="font-mono text-[12.5px] text-destructive">{shown.error}</p>
      ) : null}
    </div>
  )
}
