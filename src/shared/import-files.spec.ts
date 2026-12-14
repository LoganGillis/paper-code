import { describe, expect, it } from 'vitest'
import { MAX_PAGE_FILE_BYTES } from './file-limits'
import {
  planClipboardPage,
  IMPORT_EXTENSIONS,
  importKind,
  importSummary,
  importTitle,
  planImport,
  textToDoc,
  tsvToCsv
} from './import-files'
import { docToPlainText } from './page-formats'

function planned(name: string, text: string): { title: string; type: string; content: string } {
  const plan = planImport({ name, text })
  if (!plan.ok) throw new Error(plan.reason)
  return plan.page
}

function skipped(name: string, text: string, size?: number): string {
  const plan = planImport({ name, text, size })
  if (plan.ok) throw new Error('expected a skip')
  return plan.reason
}

describe('importKind', () => {
  it('knows the extensions Paper imports, in any case', () => {
    expect(IMPORT_EXTENSIONS).toEqual([
      'csv',
      'tsv',
      'json',
      'md',
      'markdown',
      'txt',
      'js',
      'mjs',
      'cjs',
      'ts'
    ])
    expect(importKind('Orders.CSV')).toBe('csv')
    expect(importKind('notes.markdown')).toBe('markdown')
    expect(importKind('archive.tar.gz')).toBeNull()
    expect(importKind('README')).toBeNull()
  })
})

describe('importTitle', () => {
  it('drops the extension and any folder', () => {
    expect(importTitle('orders.csv', 'csv')).toBe('orders')
    expect(importTitle('C:\\data\\q1.report.json', 'json')).toBe('q1.report')
    expect(importTitle('/tmp/notes.md', 'markdown')).toBe('notes')
  })

  it('falls back to the type title and keeps to 120 characters', () => {
    expect(importTitle('.csv', 'csv')).toBe('Table')
    expect(importTitle(`${'a'.repeat(200)}.md`, 'markdown')).toHaveLength(120)
  })
})

describe('planImport', () => {
  it('opens CSV as it is, without a byte order mark', () => {
    expect(planned('orders.csv', '\uFEFFa,b\n1,2\n')).toEqual({
      title: 'orders',
      type: 'csv',
      content: 'a,b\n1,2\n'
    })
  })

  it('turns TSV into a CSV page, keeping commas inside cells', () => {
    expect(planned('people.tsv', 'name\tcity\nAda\tLondon, UK\n\n')).toEqual({
      title: 'people',
      type: 'csv',
      content: 'name,city\nAda,"London, UK"\n'
    })
    expect(tsvToCsv('one\ntwo\n')).toBe('one\ntwo\n')
    expect(tsvToCsv('')).toBe('')
  })

  it('marks JSON for the preview rules and keeps its text', () => {
    const plan = planImport({ name: 'data.json', text: '{"a":1}' })
    expect(plan).toEqual({
      ok: true,
      page: { title: 'data', type: 'json', content: '{"a":1}', json: true }
    })
  })

  it('reads Markdown into a document', () => {
    const page = planned('Plan.md', '# Plan\n\n- one\n- two\n')
    expect(page.type).toBe('markdown')
    expect(JSON.parse(page.content).content[0]).toMatchObject({
      type: 'heading',
      attrs: { level: 1 }
    })
    expect(docToPlainText(page.content)).toBe('Plan\n\n- one\n- two')
  })

  it('reads a text file as a table when it looks like one, else as a note', () => {
    expect(planned('export.txt', 'a,b\n1,2\n3,4\n').type).toBe('csv')
    const note = planned('todo.txt', 'milk\neggs\n\n# not a heading\n')
    expect(note.type).toBe('markdown')
    expect(docToPlainText(note.content)).toBe('milk\neggs\n\n# not a heading')
  })

  it('opens scripts as their type', () => {
    expect(planned('job.js', 'console.log(1)').type).toBe('javascript')
    expect(planned('job.mjs', 'export {}').type).toBe('javascript')
    expect(planned('job.ts', 'const a: number = 1').type).toBe('typescript')
  })

  it('imports an empty file as an empty page', () => {
    expect(planned('empty.csv', '').content).toBe('')
    expect(JSON.parse(planned('empty.md', '').content).type).toBe('doc')
  })

  it('says why a file is skipped', () => {
    expect(skipped('photo.png', '')).toBe('Paper does not import .png files.')
    expect(skipped('Makefile', '')).toBe('Paper does not import files without an extension.')
    expect(skipped('big.csv', '', MAX_PAGE_FILE_BYTES + 1)).toBe(
      'Too large (26 MB). Paper opens files up to 25 MB.'
    )
    expect(skipped('blob.csv', 'a\u0000b')).toBe('Not a text file.')
  })
})

describe('textToDoc', () => {
  it('keeps every line and never writes an empty text node', () => {
    const doc = JSON.parse(textToDoc('one\r\ntwo\n\n\n  \nthree\n')) as {
      content: Array<{ content?: Array<{ type: string; text?: string }> }>
    }
    expect(doc.content).toHaveLength(2)
    expect(doc.content[0].content).toEqual([
      { type: 'text', text: 'one' },
      { type: 'hardBreak' },
      { type: 'text', text: 'two' }
    ])
    expect(JSON.parse(textToDoc('   ')).content).toEqual([{ type: 'paragraph' }])
  })
})

describe('importSummary', () => {
  it('counts pages and skipped files', () => {
    expect(importSummary(3, 0)).toBe('Imported 3 pages.')
    expect(importSummary(1, 2)).toBe('Imported 1 page. Skipped 2 files.')
    expect(importSummary(0, 1)).toBe('Nothing imported. Skipped 1 file.')
    expect(importSummary(0, 0)).toBe('Nothing to import.')
  })
})

describe('planClipboardPage', () => {
  it('reads JSON, tables, Markdown, and plain text', () => {
    expect(planClipboardPage('{"a": 1}')).toMatchObject({ type: 'json', json: true })
    expect(planClipboardPage('a,b\n1,2\n')).toMatchObject({ type: 'csv', content: 'a,b\n1,2\n' })
    expect(planClipboardPage('a\tb\n1\t2')).toMatchObject({ type: 'csv', content: 'a,b\n1,2\n' })
    const md = planClipboardPage('# Plan\n\n- one\n- two')
    expect(md?.type).toBe('markdown')
    expect(md?.title).toBe('Plan')
    expect(md?.content).toContain('bulletList')
    const text = planClipboardPage('Dear Sam,\nSee you at noon.')
    expect(text?.title).toBe('Dear Sam,')
    expect(text?.content).toContain('hardBreak')
  })

  it('returns null for an empty clipboard and keeps broken JSON as text', () => {
    expect(planClipboardPage('  \n ')).toBeNull()
    expect(planClipboardPage('{ not json')?.type).toBe('markdown')
  })
})
