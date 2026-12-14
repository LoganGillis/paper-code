import { forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  Copy,
  ListFilter,
  Loader2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  SquareArrowOutUpRight,
  WrapText
} from 'lucide-react'
import type { RunResult, RunTiming } from '@shared/api'
import { DOCK_SIDES, isDockSide, type DockSide } from '@shared/output-dock'
import { RunOutput } from '@/components/run-output'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { errorText, showError } from '@/lib/notify'
import { setOutputPrefs } from '@/lib/output-prefs'
import {
  LEVELS,
  atBottom,
  formatDuration,
  formatElapsed,
  type Level,
  type LevelCounts
} from '@/lib/output-tools'
import type { OutputView } from '@/lib/output-view'
import { isEmptyRun } from '@/lib/run-output'
import { cn } from '@/lib/utils'

/** The quiet icon button every output tool uses. `label` is its name and its tooltip. */
export const ToolButton = forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button> & { label: string; pressed?: boolean }
>(({ label, pressed, className, ...props }, ref) => (
  <Button
    ref={ref}
    type="button"
    variant="ghost"
    size="icon"
    title={label}
    aria-label={label}
    aria-pressed={pressed}
    className={cn(
      'size-6 shrink-0 text-muted-foreground [&_svg]:size-3.5',
      pressed && 'bg-accent text-foreground',
      className
    )}
    {...props}
  />
))
ToolButton.displayName = 'ToolButton'

function clockText(at: number): string {
  return new Date(at).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit'
  })
}

