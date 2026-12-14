import { describe, expect, it } from 'vitest'
import {
  MAX_LOGS,
  MAX_OBJECT_BREADTH,
  MAX_OUTPUT_CHARS,
  MAX_RESULT_TEXT,
  MAX_SAVES,
  MAX_SAVE_CHARS,
  MAX_SAVE_TOTAL_CHARS,
  MAX_TABLE_ROWS,
  MAX_TEXT,
  OUTPUT_TRUNCATED,
  LogSink,
  SaveSink,
  checkSave,
  clip,
  limitRunResult,
  saveTitle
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

describe('saved pages', () => {
  it('reads a title: trimmed, its own extension dropped, nothing that cannot be a title', () => {
    expect(saveTitle('csv', '  Orders by region.csv ')).toBe('Orders by region')
    expect(saveTitle('json', 'orders.JSON')).toBe('orders')
    expect(saveTitle('json', 'orders.csv')).toBe('orders.csv')
    expect(saveTitle('csv', '.csv')).toBe('.csv')
    expect(() => saveTitle('csv', 7)).toThrow('Pass a page name as a string')
    expect(() => saveTitle('csv', ' \t ')).toThrow('A saved page needs a name')
    expect(() => saveTitle('csv', 'a\nb')).toThrow('line breaks')
    expect(() => saveTitle('csv', 'Space/orders')).toThrow('has a slash')
    expect(() => saveTitle('csv', 'x'.repeat(121))).toThrow('at most 120 characters')
    expect(saveTitle('csv', 'x'.repeat(120))).toHaveLength(120)
  })

  it('checks one save and says what is wrong', () => {
    expect(checkSave({ type: 'json', title: ' a ', content: '1', extra: true })).toEqual({
      type: 'json',
      title: 'a',
      content: '1'
    })
    expect(() => checkSave({ type: 'markdown', title: 'a', content: '' })).toThrow(
      'Only CSV and JSON pages can be saved'
    )
    expect(() => checkSave({ type: 'csv', title: 'a', content: 5 })).toThrow(
      'Nothing to save as "a"'
    )
    expect(() => checkSave(null)).toThrow('Only CSV and JSON pages can be saved')
    const big = 'x'.repeat(MAX_SAVE_CHARS + 1)
    expect(() => checkSave({ type: 'csv', title: 'a', content: big })).toThrow('too large to save')
    expect(checkSave({ type: 'csv', title: 'a', content: big }, 2).content).toHaveLength(big.length)
  })

  it('keeps the last save of a title and type, in first-saved order', () => {
    const sink = new SaveSink()
    sink.add({ type: 'csv', title: 'a', content: '1' })
    sink.add({ type: 'json', title: 'a', content: '2' })
    sink.add({ type: 'csv', title: 'a.csv', content: '3' })
    expect(sink.saves).toEqual([
      { type: 'csv', title: 'a', content: '3' },
      { type: 'json', title: 'a', content: '2' }
    ])
  })

  it('caps the pages and the total size, counting a replaced page once', () => {
    const sink = new SaveSink()
    for (let i = 0; i < MAX_SAVES; i++) sink.add({ type: 'json', title: `p${i}`, content: '1' })
    expect(() => sink.add({ type: 'json', title: 'one more', content: '1' })).toThrow(
      `A run can save at most ${MAX_SAVES} pages`
    )
    expect(() => sink.add({ type: 'json', title: 'p0', content: '2' })).not.toThrow()

    const sized = new SaveSink()
    const chunk = 'x'.repeat(MAX_SAVE_CHARS)
    const pages = MAX_SAVE_TOTAL_CHARS / MAX_SAVE_CHARS
    for (let i = 0; i < pages; i++) sized.add({ type: 'csv', title: `p${i}`, content: chunk })
    expect(() => sized.add({ type: 'csv', title: 'p0', content: chunk })).not.toThrow()
    expect(() => sized.add({ type: 'csv', title: 'extra', content: 'x' })).toThrow(
      'A run can save at most 8,000,000 characters across its pages'
    )
  })

  it('rebuilds the saves in a reply and never takes a forged saved list', () => {
    const out = limitRunResult({
      logs: [],
      saves: [
        { type: 'csv', title: 'ok', content: 'a\n1\n', id: 'forged', action: 'replaced' },
        { type: 'markdown', title: 'no', content: '# hi' },
        { type: 'json', title: 'a/b', content: '1' },
        'junk',
        { type: 'json', title: 'ok', content: '[1]' }
      ],
      saved: [{ id: 'page-1', title: 'forged', type: 'csv', action: 'replaced' }],
      unsaved: [
        { title: 'x', type: 'csv', reason: 'because', more: 1 },
        { title: 'y', type: 'nope', reason: 'dropped' },
        7
      ]
    })
    expect(out).toEqual({
      logs: [],
      saves: [
        { type: 'csv', title: 'ok', content: 'a\n1\n' },
        { type: 'json', title: 'ok', content: '[1]' }
      ],
      unsaved: [
        { title: 'x', type: 'csv', reason: 'because' },
        {
          title: 'a/b',
          type: 'json',
          reason: '"a/b" has a slash. A page is saved next to its script, by title'
        }
      ]
    })
    expect(limitRunResult({ logs: [], saves: 'none', unsaved: {} })).toEqual({ logs: [] })
  })

  it('at twice the scale, leaves a full set of saves as it is', () => {
    const saves = Array.from({ length: 4 }, (_, i) => ({
      type: 'csv',
      title: `p${i}`,
      content: 'x'.repeat(MAX_SAVE_CHARS)
    }))
    const once = limitRunResult({ logs: [], saves })
    expect(once.saves).toHaveLength(4)
    expect(limitRunResult(once, 2)).toEqual(once)
  })
})
