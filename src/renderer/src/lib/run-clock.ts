import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RunResult, RunTiming } from '@shared/api'

type Runner<Input> = {
  run: RunResult | null
  execute: (input: Input) => Promise<void>
}

/**
 * Times a runner from outside: call the returned `execute` in place of the runner's. `timing`
 * is the start and duration of the run now shown, or only its start while one is under way.
 * A call that shows no new run (refused, or failed before it ran) leaves the last timing alone.
 */
export function useRunClock<Input>(runner: Runner<Input>): {
  execute: (input: Input) => Promise<void>
  timing: RunTiming | null
} {
  const { run, execute: start } = runner
  const [timed, setTimed] = useState<{ run: RunResult; timing: RunTiming } | null>(null)
  const [since, setSince] = useState<number | null>(null)
  const [settled, setSettled] = useState(0)
  const finished = useRef<RunTiming | null>(null)
  const busy = useRef(false)

  const execute = useCallback(
    async (input: Input) => {
      if (busy.current) return
      busy.current = true
      const startedAt = Date.now()
      const began = performance.now()
      setSince(startedAt)
      try {
        await start(input)
      } finally {
        busy.current = false
        finished.current = { startedAt, ms: performance.now() - began }
        setSince(null)
        setSettled((count) => count + 1)
      }
    },
    [start]
  )

  // The runner sets its result just before `execute` resolves, so both land in this render.
  useEffect(() => {
    const timing = finished.current
    if (!timing) return
    finished.current = null
    if (run && run !== timed?.run) setTimed({ run, timing })
  }, [run, settled, timed])

  const timing = useMemo<RunTiming | null>(() => {
    if (since !== null) return { startedAt: since, ms: null }
    return timed && timed.run === run ? timed.timing : null
  }, [run, since, timed])

  return { execute, timing }
}
