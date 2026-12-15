import { describe, expect, it } from 'vitest'
import { parseCsv } from './csv'
import { markdownToDoc } from './markdown-transfer'
import {
  docToPlainText,
  nativeFormat,
  pageAs,
  pageFileBody,
  pageFormats,
  reprintJson
} from './page-formats'
import { PAGE_TYPE_IDS } from './page-types'

const ORDERS = 'id,customer,note\n1,Ada,"likes, commas"\n2,Grace,"two\nlines"\n'

describe('pageFormats', () => {
  it('offers every type its own format first', () => {
    expect(PAGE_TYPE_IDS.map((type) => [type, nativeFormat(type).extension])).toEqual([
      ['markdown', '.md'],
      ['javascript', '.js'],
      ['typescript', '.ts'],
      ['csv', '.csv'],
      ['json', '.json']
    ])
  })

  it('lists what each type can be written as', () => {
    const ids = (type: (typeof PAGE_TYPE_IDS)[number]): string[] =>
      pageFormats(type).map((format) => format.id)
    expect(ids('markdown')).toEqual(['markdown', 'text'])
    expect(ids('csv')).toEqual(['csv', 'tsv', 'json', 'markdown-table'])
    expect(ids('json')).toEqual(['json', 'json-min', 'csv'])
    expect(ids('javascript')).toEqual(['source'])
    expect(ids('typescript')).toEqual(['source'])
  })

  it('refuses a format the type does not have', () => {
    expect(() => pageAs('markdown', '{}', 'csv')).toThrow('cannot be written as csv')
  })
})

describe('Markdown pages', () => {
  const doc = markdownToDoc(
    [
      '# Plan',
      '',
      'Ship the **first** draft, then `rest`.',
      '',
      '- one',
      '- two',
      '  1. nested',
      '',
      '> quoted',
      '',
      '```js',
      'const a = 1',
      'const b = 2',
      '```',
      '',
      '---'
    ].join('\n')
  )

  it('copies as real Markdown, not the editor document', () => {
    const markdown = pageAs('markdown', doc, 'markdown')
    expect(markdown).toContain('# Plan')
    expect(markdown).toContain('Ship the **first** draft, then `rest`.')
    expect(markdown).not.toContain('"type"')
  })

  it('copies as plain text without markup', () => {
    expect(pageAs('markdown', doc, 'text')).toBe(
      [
        'Plan',
        '',
        'Ship the first draft, then rest.',
        '',
        '- one',
        '- two',
        '  1. nested',
        '',
        'quoted',
        '',
        'const a = 1',
        'const b = 2',
        '',
        '---'
      ].join('\n')
    )
  })

  it('names linked and embedded pages by title', () => {
    const linked = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'See ' },
            { type: 'pageLink', attrs: { pageId: 'p1' } },
            { type: 'hardBreak' },
            { type: 'text', text: 'and more' }
          ]
        },
        { type: 'csvEmbed', attrs: { pageId: 'p2' } },
        { type: 'paragraph' },
        {
          type: 'runnableCode',
          attrs: { language: 'javascript' },
          content: [{ type: 'text', text: 'console.log(1)' }]
        }
      ]
    })
    const titles: Record<string, string> = { p1: 'orders' }
    expect(docToPlainText(linked, { pageTitle: (id) => titles[id] })).toBe(
      'See orders\nand more\n\nUntitled\n\nconsole.log(1)'
    )
  })

  it('reads tables as tab-separated rows', () => {
    const cell = (type: string, text: string): unknown => ({
      type,
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
    })
    const table = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [cell('tableHeader', 'a'), cell('tableHeader', 'b')] },
            { type: 'tableRow', content: [cell('tableCell', '1'), cell('tableCell', '2')] }
          ]
        }
      ]
    })
    expect(docToPlainText(table)).toBe('a\tb\n1\t2')
  })

  it('returns text that is not a document as it is', () => {
    expect(docToPlainText('just text')).toBe('just text')
    expect(docToPlainText('[1,2]')).toBe('[1,2]')
  })

  it('writes its file as Markdown and other types as stored', () => {
    expect(pageFileBody('markdown', doc)).toContain('# Plan')
    expect(pageFileBody('csv', ORDERS)).toBe(ORDERS)
    expect(pageFileBody('json', '{ "a":1 }')).toBe('{ "a":1 }')
  })
})

