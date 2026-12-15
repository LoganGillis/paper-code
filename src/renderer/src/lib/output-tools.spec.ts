import { describe, expect, it } from 'vitest'
import type { RunResult } from '@shared/api'
import {
  atBottom,
  filterRun,
  formatDuration,
  formatElapsed,
  freeTitle,
  levelCounts,
  runText,
  saveChoices,
  savedPage
} from './output-tools'

const run: RunResult = {
  logs: [
    { level: 'log', message: 'hello' },
    { level: 'info', message: 'info line' },
    { level: 'warn', message: 'careful' },
    { level: 'error', message: 'broke' },
    {
      level: 'log',
      message: '',
      kind: 'table',
      table: [
        ['name', 'qty'],
        ['pen', '2']
      ]
    },
    { level: 'log', message: '', kind: 'object', object: { a: 1 } }
  ],
  result: '42',
  error: 'Error: boom'
}

describe('level filter', () => {
  it('counts each level, with the result as a log and the error as an error', () => {
    expect(levelCounts(run)).toEqual({ all: 8, logs: 5, warnings: 1, errors: 2 })
    expect(levelCounts(null)).toEqual({ all: 0, logs: 0, warnings: 0, errors: 0 })
    expect(levelCounts({ logs: 'nope' })).toEqual({ all: 0, logs: 0, warnings: 0, errors: 0 })
  })

  it('keeps only the chosen level', () => {
    expect(filterRun(run, 'all')).toBe(run)
    const logs = filterRun(run, 'logs')
    expect(logs.logs).toHaveLength(4)
    expect(logs.result).toBe('42')
    expect(logs.error).toBeUndefined()
    expect(filterRun(run, 'warnings')).toEqual({ logs: [run.logs[2]] })
    expect(filterRun(run, 'errors')).toEqual({ logs: [run.logs[3]], error: 'Error: boom' })
  })
})

describe('text export', () => {
  it('writes lines, tables, objects, result and error in order', () => {
    expect(runText(run).split('\n')).toEqual([
      'hello',
      'info line',
      'careful',
      'broke',
      'name\tqty',
      'pen\t2',
      '{',
      '  "a": 1',
      '}',
      '42',
      'Error: boom'
    ])
  })

  it('pads tables for a page', () => {
    const table: RunResult = {
      logs: [],
      resultKind: 'table',
      resultTable: [
        ['name', 'qty'],
        ['notebook', '12']
      ]
    }
    expect(runText(table, 'padded')).toBe('name      qty\nnotebook  12')
  })

  it('writes nothing for an empty or malformed run', () => {
    expect(runText({ logs: [] })).toBe('')
    expect(runText(undefined)).toBe('')
  })
})

describe('save as page', () => {
  it('offers only what the run has', () => {
    expect(saveChoices(run).map((choice) => choice.type)).toEqual(['csv', 'json', 'markdown'])
    expect(saveChoices({ logs: [{ level: 'log', message: 'x' }] }).map((c) => c.type)).toEqual([
      'markdown'
    ])
    expect(saveChoices({ logs: [] })).toEqual([])
  })

  it('prefers the returned value and drops the cut-rows note', () => {
    const big: RunResult = {
      logs: [{ level: 'log', message: '', kind: 'table', table: [['old'], ['1']] }],
      resultKind: 'table',
      resultTable: [['n', 'sq'], ['1', '1'], ['2', '4'], ['… 98 more rows']]
    }
    const page = savedPage(big, 'table', 'Squares', [])
    expect(page).toEqual({
      type: 'csv',
      title: 'Squares result',
      content: 'n,sq\n1,1\n2,4\n',
      missing: 98
    })
  })

  it('names pages after the script without reusing a title', () => {
    expect(freeTitle('Report result', ['report RESULT', 'Report result 2'])).toBe('Report result 3')
    const json = savedPage(run, 'object', 'Report', ['Report result'])
    expect(json?.title).toBe('Report result 2')
    expect(JSON.parse(json?.content ?? '')).toEqual({ a: 1 })
    const markdown = savedPage(run, 'text', '', [])
    expect(markdown?.title).toBe('Script output')
    const doc = JSON.parse(markdown?.content ?? '')
    expect(doc.content[0].type).toBe('codeBlock')
    expect(doc.content[0].content[0].text).toContain('name  qty')
    expect(savedPage({ logs: [] }, 'table', 'x', [])).toBeNull()
  })
})

describe('status line', () => {
  it('formats durations', () => {
    expect(formatDuration(0.4)).toBe('<1 ms')
    expect(formatDuration(42.2)).toBe('42 ms')
    expect(formatDuration(999.6)).toBe('1.00 s')
    expect(formatDuration(1250)).toBe('1.25 s')
    expect(formatDuration(12_340)).toBe('12.3 s')
    expect(formatDuration(65_000)).toBe('1 min 5 s')
    expect(formatDuration(-1)).toBe('')
    expect(formatElapsed(1234)).toBe('1.2 s')
  })

  it('knows when a scroller is at its end', () => {
    expect(atBottom(96, 100, 200)).toBe(true)
    expect(atBottom(50, 100, 200)).toBe(false)
  })
})
