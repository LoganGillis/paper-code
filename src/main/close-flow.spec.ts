import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLUSH_TIMEOUT_MS, createCloseFlow } from './close-flow'

class FakeContents {
  sent: unknown[][] = []
  destroyed = false
  crashed = false
  constructor(readonly id: number) {}
  isDestroyed(): boolean {
    return this.destroyed
  }
  isCrashed(): boolean {
    return this.crashed
  }
  send(channel: string, ...args: unknown[]): void {
    this.sent.push([channel, ...args])
  }
  lastToken(): unknown {
    return this.sent.at(-1)?.[1]
  }
}

class FakeWindow extends EventEmitter {
  webContents: FakeContents
  destroyed = false
  constructor(id: number) {
    super()
    this.webContents = new FakeContents(id)
  }
  isDestroyed(): boolean {
    return this.destroyed
  }
  destroy(): void {
    this.destroyed = true
    this.webContents.destroyed = true
    this.emit('closed')
  }
  /** Emits `close` like Electron and reports whether it went through. */
  close(): boolean {
    let prevented = false
    this.emit('close', { preventDefault: () => (prevented = true) })
    return !prevented
  }
}

class FakeApp extends EventEmitter {
  quit = vi.fn(() => {
    this.emit('before-quit')
  })
}

function setup(): {
  app: FakeApp
  ipc: EventEmitter
  flow: ReturnType<typeof createCloseFlow>
  done: (senderId: number, token: unknown) => void
} {
  const app = new FakeApp()
  const ipc = new EventEmitter()
  const flow = createCloseFlow({ app, ipc })
  const done = (senderId: number, token: unknown): void => {
    ipc.emit('paper:flush-saves-done', { sender: { id: senderId } }, token)
  }
  return { app, ipc, flow, done }
}

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0)
}

describe('createCloseFlow', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('holds the first close until the renderer reports its saves are done', async () => {
    const { flow, done } = setup()
    const win = new FakeWindow(1)
    flow.guard(win)

    expect(win.close()).toBe(false)
    expect(win.webContents.sent).toEqual([['paper:flush-saves', expect.any(Number)]])
    await settle()
    expect(win.destroyed).toBe(false)

    done(1, win.webContents.lastToken())
    await settle()
    expect(win.destroyed).toBe(true)
  })

  it('ignores a done message from another window or with the wrong token', async () => {
    const { flow, done } = setup()
    const win = new FakeWindow(1)
    flow.guard(win)
    win.close()
    const token = win.webContents.lastToken()

    done(2, token)
    done(1, 'nope')
    done(1, (token as number) + 1)
    await settle()
    expect(win.destroyed).toBe(false)
  })

  it('closes anyway after the timeout when the renderer never answers', async () => {
    const { flow } = setup()
    const win = new FakeWindow(1)
    flow.guard(win)
    win.close()

    await vi.advanceTimersByTimeAsync(FLUSH_TIMEOUT_MS - 1)
    expect(win.destroyed).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(win.destroyed).toBe(true)
  })

  it('asks only once when close is repeated while saving', async () => {
    const { flow, done } = setup()
    const win = new FakeWindow(1)
    flow.guard(win)

    expect(win.close()).toBe(false)
    expect(win.close()).toBe(false)
    expect(win.webContents.sent).toHaveLength(1)

    done(1, win.webContents.lastToken())
    await settle()
    expect(win.destroyed).toBe(true)
  })

  it('does not wait on a crashed renderer', async () => {
    const { flow } = setup()
    const win = new FakeWindow(1)
    win.webContents.crashed = true
    flow.guard(win)

    expect(win.close()).toBe(false)
    expect(win.webContents.sent).toEqual([])
    await settle()
    expect(win.destroyed).toBe(true)
  })

  it('quits again after saving when the close came from a quit', async () => {
    const { app, flow, done } = setup()
    const win = new FakeWindow(1)
    flow.guard(win)

    app.emit('before-quit')
    expect(win.close()).toBe(false)
    expect(app.quit).not.toHaveBeenCalled()

    done(1, win.webContents.lastToken())
    await settle()
    expect(win.destroyed).toBe(true)
    expect(app.quit).toHaveBeenCalledTimes(1)
  })

  it('does not quit when only the window was closed', async () => {
    const { app, flow, done } = setup()
    const win = new FakeWindow(1)
    flow.guard(win)
    win.close()
    done(1, win.webContents.lastToken())
    await settle()
    expect(app.quit).not.toHaveBeenCalled()
  })

  it('flushes every open window before an update installs', async () => {
    const { flow, done } = setup()
    const a = new FakeWindow(1)
    const b = new FakeWindow(2)
    const gone = new FakeWindow(3)
    for (const win of [a, b, gone]) flow.guard(win)
    gone.destroy()

    let finished = false
    void flow.flushAll().then(() => (finished = true))
    expect(gone.webContents.sent).toEqual([])

    done(1, a.webContents.lastToken())
    await settle()
    expect(finished).toBe(false)

    done(2, b.webContents.lastToken())
    await settle()
    expect(finished).toBe(true)
    expect(a.destroyed).toBe(false)
    expect(b.destroyed).toBe(false)
  })

  it('still finishes flushAll when a renderer hangs', async () => {
    const { flow } = setup()
    const win = new FakeWindow(1)
    flow.guard(win)

    let finished = false
    void flow.flushAll().then(() => (finished = true))
    await vi.advanceTimersByTimeAsync(FLUSH_TIMEOUT_MS)
    expect(finished).toBe(true)
  })
})
