import { describe, expect, it } from 'vitest'
import { markdownBlocks, parseTsv, tableFromGrid, tsvGrid } from '@/lib/md-paste'

describe('spreadsheet paste', () => {
  it('reads a copied range, quoted cells included', () => {
    expect(parseTsv('a\tb\n1\t"two\nlines"\n"say ""hi"""\t3\n')).toEqual([
      ['a', 'b'],
      ['1', 'two\nlines'],
      ['say "hi"', '3']
    ])
  })

  it('only treats a rectangular range of 2+ columns and rows as a table', () => {
    expect(tsvGrid('a\tb\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
    expect(tsvGrid('just text')).toBeNull()
    expect(tsvGrid('a\tb')).toBeNull()
    expect(tsvGrid('a\tb\n1')).toBeNull()
    expect(tsvGrid('code\n\tindented\n\tmore')).toBeNull()
  })

  it('builds a table with a header row and breaks for newlines', () => {
    const table = tableFromGrid([
      ['Name', 'Note'],
      ['a', 'one\ntwo'],
      ['', ' ']
    ])
    expect(table.content?.[0].content?.[0].type).toBe('tableHeader')
    expect(table.content?.[1].content?.[1].content?.[0].content).toEqual([
      { type: 'text', text: 'one' },
      { type: 'hardBreak' },
      { type: 'text', text: 'two' }
    ])
    expect(table.content?.[2].content?.[0].content).toEqual([{ type: 'paragraph' }])
  })
})

describe('Markdown paste', () => {
  it('reads plain Markdown with block syntax into blocks', () => {
    const blocks = markdownBlocks(
      '# Plan\n\n- [ ] one\n- [x] two\n\n| a | b |\n|---|---|\n| 1 | 2 |'
    )
    expect(blocks?.map((block) => block.type)).toEqual(['heading', 'taskList', 'table'])
  })

  it('leaves prose and single lines alone', () => {
    expect(markdownBlocks('just a sentence')).toBeNull()
    expect(markdownBlocks('# heading only')).toBeNull()
    expect(markdownBlocks('two lines\nof prose')).toBeNull()
  })
})
