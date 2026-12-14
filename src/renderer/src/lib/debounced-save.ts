/** A save that waits for a pause in edits. */
export type DebouncedSave = ((content: string) => void) & {
  /** Drops the pending save. */
  cancel: () => void
  /** Saves what is pending now; resolves once every save has finished, rejects if one failed. */
  flush: () => Promise<void>
  /** True while an edit waits to be saved or a save is still on its way. */
  busy: () => boolean
}

/**
 * Runs the latest task `delay` ms after the last `run`. `cancel` drops a pending task; `flush`
 * runs it now and resolves when it (and any task still running) has finished.
 */
export type Debouncer = {
  run: (task: () => void | Promise<void>) => void
  cancel: () => void
  flush: () => Promise<void>
  busy: () => boolean
}

/**
 * A debouncer for saves: only the latest task runs, `delay` ms after the last call. Call `cancel`
 * before writing content another way (for example Undo) so a pending save can't land afterwards
 * and overwrite it.
 */
export function createDebouncer(delay = 400): Debouncer {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: (() => void | Promise<void>) | null = null
  const running = new Set<Promise<void>>()
  const cancel = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
    pending = null
  }
  const start = (task: () => void | Promise<void>): void => {
    // The task starts synchronously; only its result is awaited.
    const done = (async () => {
      await task()
    })()
    running.add(done)
    const settle = (): void => {
      running.delete(done)
    }
    done.then(settle, settle)
  }
  const flush = (): Promise<void> => {
    const task = pending
    cancel()
    if (task) start(task)
    return Promise.all([...running]).then(() => undefined)
  }
  return {
    cancel,
    flush,
    busy: () => pending !== null || running.size > 0,
    run: (task) => {
      cancel()
      pending = task
      // A failed save reports itself; the timer has no one to tell.
      timer = setTimeout(() => void flush().catch(() => undefined), delay)
    }
  }
}
