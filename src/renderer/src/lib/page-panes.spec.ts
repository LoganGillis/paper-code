import { describe, expect, it, vi } from 'vitest'
import { flushPage, registerPane, restoringPane } from './page-panes'

describe('page panes', () => {
  it('flushes every pane of the page and no other', async () => {
    const a = vi.fn(async () => undefined)
    const block = vi.fn(async () => undefined)
    const other = vi.fn(async () => undefined)
    const off = [
      registerPane('P1', { flush: a }),
      registerPane('P1', { flush: block }),
      registerPane('P2', { flush: other })
    ]
    await flushPage('P1')
    expect(a).toHaveBeenCalledTimes(1)
    expect(block).toHaveBeenCalledTimes(1)
    expect(other).not.toHaveBeenCalled()
    off.forEach((stop) => stop())
  })

  it('does nothing for a page that is not open, and forgets a pane that closed', async () => {
    await expect(flushPage('nowhere')).resolves.toBeUndefined()
    const flush = vi.fn(async () => undefined)
    const off = registerPane('P1', { flush })
    off()
    await flushPage('P1')
    expect(flush).not.toHaveBeenCalled()
  })

  it('rejects when a pane could not save', async () => {
    const off = registerPane('P1', { flush: () => Promise.reject(new Error('not saved')) })
    await expect(flushPage('P1')).rejects.toThrow('not saved')
    off()
  })

  it('finds the pane that restores versions in place', async () => {
    const restore = vi.fn(async () => true)
    const offBlock = registerPane('P1', { flush: async () => undefined })
    expect(restoringPane('P1')).toBeUndefined()
    const off = registerPane('P1', { flush: async () => undefined, restoreVersion: restore })
    expect(restoringPane('P1')).toBe(restore)
    off()
    offBlock()
    expect(restoringPane('P1')).toBeUndefined()
  })
})
