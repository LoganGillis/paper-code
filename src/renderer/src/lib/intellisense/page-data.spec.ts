import { describe, expect, it } from 'vitest'
import { GUIDE_ORDERS_CSV } from '@shared/guide-data'
import { $Table } from '@shared/helpers/table'
import { MAX_PARSE_CHARS, PageDataStore, csvData, jsonData, readPageData } from './page-data'
import { describe as typeText } from './shapes'

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('csvData', () => {
  it('names columns exactly as the runtime table does', () => {
    const texts = [
      GUIDE_ORDERS_CSV,
      'a,a,,b,a\n1,2,3,4,5\n',
      ' padded , x \n1,2\n',
      '﻿id,name\n1,x\n',
      'id\tname\n1\tx\n',
      'a,b\n1\n2,3,4\n',
      '"quoted, name",b\n1,2\n',
      'only\n',
      ''
    ]
    for (const text of texts) {
      const columns = csvData(text).table.columns.map((column) => column.name)
      expect(columns, JSON.stringify(text)).toEqual($Table.fromCsv(text).columns)
      expect(csvData(text).table.rows).toBe($Table.fromCsv(text).length)
    }
  })

  it('reads each column’s kind from the coerced cells', () => {
    const text = `n,flag,when,text,zip,empty,mixed,nullable
1,true,2026-01-02,a,02134,,1,null
2.5,FALSE,2026-01-03 10:30,b,00501,,x,3
-3,true,2026-01-04T10:30:00Z,c,01001,,2,4`
    const kinds = Object.fromEntries(csvData(text).table.columns.map((c) => [c.name, c.kind]))
    expect(kinds).toEqual({
      n: 'number',
      flag: 'boolean',
      when: 'date',
      text: 'string',
      zip: 'string',
      empty: 'empty',
      mixed: 'mixed',
      nullable: 'number'
    })
  })

  it('keeps distinct values in first-seen order, coerced, and caps them', () => {
    const table = csvData(GUIDE_ORDERS_CSV).table
    const status = table.columns.find((column) => column.name === 'status')
    expect(status).toEqual({
      name: 'status',
      kind: 'string',
      values: ['paid', 'pending', 'refunded']
    })
    expect(table.columns.find((column) => column.name === 'qty')?.values).toEqual([3, 2, 1, 4, 6])
    const many = csvData(`id\n${Array.from({ length: 100 }, (_, i) => i).join('\n')}`).table
      .columns[0]
    expect(many.values).toHaveLength(30)
    expect(many.more).toBe(true)
    const blanks = csvData('a,b\n1,\n2,x\n').table.columns[1]
    expect(blanks.blanks).toBe(true)
  })

  it('keeps a small preview', () => {
    const data = csvData(GUIDE_ORDERS_CSV)
    expect(data.preview).toHaveLength(4)
    expect(data.preview[0][2]).toBe('Northwind')
  })

  it('parses only the start of a very large page and says the count is a floor', () => {
    const line = '1,some text that pads the row out,2026-01-01\n'
    const text = `id,note,date\n${line.repeat(Math.ceil((MAX_PARSE_CHARS * 2) / line.length))}`
    const started = performance.now()
    const data = csvData(text)
    expect(performance.now() - started).toBeLessThan(1500)
    expect(data.table.columns.map((column) => column.name)).toEqual(['id', 'note', 'date'])
    expect(data.table.exact).toBe(true)
    expect(data.table.rowsMore).toBe(true)
    expect(data.table.rows).toBeLessThan(text.length / line.length)
    expect(data.table.columns.every((column) => column.more)).toBe(true)
  })
})

