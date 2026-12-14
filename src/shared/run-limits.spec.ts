import { describe, expect, it } from 'vitest'
import {
  MAX_LOGS,
  MAX_OBJECT_BREADTH,
  MAX_OUTPUT_CHARS,
  MAX_RESULT_TEXT,
  MAX_TABLE_ROWS,
  MAX_TEXT,
  OUTPUT_TRUNCATED,
  LogSink,
  clip,
  limitRunResult
} from './run-limits'

describe('clip', () => {
  it('leaves short text alone and cuts long text to the limit with a count', () => {
    expect(clip('abc', 5)).toBe('abc')
    const cut = clip('x'.repeat(100), 40)
    expect(cut.length).toBeLessThanOrEqual(40)
    expect(cut.length).toBeGreaterThan(36)
    expect(cut).toMatch(/^x+… \d+ more characters$/)
    expect(Number(/(\d+) more/.exec(cut)?.[1]) + cut.indexOf('…')).toBe(100)
  })

  it('is idempotent and keeps the count from an earlier cut', () => {
    const once = clip('x'.repeat(1000), 200)
    expect(clip(once, 200)).toBe(once)
    const twice = clip(once, 50)
    expect(Number(/(\d+) more/.exec(twice)?.[1]) + twice.indexOf('…')).toBe(1000)
  })
})

describe('LogSink', () => {
  it('stops after the line limit with one note', () => {
    const sink = new LogSink()
    let accepted = 0
    for (let i = 0; i < MAX_LOGS + 50; i++)
      if (sink.push({ level: 'log', message: `${i}` })) accepted++
    expect(accepted).toBe(MAX_LOGS)
    expect(sink.logs).toHaveLength(MAX_LOGS + 1)
    expect(sink.logs.at(-1)).toEqual({ level: 'warn', message: OUTPUT_TRUNCATED })
  })

  it('stops at the character limit', () => {
    const sink = new LogSink()
    while (sink.push({ level: 'log', message: 'y'.repeat(MAX_TEXT) }));
    const total = sink.logs.reduce((sum, log) => sum + log.message.length, 0)
    expect(total).toBeLessThanOrEqual(MAX_OUTPUT_CHARS)
    expect(sink.logs.at(-1)?.message).toBe(OUTPUT_TRUNCATED)
  })
})

describe('limitRunResult', () => {
  it('rebuilds each field and drops what has the wrong type', () => {
    const out = limitRunResult({
      logs: [
        { level: 'evil', message: { not: 'text' }, kind: 'table', table: [[1, { a: 1 }], 'row'] },
        'nonsense',
        { level: 'warn', message: 'ok', kind: 'object', object: { f: undefined, n: Infinity } }
      ],
      result: ['x'],
      resultKind: 'html',
      resultTable: [['a']],
      error: { message: 'x' },
      extra: 'dropped'
    })
    expect(out).toEqual({
      logs: [
        { level: 'log', message: '', kind: 'table', table: [['1', ''], []] },
        { level: 'log', message: '' },
        { level: 'warn', message: 'ok', kind: 'object', object: { f: null, n: 'Infinity' } }
      ]
    })
  })

  it('caps the result text, table rows, and tree size', () => {
    const rows = [['n'], ...Array.from({ length: 5000 }, (_, i) => [String(i)])]
    const tree = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, i]))
    const text = limitRunResult({ logs: [], result: 'x'.repeat(5e6), resultKind: 'text' })
    expect(text.result?.length).toBeLessThanOrEqual(MAX_RESULT_TEXT)
    const table = limitRunResult({ logs: [], resultKind: 'table', resultTable: rows })
    expect(table.resultTable).toHaveLength(MAX_TABLE_ROWS + 2)
    expect(table.resultTable?.at(-1)).toEqual([`… ${5001 - MAX_TABLE_ROWS - 1} more rows`])
    const object = limitRunResult({ logs: [], resultKind: 'object', resultObject: tree })
    const keys = Object.keys(object.resultObject as object)
    expect(keys).toHaveLength(MAX_OBJECT_BREADTH + 1)
    expect((object.resultObject as Record<string, unknown>)['…']).toBe(
      `${5000 - MAX_OBJECT_BREADTH} more keys`
    )
  })

  it('cuts deep trees', () => {
    let deep: unknown = 'bottom'
    for (let i = 0; i < 100; i++) deep = { deep }
    const out = limitRunResult({ logs: [], resultKind: 'object', resultObject: deep })
    expect(JSON.stringify(out.resultObject)).toContain('"[Object]"')
  })

  it('at twice the scale, leaves a limited result as it is', () => {
    const big = {
      logs: Array.from({ length: 3000 }, (_, i) => ({
        level: 'log',
        message: 'm'.repeat(i % 7 === 0 ? 20000 : 10),
        kind: 'object',
        object: { list: Array.from({ length: 2000 }, (_, j) => j), text: 't'.repeat(30000) }
      })),
      result: 'r'.repeat(200000),
      resultKind: 'object',
      resultObject: Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`k${i}`, [i]]))
    }
    const once = limitRunResult(big)
    expect(limitRunResult(once, 2)).toEqual(once)
  })
})
