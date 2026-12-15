import { describe, expect, it } from 'vitest'
import { createTreeHistory, groupActions, type TreeAction } from './tree-history'

function counter(
  label: string,
  log: string[],
  fail?: { undo?: string; redo?: string }
): TreeAction {
  return {
    label,
    undo: async () => {
      if (fail?.undo) throw new Error(fail.undo)
      log.push(`undo ${label}`)
    },
    redo: async () => {
      if (fail?.redo) throw new Error(fail.redo)
      log.push(`redo ${label}`)
    }
  }
}

describe('createTreeHistory', () => {
  it('undoes and redoes in order', async () => {
    const log: string[] = []
    const history = createTreeHistory()
    history.record(counter('a', log))
    history.record(counter('b', log))
    expect((await history.undo()).status).toBe('done')
    expect((await history.undo()).status).toBe('done')
    expect((await history.undo()).status).toBe('empty')
    expect((await history.redo()).status).toBe('done')
    expect(log).toEqual(['undo b', 'undo a', 'redo a'])
    expect(history.peek('redo')?.label).toBe('b')
    expect(history.peek('undo')?.label).toBe('a')
  })

  it('forgets what was undone once something new is recorded', async () => {
    const log: string[] = []
    const history = createTreeHistory()
    history.record(counter('a', log))
    await history.undo()
    expect(history.canRedo()).toBe(true)
    history.record(counter('b', log))
    expect(history.canRedo()).toBe(false)
  })

  it('keeps at most `cap` entries, dropping the oldest', async () => {
    const log: string[] = []
    const history = createTreeHistory(2)
    history.record(counter('a', log))
    history.record(counter('b', log))
    history.record(counter('c', log))
    await history.undo()
    await history.undo()
    expect((await history.undo()).status).toBe('empty')
    expect(log).toEqual(['undo c', 'undo b'])
  })

  it('drops a step that cannot apply and reports why', async () => {
    const log: string[] = []
    const history = createTreeHistory()
    history.record(counter('a', log))
    history.record(counter('b', log, { undo: 'That page no longer exists.' }))
    const result = await history.undo()
    expect(result).toMatchObject({ status: 'dropped', reason: 'That page no longer exists.' })
    expect(history.canRedo()).toBe(false)
    expect(history.peek('undo')?.label).toBe('a')
  })

  it('checks before running, so a blocked step changes nothing', async () => {
    const log: string[] = []
    const history = createTreeHistory()
    history.record({ ...counter('a', log), check: () => 'Unlock to move' })
    const result = await history.undo()
    expect(result).toMatchObject({ status: 'dropped', reason: 'Unlock to move' })
    expect(log).toEqual([])
  })

  it('runs steps one at a time in the order asked', async () => {
    const log: string[] = []
    const history = createTreeHistory()
    let release = (): void => undefined
    history.record(counter('a', log))
    history.record({
      label: 'slow',
      undo: () =>
        new Promise<void>((resolve) => {
          release = () => {
            log.push('undo slow')
            resolve()
          }
        }),
      redo: async () => undefined
    })
    const first = history.undo()
    const second = history.undo()
    await Promise.resolve()
    release()
    await Promise.all([first, second])
    expect(log).toEqual(['undo slow', 'undo a'])
  })

  it('undoes one entry out of order for its toast', async () => {
    const log: string[] = []
    const history = createTreeHistory()
    const a = counter('a', log)
    history.record(a)
    history.record(counter('b', log))
    expect((await history.undoEntry(a)).status).toBe('done')
    expect(log).toEqual(['undo a'])
    expect(history.peek('undo')?.label).toBe('b')
    expect((await history.undoEntry(a)).status).toBe('empty')
  })

  it('forgets entries that match, e.g. a deleted space', async () => {
    const log: string[] = []
    const history = createTreeHistory()
    history.record({ ...counter('a', log), spaceId: 's1' })
    history.record({ ...counter('b', log), spaceId: 's2' })
    let calls = 0
    history.subscribe(() => (calls += 1))
    history.forget((action) => action.spaceId === 's2')
    expect(calls).toBe(1)
    expect(history.peek('undo')?.label).toBe('a')
  })
})

describe('groupActions', () => {
  it('undoes parts last to first and redoes them first to last', async () => {
    const log: string[] = []
    const group = groupActions('both', [counter('a', log), counter('b', log)])
    await group.undo()
    await group.redo()
    expect(log).toEqual(['undo b', 'undo a', 'redo a', 'redo b'])
  })

  it('is blocked when any part is', () => {
    const log: string[] = []
    const group = groupActions('both', [
      counter('a', log),
      { ...counter('b', log), check: () => 'no' }
    ])
    expect(group.check?.('undo')).toBe('no')
  })
})
