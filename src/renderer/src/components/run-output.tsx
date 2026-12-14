import { useMemo } from 'react'
import type { RunResult } from '@shared/api'
import { serializeCsv } from '@shared/csv'
import { CsvEditor } from '@/components/csv-editor'
import { shownRun, type ShownLog, type ShownTable } from '@/lib/run-output'
import { cn } from '@/lib/utils'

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

export function RunOutput({ run }: { run: RunResult }): React.JSX.Element {
  const shown = useMemo(() => shownRun(run), [run])
  return (
    <div className="select-text px-3 py-2">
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
