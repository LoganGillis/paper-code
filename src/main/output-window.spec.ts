import { EventEmitter } from 'node:events'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { OutputSnapshot } from '../shared/api'

class FakeContents extends EventEmitter {
  sent: unknown[][] = []
  destroyed = false
  constructor(readonly id: number) {
    super()
  }
  isDestroyed(): boolean {
    return this.destroyed
  }
  send(channel: string, ...args: unknown[]): void {
    this.sent.push([channel, ...args])
  }
  destroy(): void {
    this.destroyed = true
    this.emit('destroyed')
  }
}

class FakeWindow extends EventEmitter {
  destroyed = false
  constructor(readonly webContents: FakeContents) {
    super()
  }
  isDestroyed(): boolean {
    return this.destroyed
  }
  close(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.webContents.destroyed = true
    this.emit('closed')
  }
  show = vi.fn()
  focus = vi.fn()
}

const handlers = new Map<string, (event: { sender: FakeContents }, ...args: unknown[]) => unknown>()
const windows: FakeWindow[] = []
let nextId = 100

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => null },
  ipcMain: {
    handle: (channel: string, fn: never) => handlers.set(channel, fn),
    on: (channel: string, fn: never) => handlers.set(channel, fn)
  }
}))
vi.mock('./window', () => ({
  createPaperWindow: () => {
    const win = new FakeWindow(new FakeContents(nextId++))
    windows.push(win)
    return win
  },
  loadRenderer: () => undefined
}))

const call = (channel: string, sender: FakeContents, ...args: unknown[]): unknown =>
  handlers.get(channel)?.({ sender }, ...args)

const snapshot = (key: string, title = key): OutputSnapshot =>
  ({ key, title, run: null, running: false }) as unknown as OutputSnapshot

beforeAll(async () => {
  const { registerOutputWindows } = await import('./output-window')
  registerOutputWindows()
})

describe('output windows', () => {
  it('close when the window that opened them goes away', () => {
    const owner = new FakeContents(1)
    call('paper:output-open', owner, snapshot('a'))
    const win = windows.at(-1)!
    expect(owner.listenerCount('destroyed')).toBe(1)

    owner.destroy()
    expect(win.isDestroyed()).toBe(true)
    expect(call('paper:output-is-open', owner, 'a')).toBe(false)
  })

  it('tell the owner when the user closes them and stop watching it', () => {
    const owner = new FakeContents(2)
    call('paper:output-open', owner, snapshot('b'))
    windows.at(-1)!.close()

    expect(owner.sent).toContainEqual(['paper:output-closed', 'b'])
    expect(owner.listenerCount('destroyed')).toBe(0)
  })

  it('ignore updates for a key with no open window, and from other windows', () => {
    const owner = new FakeContents(3)
    const other = new FakeContents(4)
    call('paper:output-update', owner, snapshot('c'))
    call('paper:output-open', owner, snapshot('c', 'first'))
    const win = windows.at(-1)!

    call('paper:output-update', other, snapshot('c', 'stolen'))
    expect(call('paper:output-hello', win.webContents)).toMatchObject({ title: 'first' })

    call('paper:output-update', owner, snapshot('c', 'second'))
    expect(win.webContents.sent.at(-1)).toEqual([
      'paper:output-state',
      expect.objectContaining({ title: 'second' })
    ])
  })

  it('start fresh after a window closes', () => {
    const owner = new FakeContents(5)
    call('paper:output-open', owner, snapshot('d', 'old'))
    windows.at(-1)!.close()
    call('paper:output-update', owner, snapshot('d', 'late'))

    call('paper:output-open', owner, snapshot('d', 'new'))
    const reopened = windows.at(-1)!
    expect(call('paper:output-hello', reopened.webContents)).toMatchObject({ title: 'new' })
  })
})
