import { memo, useCallback, useId, useMemo, useRef } from 'react'
import {
  Braces,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eraser,
  FilePlus2,
  FileText,
  SquareArrowOutUpRight,
  Table2
} from 'lucide-react'
import { toast } from 'sonner'
import type { IconColorId } from '@shared/icons'
import type { RunResult, RunTiming } from '@shared/api'
import type { DockSide } from '@shared/output-dock'
import {
  CopyButton,
  DockIcon,
  DockMenu,
  LevelMenu,
  OutputBody,
  OutputStatus,
  ToolButton,
  ViewToggles
} from '@/components/output-tools'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import {
  clampSize,
  defaultSize,
  dragSize,
  effectiveDock,
  isCollapseKey,
  keyDelta,
  sizeLimits
} from '@/lib/output-dock'
import { usePopoutOutput } from '@/lib/output-popout'
import { setOutputPrefs, useOutputPrefs } from '@/lib/output-prefs'
import { runText, saveChoices, savedPage, type SaveKind } from '@/lib/output-tools'
import { useOutputView } from '@/lib/output-view'
import { collectPages } from '@/lib/pages'
import { usePaneBox } from '@/lib/pane-box'
import { isMac } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'

/** Where "Save as page" puts its page, and the script it is named after. */
type SaveTarget = { spaceId: string; folderId: string | null; title: string }

const SAVE_ICON = { table: Table2, object: Braces, text: FileText } as const

function collapseHint(collapsed: boolean): string {
  return `${collapsed ? 'Expand' : 'Collapse'} output (${isMac() ? '⌘J' : 'Ctrl+J'})`
}