describe('CSV pages', () => {
  it('copies as CSV that reads back the same', () => {
    expect(parseCsv(pageAs('csv', ORDERS, 'csv'))).toEqual(parseCsv(ORDERS))
  })

  it('turns tab-separated page text into commas', () => {
    expect(pageAs('csv', 'a\tb\n1\t2\n', 'csv')).toBe('a,b\n1,2')
  })

  it('copies as TSV a spreadsheet can paste, quoting cells with tabs or line breaks', () => {
    expect(pageAs('csv', ORDERS, 'tsv')).toBe(
      'id\tcustomer\tnote\n1\tAda\tlikes, commas\n2\tGrace\t"two\nlines"'
    )
    expect(pageAs('csv', 'a,b\n"say ""hi""",2\n', 'tsv')).toBe('a\tb\n"say ""hi"""\t2')
  })

  it('copies as JSON, one object per row, with numbers read as numbers', () => {
    expect(JSON.parse(pageAs('csv', 'id,name,ok\n1,Ada,true\n', 'json'))).toEqual([
      { id: 1, name: 'Ada', ok: true }
    ])
  })

  it('copies as a Markdown table', () => {
    expect(pageAs('csv', 'a,b\n1,x|y\n', 'markdown-table')).toBe(
      '| a | b |\n| --- | --- |\n| 1 | x\\|y |'
    )
  })

  it('gives nothing for an empty table', () => {
    expect(pageAs('csv', '', 'markdown-table')).toBe('')
    expect(pageAs('csv', '', 'json')).toBe('[]')
  })
})

describe('JSON pages', () => {
  const big = '{"id":12345678901234567890,"tags":[],"a":{"b":[1,2]},"a":"x: , {"}'

  it('formats without touching long numbers, repeated keys, or strings', () => {
    expect(pageAs('json', big, 'json')).toBe(
      [
        '{',
        '  "id": 12345678901234567890,',
        '  "tags": [],',
        '  "a": {',
        '    "b": [',
        '      1,',
        '      2',
        '    ]',
        '  },',
        '  "a": "x: , {"',
        '}'
      ].join('\n')
    )
  })

  it('minifies the same way', () => {
    const pretty = pageAs('json', big, 'json')
    expect(pageAs('json', pretty, 'json-min')).toBe(big)
    expect(reprintJson('  [ 1 , "a\\"b" , { } ]  ', null)).toBe('[1,"a\\"b",{}]')
  })

  it('copies as CSV when it reads as a table', () => {
    expect(pageAs('json', '[{"a":1,"b":{"c":2}},{"a":3}]', 'csv')).toBe('a,b.c\n1,2\n3,')
    expect(pageAs('json', '{"name":"Paper","n":2}', 'csv')).toBe('key,value\nname,Paper\nn,2')
  })

  it('says why a single value is not a table', () => {
    expect(() => pageAs('json', '42', 'csv')).toThrow('A single value cannot become a table')
  })

  it('says why invalid or empty JSON cannot be copied', () => {
    expect(() => pageAs('json', '{"a":', 'json')).toThrow('This page is not valid JSON')
    expect(() => pageAs('json', '   ', 'json-min')).toThrow('This page is empty')
  })
})

describe('script pages', () => {
  it('copy as their source', () => {
    expect(pageAs('javascript', 'console.log(1)\n', 'source')).toBe('console.log(1)\n')
    expect(pageAs('typescript', 'const a: number = 1\n', 'source')).toBe('const a: number = 1\n')
  })
})
