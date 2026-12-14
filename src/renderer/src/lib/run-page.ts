import { useCallback, useRef, useState } from 'react'
import type { PageType, RunResult } from '@shared/api'
import { api } from '@/lib/rpc'
import { errorText, showError } from '@/lib/notify'
import { useWorkspace } from '@/lib/workspace'

export type RunInput = {
  language: Extract<PageType, 'javascript' | 'typescript'>
  source: string
  spaceId: string
  pageId: string
}

// Runs in flight per tab, kept outside React so a held ⌘↵ sees them before the next render.
const active = new Map<string, number>()

/** True while a run counted against `tabId` has not finished. */
export function runActive(tabId: string): boolean {
  return (active.get(tabId) ?? 0) > 0
}

function track(tabId: string, delta: 1 | -1): void {
  const next = (active.get(tabId) ?? 0) + delta
  if (next > 0) active.set(tabId, next)
  else active.delete(tabId)
}

/**
 * Shared state for every Run button. `tabId` is the page whose tab shows the spinner while
 * the script runs; with `shared`, runs started elsewhere for that page also count as running,
 * and a new run waits for them to finish.
 */
export function useRunPage({ tabId, shared = false }: { tabId: string; shared?: boolean }): {
  run: RunResult | null
  running: boolean
  clear: () => void
  execute: (input: RunInput | (() => Promise<RunInput | null>)) => Promise<void>
} {
  const { runningPageIds, setPageRunning, reloadSavedPages } = useWorkspace()
  const [run, setRun] = useState<RunResult | null>(null)
  const [local, setLocal] = useState(false)
  const busy = useRef(false)
  const running = local || (shared && Boolean(tabId) && runningPageIds.includes(tabId))

  const execute = useCallback(
    async (input: RunInput | (() => Promise<RunInput | null>)) => {
      if (busy.current || (shared && tabId && runActive(tabId))) return
      busy.current = true
      setLocal(true)
      if (tabId) {
        track(tabId, 1)
        setPageRunning(tabId, true)
      }
      try {
        const request = typeof input === 'function' ? await input() : input
        if (request) {
          const result = await api.run.execute(request)
          setRun(result)
          if (result.saved?.length) await reloadSavedPages(result.saved)
        }
      } catch (cause) {
        showError(errorText(cause, 'Could not run the script'))
      } finally {
        busy.current = false
        setLocal(false)
        if (tabId) {
          track(tabId, -1)
          if (!runActive(tabId)) setPageRunning(tabId, false)
        }
      }
    },
    [reloadSavedPages, setPageRunning, shared, tabId]
  )

  return { run, running, clear: useCallback(() => setRun(null), []), execute }
}
