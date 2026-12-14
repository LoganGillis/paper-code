import { describe, expect, it } from 'vitest'
import { MAX_LOG_LINES, MAX_TABLE_ROWS, isEmptyRun, outputText, shownRun } from '@/lib/run-output'

describe('shownRun', () => {
  it('turns a forged object message into text', () => {
    const shown = shownRun({ logs: [{ level: 'log', message: { $$typeof: 'x', a: 1 } }] })
    expect(shown.logs[0]).toEqual({ kind: 'text', level: 'log', text: '{"$$typeof":"x","a":1}' })
  })

  it('survives missing or malformed fields', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    const shown = shownRun({
      logs: [null, { level: 'shout', message: 5 }, { kind: 'object', object: cyclic }],
      result: ['x'],
      error: { message: 'boom' }
    })
    expect(shown.logs.map((line) => line.level)).toEqual(['log', 'log', 'log'])
    expect(shown.logs[1]).toMatchObject({ kind: 'text', text: '5' })
    expect(shown.logs[2]).toMatchObject({ kind: 'object', text: '[unprintable value]' })
    expect(shown.result).toBe('["x"]')
    expect(shown.error).toBe('{"message":"boom"}')
    expect(shownRun(null).logs).toEqual([])
    expect(shownRun({ logs: 'nope' }).logs).toEqual([])
  })

  it('caps log lines', () => {
    const logs = Array.from({ length: MAX_LOG_LINES + 25 }, (_, index) => ({
      level: 'log',
      message: String(index)
    }))
    const shown = shownRun({ logs })
    expect(shown.logs).toHaveLength(MAX_LOG_LINES)
    expect(shown.hiddenLogs).toBe(25)
  })

  it('caps table rows and makes every cell a string', () => {
    const table = [['n'], ...Array.from({ length: MAX_TABLE_ROWS + 10 }, (_, index) => [index])]
    const shown = shownRun({ logs: [], resultKind: 'table', resultTable: table })
    expect(shown.table?.rows).toHaveLength(MAX_TABLE_ROWS + 1)
    expect(shown.table?.hidden).toBe(10)
    expect(shown.table?.rows[1]).toEqual(['0'])
  })

  it('knows an empty run', () => {
    expect(isEmptyRun({ logs: [] })).toBe(true)
    expect(isEmptyRun({ logs: [], resultKind: 'table', resultTable: [['a']] })).toBe(false)
    expect(isEmptyRun({ logs: [], error: 'x' })).toBe(false)
  })
})

describe('outputText', () => {
  it('prints primitives plainly', () => {
    expect(outputText('a')).toBe('a')
    expect(outputText(undefined)).toBe('')
    expect(outputText(10n)).toBe('10')
  })
})
