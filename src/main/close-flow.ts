/** How long a closing window waits for its renderer to save before it closes anyway. */
export const FLUSH_TIMEOUT_MS = 1500

type Preventable = { preventDefault(): void }

export type FlushableContents = {
  readonly id: number
  isDestroyed(): boolean
  isCrashed(): boolean
  send(channel: string, ...args: unknown[]): void
}

export type GuardedWindow = {
  readonly webContents: FlushableContents
  isDestroyed(): boolean
  destroy(): void
  on(event: 'close', listener: (event: Preventable) => void): unknown
  once(event: 'closed', listener: () => void): unknown
}

type QuitSource = {
  on(event: 'before-quit', listener: () => void): unknown
  quit(): void
}

type DoneSource = {
  on(
    channel: 'paper:flush-saves-done',
    listener: (event: { sender: { id: number } }, token: unknown) => void
  ): unknown
}

export type CloseFlow = {
  /** Holds the window's first close until its renderer has saved, then destroys it. */
  guard(win: GuardedWindow): void
  /** Asks every guarded window to save. Resolves when all answer or time out; never rejects. */
  flushAll(): Promise<void>
}

/**
 * Closing a window or quitting skips React unmount, so debounced saves would be lost. The first
 * close is cancelled while the renderer flushes (`paper:flush-saves`), then the window is
 * destroyed. Cancelling a close also cancels a quit in progress, so the quit is asked for again.
 */
export function createCloseFlow({
  app,
  ipc,
  timeoutMs = FLUSH_TIMEOUT_MS
}: {
  app: QuitSource
  ipc: DoneSource
  timeoutMs?: number
}): CloseFlow {
  const windows = new Set<GuardedWindow>()
  const pending = new Map<number, { senderId: number; finish: () => void }>()
  let nextToken = 1
  let quitting = false

  app.on('before-quit', () => {
    quitting = true
  })

  ipc.on('paper:flush-saves-done', (event, token) => {
    const entry = typeof token === 'number' ? pending.get(token) : undefined
    if (entry && entry.senderId === event.sender.id) entry.finish()
  })

  const flush = (contents: FlushableContents): Promise<void> => {
    if (contents.isDestroyed() || contents.isCrashed()) return Promise.resolve()
    const token = nextToken++
    return new Promise((resolve) => {
      const finish = (): void => {
        clearTimeout(timer)
        pending.delete(token)
        resolve()
      }
      const timer = setTimeout(finish, timeoutMs)
      pending.set(token, { senderId: contents.id, finish })
      try {
        contents.send('paper:flush-saves', token)
      } catch {
        finish()
      }
    })
  }

  return {
    guard(win) {
      let phase: 'open' | 'flushing' | 'closing' = 'open'
      windows.add(win)
      win.once('closed', () => windows.delete(win))
      win.on('close', (event) => {
        if (phase === 'closing') return
        event.preventDefault()
        if (phase === 'flushing') return
        phase = 'flushing'
        void flush(win.webContents).then(() => {
          phase = 'closing'
          if (!win.isDestroyed()) win.destroy()
          if (quitting) app.quit()
        })
      })
    },
    async flushAll() {
      const open = [...windows].filter((win) => !win.isDestroyed())
      await Promise.all(open.map((win) => flush(win.webContents)))
    }
  }
}