function plural(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`
}

/** Milliseconds since `since`, ticking while it is set. */
function useElapsed(since: number | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (since === null) return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 100)
    return () => window.clearInterval(id)
  }, [since])
  return since === null ? null : Math.max(0, now - since)
}

/** When the shown run started and how long it took, then its warnings and errors. */
export function OutputStatus({
  timing,
  running,
  counts,
  className
}: {
  timing: RunTiming | null
  running: boolean
  counts: LevelCounts
  className?: string
}): React.JSX.Element | null {
  const elapsed = useElapsed(running && timing && timing.ms === null ? timing.startedAt : null)
  const parts: React.ReactNode[] = []
  if (running) {
    parts.push(
      <span key="running" className="inline-flex items-center gap-1.5">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        Running
        {elapsed === null ? null : <span aria-hidden>{formatElapsed(elapsed)}</span>}
      </span>
    )
  } else if (timing && timing.ms !== null) {
    parts.push(
      <span key="at" title={`Started ${new Date(timing.startedAt).toLocaleString()}`}>
        {clockText(timing.startedAt)}
      </span>,
      <span key="took" title="How long the run took">
        {formatDuration(timing.ms)}
      </span>
    )
  }
  // While a run is under way the counts would still be the last run's.
  if (!running && counts.warnings > 0) {
    parts.push(
      <span key="warnings" className="text-amber-800 dark:text-amber-200">
        {plural(counts.warnings, 'warning')}
      </span>
    )
  }
  if (!running && counts.errors > 0) {
    parts.push(
      <span key="errors" className="text-destructive">
        {plural(counts.errors, 'error')}
      </span>
    )
  }
  if (parts.length === 0) return null
  return (
    <p
      role="status"
      className={cn(
        'flex min-w-0 items-center gap-1.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums',
        className
      )}
    >
      {parts.map((part, index) => (
        <span key={index} className="inline-flex items-center gap-1.5">
          {index > 0 ? <span aria-hidden>·</span> : null}
          {part}
        </span>
      ))}
    </p>
  )
}

/** All / Logs / Warnings / Errors, each with how many entries it shows. */
export function LevelMenu({
  level,
  counts,
  onLevel
}: {
  level: Level
  counts: LevelCounts
  onLevel: (level: Level) => void
}): React.JSX.Element {
  const active = LEVELS.find((item) => item.id === level) ?? LEVELS[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          title="Filter by level"
          aria-label={`Filter by level: ${active.label}`}
          className={cn(
            'h-6 shrink-0 gap-1 rounded-md px-1.5 text-[11px] font-normal text-muted-foreground [&_svg]:size-3.5',
            level !== 'all' && 'bg-accent text-foreground'
          )}
        >
          <ListFilter />
          {level === 'all' ? null : (
            <span className="tabular-nums">
              {active.label} {counts[level].toLocaleString()}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[10rem]">
        <DropdownMenuRadioGroup value={level} onValueChange={(next) => onLevel(next as Level)}>
          {LEVELS.map((item) => (
            <DropdownMenuRadioItem key={item.id} value={item.id}>
              {item.label}
              <DropdownMenuShortcut className="pl-4 tracking-normal tabular-nums">
                {counts[item.id].toLocaleString()}
              </DropdownMenuShortcut>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Wrap long lines, and keep the end in view. Both are remembered for every output. */
export function ViewToggles({
  wrap,
  follow
}: {
  wrap: boolean
  follow: boolean
}): React.JSX.Element {
  return (
    <>
      <ToolButton label="Wrap lines" pressed={wrap} onClick={() => setOutputPrefs({ wrap: !wrap })}>
        <WrapText />
      </ToolButton>
      <ToolButton
        label="Stick to the bottom"
        pressed={follow}
        onClick={() => setOutputPrefs({ follow: !follow })}
      >
        <ArrowDownToLine />
      </ToolButton>
    </>
  )
}

/** Copies `text()` and shows a tick for a moment. */
export function CopyButton({
  text,
  disabled,
  label = 'Copy output'
}: {
  text: () => string
  disabled?: boolean
  label?: string
}): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(false), 1400)
    return () => window.clearTimeout(id)
  }, [copied])
  return (
    <ToolButton
      label={copied ? 'Copied' : label}
      disabled={disabled}
      onClick={() => {
        navigator.clipboard
          .writeText(text())
          .then(() => setCopied(true))
          .catch((cause) => showError(errorText(cause, 'Could not copy the output')))
      }}
    >
      {copied ? <Check /> : <Copy />}
    </ToolButton>
  )
}

const SIDE_ICON = { bottom: PanelBottom, left: PanelLeft, right: PanelRight } as const
const SIDE_LABEL = { bottom: 'Bottom', left: 'Left', right: 'Right' } as const

export function DockIcon({ side }: { side: DockSide }): React.JSX.Element {
  const Icon = SIDE_ICON[side]
  return <Icon />
}

/** Bottom / Left / Right / Separate window. The side is one choice for the whole app. */
export function DockMenu({
  dock,
  popped = false,
  narrow = false,
  caret = false,
  onSide,
  onWindow
}: {
  dock: DockSide
  /** The output is in its own window now. */
  popped?: boolean
  /** A side is chosen, but this pane is too narrow for it. */
  narrow?: boolean
  /** Show a small arrow instead of the side's icon, next to a button that already has it. */
  caret?: boolean
  onSide: (side: DockSide) => void
  onWindow?: () => void
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ToolButton label="Output position" className={caret ? 'w-4' : undefined}>
          {caret ? <ChevronDown className="size-3!" /> : <DockIcon side={dock} />}
        </ToolButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[11rem]">
        <DropdownMenuRadioGroup
          value={popped ? 'window' : dock}
          onValueChange={(next) => {
            if (isDockSide(next)) onSide(next)
            else onWindow?.()
          }}
        >
          {DOCK_SIDES.map((side) => (
            <DropdownMenuRadioItem key={side} value={side} className="gap-2 [&>svg]:size-3.5">
              <DockIcon side={side} />
              {SIDE_LABEL[side]}
            </DropdownMenuRadioItem>
          ))}
          {onWindow ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuRadioItem value="window" className="gap-2 [&>svg]:size-3.5">
                <SquareArrowOutUpRight />
                Separate window
              </DropdownMenuRadioItem>
            </>
          ) : null}
        </DropdownMenuRadioGroup>
        {narrow && !popped ? (
          <p className="max-w-[13rem] px-2.5 pt-1.5 pb-1 text-[11px] leading-snug text-muted-foreground">
            This pane is too narrow for a side dock, so the output stays at the bottom here.
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The scrolling part of an output surface: the run through the level filter, or a line saying
 * why there is nothing. With `follow`, a new run and anything that grows keep the end in view
 * until the reader scrolls up.
 */
export function OutputBody({
  id,
  run,
  view,
  running,
  wrap,
  follow,
  className,
  children
}: {
  id?: string
  run: RunResult | null
  view: OutputView
  running: boolean
  wrap: boolean
  follow: boolean
  className?: string
  /** Shown after the run, inside the scroller. */
  children?: React.ReactNode
}): React.JSX.Element {
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const pinned = useRef(follow)
  const { shown, level, setLevel } = view
  const empty = useMemo(() => !run || isEmptyRun(run), [run])
  const filteredOut = useMemo(() => !empty && Boolean(shown) && isEmptyRun(shown), [empty, shown])

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element || !follow) return
    element.scrollTop = element.scrollHeight
    pinned.current = true
  }, [children, follow, shown])

  useEffect(() => {
    const element = scroller.current
    const inner = content.current
    if (!element || !inner || !follow) return
    const observer = new ResizeObserver(() => {
      if (pinned.current) element.scrollTop = element.scrollHeight
    })
    observer.observe(inner)
    observer.observe(element)
    return () => observer.disconnect()
  }, [follow])

  return (
    <div
      id={id}
      ref={scroller}
      className={cn('min-h-0 min-w-0 flex-1 overflow-auto', className)}
      onScroll={(event) => {
        const element = event.currentTarget
        pinned.current = atBottom(element.scrollTop, element.clientHeight, element.scrollHeight)
      }}
    >
      <div ref={content}>
        {empty ? (
          <p className="px-3 py-2 font-mono text-sm text-muted-foreground">
            {running
              ? 'Running…'
              : run
                ? 'The run printed nothing.'
                : 'Run the snippet to see logs here.'}
          </p>
        ) : filteredOut ? (
          <p className="px-3 py-2 font-mono text-[12.5px] leading-6 text-muted-foreground">
            {LEVELS.find((item) => item.id === level)?.none}{' '}
            <button
              type="button"
              className="underline underline-offset-2 hover:text-foreground"
              onClick={() => setLevel('all')}
            >
              Show all
            </button>
          </p>
        ) : shown ? (
          <div className="output-lines" data-wrap={wrap ? 'on' : 'off'}>
            <RunOutput run={shown} />
          </div>
        ) : null}
        {children}
      </div>
    </div>
  )
}
