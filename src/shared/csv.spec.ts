import { describe, expect, it } from 'vitest'
import {
  clipboardToCsv,
  headerNames,
  looksLikeCsv,
  parseClipboardGrid,
  parseCsv,
  parseCsvGrid,
  serializeCsv
} from './csv'

describe('parseCsv', () => {
  it('reads ordinary CSV the same as before', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
    expect(parseCsv('a,b\n,\n"x, y","say ""hi"""\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"']
    ])
    expect(parseCsv('a,b\r\n"x\r\ny",2\r\n')).toEqual([
      ['a', 'b'],
      ['x\r\ny', '2']
    ])
    expect(parseCsv('a,b,c\n1\n1,2,3,4')).toEqual([
      ['a', 'b', 'c', ''],
      ['1', '', '', ''],
      ['1', '2', '3', '4']
    ])
  })

  it('treats a quote inside a cell as a literal character', () => {
    expect(parseCsv('name,height,weight\nAl,5\'10",180\nBo,6\'0",200\n')).toEqual([
      ['name', 'height', 'weight'],
      ['Al', '5\'10"', '180'],
      ['Bo', '6\'0"', '200']
    ])
    expect(parseCsv('a,b\nHe said "hi" there,x\n')).toEqual([
      ['a', 'b'],
      ['He said "hi" there', 'x']
    ])
  })

  it('round-trips cells with quotes, commas, tabs, and newlines', () => {
    const grid = [
      ['name', 'height', 'note'],
      ['Al', '5\'10"', 'tab\there'],
      ['"quoted"', 'a,b', 'two\nlines']
    ]
    expect(parseCsv(serializeCsv(grid))).toEqual(grid)
    expect(serializeCsv([['x\ty']])).toBe('"x\ty"')
  })

  it('uses one delimiter per document', () => {
    expect(parseCsv('name,notes\nA,hello\tworld\n')).toEqual([
      ['name', 'notes'],
      ['A', 'hello\tworld']
    ])
    expect(parseCsv('name\tcity\tamount\nSmith, John\tAustin, TX\t1,200\n')).toEqual([
      ['name', 'city', 'amount'],
      ['Smith, John', 'Austin, TX', '1,200']
    ])
    expect(parseCsv('"a\tb",c\n1,2')).toEqual([
      ['a\tb', 'c'],
      ['1', '2']
    ])
    expect(parseCsv('\n\nname\tqty\npen\t2')).toEqual([
      ['name', 'qty'],
      ['pen', '2']
    ])
  })

  it('ends rows at a lone carriage return and drops a byte order mark', () => {
    expect(parseCsv('a,b\r1,2\r')).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
    expect(parseCsv('﻿name,qty\nA,1')[0]).toEqual(['name', 'qty'])
  })
})

describe('headerNames', () => {
  it('names blank and repeated headers without collisions', () => {
    expect(headerNames(['name', 'name', ' name '])).toEqual(['name', 'name_2', 'name_3'])
    expect(headerNames(['a', '', 'col2'])).toEqual(['a', 'col2_2', 'col2'])
    expect(headerNames(['x', 'x_2', 'x'])).toEqual(['x', 'x_2', 'x_3'])
  })
})

describe('parseClipboardGrid', () => {
  it('splits comma-separated text', () => {
    expect(parseClipboardGrid('a,b\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
  })

  it('splits tab-separated text and keeps commas inside cells', () => {
    expect(parseClipboardGrid('name\tnote\r\nAda\tHi, there\r\n')).toEqual([
      ['name', 'note'],
      ['Ada', 'Hi, there']
    ])
  })

  it('keeps quoted delimiters and newlines', () => {
    expect(parseClipboardGrid('"a,b","line\nbreak",c\n1,2,3')).toEqual([
      ['a,b', 'line\nbreak', 'c'],
      ['1', '2', '3']
    ])
    expect(parseClipboardGrid('"a\tb"\tc')).toEqual([['a\tb', 'c']])
  })

  it('reads a single value as one cell', () => {
    expect(parseClipboardGrid('hello')).toEqual([['hello']])
    expect(parseClipboardGrid('$1,234.50')).toEqual([['$1,234.50']])
    expect(parseClipboardGrid('Smith, John\n')).toEqual([['Smith, John']])
    expect(parseClipboardGrid('a,b,c')).toEqual([['a,b,c']])
  })

  it('reads a single column as one cell per line', () => {
    expect(parseClipboardGrid('1,200\n3,4,5\nx\n')).toEqual([['1,200'], ['3,4,5'], ['x']])
    expect(parseClipboardGrid('"two\nlines"\nnext')).toEqual([['two\nlines'], ['next']])
  })
})

describe('looksLikeCsv', () => {
  it('accepts consistent rows', () => {
    expect(looksLikeCsv('sku,qty\nTEA,3\nMUG,2')).toBe(true)
    expect(looksLikeCsv('sku\tqty\nTEA\t3')).toBe(true)
  })

  it('rejects prose, JSON, and ragged rows', () => {
    expect(looksLikeCsv('Hello, world')).toBe(false)
    expect(looksLikeCsv('{"a":1,\n"b":2}')).toBe(false)
    expect(looksLikeCsv('a,b\n1,2,3')).toBe(false)
    expect(looksLikeCsv('one\ntwo')).toBe(false)
  })
})

describe('clipboardToCsv', () => {
  it('makes the first non-empty line the header, like an opened CSV file', () => {
    expect(clipboardToCsv('a,b\n1,2')).toBe('a,b\n1,2\n')
    const csv = clipboardToCsv('\n\n  name\tqty \n pen\t2\n\n')
    expect(csv).toBe('name,qty\npen,2\n')
    expect(parseCsv(csv)[0]).toEqual(['name', 'qty'])
  })
})

describe('parseCsvGrid', () => {
  it('keeps blank rows written with delimiters, drops empty lines', () => {
    expect(parseCsvGrid('\n\na,b\n1,2\n,\n\n3,4\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['', ''],
      ['3', '4']
    ])
  })

  it('pads short rows', () => {
    expect(parseCsvGrid('a,b,c\n1\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', '', '']
    ])
  })
})
