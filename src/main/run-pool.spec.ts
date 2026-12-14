import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makePage } from '../shared/test-fixtures'
import { MAX_LOGS, OUTPUT_TRUNCATED } from '../shared/run-limits'

class FakeProcess extends EventEmitter {
  postMessage = vi.fn()
  kill = vi.fn(() => true)
}

let next: () => FakeProcess
const fork = vi.fn<(...args: unknown[]) => FakeProcess>(() => next())
vi.mock('electron', () => ({ utilityProcess: { fork: (...args: unknown[]) => fork(...args) } }))

const { executeSnippetAsync, MAX_RUNNING, MAX_WAITING, TOO_MANY_RUNS } = await import('./run-pool')
const page = makePage({ id: 'p', title: 'p', spaceId: 's', type: 'javascript' })

afterEach(() => {
  vi.useRealTimers()
  fork.mockClear()
})

describe('executeSnippetAsync', () => {
  it('reports a run error when the script process cannot start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    next = () => {
      throw new Error('no fork')
    }
    const result = await executeSnippetAsync('javascript', '1', { page, pages: [] })
    expect(result.error).toMatch(/could not start \(no fork\)/)
  })

  it('reports a crash or early exit as a run error and kills the process', async () => {
    const child = new FakeProcess()
    next = () => child
    const pending = executeSnippetAsync('javascript', '1', { page, pages: [] })
    child.emit('spawn')
    expect(child.postMessage).toHaveBeenCalledOnce()
    child.emit('exit', 9)
    const result = await pending
    expect(result.error).toMatch(/stopped unexpectedly \(exit code 9\)/)
    expect(child.kill).toHaveBeenCalled()
  })

  it('returns the reply from the script process', async () => {
    const child = new FakeProcess()
    next = () => child
    const pending = executeSnippetAsync('javascript', '1', { page, pages: [] })
    child.emit('spawn')
    child.emit('message', { ok: true, result: { logs: [], result: '1', resultKind: 'text' } })
    expect((await pending).result).toBe('1')
  })

  it('gives the runner a small environment, never the full one (B3)', async () => {
    const child = new FakeProcess()
    next = () => child
    const pending = executeSnippetAsync('javascript', '1', { page, pages: [] })
    const options = fork.mock.calls[0][2] as { env: Record<string, string> }
    expect(Object.keys(options.env).length).toBeGreaterThan(0)
    expect(options.env.PATH).toBeUndefined()
    expect(options.env.HOME).toBeUndefined()
    child.emit('exit', 0)
    await pending
  })

  it('limits and cleans the reply, since main does not trust the runner (B4, B10)', async () => {
    const child = new FakeProcess()
    next = () => child
    const pending = executeSnippetAsync('javascript', '1', { page, pages: [] })
    child.emit('spawn')
    child.emit('message', {
      ok: true,
      result: {
        logs: Array.from({ length: MAX_LOGS * 3 }, (_, i) => ({
          level: i === 0 ? 'nope' : 'log',
          message: i === 0 ? { x: 1 } : 'x'
        })),
        result: 'r'.repeat(5e6),
        resultKind: 'bogus',
        extra: 1
      }
    })
    const result = await pending
    expect(result.logs[0]).toEqual({ level: 'log', message: '' })
    expect(result.logs.length).toBeLessThanOrEqual(MAX_LOGS * 2 + 1)
    expect(result.logs.at(-1)?.message).toBe(OUTPUT_TRUNCATED)
    expect(result.result!.length).toBeLessThan(5e6)
    expect(result).not.toHaveProperty('resultKind')
    expect(result).not.toHaveProperty('extra')
  })

  it('starts the run timer when the process has spawned (B8)', async () => {
    vi.useFakeTimers()
    const child = new FakeProcess()
    next = () => child
    let settled = false
    const pending = executeSnippetAsync('javascript', '1', { page, pages: [] }).then((result) => {
      settled = true
      return result
    })
    await vi.advanceTimersByTimeAsync(9_000)
    expect(settled).toBe(false)
    child.emit('spawn')
    await vi.advanceTimersByTimeAsync(9_000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect((await pending).error).toBe('Timed out after 8000ms')
    expect(child.kill).toHaveBeenCalled()
  })

  it('runs a few processes at once, queues a few, and turns the rest away (B9)', async () => {
    const children: FakeProcess[] = []
    next = () => {
      const child = new FakeProcess()
      children.push(child)
      return child
    }
    const total = MAX_RUNNING + MAX_WAITING + 4
    const runs = Array.from({ length: total }, () =>
      executeSnippetAsync('javascript', '1', { page, pages: [] })
    )
    expect(fork).toHaveBeenCalledTimes(MAX_RUNNING)
    const turnedAway = await Promise.all(runs.slice(MAX_RUNNING + MAX_WAITING))
    expect(turnedAway.every((result) => result.error === TOO_MANY_RUNS)).toBe(true)

    for (let index = 0; index < MAX_RUNNING + MAX_WAITING; index++) {
      const child = children[index]
      child.emit('spawn')
      child.emit('message', { ok: true, result: { logs: [], result: String(index) } })
      await runs[index]
      expect(fork).toHaveBeenCalledTimes(
        Math.min(MAX_RUNNING + index + 1, MAX_RUNNING + MAX_WAITING)
      )
    }
    const results = await Promise.all(runs.slice(0, MAX_RUNNING + MAX_WAITING))
    expect(results.map((result) => result.result)).toEqual(
      Array.from({ length: MAX_RUNNING + MAX_WAITING }, (_, index) => String(index))
    )
  })
})
