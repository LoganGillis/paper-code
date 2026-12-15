import { useMemo, useState } from 'react'
import type { RunResult } from '@shared/api'
import { filterRun, levelCounts, type Level, type LevelCounts } from '@/lib/output-tools'

export type OutputView = {
  level: Level
  setLevel: (level: Level) => void
  counts: LevelCounts
  /** The run with the level filter applied. */
  shown: RunResult | null
}

/** The level filter of one output surface, and what it leaves of the run. */
export function useOutputView(run: RunResult | null): OutputView {
  const [level, setLevel] = useState<Level>('all')
  const counts = useMemo(() => levelCounts(run), [run])
  const shown = useMemo(() => (run ? filterRun(run, level) : null), [level, run])
  return { level, setLevel, counts, shown }
}
