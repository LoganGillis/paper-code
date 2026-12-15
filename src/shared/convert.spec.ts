import { describe, expect, it } from 'vitest'
import {
  cellText,
  csvToJson,
  csvToTable,
  flattenRecord,
  jsonToCsv,
  markdownTable,
  tableFromJson,
  unflattenRecord
} from './convert'
import { conversionTargets, convertPageContent } from './page-convert'

describe('tableFromJson', () => {
  it('reads a list of objects, flattening nested ones', () => {
    const table = tableFromJson([
      { id: 1, who: { name: 'Ada', tags: ['a', 'b'] } },
      { id: 2, extra: true }
    ])
    expect(table?.columns).toEqual(['id', 'who.name', 'who.tags', 'extra'])
    expect(table?.rows[0]).toEqual({ id: 1, 'who.name': 'Ada', 'who.tags': ['a', 'b'] })
  })

  it('reads a list of lists, with a header when the first row names the columns', () => {
    expect(
      tableFromJson([
        ['sku', 'qty'],
        ['TEA', 3]
      ])
    ).toEqual({ columns: ['sku', 'qty'], rows: [{ sku: 'TEA', qty: 3 }] })
    expect(
      tableFromJson([
        [1, 2],
        [3, 4]
      ])?.columns
    ).toEqual(['col1', 'col2'])
  })

  it('reads plain values, wrapped lists, column lists, and plain objects', () => {
    expect(tableFromJson([1, 'two'])?.rows).toEqual([{ value: 1 }, { value: 'two' }])
    expect(tableFromJson({ total: 2, data: [{ a: 1 }, { a: 2 }] })?.rows).toEqual([
      { a: 1 },
      { a: 2 }
    ])
    expect(tableFromJson({ a: [1, 2], b: ['x', 'y'] })?.rows).toEqual([
      { a: 1, b: 'x' },
      { a: 2, b: 'y' }
    ])
    expect(tableFromJson({ name: 'Paper', window: { width: 900 } })?.rows).toEqual([
      { key: 'name', value: 'Paper' },
      { key: 'window.width', value: 900 }
    ])
  })

  it('has no table for a single value', () => {
    expect(tableFromJson('text')).toBeNull()
    expect(tableFromJson(null)).toBeNull()
    expect(() => jsonToCsv(3)).toThrow(/single value/)
  })

  it('keeps keys such as __proto__ as columns', () => {
    const value = JSON.parse('[{"__proto__": 1, "toString": 2}]') as unknown
    expect(tableFromJson(value)?.columns).toEqual(['__proto__', 'toString'])
    expect(jsonToCsv(value)).toBe('__proto__,toString\n1,2\n')
  })
})

describe('csv and json', () => {
  it('writes JSON as CSV text', () => {
    expect(
      jsonToCsv([
        { a: 1, b: 'x,y' },
        { a: null, b: [1, 2] }
      ])
    ).toBe('a,b\n1,"x,y"\n,"[1,2]"\n')
    expect(cellText({ a: 1 })).toBe('{"a":1}')
    expect(cellText(undefined)).toBe('')
  })

  it('reads CSV the way $csv does', () => {
    const text = 'id,name,ok,zip\n1,Ada,TRUE,02134\n2,,false,\n'
    expect(csvToJson(text)).toEqual([
      { id: 1, name: 'Ada', ok: true, zip: '02134' },
      { id: 2, name: '', ok: false, zip: '' }
    ])
    expect(csvToTable(text).columns).toEqual(['id', 'name', 'ok', 'zip'])
    expect(csvToJson('')).toEqual([])
  })

  it('rebuilds nested values when asked', () => {
    const csv = jsonToCsv([{ id: 1, who: { name: 'Ada' }, tags: ['a'] }])
    expect(csvToJson(csv)).toEqual([{ id: 1, 'who.name': 'Ada', tags: '["a"]' }])
    expect(csvToJson(csv, { nested: true })).toEqual([{ id: 1, who: { name: 'Ada' }, tags: ['a'] }])
  })

  it('flattens and unflattens', () => {
    const flat = flattenRecord({ a: { b: { c: 1 } }, d: {}, e: [1] })
    expect(flat).toEqual({ 'a.b.c': 1, d: {}, e: [1] })
    expect(unflattenRecord(flat)).toEqual({ a: { b: { c: 1 } }, d: {}, e: [1] })
    expect(unflattenRecord({ a: 1, 'a.b': 2, 'x..y': 3 })).toEqual({ a: 1, 'a.b': 2, 'x..y': 3 })
  })

  it('writes a Markdown table', () => {
    expect(
      markdownTable([
        ['a', 'b|c'],
        ['1', 'two\nlines']
      ])
    ).toBe('| a | b\\|c |\n| --- | --- |\n| 1 | two<br>lines |')
    expect(markdownTable([])).toBe('')
  })
})

describe('convertPageContent', () => {
  it('lists the types a page can be copied as', () => {
    expect(conversionTargets('csv')).toEqual(['json', 'markdown'])
    expect(conversionTargets('json')).toEqual(['csv', 'markdown'])
    expect(conversionTargets('markdown')).toEqual([])
  })

  it('converts CSV to JSON and back', () => {
    const json = convertPageContent('csv', 'json', 'sku,qty\nTEA,3\n')
    expect(JSON.parse(json)).toEqual([{ sku: 'TEA', qty: 3 }])
    expect(json.endsWith('\n')).toBe(true)
    expect(convertPageContent('json', 'csv', json)).toBe('sku,qty\nTEA,3\n')
  })

  it('writes a Markdown document', () => {
    const doc = JSON.parse(convertPageContent('json', 'markdown', '{"a":1}')) as { type: string }
    expect(doc.type).toBe('doc')
    expect(JSON.parse(convertPageContent('csv', 'markdown', 'a,b\n1,2')).type).toBe('doc')
  })

  it('refuses what it cannot convert', () => {
    expect(() => convertPageContent('json', 'csv', '{oops')).toThrow(/not valid JSON/)
    expect(() => convertPageContent('markdown', 'csv', '{}')).toThrow(/cannot become/)
  })
})