function SaveMenu({
  run,
  target
}: {
  run: RunResult | null
  target: SaveTarget
}): React.JSX.Element {
  const { trees, createPage } = useWorkspace()
  const choices = useMemo(() => saveChoices(run), [run])

  const save = async (kind: SaveKind): Promise<void> => {
    const tree = trees[target.spaceId]
    const taken = tree ? collectPages({ [target.spaceId]: tree }).map((hit) => hit.page.title) : []
    const page = savedPage(run, kind, target.title, taken)
    if (!page) return
    const created = await createPage(target.spaceId, page.type, page.title, page.content, {
      folderId: target.folderId,
      newTab: true
    })
    if (created && page.missing > 0) {
      toast.info(
        `The run had already cut ${page.missing.toLocaleString()} more rows, so they are not in the page.`
      )
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ToolButton label="Save as page" disabled={choices.length === 0}>
          <FilePlus2 />
        </ToolButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {choices.map((choice) => {
          const Icon = SAVE_ICON[choice.kind]
          return (
            <DropdownMenuItem key={choice.kind} onSelect={() => void save(choice.kind)}>
              <Icon className="size-3.5" />
              {choice.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type PanelProps = {
  side: DockSide
  /** The app-wide choice, which `side` may not follow in a narrow pane. */
  dock: DockSide
  collapsed: boolean
  wrap: boolean
  follow: boolean
  run: RunResult | null
  running: boolean
  timing: RunTiming | null
  save: SaveTarget | null
  toggleRef: React.RefObject<HTMLButtonElement | null>
  onClear: () => void
  onSide: (side: DockSide) => void
  onWindow: () => void
  onCollapse: (collapsed: boolean) => void
}

/** The docked output: a header of tools over the scrolling run, or just the header collapsed. */
const OutputPanel = memo(function OutputPanel({
  side,
  dock,
  collapsed,
  wrap,
  follow,
  run,
  running,
  timing,
  save,
  toggleRef,
  onClear,
  onSide,
  onWindow,
  onCollapse
}: PanelProps): React.JSX.Element {
  const view = useOutputView(run)
  const bodyId = useId()
  const dockMenu = (
    <DockMenu dock={dock} narrow={side !== dock} onSide={onSide} onWindow={onWindow} />
  )

  if (collapsed && side !== 'bottom') {
    const Arrow = side === 'left' ? ChevronRight : ChevronLeft
    return (
      <section
        className="output-panel flex w-8 shrink-0 flex-col items-center gap-1 bg-sidebar/50 py-2"
        data-side={side}
        aria-label="Output"
      >
        <button
          ref={toggleRef}
          type="button"
          className="flex min-h-0 w-full flex-1 flex-col items-center gap-2 text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
          title={collapseHint(true)}
          aria-label="Expand output"
          aria-expanded={false}
          onClick={() => onCollapse(false)}
        >
          <Arrow className="size-3.5 shrink-0" />
          <span className="output-rail-label font-mono text-[11px] tracking-wide uppercase">
            Output
          </span>
          {running ? <Spinner className="size-3 shrink-0" aria-label="Running" /> : null}
          {view.counts.errors > 0 ? (
            <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
          ) : null}
          {view.counts.warnings > 0 ? (
            <span className="size-1.5 shrink-0 rounded-full bg-amber-600 dark:bg-amber-300" />
          ) : null}
        </button>
        {dockMenu}
      </section>
    )
  }

  const Arrow = collapsed
    ? ChevronUp
    : side === 'bottom'
      ? ChevronDown
      : side === 'left'
        ? ChevronLeft
        : ChevronRight

  return (
    <section
      className="output-panel flex min-h-0 min-w-0 flex-1 flex-col bg-sidebar/50 select-text"
      data-side={side}
      aria-label="Output"
    >
      <header
        className={cn(
          'flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 px-4 pt-2',
          collapsed ? 'pb-2' : 'pb-1'
        )}
      >
        <p className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
          Output
        </p>
        <OutputStatus timing={timing} running={running} counts={view.counts} />
        <div className="ml-auto flex flex-wrap items-center justify-end gap-0.5">
          {collapsed ? null : (
            <>
              <span className="flex items-center gap-0.5">
                <LevelMenu level={view.level} counts={view.counts} onLevel={view.setLevel} />
                <ViewToggles wrap={wrap} follow={follow} />
              </span>
              <span className="ml-1 flex items-center gap-0.5">
                <CopyButton text={() => runText(view.shown)} disabled={view.counts.all === 0} />
                {save ? <SaveMenu run={run} target={save} /> : null}
                <ToolButton label="Clear output" disabled={!run} onClick={onClear}>
                  <Eraser />
                </ToolButton>
              </span>
            </>
          )}
          <span className="ml-1 flex items-center gap-0.5">
            {dockMenu}
            <ToolButton
              ref={toggleRef}
              label={collapsed ? 'Expand output' : 'Collapse output'}
              title={collapseHint(collapsed)}
              aria-keyshortcuts={isMac() ? 'Meta+J' : 'Control+J'}
              aria-expanded={!collapsed}
              aria-controls={collapsed ? undefined : bodyId}
              onClick={() => onCollapse(!collapsed)}
            >
              <Arrow />
            </ToolButton>
          </span>
        </div>
      </header>
      {collapsed ? null : (
        <OutputBody
          id={bodyId}
          className="px-1 pb-1"
          run={run}
          view={view}
          running={running}
          wrap={wrap}
          follow={follow}
        />
      )}
    </section>
  )
})

function Splitter({
  side,
  size,
  limits,
  onSize,
  onReset
}: {
  side: DockSide
  size: number
  limits: { min: number; max: number }
  onSize: (size: number) => void
  onReset: () => void
}): React.JSX.Element {
  const drag = useRef<{ x: number; y: number; size: number } | null>(null)
  const stop = (): void => {
    drag.current = null
  }
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="Resize output"
      aria-orientation={side === 'bottom' ? 'horizontal' : 'vertical'}
      aria-valuenow={size}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      data-orientation={side === 'bottom' ? 'horizontal' : 'vertical'}
      className="console-resizer shrink-0"
      title="Drag to resize. Double-click to reset."
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, y: event.clientY, size }
      }}
      onPointerMove={(event) => {
        const from = drag.current
        if (!from) return
        onSize(dragSize(side, from.size, event.clientX - from.x, event.clientY - from.y))
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const delta = keyDelta(side, event.key)
        if (delta !== null) {
          event.preventDefault()
          onSize(size + delta * (event.shiftKey ? 4 : 1))
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          onSize(event.key === 'Home' ? limits.min : limits.max)
        } else if (event.key === 'Enter') {
          event.preventDefault()
          onReset()
        }
      }}
    />
  )
}

function PoppedBar({
  dock,
  onShow,
  onDock,
  onSide
}: {
  dock: DockSide
  onShow: () => void
  onDock: () => void
  onSide: (side: DockSide) => void
}): React.JSX.Element {
  return (
    <section
      className="flex h-10 shrink-0 items-center justify-between gap-3 border-t border-border/60 bg-sidebar/50 px-4"
      aria-label="Output"
    >
      <p className="min-w-0 truncate text-[12px] text-muted-foreground">
        Output is in its own window.
      </p>
      <div className="flex shrink-0 items-center gap-0.5">
        <ToolButton label="Show output window" onClick={onShow}>
          <SquareArrowOutUpRight />
        </ToolButton>
        <ToolButton label="Dock output" onClick={onDock}>
          <DockIcon side={dock} />
        </ToolButton>
        <DockMenu dock={dock} popped caret onSide={onSide} onWindow={onShow} />
      </div>
    </section>
  )
}

/**
 * A code page's editor (`children`) with its output docked below, left, or right of it, or in
 * its own window. The side, the sizes, and collapsed are the same for every pane; a pane too
 * narrow for a side dock shows the output at the bottom without changing the choice.
 */
export function OutputDock({
  id,
  title,
  accent,
  run,
  running,
  timing,
  onClear,
  spaceId,
  folderId,
  saveTitle,
  children
}: {
  /** The output's key: the page, or the run block, it belongs to. */
  id: string
  title: string
  accent: IconColorId
  run: RunResult | null
  running: boolean
  timing: RunTiming | null
  onClear: () => void
  spaceId: string
  folderId: string | null
  /** The script's title, which saved pages are named after. */
  saveTitle: string
  children: React.ReactNode
}): React.JSX.Element {
  const prefs = useOutputPrefs()
  const [pane, box] = usePaneBox<HTMLDivElement>()
  const panel = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const output = usePopoutOutput(
    { key: id, title, accent, run, running, timing, sides: true },
    onClear
  )
  const { popped, pop, show, dock: closeWindow } = output

  const side = effectiveDock(prefs.dock, box)
  const limits = sizeLimits(side, box)
  const size = clampSize(side, side === 'bottom' ? prefs.bottom : prefs.side, box)
  const row = !popped && side !== 'bottom'

  const resize = (next: number): void => {
    const clamped = clampSize(side, next, box)
    setOutputPrefs(side === 'bottom' ? { bottom: clamped } : { side: clamped })
  }

  const dockTo = useCallback(
    (next: DockSide) => {
      setOutputPrefs({ dock: next })
      if (popped) closeWindow()
    },
    [closeWindow, popped]
  )
  const setCollapsed = useCallback((collapsed: boolean) => {
    const within = Boolean(panel.current?.contains(document.activeElement))
    setOutputPrefs({ collapsed })
    // The control that had focus may be gone; the toggle is always there.
    if (within) requestAnimationFrame(() => toggle.current?.focus())
  }, [])
  const save = useMemo(
    () => ({ spaceId, folderId, title: saveTitle }),
    [folderId, saveTitle, spaceId]
  )

  return (
    <div
      ref={pane}
      className={cn(
        'flex min-h-0 min-w-0 flex-1',
        !row ? 'flex-col' : side === 'left' ? 'flex-row-reverse' : 'flex-row'
      )}
      onKeyDown={(event) => {
        if (popped || !isCollapseKey(event, isMac())) return
        // A menu opened from the panel is a React child but not inside this pane.
        if (!event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        event.stopPropagation()
        setCollapsed(!prefs.collapsed)
      }}
    >
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{children}</div>
      {popped ? (
        <PoppedBar dock={prefs.dock} onShow={show} onDock={closeWindow} onSide={dockTo} />
      ) : (
        <>
          {prefs.collapsed ? null : (
            <Splitter
              side={side}
              size={size}
              limits={limits}
              onSize={resize}
              onReset={() => resize(defaultSize(side))}
            />
          )}
          <div
            ref={panel}
            className="flex min-h-0 min-w-0 shrink-0"
            style={
              prefs.collapsed ? undefined : side === 'bottom' ? { height: size } : { width: size }
            }
          >
            <OutputPanel
              side={side}
              dock={prefs.dock}
              collapsed={prefs.collapsed}
              wrap={prefs.wrap}
              follow={prefs.follow}
              run={run}
              running={running}
              timing={timing}
              save={save}
              toggleRef={toggle}
              onClear={onClear}
              onSide={dockTo}
              onWindow={pop}
              onCollapse={setCollapsed}
            />
          </div>
        </>
      )}
    </div>
  )
}
