import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Eraser, PanelBottom, SquareArrowOutUpRight } from 'lucide-react'
import type { RunResult, RunTiming } from '@shared/api'
import { CopyButton, OutputStatus, ToolButton } from '@/components/output-tools'
import { RunOutput } from '@/components/run-output'
import { levelCounts, runText } from '@/lib/output-tools'

/** A run block's output under its code: copy, clear, and fold away. Nothing here is stored. */
export function InlineOutput({
  run,
  running,
  timing,
  onClear
}: {
  run: RunResult
  running: boolean
  timing: RunTiming | null
  onClear: () => void
}): React.JSX.Element {
  const [open, setOpen] = useState(true)
  const counts = useMemo(() => levelCounts(run), [run])
  return (
    <section
      className="border-t border-border/60 bg-sidebar/50"
      contentEditable={false}
      aria-label="Output"
    >
      <header className="flex items-center gap-2 px-3 pt-1.5">
        <p className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
          Output
        </p>
        <OutputStatus timing={timing} running={running} counts={counts} />
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <CopyButton text={() => runText(run)} disabled={counts.all === 0} />
          <ToolButton label="Clear output" onClick={onClear}>
            <Eraser />
          </ToolButton>
          <ToolButton
            label={open ? 'Collapse output' : 'Expand output'}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <ChevronDown /> : <ChevronRight />}
          </ToolButton>
        </div>
      </header>
      {open ? (
        <div className="output-lines max-h-[32rem] overflow-auto" data-wrap="on">
          <RunOutput run={run} />
        </div>
      ) : (
        <div className="h-1.5" />
      )}
    </section>
  )
}

/** Shown in place of a run block's output while that output is in its own window. */
export function InlineOutputPopped({
  onShow,
  onDock
}: {
  onShow: () => void
  onDock: () => void
}): React.JSX.Element {
  return (
    <div
      className="flex items-center justify-between gap-3 border-t border-border/60 bg-sidebar/50 px-3 py-2"
      contentEditable={false}
    >
      <p className="text-[12px] text-muted-foreground">Output is in its own window.</p>
      <div className="flex gap-1">
        <ToolButton label="Show output window" onClick={onShow}>
          <SquareArrowOutUpRight />
        </ToolButton>
        <ToolButton label="Dock output" onClick={onDock}>
          <PanelBottom />
        </ToolButton>
      </div>
    </div>
  )
}
