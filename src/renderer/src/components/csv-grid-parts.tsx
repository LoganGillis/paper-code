import { memo, useState } from 'react'
import { CaseSensitive, ChevronDown, ChevronUp, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ROW_HEIGHT } from '@/lib/csv-layout'
import { cn } from '@/lib/utils'

export type RowProps = {
  cells: string[]
  /** Grid row number shown in the gutter. */
  gridIndex: number
  top: number
  /** Columns drawn: `from` up to, not including, `to`. */
  from: number
  to: number
  offsets: number[]
  gutter: number
  /** Selected columns in this row, or -1. */
  selFrom: number
  selTo: number
  /** The active cell's column in this row, or -1. */
  active: number
  /** The fill handle's column in this row, or -1. */
  handle: number
  /** Whole row selected (gutter highlighted). */
  rowSelected: boolean
  find: RegExp | null
}

function sameRow(a: RowProps, b: RowProps): boolean {
  return (
    a.cells === b.cells &&
    a.gridIndex === b.gridIndex &&
    a.top === b.top &&
    a.from === b.from &&
    a.to === b.to &&
    a.offsets === b.offsets &&
    a.gutter === b.gutter &&
    a.selFrom === b.selFrom &&
    a.selTo === b.selTo &&
    a.active === b.active &&
    a.handle === b.handle &&
    a.rowSelected === b.rowSelected &&
    a.find === b.find
  )
}

const NUMERIC = /^\s*[-+]?[$€£]?\d[\d,]*(\.\d+)?%?\s*$/

/** One body row. Only the columns in view are drawn; the gutter sticks to the left edge. */
export const GridRow = memo(function GridRow(props: RowProps): React.JSX.Element {
  const { cells, gridIndex, top, from, to, offsets, gutter, selFrom, selTo, active, handle } = props
  const drawn: React.JSX.Element[] = []
  for (let c = from; c < to; c += 1) {
    const cell = cells[c] ?? ''
    const hit = Boolean(props.find && cell && cell.search(props.find) >= 0)
    drawn.push(
      <div
        key={c}
        data-c={c}
        className={cn(
          'csv-cell',
          c >= selFrom && c <= selTo && 'csv-cell-selected',
          active === c && 'csv-cell-active',
          hit && 'csv-cell-match',
          NUMERIC.test(cell) && 'csv-num'
        )}
        style={{ left: gutter + offsets[c], width: offsets[c + 1] - offsets[c] }}
      >
        {cell}
        {handle === c ? <span data-handle="fill" className="csv-fill" /> : null}
      </div>
    )
  }
  return (
    <div
      className="csv-row"
      style={{ top, height: ROW_HEIGHT, width: gutter + offsets[offsets.length - 1] }}
    >
      <div
        data-gutter=""
        className={cn('csv-gutter', props.rowSelected && 'csv-gutter-selected')}
        style={{ width: gutter }}
      >
        {gridIndex}
      </div>
      {drawn}
    </div>
  )
}, sameRow)

export type FindState = {
  open: boolean
  query: string
  replace: string
  caseSensitive: boolean
  replaceOpen: boolean
}

export function GridFindBar({
  state,
  readOnly,
  count,
  current,
  onState,
  onStep,
  onReplace,
  onReplaceAll,
  onClose
}: {
  state: FindState
  readOnly: boolean
  count: number
  /** 1-based index of the active match, or 0. */
  current: number
  onState: (next: Partial<FindState>) => void
  onStep: (back: boolean) => void
  onReplace: () => void
  onReplaceAll: () => void
  onClose: () => void
}): React.JSX.Element {
  const keys = (event: React.KeyboardEvent<HTMLInputElement>, replace: boolean): void => {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (replace) onReplace()
      else onStep(event.shiftKey)
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      event.currentTarget.select()
    }
  }
  return (
    <div
      className="paper-float animate-in fade-in slide-in-from-top-1 absolute top-2 right-3 z-30 w-[min(24rem,calc(100%-1.5rem))] p-2 duration-150"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-1">
        <div className="relative min-w-0 flex-1">
          <Input
            autoFocus
            value={state.query}
            placeholder="Find in table"
            aria-label="Find in table"
            className="h-8 pr-16"
            onChange={(event) => onState({ query: event.target.value })}
            onKeyDown={(event) => keys(event, false)}
          />
          <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground">
            {state.query ? `${current}/${count}` : '0/0'}
          </span>
        </div>
        <Button
          type="button"
          variant={state.caseSensitive ? 'secondary' : 'ghost'}
          size="icon"
          className="size-8"
          aria-label="Match case"
          aria-pressed={state.caseSensitive}
          onClick={() => onState({ caseSensitive: !state.caseSensitive })}
        >
          <CaseSensitive className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Previous match"
          onClick={() => onStep(true)}
        >
          <ChevronUp className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Next match"
          onClick={() => onStep(false)}
        >
          <ChevronDown className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Close find"
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
      {readOnly ? null : state.replaceOpen ? (
        <div className="mt-2 flex items-center gap-1.5">
          <Input
            value={state.replace}
            placeholder="Replace with"
            aria-label="Replace with"
            className="h-8 flex-1"
            onChange={(event) => onState({ replace: event.target.value })}
            onKeyDown={(event) => keys(event, true)}
          />
          <Button type="button" variant="secondary" size="sm" onClick={onReplace}>
            Replace
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onReplaceAll}>
            All
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1 h-7 px-2 text-muted-foreground"
          onClick={() => onState({ replaceOpen: true })}
        >
          Replace
        </Button>
      )}
    </div>
  )
}

const DELIMITERS: Array<{ label: string; value: string }> = [
  { label: 'Comma', value: ',' },
  { label: 'Space', value: ' ' },
  { label: 'Semicolon', value: ';' },
  { label: 'Slash', value: '/' },
  { label: 'Dash', value: '-' },
  { label: 'Pipe', value: '|' }
]

/** Asks what to split a column at. */
export function SplitDialog({
  column,
  onSplit,
  onClose
}: {
  /** The column's name; null keeps the dialog closed. */
  column: string | null
  onSplit: (delimiter: string) => void
  onClose: () => void
}): React.JSX.Element {
  const [value, setValue] = useState(',')
  return (
    <Dialog open={column !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Split column</DialogTitle>
          <DialogDescription>
            Split {column ? `“${column}”` : 'the column'} into new columns at each delimiter.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (value) onSplit(value)
          }}
        >
          <div className="flex flex-wrap gap-1">
            {DELIMITERS.map((item) => (
              <Button
                key={item.label}
                type="button"
                size="sm"
                variant={value === item.value ? 'secondary' : 'ghost'}
                onClick={() => setValue(item.value)}
              >
                {item.label}
              </Button>
            ))}
          </div>
          <Input
            autoFocus
            value={value}
            aria-label="Delimiter"
            placeholder="Delimiter"
            className="font-mono"
            onChange={(event) => setValue(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!value}>
              Split
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
