import { useEffect, useMemo, useState } from 'react'
import { Eraser } from 'lucide-react'
import { ICON_ACCENT } from '@shared/icons'
import type { OutputSnapshot, RunTiming } from '@shared/api'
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
import { useOutputPrefs } from '@/lib/output-prefs'
import { runText } from '@/lib/output-tools'
import { useOutputView } from '@/lib/output-view'
import { isMac } from '@/lib/platform'
import { cn } from '@/lib/utils'

/** The snapshot's timing, or null when it is missing or not the shape the status line reads. */
function timingOf(snapshot: OutputSnapshot | null): RunTiming | null {
  const timing = snapshot?.timing
  if (!timing || typeof timing.startedAt !== 'number') return null
  return { startedAt: timing.startedAt, ms: typeof timing.ms === 'number' ? timing.ms : null }
}

export function OutputApp(): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<OutputSnapshot | null>(null)
  const prefs = useOutputPrefs()

  useEffect(() => {
    const offState = window.api.onOutputState(setSnapshot)
    const offClose = window.api.onCloseTab(() => window.api.closeWindow())
    void window.api.outputHello().then((next) => {
      if (next) setSnapshot(next)
    })
    return () => {
      offState()
      offClose()
    }
  }, [])

  const name = typeof snapshot?.title === 'string' ? snapshot.title.trim() : ''

  useEffect(() => {
    window.api.setTitle(`Paper - ${name ? `Output — ${name}` : 'Output'}`)
  }, [name])

  const accent = snapshot ? ICON_ACCENT[snapshot.accent] : undefined
  const run = snapshot?.run ?? null
  const running = Boolean(snapshot?.running)
  const view = useOutputView(run)
  const timing = useMemo(() => timingOf(snapshot), [snapshot])
  const sides = snapshot?.sides === true

  return (
    <div
      className="accent-select paper-page flex h-full min-h-0 flex-col"
      style={accent ? ({ '--page-accent': accent } as React.CSSProperties) : undefined}
    >
      <header
        className={cn(
          'tab-rail app-drag flex h-11 shrink-0 items-center gap-2 px-3',
          isMac() ? 'pl-[92px]' : 'pr-36'
        )}
      >
        <p className="text-[11px] tracking-wide text-muted-foreground uppercase">Output</p>
        <p className="min-w-0 shrink truncate text-[13px] font-medium">{name || 'Paper'}</p>
        <OutputStatus
          className="shrink-[2]"
          timing={timing}
          running={running}
          counts={view.counts}
        />
        <div className="app-no-drag ml-auto flex shrink-0 items-center gap-0.5">
          <LevelMenu level={view.level} counts={view.counts} onLevel={view.setLevel} />
          <ViewToggles wrap={prefs.wrap} follow={prefs.follow} />
          <span className="ml-1 flex items-center gap-0.5">
            <CopyButton text={() => runText(view.shown)} disabled={view.counts.all === 0} />
            <ToolButton label="Clear" disabled={!run} onClick={() => window.api.clearOutput()}>
              <Eraser />
            </ToolButton>
          </span>
          <span className="ml-1 flex items-center">
            <ToolButton label="Dock" onClick={() => window.api.closeWindow()}>
              <DockIcon side={sides ? prefs.dock : 'bottom'} />
            </ToolButton>
            {sides ? (
              <DockMenu
                dock={prefs.dock}
                popped
                caret
                onSide={(side) => window.api.dockOutputSide(side)}
                onWindow={() => undefined}
              />
            ) : null}
          </span>
        </div>
      </header>
      <OutputBody
        className="px-5 py-3"
        run={run}
        view={view}
        running={running}
        wrap={prefs.wrap}
        follow={prefs.follow}
      />
    </div>
  )
}