describe('jsonData', () => {
  it('describes nested objects and arrays', () => {
    const data = jsonData(
      '{"a":1,"b":{"c":["x","y"]},"d":[{"e":true},{"e":false,"f":null}],"g":null}'
    )
    expect(typeText(data.shape, 3)).toBe(
      '{ a: number, b: { c: string[] }, d: { e: boolean, f: null }[], g: null }'
    )
  })

  it('pools the values of a field across an array', () => {
    const data = jsonData('[{"status":"a"},{"status":"b"},{"status":"a"}]')
    if (data.shape.t !== 'array' || data.shape.item.t !== 'object') throw new Error('shape')
    expect(data.shape.length).toBe(3)
    expect(data.shape.item.props.get('status')).toEqual({ t: 'string', values: ['a', 'b'] })
  })

  it('caps depth and breadth', () => {
    let deep = '1'
    for (let i = 0; i < 30; i += 1) deep = `{"k":${deep}}`
    expect(() => jsonData(deep)).not.toThrow()
    const wide = jsonData(
      JSON.stringify(Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`k${i}`, i])))
    )
    if (wide.shape.t !== 'object') throw new Error('shape')
    expect(wide.shape.props.size).toBe(80)
    expect(wide.shape.more).toBe(true)
  })

  it('reports empty, invalid, and oversized pages without throwing', () => {
    expect(jsonData('').error).toBe('The page is empty')
    expect(jsonData('{ nope').error).toBe('The page is not valid JSON')
    expect(jsonData(`"${'x'.repeat(MAX_PARSE_CHARS)}"`).error).toContain('too large')
  })
})

describe('readPageData', () => {
  it('keeps a script’s source for export analysis and ignores Markdown', () => {
    expect(readPageData('typescript', 'export const a = 1')).toEqual({
      kind: 'module',
      source: 'export const a = 1',
      typescript: true
    })
    expect(readPageData('markdown', '{}')).toEqual({ kind: 'other' })
  })
})

describe('PageDataStore', () => {
  it('returns null first, reads in the background, then notifies', async () => {
    let fetched = 0
    const store = new PageDataStore(async () => {
      fetched += 1
      return { type: 'csv', content: 'a,b\n1,2\n' }
    })
    let notified = 0
    store.subscribe(() => (notified += 1))
    expect(store.get('p', 'v1')).toBeNull()
    expect(store.get('p', 'v1')).toBeNull()
    await tick()
    await tick()
    expect(fetched).toBe(1)
    expect(notified).toBe(1)
    expect(store.get('p', 'v1')).toMatchObject({ kind: 'csv' })
    expect(fetched).toBe(1)
  })

  it('serves the old data while a new version is read', async () => {
    let content = 'a\n1\n'
    const store = new PageDataStore(async () => ({ type: 'csv', content }))
    store.get('p', 'v1')
    await tick()
    await tick()
    content = 'a,b\n1,2\n'
    const stale = store.get('p', 'v2')
    expect(stale?.kind === 'csv' && stale.table.columns.length).toBe(1)
    await tick()
    await tick()
    const fresh = store.get('p', 'v2')
    expect(fresh?.kind === 'csv' && fresh.table.columns.length).toBe(2)
  })

  it('takes text the window already holds without fetching', async () => {
    let fetched = 0
    const store = new PageDataStore(async () => {
      fetched += 1
      return { type: 'csv', content: '' }
    })
    store.offer('p', 'json', '{"a":1}', 'v1')
    await tick()
    expect(store.get('p', 'v1')).toMatchObject({ kind: 'json' })
    expect(fetched).toBe(0)
    const before = store.version
    store.offer('p', 'json', '{"a":1}', 'v1')
    await tick()
    expect(store.version).toBe(before)
  })

  it('does not parse on the caller’s stack', () => {
    const store = new PageDataStore(async () => ({ type: 'csv', content: '' }))
    store.offer('p', 'csv', 'a\n1\n', 'v1')
    expect(store.get('p', 'v1')).toBeNull()
  })

  it('survives a failed fetch and does not retry in a loop', async () => {
    let fetched = 0
    const store = new PageDataStore(async () => {
      fetched += 1
      throw new Error('gone')
    })
    store.get('p', 'v1')
    await tick()
    expect(store.get('p', 'v1')).toEqual({ kind: 'other' })
    expect(fetched).toBe(1)
  })

  it('load waits for the first read', async () => {
    const store = new PageDataStore(async () => ({ type: 'csv', content: 'a\n1\n' }))
    expect(await store.load('p', 'v1')).toMatchObject({ kind: 'csv' })
  })
})
